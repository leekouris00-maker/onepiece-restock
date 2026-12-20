-- 20 Dec 2026: Deal Hunter (upgrade 7). Hunting profiles, each person's recommendations and coverage, feedback,
-- saved deals, recorded purchases, the notification log and the shared search queue. One file. Safe to run more
-- than once. Nothing existing is changed or dropped.
--
-- Needs (already in the database): public._is_owner(uuid), public._me_owner(), public._has_pro(uuid),
-- public._setting(text), public._is_tester(uuid), public.app_settings.
--
-- Who can do what:
--   hunting_profiles      a person's own rows only. While the feature is being tested (app_settings 'hunt_live' is not
--                         true) only testers and the owner can add or change one. The number of profiles is capped
--                         here, in the database, not in the app: free = hunt_profiles_free (1), Pro = hunt_profiles_pro (10).
--   hunt_recommendations  written only by deal_hunter.py with the service key, after it has checked the plan. A person
--   hunt_coverage         reads their own rows and nobody else's. Nothing personal is ever put in a public file.
--   hunt_feedback         a person's own rows: add, read, delete (delete = "forget what you learned about me").
--   hunt_saved            a person's own rows.
--   hunt_purchases        a person's own rows. Always marked self-reported; the market value at purchase is filled in
--                         by the job, never by the app, so a typed-in number can't become a "saving".
--   hunt_notify_events    service key only. One row per person, listing, event and price: the same thing is never
--                         announced twice.
--   hunt_search_units     service key only. Shared search units with a head-count, no account ids.
--   hunt_prefs            a person's own notification settings.
-- Deleting an account removes every row above for that person (on delete cascade).

-- ---------------------------------------------------------------- settings and access
insert into public.app_settings (key, value) values
  ('hunt_live', 'false'::jsonb), ('hunt_profiles_free', '1'::jsonb), ('hunt_profiles_pro', '10'::jsonb), ('hunt_retention_days', '90'::jsonb)
on conflict (key) do nothing;

create or replace function public._hunt_allowed(uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select uid is not null and (coalesce(public._setting('hunt_live') = 'true'::jsonb, false) or public._is_tester(uid))
$$;

-- the caller's own answer, for the row rules below (they run as the signed-in person, who can't ask about anyone else)
create or replace function public._hunt_me() returns boolean
language sql stable security definer set search_path = '' as $$ select public._hunt_allowed(auth.uid()) $$;

create or replace function public._hunt_limit(uid uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select greatest(0, least(50, coalesce(
    case when public._has_pro(uid) then (public._setting('hunt_profiles_pro') #>> '{}')::integer
         else (public._setting('hunt_profiles_free') #>> '{}')::integer end,
    case when public._has_pro(uid) then 10 else 1 end)))
$$;

-- ---------------------------------------------------------------- hunting_profiles
create table if not exists public.hunting_profiles (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users on delete cascade,
  name        text not null check (length(btrim(name)) between 1 and 60),
  enabled     boolean not null default true,
  template    text check (template is null or template in ('collector', 'bargain', 'master_set', 'character', 'reseller', 'high_end')),
  filters     jsonb not null default '{}'::jsonb check (jsonb_typeof(filters) = 'object' and length(filters::text) <= 20000),
  notify      jsonb not null default '{}'::jsonb check (jsonb_typeof(notify) = 'object' and length(notify::text) <= 2000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists hunting_profiles_user on public.hunting_profiles (user_id, created_at);
create index if not exists hunting_profiles_enabled on public.hunting_profiles (user_id) where enabled;

create or replace function public._hunt_profile_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if auth.uid() is null then                    -- the service key (jobs): no cap, no owner switch
    new.updated_at := now();
    return new;
  end if;
  if not public._hunt_allowed(auth.uid()) then
    raise exception 'Deal Hunter is not available on this account yet';
  end if;
  if tg_op = 'INSERT' then
    new.user_id := auth.uid();
    perform pg_advisory_xact_lock(hashtext('hunt:' || auth.uid()::text));      -- two tabs adding at once still can't pass the cap
    select count(*) into n from public.hunting_profiles p where p.user_id = auth.uid();
    if n >= public._hunt_limit(auth.uid()) then
      raise exception 'Hunting profile limit reached for this plan (%)', public._hunt_limit(auth.uid());
    end if;
  else
    new.user_id := old.user_id;
    new.created_at := old.created_at;
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists hunt_profile_guard on public.hunting_profiles;
create trigger hunt_profile_guard before insert or update on public.hunting_profiles
  for each row execute function public._hunt_profile_guard();

alter table public.hunting_profiles enable row level security;
drop policy if exists "own rows" on public.hunting_profiles;
create policy "own rows" on public.hunting_profiles for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on public.hunting_profiles from anon, authenticated;
grant select, insert, update, delete on public.hunting_profiles to authenticated;
grant all on public.hunting_profiles to service_role;

-- what the app asks before showing the screen
create or replace function public.hunt_access() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'allowed', public._hunt_allowed(auth.uid()),
    'pro', public._has_pro(auth.uid()),
    'limit', public._hunt_limit(auth.uid()),
    'used', (select count(*) from public.hunting_profiles p where p.user_id = auth.uid()))
$$;

-- ---------------------------------------------------------------- hunt_recommendations
create table if not exists public.hunt_recommendations (
  user_id       uuid not null references auth.users on delete cascade,
  profile_id    uuid not null references public.hunting_profiles on delete cascade,
  listing_id    text not null,                       -- eBay item id as the feed has it (v1|<number>|0)
  printing_key  text not null,                       -- OneMate's exact printing (t:<tcgplayer id> / j:<Bandai id>)
  kind          text not null check (kind in ('deal', 'match')),   -- deal = verified market value and below it; match = fits, no verified saving
  score         numeric not null,                    -- 0-100 ordering aid, not a probability
  total         numeric not null,                    -- A$ delivered: price + postage + GST estimate
  snapshot      jsonb not null,                      -- the recommendation as worked out (reasons, money, listing, card)
  status        text not null default 'live' check (status in ('live', 'expired')),
  first_seen    timestamptz not null default now(),
  last_checked  timestamptz not null default now(),
  primary key (user_id, profile_id, listing_id)
);
create index if not exists hunt_recs_inbox on public.hunt_recommendations (user_id, status, score desc);
create index if not exists hunt_recs_printing on public.hunt_recommendations (user_id, printing_key);
create index if not exists hunt_recs_prune on public.hunt_recommendations (status, last_checked);
alter table public.hunt_recommendations enable row level security;
drop policy if exists "own rows" on public.hunt_recommendations;
create policy "own rows" on public.hunt_recommendations for select to authenticated using (user_id = auth.uid());
revoke all on public.hunt_recommendations from anon, authenticated;
grant select on public.hunt_recommendations to authenticated;
grant all on public.hunt_recommendations to service_role;

-- ---------------------------------------------------------------- hunt_coverage
create table if not exists public.hunt_coverage (
  profile_id  uuid primary key references public.hunting_profiles on delete cascade,
  user_id     uuid not null references auth.users on delete cascade,
  ran_at      timestamptz not null,                  -- when the hunt last ran for this profile
  ok          boolean not null,                      -- false = the search behind it did not finish (not "no results")
  counts      jsonb not null default '{}'::jsonb     -- checked, basic, verified, prefs, budget, withheld, deals, matches, stops, note
);
create index if not exists hunt_coverage_user on public.hunt_coverage (user_id);
alter table public.hunt_coverage enable row level security;
drop policy if exists "own rows" on public.hunt_coverage;
create policy "own rows" on public.hunt_coverage for select to authenticated using (user_id = auth.uid());
revoke all on public.hunt_coverage from anon, authenticated;
grant select on public.hunt_coverage to authenticated;
grant all on public.hunt_coverage to service_role;

-- ---------------------------------------------------------------- hunt_feedback
-- Explicit feedback only. A click or a view is never recorded here. Temporary actions lapse by themselves.
create table if not exists public.hunt_feedback (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users on delete cascade,
  listing_id    text not null check (length(listing_id) <= 60),
  printing_key  text check (printing_key is null or length(printing_key) <= 60),
  seller_id     text check (seller_id is null or length(seller_id) <= 80),
  action        text not null check (action in ('interested', 'not_interested', 'own', 'too_expensive', 'wrong_printing',
                                                'wrong_language', 'hide_seller', 'bought', 'save', 'fewer', 'more')),
  note          text check (note is null or length(note) <= 300),
  expires_at    timestamptz,                         -- null = until the person removes it
  created_at    timestamptz not null default now(),
  unique (user_id, listing_id, action)
);
create index if not exists hunt_feedback_user on public.hunt_feedback (user_id, action);
create index if not exists hunt_feedback_reports on public.hunt_feedback (created_at desc) where action in ('wrong_printing', 'wrong_language');

create or replace function public._hunt_feedback_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null then
    new.user_id := auth.uid();
    new.created_at := now();
    -- "not for me right now" lapses after 30 days; "show me fewer" after 60; the rest stand until removed
    new.expires_at := case new.action when 'not_interested' then now() + interval '30 days'
                                      when 'too_expensive' then now() + interval '30 days'
                                      when 'fewer' then now() + interval '60 days' else null end;
  end if;
  return new;
end $$;
drop trigger if exists hunt_feedback_guard on public.hunt_feedback;
create trigger hunt_feedback_guard before insert on public.hunt_feedback
  for each row execute function public._hunt_feedback_guard();

alter table public.hunt_feedback enable row level security;
drop policy if exists "own rows read" on public.hunt_feedback;
create policy "own rows read" on public.hunt_feedback for select to authenticated using (user_id = auth.uid());
drop policy if exists "own rows add" on public.hunt_feedback;
create policy "own rows add" on public.hunt_feedback for insert to authenticated with check (user_id = auth.uid() and public._hunt_me());
drop policy if exists "own rows delete" on public.hunt_feedback;
create policy "own rows delete" on public.hunt_feedback for delete to authenticated using (user_id = auth.uid());
revoke all on public.hunt_feedback from anon, authenticated;
grant select, insert, delete on public.hunt_feedback to authenticated;
grant all on public.hunt_feedback to service_role;

-- "Reset what you've learned about me": removes every feedback row of the caller, returns how many
create or replace function public.hunt_reset_learning() returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  delete from public.hunt_feedback where user_id = auth.uid();
  get diagnostics n = row_count;
  return n;
end $$;

-- Owner: reported matching errors, newest first, for the moderation queue. No account ids or emails.
create or replace function public.owner_hunt_reports(max_rows integer default 100) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public._me_owner() then raise exception 'Only the owner can do this'; end if;
  return coalesce((select jsonb_agg(to_jsonb(r)) from (
    select f.listing_id, f.printing_key, f.action, f.note, f.created_at,
           count(*) over (partition by f.listing_id, f.action) as reports
    from public.hunt_feedback f where f.action in ('wrong_printing', 'wrong_language')
    order by f.created_at desc limit greatest(1, least(max_rows, 500))) r), '[]'::jsonb);
end $$;

-- ---------------------------------------------------------------- hunt_saved
create table if not exists public.hunt_saved (
  user_id     uuid not null default auth.uid() references auth.users on delete cascade,
  listing_id  text not null check (length(listing_id) <= 60),
  snapshot    jsonb not null check (length(snapshot::text) <= 12000),
  saved_at    timestamptz not null default now(),
  primary key (user_id, listing_id)
);
alter table public.hunt_saved enable row level security;
drop policy if exists "own rows" on public.hunt_saved;
create policy "own rows" on public.hunt_saved for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and public._hunt_me());
revoke all on public.hunt_saved from anon, authenticated;
grant select, insert, delete on public.hunt_saved to authenticated;
grant all on public.hunt_saved to service_role;

-- ---------------------------------------------------------------- hunt_purchases
create table if not exists public.hunt_purchases (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null default auth.uid() references auth.users on delete cascade,
  listing_id     text not null check (length(listing_id) <= 60),
  printing_key   text not null check (length(printing_key) <= 60),
  amount         numeric not null check (amount >= 0 and amount < 1000000),        -- A$ paid for the card(s)
  postage        numeric not null default 0 check (postage >= 0 and postage < 100000),
  other_costs    numeric not null default 0 check (other_costs >= 0 and other_costs < 100000),
  qty            integer not null default 1 check (qty between 1 and 99),
  bought_on      date not null default current_date,
  self_reported  boolean not null default true check (self_reported),               -- OneMate never saw the transaction
  market_value   numeric,                              -- A$ market estimate on the purchase date: job only, null = no reliable evidence
  value_sales    integer,                              -- confirmed sales behind that estimate
  value_at       timestamptz,
  created_at     timestamptz not null default now(),
  unique (user_id, listing_id)                         -- the same purchase can't be recorded twice
);
create index if not exists hunt_purchases_user on public.hunt_purchases (user_id, bought_on desc);
alter table public.hunt_purchases enable row level security;
drop policy if exists "own rows read" on public.hunt_purchases;
create policy "own rows read" on public.hunt_purchases for select to authenticated using (user_id = auth.uid());
drop policy if exists "own rows add" on public.hunt_purchases;
create policy "own rows add" on public.hunt_purchases for insert to authenticated with check (user_id = auth.uid() and public._hunt_me());
drop policy if exists "own rows delete" on public.hunt_purchases;
create policy "own rows delete" on public.hunt_purchases for delete to authenticated using (user_id = auth.uid());
revoke all on public.hunt_purchases from anon, authenticated;
grant select, delete on public.hunt_purchases to authenticated;
grant insert (listing_id, printing_key, amount, postage, other_costs, qty, bought_on) on public.hunt_purchases to authenticated;
grant all on public.hunt_purchases to service_role;

-- ---------------------------------------------------------------- hunt_prefs (notification settings, one row a person)
create table if not exists public.hunt_prefs (
  user_id      uuid primary key default auth.uid() references auth.users on delete cascade,
  paused       boolean not null default false,
  quiet_start  smallint check (quiet_start between 0 and 23),
  quiet_end    smallint check (quiet_end between 0 and 23),
  tz           text not null default 'Australia/Melbourne' check (length(tz) <= 60),
  max_per_day  smallint not null default 5 check (max_per_day between 0 and 50),
  min_score    numeric not null default 0 check (min_score between 0 and 100),
  min_save     numeric not null default 0 check (min_save >= 0),
  min_pct      numeric not null default 0 check (min_pct between 0 and 95),
  redrop_pct   numeric not null default 10 check (redrop_pct between 1 and 90),      -- a repeat alert needs this much of a price drop
  digest       text not null default 'off' check (digest in ('off', 'daily', 'weekly')),
  updated_at   timestamptz not null default now()
);
alter table public.hunt_prefs enable row level security;
drop policy if exists "own row" on public.hunt_prefs;
create policy "own row" on public.hunt_prefs for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on public.hunt_prefs from anon, authenticated;
grant select, insert, update, delete on public.hunt_prefs to authenticated;
grant all on public.hunt_prefs to service_role;

-- ---------------------------------------------------------------- hunt_notify_events (service key only)
create table if not exists public.hunt_notify_events (
  user_id       uuid not null references auth.users on delete cascade,
  listing_id    text not null,
  printing_key  text not null,
  event         text not null check (event in ('new', 'price_drop', 'relisted', 'top_pick', 'digest')),
  price         numeric not null,                      -- A$ delivered when announced
  sent_at       timestamptz not null default now(),
  primary key (user_id, listing_id, event, price)
);
create index if not exists hunt_notify_recent on public.hunt_notify_events (user_id, sent_at desc);
alter table public.hunt_notify_events enable row level security;      -- no policies: the job only
revoke all on public.hunt_notify_events from anon, authenticated;
grant all on public.hunt_notify_events to service_role;

-- ---------------------------------------------------------------- hunt_search_units (service key only)
-- One row per thing that needs searching, shared by everyone who wants it. A head-count, never who.
create table if not exists public.hunt_search_units (
  unit       text primary key,                         -- 'num|OP05-069|en', 'broad||ja'
  users      integer not null default 0,
  watch      integer not null default 0,
  last_ok    timestamptz,
  last_try   timestamptz,
  fails      integer not null default 0,
  listings   integer not null default 0,               -- listings the last successful search returned
  runs       integer not null default 0,
  hits       integer not null default 0,               -- runs that produced at least one verified deal
  updated_at timestamptz not null default now()
);
alter table public.hunt_search_units enable row level security;       -- no policies: the job only
revoke all on public.hunt_search_units from anon, authenticated;
grant all on public.hunt_search_units to service_role;

-- ---------------------------------------------------------------- owner analytics (aggregates only)
-- Groups smaller than min_group people are left out, so no figure can be traced to one collector.
create or replace function public.owner_hunt_stats(min_group integer default 3) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare g integer := greatest(2, coalesce(min_group, 3));
begin
  if not public._me_owner() then raise exception 'Only the owner can do this'; end if;
  return jsonb_build_object(
    'profiles', (select count(*) from public.hunting_profiles),
    'profiles_active', (select count(*) from public.hunting_profiles where enabled),
    'people', (select count(distinct user_id) from public.hunting_profiles),
    'templates', coalesce((select jsonb_object_agg(t, n) from (
        select coalesce(template, 'custom') t, count(*) n from public.hunting_profiles group by 1 having count(distinct user_id) >= g) x), '{}'::jsonb),
    'characters', coalesce((select jsonb_agg(jsonb_build_object('character', c, 'people', n) order by n desc) from (
        select c, count(distinct p.user_id) n from public.hunting_profiles p,
               jsonb_array_elements_text(case when jsonb_typeof(p.filters #> '{targets,characters}') = 'array' then p.filters #> '{targets,characters}' else '[]'::jsonb end) c
        where p.enabled group by c having count(distinct p.user_id) >= g order by n desc limit 25) x), '[]'::jsonb),
    'sets', coalesce((select jsonb_agg(jsonb_build_object('set', s, 'people', n) order by n desc) from (
        select s, count(distinct p.user_id) n from public.hunting_profiles p,
               jsonb_array_elements_text(
                 (case when jsonb_typeof(p.filters #> '{targets,sets}') = 'array' then p.filters #> '{targets,sets}' else '[]'::jsonb end) ||
                 (case when jsonb_typeof(p.filters #> '{targets,missing_sets}') = 'array' then p.filters #> '{targets,missing_sets}' else '[]'::jsonb end)) s
        where p.enabled group by s having count(distinct p.user_id) >= g order by n desc limit 25) x), '[]'::jsonb),
    'printings', coalesce((select jsonb_agg(jsonb_build_object('printing', k, 'people', n) order by n desc) from (
        select k, count(distinct p.user_id) n from public.hunting_profiles p,
               jsonb_array_elements_text(case when jsonb_typeof(p.filters #> '{targets,printings}') = 'array' then p.filters #> '{targets,printings}' else '[]'::jsonb end) k
        where p.enabled group by k having count(distinct p.user_id) >= g order by n desc limit 25) x), '[]'::jsonb),
    'average_max_budget', (select case when count(distinct user_id) >= g then round(avg((filters #>> '{budget,max}')::numeric), 2) end
        from public.hunting_profiles where enabled and (filters #>> '{budget,max}') ~ '^[0-9]+(\.[0-9]+)?$'),
    'recommendations_live', (select count(*) from public.hunt_recommendations where status = 'live'),
    'deals_live', (select count(*) from public.hunt_recommendations where status = 'live' and kind = 'deal'),
    'profiles_without_results', (select count(*) from public.hunting_profiles p where p.enabled
        and not exists (select 1 from public.hunt_recommendations r where r.profile_id = p.id and r.status = 'live')),
    'searches_failed', (select count(*) from public.hunt_coverage where not ok),
    'saved', (select count(*) from public.hunt_saved),
    'reports', (select count(*) from public.hunt_feedback where action in ('wrong_printing', 'wrong_language')),
    'purchases_self_reported', (select count(*) from public.hunt_purchases),
    'notifications_sent', (select count(*) from public.hunt_notify_events),
    'search_units', (select count(*) from public.hunt_search_units where users > 0),
    'min_group', g);
end $$;

-- ---------------------------------------------------------------- retention (job only)
-- Removes what has lapsed: expired recommendations and notification log rows older than hunt_retention_days (90),
-- and temporary feedback past its date. Purchases, saved deals and profiles are never pruned.
create or replace function public.hunt_prune() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare d integer := greatest(7, least(730, coalesce((public._setting('hunt_retention_days') #>> '{}')::integer, 90)));
        a integer; b integer; c integer;
begin
  delete from public.hunt_recommendations where status = 'expired' and last_checked < now() - make_interval(days => d);
  get diagnostics a = row_count;
  delete from public.hunt_notify_events where sent_at < now() - make_interval(days => d);
  get diagnostics b = row_count;
  delete from public.hunt_feedback where expires_at is not null and expires_at < now();
  get diagnostics c = row_count;
  return jsonb_build_object('recommendations', a, 'notifications', b, 'feedback', c, 'days', d);
end $$;

revoke all on function public._hunt_allowed(uuid) from public, anon, authenticated;
revoke all on function public._hunt_limit(uuid) from public, anon, authenticated;
revoke all on function public._hunt_me() from public, anon;
grant execute on function public._hunt_me() to authenticated;
revoke all on function public._hunt_profile_guard() from public, anon, authenticated;
revoke all on function public._hunt_feedback_guard() from public, anon, authenticated;
revoke all on function public.hunt_access() from public, anon;
revoke all on function public.hunt_reset_learning() from public, anon;
revoke all on function public.owner_hunt_reports(integer) from public, anon;
revoke all on function public.owner_hunt_stats(integer) from public, anon;
revoke all on function public.hunt_prune() from public, anon, authenticated;
grant execute on function public.hunt_access() to authenticated;
grant execute on function public.hunt_reset_learning() to authenticated;
grant execute on function public.owner_hunt_reports(integer) to authenticated;
grant execute on function public.owner_hunt_stats(integer) to authenticated;
grant execute on function public.hunt_prune() to service_role;

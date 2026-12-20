-- 20 Dec 2026: Owner intelligence (upgrade 6B). ONE FILE for upgrades 6A and 6B: it holds everything in
-- 2026-12-20-market-intelligence.sql (part 1, unchanged) and adds the owner dashboard's tables (part 2).
-- Run this one whether or not you ran the earlier file. Safe to run more than once. No table or column is
-- dropped, no existing row is changed, and the published-recommendation record stays locked against edits.
--
-- Needs (already in the database): public._is_owner(uuid) and public._me_owner() from the earlier updates.
--
-- Everything here is owner-only: no member, Pro or free, and no signed-out visitor can read any of it. The jobs
-- write with the service key (GitHub secret), which is never in the app.
--
-- Part 1 (6A)  pick_records, pick_followups, pick_flags, deal_funnel_days, deal_funnel_reviews, flag_pick(),
--              review_rejection()
-- Part 2 (6B)  more fields on the record (card name, set, how it was matched, approval, versions, conflicts);
--              follow-ups at 24 hours and 60 days as well; pipeline_runs (one row per run, populations kept apart);
--              pipeline_listings (which listings have been seen before); printing_conflicts and its log;
--              algorithm_versions; intel_settings (how long to keep run data)

-- ================================================================ PART 1: upgrade 6A (as already supplied)

-- ---------------------------------------------------------------- intelligent alerts (upgrade 5)
-- The one line from supabase/intelligent-alerts.sql, repeated here so this is the only file to run for the branch.
-- Does nothing if you have already run it.
alter table if exists public.watchlist add column if not exists deal_nm boolean not null default false;

-- ---------------------------------------------------------------- pick_records
create table if not exists public.pick_records (
  id              uuid primary key default gen_random_uuid(),
  rec_key         text not null unique,                 -- eBay listing id | first published (unix time)
  kind            text not null check (kind in ('top', 'solid')),
  listing_id      text not null,
  printing_key    text,                                 -- OneMate's exact printing (t:<tcgplayer id> / j:<Bandai id>)
  num             text,
  lang            text,
  condition       text,
  published_at    timestamptz not null,
  title           text,
  url             text,
  price           numeric,                              -- A$ item price
  post            numeric,                              -- A$ postage
  gst             numeric,                              -- A$ GST estimate (overseas sellers)
  total           numeric,                              -- A$ total purchase cost
  worth           numeric,                              -- A$ estimated market value shown at publication
  savings         numeric,                              -- A$ worth - total
  pct_under       numeric,
  resale_profit   numeric,                              -- A$ estimated resale profit, when one was claimed
  resale_claimed  boolean,
  confidence      integer,                              -- market_value.py's 0-100 for the card that day
  confidence_band text,
  sold_n          integer,                              -- supporting sales
  evidence        jsonb,                                -- sale ids, reasons shown, where the value came from
  algo            text,                                 -- recommendation algorithm version
  tier            integer,
  score           numeric,
  rarity          text,
  liquidity       text,
  fx              numeric,                              -- US$ -> A$ rate on the day
  snapshot        jsonb,                                -- the whole recommendation as published
  recorded_at     timestamptz not null default now()
);
create index if not exists pick_records_published on public.pick_records (published_at desc);

-- ---------------------------------------------------------------- pick_followups
create table if not exists public.pick_followups (
  id                  uuid primary key default gen_random_uuid(),
  record_id           uuid not null references public.pick_records (id),
  horizon_days        integer not null check (horizon_days in (7, 14, 30, 90)),
  assessed_at         timestamptz not null default now(),
  window_from         date not null,                    -- the day after publication
  window_to           date not null,                    -- publication + horizon
  n_sales             integer not null default 0,       -- later confirmed sales of the exact printing
  offers_seen         integer,                          -- accepted offers in the window (not used for the value)
  median_aud          numeric,
  change_vs_cost_pct  numeric,
  change_vs_worth_pct numeric,
  net_outcome_aud     numeric,                          -- after the fees and postage in "assumptions"
  discount_supported  boolean,
  valuation_error_pct numeric,                          -- (value claimed - later median) / later median
  outcome             text not null check (outcome in ('supported_value', 'break_even', 'below_cost', 'insufficient_evidence')),
  outcome_confidence  integer,
  note                text,
  fx                  numeric,
  engine              integer,
  sale_ids            jsonb,
  assumptions         jsonb,
  unique (record_id, horizon_days)
);

-- ---------------------------------------------------------------- pick_flags
create table if not exists public.pick_flags (
  id           uuid primary key default gen_random_uuid(),
  record_id    uuid not null references public.pick_records (id),
  reason       text not null check (reason in ('incorrect_printing', 'wrong_language', 'wrong_condition', 'bad_valuation', 'other', 'cleared')),
  note         text,
  evidence_url text,
  flagged_by   uuid,
  flagged_at   timestamptz not null default now()
);
create index if not exists pick_flags_record on public.pick_flags (record_id, flagged_at desc);

-- ---------------------------------------------------------------- never changed once written
create or replace function public._pick_history_locked() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'The Top Pick record cannot be changed or deleted (%).', tg_table_name;
end $$;

drop trigger if exists pick_records_locked on public.pick_records;
create trigger pick_records_locked before update or delete on public.pick_records
  for each row execute function public._pick_history_locked();
drop trigger if exists pick_records_no_truncate on public.pick_records;
create trigger pick_records_no_truncate before truncate on public.pick_records
  for each statement execute function public._pick_history_locked();

drop trigger if exists pick_followups_locked on public.pick_followups;
create trigger pick_followups_locked before update or delete on public.pick_followups
  for each row execute function public._pick_history_locked();
drop trigger if exists pick_followups_no_truncate on public.pick_followups;
create trigger pick_followups_no_truncate before truncate on public.pick_followups
  for each statement execute function public._pick_history_locked();

drop trigger if exists pick_flags_locked on public.pick_flags;
create trigger pick_flags_locked before update or delete on public.pick_flags
  for each row execute function public._pick_history_locked();
drop trigger if exists pick_flags_no_truncate on public.pick_flags;
create trigger pick_flags_no_truncate before truncate on public.pick_flags
  for each statement execute function public._pick_history_locked();

-- ---------------------------------------------------------------- deal funnel
create table if not exists public.deal_funnel_days (
  day        date primary key,
  runs       integer not null default 0,
  intake     jsonb,                                     -- the day's search results: stages, first / all reasons, examples
  feed       jsonb,                                     -- the feed after the latest run
  updated_at timestamptz not null default now()
);

create table if not exists public.deal_funnel_reviews (
  id          uuid primary key default gen_random_uuid(),
  listing_id  text not null,
  reason      text not null,
  verdict     text not null check (verdict in ('correct', 'too_strict')),
  title       text,
  note        text,
  reviewed_by uuid,
  reviewed_at timestamptz not null default now()
);
create index if not exists deal_funnel_reviews_reason on public.deal_funnel_reviews (reason);

-- ---------------------------------------------------------------- who can do what
alter table public.pick_records        enable row level security;
alter table public.pick_followups      enable row level security;
alter table public.pick_flags          enable row level security;
alter table public.deal_funnel_days    enable row level security;
alter table public.deal_funnel_reviews enable row level security;

revoke all on public.pick_records, public.pick_followups, public.pick_flags,
              public.deal_funnel_days, public.deal_funnel_reviews from public, anon, authenticated;
grant select on public.pick_records, public.pick_followups, public.pick_flags,
                public.deal_funnel_days, public.deal_funnel_reviews to authenticated;
grant select, insert on public.pick_records, public.pick_followups, public.pick_flags to service_role;
grant select, insert, update on public.deal_funnel_days to service_role;
grant select, insert on public.deal_funnel_reviews to service_role;

drop policy if exists "owners read pick records" on public.pick_records;
create policy "owners read pick records" on public.pick_records for select to authenticated
  using (public._is_owner(auth.uid()));
drop policy if exists "owners read pick followups" on public.pick_followups;
create policy "owners read pick followups" on public.pick_followups for select to authenticated
  using (public._is_owner(auth.uid()));
drop policy if exists "owners read pick flags" on public.pick_flags;
create policy "owners read pick flags" on public.pick_flags for select to authenticated
  using (public._is_owner(auth.uid()));
drop policy if exists "owners read deal funnel" on public.deal_funnel_days;
create policy "owners read deal funnel" on public.deal_funnel_days for select to authenticated
  using (public._is_owner(auth.uid()));
drop policy if exists "owners read deal funnel reviews" on public.deal_funnel_reviews;
create policy "owners read deal funnel reviews" on public.deal_funnel_reviews for select to authenticated
  using (public._is_owner(auth.uid()));

-- ---------------------------------------------------------------- the owner's two buttons
create or replace function public.flag_pick(p_record uuid, p_reason text, p_note text default null, p_evidence text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not public._is_owner(auth.uid()) then
    raise exception 'Only the owner can flag a recommendation';
  end if;
  if p_reason not in ('incorrect_printing', 'wrong_language', 'wrong_condition', 'bad_valuation', 'other', 'cleared') then
    raise exception 'Unknown reason';
  end if;
  if p_reason <> 'cleared' and coalesce(btrim(p_note), '') = '' and coalesce(btrim(p_evidence), '') = '' then
    raise exception 'Give a reason or a link as evidence';
  end if;
  if not exists (select 1 from public.pick_records r where r.id = p_record) then
    raise exception 'No such recommendation';
  end if;
  insert into public.pick_flags (record_id, reason, note, evidence_url, flagged_by)
  values (p_record, p_reason, nullif(btrim(p_note), ''), nullif(btrim(p_evidence), ''), auth.uid())
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.flag_pick(uuid, text, text, text) from public, anon;
grant execute on function public.flag_pick(uuid, text, text, text) to authenticated;

create or replace function public.review_rejection(p_listing text, p_reason text, p_verdict text, p_title text default null, p_note text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not public._is_owner(auth.uid()) then
    raise exception 'Only the owner can review a rejected listing';
  end if;
  if p_verdict not in ('correct', 'too_strict') then
    raise exception 'verdict must be correct or too_strict';
  end if;
  if coalesce(btrim(p_listing), '') = '' or coalesce(btrim(p_reason), '') = '' then
    raise exception 'listing and reason are needed';
  end if;
  insert into public.deal_funnel_reviews (listing_id, reason, verdict, title, note, reviewed_by)
  values (btrim(p_listing), btrim(p_reason), p_verdict, left(p_title, 200), nullif(btrim(p_note), ''), auth.uid())
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.review_rejection(text, text, text, text, text) from public, anon;
grant execute on function public.review_rejection(text, text, text, text, text) to authenticated;

-- ================================================================ PART 2: upgrade 6B

-- ---------------------------------------------------------------- more on each published recommendation
-- New columns only (all empty for records written before today). The lock on pick_records still refuses every
-- UPDATE and DELETE, so these are filled once, when the recommendation is recorded.
alter table public.pick_records add column if not exists card_name     text;
alter table public.pick_records add column if not exists set_code      text;
alter table public.pick_records add column if not exists match_method  text;    -- how the listing was tied to its printing
alter table public.pick_records add column if not exists approval      text;    -- owner_approved / not_required / approval_not_set_up
alter table public.pick_records add column if not exists algo_versions jsonb;   -- every part's version on the day
alter table public.pick_records add column if not exists conflict_keys jsonb;   -- open printing conflicts on its card that day

-- ---------------------------------------------------------------- follow-ups at 24 hours and 60 days too
alter table public.pick_followups add column if not exists p25_aud        numeric;   -- typical selling range, low
alter table public.pick_followups add column if not exists p75_aud        numeric;   -- typical selling range, high
alter table public.pick_followups add column if not exists proceeds_aud   numeric;   -- estimated resale proceeds after fees and postage
alter table public.pick_followups add column if not exists engine_version text;
alter table public.pick_followups drop constraint if exists pick_followups_horizon_days_check;
alter table public.pick_followups add constraint pick_followups_horizon_days_check
  check (horizon_days in (1, 7, 14, 30, 60, 90));

-- ---------------------------------------------------------------- settings (how long run data is kept)
create table if not exists public.intel_settings (
  key        text primary key,
  value      jsonb not null,
  updated_at timestamptz not null default now()
);
insert into public.intel_settings (key, value) values
  ('listings_keep_days', '60'),      -- a listing not returned by any search for this long is forgotten
  ('runs_keep_days', '730')          -- per-run rows older than this are removed (the daily funnel rows stay)
on conflict (key) do nothing;

-- ---------------------------------------------------------------- pipeline_runs: one row per run of a job
create table if not exists public.pipeline_runs (
  id          bigint generated always as identity primary key,
  job         text not null default 'ebay-value',
  run_at      timestamptz not null,
  populations jsonb,       -- results / duplicates / unique / new / seen_before / feed / feed_new / feed_retained / first_new
  stages      jsonb,       -- retrieved, parsed, numbered, printing, kept (unique listings of this run)
  first_stop  jsonb,       -- reason -> listings first stopped by it
  any_stop    jsonb,       -- reason -> listings it applies to
  examples    jsonb,       -- a few example listings per reason, with the pipeline's own words
  accepted    jsonb,       -- top / solid / board / eligible / pending, from the feed after the run
  feed_first  jsonb,       -- the feed's listings against the Top Pick rules: first reason -> count
  usage       jsonb,       -- measured: eBay calls, sold searches, photo checks, language reads, the caps in force
  versions    jsonb,       -- algorithm versions in force
  seconds     numeric,
  recorded_at timestamptz not null default now(),
  unique (job, run_at)
);
create index if not exists pipeline_runs_at on public.pipeline_runs (run_at desc);

-- ---------------------------------------------------------------- pipeline_listings: has this listing been seen before?
create table if not exists public.pipeline_listings (
  listing_id text primary key,
  first_seen timestamptz not null default now(),
  last_seen  timestamptz not null default now(),
  times_seen integer not null default 1
);
create index if not exists pipeline_listings_first on public.pipeline_listings (first_seen);
create index if not exists pipeline_listings_last on public.pipeline_listings (last_seen);

-- The deal job calls this once a run with every listing its searches returned. It answers which of them no earlier
-- run had returned, counts the others as looked at again, and clears out rows past their keep time.
create or replace function public.funnel_seen(p_ids text[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_new jsonb; v_keep integer; v_runs integer;
begin
  with ins as (
    insert into public.pipeline_listings (listing_id)
    select distinct i from unnest(coalesce(p_ids, '{}'::text[])) as t(i) where coalesce(i, '') <> ''
    on conflict (listing_id) do update set last_seen = now(), times_seen = public.pipeline_listings.times_seen + 1
    returning listing_id, (xmax = 0) as is_new
  )
  select coalesce(jsonb_agg(listing_id) filter (where is_new), '[]'::jsonb) into v_new from ins;
  select coalesce((select (value #>> '{}')::integer from public.intel_settings where key = 'listings_keep_days'), 60) into v_keep;
  select coalesce((select (value #>> '{}')::integer from public.intel_settings where key = 'runs_keep_days'), 730) into v_runs;
  delete from public.pipeline_listings where last_seen < now() - make_interval(days => greatest(v_keep, 1));
  delete from public.pipeline_runs where run_at < now() - make_interval(days => greatest(v_runs, 30));
  return jsonb_build_object('new', v_new);
end $$;
revoke all on function public.funnel_seen(text[]) from public, anon, authenticated;
grant execute on function public.funnel_seen(text[]) to service_role;

-- The owner page's counts of different listings, for a period (the populations a run row can't give by itself).
create or replace function public.owner_listing_counts(p_from timestamptz default null, p_to timestamptz default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public._is_owner(auth.uid()) then
    raise exception 'Only the owner can see this';
  end if;
  return (
    select jsonb_build_object(
      'first_seen_in_period', count(*) filter (where (p_from is null or first_seen >= p_from) and (p_to is null or first_seen < p_to)),
      'seen_in_period', count(*) filter (where (p_from is null or last_seen >= p_from) and (p_to is null or first_seen < p_to)),
      'rechecked', count(*) filter (where times_seen > 1 and (p_from is null or last_seen >= p_from) and (p_to is null or first_seen < p_to)),
      'checks', coalesce(sum(times_seen) filter (where (p_from is null or last_seen >= p_from) and (p_to is null or first_seen < p_to)), 0),
      'remembered', count(*),
      'keep_days', coalesce((select (value #>> '{}')::integer from public.intel_settings where key = 'listings_keep_days'), 60))
    from public.pipeline_listings);
end $$;
revoke all on function public.owner_listing_counts(timestamptz, timestamptz) from public, anon;
grant execute on function public.owner_listing_counts(timestamptz, timestamptz) to authenticated;

create or replace function public.owner_set_intel(p_key text, p_value integer)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not public._is_owner(auth.uid()) then
    raise exception 'Only the owner can change this';
  end if;
  if p_key not in ('listings_keep_days', 'runs_keep_days') then
    raise exception 'Unknown setting';
  end if;
  if p_value is null or p_value < 7 or p_value > 3650 then
    raise exception 'Between 7 and 3650 days';
  end if;
  insert into public.intel_settings (key, value, updated_at) values (p_key, to_jsonb(p_value), now())
  on conflict (key) do update set value = excluded.value, updated_at = now();
  return true;
end $$;
revoke all on function public.owner_set_intel(text, integer) from public, anon;
grant execute on function public.owner_set_intel(text, integer) to authenticated;

-- ---------------------------------------------------------------- printing_conflicts
-- One row per conflict found by printing_conflicts.py: the same eBay sale under two printings, or a graded sale in
-- a raw price. The job writes the detection columns; the owner's columns (status, note, resolution) are only ever
-- written by resolve_conflict(). The sales themselves are never deleted: this is a record about them.
create table if not exists public.printing_conflicts (
  conflict_key  text primary key,                     -- pipeline:kind:printing keys
  pipeline      text not null check (pipeline in ('ledger', 'comps')),
  kind          text not null,
  printing_keys jsonb not null,
  cards         jsonb,                                -- number, name, set, rarity, language of each printing
  sale_ids      jsonb,                                -- shared eBay item numbers (up to 40; sale_count is exact)
  sale_count    integer not null default 0,
  sale_sig      text,                                 -- changes when the set of shared sales changes
  impact        jsonb,                                -- per printing: median with and without the shared sales
  quarantined   boolean not null default false,       -- true = the shared sales are already held out of the value
  recommended   text,
  detector      integer,
  first_seen    date not null default current_date,
  last_seen     date,
  status        text not null default 'open' check (status in ('open', 'investigating', 'resolved', 'not_a_conflict', 'reopened')),
  note          text,
  resolved_by   uuid,
  resolved_at   timestamptz,
  updated_at    timestamptz not null default now()
);
create index if not exists printing_conflicts_status on public.printing_conflicts (status, last_seen desc);

-- A settled conflict that gains or loses shared sales is put back in front of the owner.
create or replace function public._conflict_reopen() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  if new.sale_sig is distinct from old.sale_sig and old.status in ('resolved', 'not_a_conflict') and new.status = old.status then
    new.status := 'reopened';
  end if;
  return new;
end $$;
drop trigger if exists printing_conflicts_reopen on public.printing_conflicts;
create trigger printing_conflicts_reopen before update on public.printing_conflicts
  for each row execute function public._conflict_reopen();

-- Every decision the owner records, kept for good (rows are only ever added).
create table if not exists public.printing_conflict_log (
  id           uuid primary key default gen_random_uuid(),
  conflict_key text not null references public.printing_conflicts (conflict_key),
  status       text not null,
  note         text,
  sale_sig     text,
  decided_by   uuid,
  decided_at   timestamptz not null default now()
);
create index if not exists printing_conflict_log_key on public.printing_conflict_log (conflict_key, decided_at desc);
drop trigger if exists printing_conflict_log_locked on public.printing_conflict_log;
create trigger printing_conflict_log_locked before update or delete on public.printing_conflict_log
  for each row execute function public._pick_history_locked();

create or replace function public.resolve_conflict(p_key text, p_status text, p_note text default null)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_sig text;
begin
  if not public._is_owner(auth.uid()) then
    raise exception 'Only the owner can record a resolution';
  end if;
  if p_status not in ('open', 'investigating', 'resolved', 'not_a_conflict') then
    raise exception 'Unknown status';
  end if;
  if p_status in ('resolved', 'not_a_conflict') and coalesce(btrim(p_note), '') = '' then
    raise exception 'Say what you found';
  end if;
  select sale_sig into v_sig from public.printing_conflicts where conflict_key = p_key;
  if not found then
    raise exception 'No such conflict';
  end if;
  update public.printing_conflicts
     set status = p_status, note = nullif(btrim(p_note), ''),
         resolved_by = case when p_status in ('resolved', 'not_a_conflict') then auth.uid() end,
         resolved_at = case when p_status in ('resolved', 'not_a_conflict') then now() end
   where conflict_key = p_key;
  insert into public.printing_conflict_log (conflict_key, status, note, sale_sig, decided_by)
  values (p_key, p_status, nullif(btrim(p_note), ''), v_sig, auth.uid());
  return true;
end $$;
revoke all on function public.resolve_conflict(text, text, text) from public, anon;
grant execute on function public.resolve_conflict(text, text, text) to authenticated;

-- ---------------------------------------------------------------- algorithm_versions
create table if not exists public.algorithm_versions (
  component  text not null,
  version    text not null,
  label      text,
  notes      text,
  first_seen timestamptz not null default now(),
  primary key (component, version)
);

-- ---------------------------------------------------------------- who can do what (part 2)
alter table public.intel_settings        enable row level security;
alter table public.pipeline_runs         enable row level security;
alter table public.pipeline_listings     enable row level security;
alter table public.printing_conflicts    enable row level security;
alter table public.printing_conflict_log enable row level security;
alter table public.algorithm_versions    enable row level security;

revoke all on public.intel_settings, public.pipeline_runs, public.pipeline_listings, public.printing_conflicts,
              public.printing_conflict_log, public.algorithm_versions from public, anon, authenticated;
grant select on public.intel_settings, public.pipeline_runs, public.printing_conflicts,
                public.printing_conflict_log, public.algorithm_versions to authenticated;
grant select, insert on public.pipeline_runs, public.algorithm_versions to service_role;
grant select, insert, update on public.printing_conflicts to service_role;
grant select on public.intel_settings, public.printing_conflict_log, public.pipeline_listings to service_role;

drop policy if exists "owners read intel settings" on public.intel_settings;
create policy "owners read intel settings" on public.intel_settings for select to authenticated
  using (public._is_owner(auth.uid()));
drop policy if exists "owners read pipeline runs" on public.pipeline_runs;
create policy "owners read pipeline runs" on public.pipeline_runs for select to authenticated
  using (public._is_owner(auth.uid()));
drop policy if exists "owners read printing conflicts" on public.printing_conflicts;
create policy "owners read printing conflicts" on public.printing_conflicts for select to authenticated
  using (public._is_owner(auth.uid()));
drop policy if exists "owners read printing conflict log" on public.printing_conflict_log;
create policy "owners read printing conflict log" on public.printing_conflict_log for select to authenticated
  using (public._is_owner(auth.uid()));
drop policy if exists "owners read algorithm versions" on public.algorithm_versions;
create policy "owners read algorithm versions" on public.algorithm_versions for select to authenticated
  using (public._is_owner(auth.uid()));

-- To undo part 2 (only if you really mean to lose it): drop the tables intel_settings, pipeline_runs,
-- pipeline_listings, printing_conflict_log, printing_conflicts, algorithm_versions; the functions funnel_seen,
-- owner_listing_counts, owner_set_intel, resolve_conflict, _conflict_reopen; and the ten added columns. The jobs
-- carry on without them (they skip quietly). Part 1's tables can stay: nothing else refers to them.

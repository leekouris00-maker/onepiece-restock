-- 20 Dec 2026: Market intelligence (upgrade 6). The Top Pick performance record, its follow-ups and owner flags,
-- and the deal rejection funnel. One file. Safe to run more than once. Nothing existing is changed or dropped
-- (one column is added to watchlist for upgrade 5's alerts, see below).
--
-- Needs (already in the database): public._is_owner(uuid) and public._me_owner() from the earlier updates.
--
-- What the app and the jobs do with it:
--   pick_records        one row per published recommendation, written once by ebay_value.py (service key) at the
--                       moment it goes live. UPDATE, DELETE and TRUNCATE are refused for everyone, the service
--                       key included, so the snapshot members saw can't be edited or removed afterwards.
--   pick_followups      what the market did 7 / 14 / 30 / 90 days later (pick_tracker.py). One row per
--                       recommendation and horizon, also never changed once written.
--   pick_flags          the owner's corrections (e.g. "incorrect printing") with a reason and evidence. Added
--                       beside the record, never over it. The newest flag for a recommendation is the one in force;
--                       reason 'cleared' withdraws an earlier flag.
--   deal_funnel_days    one row a day: where the day's eBay listings stopped in the deal pipeline.
--   deal_funnel_reviews the owner's verdict on a rejected example ("correct" or "too strict").
-- Everything here is owner-only: no member, Pro or free, and no signed-out visitor can read any of it.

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

-- To undo (only if you really mean to lose the history): drop the five tables, the two functions above and
-- public._pick_history_locked(). Nothing else in the database refers to them.

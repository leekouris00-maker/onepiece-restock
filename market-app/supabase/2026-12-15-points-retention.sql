-- OneMate 15 Dec 2026: points worth spending and reasons to come back. No new spendable points anywhere.
--   * Shop items you can buy again: +10 scans this month (150), +1 price alert (150, up to 5), 24 hours of Pro (200),
--     streak repair (200, fills one missed day from the last 2 days, 2 a month, pays no points).
--   * Monthly voyage: days checked in + weekly bounties claimed this month; 5 stops that pay bounty only.
--   * Welcome back: after 7+ days away, check in on 3 days within a week for bounty and 3 days of Pro. Once every 60 days.
--   * Treasure chests: points spent so far (shown on Rewards, the shop and trade lists).
-- Run on the iPhone as parts/2026-12-15-part1..10.sql, one at a time, in order. Safe to run again.
-- my_points becomes a wrapper round _my_points_v4. A later file that changes my_points must keep econ_v, spent,
-- alerts_extra, repairs, comeback and voyage (and everything the earlier wrappers add).

-- ---------- Part 1 of 10: shop items you can buy again, and the tables they use ----------
insert into public.shop_items (id, label, cost, aud, sort, active, kind, pro_only, once, sub) values
  ('scans10', '+10 scans this month', 150, 0, 62, true, 'digital', false, false, 'Ten more camera scans, until the month resets'),
  ('alert1', '+1 price alert', 150, 0, 63, true, 'digital', false, false, 'One more price alert, for good. Up to 5'),
  ('pass1', '24 hours of Pro', 200, 0, 64, true, 'digital', false, false, 'Every Pro feature for a day. Not while you already have Pro'),
  ('repair', 'Streak repair', 200, 0, 65, true, 'digital', false, false, 'Fills in one day you missed, so your streak carries on')
on conflict (id) do update set label = excluded.label, cost = excluded.cost, active = true, kind = 'digital',
  pro_only = false, once = false, sub = excluded.sub;
create table if not exists public.scan_extra (
  user_id uuid not null references auth.users on delete cascade,
  month date not null,
  n integer not null default 0,
  primary key (user_id, month)
);
create table if not exists public.comebacks (
  user_id uuid not null references auth.users on delete cascade,
  day date not null,
  created_at timestamptz not null default now(),
  primary key (user_id, day)
);
alter table public.scan_extra enable row level security;
alter table public.comebacks enable row level security;
revoke all on public.scan_extra from anon, authenticated;
revoke all on public.comebacks from anon, authenticated;
grant all on public.scan_extra to service_role;
grant all on public.comebacks to service_role;
alter table public.checkins add column if not exists patched boolean not null default false;

-- ---------- Part 2 of 10: the scan allowance counts scans bought with points ----------
create or replace function public._scan_limit(uid uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select public._scan_free() + coalesce((select n from public.scan_extra
    where user_id = uid and month = date_trunc('month', public._mel_today())::date), 0)
$$;
revoke all on function public._scan_limit(uuid) from public, anon, authenticated;
create or replace function public._scan_info(uid uuid, used integer) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'unlimited', public._has_pro(uid),
    'limit', public._scan_limit(uid),
    'extra', public._scan_limit(uid) - public._scan_free(),
    'used', used,
    'left', case when public._has_pro(uid) then null else greatest(0, public._scan_limit(uid) - used) end,
    'resets', (date_trunc('month', public._mel_today()) + interval '1 month')::date)
$$;
create or replace function public.use_scan() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); m date := date_trunc('month', public._mel_today())::date; used integer;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  insert into public.scan_usage (user_id, month, n) values (uid, m, 0) on conflict do nothing;
  select n into used from public.scan_usage where user_id = uid and month = m for update;
  if not public._has_pro(uid) and used >= public._scan_limit(uid) then
    return public._scan_info(uid, used) || jsonb_build_object('ok', false);
  end if;
  update public.scan_usage set n = least(n + 1, 100000) where user_id = uid and month = m returning n into used;
  return public._scan_info(uid, used) || jsonb_build_object('ok', true);
end $$;

-- ---------- Part 3 of 10: +10 scans and +1 price alert (run inside the swap: a refusal takes no points) ----------
create or replace function public._buy_scans() returns trigger
language plpgsql security definer set search_path = '' as $$
declare m date := date_trunc('month', public._mel_today())::date;
begin
  if public._has_pro(new.user_id) then raise exception 'You have unlimited scans right now'; end if;
  insert into public.scan_extra (user_id, month, n) values (new.user_id, m, 10)
  on conflict (user_id, month) do update set n = public.scan_extra.n + 10;
  return new;
end $$;
create or replace function public._buy_alert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.redemptions where user_id = new.user_id and item = 'alert1' and status = 'sent') >= 5 then
    raise exception 'You have all 5 extra price alerts';
  end if;
  return new;
end $$;
-- 24 hours of Pro: never while a membership, trial or pass is running
create or replace function public._buy_pass1() returns trigger
language plpgsql security definer set search_path = '' as $$
declare m record;
begin
  if not public._pro_live() then raise exception 'Everyone has Pro features right now'; end if;
  select * into m from public.members where user_id = new.user_id;
  if m.user_id is not null and m.until > now() then
    raise exception 'You already have Pro until %', to_char(m.until at time zone 'Australia/Melbourne', 'FMDD Mon'); end if;
  insert into public.members (user_id, source, until, status, note, updated_at)
  values (new.user_id, 'pass', now() + interval '24 hours', 'pass', '24 hours of Pro from points', now())
  on conflict (user_id) do update set source = 'pass', until = excluded.until, status = 'pass', note = excluded.note, updated_at = now();
  return new;
end $$;

-- ---------- Part 4 of 10: streak repair (fills one missed day from the last 2 days; pays no points; 2 a month) ----------
create or replace function public._buy_repair() returns trigger
language plpgsql security definer set search_path = '' as $$
declare uid uuid := new.user_id; today date := public._mel_today(); d date; s0 integer; s1 integer;
begin
  if (select count(*) from public.checkins where user_id = uid and patched
       and day >= date_trunc('month', today)::date) >= 2 then
    raise exception 'Two streak repairs a month is the limit';
  end if;
  select max(g::date) into d from generate_series(today - 2, today - 1, interval '1 day') g
   where not exists (select 1 from public.checkins c where c.user_id = uid and c.day = g::date);
  s0 := (public._streak(uid, today)).n;
  if d is not null then
    insert into public.checkins (user_id, day, patched) values (uid, d, true);
    s1 := (public._streak(uid, today)).n;
  end if;
  if d is null or s1 <= s0 + 1 then
    raise exception 'Nothing to repair: it fills one missed day from the last 2 days';
  end if;
  return new;
end $$;

-- ---------- Part 5 of 10: the monthly voyage (bounty only; days you check in + weekly bounties you claim) ----------
create or replace function public._voy_steps() returns table (n integer, knots integer, amt integer, label text)
language sql immutable set search_path = '' as $$
  values (1, 3, 25, 'Set sail'), (2, 7, 50, 'Open water'), (3, 12, 100, 'Halfway'),
         (4, 18, 175, 'Last island'), (5, 25, 300, 'Voyage complete')
$$;
create or replace function public._voy_knots(uid uuid) returns integer
language sql stable security definer set search_path = '' as $$
  with m as (select date_trunc('month', public._mel_today())::date as a)
  select ((select count(*) from public.checkins c, m where c.user_id = uid and c.day >= m.a and not c.patched)
        + (select count(*) from public.quest_claims q, m where q.user_id = uid
            and (q.created_at at time zone 'Australia/Melbourne')::date >= m.a))::integer
$$;
revoke all on function public._voy_knots(uuid) from public, anon, authenticated;
create or replace function public.claim_voyage(stop integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); r record; today date := public._mel_today();
begin
  if uid is null then raise exception 'Sign in first'; end if;
  select * into r from public._voy_steps() s where s.n = stop;
  if r.n is null then raise exception 'No stop like that'; end if;
  if public._voy_knots(uid) < r.knots then raise exception 'Not that far yet'; end if;
  insert into public.bounty_log (user_id, delta, label, ref)
  values (uid, r.amt, to_char(today, 'FMMonth') || ' voyage: ' || r.label, 'voy:' || to_char(today, 'YYYY-MM') || ':' || r.n)
  on conflict (user_id, ref) do nothing;
  return public.my_points();
end $$;
revoke all on function public.claim_voyage(integer) from public, anon;
grant execute on function public.claim_voyage(integer) to authenticated;

-- ---------- Part 6 of 10: welcome back (7+ days away, then 3 check-in days within a week; once every 60 days) ----------
create or replace function public._comeback(uid uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare today date := public._mel_today(); r date; n integer;
begin
  select x.day into r
    from (select day, lag(day) over (order by day) as prev from public.checkins where user_id = uid) x
   where x.day > today - 7 and x.prev is not null and x.day - x.prev > 7
   order by x.day desc limit 1;
  if r is null then return null; end if;
  if exists (select 1 from public.comebacks where user_id = uid and day > r - 60 and day <> r) then return null; end if;
  select count(*) into n from public.checkins where user_id = uid and day between r and r + 6;
  return jsonb_build_object('from', r, 'days', n, 'need', 3, 'until', r + 6,
    'claimed', exists (select 1 from public.comebacks where user_id = uid and day = r));
end $$;
revoke all on function public._comeback(uuid) from public, anon, authenticated;

-- ---------- Part 7 of 10: claim the welcome-back bonus (bounty, and 3 days of Pro if you have none) ----------
create or replace function public.claim_comeback() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); b jsonb; added integer; pro boolean := false;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  b := public._comeback(uid);
  if b is null then raise exception 'No welcome-back bonus right now'; end if;
  if (b ->> 'days')::integer < 3 then raise exception 'Check in on 3 days first'; end if;
  insert into public.comebacks (user_id, day) values (uid, (b ->> 'from')::date) on conflict do nothing;
  get diagnostics added = row_count;
  if added > 0 then
    insert into public.bounty_log (user_id, delta, label, ref)
    values (uid, 100, 'Welcome back', 'back:' || (b ->> 'from')) on conflict (user_id, ref) do nothing;
    if public._pro_live() and not public._has_pro(uid) then
      insert into public.members (user_id, source, until, status, note, updated_at)
      values (uid, 'pass', now() + interval '3 days', 'pass', 'Welcome back: 3 days of Pro', now())
      on conflict (user_id) do update set source = 'pass', until = excluded.until, status = 'pass',
        note = excluded.note, updated_at = now();
      pro := true;
    end if;
  end if;
  return public.my_points() || jsonb_build_object('claimed', added > 0, 'pro_days', case when pro then 3 else 0 end);
end $$;
revoke all on function public.claim_comeback() from public, anon;
grant execute on function public.claim_comeback() to authenticated;

-- ---------- Part 8 of 10: points spent so far, and switching on the four new shop items ----------
create or replace function public._spent(uid uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select greatest(0, -coalesce(sum(delta), 0))::integer from public.points_ledger
   where user_id = uid and kind in ('redeem','refund')
$$;
revoke all on function public._spent(uuid) from public, anon, authenticated;
drop trigger if exists redemptions_buy_scans on public.redemptions;
create trigger redemptions_buy_scans before insert on public.redemptions
  for each row when (new.item = 'scans10') execute function public._buy_scans();
drop trigger if exists redemptions_buy_alert on public.redemptions;
create trigger redemptions_buy_alert before insert on public.redemptions
  for each row when (new.item = 'alert1') execute function public._buy_alert();
drop trigger if exists redemptions_buy_pass1 on public.redemptions;
create trigger redemptions_buy_pass1 before insert on public.redemptions
  for each row when (new.item = 'pass1') execute function public._buy_pass1();
drop trigger if exists redemptions_buy_repair on public.redemptions;
create trigger redemptions_buy_repair before insert on public.redemptions
  for each row when (new.item = 'repair') execute function public._buy_repair();
revoke all on function public._buy_scans() from public, anon, authenticated;
revoke all on function public._buy_alert() from public, anon, authenticated;
revoke all on function public._buy_pass1() from public, anon, authenticated;
revoke all on function public._buy_repair() from public, anon, authenticated;

-- ---------- Part 9 of 10: tells the app (econ_v 1: spent, extra alerts, repairs, welcome back, voyage) ----------
do $$ begin
  if to_regprocedure('public._my_points_v4()') is null then
    alter function public.my_points() rename to _my_points_v4;
  end if;
end $$;
create or replace function public.my_points() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); today date := public._mel_today(); mon text := to_char(public._mel_today(), 'YYYY-MM');
begin
  return public._my_points_v4() || jsonb_build_object('econ_v', 1, 'spent', public._spent(uid),
    'alerts_extra', (select count(*) from public.redemptions where user_id = uid and item = 'alert1' and status = 'sent'),
    'repairs', (select count(*) from public.checkins where user_id = uid and patched and day >= date_trunc('month', today)::date),
    'comeback', public._comeback(uid),
    'voyage', jsonb_build_object('month', mon, 'knots', public._voy_knots(uid),
      'got', coalesce((select jsonb_agg(split_part(ref, ':', 3)::integer) from public.bounty_log
                        where user_id = uid and ref like 'voy:' || mon || ':%'), '[]'::jsonb),
      'done', (select count(*) from public.bounty_log where user_id = uid and ref like 'voy:%:5')));
end $$;
revoke all on function public._my_points_v4() from public, anon, authenticated;
revoke all on function public.my_points() from public, anon;
grant execute on function public.my_points() to authenticated;

-- ---------- Part 10 of 10: trade lists show the owner’s treasure chest (points spent) ----------
do $$ begin
  if to_regprocedure('public._get_trade_list_v2(text)') is null then
    alter function public.get_trade_list(text) rename to _get_trade_list_v2;
  end if;
end $$;
create or replace function public.get_trade_list(lid text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r jsonb := public._get_trade_list_v2(lid); u uuid;
begin
  if r is null or r -> 'poster' is null then return r; end if;
  select user_id into u from public.trade_lists where id = lid;
  return jsonb_set(r, '{poster,spent}', to_jsonb(public._spent(u)));
end $$;
revoke all on function public._get_trade_list_v2(text) from public, anon, authenticated;
revoke all on function public.get_trade_list(text) from public;
grant execute on function public.get_trade_list(text) to anon, authenticated;


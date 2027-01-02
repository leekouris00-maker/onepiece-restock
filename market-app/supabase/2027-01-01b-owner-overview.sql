-- OneMate · the numbers behind the Owner dashboard's "At a glance" page (1 Jan 2027).
-- Run once in Supabase → SQL Editor. Safe to run again. It only adds one function; no table is made or changed.
--
-- owner_overview(p_from, p_to): one answer for the owner's charts, counted from rows that already exist:
--   series      one line per Melbourne day: new accounts, and accounts that used the app (opened it or checked in)
--   cards       cards added to collections per day (by the day on the card's row; removed cards are no longer counted)
--   scans       scanner reads per day (scan_log)
--   people      accounts in all, before the period, new in the period and in the same number of days before it, active
--   retention   of the people who signed up long enough ago, how many came back (the same rule as owner_stats)
--   pro         who pays now (Stripe / Apple / Google), who is on the free trial, gifted, and trials that ran out
--   money       paid store orders in the period (A$, refunds left out). Pro income is NOT here: the database doesn't
--               hold what each member pays, only that they are a member.
--   todo        things waiting for the owner (swaps, trade reports, binder photos, store asks, orders to post, errors)
--   features    what people used in the period
-- Only the owner can call it (checked inside). Every part that needs a table from a later file is skipped when that
-- table isn't there yet, so this works whichever of the other files have been run.
-- Needs 2026-11-25-rewards.sql (usage, checkins, _mel_today) and 2026-11-29-earn.sql (_me_owner).

create or replace function public.owner_overview(p_from date default null, p_to date default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  today date := public._mel_today();
  d0 date; d1 date; span integer; p0 date;
  res jsonb; part jsonb;
begin
  if not coalesce(public._me_owner(), false) then raise exception 'Only the owner can see this'; end if;
  d1 := least(coalesce(p_to, today), today);
  d0 := coalesce(p_from, (select min((created_at at time zone 'Australia/Melbourne')::date) from auth.users), d1);
  if d0 > d1 then d0 := d1; end if;
  if d1 - d0 > 399 then d0 := d1 - 399; end if;              -- at most 400 days of daily points
  span := d1 - d0 + 1; p0 := d0 - span;                             -- the same number of days just before the period

  with su as (
    select (created_at at time zone 'Australia/Melbourne')::date as day from auth.users
  ), act as (
    select user_id, day from public.usage where day between p0 and d1
    union select user_id, day from public.checkins where day between p0 and d1
  ), u as (
    select id, (created_at at time zone 'Australia/Melbourne')::date as s from auth.users
  ), allact as (
    select user_id, day from public.usage union select user_id, day from public.checkins
  ), ret as (
    select
      count(*) filter (where s <= today - 1) as e1,
      count(*) filter (where s <= today - 1 and exists (select 1 from allact a where a.user_id = u.id and a.day = u.s + 1)) as r1,
      count(*) filter (where s <= today - 7) as e7,
      count(*) filter (where s <= today - 7 and exists (select 1 from allact a where a.user_id = u.id and a.day between u.s + 7 and u.s + 13)) as r7,
      count(*) filter (where s <= today - 30) as e30,
      count(*) filter (where s <= today - 30 and exists (select 1 from allact a where a.user_id = u.id and a.day between u.s + 30 and u.s + 59)) as r30
    from u
  )
  select jsonb_build_object(
    'today', today, 'from', d0, 'to', d1, 'days', span, 'all_time', p_from is null,
    'series', (select jsonb_agg(jsonb_build_object('day', g::date,
                  'signups', (select count(*) from su where su.day = g::date),
                  'active', (select count(distinct user_id) from act where act.day = g::date)) order by g)
               from generate_series(d0, d1, interval '1 day') g),
    'people', jsonb_build_object(
      'total', (select count(*) from su),
      'before', (select count(*) from su where day < d0),
      'new', (select count(*) from su where day between d0 and d1),
      'new_prev', case when p_from is null then null else (select count(*) from su where day between p0 and d0 - 1) end,
      'active', (select count(distinct user_id) from act where day between d0 and d1),
      'active_prev', case when p_from is null then null else (select count(distinct user_id) from act where day between p0 and d0 - 1) end,
      'active_today', (select count(distinct user_id) from act where day = today)),
    'retention', (select jsonb_build_object('d1', jsonb_build_array(r1, e1), 'd7', jsonb_build_array(r7, e7), 'd30', jsonb_build_array(r30, e30)) from ret),
    'features', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'people', p, 'times', t) order by p desc, t desc)
                          from (select name, count(distinct user_id) p, sum(n) t from public.usage where day between d0 and d1 group by name) f), '[]'::jsonb)
  ) into res;

  -- cards added to collections, per day and in all
  begin
    select jsonb_build_object(
      'by_day', coalesce((select jsonb_object_agg(day, q) from (select added as day, sum(qty) q from public.owned where status = 'owned' and added between d0 and d1 group by added) x), '{}'::jsonb),
      'total', (select coalesce(sum(qty), 0) from public.owned where status = 'owned'),
      'people', (select count(distinct user_id) from public.owned where status = 'owned'),
      'added', (select coalesce(sum(qty), 0) from public.owned where status = 'owned' and added between d0 and d1)) into part;
    res := res || jsonb_build_object('cards', part);
  exception when undefined_table or undefined_column then null; end;

  -- scanner reads per day
  begin
    select jsonb_build_object(
      'by_day', coalesce((select jsonb_object_agg(day, q) from (select day, sum(n) q from public.scan_log where day between d0 and d1 group by day) x), '{}'::jsonb),
      'total', (select coalesce(sum(n), 0) from public.scan_log where day between d0 and d1),
      'people', (select count(distinct user_id) from public.scan_log where day between d0 and d1 and n > 0)) into part;
    res := res || jsonb_build_object('scans', part);
  exception when undefined_table or undefined_column then null; end;

  -- Pro: who pays, who is trying it, who was given it
  begin
    select jsonb_build_object(
      'live', public._pro_live(),
      'paying', count(*) filter (where source in ('stripe', 'apple', 'google') and until > now()),
      'stripe', count(*) filter (where source = 'stripe' and until > now()),
      'apple', count(*) filter (where source = 'apple' and until > now()),
      'google', count(*) filter (where source = 'google' and until > now()),
      'trial', count(*) filter (where source = 'trial' and until > now()),
      'gift', count(*) filter (where source in ('gift', 'pass') and until > now()),
      'trial_ended', count(*) filter (where source = 'trial' and until <= now()),
      'stopped_paying', count(*) filter (where source in ('stripe', 'apple', 'google') and until <= now()),
      'trial_ending_3d', count(*) filter (where source = 'trial' and until > now() and until <= now() + interval '3 days'))
    into part from public.members;
    res := res || jsonb_build_object('pro', part);
  exception when undefined_table or undefined_column or undefined_function then null; end;

  -- store orders paid for in the period (refunds left out)
  begin
    select jsonb_build_object(
      'sales', coalesce(sum(amount) filter (where (paid_at at time zone 'Australia/Melbourne')::date between d0 and d1), 0),
      'orders', count(*) filter (where (paid_at at time zone 'Australia/Melbourne')::date between d0 and d1),
      'sales_prev', case when p_from is null then null else coalesce(sum(amount) filter (where (paid_at at time zone 'Australia/Melbourne')::date between p0 and d0 - 1), 0) end,
      'sales_all', coalesce(sum(amount), 0), 'orders_all', count(*))
    into part from public.store_payments where status <> 'refunded';
    res := res || jsonb_build_object('money', part);
  exception when undefined_table or undefined_column then null; end;

  -- waiting for the owner
  part := '{}'::jsonb;
  begin part := part || jsonb_build_object('swaps', (select count(*) from public.redemptions where status = 'requested')); exception when undefined_table or undefined_column then null; end;
  begin part := part || jsonb_build_object('reports', (select count(*) from public.trade_reports where not done)); exception when undefined_table or undefined_column then null; end;
  begin part := part || jsonb_build_object('photos', (select count(*) from public.trade_proofs where status = 'new')); exception when undefined_table or undefined_column then null; end;
  begin part := part || jsonb_build_object('asks', (select count(*) from public.store_requests where status = 'new')); exception when undefined_table or undefined_column then null; end;
  begin part := part || jsonb_build_object('orders', (select count(*) from public.store_payments where status = 'paid')); exception when undefined_table or undefined_column then null; end;
  begin part := part || jsonb_build_object('errors', (select count(*) from public.app_errors)); exception when undefined_table or undefined_column then null; end;
  res := res || jsonb_build_object('todo', part);

  return res;
end $$;

revoke all on function public.owner_overview(date, date) from public, anon;
grant execute on function public.owner_overview(date, date) to authenticated;

select 'owner_overview is ready' as result;

-- OneMate: points economy update (12 Dec 2026). Paste this whole file into Supabase > SQL Editor > New query, then Run.
-- Safe to run again (the balance top-up only ever happens once). Needs every earlier file, including
-- 2026-11-29-earn-rates.sql, 2026-11-30-pro-tiers.sql, 2026-12-05-referrals.sql and 2026-12-08e-pro-trial.sql.
--
-- What changes:
--   * Shop prices move from 100 points = A$1 to 750 points = A$1 (app_settings.points_per_aud; earning stays the same).
--   * Everyone's balance at the moment this runs is multiplied by 7.5 (one "Points rate change" row each), and swaps
--     still waiting to be sent are re-priced the same way, so nobody loses shop value. That keeps the Rewards terms'
--     promise (changes get 30 days' notice) without making anyone wait. Bounty and ranks don't change.
--   * Store credit becomes a discount on a store order (A$5 off A$40+, A$10 off A$80+, A$25 off A$200+), one per order.
--   * Packs and singles come with a paid store order, or are posted alone for a postage fee (A$8.50 tracked).
--     A single pack only comes with an order over A$50; posted alone, packs come as a 3-pack.
--   * Store discounts and physical items are Pro-only (free accounts can look, the app shows Pro).
--   * The Rewards terms promise 30 days' notice on what the shop costs, so the new shop RULES (Pro-only, minimum orders,
--     postage on items posted alone) start on 11 Jan 2027 (app_settings.shop_rules_from). Until then a swap follows the
--     old rules: anyone can swap, store credit works on any order, posting is free. The app shows the notice.
--   * New digital rewards anyone can unlock straight away (no 30-day wait): 2 poster frames, a holographic card
--     border, +5 price alerts, 7 days of Pro (once per account, only when you don't already have Pro).
--   * Your wanted poster's card and frame are saved to your account (poster_prefs).
--   * my_points also returns this month's points and, for free accounts, what Pro would have earned ("Pro Vault").

-- ---------- settings ----------
insert into public.app_settings (key, value, updated_at) values ('points_per_aud', '750'::jsonb, now()) on conflict (key) do nothing;
insert into public.app_settings (key, value, updated_at) values ('shop_rules_from', '"2027-01-11"'::jsonb, now()) on conflict (key) do nothing;
-- true once the new shop rules apply (Melbourne date)
create or replace function public._shop_rules() returns boolean
language sql stable security definer set search_path = '' as $$
  select public._mel_today() >= coalesce((public._setting('shop_rules_from') #>> '{}')::date, date '2027-01-11')
$$;
create or replace function public._ppa() returns integer
language sql stable security definer set search_path = '' as $$
  select greatest(1, coalesce((public._setting('points_per_aud') #>> '{}')::integer, 750))
$$;

-- ---------- shop items: kinds, Pro-only, conditions ----------
alter table public.shop_items add column if not exists kind text not null default 'credit';
alter table public.shop_items add column if not exists pro_only boolean not null default false;
alter table public.shop_items add column if not exists min_order numeric;          -- store discounts: the order must be at least this (A$, before postage)
alter table public.shop_items add column if not exists post_fee numeric;           -- physical items: postage when sent without a store order
alter table public.shop_items add column if not exists with_order boolean not null default false;  -- physical: can come with a store order
alter table public.shop_items add column if not exists order_over numeric;         -- …that is over this much (A$)
alter table public.shop_items add column if not exists post_alone boolean not null default true;   -- physical: can be posted on its own
alter table public.shop_items add column if not exists once boolean not null default false;        -- once per account, ever
alter table public.shop_items add column if not exists sub text;
alter table public.shop_items drop constraint if exists shop_items_kind_check;
alter table public.shop_items add constraint shop_items_kind_check check (kind in ('credit','physical','digital'));

-- prices at 750 points = A$1 (digital rewards have their own fixed prices: they cost nothing to give)
insert into public.shop_items (id, label, cost, aud, sort, active, kind, pro_only, min_order, post_fee, with_order, order_over, post_alone, once, sub) values
  ('frame_sail', 'Poster frame: Sailcloth',      150,   0, 1, true, 'digital', false, null, null, false, null, false, true,  'Canvas and rope frame for your wanted poster'),
  ('frame_navy', 'Poster frame: Navy Notice',    150,   0, 2, true, 'digital', false, null, null, false, null, false, true,  'Blue-grey notice-board frame for your poster'),
  ('holo',       'Holographic card border',      200,   0, 3, true, 'digital', false, null, null, false, null, false, true,  'A shimmering border on your poster card'),
  ('alerts5',    '+5 price alerts',              250,   0, 4, true, 'digital', false, null, null, false, null, false, true,  'Five more price alerts, for good'),
  ('pass7',      '7 days of Pro',                300,   0, 5, true, 'digital', false, null, null, false, null, false, true,  'Every Pro feature for a week. Once per account'),
  ('c5',         'A$5 off a store order',        3750,  5, 10, true, 'credit',  true, 40,   null, false, null, false, false, 'On store orders of A$40 or more. One points discount per order'),
  ('c10',        'A$10 off a store order',       7500,  10, 11, true, 'credit',  true, 80,   null, false, null, false, false, 'On store orders of A$80 or more. One points discount per order'),
  ('pack',       'OP-18 booster pack',           6750,  9, 12, true, 'physical', true, null, null, true, 50,   false, false, 'Added free to a paid store order over A$50'),
  ('pack3',      '3 OP-18 booster packs',        20250, 27, 13, true, 'physical', true, null, 8.50, true, null, true,  false, 'With any store order, or posted for A$8.50'),
  ('single20',   'Any single up to A$20',        15000, 20, 14, true, 'physical', true, null, 8.50, true, null, true,  false, 'With any store order, or posted for A$8.50'),
  ('c25',        'A$25 off a store order',       18750, 25, 15, true, 'credit',  true, 200,  null, false, null, false, false, 'On store orders of A$200 or more. One points discount per order'),
  ('single50',   'Any single up to A$50',        37500, 50, 16, true, 'physical', true, null, 8.50, true, null, true,  false, 'With any store order, or posted for A$8.50'),
  ('box',        'OP-18 booster box',            210000, 280, 17, true, 'physical', true, null, 0,  true, null, true,  false, 'Sealed, posted free')
on conflict (id) do update set label = excluded.label, cost = excluded.cost, aud = excluded.aud, sort = excluded.sort, active = excluded.active,
  kind = excluded.kind, pro_only = excluded.pro_only, min_order = excluded.min_order, post_fee = excluded.post_fee, with_order = excluded.with_order,
  order_over = excluded.order_over, post_alone = excluded.post_alone, once = excluded.once, sub = excluded.sub;

-- ---------- what a swap records ----------
alter table public.redemptions add column if not exists opt text;          -- physical: 'order' (with a store order) or 'post' (posted alone)
alter table public.redemptions add column if not exists fee numeric;       -- postage to pay (A$), when posted alone
alter table public.redemptions add column if not exists terms text;        -- the conditions shown when it was swapped

-- digital rewards someone has unlocked
create table if not exists public.unlocks (
  user_id uuid not null references auth.users on delete cascade,
  id text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, id)
);
alter table public.unlocks enable row level security;
drop policy if exists "read own" on public.unlocks;
create policy "read own" on public.unlocks for select to authenticated using (user_id = auth.uid());
revoke insert, update, delete on public.unlocks from anon, authenticated;
grant select on public.unlocks to authenticated;
grant all on public.unlocks to service_role;

-- the wanted poster: which collection item it shows and which frame
create table if not exists public.poster_prefs (
  user_id uuid primary key references auth.users on delete cascade,
  item text check (item is null or length(item) <= 80),
  frame text check (frame is null or length(frame) <= 30),
  updated_at timestamptz not null default now()
);
alter table public.poster_prefs enable row level security;
drop policy if exists "read own" on public.poster_prefs;
create policy "read own" on public.poster_prefs for select to authenticated using (user_id = auth.uid());
revoke insert, update, delete on public.poster_prefs from anon, authenticated;
grant select on public.poster_prefs to authenticated;
grant all on public.poster_prefs to service_role;

-- 7 days of Pro from points
alter table public.members drop constraint if exists members_source_check;
alter table public.members add constraint members_source_check check (source in ('stripe', 'gift', 'trial', 'pass', 'apple', 'google'));   -- every kind, so running this file again can't lock out App Store Pro (22 Dec 2026)

-- ---------- the swap ----------
drop function if exists public.redeem(text);
create or replace function public.redeem(item_id text, opt text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); it record; rid uuid; joined timestamptz; o text := opt; fee numeric; terms text; m record;
        rules boolean := public._shop_rules();
begin
  if uid is null then raise exception 'Sign in first'; end if;
  perform pg_advisory_xact_lock(hashtext('points:' || uid::text));
  select * into it from public.shop_items where id = item_id and active;
  if it.id is null then raise exception 'That reward isn’t available'; end if;
  -- physical items and store discounts wait 30 days and are Pro-only; digital rewards are for everyone, straight away
  if it.kind <> 'digital' then
    select created_at into joined from auth.users where id = uid;
    if joined > now() - interval '30 days' and not public._is_owner(uid) then
      raise exception 'Swaps open 30 days after you join (on %)', to_char((joined + interval '30 days') at time zone 'Australia/Melbourne', 'FMDD Mon');
    end if;
  end if;
  if rules and it.pro_only and not public._has_pro(uid) then raise exception 'This reward is for Pro members'; end if;
  if it.once and (exists (select 1 from public.unlocks where user_id = uid and id = it.id)
                  or exists (select 1 from public.redemptions where user_id = uid and item = it.id and status <> 'cancelled')) then
    raise exception 'You already have this one'; end if;
  if public._balance(uid) < it.cost then raise exception 'Not enough points'; end if;

  if it.kind = 'physical' then
    if o is null then o := case when it.with_order then 'order' else 'post' end; end if;
    if o not in ('order','post') then raise exception 'Choose how it gets to you'; end if;
    if o = 'order' and not it.with_order then raise exception 'This one is posted on its own'; end if;
    if rules and o = 'post' and not it.post_alone then raise exception 'This one only comes with a store order over A$%', coalesce(it.order_over, 0); end if;
    fee := case when o = 'post' and rules then coalesce(it.post_fee, 0) else 0 end;
    terms := case when o = 'order' then 'Comes with your next paid store order' || case when rules then coalesce(' over A$' || trim(to_char(it.order_over, 'FM999990.00')), '') else '' end
                  else 'Posted on its own' || case when fee > 0 then ' · A$' || trim(to_char(fee, 'FM999990.00')) || ' postage to pay' else ', postage free' end end;
  elsif it.kind = 'credit' then
    o := null; fee := 0;
    terms := case when rules then 'A$' || trim(to_char(it.aud, 'FM999990')) || ' off a store order of A$' || trim(to_char(it.min_order, 'FM999990')) || ' or more (before postage). One points discount per order.'
                  else 'A$' || trim(to_char(it.aud, 'FM999990')) || ' off anything in the store (swapped before 11 Jan 2027)' end;
  else
    o := null; fee := 0; terms := it.sub;
  end if;

  if it.id = 'pass7' then
    if not public._pro_live() then raise exception 'Everyone has Pro features right now'; end if;
    select * into m from public.members where user_id = uid;
    if m.user_id is not null and m.until > now() then
      raise exception 'You already have Pro until %', to_char(m.until at time zone 'Australia/Melbourne', 'FMDD Mon'); end if;
    insert into public.members (user_id, source, until, status, note, updated_at)
    values (uid, 'pass', now() + interval '7 days', 'pass', '7 days of Pro from points', now())
    on conflict (user_id) do update set source = 'pass', until = excluded.until, status = 'pass', stripe_sub = null, note = excluded.note, updated_at = now();
  end if;

  insert into public.redemptions (user_id, item, label, cost, status, opt, fee, terms)
  values (uid, it.id, it.label, it.cost, case when it.kind = 'digital' then 'sent' else 'requested' end, o, fee, terms)
  returning id into rid;
  insert into public.points_ledger (user_id, delta, kind, label, ref) values (uid, -it.cost, 'redeem', 'Swapped for ' || it.label, rid::text);
  if it.kind = 'digital' then insert into public.unlocks (user_id, id) values (uid, it.id) on conflict do nothing; end if;
  return public.my_points() || jsonb_build_object('redemption', rid);
end $$;

-- your poster's card and frame (a frame must be one your rank has reached or one you've unlocked)
create or replace function public.set_poster(item text, frame text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); f text := nullif(trim(frame), ''); i text := nullif(trim(item), '');
begin
  if uid is null then raise exception 'Sign in first'; end if;
  if f in ('sail','navy') and not exists (select 1 from public.unlocks u where u.user_id = uid and u.id = 'frame_' || f) then
    raise exception 'Unlock that frame in the points shop first'; end if;
  if i is not null and not exists (select 1 from public.owned o where o.user_id = uid and o.id = i and o.status <> 'sold') then
    raise exception 'That card isn’t in your collection'; end if;
  insert into public.poster_prefs (user_id, item, frame, updated_at) values (uid, i, f, now())
  on conflict (user_id) do update set item = excluded.item, frame = excluded.frame, updated_at = now();
  return jsonb_build_object('item', i, 'frame', f);
end $$;

-- ---------- the Rewards page: adds shop rate, unlocks, poster and this month ----------
create or replace function public._month_points(uid uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with r as (
    select l.delta, coalesce(l.base, l.delta) as base
    from public.points_ledger l
    where l.user_id = uid and l.kind in ('checkin','streak','milestone','quest') and l.delta > 0
      and (l.created_at at time zone 'Australia/Melbourne') >= date_trunc('month', now() at time zone 'Australia/Melbourne')
  ), p as (select coalesce((public._setting('earn_pro') #>> '{}')::integer, 150) as pro)
  select jsonb_build_object(
    'earned', coalesce((select sum(delta) from r), 0),
    -- what the same rewards would have paid at the Pro rate, minus what was paid (0 for Pro members and while Pro is off)
    'missed', case when not public._pro_live() or public._has_pro(uid) then 0
                   else coalesce((select sum(greatest(0, greatest(1, (r.base * p.pro + 50) / 100) - r.delta)) from r, p), 0) end)
$$;

create or replace function public.my_points() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); today date := public._mel_today(); s record; wk date; qs text[];
begin
  if uid is null then raise exception 'Sign in first'; end if;
  s := public._streak(uid, today);
  wk := public._week_start(today);
  qs := public._week_quests(wk);
  return jsonb_build_object(
    'pts', public._balance(uid),
    'bounty', public._bounty(uid),
    'today', today,
    'streak', s.n,
    'freeze_left', s.freeze_left,
    'checked_in', exists (select 1 from public.checkins where user_id = uid and day = today),
    'days', coalesce((select jsonb_agg(day order by day) from public.checkins where user_id = uid and day > today - 45), '[]'::jsonb),
    'ms', coalesce((select jsonb_object_agg(id, created_at) from public.milestones where user_id = uid), '{}'::jsonb),
    'log', coalesce((select jsonb_agg(jsonb_build_object('at', created_at, 'delta', delta, 'why', label) order by created_at desc, id desc)
                     from (select * from public.points_ledger where user_id = uid order by created_at desc, id desc limit 25) l), '[]'::jsonb),
    'swaps', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'item', item, 'label', label, 'cost', cost, 'status', status, 'at', created_at,
                                                           'opt', opt, 'fee', fee, 'terms', terms) order by created_at desc)
                       from (select * from public.redemptions where user_id = uid order by created_at desc limit 10) r), '[]'::jsonb),
    'week', wk,
    'quests', (select jsonb_agg(jsonb_build_object('id', q, 'label', p.label,
                                                   'done', public._quest_done(uid, q, wk),
                                                   'claimed', exists (select 1 from public.quest_claims c where c.user_id = uid and c.week = wk and c.id = q))
                                order by array_position(qs, q))
               from unnest(qs) q join public._quest_pool() p on p.id = q),
    'sets', coalesce((select jsonb_agg(ref) from public.bounty_log where user_id = uid and ref like 'set:%'), '[]'::jsonb),
    'remind', coalesce((select streak from public.notify_prefs where user_id = uid), false),
    'rate', public._rate_info(uid),
    -- 12 Dec 2026
    'ppa', public._ppa(),
    'earned_bounty', coalesce((select sum(coalesce(base, delta)) from public.points_ledger where user_id = uid and kind in ('checkin','streak','milestone','quest')), 0),
    'unlocks', coalesce((select jsonb_agg(id order by created_at) from public.unlocks where user_id = uid), '[]'::jsonb),
    'poster', (select jsonb_build_object('item', item, 'frame', frame) from public.poster_prefs where user_id = uid),
    'month', public._month_points(uid),
    'rules_from', coalesce(public._setting('shop_rules_from') #>> '{}', '2027-01-11'),
    'rules', public._shop_rules()
  );
end $$;

-- ---------- owner settings: adds the shop rate and the postage payment link ----------
create or replace function public.owner_set_setting(k text, v jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare s text := case when jsonb_typeof(v) = 'string' then v #>> '{}' else null end;
begin
  if not public._me_owner() then raise exception 'Only the owner can change this'; end if;
  if k not in ('ebay_campid','tcg_link','pro_live','pro_link','pro_portal','pro_price','store_live','store_note','earn_free','earn_pro',
               'scan_free','pro_link_year','pro_price_year','points_per_aud','post_link') then raise exception 'Unknown setting'; end if;
  if v is null or v = 'null'::jsonb or s = '' then
    if k = 'points_per_aud' then raise exception 'The shop rate can’t be empty'; end if;
    delete from public.app_settings where key = k; return; end if;
  if k in ('earn_free','earn_pro') and (jsonb_typeof(v) <> 'number' or (v #>> '{}') !~ '^[0-9]+$' or (v #>> '{}')::integer not between 10 and 1000) then
    raise exception 'Use a whole percent from 10 to 1000'; end if;
  if k = 'scan_free' and (jsonb_typeof(v) <> 'number' or (v #>> '{}') !~ '^[0-9]+$' or (v #>> '{}')::integer not between 0 and 1000) then
    raise exception 'Free scans: a whole number from 0 to 1000'; end if;
  -- the shop rate is shown here only: changing it doesn't re-price shop_items (that needs a new SQL file and 30 days' notice)
  if k = 'points_per_aud' then raise exception 'Change the shop rate with a database update (it re-prices the shop and needs 30 days’ notice)'; end if;
  if k in ('pro_live','store_live') and jsonb_typeof(v) <> 'boolean' then raise exception 'Use on or off'; end if;
  if k = 'ebay_campid' and (s is null or s !~ '^[0-9]{10}$') then raise exception 'The eBay Partner Network campaign ID is 10 digits'; end if;
  if k = 'tcg_link' and (s is null or s !~ '^https://' or position('{url}' in s) = 0) then raise exception 'Paste your TCGplayer affiliate link with {url} where the page address goes'; end if;
  if k in ('pro_link','pro_portal','pro_link_year','post_link') and (s is null or s !~ '^https://') then raise exception 'Paste a link starting with https://'; end if;
  if k in ('pro_price','pro_price_year','store_note') and (s is null or length(s) > case when k = 'store_note' then 400 else 40 end) then raise exception 'Too long'; end if;
  if k = 'pro_live' and v = 'true'::jsonb and public._setting('pro_link') is null then raise exception 'Add the Pro payment link first'; end if;
  insert into public.app_settings (key, value, updated_at) values (k, v, now())
  on conflict (key) do update set value = excluded.value, updated_at = now();
end $$;

-- ---------- one-off: keep everyone's shop value (runs once) ----------
do $$
declare mult numeric := 7.5;
begin
  if exists (select 1 from public.app_settings where key = 'points_rate_topup') then return; end if;
  perform pg_advisory_xact_lock(hashtext('points-rate-topup'));
  -- balances: +6.5× what each person holds now, so the total is 7.5× (bounty and ranks don't count 'adjust' rows)
  insert into public.points_ledger (user_id, delta, kind, label, ref)
  select user_id, round(bal * (mult - 1))::integer, 'adjust', 'Points rate change: your balance ×7.5 (750 points = A$1 now)', 'rate-750'
  from (select user_id, sum(delta) as bal from public.points_ledger group by user_id) b
  where bal > 0 and not exists (select 1 from public.points_ledger l where l.user_id = b.user_id and l.ref = 'rate-750');
  -- swaps not sent yet: undoing one gives back the new amount
  update public.redemptions set cost = round(cost * mult)::integer, updated_at = now() where status = 'requested';
  insert into public.app_settings (key, value, updated_at) values ('points_rate_topup', to_jsonb(now()::text), now());
end $$;

-- ---------- Our top pick: look every 30 minutes (was every 2 hours) ----------
-- Only if on-time starts (2026-12-08d-on-time-starts.sql) are set up; otherwise GitHub's own schedule does it.
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'cron') and exists (select 1 from cron.job where jobname = 'gh:ebay-value') then
    perform cron.schedule('gh:ebay-value', '11,41 * * * *', format('select public._gh_dispatch(%L)', 'ebay-value.yml'));
  end if;
end $$;

-- ---------- who can call what ----------
do $$
declare f text;
begin
  foreach f in array array['_ppa()','_month_points(uuid)','_shop_rules()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
  foreach f in array array['redeem(text, text)','set_poster(text, text)','my_points()'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

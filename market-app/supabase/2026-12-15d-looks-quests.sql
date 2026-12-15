-- OneMate 15 Dec 2026: binder looks in the points shop, bundles, daily quests, binder milestones, the Day 7 crate,
-- a full points history and scan counting the database can check. No new spendable points anywhere.
-- Paste this whole file into Supabase > SQL Editor > New query, then Run. Safe to run again.
-- Needs 2026-12-15-points-retention.sql (and everything before it).
--   * Binder looks: 20 unlocks (cover materials, hardware, stitching, page backing, sleeves, crests), for everyone.
--     A binder's look is saved inside binders.source.style; any part an account hasn't unlocked is taken off on save.
--   * Bundles: a themed set of looks at 20% off whatever you don't own yet (redeem_bundle).
--   * redeem_many: unlock several looks in one go (all or nothing), for "Unlock 2 items & apply" in the binder studio.
--   * Daily quests: 3 a day from a pool of 7, ฿3M each and ฿6M for all three (bounty only: at most ฿15M a day).
--   * Binder milestones: first binder, first full 9-pocket page, first custom look. Once each, bounty only.
--   * Day 7 crate: every streak bonus (each 7th day, and day 30) from 15 Dec opens one crate. Crates give a fixed
--     binder look in a set order, skipping ones you own; once you own them all, ฿50M bounty. Nothing is random.
--   * Scan milestones: log_scanned now counts at most 12 cards for each scan the database itself metered that day.
-- my_points becomes a wrapper round _my_points_v5. A later file that changes my_points must keep bind_v, daily, bms
-- and crate (and everything the earlier wrappers add).

-- ---------- 1. binder looks in the shop ----------
alter table public.shop_items drop constraint if exists shop_items_tier_check;
alter table public.shop_items add constraint shop_items_tier_check check (tier is null or tier in ('east','grand','new','haki','fruit','binder'));
insert into public.shop_items (id, label, cost, aud, sort, active, kind, pro_only, min_order, post_fee, with_order, order_over, post_alone, once, sub, tier, slot, val, bonus) values
  ('bm_canvas',    'Cover: Navy Canvas',            300,  0, 100, true, 'digital', false, null, null, false, null, false, true, 'Woven navy canvas with pale stitching', 'binder', 'b_material', 'canvas', false),
  ('bm_parchment', 'Cover: Wanted Parchment',       600,  0, 101, true, 'digital', false, null, null, false, null, false, true, 'Aged notice paper, lettered in dark ink', 'binder', 'b_material', 'parchment', false),
  ('bm_goldtrim',  'Cover: Matte Black, Gold Trim', 1200, 0, 102, true, 'digital', false, null, null, false, null, false, true, 'Soft-touch black with a gold line inside the edge', 'binder', 'b_material', 'goldtrim', false),
  ('bm_scale',     'Cover: Sea King Scale',         2500, 0, 103, true, 'digital', false, null, null, false, null, false, true, 'Deep-sea scales that catch the light', 'binder', 'b_material', 'scale', false),
  ('bh_gold',      'Hardware: Brushed Gold',        300,  0, 110, true, 'digital', false, null, null, false, null, false, true, 'Gold rings, corners and name-plate foil', 'binder', 'b_metal', 'gold', false),
  ('bh_bronze',    'Hardware: Antique Bronze',      300,  0, 111, true, 'digital', false, null, null, false, null, false, true, 'Dark bronze rings, corners and foil', 'binder', 'b_metal', 'bronze', false),
  ('bh_rose',      'Hardware: Rose Brass',          600,  0, 112, true, 'digital', false, null, null, false, null, false, true, 'Warm rose rings, corners and foil', 'binder', 'b_metal', 'rose', false),
  ('bh_obsidian',  'Hardware: Obsidian',            900,  0, 113, true, 'digital', false, null, null, false, null, false, true, 'Black rings and corners with smoked foil', 'binder', 'b_metal', 'obsidian', false),
  ('bs_gold',      'Stitching: Contrast Gold',      200,  0, 120, true, 'digital', false, null, null, false, null, false, true, 'Gold thread round the cover', 'binder', 'b_stitch', 'gold', false),
  ('bs_crimson',   'Stitching: Crimson',            200,  0, 121, true, 'digital', false, null, null, false, null, false, true, 'Red thread round the cover', 'binder', 'b_stitch', 'crimson', false),
  ('bp_cream',     'Pages: Archival Cream',         400,  0, 130, true, 'digital', false, null, null, false, null, false, true, 'Cream page boards, like an archive album', 'binder', 'b_backing', 'cream', false),
  ('bp_navy',      'Pages: Velvet Navy',            400,  0, 131, true, 'digital', false, null, null, false, null, false, true, 'Deep navy velvet behind every pocket', 'binder', 'b_backing', 'navy', false),
  ('bp_burgundy',  'Pages: Deep Burgundy',          400,  0, 132, true, 'digital', false, null, null, false, null, false, true, 'Dark red page boards', 'binder', 'b_backing', 'burgundy', false),
  ('bp_forest',    'Pages: Forest Microfibre',      400,  0, 133, true, 'digital', false, null, null, false, null, false, true, 'Dark green microfibre page boards', 'binder', 'b_backing', 'forest', false),
  ('bv_gold',      'Sleeves: Gold Filigree',        500,  0, 140, true, 'digital', false, null, null, false, null, false, true, 'A gold edge and corner pieces on every pocket', 'binder', 'b_sleeve', 'gold', false),
  ('bv_holo',      'Sleeves: Holo Edge',            1000, 0, 141, true, 'digital', false, null, null, false, null, false, true, 'A rainbow edge round every pocket', 'binder', 'b_sleeve', 'holo', false),
  ('bc_compass',   'Crest: Compass',                250,  0, 150, true, 'digital', false, null, null, false, null, false, true, 'A foil compass stamped on the cover', 'binder', 'b_crest', 'compass', false),
  ('bc_ship',      'Crest: Ship',                   250,  0, 151, true, 'digital', false, null, null, false, null, false, true, 'A foil ship stamped on the cover', 'binder', 'b_crest', 'ship', false),
  ('bc_skull',     'Crest: Skull',                  500,  0, 152, true, 'digital', false, null, null, false, null, false, true, 'A foil skull stamped on the cover', 'binder', 'b_crest', 'skull', false),
  ('bc_crown',     'Crest: Diamond',                1500, 0, 153, true, 'digital', false, null, null, false, null, false, true, 'A foil diamond stamped on the cover', 'binder', 'b_crest', 'crown', false)
on conflict (id) do update set label = excluded.label, cost = excluded.cost, sort = excluded.sort, active = true, kind = 'digital',
  pro_only = false, once = true, sub = excluded.sub, tier = excluded.tier, slot = excluded.slot, val = excluded.val, bonus = false;

-- ---------- 2. a binder only keeps the looks its owner has unlocked ----------
-- The app saves binders straight to the table, so the check is here: free looks pass, a shop look needs its unlock,
-- and anything else is quietly taken off (the binder still saves).
create or replace function public._binder_style_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare st jsonb := new.source -> 'style'; k text; v text;
begin
  if st is null or jsonb_typeof(st) <> 'object' then return new; end if;
  for k, v in select key, value #>> '{}' from jsonb_each(st) loop
    if k not in ('material','metal','stitch','backing','sleeve','crest') or v is null or length(v) > 30
       or not public._look_ok(new.user_id, 'b_' || k, v) then
      st := st - k;
    end if;
  end loop;
  new.source := jsonb_set(new.source, '{style}', st);
  return new;
end $$;
revoke all on function public._binder_style_guard() from public, anon, authenticated;
drop trigger if exists binders_style_guard on public.binders;
create trigger binders_style_guard before insert or update of source on public.binders
  for each row execute function public._binder_style_guard();

-- ---------- 3. bundles (20% off the looks you don't own yet) and unlocking several looks at once ----------
create or replace function public._bundles() returns table (id text, label text, items text[])
language sql immutable set search_path = '' as $$
  values ('bundle_navy',   'Grand Line Navy set', array['frame_navy','bm_canvas','bp_navy']),
         ('bundle_wanted', 'Wanted set',          array['stamp_doa','bm_parchment','bp_cream']),
         ('bundle_gilded', 'Gilded set',          array['border_gold','bh_gold','bs_gold','bv_gold'])
$$;
create or replace function public.redeem_bundle(bid text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); b record; ids text[]; full_cost integer; price integer; rid uuid; t text; bon text; got text;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  perform pg_advisory_xact_lock(hashtext('points:' || uid::text));
  select * into b from public._bundles() x where x.id = bid;
  if b.id is null then raise exception 'That set isn’t available'; end if;
  select array_agg(s.id order by s.sort), coalesce(sum(s.cost), 0)::integer into ids, full_cost
    from public.shop_items s
   where s.id = any(b.items) and s.active and s.kind = 'digital'
     and not exists (select 1 from public.unlocks u where u.user_id = uid and u.id = s.id);
  if ids is null then raise exception 'You already have everything in this set'; end if;
  if exists (select 1 from public.shop_items s where s.id = any(ids) and s.pro_only) and not public._has_pro(uid) then
    raise exception 'This reward is for Pro members'; end if;
  price := greatest(1, (full_cost * 80) / 100);
  if public._balance(uid) < price then raise exception 'Not enough points'; end if;
  insert into public.redemptions (user_id, item, label, cost, status, terms)
  values (uid, b.id, b.label, price, 'sent', array_length(ids, 1) || ' looks, 20% off')
  returning id into rid;
  insert into public.points_ledger (user_id, delta, kind, label, ref) values (uid, -price, 'redeem', 'Swapped for ' || b.label, rid::text);
  insert into public.unlocks (user_id, id) select uid, unnest(ids) on conflict do nothing;
  for t in select distinct s.tier from public.shop_items s where s.id = any(ids) and s.tier is not null loop
    got := public._tier_bonus(uid, t);
    bon := coalesce(bon, got);
  end loop;
  return public.my_points() || jsonb_build_object('redemption', rid, 'bonus', bon, 'unlocked', to_jsonb(ids), 'price', price);
end $$;
create or replace function public.redeem_many(ids text[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); want text[]; total integer; i text; n integer := 0;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  select array_agg(distinct x) into want from unnest(ids) x where x is not null;
  if want is null or array_length(want, 1) > 12 then raise exception 'Choose 1 to 12 looks'; end if;
  perform pg_advisory_xact_lock(hashtext('points:' || uid::text));
  select coalesce(sum(cost), 0)::integer into total from public.shop_items where id = any(want) and active;
  if public._balance(uid) < total then raise exception 'Not enough points'; end if;
  foreach i in array want loop
    perform public.redeem(i, null);       -- any refusal undoes the whole lot
    n := n + 1;
  end loop;
  return public.my_points() || jsonb_build_object('unlocked', n, 'price', total);
end $$;
revoke all on function public.redeem_bundle(text) from public, anon;
revoke all on function public.redeem_many(text[]) from public, anon;
grant execute on function public.redeem_bundle(text) to authenticated;
grant execute on function public.redeem_many(text[]) to authenticated;

-- ---------- 4. scans the database metered itself, per day (so scan milestones can't be reached without scanning) ----------
create table if not exists public.scan_days (
  user_id uuid not null references auth.users on delete cascade,
  day date not null,
  n integer not null default 0,
  primary key (user_id, day)
);
alter table public.scan_days enable row level security;
revoke all on public.scan_days from anon, authenticated;
grant all on public.scan_days to service_role;
create or replace function public._scan_day() returns trigger
language plpgsql security definer set search_path = '' as $$
declare d integer := new.n - case when tg_op = 'UPDATE' then old.n else 0 end;
begin
  if d > 0 then
    insert into public.scan_days (user_id, day, n) values (new.user_id, public._mel_today(), d)
    on conflict (user_id, day) do update set n = public.scan_days.n + excluded.n;
  end if;
  return new;
end $$;
revoke all on function public._scan_day() from public, anon, authenticated;
drop trigger if exists scan_usage_day on public.scan_usage;
create trigger scan_usage_day after insert or update of n on public.scan_usage
  for each row execute function public._scan_day();
-- cards added from the scanner: 60 a call and 120 a day as before, and now no more than 12 for each scan metered
-- today (12 = a full playset page from one photo). A day's count never goes down.
create or replace function public.log_scanned(n integer) returns integer
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); today date := public._mel_today(); k integer := least(greatest(coalesce(n, 0), 0), 60); cap integer;
begin
  if uid is null then return 0; end if;
  cap := least(120, 12 * coalesce((select d.n from public.scan_days d where d.user_id = uid and d.day = today), 0));
  if k > 0 and cap > 0 then
    insert into public.scan_log (user_id, day, n) values (uid, today, least(k, cap))
    on conflict (user_id, day) do update set n = greatest(public.scan_log.n, least(public.scan_log.n + k, cap));
  end if;
  return public._scanned(uid);
end $$;
revoke all on function public.log_scanned(integer) from public, anon;
grant execute on function public.log_scanned(integer) to authenticated;

-- ---------- 5. daily quests (bounty only: ฿3M each, ฿6M more for all three) ----------
create or replace function public._daily_pool() returns table (id text, label text, need integer)
language sql immutable set search_path = '' as $$
  values ('d_checkin', 'Open today’s Morning Log', 1),
         ('d_add',     'Add 2 cards to your collection', 2),
         ('d_scan',    'Scan 3 cards', 3),
         ('d_movers',  'Check today’s movers', 1),
         ('d_binder',  'Tidy a binder page', 1),
         ('d_share',   'Share your poster or a binder page', 1),
         ('d_search',  'Look up 3 cards', 3)
$$;
-- the three for a day, the same for everyone
create or replace function public._daily_ids(d date) returns text[]
language sql immutable set search_path = '' as $$
  select array_agg(id order by md5(d::text || id)) from (select id from public._daily_pool() order by md5(d::text || id) limit 3) q
$$;
-- how far along a quest is today
create or replace function public._daily_have(uid uuid, qid text, d date) returns integer
language sql stable security definer set search_path = '' as $$
  select (case qid
    when 'd_checkin' then (select count(*) from public.checkins where user_id = uid and day = d and not patched)
    when 'd_add'     then (select count(*) from public.owned where user_id = uid and status = 'owned' and added = d)
    when 'd_scan'    then coalesce((select n from public.scan_days where user_id = uid and day = d), 0)
    when 'd_movers'  then coalesce((select n from public.usage where user_id = uid and name = 'movers' and day = d), 0)
    when 'd_binder'  then (select count(*) from public.binders where user_id = uid and (updated_at at time zone 'Australia/Melbourne')::date = d)
    when 'd_share'   then coalesce((select n from public.usage where user_id = uid and name = 'share' and day = d), 0)
    when 'd_search'  then coalesce((select n from public.usage where user_id = uid and name = 'search' and day = d), 0)
    else 0 end)::integer
$$;
revoke all on function public._daily_have(uuid, text, date) from public, anon, authenticated;
create or replace function public.claim_daily(qid text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); today date := public._mel_today(); q record; added integer; pre text;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  pre := 'dq:' || today::text || ':';
  select * into q from public._daily_pool() p where p.id = qid and p.id = any(public._daily_ids(today));
  if q.id is null then raise exception 'Not one of today’s quests'; end if;
  if public._daily_have(uid, q.id, today) < q.need then raise exception 'Not done yet'; end if;
  insert into public.bounty_log (user_id, delta, label, ref) values (uid, 3, 'Daily quest: ' || q.label, pre || q.id)
  on conflict (user_id, ref) do nothing;
  get diagnostics added = row_count;
  -- all three claimed: the day's bonus pays itself, once
  if (select count(*) from public.bounty_log where user_id = uid and ref like pre || 'd_%') >= 3 then
    insert into public.bounty_log (user_id, delta, label, ref) values (uid, 6, 'All three daily quests', pre || 'all')
    on conflict (user_id, ref) do nothing;
  end if;
  return public.my_points() || jsonb_build_object('claimed', added > 0);
end $$;
revoke all on function public.claim_daily(text) from public, anon;
grant execute on function public.claim_daily(text) to authenticated;

-- ---------- 6. binder milestones (once per account, bounty only) ----------
create or replace function public._bm_steps() returns table (id text, label text, amt integer)
language sql immutable set search_path = '' as $$
  values ('bm_first', 'Made your first binder', 25), ('bm_page', 'Filled a 9-pocket page', 50), ('bm_style', 'Gave a binder its own look', 25)
$$;
create or replace function public._bm_done(uid uuid, mid text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case mid
    when 'bm_first' then exists (select 1 from public.binders where user_id = uid)
    when 'bm_page' then exists (select 1 from public.binders b where b.user_id = uid and (
        (select count(*) from jsonb_array_elements_text(case when jsonb_typeof(b.slots) = 'array' then b.slots else '[]'::jsonb end) s where s like 'o:%') >= 9
        or (b.source ->> 'kind' = 'group' and (select count(*) from public.owned o where o.user_id = uid and o.status = 'owned'
              and coalesce(o.grp, 'Other') = b.source ->> 'group') >= 9)))
    when 'bm_style' then exists (select 1 from public.binders b where b.user_id = uid and (
        (jsonb_typeof(b.source -> 'style') = 'object' and b.source -> 'style' <> '{}'::jsonb)
        or b.source ? 'coverCard' or coalesce(b.source ->> 'sub', '') <> ''))
    else false end
$$;
revoke all on function public._bm_done(uuid, text) from public, anon, authenticated;
create or replace function public.claim_binder_ms(mid text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); m record; added integer;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  select * into m from public._bm_steps() s where s.id = mid;
  if m.id is null then raise exception 'Unknown milestone'; end if;
  if not public._bm_done(uid, m.id) then raise exception 'Not done yet'; end if;
  insert into public.bounty_log (user_id, delta, label, ref) values (uid, m.amt, m.label, 'bm:' || m.id)
  on conflict (user_id, ref) do nothing;
  get diagnostics added = row_count;
  return public.my_points() || jsonb_build_object('claimed', added > 0);
end $$;
revoke all on function public.claim_binder_ms(text) from public, anon;
grant execute on function public.claim_binder_ms(text) to authenticated;

-- ---------- 7. the Day 7 crate (a fixed reward for every streak bonus from 15 Dec 2026; nothing random) ----------
create table if not exists public.crate_claims (
  user_id uuid not null references auth.users on delete cascade,
  n integer not null,
  item text,                                 -- the look it gave, or null when it paid bounty
  created_at timestamptz not null default now(),
  primary key (user_id, n)
);
alter table public.crate_claims enable row level security;
revoke all on public.crate_claims from anon, authenticated;
grant all on public.crate_claims to service_role;
create or replace function public._crate_order() returns text[]
language sql immutable set search_path = '' as $$
  select array['bs_gold','bh_bronze','bc_compass','bs_crimson','bh_gold','bm_canvas','bc_ship']
$$;
-- crates earned: one for each streak bonus paid on or after 15 Dec 2026 (the ledger row's ref is that day)
create or replace function public._crates_earned(uid uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::integer from public.points_ledger where user_id = uid and kind = 'streak' and ref >= '2026-12-15'
$$;
revoke all on function public._crates_earned(uuid) from public, anon, authenticated;
create or replace function public.claim_crate() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); opened integer; it text; lbl text;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  perform pg_advisory_xact_lock(hashtext('points:' || uid::text));
  select count(*) into opened from public.crate_claims where user_id = uid;
  if public._crates_earned(uid) <= opened then raise exception 'No crate waiting'; end if;
  select x into it from unnest(public._crate_order()) with ordinality as o(x, i)
   where not exists (select 1 from public.unlocks u where u.user_id = uid and u.id = o.x)
     and exists (select 1 from public.shop_items s where s.id = o.x and s.active)
   order by o.i limit 1;
  insert into public.crate_claims (user_id, n, item) values (uid, opened + 1, it);
  if it is not null then
    insert into public.unlocks (user_id, id) values (uid, it) on conflict do nothing;
    select label into lbl from public.shop_items where id = it;
  else
    insert into public.bounty_log (user_id, delta, label, ref) values (uid, 50, 'Day 7 crate', 'crate:' || (opened + 1))
    on conflict (user_id, ref) do nothing;
  end if;
  return public.my_points() || jsonb_build_object('crate_item', it, 'crate_label', lbl, 'crate_bounty', case when it is null then 50 else 0 end);
end $$;
revoke all on function public.claim_crate() from public, anon;
grant execute on function public.claim_crate() to authenticated;

-- ---------- 8. the full history: every points and bounty movement, newest first, a page at a time ----------
create or replace function public.points_history(before timestamptz default null, lim integer default 50) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('at', x.at, 'delta', x.delta, 'why', x.why, 'unit', x.unit) order by x.at desc), '[]'::jsonb)
  from (
    select created_at as at, delta, label as why, 'pts' as unit from public.points_ledger
     where user_id = auth.uid() and (before is null or created_at < before)
    union all
    select created_at, delta, label, 'bounty' from public.bounty_log
     where user_id = auth.uid() and (before is null or created_at < before)
    order by 1 desc limit least(greatest(coalesce(lim, 50), 1), 100)
  ) x
$$;
revoke all on function public.points_history(timestamptz, integer) from public, anon;
grant execute on function public.points_history(timestamptz, integer) to authenticated;

-- ---------- 9. tells the app (bind_v 1: today's quests, binder milestones, crates) ----------
do $$ begin
  if to_regprocedure('public._my_points_v5()') is null then
    alter function public.my_points() rename to _my_points_v5;
  end if;
end $$;
create or replace function public.my_points() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); today date := public._mel_today(); ids text[] := public._daily_ids(public._mel_today());
        pre text := 'dq:' || public._mel_today()::text || ':'; opened integer;
begin
  select count(*) into opened from public.crate_claims where user_id = uid;
  return public._my_points_v5() || jsonb_build_object('bind_v', 1,
    'daily', jsonb_build_object('day', today,
      'list', (select jsonb_agg(jsonb_build_object('id', p.id, 'label', p.label, 'need', p.need,
                  'have', least(p.need, public._daily_have(uid, p.id, today)),
                  'claimed', exists (select 1 from public.bounty_log where user_id = uid and ref = pre || p.id))
                order by array_position(ids, p.id))
                from public._daily_pool() p where p.id = any(ids)),
      'all', exists (select 1 from public.bounty_log where user_id = uid and ref = pre || 'all')),
    'bms', (select jsonb_agg(jsonb_build_object('id', m.id, 'done', public._bm_done(uid, m.id),
                  'claimed', exists (select 1 from public.bounty_log where user_id = uid and ref = 'bm:' || m.id)))
              from public._bm_steps() m),
    'crate', jsonb_build_object('waiting', greatest(0, public._crates_earned(uid) - opened), 'opened', opened));
end $$;
revoke all on function public._my_points_v5() from public, anon, authenticated;
revoke all on function public.my_points() from public, anon;
grant execute on function public.my_points() to authenticated;

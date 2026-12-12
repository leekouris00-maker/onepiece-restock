-- OneMate: poster looks in the points shop, in three tiers (12 Dec 2026). Paste this whole file into Supabase >
-- SQL Editor > New query, then Run. Safe to run again. Needs 2026-12-12-points-economy.sql (and everything before it).
--
-- What changes:
--   * The wanted poster gets slots: frame, paper, pin, stamp, card border, lettering and effect. Each look is a digital
--     unlock in the points shop (costs nothing to give, so it has its own fixed price, not the A$ rate).
--   * Looks come in three tiers:
--       East Blue   everyone       the old Sailcloth, Navy Notice and Holographic border, plus wax seal, Dead or Alive
--                                  stamp and Salt-Stained paper
--       Grand Line  everyone       Driftwood & Rope, Gold Foil border, Most Wanted stamp, Dagger, Treasure Map, Scorched
--       New World   Pro members    Prism Foil border, Emperor's Seal, Storm Front, Sea King Scales, Drifting Embers,
--                                  Black Notice. Once unlocked they're yours for good, Pro or not.
--   * Own every look in a tier and its bonus unlocks free (it can't be bought): Compass Rose pin, Gilded Lettering,
--     Conqueror's Aura.
--   * Prices already shown (Sailcloth, Navy Notice, Holographic) don't change, so no notice is needed; everything else is new.
--   * Pro-only digital rewards need Pro straight away (store rewards still wait for the 11 Jan 2027 rules).

-- ---------- shop items: tier and the poster look they unlock ----------
alter table public.shop_items add column if not exists tier text;                            -- 'east' | 'grand' | 'new'
alter table public.shop_items add column if not exists slot text;                            -- poster slot
alter table public.shop_items add column if not exists val text;                             -- the look in that slot
alter table public.shop_items add column if not exists bonus boolean not null default false; -- a tier's completion bonus: never sold (inactive; cost 1 only because cost must be > 0)
alter table public.shop_items drop constraint if exists shop_items_tier_check;
alter table public.shop_items add constraint shop_items_tier_check check (tier is null or tier in ('east','grand','new'));

insert into public.shop_items (id, label, cost, aud, sort, active, kind, pro_only, min_order, post_fee, with_order, order_over, post_alone, once, sub, tier, slot, val, bonus) values
  -- East Blue
  ('frame_sail',    'Poster frame: Sailcloth',         150, 0, 1,  true,  'digital', false, null, null, false, null, false, true, 'Canvas and rope frame for your wanted poster', 'east', 'frame', 'sail', false),
  ('frame_navy',    'Poster frame: Navy Notice',       150, 0, 2,  true,  'digital', false, null, null, false, null, false, true, 'Blue-grey notice-board frame for your poster', 'east', 'frame', 'navy', false),
  ('holo',          'Holographic card border',         200, 0, 3,  true,  'digital', false, null, null, false, null, false, true, 'A shimmering border on your poster card', 'east', 'border', 'holo', false),
  ('pin_wax',       'Pin: Wax Seal',                   250, 0, 20, true,  'digital', false, null, null, false, null, false, true, 'Red sealing wax pressed with an anchor', 'east', 'pin', 'wax', false),
  ('stamp_doa',     'Stamp: Dead or Alive',            300, 0, 21, true,  'digital', false, null, null, false, null, false, true, 'The classic notice stamp, in red ink', 'east', 'stamp', 'doa', false),
  ('paper_salt',    'Paper: Salt-Stained',             400, 0, 22, true,  'digital', false, null, null, false, null, false, true, 'Bleached by sea spray, tide lines and salt', 'east', 'paper', 'salt', false),
  ('bonus_east',    'Pin: Compass Rose',                 1, 0, 29, false, 'digital', false, null, null, false, null, false, true, 'East Blue bonus: own every East Blue look', 'east', 'pin', 'compass', true),
  -- Grand Line
  ('frame_drift',   'Poster frame: Driftwood & Rope',  600, 0, 30, true,  'digital', false, null, null, false, null, false, true, 'Sea-worn planks, lashed with rope', 'grand', 'frame', 'drift', false),
  ('border_gold',   'Gold Foil card border',           700, 0, 31, true,  'digital', false, null, null, false, null, false, true, 'Embossed gold edge with corner pieces', 'grand', 'border', 'gold', false),
  ('stamp_most',    'Stamp: Most Wanted',              800, 0, 32, true,  'digital', false, null, null, false, null, false, true, 'A bold oval stamp across your portrait', 'grand', 'stamp', 'most', false),
  ('pin_dagger',    'Pin: Dagger',                     900, 0, 33, true,  'digital', false, null, null, false, null, false, true, 'Your notice, nailed up with a dagger', 'grand', 'pin', 'dagger', false),
  ('frame_map',     'Poster frame: Treasure Map',     1000, 0, 34, true,  'digital', false, null, null, false, null, false, true, 'Old chart, dotted route, compass rose', 'grand', 'frame', 'map', false),
  ('paper_scorch',  'Paper: Scorched',                1200, 0, 35, true,  'digital', false, null, null, false, null, false, true, 'Charred edges and burn holes', 'grand', 'paper', 'scorch', false),
  ('bonus_grand',   'Gilded Lettering',                  1, 0, 39, false, 'digital', false, null, null, false, null, false, true, 'Grand Line bonus: own every Grand Line look', 'grand', 'ink', 'gilt', true),
  -- New World (Pro)
  ('border_prism',  'Prism Foil card border',         1500, 0, 40, true,  'digital', true,  null, null, false, null, false, true, 'Rainbow foil with a light that runs round it', 'new', 'border', 'prism', false),
  ('stamp_seal',    'Stamp: Emperor’s Seal',          1500, 0, 41, true,  'digital', true,  null, null, false, null, false, true, 'A pressed gold-foil seal with a crown', 'new', 'stamp', 'seal', false),
  ('frame_storm',   'Poster frame: Storm Front',      2000, 0, 42, true,  'digital', true,  null, null, false, null, false, true, 'Thunderheads and rain; lightning strikes on screen', 'new', 'frame', 'storm', false),
  ('frame_seaking', 'Poster frame: Sea King Scales',  2000, 0, 43, true,  'digital', true,  null, null, false, null, false, true, 'Iridescent scales with a moving sheen', 'new', 'frame', 'seaking', false),
  ('fx_embers',     'Effect: Drifting Embers',        2500, 0, 44, true,  'digital', true,  null, null, false, null, false, true, 'Glowing embers rise over your poster', 'new', 'fx', 'embers', false),
  ('paper_black',   'Paper: Black Notice',            3000, 0, 45, true,  'digital', true,  null, null, false, null, false, true, 'Black stock printed in gold', 'new', 'paper', 'black', false),
  ('bonus_new',     'Effect: Conqueror’s Aura',          1, 0, 49, false, 'digital', true,  null, null, false, null, false, true, 'New World bonus: own every New World look', 'new', 'fx', 'aura', true)
on conflict (id) do update set label = excluded.label, cost = excluded.cost, aud = excluded.aud, sort = excluded.sort, active = excluded.active,
  kind = excluded.kind, pro_only = excluded.pro_only, min_order = excluded.min_order, post_fee = excluded.post_fee, with_order = excluded.with_order,
  order_over = excluded.order_over, post_alone = excluded.post_alone, once = excluded.once, sub = excluded.sub,
  tier = excluded.tier, slot = excluded.slot, val = excluded.val, bonus = excluded.bonus;

-- ---------- the poster's looks ----------
alter table public.poster_prefs add column if not exists style jsonb not null default '{}'::jsonb;

-- true if this person may use this look (free defaults and rank frames aren't shop items, so they're always fine)
create or replace function public._look_ok(uid uuid, s text, v text) returns boolean
language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.shop_items i where i.slot = s and i.val = v)
      or exists (select 1 from public.shop_items i join public.unlocks u on u.id = i.id and u.user_id = uid where i.slot = s and i.val = v)
$$;

-- a tier's bonus, if every look in the tier is unlocked and the bonus isn't yet (returns the bonus id, or null)
create or replace function public._tier_bonus(uid uuid, t text) returns text
language plpgsql security definer set search_path = '' as $$
declare b text;
begin
  if t is null then return null; end if;
  if exists (select 1 from public.shop_items s where s.tier = t and s.active and not s.bonus
             and not exists (select 1 from public.unlocks u where u.user_id = uid and u.id = s.id)) then return null; end if;
  select id into b from public.shop_items where tier = t and bonus order by sort limit 1;
  if b is null or exists (select 1 from public.unlocks where user_id = uid and id = b) then return null; end if;
  insert into public.unlocks (user_id, id) values (uid, b) on conflict do nothing;
  return b;
end $$;

-- your poster's card and frame (a shop frame must be unlocked)
create or replace function public.set_poster(item text, frame text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); f text := nullif(trim(frame), ''); i text := nullif(trim(item), ''); st jsonb;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  if f is not null and not public._look_ok(uid, 'frame', f) then raise exception 'Unlock that frame in the points shop first'; end if;
  if i is not null and not exists (select 1 from public.owned o where o.user_id = uid and o.id = i and o.status <> 'sold') then
    raise exception 'That card isn’t in your collection'; end if;
  insert into public.poster_prefs (user_id, item, frame, updated_at) values (uid, i, f, now())
  on conflict (user_id) do update set item = excluded.item, frame = excluded.frame, updated_at = now()
  returning style into st;
  return jsonb_build_object('item', i, 'frame', f, 'style', coalesce(st, '{}'::jsonb));
end $$;

-- one of the other slots: paper, pin, stamp, border, ink, fx (look null = the free default)
create or replace function public.set_poster_look(slot text, look text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); s text := lower(trim(slot)); v text := nullif(lower(trim(look)), ''); p record;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  if s not in ('paper','pin','stamp','border','ink','fx') then raise exception 'Unknown poster slot'; end if;
  if v is not null and (length(v) > 30 or not public._look_ok(uid, s, v)) then raise exception 'Unlock that look in the points shop first'; end if;
  insert into public.poster_prefs (user_id, style, updated_at) values (uid, case when v is null then '{}'::jsonb else jsonb_build_object(s, v) end, now())
  on conflict (user_id) do update
    set style = case when v is null then public.poster_prefs.style - s else public.poster_prefs.style || jsonb_build_object(s, v) end, updated_at = now()
  returning * into p;
  return jsonb_build_object('item', p.item, 'frame', p.frame, 'style', p.style);
end $$;

-- ---------- the swap: Pro-only looks need Pro now; a finished tier gives its bonus ----------
create or replace function public.redeem(item_id text, opt text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); it record; rid uuid; joined timestamptz; o text := opt; fee numeric; terms text; m record;
        rules boolean := public._shop_rules(); bon text;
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
  if it.pro_only and (rules or it.kind = 'digital') and not public._has_pro(uid) then raise exception 'This reward is for Pro members'; end if;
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
  if it.kind = 'digital' then
    insert into public.unlocks (user_id, id) values (uid, it.id) on conflict do nothing;
    bon := public._tier_bonus(uid, it.tier);
  end if;
  return public.my_points() || jsonb_build_object('redemption', rid, 'bonus', bon);
end $$;

-- ---------- the Rewards page: adds the poster's looks ----------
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
    'poster', (select jsonb_build_object('item', item, 'frame', frame, 'style', style) from public.poster_prefs where user_id = uid),
    'month', public._month_points(uid),
    'rules_from', coalesce(public._setting('shop_rules_from') #>> '{}', '2027-01-11'),
    'rules', public._shop_rules(),
    'looks', 1     -- this file has been run: the app shows the poster-look tiers
  );
end $$;

-- ---------- who can call what ----------
do $$
declare f text;
begin
  foreach f in array array['_look_ok(uuid, text, text)','_tier_bonus(uuid, text)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
  foreach f in array array['redeem(text, text)','set_poster(text, text)','set_poster_look(text, text)','my_points()'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

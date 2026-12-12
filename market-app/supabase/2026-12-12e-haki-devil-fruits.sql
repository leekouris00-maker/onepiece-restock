-- OneMate: Haki and Devil Fruits for the wanted poster (12 Dec 2026). Paste this whole file into Supabase >
-- SQL Editor > New query, then Run. Safe to run again. Needs 2026-12-12d-poster-looks.sql (and everything before it).
--
-- What changes:
--   * Two new collections in the points shop, beside East Blue, Grand Line and New World:
--       Haki          everyone       Observation 2,000 · Armament 2,800 · Conqueror's 3,600
--                                    A slot of its own on the poster, drawn round your card.
--       Devil Fruits  Pro members    Flame 2,500 · Ice 2,500 · Thunder 3,000 · Quake 3,000 · Magma 3,500 ·
--                                    Light 3,500 · Darkness 4,000. The Effect slot, drawn round the poster's edge.
--                                    Once unlocked they're yours for good, Pro or not.
--   * Own all of a collection and its bonus unlocks free (it can't be bought): All Three Haki, and the Devil Fruit pin.
--   * A poster can wear one Haki and one Devil Fruit at once.
--   * my_points says 'looks': 2, so the app shows the new collections only once this file has been run.
--   * Nothing already on sale changes price, so no notice is needed.

-- ---------- the two new collections ----------
alter table public.shop_items drop constraint if exists shop_items_tier_check;
alter table public.shop_items add constraint shop_items_tier_check check (tier is null or tier in ('east','grand','new','haki','fruit'));

insert into public.shop_items (id, label, cost, aud, sort, active, kind, pro_only, min_order, post_fee, with_order, order_over, post_alone, once, sub, tier, slot, val, bonus) values
  ('haki_observe'   , 'Observation Haki'        ,  2000, 0, 60, true , 'digital', false, null, null, false, null, false, true, 'Rings of sense ripple out from your card, with a glimpse of what comes next', 'haki', 'haki', 'observe', false),
  ('haki_armament'  , 'Armament Haki'           ,  2800, 0, 61, true , 'digital', false, null, null, false, null, false, true, 'Your card hardens to polished black, and the black spreads round it', 'haki', 'haki', 'armament', false),
  ('haki_conqueror' , 'Conqueror’s Haki'        ,  3600, 0, 62, true , 'digital', false, null, null, false, null, false, true, 'Black lightning tears out of your card and the frame flashes red', 'haki', 'haki', 'conqueror', false),
  ('bonus_haki'     , 'All Three Haki'          ,     1, 0, 69, false, 'digital', false, null, null, false, null, false, true, 'Haki bonus: own every Haki', 'haki', 'haki', 'all', true),
  ('fx_flame'       , 'Devil Fruit: Flame'      ,  2500, 0, 70, true , 'digital', true , null, null, false, null, false, true, 'Fire licks up every edge of your poster', 'fruit', 'fx', 'flame', false),
  ('fx_ice'         , 'Devil Fruit: Ice'        ,  2500, 0, 71, true , 'digital', true , null, null, false, null, false, true, 'Frost creeps in from the edges while snow falls', 'fruit', 'fx', 'ice', false),
  ('fx_thunder'     , 'Devil Fruit: Thunder'    ,  3000, 0, 72, true , 'digital', true , null, null, false, null, false, true, 'Lightning crawls round the frame, with big strikes', 'fruit', 'fx', 'thunder', false),
  ('fx_quake'       , 'Devil Fruit: Quake'      ,  3000, 0, 73, true , 'digital', true , null, null, false, null, false, true, 'The air cracks at the corners and shakes with every hit', 'fruit', 'fx', 'quake', false),
  ('fx_magma'       , 'Devil Fruit: Magma'      ,  3500, 0, 74, true , 'digital', true , null, null, false, null, false, true, 'Molten cracks glow and lava drips down the sides', 'fruit', 'fx', 'magma', false),
  ('fx_light'       , 'Devil Fruit: Light'      ,  3500, 0, 75, true , 'digital', true , null, null, false, null, false, true, 'Golden beams sweep the edges and light races round', 'fruit', 'fx', 'light', false),
  ('fx_dark'        , 'Devil Fruit: Darkness'   ,  4000, 0, 76, true , 'digital', true , null, null, false, null, false, true, 'Darkness swirls in from the corners and swallows the light', 'fruit', 'fx', 'dark', false),
  ('bonus_fruit'    , 'Pin: Devil Fruit'        ,     1, 0, 79, false, 'digital', true , null, null, false, null, false, true, 'Devil Fruit bonus: own every Devil Fruit', 'fruit', 'pin', 'fruit', true)
on conflict (id) do update set label = excluded.label, cost = excluded.cost, aud = excluded.aud, sort = excluded.sort, active = excluded.active,
  kind = excluded.kind, pro_only = excluded.pro_only, min_order = excluded.min_order, post_fee = excluded.post_fee, with_order = excluded.with_order,
  order_over = excluded.order_over, post_alone = excluded.post_alone, once = excluded.once, sub = excluded.sub,
  tier = excluded.tier, slot = excluded.slot, val = excluded.val, bonus = excluded.bonus;

-- ---------- the poster gets a Haki slot ----------
-- one of the other slots: paper, pin, stamp, border, ink, fx, haki (look null = the free default)
create or replace function public.set_poster_look(slot text, look text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); s text := lower(trim(slot)); v text := nullif(lower(trim(look)), ''); p record;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  if s not in ('paper','pin','stamp','border','ink','fx','haki') then raise exception 'Unknown poster slot'; end if;
  if v is not null and (length(v) > 30 or not public._look_ok(uid, s, v)) then raise exception 'Unlock that look in the points shop first'; end if;
  insert into public.poster_prefs (user_id, style, updated_at) values (uid, case when v is null then '{}'::jsonb else jsonb_build_object(s, v) end, now())
  on conflict (user_id) do update
    set style = case when v is null then public.poster_prefs.style - s else public.poster_prefs.style || jsonb_build_object(s, v) end, updated_at = now()
  returning * into p;
  return jsonb_build_object('item', p.item, 'frame', p.frame, 'style', p.style);
end $$;

-- ---------- the Rewards page: tells the app this file has been run ----------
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
    'looks', 2     -- 12e has been run: the app also shows Haki and Devil Fruits (1 = 12d)
  );
end $$;

-- ---------- who can call what ----------
do $$
declare f text;
begin
  foreach f in array array['set_poster_look(text, text)','my_points()'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

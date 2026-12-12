-- OneMate: Haki and Devil Fruits for the wanted poster (12 Dec 2026). Safe to run again.
-- Needs 2026-12-12d-poster-looks.sql. Also in 5 short parts (2026-12-12e-part1..5.sql), because the
-- Supabase SQL editor on iPhone cuts long pastes: run them in order, one at a time.
--   Haki (everyone): Observation 2,000 · Armament 2,800 · Conqueror's 3,600. Its own poster slot, round the card.
--   Devil Fruits (Pro, kept for good): Flame 2,500 · Ice 2,500 · Thunder 3,000 · Quake 3,000 · Magma 3,500 ·
--     Light 3,500 · Darkness 4,000. The Effect slot, round the poster's edge.
--   Bonuses (can't be bought): All Three Haki; the Devil Fruit pin.
--   my_points gains 'looks': 2 (the app shows the new collections only once this has run). From here on,
--   my_points is a small wrapper round _my_points_base: a later file that changes my_points should change
--   _my_points_base instead (or include 'looks', 2).

-- ---------- Part 1 of 5: the Haki collection ----------
alter table public.shop_items drop constraint if exists shop_items_tier_check;
alter table public.shop_items add constraint shop_items_tier_check check (tier is null or tier in ('east','grand','new','haki','fruit'));

insert into public.shop_items (id, label, cost, aud, sort, active, kind, pro_only, min_order, post_fee, with_order, order_over, post_alone, once, sub, tier, slot, val, bonus) values
('haki_observe', 'Observation Haki',  2000, 0, 60, true, 'digital', false, null, null, false, null, false, true, 'Rings of sense ripple out from your card, with a glimpse of what comes next', 'haki', 'haki', 'observe', false),
('haki_armament', 'Armament Haki',  2800, 0, 61, true, 'digital', false, null, null, false, null, false, true, 'Your card hardens to polished black, and the black spreads round it', 'haki', 'haki', 'armament', false),
('haki_conqueror', 'Conqueror’s Haki',  3600, 0, 62, true, 'digital', false, null, null, false, null, false, true, 'Black lightning tears out of your card and the frame flashes red', 'haki', 'haki', 'conqueror', false),
('bonus_haki', 'All Three Haki',     1, 0, 69, false, 'digital', false, null, null, false, null, false, true, 'Haki bonus: own every Haki', 'haki', 'haki', 'all', true)
on conflict (id) do update set label = excluded.label, cost = excluded.cost, sort = excluded.sort, active = excluded.active,
  pro_only = excluded.pro_only, sub = excluded.sub, tier = excluded.tier, slot = excluded.slot, val = excluded.val, bonus = excluded.bonus;

-- ---------- Part 2 of 5: Devil Fruits (Flame, Ice, Thunder, Quake) ----------
insert into public.shop_items (id, label, cost, aud, sort, active, kind, pro_only, min_order, post_fee, with_order, order_over, post_alone, once, sub, tier, slot, val, bonus) values
('fx_flame', 'Devil Fruit: Flame',  2500, 0, 70, true, 'digital', true, null, null, false, null, false, true, 'Fire licks up every edge of your poster', 'fruit', 'fx', 'flame', false),
('fx_ice', 'Devil Fruit: Ice',  2500, 0, 71, true, 'digital', true, null, null, false, null, false, true, 'Frost creeps in from the edges while snow falls', 'fruit', 'fx', 'ice', false),
('fx_thunder', 'Devil Fruit: Thunder',  3000, 0, 72, true, 'digital', true, null, null, false, null, false, true, 'Lightning crawls round the frame, with big strikes', 'fruit', 'fx', 'thunder', false),
('fx_quake', 'Devil Fruit: Quake',  3000, 0, 73, true, 'digital', true, null, null, false, null, false, true, 'The air cracks at the corners and shakes with every hit', 'fruit', 'fx', 'quake', false)
on conflict (id) do update set label = excluded.label, cost = excluded.cost, sort = excluded.sort, active = excluded.active,
  pro_only = excluded.pro_only, sub = excluded.sub, tier = excluded.tier, slot = excluded.slot, val = excluded.val, bonus = excluded.bonus;

-- ---------- Part 3 of 5: Devil Fruits (Magma, Light, Darkness, and the pin bonus) ----------
insert into public.shop_items (id, label, cost, aud, sort, active, kind, pro_only, min_order, post_fee, with_order, order_over, post_alone, once, sub, tier, slot, val, bonus) values
('fx_magma', 'Devil Fruit: Magma',  3500, 0, 74, true, 'digital', true, null, null, false, null, false, true, 'Molten cracks glow and lava drips down the sides', 'fruit', 'fx', 'magma', false),
('fx_light', 'Devil Fruit: Light',  3500, 0, 75, true, 'digital', true, null, null, false, null, false, true, 'Golden beams sweep the edges and light races round', 'fruit', 'fx', 'light', false),
('fx_dark', 'Devil Fruit: Darkness',  4000, 0, 76, true, 'digital', true, null, null, false, null, false, true, 'Darkness swirls in from the corners and swallows the light', 'fruit', 'fx', 'dark', false),
('bonus_fruit', 'Pin: Devil Fruit',     1, 0, 79, false, 'digital', true, null, null, false, null, false, true, 'Devil Fruit bonus: own every Devil Fruit', 'fruit', 'pin', 'fruit', true)
on conflict (id) do update set label = excluded.label, cost = excluded.cost, sort = excluded.sort, active = excluded.active,
  pro_only = excluded.pro_only, sub = excluded.sub, tier = excluded.tier, slot = excluded.slot, val = excluded.val, bonus = excluded.bonus;

-- ---------- Part 4 of 5: the poster's Haki slot ----------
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
revoke all on function public.set_poster_look(text, text) from public, anon;
grant execute on function public.set_poster_look(text, text) to authenticated;

-- ---------- Part 5 of 5: tells the app the new collections are there (looks = 2) ----------
-- keeps the existing my_points as _my_points_base and adds 'looks': 2 on top (short, so it pastes whole)
do $$ begin
  if to_regprocedure('public._my_points_base()') is null then
    alter function public.my_points() rename to _my_points_base;
  end if;
end $$;
create or replace function public.my_points() returns jsonb
language sql security definer set search_path = '' as $$
  select public._my_points_base() || jsonb_build_object('looks', 2)
$$;
revoke all on function public._my_points_base() from public, anon, authenticated;
revoke all on function public.my_points() from public, anon;
grant execute on function public.my_points() to authenticated;

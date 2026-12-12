-- OneMate 12e, Part 1 of 5: the Haki collection. Run the parts in order.
alter table public.shop_items drop constraint if exists shop_items_tier_check;
alter table public.shop_items add constraint shop_items_tier_check check (tier is null or tier in ('east','grand','new','haki','fruit'));

insert into public.shop_items (id, label, cost, aud, sort, active, kind, pro_only, min_order, post_fee, with_order, order_over, post_alone, once, sub, tier, slot, val, bonus) values
('haki_observe', 'Observation Haki',  2000, 0, 60, true, 'digital', false, null, null, false, null, false, true, 'Rings of sense ripple out from your card, with a glimpse of what comes next', 'haki', 'haki', 'observe', false),
('haki_armament', 'Armament Haki',  2800, 0, 61, true, 'digital', false, null, null, false, null, false, true, 'Your card hardens to polished black, and the black spreads round it', 'haki', 'haki', 'armament', false),
('haki_conqueror', 'Conqueror’s Haki',  3600, 0, 62, true, 'digital', false, null, null, false, null, false, true, 'Black lightning tears out of your card and the frame flashes red', 'haki', 'haki', 'conqueror', false),
('bonus_haki', 'All Three Haki',     1, 0, 69, false, 'digital', false, null, null, false, null, false, true, 'Haki bonus: own every Haki', 'haki', 'haki', 'all', true)
on conflict (id) do update set label = excluded.label, cost = excluded.cost, sort = excluded.sort, active = excluded.active,
  pro_only = excluded.pro_only, sub = excluded.sub, tier = excluded.tier, slot = excluded.slot, val = excluded.val, bonus = excluded.bonus;

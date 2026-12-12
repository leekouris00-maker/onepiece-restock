-- OneMate 12e, Part 2 of 5: Devil Fruits (Flame, Ice, Thunder, Quake). Run the parts in order.
insert into public.shop_items (id, label, cost, aud, sort, active, kind, pro_only, min_order, post_fee, with_order, order_over, post_alone, once, sub, tier, slot, val, bonus) values
('fx_flame', 'Devil Fruit: Flame',  2500, 0, 70, true, 'digital', true, null, null, false, null, false, true, 'Fire licks up every edge of your poster', 'fruit', 'fx', 'flame', false),
('fx_ice', 'Devil Fruit: Ice',  2500, 0, 71, true, 'digital', true, null, null, false, null, false, true, 'Frost creeps in from the edges while snow falls', 'fruit', 'fx', 'ice', false),
('fx_thunder', 'Devil Fruit: Thunder',  3000, 0, 72, true, 'digital', true, null, null, false, null, false, true, 'Lightning crawls round the frame, with big strikes', 'fruit', 'fx', 'thunder', false),
('fx_quake', 'Devil Fruit: Quake',  3000, 0, 73, true, 'digital', true, null, null, false, null, false, true, 'The air cracks at the corners and shakes with every hit', 'fruit', 'fx', 'quake', false)
on conflict (id) do update set label = excluded.label, cost = excluded.cost, sort = excluded.sort, active = excluded.active,
  pro_only = excluded.pro_only, sub = excluded.sub, tier = excluded.tier, slot = excluded.slot, val = excluded.val, bonus = excluded.bonus;

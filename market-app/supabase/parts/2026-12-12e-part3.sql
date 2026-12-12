-- OneMate 12e, Part 3 of 5: Devil Fruits (Magma, Light, Darkness, and the pin bonus). Run the parts in order.
insert into public.shop_items (id, label, cost, aud, sort, active, kind, pro_only, min_order, post_fee, with_order, order_over, post_alone, once, sub, tier, slot, val, bonus) values
('fx_magma', 'Devil Fruit: Magma',  3500, 0, 74, true, 'digital', true, null, null, false, null, false, true, 'Molten cracks glow and lava drips down the sides', 'fruit', 'fx', 'magma', false),
('fx_light', 'Devil Fruit: Light',  3500, 0, 75, true, 'digital', true, null, null, false, null, false, true, 'Golden beams sweep the edges and light races round', 'fruit', 'fx', 'light', false),
('fx_dark', 'Devil Fruit: Darkness',  4000, 0, 76, true, 'digital', true, null, null, false, null, false, true, 'Darkness swirls in from the corners and swallows the light', 'fruit', 'fx', 'dark', false),
('bonus_fruit', 'Pin: Devil Fruit',     1, 0, 79, false, 'digital', true, null, null, false, null, false, true, 'Devil Fruit bonus: own every Devil Fruit', 'fruit', 'pin', 'fruit', true)
on conflict (id) do update set label = excluded.label, cost = excluded.cost, sort = excluded.sort, active = excluded.active,
  pro_only = excluded.pro_only, sub = excluded.sub, tier = excluded.tier, slot = excluded.slot, val = excluded.val, bonus = excluded.bonus;

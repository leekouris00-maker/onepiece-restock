-- OneMate set bounties, part 4 of 8 (13 Dec 2026). Run the parts in order, one at a time.
insert into public.set_info (code, name, kind, set_id, released, size, leaders, secs) values
('ST05','Starter Deck 5 Film Edition','starter','17687','2023-02-03',17,'{ST05-001}','{}'),
('ST06','Starter Deck 6 Absolute Justice','starter','17699','2023-03-10',17,'{ST06-001}','{}'),
('ST07','Starter Deck 7 Big Mom Pirates','starter','22930','2023-06-30',17,'{ST07-001}','{}'),
('ST08','Starter Deck 8 Monkey.D.Luffy','starter','22956','2023-08-11',15,'{ST08-001}','{}'),
('ST09','Starter Deck 9 Yamato','starter','22957','2023-08-11',15,'{ST09-001}','{}'),
('ST10','Ultra Deck The Three Captains','starter','23243','2023-11-10',17,'{ST10-001,ST10-002,ST10-003}','{}'),
('ST12','Starter Deck 12 Zoro and Sanji','starter','23348','2024-03-15',17,'{ST12-001}','{}'),
('ST13','Ultra Deck The Three Brothers','starter','23349','2024-04-19',19,'{ST13-001,ST13-002,ST13-003}','{}'),
('ST14','Starter Deck 14 3D2Y','starter','23489','2024-08-16',17,'{ST14-001}','{}'),
('ST21','Starter Deck 21 EX Gear 5','starter','23991','2025-03-14',17,'{ST21-001}','{}'),
('ST22','Starter Deck 22 Ace & Newgate','starter','24304','2025-09-05',17,'{ST22-001}','{}'),
('ST29','Starter Deck 29 Egghead','starter','24575','2026-01-16',17,'{ST29-001}','{}'),
('ST30','Starter Deck 30 EX Luffy & Ace','starter','24678','2026-06-12',17,'{ST30-001}','{}')
on conflict (code) do update set name = excluded.name, kind = excluded.kind, set_id = excluded.set_id, released = excluded.released,
  size = excluded.size, leaders = excluded.leaders, secs = excluded.secs, updated_at = now();

-- ---------- Part 3 of 4: amounts, claims, and topping up old claims ----------
create or replace function public._set_amt(kind text, pct integer) returns integer
language sql immutable set search_path = '' as $$
  select case when kind = 'starter' then case pct when 25 then 25 when 50 then 50 when 75 then 100 when 100 then 250 end
              else case pct when 10 then 25 when 25 then 75 when 50 then 150 when 75 then 300 when 100 then 750 end end
$$;

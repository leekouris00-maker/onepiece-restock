-- OneMate set bounties, part 3 of 8 (13 Dec 2026). Run the parts in order, one at a time.
insert into public.set_info (code, name, kind, set_id, released, size, leaders, secs) values
('OP10','Royal Blood','booster','23766','2025-03-21',119,'{OP10-001,OP10-002,OP10-003,OP10-022,OP10-042,OP10-099}','{OP10-118,OP10-119}'),
('OP11','A Fist of Divine Speed','booster','24241','2025-06-06',119,'{OP11-001,OP11-021,OP11-022,OP11-040,OP11-041,OP11-062}','{OP11-118,OP11-119}'),
('OP12','Legacy of the Master','booster','24302','2025-08-22',119,'{OP12-001,OP12-020,OP12-040,OP12-041,OP12-061,OP12-081}','{OP12-118,OP12-119}'),
('OP13','Carrying On His Will','booster','24303','2025-11-07',120,'{OP13-001,OP13-002,OP13-003,OP13-004,OP13-079,OP13-100}','{OP13-118,OP13-119,OP13-120}'),
('OP14','OP14-EB04: The Azure Sea''s Seven','booster','24537','2026-01-16',120,'{OP14-001,OP14-020,OP14-040,OP14-041,OP14-060,OP14-079,OP14-080}','{OP14-119,OP14-120}'),
('OP15','OP15-EB04: Adventure on Kami''s Island','booster','24637','2026-04-03',119,'{OP15-001,OP15-002,OP15-022,OP15-039,OP15-058,OP15-098}','{OP15-118,OP15-119}'),
('OP16','The Time of Battle','booster','24664','2026-06-12',119,'{OP16-001,OP16-022,OP16-041,OP16-060,OP16-079,OP16-080}','{OP16-118,OP16-119}'),
('OP17','The World''s Strongest Warriors','booster','24736','2026-08-28',119,'{OP17-001,OP17-020,OP17-039,OP17-058,OP17-079,OP17-099}','{OP17-118,OP17-119}'),
('OP18','The Dominance of God','booster','24833','2026-11-20',119,'{OP18-001,OP18-021,OP18-022,OP18-041,OP18-060,OP18-079}','{OP18-118,OP18-119}'),
('ST01','Starter Deck 1 Straw Hat Crew','starter','3189','2022-12-02',17,'{ST01-001}','{}'),
('ST02','Starter Deck 2 Worst Generation','starter','3191','2022-12-02',17,'{ST02-001}','{}'),
('ST03','Starter Deck 3 The Seven Warlords of The Sea','starter','3192','2022-12-02',17,'{ST03-001}','{}'),
('ST04','Starter Deck 4 Animal Kingdom Pirates','starter','3190','2022-12-02',17,'{ST04-001}','{}')
on conflict (code) do update set name = excluded.name, kind = excluded.kind, set_id = excluded.set_id, released = excluded.released,
  size = excluded.size, leaders = excluded.leaders, secs = excluded.secs, updated_at = now();

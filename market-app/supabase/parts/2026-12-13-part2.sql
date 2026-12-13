-- OneMate set bounties, part 2 of 8 (13 Dec 2026). Run the parts in order, one at a time.
-- ---------- Part 2 of 4: today's sets (the daily prices job adds new ones) ----------
insert into public.set_info (code, name, kind, set_id, released, size, leaders, secs) values
('EB01','Extra Booster Memorial Collection','extra','23333','2024-05-03',61,'{EB01-001,EB01-021,EB01-040}','{EB01-061}'),
('EB02','Extra Booster Anime 25th Collection','extra','23834','2025-05-09',61,'{EB02-010}','{EB02-061}'),
('EB03','Extra Booster One Piece Heroines Edition','extra','24545','2026-02-20',62,'{EB03-001}','{EB03-061,EB03-062}'),
('EB05','Extra Booster One Piece Heroines Edition Vol. 2','extra','24820','2026-10-30',61,'{EB05-010}','{EB05-061}'),
('OP01','Romance Dawn','booster','3188','2022-12-02',121,'{OP01-001,OP01-002,OP01-003,OP01-031,OP01-060,OP01-061,OP01-062,OP01-091}','{OP01-120,OP01-121}'),
('OP02','Paramount War','booster','17698','2023-03-10',121,'{OP02-001,OP02-002,OP02-025,OP02-026,OP02-049,OP02-071,OP02-072,OP02-093}','{OP02-120,OP02-121}'),
('OP03','Pillars of Strength','booster','22890','2023-06-30',123,'{OP03-001,OP03-021,OP03-022,OP03-040,OP03-058,OP03-076,OP03-077,OP03-099}','{OP03-122,OP03-123}'),
('OP04','Kingdoms of Intrigue','booster','23024','2023-09-22',119,'{OP04-001,OP04-019,OP04-020,OP04-039,OP04-040,OP04-058}','{OP04-118,OP04-119}'),
('OP05','Awakening of the New Era','booster','23213','2023-12-08',119,'{OP05-001,OP05-002,OP05-022,OP05-041,OP05-060,OP05-098}','{OP05-118,OP05-119}'),
('OP06','Wings of the Captain','booster','23272','2024-03-15',119,'{OP06-001,OP06-020,OP06-021,OP06-022,OP06-042,OP06-080}','{OP06-118,OP06-119}'),
('OP07','500 Years in the Future','booster','23387','2024-06-28',119,'{OP07-001,OP07-019,OP07-038,OP07-059,OP07-079,OP07-097}','{OP07-118,OP07-119}'),
('OP08','Two Legends','booster','23462','2024-09-13',119,'{OP08-001,OP08-002,OP08-021,OP08-057,OP08-058,OP08-098}','{OP08-118,OP08-119}'),
('OP09','Emperors in the New World','booster','23589','2024-12-13',119,'{OP09-001,OP09-022,OP09-042,OP09-061,OP09-062,OP09-081}','{OP09-118,OP09-119}')
on conflict (code) do update set name = excluded.name, kind = excluded.kind, set_id = excluded.set_id, released = excluded.released,
  size = excluded.size, leaders = excluded.leaders, secs = excluded.secs, updated_at = now();

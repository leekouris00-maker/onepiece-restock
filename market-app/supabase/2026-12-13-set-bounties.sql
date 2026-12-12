-- OneMate: bigger set bounties, a 10% step, Leader and Secret Rare bounties, release-week bounties (13 Dec 2026).
-- Safe to run again. Needs 2026-12-12e-haki-devil-fruits.sql. Also in short parts (parts/2026-12-13-part1..N.sql),
-- because the Supabase SQL editor on iPhone cuts long pastes: run them in order, one at a time.
--   Booster and extra sets: 10% ฿25M · 25% ฿75M · 50% ฿150M · 75% ฿300M · 100% ฿750M (was 25/50/100/250, no 10%).
--   Starter decks keep 25% ฿25M · 50% ฿50M · 75% ฿100M · 100% ฿250M (one deck nearly completes one).
--   Every Leader in a set (2+ Leaders): ฿50M. Every Secret Rare: ฿100M.
--   Release week: 10 different cards from a new booster or extra set, added in its first 14 days: ฿50M.
--   All bounty only (no spendable points). Steps already claimed are topped up to the new amounts.
--   The database now knows each set's size (set_info), so the app can't claim a set is smaller than it is.
--   set_info is filled below and kept up to date by the daily Market data prices job (set_info.py --push).

-- ---------- Part 1 of 4: the set facts table ----------
create table if not exists public.set_info (
  code text primary key,            -- card-number prefix: OP05, EB01, ST10
  name text not null,
  kind text not null check (kind in ('booster','extra','starter')),
  set_id text,
  released date,
  size integer not null check (size between 10 and 400),
  leaders text[] not null default '{}',
  secs text[] not null default '{}',
  updated_at timestamptz not null default now()
);
alter table public.set_info enable row level security;
drop policy if exists "read all" on public.set_info;
create policy "read all" on public.set_info for select to anon, authenticated using (true);
revoke insert, update, delete on public.set_info from anon, authenticated;
grant select on public.set_info to anon, authenticated;
grant all on public.set_info to service_role;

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
('OP09','Emperors in the New World','booster','23589','2024-12-13',119,'{OP09-001,OP09-022,OP09-042,OP09-061,OP09-062,OP09-081}','{OP09-118,OP09-119}'),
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
('ST04','Starter Deck 4 Animal Kingdom Pirates','starter','3190','2022-12-02',17,'{ST04-001}','{}'),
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

create or replace function public._set_have(uid uuid, nums text[]) returns integer
language sql stable set search_path = '' as $$
  select count(distinct upper(num))::integer from public.owned where user_id = uid and status = 'owned' and upper(num) = any(nums)
$$;

-- size comes from set_info now; the app's size is ignored (kept so older app versions still call it the same way)
create or replace function public.claim_set(code text, size integer, pct integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); s public.set_info; have integer; need integer; amt integer;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  select * into s from public.set_info i where i.code = upper(claim_set.code);
  if s.code is null then raise exception 'That set isn’t ready for bounties yet. Try again tomorrow.'; end if;
  amt := public._set_amt(s.kind, pct);
  if amt is null then raise exception 'Bad step'; end if;
  select count(distinct upper(num)) into have from public.owned
   where user_id = uid and status = 'owned' and upper(num) like s.code || '-%';
  need := ceil(s.size * pct / 100.0);
  if have < need then raise exception 'Not there yet (% of %)', have, need; end if;
  insert into public.bounty_log (user_id, delta, label, ref)
  values (uid, amt, s.code || ' ' || pct || '% complete', 'set:' || s.code || ':' || pct)
  on conflict (user_id, ref) do nothing;
  return public.my_points();
end $$;

-- part: 'lead' (every Leader, 2+ in the set) or 'sec' (every Secret Rare)
create or replace function public.claim_part(code text, part text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); s public.set_info; nums text[]; amt integer; what text;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  select * into s from public.set_info i where i.code = upper(claim_part.code);
  if s.code is null then raise exception 'That set isn’t ready for bounties yet. Try again tomorrow.'; end if;
  if part = 'lead' and cardinality(s.leaders) >= 2 then nums := s.leaders; amt := 50; what := 'every Leader';
  elsif part = 'sec' and cardinality(s.secs) >= 1 then nums := s.secs; amt := 100; what := 'every Secret Rare';
  else raise exception 'No bounty like that for this set'; end if;
  if public._set_have(uid, nums) < cardinality(nums) then
    raise exception 'Not there yet (% of %)', public._set_have(uid, nums), cardinality(nums);
  end if;
  insert into public.bounty_log (user_id, delta, label, ref)
  values (uid, amt, s.code || ': ' || what, 'part:' || s.code || ':' || part)
  on conflict (user_id, ref) do nothing;
  return public.my_points();
end $$;

-- release week: 10 different card numbers from a new booster or extra set, added in its first 14 days
create or replace function public._event_have(uid uuid, s public.set_info) returns integer
language sql stable set search_path = '' as $$
  select count(distinct upper(num))::integer from public.owned
   where user_id = uid and upper(num) like s.code || '-%' and added between s.released and s.released + 13
$$;

create or replace function public.claim_event(code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); s public.set_info; today date := public._mel_today();
begin
  if uid is null then raise exception 'Sign in first'; end if;
  select * into s from public.set_info i where i.code = upper(claim_event.code) and i.kind in ('booster','extra');
  if s.code is null or s.released is null or today not between s.released and s.released + 13 then
    raise exception 'That release-week bounty isn’t open';
  end if;
  if public._event_have(uid, s) < 10 then raise exception 'Not there yet (% of 10)', public._event_have(uid, s); end if;
  insert into public.bounty_log (user_id, delta, label, ref)
  values (uid, 50, s.code || ' release week', 'event:' || s.code)
  on conflict (user_id, ref) do nothing;
  return public.my_points();
end $$;

revoke all on function public.claim_set(text, integer, integer) from public, anon;
revoke all on function public.claim_part(text, text) from public, anon;
revoke all on function public.claim_event(text) from public, anon;
grant execute on function public.claim_set(text, integer, integer) to authenticated;
grant execute on function public.claim_part(text, text) to authenticated;
grant execute on function public.claim_event(text) to authenticated;

-- steps people already claimed go up to the new amounts (once: the 'setup:' ref is unique per person)
insert into public.bounty_log (user_id, delta, label, ref)
select b.user_id, public._set_amt(i.kind, split_part(b.ref, ':', 3)::int) - b.delta,
       i.code || ' ' || split_part(b.ref, ':', 3) || '% bounty raised', 'setup:' || i.code || ':' || split_part(b.ref, ':', 3)
  from public.bounty_log b join public.set_info i on i.code = split_part(b.ref, ':', 2)
 where b.ref like 'set:%' and public._set_amt(i.kind, split_part(b.ref, ':', 3)::int) > b.delta
on conflict (user_id, ref) do nothing;

-- ---------- Part 4 of 4: tells the app (set_v = 2), with your Leader/SEC claims and release weeks ----------
create or replace function public.my_points() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); today date := public._mel_today();
begin
  return public._my_points_base() || jsonb_build_object('looks', 2, 'set_v', 2,
    'parts', coalesce((select jsonb_agg(ref) from public.bounty_log where user_id = uid and ref like 'part:%'), '[]'::jsonb),
    'events', coalesce((select jsonb_agg(jsonb_build_object('code', s.code, 'name', s.name, 'starts', s.released, 'ends', s.released + 13,
                              'open', today >= s.released, 'have', case when today >= s.released then public._event_have(uid, s) else 0 end,
                              'need', 10, 'amt', 50, 'claimed', exists (select 1 from public.bounty_log b where b.user_id = uid and b.ref = 'event:' || s.code))
                              order by s.released)
                        from public.set_info s
                       where s.kind in ('booster','extra') and s.released is not null
                         and today <= s.released + 13 and s.released <= today + 45), '[]'::jsonb));
end $$;
revoke all on function public.my_points() from public, anon;
grant execute on function public.my_points() to authenticated;

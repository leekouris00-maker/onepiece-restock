-- OneMate 14 Dec 2026: rank-up rewards, scanned-card milestones, 30 days of Pro for points, looks on trade lists.
-- Run on the iPhone as parts/2026-12-14-part1..7.sql, one at a time, in order. Safe to run again.
-- my_points becomes a wrapper round _my_points_v3 (the old my_points). A later file that changes my_points
-- must keep rank_v, act, scanned and ranks.

-- ---------- Part 1 of 7: rank-up rewards (points, once per rank, from bounty earned by activity) ----------
do $$ declare c text; begin
  select conname into c from pg_constraint
   where conrelid = 'public.points_ledger'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%kind%';
  if c is not null then execute format('alter table public.points_ledger drop constraint %I', c); end if;
  alter table public.points_ledger add constraint points_ledger_kind_check
    check (kind in ('checkin','streak','milestone','quest','redeem','refund','adjust','rank'));
end $$;
create table if not exists public.rank_claims (
  user_id uuid not null references auth.users on delete cascade,
  id text not null,
  pts integer not null,
  created_at timestamptz not null default now(),
  primary key (user_id, id)
);
alter table public.rank_claims enable row level security;
revoke all on public.rank_claims from anon, authenticated;
grant all on public.rank_claims to service_role;
-- bounty from activity (check-ins, streaks, milestones, weekly bounties) at normal amounts; set bounty and rank rewards don't count
create or replace function public._act_bounty(uid uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(coalesce(base, delta)), 0)::integer from public.points_ledger
   where user_id = uid and kind in ('checkin','streak','milestone','quest')
$$;
create or replace function public._rank_steps() returns table (id text, label text, at integer, pts integer)
language sql immutable set search_path = '' as $$
  values ('supernova','Supernova',500,100), ('worstgen','Worst Generation',1000,250), ('warlord','Warlord',2000,500),
         ('emperor','Emperor',5000,1000), ('king','Pirate King',10000,2500)
$$;
revoke all on function public._act_bounty(uuid) from public, anon, authenticated;

-- ---------- Part 2 of 7: claim a rank-up reward ----------
create or replace function public.claim_rank(rid text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); r record; added integer;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  perform pg_advisory_xact_lock(hashtext('points:' || uid::text));
  select * into r from public._rank_steps() s where s.id = rid;
  if r.id is null then raise exception 'No rank like that'; end if;
  if public._act_bounty(uid) < r.at then raise exception 'Rank not reached yet'; end if;
  insert into public.rank_claims (user_id, id, pts) values (uid, r.id, r.pts) on conflict do nothing;
  get diagnostics added = row_count;
  if added > 0 then
    insert into public.points_ledger (user_id, delta, kind, label, ref) values (uid, r.pts, 'rank', 'Reached ' || r.label, 'rank:' || r.id);
  end if;
  return public.my_points() || jsonb_build_object('claimed', added > 0, 'points', r.pts);
end $$;
revoke all on function public.claim_rank(text) from public, anon;
grant execute on function public.claim_rank(text) to authenticated;

-- ---------- Part 3 of 7: cards added from the scanner ----------
create table if not exists public.scan_log (
  user_id uuid not null references auth.users on delete cascade,
  day date not null,
  n integer not null default 0,
  primary key (user_id, day)
);
alter table public.scan_log enable row level security;
revoke all on public.scan_log from anon, authenticated;
grant all on public.scan_log to service_role;
create or replace function public._scanned(uid uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(n), 0)::integer from public.scan_log where user_id = uid
$$;
-- at most 60 cards a call and 120 a day count, so a milestone can't be reached in one go
create or replace function public.log_scanned(n integer) returns integer
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); k integer := least(greatest(coalesce(n, 0), 0), 60);
begin
  if uid is null then return 0; end if;
  if k > 0 then
    insert into public.scan_log (user_id, day, n) values (uid, public._mel_today(), k)
    on conflict (user_id, day) do update set n = least(public.scan_log.n + k, 120);
  end if;
  return public._scanned(uid);
end $$;
-- scans before today: each day someone scanned and added counts once (at least one card each time)
insert into public.scan_log (user_id, day, n)
select user_id, day, least(n, 120) from public.usage where name = 'scan_add'
on conflict (user_id, day) do nothing;
revoke all on function public._scanned(uuid) from public, anon, authenticated;
revoke all on function public.log_scanned(integer) from public, anon;
grant execute on function public.log_scanned(integer) to authenticated;

-- ---------- Part 4 of 7: milestones for 100, 250 and 500 scanned cards ----------
create or replace function public.claim_milestone(mid text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); pts integer; lbl text; ok boolean := false; items integer; added integer;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  select x.p, x.l into pts, lbl from (values
    ('card1', 50, 'Add your first card'), ('card10', 100, '10 things in your collection'), ('card50', 200, '50 things in your collection'),
    ('scan', 50, 'Scan a card with the camera'), ('alert', 25, 'Set a price alert'), ('import', 100, 'Import your collection'),
    ('scan100', 150, 'Scan 100 cards'), ('scan250', 300, 'Scan 250 cards'), ('scan500', 600, 'Scan 500 cards')
  ) as x(id, p, l) where x.id = mid;
  if pts is null then raise exception 'Unknown milestone'; end if;
  select count(*) into items from public.owned where user_id = uid and status = 'owned';
  ok := case mid
    when 'card1' then items >= 1
    when 'card10' then items >= 10
    when 'card50' then items >= 50
    when 'scan' then exists (select 1 from public.usage where user_id = uid and name = 'scan_add')
    when 'import' then exists (select 1 from public.usage where user_id = uid and name = 'import')
    when 'alert' then exists (select 1 from public.watchlist where user_id = uid and (below is not null or above is not null))
    when 'scan100' then public._scanned(uid) >= 100
    when 'scan250' then public._scanned(uid) >= 250
    when 'scan500' then public._scanned(uid) >= 500
  end;
  if not ok then raise exception 'Not done yet'; end if;
  insert into public.milestones (user_id, id) values (uid, mid) on conflict do nothing;
  get diagnostics added = row_count;
  if added > 0 then
    insert into public.points_ledger (user_id, delta, kind, label, ref) values (uid, pts, 'milestone', lbl, mid);
  end if;
  return public.my_points() || jsonb_build_object('claimed', added > 0, 'points', pts);
end $$;

-- ---------- Part 5 of 7: 30 days of Pro in the shop (again whenever Pro has run out) ----------
insert into public.shop_items (id, label, cost, aud, sort, active, kind, pro_only, once, sub)
values ('pass30', '30 days of Pro', 3750, 0, 61, true, 'digital', false, false, 'Every Pro feature for 30 days. Not while you already have Pro')
on conflict (id) do update set label = excluded.label, cost = excluded.cost, active = true, kind = 'digital',
  pro_only = false, once = false, sub = excluded.sub;
-- runs inside redeem(): if Pro can't be given, the whole swap is undone and no points are taken
create or replace function public._pass30() returns trigger
language plpgsql security definer set search_path = '' as $$
declare m record;
begin
  if not public._pro_live() then raise exception 'Everyone has Pro features right now'; end if;
  select * into m from public.members where user_id = new.user_id;
  if m.user_id is not null and m.until > now() then
    raise exception 'You already have Pro until %', to_char(m.until at time zone 'Australia/Melbourne', 'FMDD Mon'); end if;
  insert into public.members (user_id, source, until, status, note, updated_at)
  values (new.user_id, 'pass', now() + interval '30 days', 'pass', '30 days of Pro from points', now())
  on conflict (user_id) do update set source = 'pass', until = excluded.until, status = 'pass', note = excluded.note, updated_at = now();
  return new;
end $$;
revoke all on function public._pass30() from public, anon, authenticated;
drop trigger if exists redemptions_pass30 on public.redemptions;
create trigger redemptions_pass30 before insert on public.redemptions
  for each row when (new.item = 'pass30') execute function public._pass30();

-- ---------- Part 6 of 7: tells the app (rank_v 1, activity bounty, scanned cards, rank rewards claimed) ----------
do $$ begin
  if to_regprocedure('public._my_points_v3()') is null then
    alter function public.my_points() rename to _my_points_v3;
  end if;
end $$;
create or replace function public.my_points() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  return public._my_points_v3() || jsonb_build_object('rank_v', 1, 'act', public._act_bounty(uid), 'scanned', public._scanned(uid),
    'ranks', coalesce((select jsonb_agg(id) from public.rank_claims where user_id = uid), '[]'::jsonb));
end $$;
revoke all on function public._my_points_v3() from public, anon, authenticated;
revoke all on function public.my_points() from public, anon;
grant execute on function public.my_points() to authenticated;

-- ---------- Part 7 of 7: trade lists show the owner’s wanted poster (bounty, card, looks) ----------
do $$ begin
  if to_regprocedure('public._get_trade_list_v1(text)') is null then
    alter function public.get_trade_list(text) rename to _get_trade_list_v1;
  end if;
end $$;
create or replace function public.get_trade_list(lid text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r jsonb := public._get_trade_list_v1(lid); u uuid; p record;
begin
  if r is null then return null; end if;
  select user_id into u from public.trade_lists where id = lid;
  select * into p from public.poster_prefs where user_id = u;
  return r || jsonb_build_object('poster', jsonb_build_object(
    'bounty', public._bounty(u), 'frame', p.frame, 'style', coalesce(p.style, '{}'::jsonb),
    'card', (select jsonb_build_object('card', o.card, 'name', o.name, 'num', o.num)
               from public.owned o where o.user_id = u and o.id = p.item and o.status = 'owned'),
    'unlocks', coalesce((select jsonb_agg(x.id) from public.unlocks x where x.user_id = u
      and (x.id like 'bonus_%' or exists (select 1 from public.shop_items s where s.id = x.id and s.tier is not null))), '[]'::jsonb)));
end $$;
revoke all on function public._get_trade_list_v1(text) from public, anon, authenticated;
revoke all on function public.get_trade_list(text) from public;
grant execute on function public.get_trade_list(text) to anon, authenticated;

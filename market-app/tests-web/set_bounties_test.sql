-- Local Postgres check of supabase/2026-12-13-set-bounties.sql (13 Dec 2026).
-- Load shim.sql and every earlier file first (as for haki_fruits_test.sql), then run this file.
\set ON_ERROR_STOP 1
insert into auth.users (id, email, created_at) values
  ('00000000-0000-0000-0000-0000000000e1','old@x', now() - interval '60 days'),
  ('00000000-0000-0000-0000-0000000000e2','new@x', now() - interval '60 days');
create function pg_temp.as_user(u text) returns void language sql as $$ select set_config('request.jwt.claim.sub', u, false), set_config('role', 'authenticated', false) $$;
create function pg_temp.reset() returns void language sql as $$ select set_config('role', 'postgres', false), set_config('request.jwt.claim.sub', '', false) $$;
create function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$ begin if not coalesce(ok, false) then raise exception 'CHECK FAILED: %', what; end if; end $$;
create function pg_temp.fails(q text, msg text) returns boolean language plpgsql as $$ begin execute q; return false; exception when others then return sqlerrm like '%' || msg || '%'; end $$;
-- e1 owns 60 of OP05 (OP05-001..060) and claimed 25% and 50% before this file
insert into public.owned (id, user_id, name, num, status, added)
select 'e1-' || g, '00000000-0000-0000-0000-0000000000e1', 'x', 'OP05-' || lpad(g::text, 3, '0'), 'owned', current_date - 100 from generate_series(1, 60) g;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e1');
select public.claim_set('OP05', 119, 25); select public.claim_set('OP05', 119, 50);
select pg_temp.reset();
select pg_temp.check((select sum(delta) from public.bounty_log where user_id = '00000000-0000-0000-0000-0000000000e1') = 75, 'old amounts 25 + 50');

\ir ../supabase/2026-12-13-set-bounties.sql
\ir ../supabase/2026-12-13-set-bounties.sql
select pg_temp.check((select size from public.set_info where code = 'OP05') = 119, 'OP05 has 119 numbers');
select pg_temp.check((select sum(delta) from public.bounty_log where user_id = '00000000-0000-0000-0000-0000000000e1') = 225, 'topped up once to 75 + 150');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000e1');
select pg_temp.check(public.my_points() ->> 'set_v' = '2' and public.my_points() ->> 'looks' = '2', 'flags');
select public.claim_set('OP05', 119, 10);
select pg_temp.check((public.my_points() ->> 'bounty')::int = 250, '10% adds 25');
select pg_temp.check(pg_temp.fails($$select public.claim_set('OP05', 10, 75)$$, 'Not there yet'), 'tiny size from the app is ignored');
select pg_temp.check(pg_temp.fails($$select public.claim_set('OP05', 119, 33)$$, 'Bad step'), 'bad step');
select pg_temp.check(pg_temp.fails($$select public.claim_set('ZZ99', 50, 10)$$, 'isn’t ready'), 'unknown set');
select pg_temp.check(pg_temp.fails($$select public.claim_set('ST01', 17, 10)$$, 'Bad step'), 'starters have no 10% step');
-- Leaders: OP05 Leaders are all inside 001..060? claim only if every one is owned
select pg_temp.reset();
select pg_temp.check(cardinality((select leaders from public.set_info where code = 'OP05')) = 6, 'OP05 has 6 Leaders');
insert into public.owned (id, user_id, name, num, status) select 'e1-l' || n, '00000000-0000-0000-0000-0000000000e1', 'L', n, 'owned'
  from unnest((select leaders from public.set_info where code = 'OP05')) n;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e1');
select public.claim_part('OP05', 'lead');
select public.claim_part('OP05', 'lead');
select pg_temp.check((public.my_points() ->> 'bounty')::int = 300, 'every Leader adds 50, once');
select pg_temp.check(public.my_points() -> 'parts' ? 'part:OP05:lead', 'parts listed');
select pg_temp.check(pg_temp.fails($$select public.claim_part('OP05', 'sec')$$, 'Not there yet'), 'SECs not owned');
select pg_temp.check(pg_temp.fails($$select public.claim_part('EB02', 'lead')$$, 'No bounty like that'), 'one-Leader set has no Leader bounty');
select pg_temp.reset();

-- release week: a set released 5 days ago
insert into public.set_info (code, name, kind, released, size, leaders, secs) values ('OP99', 'Test', 'booster', public._mel_today() - 5, 119, '{}', '{}'),
  ('OP98', 'Soon', 'booster', public._mel_today() + 20, 119, '{}', '{}'), ('OP97', 'Over', 'booster', public._mel_today() - 20, 119, '{}', '{}');
insert into public.owned (id, user_id, name, num, status, added)
select 'e2-' || g, '00000000-0000-0000-0000-0000000000e2', 'x', 'OP99-' || lpad(g::text, 3, '0'), 'owned', public._mel_today() - case when g = 1 then 9 else 1 end from generate_series(1, 10) g;
insert into public.owned (id, user_id, name, num, status, added) values ('e2-dup', '00000000-0000-0000-0000-0000000000e2', 'x', 'OP99-002', 'owned', public._mel_today());
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e2');
select pg_temp.check(jsonb_array_length(public.my_points() -> 'events') = 2, 'open and upcoming listed, finished one not');
select pg_temp.check((public.my_points() -> 'events' -> 0 ->> 'have')::int = 9, 'card added before release does not count');
select pg_temp.check(pg_temp.fails($$select public.claim_event('OP99')$$, 'Not there yet (9 of 10)'), '9 of 10');
select pg_temp.reset();
insert into public.owned (id, user_id, name, num, status, added) values ('e2-11', '00000000-0000-0000-0000-0000000000e2', 'x', 'OP99-011', 'owned', public._mel_today());
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e2');
select public.claim_event('OP99'); select public.claim_event('OP99');
select pg_temp.check((public.my_points() ->> 'bounty')::int = 50, 'release week adds 50, once');
select pg_temp.check((public.my_points() -> 'events' -> 0 ->> 'claimed')::boolean, 'claimed shows');
select pg_temp.check(pg_temp.fails($$select public.claim_event('OP98')$$, 'isn’t open'), 'not open yet');
select pg_temp.check(pg_temp.fails($$select public.claim_event('OP97')$$, 'isn’t open'), 'closed');
select pg_temp.check(pg_temp.fails($$insert into public.set_info (code, name, kind, size) values ('XX01','x','booster',50)$$, 'permission'), 'app cannot write set_info');
select pg_temp.reset();
\echo 'set bounties: all checks passed'

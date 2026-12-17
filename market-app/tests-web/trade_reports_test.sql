-- Local Postgres 16 check of supabase/2026-12-17b-trade-reports.sql (17 Dec 2026). Load shim.sql and the whole chain,
-- then traders_test.sql and trade_safety_test.sql (they leave A, B, C and C's report of A), then this. Run from the repo root.
\set ON_ERROR_STOP 1
select set_config('role', 'postgres', false);
\i market-app/supabase/2026-12-17b-trade-reports.sql
\i market-app/supabase/2026-12-17b-trade-reports.sql
create or replace function pg_temp.as_user(u text) returns void language sql as $$ select set_config('role', 'postgres', false), set_config('request.jwt.claim.sub', u, false), set_config('role', 'authenticated', false) $$;
create or replace function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$ begin if not ok then raise exception 'FAIL: %', what; end if; raise notice 'ok: %', what; end $$;
create or replace function pg_temp.fails(q text, why text, what text) returns void language plpgsql as $$ begin
  begin execute q; exception when others then if sqlerrm like why then raise notice 'ok: %', what; return; end if; raise exception 'FAIL: % gave %', what, sqlerrm; end; raise exception 'FAIL: % was allowed', what; end $$;
\set A '00000000-0000-0000-0000-0000000000a1'
\set B '00000000-0000-0000-0000-0000000000b1'
\set C '00000000-0000-0000-0000-0000000000c1'
delete from public.owners; insert into public.owners (user_id) values (:'B');
delete from public.trade_bans; delete from public.trade_blocks;
update public.trade_reports set done = false, done_at = null;
select set_config('t.n', (select count(*)::text from public.trade_reports), false);
select pg_temp.check(current_setting('t.n')::int >= 1, 'there is a report to work with');
select set_config('t.r', (select id::text from public.trade_reports where reported = :'A' and reason = 'Scam or fake cards' limit 1), false);

-- only the owner
select pg_temp.as_user(:'C');
select pg_temp.fails($$select public.owner_reports()$$, 'Only the owner%', 'a member can''t read reports');
select pg_temp.fails($$select public.owner_report_done('$$ || current_setting('t.r') || $$', true)$$, 'Only the owner%', 'a member can''t close or ban');
select pg_temp.fails($$select public.owner_report_unban('$$ || current_setting('t.r') || $$')$$, 'Only the owner%', 'a member can''t unban');
select pg_temp.fails($$update public.trade_reports set done = true$$, 'permission denied%', 'reports table still private');

-- the owner sees them, open and oldest first, with both emails and the copy of what was said
select pg_temp.as_user(:'B');
select pg_temp.check(jsonb_array_length(public.owner_reports()) = current_setting('t.n')::int, 'owner sees every open report');
select pg_temp.check((select x->>'reported' = 'a@x' and x->>'reporter' = 'c@x' and x->>'name' = 'Lee' and x->>'note' = 'asked for money first' and not (x->>'done')::boolean and not (x->>'banned')::boolean
  from jsonb_array_elements(public.owner_reports()) x where x->>'id' = current_setting('t.r')), 'who, by whom, name and note');
select pg_temp.fails($$select public.owner_report_done('00000000-0000-0000-0000-000000000999')$$, 'Report not found', 'unknown report');

-- A has an open request from B before the ban
select pg_temp.as_user(:'B');
select pg_temp.check(public.ask_trade('aaaaaaaaaaaa','[{"id":"a1"}]','Swap?',null) is not null, 'B asks A (before the ban)');
-- mark done without a ban: A can still trade
select pg_temp.check((public.owner_report_done(current_setting('t.r')::uuid)->>'banned')::boolean = false, 'done, no ban');
select pg_temp.check((select (x->>'done')::boolean and x->>'done_at' is not null from jsonb_array_elements(public.owner_reports()) x where x->>'id' = current_setting('t.r')), 'shows as dealt with');
select set_config('role', 'postgres', false);
select pg_temp.check((select count(*) from public.trade_bans) = 0 and (select count(*) from public.trade_requests where status = 'new' and to_user = :'A' and from_user = :'B') = 1, 'no ban, request untouched');
-- done + ban: off search, open requests closed, no new ones
select pg_temp.as_user(:'B');
select pg_temp.check((public.owner_report_done(current_setting('t.r')::uuid, true)->>'banned')::boolean, 'done with a ban');
select pg_temp.check((public.owner_report_done(current_setting('t.r')::uuid, true)->>'banned')::boolean, 'twice is fine');
select pg_temp.check((select (x->>'banned')::boolean from jsonb_array_elements(public.owner_reports()) x where x->>'id' = current_setting('t.r')), 'report shows banned');
select set_config('role', 'postgres', false);
select pg_temp.check((select count(*) from public.trade_bans where user_id = :'A' and why like 'Reported: Scam%') = 1, 'one ban row with the reason');
select pg_temp.check((select count(*) from public.trade_requests where status = 'new' and :'A' in (from_user, to_user)) = 0, 'their open requests closed');
select pg_temp.as_user(:'B');
select pg_temp.check(jsonb_array_length(public.traders_for('{t:1}')) = 0, 'banned person off search');
select pg_temp.fails($$select public.ask_trade('aaaaaaaaaaaa','[{"id":"a1"}]','Again?',null)$$, 'You can%trade with this person', 'nobody can ask a banned person');
-- unban
select pg_temp.check((public.owner_report_unban(current_setting('t.r')::uuid)->>'banned')::boolean = false, 'unban');
select pg_temp.check(jsonb_array_length(public.traders_for('{t:1}')) = 1, 'back on search');
-- the notifier's columns exist and start empty
select set_config('role', 'postgres', false);
select pg_temp.check((select count(*) from public.trade_reports where notified_at is null and reminded_at is null) = current_setting('t.n')::int, 'notified_at / reminded_at start empty');
-- a report whose reporter deleted their account still lists
update public.trade_reports set reporter = null, done = false where id = current_setting('t.r')::uuid;
select pg_temp.as_user(:'B');
select pg_temp.check((select x->>'reporter' is null and x->>'reported' = 'a@x' from jsonb_array_elements(public.owner_reports()) x where x->>'id' = current_setting('t.r')), 'reporter gone: still listed');
select 'ALL OK' as trade_reports_test;

-- Local Postgres check of supabase/2026-12-15c-trade-safety.sql (run after traders_test.sql, which leaves A, B, C and two requests).
\set ON_ERROR_STOP 1
select set_config('role', 'postgres', false);
\i market-app/supabase/2026-12-15c-trade-safety.sql
\i market-app/supabase/2026-12-15c-trade-safety.sql
create or replace function pg_temp.as_user(u text) returns void language sql as $$ select set_config('role', 'postgres', false), set_config('request.jwt.claim.sub', u, false), set_config('role', 'authenticated', false) $$;
create function pg_temp.fails(q text, why text, what text) returns void language plpgsql as $$ begin
  begin execute q; exception when others then if sqlerrm like why then raise notice 'ok: %', what; return; end if; raise exception 'FAIL: % gave %', what, sqlerrm; end; raise exception 'FAIL: % was allowed', what; end $$;
\set A '00000000-0000-0000-0000-0000000000a1'
\set B '00000000-0000-0000-0000-0000000000b1'
\set C '00000000-0000-0000-0000-0000000000c1'
select pg_temp.check(public._rude('F u') = false and public._rude('you fucking clown') and public._rude('sh1t trade') and not public._rude('Scunthorpe grape shitake Cockburn therapist Retardant-free') , 'word filter: swaps caught, normal words fine');
select pg_temp.check(not public._rude('Swap my OP05-119 for 2 x OP01-003? Meet at Clayton, $40 cash!'), 'ordinary trade message fine');
select pg_temp.as_user(:'C');
select pg_temp.fails($$select public.ask_trade('aaaaaaaaaaaa','[{"id":"a1"}]','you bitch',null)$$, 'Please reword%', 'rude message refused');
select pg_temp.fails($$insert into public.trade_lists (id, name, live) values ('cccccccccccc','Cunt',true)$$, 'Please choose%', 'rude name refused');
select pg_temp.check(public.ask_trade('aaaaaaaaaaaa','[{"id":"a1"}]','Trade?',null) is not null, 'normal request goes through');
-- the other side is C's request: A blocks without reporting
select pg_temp.as_user(:'A');
select pg_temp.fails($$select * from public.trade_reports$$, 'permission denied%', 'reports table private');
select pg_temp.fails($$select * from public.trade_blocks$$, 'permission denied%', 'blocks table private');
select pg_temp.check((public.report_trader(rid => (select id from public.trade_requests where status = 'new' limit 1))->>'ok')::boolean, 'A blocks C from the request');
select pg_temp.check(jsonb_array_length(public.my_trades()->'got') = 0, 'C''s requests gone for A');
select pg_temp.check(jsonb_array_length(public.my_blocks()) = 1, 'A has 1 blocked');
select pg_temp.as_user(:'C');
select pg_temp.check(jsonb_array_length(public.traders_for('{t:1}')) = 0 and jsonb_array_length(public.find_traders(null)) = 0 and public.traded_cards() = '[]'::jsonb, 'C can''t find A');
select pg_temp.fails($$select public.ask_trade('aaaaaaaaaaaa','[{"id":"a1"}]','pls',null)$$, 'You can%trade with this person', 'C can''t ask A');
select pg_temp.check(public.my_blocks() = '[]'::jsonb, 'C isn''t shown the block');
select pg_temp.fails($$select public.report_trader(rid => '00000000-0000-0000-0000-000000000999', reason => 'x')$$, 'Request not found', 'unknown request');
-- unblock: only your own
select pg_temp.as_user(:'B');
select set_config('t.b', (select 'x'), false);
select pg_temp.as_user(:'A');
select set_config('t.b', public.my_blocks()->0->>'id', false);
select pg_temp.as_user(:'B'); select public.unblock_trader(current_setting('t.b')::uuid);
select pg_temp.as_user(:'A'); select pg_temp.check(jsonb_array_length(public.my_blocks()) = 1, 'B can''t lift A''s block');
select public.unblock_trader(current_setting('t.b')::uuid); select pg_temp.check(public.my_blocks() = '[]'::jsonb, 'A unblocks');
-- C reports A from the trade list
select pg_temp.as_user(:'C');
select pg_temp.check((public.report_trader(lid => 'aaaaaaaaaaaa', reason => 'Scam or fake cards', note => 'asked for money first')->>'name') = 'Lee', 'C reports A''s list');
select pg_temp.check(jsonb_array_length(public.find_traders(null)) = 0, 'reporting also blocks');
select set_config('role', 'postgres', false);
select pg_temp.check((select count(*) from public.trade_reports where reason = 'Scam or fake cards' and said->>'name' = 'Lee' and reported = :'A') = 1, 'report kept with a copy');
update public.trade_requests set notified_at = now();  -- the notifier still works on blocked pairs
select pg_temp.as_user(:'A'); select pg_temp.fails($$select public.report_trader(lid => 'aaaaaaaaaaaa')$$, 'That%you', 'can''t report yourself');
select set_config('role', 'postgres', false);
delete from public.trade_blocks; insert into public.trade_bans (user_id, why) values (:'A', 'test');
select pg_temp.as_user(:'B'); select pg_temp.check(public.find_traders(null) = '[]'::jsonb, 'banned: off search');
select set_config('role', 'postgres', false), set_config('request.jwt.claim.sub', '', false), set_config('role', 'anon', false);
select pg_temp.check(public.find_traders(null) = '[]'::jsonb, 'banned: off search signed out too');
select pg_temp.fails($$select public.report_trader(lid => 'aaaaaaaaaaaa')$$, 'permission denied%', 'signed out can''t report');

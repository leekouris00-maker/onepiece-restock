-- Local Postgres 16 check of supabase/2026-12-28e-figurehead.sql (28 Dec 2026). Load the whole chain first, then run from the repo root.
\set ON_ERROR_STOP 1
\set A '00000000-0000-0000-0000-00000000000b'
\set B '00000000-0000-0000-0000-00000000000c'
insert into auth.users (id, email) values (:'A','ann@x'),(:'B','ben@x'),('00000000-0000-0000-0000-00000000000e','eve@x');
delete from public.testers; insert into public.testers (user_id) values (:'A'), (:'B');
insert into public.owned (id, user_id, card, name, qty, cond, lang, grp) values ('a1', :'A', 't:1', 'Ann one', 1, 'Raw', 'EN', 'Trade'), ('a2', :'A', 't:2', 'Ann private', 1, 'Raw', 'EN', 'Mine'), ('b1', :'B', 't:3', 'Ben one', 1, 'Raw', 'EN', 'Trade');
insert into public.trade_lists (user_id, id, name, ship_name, ship_look, live, listed, groups) values (:'A', 'annlist00001', 'Ann', 'The Late Tide', 'crimson', true, true, '{Trade}'), (:'B', 'benlist00001', 'Ben', null, null, true, true, '{Trade}');
create function pg_temp.as_user(u text) returns void language sql as $$ select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000' || u, false), set_config('role', 'authenticated', false) $$;
create function pg_temp.is(got anyelement, want anyelement, what text) returns text language plpgsql as $$ begin if got is distinct from want then raise exception '% : got % want %', what, got, want; end if; return 'ok ' || what; end $$;
create function pg_temp.fails(q text, want text, what text) returns text language plpgsql as $$
begin begin execute q; exception when others then if sqlerrm not like want then raise exception '% : failed with "%"', what, sqlerrm; end if; return 'ok ' || what; end; raise exception '% : should have failed', what; end $$;
select pg_temp.as_user('e'); select pg_temp.fails($$select public.set_figurehead('a1')$$, '%aren’t open yet%', 'testers only');
select pg_temp.fails($$select public._ship_face('00000000-0000-0000-0000-00000000000b')$$, '%permission denied%', 'inner function closed');
select pg_temp.as_user('b');
select pg_temp.is(public.get_ship('annlist00001')->'figurehead', 'null'::jsonb, 'none to start with');
select pg_temp.fails($$select public.set_figurehead('a2')$$, '%on your ship%', 'a private card can’t go up');
select pg_temp.fails($$select public.set_figurehead('b1')$$, '%on your ship%', 'nor someone else’s');
select public.set_figurehead('a1');
select pg_temp.as_user('c');
select pg_temp.is(public.get_ship('annlist00001')->'figurehead'->>'id', 'a1', 'visitors see it');
select pg_temp.is(public.harbour('{}')->'ships'->0->'figurehead'->>'card', 't:1', 'in the harbour too');
select public.send_offer('annlist00001', '[{"id":"a1"}]', '[{"id":"b1"}]');
select pg_temp.is(public.my_trades()->'sent'->0->'ships', '{"mine": {"look": "navy", "ship": null}, "theirs": {"look": "crimson", "ship": "The Late Tide"}}'::jsonb, 'both ships’ looks');
select pg_temp.as_user('b'); update public.trade_lists set hidden = '{a1}' where user_id = auth.uid();
select pg_temp.is(public.harbour('{}')->'mine'->'figurehead', 'null'::jsonb, 'hidden: it comes down by itself');
update public.trade_lists set hidden = '{}', live = false where user_id = auth.uid();
select pg_temp.as_user('c'); select pg_temp.is(public.my_trades()->'sent'->0->'ships'->'theirs'->>'ship', null, 'a ship that’s off isn’t named');
select pg_temp.as_user('b'); select public.set_figurehead(null); select pg_temp.is(public.get_ship('annlist00001')->'figurehead', 'null'::jsonb, 'taken down');
select 'ALL OK figurehead';

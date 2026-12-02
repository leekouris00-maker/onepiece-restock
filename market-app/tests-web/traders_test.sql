-- Local Postgres check of supabase/2026-12-02-traders.sql (load shim.sql and the whole chain first).
\set ON_ERROR_STOP 1
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1','a@x'),('00000000-0000-0000-0000-0000000000b1','b@x'),('00000000-0000-0000-0000-0000000000c1','c@x');
insert into public.owned (id, user_id, card, name, qty, cond, lang, grp, paid, notes) values
  ('a1','00000000-0000-0000-0000-0000000000a1','t:1','Mamaragan',2,'Raw','EN','Trade',50,'secret note'),
  ('a2','00000000-0000-0000-0000-0000000000a1','t:2','Kaido',1,'Raw','EN','Keep',null,null),
  ('a3','00000000-0000-0000-0000-0000000000a1',null,'Custom promo',1,'Raw','JP','Trade',null,null);
update public.owned set num = 'P-999' where id = 'a3';
insert into public.owned (id, user_id, card, name, qty, cond, lang, grp) values
  ('b1','00000000-0000-0000-0000-0000000000b1','t:1','Mamaragan',1,'PSA 10','EN','Binder'),
  ('c1','00000000-0000-0000-0000-0000000000c1','t:1','Mamaragan',1,'Raw','EN','Binder');
create function pg_temp.as_user(u text) returns void language sql as $$ select set_config('request.jwt.claim.sub', u, false), set_config('role', 'authenticated', false) $$;
create function pg_temp.anon() returns void language sql as $$ select set_config('request.jwt.claim.sub', '', false), set_config('role', 'anon', false) $$;
create function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$ begin if not ok then raise exception 'FAIL: %', what; end if; raise notice 'ok: %', what; end $$;

-- A: list on + listed, Melbourne; B: list on but NOT listed; C: no list
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
insert into public.trade_lists (id, name, live, groups, listed, place, state) values ('aaaaaaaaaaaa', 'Lee', true, '{Trade}', true, 'Clayton', 'VIC');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
insert into public.trade_lists (id, name, live, groups) values ('bbbbbbbbbbbb', 'Bo', true, '{Binder}');

-- search by card: only listed lists, not your own, only cards on the list, no private fields
select pg_temp.anon();
select pg_temp.check(jsonb_array_length(public.traders_for('{t:1}')) = 1, 'anon finds 1 listed trader for t:1');
select pg_temp.check(public.traders_for('{t:1}')->0->>'name' = 'Lee' and public.traders_for('{t:1}')->0->>'state' = 'VIC', 'name + state');
select pg_temp.check(public.traders_for('{t:1}')::text not like '%secret%' and public.traders_for('{t:1}')::text not like '%paid%', 'no notes or paid');
select pg_temp.check(jsonb_array_length(public.traders_for('{t:2}')) = 0, 'Keep group not on list');
select pg_temp.check(jsonb_array_length(public.traders_for('{}', '{P-999}')) = 1, 'custom card by number');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.check(jsonb_array_length(public.traders_for('{t:1}')) = 0, 'you don''t see yourself');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select pg_temp.check((select count(*) from jsonb_array_elements(public.traded_cards())) = 2, 'traded_cards: t:1 and P-999');
select pg_temp.check(jsonb_array_length(public.find_traders(null)) = 1 and jsonb_array_length(public.find_traders('NSW')) = 0
  and (public.find_traders('VIC')->0->>'count')::int = 3, 'browse by state, count 3');
do $$ begin insert into public.trade_lists (id, live, state) values ('cccccccccccc', true, 'Victoria'); raise exception 'should fail'; exception when check_violation then null; end $$;

-- C asks A for 1 Mamaragan (+ tries a card not on the list, and an unknown id)
select pg_temp.check(public.ask_trade('aaaaaaaaaaaa', '[{"id":"a1","qty":5},{"id":"a2"},{"id":"zz"}]', 'Swap for my Shanks?', 20) is not null, 'C asks A');
select pg_temp.check((select jsonb_array_length(items) from public.trade_requests) = 1 and (select (items->0->>'qty')::int from public.trade_requests) = 2, 'only list cards, qty capped');
select pg_temp.check((select from_name from public.trade_requests) = 'A OneMate collector', 'no list → default name');
select pg_temp.check(public.ask_trade('aaaaaaaaaaaa', '[{"id":"a3"}]', 'changed', null) = (select id from public.trade_requests), 'asking again updates the open request');
do $$ begin perform public.ask_trade('aaaaaaaaaaaa', '[{"id":"a2"}]'); raise exception 'should fail'; exception when others then if sqlerrm not like 'Pick at least%' then raise; end if; end $$;
-- B (not listed) can still be asked through the QR link
select pg_temp.check(public.ask_trade('bbbbbbbbbbbb', '[{"id":"b1"}]', 'hi') is not null, 'QR-only list can be asked');
-- can't ask yourself; anon can't ask
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
do $$ begin perform public.ask_trade('aaaaaaaaaaaa', '[{"id":"a1"}]'); raise exception 'should fail'; exception when others then if sqlerrm not like '%own list%' then raise; end if; end $$;
select pg_temp.anon();
do $$ begin perform public.ask_trade('aaaaaaaaaaaa', '[{"id":"a1"}]'); raise exception 'should fail'; exception when insufficient_privilege then null; end $$;

-- each side sees only their own
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.check(jsonb_array_length(public.my_trades()->'got') = 1 and jsonb_array_length(public.my_trades()->'sent') = 0, 'A got 1');
select pg_temp.check((select count(*) from public.trade_requests) = 1, 'A reads only their row');
select public.answer_trade((select id from public.trade_requests limit 1), 'accepted', 'Meet at Clayton station Sat?');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
do $$ begin perform public.answer_trade((select id from public.trade_requests where list_id = 'aaaaaaaaaaaa' limit 1), 'declined'); raise exception 'should fail'; exception when others then if sqlerrm not like 'Request not found%' then raise; end if; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select pg_temp.check((public.my_trades()->'sent'->0->>'reply') like 'Meet at%' or (public.my_trades()->'sent'->1->>'reply') like 'Meet at%', 'C sees the reply');
select pg_temp.check(public.my_trades()::text not like '%@x%', 'no emails anywhere');
select public.cancel_trade((select id from public.trade_requests where list_id = 'bbbbbbbbbbbb'));
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select pg_temp.check(jsonb_array_length(public.my_trades()->'got') = 0, 'cancelled request gone from B');
select pg_temp.check(public.trade_place('aaaaaaaaaaaa')->>'place' = 'Clayton', 'trade_place');
select 'ALL PASSED';

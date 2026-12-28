-- Local Postgres 16 check of supabase/2026-12-28c-ships.sql (28 Dec 2026): trunks, the harbour, offers, counter-offers.
-- Load the whole chain first (see README), then run this from the repo root.
\set ON_ERROR_STOP 1
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000a','owner@x'),('00000000-0000-0000-0000-00000000000b','ann@x'),
  ('00000000-0000-0000-0000-00000000000c','ben@x'),('00000000-0000-0000-0000-00000000000d','dan@x'),('00000000-0000-0000-0000-00000000000e','eve@x');
insert into public.owners values ('00000000-0000-0000-0000-00000000000a');
delete from public.testers;
insert into public.testers (user_id) values ('00000000-0000-0000-0000-00000000000b'), ('00000000-0000-0000-0000-00000000000c'), ('00000000-0000-0000-0000-00000000000d');
insert into public.owned (id, user_id, card, name, qty, cond, lang, grp, num, status, paid, notes) values
  ('a1', '00000000-0000-0000-0000-00000000000b', 't:1', 'Ann one', 1, 'Raw', 'EN', 'Trade', 'OP01-001', 'owned', 5, 'secret note'),
  ('a2', '00000000-0000-0000-0000-00000000000b', 't:2', 'Ann two', 2, 'Raw', 'EN', 'Keepers', 'OP01-002', 'owned', 5, null),
  ('b1', '00000000-0000-0000-0000-00000000000c', 't:3', 'Ben one', 1, 'Raw', 'EN', 'Trade', 'OP01-003', 'owned', 77, 'secret note'),
  ('b2', '00000000-0000-0000-0000-00000000000c', 't:4', 'Ben two', 3, 'Raw', 'EN', 'Trade', 'OP01-004', 'owned', null, null),
  ('b3', '00000000-0000-0000-0000-00000000000c', 't:5', 'Ben held', 1, 'Raw', 'EN', 'Trade', 'OP01-005', 'owned', null, null),
  ('b4', '00000000-0000-0000-0000-00000000000c', 't:6', 'Ben private', 1, 'Raw', 'EN', 'Mine', 'OP01-006', 'owned', null, null),
  ('b5', '00000000-0000-0000-0000-00000000000c', 't:7', 'Ben hidden', 1, 'Raw', 'EN', 'Trade', 'OP01-007', 'owned', null, null),
  ('b6', '00000000-0000-0000-0000-00000000000c', 't:8', 'Ben sold', 1, 'Raw', 'EN', 'Trade', 'OP01-008', 'sold', null, null),
  ('b7', '00000000-0000-0000-0000-00000000000c', 't:9', 'Ben picked', 1, 'Raw', 'EN', 'Other', 'OP01-009', 'owned', null, null),
  ('d1', '00000000-0000-0000-0000-00000000000d', 't:3', 'Dan one', 1, 'Raw', 'EN', 'Trade', 'OP01-003', 'owned', null, null),
  ('e1', '00000000-0000-0000-0000-00000000000e', 't:1', 'Eve one', 1, 'Raw', 'EN', 'Trade', 'OP01-001', 'owned', null, null);
insert into public.binders (id, user_id, name, color, source, slots, position) values
  ('bb1', '00000000-0000-0000-0000-00000000000c', 'Alt arts', 'noir', '{"kind":"pick","tags":{"o:b3":{"tag":"hold"},"o:b1":{"tag":"sale","ask":4321}}}', '["o:b7","o:b1","o:b3"]', 0),
  ('bb2', '00000000-0000-0000-0000-00000000000c', 'Not for trade', 'noir', '{"kind":"pick"}', '["o:b4"]', 1);
insert into public.trade_lists (user_id, id, name, live, listed, state, groups, binders, hidden) values
  ('00000000-0000-0000-0000-00000000000b', 'annlist00001', 'Ann', true, true, 'VIC', '{Trade}', '{}', '{}'),
  ('00000000-0000-0000-0000-00000000000c', 'benlist00001', 'Ben', true, true, 'NSW', '{Trade}', '{bb1}', '{b5}'),
  ('00000000-0000-0000-0000-00000000000d', 'danlist00001', 'Dan', true, true, 'VIC', '{Trade}', '{}', '{}');
create function pg_temp.as_user(u text) returns void language sql as $$ select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000' || u, false), set_config('role', 'authenticated', false) $$;
create function pg_temp.reset() returns void language sql as $$ select set_config('role', 'postgres', false), set_config('request.jwt.claim.sub', '', false) $$;
create function pg_temp.is(got anyelement, want anyelement, what text) returns text language plpgsql as $$ begin if got is distinct from want then raise exception '% : got % want %', what, got, want; end if; return 'ok ' || what; end $$;
create function pg_temp.fails(q text, want text, what text) returns text language plpgsql as $$
begin
  begin execute q; exception when others then
    if sqlerrm not like want then raise exception '% : failed with "%", wanted "%"', what, sqlerrm, want; end if;
    return 'ok ' || what;
  end;
  raise exception '% : should have failed', what;
end $$;
create function pg_temp.trunks(s jsonb) returns text language sql as $$
  select string_agg((t->>'name') || ':' || (select string_agg(c->>'id', ',' order by o) from jsonb_array_elements(t->'cards') with ordinality x(c, o)), ' | ' order by n) from jsonb_array_elements(s->'trunks') with ordinality y(t, n) $$;
create function pg_temp.req(st text default 'new') returns uuid language sql security definer as $$ select id from public.trade_requests where status = st order by created_at desc limit 1 $$;
grant execute on all functions in schema pg_temp to authenticated;

-- 1. trunks
select pg_temp.as_user('b');
select pg_temp.is(pg_temp.trunks(public.get_ship('benlist00001')), 'Alt arts:b7,b1 | Trade:b2', 'binder first, each card once, no held, hidden, sold or private cards');
select pg_temp.is(public.get_ship('benlist00001')::text ~ '4321|secret|77|@x|tags|Not for trade|last_sign', false, 'no asking price, note, price paid, email or other binder leaks');
select pg_temp.is((public.get_ship('benlist00001')->'trunks'->1->>'count')::int, 3, 'a trunk counts copies');
select pg_temp.is(public.get_ship('benlist00001')->>'mine', 'false', 'not mine');
select pg_temp.as_user('c');
select public.save_ship('The Late Tide', 'crimson', '{g:Trade,b:bb1}');
select pg_temp.is(pg_temp.trunks(public.get_ship('benlist00001')), 'Trade:b2 | Alt arts:b7,b1', 'the owner’s trunk order');
select pg_temp.is((public.get_ship('benlist00001')->>'ship') || (public.get_ship('benlist00001')->>'look'), 'The Late Tidecrimson', 'name and sails');
select pg_temp.fails($$select public.save_ship('shit', 'navy', '{}')$$, '%word we don%', 'rude ship name');
select pg_temp.fails($$select public.save_ship('ok', 'pink', '{}')$$, '%Unknown sail%', 'unknown look');
select pg_temp.fails($$update public.trade_lists set ship_name = 'fuck' where user_id = auth.uid()$$, '%word we don%', 'rude ship name written directly');

-- 2. testers only, live only, blocks apply
select pg_temp.as_user('e');
select pg_temp.is(public.get_ship('benlist00001'), null::jsonb, 'someone who isn’t a tester gets no ship');
select pg_temp.is(public.harbour('{t:3}'), null::jsonb, 'nor the harbour');
select pg_temp.fails($$select public.send_offer('benlist00001', '[{"id":"b1"}]')$$, '%aren’t open yet%', 'nor offers');
select pg_temp.is(jsonb_array_length(public.get_trade_list('benlist00001')->'items') > 0, true, 'their trade list still opens');
select pg_temp.fails('select * from public._ship_cards(null)', '%permission denied%', 'inner function closed');
select pg_temp.fails($$select public._offer_cards('00000000-0000-0000-0000-00000000000c', '[{"id":"b4"}]')$$, '%permission denied%', 'nobody can look up another person’s cards');
select pg_temp.reset(); set role anon;
select pg_temp.fails($$select public.get_ship('benlist00001')$$, '%permission denied%', 'signed out');
reset role;

-- 3. the harbour
select pg_temp.as_user('b');
select pg_temp.is((select string_agg(s->>'name', ',' order by n) from jsonb_array_elements(public.harbour('{}')->'ships') with ordinality x(s, n)), 'Dan,Ben', 'your state first');
select pg_temp.is((select string_agg(s->>'name', ',' order by n) from jsonb_array_elements(public.harbour('{t:9,t:4,t:5}')->'ships') with ordinality x(s, n)), 'Ben,Dan', 'a ship with cards you’re after comes ahead');
select pg_temp.is((public.harbour('{t:9,t:4,t:5}')->'ships'->0->>'has_n')::int, 2, 'a held card isn’t a match');
select pg_temp.is(public.harbour('{}')->'mine'->>'id', 'annlist00001', 'my own ship is apart');

-- 4. an offer
select public.send_offer('benlist00001', '[{"id":"b1"},{"id":"b2","qty":2}]', '[{"id":"a1"},{"id":"a2","qty":9}]', 'Hi Ben', 20) as r1 \gset
select pg_temp.is((public.my_trades()->'sent'->0->'offer'->1->>'qty')::int, 2, 'only as many copies as you own');
select pg_temp.is((public.my_trades()->'sent'->0->'items'->1->>'qty')::int, 2, 'two of three copies asked for');
select pg_temp.is(public.my_trades()->'sent'->0->'offer'->0 ? 'paid', false, 'the offer carries no price paid');
select pg_temp.fails($$select public.send_offer('benlist00001', '[{"id":"b4"}]')$$, '%isn’t up for trade%', 'a private card can’t be asked for');
select pg_temp.fails($$select public.send_offer('benlist00001', '[{"id":"b3"}]')$$, '%isn’t up for trade%', 'nor a held one');
select pg_temp.fails($$select public.send_offer('benlist00001', '[{"id":"b1"}]', '[{"id":"b2"}]')$$, '%isn’t in your collection%', 'you can’t offer someone else’s card');
select pg_temp.fails($$select public.send_offer('annlist00001', '[{"id":"a1"}]')$$, '%your own ship%', 'not to yourself');
select pg_temp.fails($$select public.send_offer('benlist00001', '[{"id":"b1"}]', '[]', null, 5, 5)$$, '%cash%', 'cash one way only');
select pg_temp.fails($$select public.send_offer('benlist00001', '[{"id":"b1"}]', '[]', 'you cunt')$$, '%reword%', 'message check');

-- 5. a changed offer can't be accepted unseen
select pg_temp.as_user('c');
select public.my_trades()->'got'->0->>'updated_at' as seen \gset
select pg_temp.is(jsonb_array_length(public.my_trades()->'got'->0->'offer'), 2, 'Ben sees the offer');
select pg_temp.as_user('b');
select pg_temp.is(public.send_offer('benlist00001', '[{"id":"b1"},{"id":"b2","qty":2}]', '[]', 'Hi Ben'), :'r1'::uuid, 'sending again replaces it');
select pg_temp.as_user('c');
select pg_temp.fails(format('select public.answer_offer(%L, %L, null, %L)', :'r1', 'accepted', :'seen'), '%changed this offer%', 'the swapped offer isn’t accepted');
select pg_temp.fails(format('select public.answer_offer(%L, %L, null, null)', :'r1', 'accepted'), '%changed this offer%', 'nor with no version');
select pg_temp.as_user('b');
select pg_temp.fails(format('select public.answer_offer(%L, %L, null, now())', :'r1', 'accepted'), '%not found%', 'you can’t accept your own');
select public.send_offer('benlist00001', '[{"id":"b1"}]', '[{"id":"a2"}]', 'Hi Ben');

-- 6. a counter-offer: a2 was offered, so Ben can ask for it though it isn't on Ann's ship
select pg_temp.as_user('d');
select pg_temp.fails(format('select public.send_offer(null, %L, %L, null, null, null, %L)', '[{"id":"a2"}]', '[]', :'r1'), '%Request not found%', 'someone else can’t counter it');
select pg_temp.as_user('c');
select pg_temp.fails($$select public.send_offer('annlist00001', '[{"id":"a2"}]')$$, '%isn’t up for trade%', 'without the counter it’s private');
select public.send_offer(null, '[{"id":"a2"},{"id":"a1"}]', '[{"id":"b4"}]', 'How about this', null, 15, :'r1') as r2 \gset
select pg_temp.is(public.my_trades()->'sent'->0->>'counters', :'r1', 'linked');
select pg_temp.fails(format('select public.answer_offer(%L, %L, null, %L)', :'r1', 'accepted', public.my_trades()->'got'->0->>'updated_at'), '%already sent a counter%', 'the first offer is closed');
select pg_temp.as_user('b');
select pg_temp.is(public.my_trades()->'sent'->0->>'countered', 'true', 'Ann sees it was countered');
select pg_temp.is((public.my_trades()->'got'->0->>'cash_want')::numeric, 15::numeric, 'and that Ben wants A$15');
select pg_temp.is((public.my_trades()->'got'->0->'offer'->0->>'id'), 'b4', 'and what he puts up');
select public.my_trades()->'got'->0->>'updated_at' as seen \gset
select public.answer_offer(:'r2', 'accepted', 'Deal', :'seen');
select pg_temp.is(public.my_trades()->'got'->0->>'status', 'accepted', 'accepted');

-- 7. a verified trade starts with both sides filled in
select public.vt_start(:'r2')->>'id' as vt \gset
select pg_temp.reset();
select pg_temp.is((select a_items->0->>'id' || (b_items->1->>'id') || jsonb_array_length(b_items) from public.verified_trades where id = :'vt') is not null, true, 'both sides carried over');
select pg_temp.is((select a_items->0->>'id' from public.verified_trades where id = :'vt'), 'b4', 'the asker’s offer is their side');

-- 8. the older request without an offer still works, and clears an old offer
select pg_temp.as_user('d');
select public.send_offer('benlist00001', '[{"id":"b1"}]', '[{"id":"d1"}]');
select public.ask_trade('benlist00001', '[{"id":"b2"}]', 'just this');
select pg_temp.is(public.my_trades()->'sent'->0->'offer', '[]'::jsonb, 'no left-over offer');

-- 9. off or blocked
select pg_temp.as_user('c'); update public.trade_lists set live = false where user_id = auth.uid();
select pg_temp.is(public.get_ship('benlist00001') is not null, true, 'you still see your own');
select pg_temp.as_user('b'); select pg_temp.is(public.get_ship('benlist00001'), null::jsonb, 'switched off');
select public.report_trader('danlist00001');
select pg_temp.is(public.get_ship('danlist00001'), null::jsonb, 'blocked');
select pg_temp.is(jsonb_array_length(public.harbour('{t:3}')->'ships'), 0, 'and gone from the harbour');
select pg_temp.fails($$select public.send_offer('danlist00001', '[{"id":"d1"}]')$$, '%can’t trade with this person%', 'and can’t be sent an offer');
select pg_temp.reset();
select 'ALL OK ships';

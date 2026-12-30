-- Local Postgres 16 check of supabase/2026-12-18-verified-consign.sql (18 Dec 2026).
-- Load tests-web/shim.sql, then schema.sql, watchlist.sql and every dated file in order (see README), then run this
-- from the repo root. It loads the file and 2026-12-28-desk-gaps.sql (safe to run again) and walks a verified trade and a consignment.
\set ON_ERROR_STOP 1
\i market-app/supabase/2026-12-18-verified-consign.sql
\i market-app/supabase/2026-12-28-desk-gaps.sql
\i market-app/supabase/2026-12-28-desk-gaps.sql
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000a','owner@x'),('00000000-0000-0000-0000-00000000000b','ann@x'),
  ('00000000-0000-0000-0000-00000000000c','ben@x'),('00000000-0000-0000-0000-00000000000d','dan@x');
insert into public.owners values ('00000000-0000-0000-0000-00000000000a');
delete from public.members;   -- new accounts may start with a free trial: here only Ben is a member
insert into public.members (user_id, source, until) values ('00000000-0000-0000-0000-00000000000c', 'stripe', now() + interval '10 days');
insert into public.testers (user_id) values ('00000000-0000-0000-0000-00000000000b'), ('00000000-0000-0000-0000-00000000000c');
insert into public.owned (id, user_id, card, name, qty, cond, grp) values
  ('a1', '00000000-0000-0000-0000-00000000000b', 't:1', 'Ann card one', 2, 'Raw', 'Trade'),
  ('a2', '00000000-0000-0000-0000-00000000000b', 't:2', 'Ann card two', 1, 'PSA 10', 'Trade'),
  ('b1', '00000000-0000-0000-0000-00000000000c', 't:3', 'Ben card one', 1, 'Raw', 'Trade'),
  ('d1', '00000000-0000-0000-0000-00000000000d', 't:4', 'Dan card', 1, 'Raw', 'Trade');
insert into public.desk_prices (card, name, aud) values ('t:1', 'Ann card one', 15), ('t:3', 'Ben card one', 49);   -- t:2 is graded: the owner values Ann's side
insert into public.trade_lists (user_id, id, name, live, groups) values
  ('00000000-0000-0000-0000-00000000000c', 'benlist00001', 'Ben', true, '{Trade}'),
  ('00000000-0000-0000-0000-00000000000d', 'danlist00001', 'Dan', true, '{Trade}');
create function pg_temp.as_user(u text) returns void language sql as $$ select set_config('request.jwt.claim.sub', u, false), set_config('role', 'authenticated', false) $$;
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
grant execute on all functions in schema pg_temp to authenticated;
\set ann '00000000-0000-0000-0000-00000000000b'
\set ben '00000000-0000-0000-0000-00000000000c'
\set dan '00000000-0000-0000-0000-00000000000d'
\set own '00000000-0000-0000-0000-00000000000a'

-- fees and commission
select pg_temp.is(public._vt_fee(99.99, false), 8::numeric, 'under A$100: A$8');
select pg_temp.is(public._vt_fee(99.99, true), 5::numeric, 'under A$100, member: A$5');
select pg_temp.is(public._vt_fee(100, false), 12::numeric, 'A$100: A$12');
select pg_temp.is(public._vt_fee(499, true), 7::numeric, 'A$499, member: A$7');
select pg_temp.is(public._vt_fee(500, false), 18::numeric, 'A$500: A$18');
select pg_temp.is(public._vt_fee(1000, true), 11::numeric, 'A$1,000, member: A$11');
select pg_temp.is(public._consign_cut(200, false), 30::numeric, '15% of A$200');
select pg_temp.is(public._consign_cut(200, true), 20::numeric, '10% for a member');
select pg_temp.is(public._consign_cut(20, false), 5::numeric, 'A$5 at least');

-- who can use it while it's closed
select pg_temp.as_user(:'dan');
select pg_temp.is((public.desk_info()->>'can')::boolean, false, 'not a tester: cannot use the desk');
select pg_temp.is(public.consign_ask('d1', 60, 80, null, true), '{"ok": false, "why": "beta"}'::jsonb, 'not a tester: consignment refused');
select pg_temp.fails('select * from public.verified_trades', 'permission denied%', 'the table can’t be read directly');
select pg_temp.fails('select * from public.desk_config', 'permission denied%', 'the setup (address, link) can’t be read directly');
select pg_temp.fails($$select public.owner_desk()$$, 'Only the owner%', 'only the owner sees the desk');
select pg_temp.fails($$select public.owner_set_desk('{"open": true}')$$, 'Only the owner%', 'only the owner opens it');
select pg_temp.fails($$select public._desk_can('00000000-0000-0000-0000-00000000000d')$$, 'permission denied%', 'helpers can’t be called');
select pg_temp.as_user(:'ann');
select pg_temp.is((public.desk_info()->>'can')::boolean, true, 'a tester can');
select pg_temp.is((public.desk_info()->>'pro')::boolean, false, 'Ann is not a member');

-- the owner's setup
select pg_temp.as_user(:'own');
select public.owner_set_desk('{"address": "OneMate, PO Box 1, Testville VIC 3000", "pay_link": "https://buy.stripe.com/x", "post_fee": 9.5}');
select pg_temp.fails($$select public.owner_set_desk('{"pay_link": "javascript:x"}')$$, 'Paste a link%', 'a payment link has to be https');
select pg_temp.is(public.owner_desk()->'config'->>'address', 'OneMate, PO Box 1, Testville VIC 3000', 'address saved');

-- Ann asks Ben for a card; Ben accepts; a verified trade starts
select pg_temp.as_user(:'ann');
select public.ask_trade('benlist00001', '[{"id": "b1"}]', 'Swap?') as rid \gset
select pg_temp.fails(format('select public.vt_start(%L)', :'rid'), 'The request has to be accepted first', 'not before it’s accepted');
select pg_temp.as_user(:'ben');
select public.answer_trade(:'rid', 'accepted', 'ok');
select public.vt_start(:'rid')->>'id' as vid \gset
select pg_temp.is(public.vt_start(:'rid')->>'id', :'vid', 'starting twice gives the same trade');
select pg_temp.is(:'vid' ~ '^OM-[0-9A-F]{6}$', true, 'trade id looks like OM-XXXXXX');
select pg_temp.as_user(:'dan');
select pg_temp.is(jsonb_array_length(public.my_vts()), 0, 'someone else sees nothing');
select pg_temp.fails(format('select public.vt_set_cards(%L, %L)', :'vid', '[{"id":"d1"}]'), 'Trade not found', 'someone else can’t touch it');

-- a trade with someone who isn't a tester can't start
select pg_temp.as_user(:'ann');
select public.ask_trade('danlist00001', '[{"id": "d1"}]', 'Swap?') as rid2 \gset
select pg_temp.as_user(:'dan');
select public.answer_trade(:'rid2', 'accepted', null);
select pg_temp.is(public.vt_start(:'rid2'), '{"ok": false, "why": "beta"}'::jsonb, 'Dan can’t start one');
select pg_temp.as_user(:'ann');
select pg_temp.is(public.vt_start(:'rid2'), '{"ok": false, "why": "them"}'::jsonb, 'Ann can’t start one with Dan');

-- agreeing the cards
select pg_temp.fails(format('select public.vt_accept(%L, 1, true)', :'vid'), 'Both sides need%', 'both sides need cards');
select pg_temp.fails(format('select public.vt_set_cards(%L, %L)', :'vid', '[{"id":"b1"}]'), 'Pick at least one card%', 'only your own cards');
select public.vt_set_cards(:'vid', '[{"id":"a1","qty":5}]');
select pg_temp.is((public.my_vts()->0->'a_items'->0->>'qty')::int, 2, 'no more than you own');
select pg_temp.is(public.my_vts()->0->>'side', 'a', 'Ann is side a');
select pg_temp.fails(format('select public.vt_accept(%L, 2, false)', :'vid'), 'Tick the box%', 'the rules have to be agreed');
select pg_temp.is(public.vt_accept(:'vid', 2, true), 'lines', 'one accept: still agreeing');
select pg_temp.as_user(:'ben');
select pg_temp.is((public.my_vts()->0->>'a_ok')::boolean, true, 'Ben sees Ann accepted');
select public.vt_set_cards(:'vid', '[{"id":"b1"}]');
select pg_temp.is((public.my_vts()->0->>'a_ok')::boolean, false, 'changing the cards clears both accepts');
select pg_temp.is(public.vt_accept(:'vid', 3, true), 'lines', 'Ben accepts');
select pg_temp.is(public.my_vts()->0->>'pay_link', null, 'no payment link before both accept');
select pg_temp.as_user(:'ann');
select pg_temp.is(public.vt_accept(:'vid', 3, true), 'pay', 'both accepted: pay');
select pg_temp.is((public.my_vts()->0->>'a_fee')::numeric, 8::numeric, 'Ann (free, A$30): A$8');
select pg_temp.is((public.my_vts()->0->>'b_fee')::numeric, 5::numeric, 'Ben (member, A$49): A$5');
select pg_temp.is((public.my_vts()->0->>'post_fee')::numeric, 9.5::numeric, 'postage from the setup');
select pg_temp.is(public.my_vts()->0->>'pay_link', 'https://buy.stripe.com/x', 'payment link now');
select pg_temp.is(public.my_vts()->0->>'address', null, 'no address before both have paid');
select pg_temp.fails(format('select public.vt_set_cards(%L, %L)', :'vid', '[{"id":"a1"}]'), 'The cards are already agreed', 'no changes after both accept');
select pg_temp.fails(format('select public.vt_posted(%L, %L)', :'vid', 'AB123456'), 'Not ready to post yet', 'no posting before paying');
select pg_temp.fails(format('select public.owner_vt(%L, %L, %L)', :'vid', 'paid', 'a'), 'Only the owner%', 'a trader can’t mark it paid');

-- paying, posting, checking
select pg_temp.as_user(:'own');
select pg_temp.is(public.owner_vt(:'vid', 'paid', 'a'), 'pay', 'one paid');
select pg_temp.is(public.owner_vt(:'vid', 'paid', 'b'), 'post', 'both paid: post');
select pg_temp.as_user(:'ann');
select pg_temp.is(public.my_vts()->0->>'address', 'OneMate, PO Box 1, Testville VIC 3000', 'address once both have paid');
select pg_temp.is((public.my_vts()->0->>'post_by')::timestamptz > now() + interval '4 days', true, '5 days to post');
select pg_temp.fails(format('select public.vt_posted(%L, %L)', :'vid', 'x'), 'Enter the tracking%', 'tracking needed');
select public.vt_posted(:'vid', ' AB123456789AU ');
select pg_temp.is(public.my_vts()->0->>'my_track', 'AB123456789AU', 'tracking saved');
select pg_temp.fails(format('select public.vt_cancel(%L)', :'vid'), 'Cards are already in the post%', 'no cancelling once posted');
select pg_temp.as_user(:'ben');
select pg_temp.is(public.my_vts()->0->>'my_track', null, 'Ben doesn’t see Ann’s tracking');
select public.vt_posted(:'vid', 'CD123456789AU');
select pg_temp.as_user(:'own');
select pg_temp.fails(format('select public.owner_vt(%L, %L)', :'vid', 'result'), 'Both parcels%', 'no result before both are here');
select pg_temp.is(public.owner_vt(:'vid', 'here', 'a'), 'post', 'one here');
select pg_temp.is(public.owner_vt(:'vid', 'here', 'b'), 'check', 'both here: check');
select pg_temp.fails(format('select public.owner_check(%L, %L, %L, %L)', :'vid', 'b', 'b1', 'condition'), 'Say what%', 'a problem needs words');
select public.owner_check(:'vid', 'b', 'b1', 'condition', 'Corner crease');
select pg_temp.fails(format('select public.owner_vt(%L, %L)', :'vid', 'result'), 'Check every card first', 'every card has to be checked');
select public.owner_check(:'vid', 'a', 'a1', 'pass');
select pg_temp.is(public.owner_vt(:'vid', 'result'), 'problem', 'condition differs on side b');
select pg_temp.as_user(:'ben');
select pg_temp.fails(format('select public.vt_choose(%L, %L)', :'vid', 'go'), 'Nothing to choose here', 'the side with the problem doesn’t choose');
select pg_temp.as_user(:'ann');
select pg_temp.is(public.my_vts()->0->>'problem', 'Ben card one: the condition isn’t as listed. Corner crease', 'Ann reads the problem');
select public.vt_choose(:'vid', 'go');
select pg_temp.is(public.my_vts()->0->>'status', 'ship', 'go ahead: ship');
select pg_temp.fails(format('select public.vt_got(%L)', :'vid'), 'Your cards haven’t been sent yet', 'not received before sent');
select pg_temp.as_user(:'own');
select pg_temp.is(public.owner_vt(:'vid', 'out', 'a', 'OUT11111111'), 'ship', 'one parcel out');
select pg_temp.is(public.owner_vt(:'vid', 'out', 'b', 'OUT22222222'), 'sent', 'both out: sent');
select pg_temp.as_user(:'ann');
select pg_temp.is(public.my_vts()->0->>'my_out', 'OUT11111111', 'Ann sees her own outgoing tracking');
select pg_temp.is(public.vt_got(:'vid'), 'sent', 'one received');
select pg_temp.as_user(:'ben');
select pg_temp.is(public.vt_got(:'vid'), 'done', 'both received: done');
select pg_temp.as_user(:'own');
select pg_temp.is(jsonb_array_length(public.owner_desk()->'trades'->0->'log') > 8, true, 'every step is logged');
select pg_temp.is(public.owner_desk()->'trades'->0->>'a_email', 'ann@x', 'the owner sees emails');

-- consignment
select pg_temp.as_user(:'ann');
select pg_temp.fails($$select public.consign_ask('a2', 60, 40, null, true)$$, 'We take cards worth A$50%', 'A$50 minimum');
select pg_temp.fails($$select public.consign_ask('a2', 60, 1500, null, true)$$, '%capped at A$1,000%', 'A$1,000 cap');
select pg_temp.fails($$select public.consign_ask('a2', 60, 200, null, false)$$, 'Tick the box%', 'rules have to be agreed');
select pg_temp.fails($$select public.consign_ask('b1', 60, 200, null, true)$$, 'Pick a card%', 'only your own card');
select public.consign_ask('a2', 180, 200, 'PSA 10', true)->>'id' as cid \gset
select pg_temp.fails($$select public.consign_ask('a2', 180, 200, null, true)$$, 'You’ve already asked%', 'not twice');
select pg_temp.is(public.my_consignments()->0->>'address', null, 'no address before we accept');
select pg_temp.fails(format('select public.consign_posted(%L, %L)', :'cid', 'EF123456789AU'), 'Not ready to post yet', 'no posting before we accept');
select pg_temp.as_user(:'own');
select pg_temp.is(public.owner_consign(:'cid', 'accept'), 'accepted', 'accepted');
select pg_temp.as_user(:'ann');
select pg_temp.is(public.my_consignments()->0->>'address', 'OneMate, PO Box 1, Testville VIC 3000', 'address once accepted');
select public.consign_posted(:'cid', 'EF123456789AU');
select pg_temp.fails(format('select public.consign_withdraw(%L)', :'cid'), 'It’s in the post%', 'not while it’s in the post');
select pg_temp.as_user(:'own');
select pg_temp.is(public.owner_consign(:'cid', 'here'), 'here', 'arrived');
select pg_temp.is(public.owner_consign(:'cid', 'list'), 'listed', 'listed');
select pg_temp.fails(format('select public.owner_consign(%L, %L, %L)', :'cid', 'sold', '150'), 'That’s under their lowest price%', 'never under the floor');
select pg_temp.as_user(:'ann');
select public.consign_floor(:'cid', 150);
select pg_temp.as_user(:'own');
select pg_temp.is(public.owner_consign(:'cid', 'sold', '160'), 'sold', 'sold');
select pg_temp.as_user(:'ann');
select pg_temp.is((public.my_consignments()->0->>'cut')::numeric, 24::numeric, '15% of A$160');
select pg_temp.is((public.my_consignments()->0->>'payout')::numeric, 136::numeric, 'Ann gets A$136');
select pg_temp.fails(format('select public.consign_withdraw(%L)', :'cid'), 'This one can’t be withdrawn now', 'not after it sold');
select pg_temp.as_user(:'own');
select pg_temp.is(public.owner_consign(:'cid', 'paid'), 'paid', 'paid out');
-- a member's card: 10%; and taking one back while we hold it
select pg_temp.as_user(:'ben');
select public.consign_ask('b1', 90, 100, null, true)->>'id' as cid2 \gset
select pg_temp.as_user(:'own');
select public.owner_consign(:'cid2', 'accept'); select public.owner_consign(:'cid2', 'here'); select public.owner_consign(:'cid2', 'list');
select public.owner_consign(:'cid2', 'sold', '100');
select pg_temp.is((public.owner_desk()->'consignments'->0->>'cut')::numeric, 10::numeric, 'member: 10%');
select pg_temp.is(public.owner_consign(:'cid2', 'return', 'Buyer returned it'), 'return', 'a return undoes the sale');
select pg_temp.is(public.owner_desk()->'consignments'->0->>'payout', null, 'no payout after a return');
select pg_temp.is(public.owner_consign(:'cid2', 'returned'), 'returned', 'posted back');

-- opening it to everyone
select public.owner_set_desk('{"open": true}');
select pg_temp.as_user(:'dan');
select pg_temp.is((public.desk_info()->>'can')::boolean, true, 'open: everyone can');
select pg_temp.reset();
select 'ALL OK' as result;

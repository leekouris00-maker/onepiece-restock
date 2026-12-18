-- Local Postgres 16 check of supabase/2026-12-18c-trades-hub.sql (18 Dec 2026).
-- Load tests-web/shim.sql, then schema.sql, watchlist.sql and every dated file in order (see README), then run this
-- from the repo root. It loads the file twice (safe to run again) and walks matches, the feed, wanted cards and the
-- binder photo.
\set ON_ERROR_STOP 1
\i market-app/supabase/2026-12-18c-trades-hub.sql
\i market-app/supabase/2026-12-18c-trades-hub.sql
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000a','owner@x'),('00000000-0000-0000-0000-00000000000b','ann@x'),
  ('00000000-0000-0000-0000-00000000000c','ben@x'),('00000000-0000-0000-0000-00000000000d','dan@x'),('00000000-0000-0000-0000-00000000000e','eve@x');
insert into public.owners values ('00000000-0000-0000-0000-00000000000a');
insert into public.owned (id, user_id, card, name, qty, cond, grp) values
  ('a1', '00000000-0000-0000-0000-00000000000b', 't:1', 'Ann card one', 2, 'Raw', 'Trade'),
  ('a2', '00000000-0000-0000-0000-00000000000b', 't:2', 'Ann card two', 1, 'PSA 10', 'Trade'),
  ('a3', '00000000-0000-0000-0000-00000000000b', 't:9', 'Ann keeps this', 1, 'Raw', 'Keep'),
  ('b1', '00000000-0000-0000-0000-00000000000c', 't:3', 'Ben card one', 1, 'Raw', 'Trade'),
  ('d1', '00000000-0000-0000-0000-00000000000d', 't:4', 'Dan card', 1, 'Raw', 'Trade');
insert into public.trade_lists (user_id, id, name, live, listed, groups, place, state, updated_at) values
  ('00000000-0000-0000-0000-00000000000b', 'annlist00001', 'Ann', true, true, '{Trade}', 'Clayton', 'VIC', now() - interval '2 hours'),
  ('00000000-0000-0000-0000-00000000000c', 'benlist00001', 'Ben', true, true, '{Trade}', null, 'NSW', now() - interval '1 hour'),
  ('00000000-0000-0000-0000-00000000000d', 'danlist00001', 'Dan', true, false, '{Trade}', null, null, now());
create function pg_temp.as_user(u text) returns void language sql as $$ select set_config('request.jwt.claim.sub', u, false), set_config('role', 'authenticated', false) $$;
create function pg_temp.as_anon() returns void language sql as $$ select set_config('request.jwt.claim.sub', '', false), set_config('role', 'anon', false) $$;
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
\set ann '00000000-0000-0000-0000-00000000000b'
\set ben '00000000-0000-0000-0000-00000000000c'
\set dan '00000000-0000-0000-0000-00000000000d'
\set eve '00000000-0000-0000-0000-00000000000e'
\set own '00000000-0000-0000-0000-00000000000a'

-- wanted cards
select pg_temp.as_user(:'ben');
select pg_temp.is(public.set_want('t:1'), '["t:1"]'::jsonb, 'Ben wants t:1');
select pg_temp.is(public.set_want('t:1'), '["t:1"]'::jsonb, 'adding it twice keeps one');
select pg_temp.fails($$select public.set_want('u:mine')$$, 'Pick a card from the catalogue', 'own-made cards can''t be wanted');
select pg_temp.fails($$select public.set_want('t:1 or 1=1')$$, 'Pick a card from the catalogue', 'no spaces in a card key');
select pg_temp.fails($$select count(*) from public.trade_wants$$, 'permission denied%', 'no direct read of wanted cards');
select pg_temp.fails($$select count(*) from public.trade_proofs$$, 'permission denied%', 'no direct read of photos table');
do $$ begin for i in 20..30 loop perform public.set_want('t:' || i); end loop; end $$;
select pg_temp.fails($$select public.set_want('t:99')$$, 'That’s 12 wanted cards%', '12 at most');
do $$ begin for i in 20..30 loop perform public.set_want('t:' || i, false); end loop; end $$;
select pg_temp.is(public.set_want('t:77', false), '["t:1"]'::jsonb, 'removing one that isn''t there is fine');
select pg_temp.reset();
select pg_temp.as_anon();
select pg_temp.fails($$select public.set_want('t:1')$$, 'permission denied%', 'signed out can''t post a wanted card');
select pg_temp.reset();

-- matches: Ann is after t:3 (Ben has it) and Ben wants t:1 (on Ann's list)
select pg_temp.as_user(:'ann');
select pg_temp.is(jsonb_array_length(public.trade_hub('{t:3,t:4}')->'matches'), 1, 'Ann: one match (Dan isn''t findable)');
select pg_temp.is(public.trade_hub('{t:3,t:4}')->'matches'->0->>'name', 'Ben', 'Ann: the match is Ben');
select pg_temp.is((public.trade_hub('{t:3}')->'matches'->0->>'has_n')::int, 1, 'Ben has 1 card Ann is after');
select pg_temp.is(public.trade_hub('{t:3}')->'matches'->0->'has'->0->>'id', 'b1', 'with the row to pick on his list');
select pg_temp.is(public.trade_hub('{t:3}')->'matches'->0->'wants', '["t:1"]'::jsonb, 'and Ben wants 1 card on Ann''s list');
select pg_temp.is(jsonb_array_length(public.trade_hub()->'matches'), 1, 'no keys sent: Ben still shows (he wants Ann''s card)');
select pg_temp.is(public.trade_hub()->'me'->>'listed', 'true', 'Ann: listed');
select pg_temp.is((public.trade_hub()->'me'->>'on_list')::int, 2, 'Ann: 2 different cards on her list (t:9 is kept off)');
select pg_temp.reset();
select pg_temp.as_user(:'eve');
select pg_temp.is(jsonb_array_length(public.trade_hub('{t:4}')->'matches'), 0, 'Eve: Dan is not findable');
select pg_temp.is(public.trade_hub('{t:1,t:2,t:9}')->'matches'->0->>'name', 'Ann', 'Eve: Ann has her cards');
select pg_temp.is((public.trade_hub('{t:1,t:2,t:9}')->'matches'->0->>'has_n')::int, 2, 'Eve: 2 rows (not the kept card)');
select pg_temp.is((public.trade_hub()->'matches'), '[]'::jsonb, 'Eve: nothing wanted, nothing matched');
select pg_temp.is(public.trade_hub()->'me'->>'listed', 'false', 'Eve: not listed');

-- the feed: Ann's list, Ben's list, Ben's wanted card; newest first; Dan never
select pg_temp.is(jsonb_array_length(public.trade_hub()->'feed'), 3, 'feed: 3 rows');
select pg_temp.is((select string_agg((x->>'t') || ':' || (x->>'name'), ',') from jsonb_array_elements(public.trade_hub()->'feed') x), 'want:Ben,list:Ben,list:Ann', 'feed order');
select pg_temp.is((select (x->>'count')::int from jsonb_array_elements(public.trade_hub()->'feed') x where x->>'t' = 'list' and x->>'name' = 'Ann'), 3, 'Ann''s row: 3 cards (2 + 1)');
select pg_temp.is((public.trade_hub()->>'people')::int, 2, '2 people findable');
select pg_temp.is((public.trade_hub()->>'cards')::int, 4, '4 cards up for trade');
select pg_temp.reset();
select pg_temp.as_anon();
select pg_temp.is(jsonb_array_length(public.trade_hub()->'feed'), 3, 'signed out: the feed shows');
select pg_temp.is(public.trade_hub('{t:1}')->'matches', '[]'::jsonb, 'signed out: no matches');
select pg_temp.is(public.trade_hub()->'me', 'null'::jsonb, 'signed out: no me');
select pg_temp.reset();
select pg_temp.as_user(:'ben');
select pg_temp.is((select string_agg(x->>'name', ',') from jsonb_array_elements(public.trade_hub()->'feed') x), 'Ann', 'Ben doesn''t see his own rows');
select pg_temp.is((public.trade_hub()->'me'->'wants'), '["t:1"]'::jsonb, 'Ben: his wanted cards');
select pg_temp.reset();

-- a wanted card only shows while the person's list is findable
update public.trade_lists set listed = false where id = 'benlist00001';
select pg_temp.as_user(:'ann');
select pg_temp.is(jsonb_array_length(public.trade_hub('{t:3}')->'matches'), 0, 'Ben hidden from search: no match');
select pg_temp.is(jsonb_array_length(public.trade_hub()->'feed'), 0, 'Ben hidden: nothing of his in the feed');
select pg_temp.reset();
update public.trade_lists set listed = true where id = 'benlist00001';

-- blocks apply
insert into public.trade_blocks (user_id, blocked, name) values (:'ben', :'ann', 'Ann');
select pg_temp.as_user(:'ann');
select pg_temp.is(jsonb_array_length(public.trade_hub('{t:3}')->'matches'), 0, 'blocked: no match');
select pg_temp.is(jsonb_array_length(public.trade_hub()->'feed'), 0, 'blocked: not in the feed');
select pg_temp.reset();
delete from public.trade_blocks;

-- binder photo
select pg_temp.as_user(:'ann');
select pg_temp.is(public.my_proof(), null::jsonb, 'no photo yet');
select pg_temp.fails($$select public.send_proof('someone-else/x.jpg')$$, 'That photo didn’t upload properly%', 'only your own folder');
select pg_temp.is(public.send_proof('00000000-0000-0000-0000-00000000000b/p1.jpg')->>'status', 'new', 'Ann sends a photo');
select pg_temp.fails($$select public.owner_proofs()$$, 'Only the owner%', 'Ann can''t see the queue');
select pg_temp.fails($$select public.owner_proof_set('00000000-0000-0000-0000-00000000000b', true)$$, 'Only the owner%', 'Ann can''t pass herself');
select pg_temp.reset();
select pg_temp.as_user(:'eve');
select pg_temp.fails($$select public.send_proof('00000000-0000-0000-0000-00000000000e/p1.jpg')$$, 'Switch your trade list on first', 'no list, no photo');
select pg_temp.is(public.trade_place('annlist00001')->'trust'->>'sighted', null, 'not sighted until the owner says so');
select pg_temp.reset();
select pg_temp.as_user(:'own');
select pg_temp.is(jsonb_array_length(public.owner_proofs()), 1, 'owner: one photo waiting');
select pg_temp.is(public.owner_proofs()->0->>'name', 'Ann', 'owner: it''s Ann''s');
select public.owner_proof_set(:'ann', true);
select pg_temp.fails($$select public.owner_proof_set('00000000-0000-0000-0000-00000000000e', true)$$, 'Photo not found', 'nothing to answer for Eve');
select pg_temp.reset();
select pg_temp.as_user(:'eve');
select pg_temp.is(public.trade_place('annlist00001')->'trust'->>'sighted' is not null, true, 'Ann: binder sighted');
select pg_temp.is(public.find_traders()->0->>'name', 'Ann', 'sighted binders come first in Find traders');
select pg_temp.is(public.find_traders()->1->'trust'->>'sighted', null, 'Ben: not sighted');
select pg_temp.is((select x->'trust'->>'sighted' is not null from jsonb_array_elements(public.trade_hub()->'feed') x where x->>'t' = 'list' and x->>'name' = 'Ann'), true, 'the badge shows in the feed');
select pg_temp.reset();
select pg_temp.as_user(:'ann');
select pg_temp.is(public.send_proof('00000000-0000-0000-0000-00000000000b/p2.jpg')->>'sighted_at' is not null, true, 'a new photo keeps the badge while it waits');
select pg_temp.reset();
select pg_temp.as_user(:'own');
select public.owner_proof_set(:'ann', false, '  Couldn’t read the date  ');
select pg_temp.reset();
select pg_temp.as_user(:'ann');
select pg_temp.is(public.my_proof()->>'status', 'no', 'answered no');
select pg_temp.is(public.my_proof()->>'note', 'Couldn’t read the date', 'with the reason');
select pg_temp.is(public.my_proof()->>'sighted_at', null, 'and the badge is gone');
select pg_temp.reset();

-- trust counts: a trade request accepted, a verified trade finished
insert into public.trade_requests (list_id, to_user, from_user, items, status) values ('annlist00001', :'ann', :'ben', '[]', 'accepted'), ('annlist00001', :'ann', :'eve', '[]', 'new');
insert into public.verified_trades (id, a_user, b_user, a_items, b_items, status) values
  ('vt1', :'ben', :'ann', '[{"id":"b1"}]', '[{"id":"a1"},{"id":"a2"}]', 'done'), ('vt2', :'ben', :'ann', '[]', '[]', 'pay');
select pg_temp.as_user(:'eve');
select pg_temp.is(public.trade_place('annlist00001')->'trust'->>'agreed', '1', 'Ann: 1 trade agreed');
select pg_temp.is(public.trade_place('benlist00001')->'trust'->>'verified', '1', 'Ben: 1 verified trade');
select pg_temp.is((select (x->>'n')::int from jsonb_array_elements(public.trade_hub()->'feed') x where x->>'t' = 'done'), 3, 'feed: a verified trade of 3 cards, no names');
select pg_temp.is((select count(*)::int from jsonb_array_elements(public.trade_hub()->'feed') x where x->>'t' = 'done' and (x ? 'name')), 0, 'feed: the finished trade names nobody');
select pg_temp.reset();
select pg_temp.as_user(:'ann');
select pg_temp.is((public.trade_hub()->'me'->>'waiting')::int, 1, 'Ann: 1 request waiting');
select pg_temp.reset();

-- bans: off the feed and no wanted cards
insert into public.trade_bans (user_id) values (:'ben');
select pg_temp.as_user(:'eve');
select pg_temp.is((select count(*)::int from jsonb_array_elements(public.trade_hub()->'feed') x where x->>'name' = 'Ben'), 0, 'banned: off the feed');
select pg_temp.reset();
select pg_temp.as_user(:'ben');
select pg_temp.fails($$select public.set_want('t:5')$$, 'Trading is switched off%', 'banned: no wanted cards');
select pg_temp.reset();
select 'ALL OK' as result;

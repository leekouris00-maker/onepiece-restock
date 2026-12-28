-- Local Postgres 16 check of supabase/2026-12-28d-meet-in-person.sql (28 Dec 2026): card photos, plans to meet, the two codes.
-- Load the whole chain first (see README), then run this from the repo root.
\set ON_ERROR_STOP 1
\set A '00000000-0000-0000-0000-00000000000b'
\set B '00000000-0000-0000-0000-00000000000c'
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000a','owner@x'),(:'A','ann@x'),(:'B','ben@x'),('00000000-0000-0000-0000-00000000000d','dan@x'),('00000000-0000-0000-0000-00000000000e','eve@x');
insert into public.owners values ('00000000-0000-0000-0000-00000000000a');
delete from public.testers;
insert into public.testers (user_id) values (:'A'), (:'B'), ('00000000-0000-0000-0000-00000000000d');
insert into public.owned (id, user_id, card, name, qty, cond, lang, grp, num) values
  ('a1', :'A', 't:1', 'Ann dear', 1, 'Raw', 'EN', 'Trade', 'OP01-001'), ('a2', :'A', 't:2', 'Ann cheap', 3, 'Raw', 'EN', 'Trade', 'OP01-002'), ('a3', :'A', 't:2', 'Ann private', 1, 'Raw', 'EN', 'Mine', 'OP01-002'),
  ('b1', :'B', 't:1', 'Ben dear', 1, 'Raw', 'EN', 'Trade', 'OP01-001'), ('b2', :'B', 't:2', 'Ben cheap', 1, 'Raw', 'EN', 'Trade', 'OP01-002'), ('b3', :'B', 't:1', 'Ben private', 1, 'Raw', 'EN', 'Mine', 'OP01-001'),
  ('d1', '00000000-0000-0000-0000-00000000000d', 't:2', 'Dan one', 1, 'Raw', 'EN', 'Trade', 'OP01-002'), ('e1', '00000000-0000-0000-0000-00000000000e', 't:2', 'Eve one', 1, 'Raw', 'EN', 'Trade', 'OP01-002');
insert into public.desk_prices (card, name, aud, at) values ('t:1', 'dear', 80, now()), ('t:2', 'cheap', 4, now());
insert into public.trade_lists (user_id, id, name, live, listed, state, groups) values (:'A', 'annlist00001', 'Ann', true, true, 'VIC', '{Trade}'), (:'B', 'benlist00001', 'Ben', true, true, 'VIC', '{Trade}'),
  ('00000000-0000-0000-0000-00000000000d', 'danlist00001', 'Dan', true, true, 'VIC', '{Trade}');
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
create function pg_temp.sql(q text) returns void language plpgsql security definer as $$ begin execute q; end $$;
create function pg_temp.up(path text, tag text default null) returns void language sql as $$ insert into storage.objects (bucket_id, name, metadata) values ('cardproofs', path, jsonb_build_object('eTag', coalesce(tag, path))) $$;
create function pg_temp.sees(p text) returns int language sql as $$ select count(*)::int from storage.objects where bucket_id = 'cardproofs' and name = p $$;
-- front, back and dated photo of one card, as its owner
create function pg_temp.shoot(who text, oid text) returns void language plpgsql as $$ declare f text; p text; begin
  foreach f in array array['front', 'back', 'note'] loop p := who || '/' || oid || '/' || f || '.jpg'; perform pg_temp.up(p); perform public.card_proof_saved(oid, f, p); end loop; end $$;
create function pg_temp.meet(k text) returns text language sql as $$ select (x->'meet')->>k from (select jsonb_array_elements((public.my_trades()->'got') || (public.my_trades()->'sent')) x) s where x->>'status' = 'accepted' limit 1 $$;
grant execute on all functions in schema pg_temp to authenticated;
grant insert, select, delete, update on storage.objects to authenticated;

-- 1. taking photos
select pg_temp.as_user('b');
select pg_temp.shoot(:'A', 'a1');
select pg_temp.is((public.my_card_proofs('{a1}')->'a1') ?& '{front,back,note,at}', true, 'three photos on the card');
select pg_temp.fails(format('select pg_temp.up(%L)', :'B' || '/b1/x.jpg'), '%row-level security%', 'not in someone else’s folder');
select pg_temp.fails(format('select pg_temp.up(%L)', :'A' || '/b1/x.jpg'), '%row-level security%', 'nor for a card you don’t own');
select pg_temp.fails(format('select pg_temp.up(%L)', :'A' || '/a1/deeper/x.jpg'), '%row-level security%', 'nor deeper down');
select pg_temp.up(:'A' || '/a2/copy.jpg', :'A' || '/a1/front.jpg');
select pg_temp.fails(format('select public.card_proof_saved(%L, %L, %L)', 'a2', 'front', :'A' || '/a2/copy.jpg'), '%already used%', 'the same picture on another card is refused');
select pg_temp.fails(format('select public.card_proof_saved(%L, %L, %L)', 'a2', 'front', :'A' || '/a1/front.jpg'), '%didn’t upload%', 'a photo filed under another card');
select pg_temp.fails(format('select public.card_proof_saved(%L, %L, %L)', 'b1', 'front', :'A' || '/a1/front.jpg'), '%isn’t in your collection%', 'someone else’s card');
select pg_temp.fails('select * from public.card_proofs', '%permission denied%', 'the table is closed');
select pg_temp.fails('select * from public.trade_meets', '%permission denied%', 'so is the one with the codes');
select pg_temp.as_user('c');
select pg_temp.up(:'B' || '/b1/stolen.jpg', :'A' || '/a1/front.jpg');
select pg_temp.fails(format('select public.card_proof_saved(%L, %L, %L)', 'b1', 'front', :'B' || '/b1/stolen.jpg'), '%already used%', 'nor on another person’s card');
select pg_temp.shoot(:'B', 'b3');
select pg_temp.as_user('e');
select pg_temp.fails(format('select pg_temp.up(%L)', '00000000-0000-0000-0000-00000000000e/e1/x.jpg'), '%row-level security%', 'testers only');

-- 2. who sees them
select pg_temp.as_user('d');
select pg_temp.is(pg_temp.sees(:'A' || '/a1/front.jpg'), 1, 'a tester sees photos of a card on a ship');
select pg_temp.is(pg_temp.sees(:'B' || '/b3/front.jpg'), 0, 'not of a card that isn’t on it');
select pg_temp.is(public.get_ship('annlist00001')->'proofs'->'a1' ? 'front', true, 'the ship says which cards have them');
select pg_temp.is(public.get_ship('annlist00001')->'need', '["a1"]'::jsonb, 'and which need them');
select pg_temp.is(public.get_ship('benlist00001')->'proofs', '{}'::jsonb, 'nothing about a private card');
select pg_temp.as_user('e');
select pg_temp.is(pg_temp.sees(:'A' || '/a1/front.jpg'), 0, 'someone who isn’t a tester doesn’t');
select pg_temp.reset(); update public.trade_lists set live = false where id = 'annlist00001';
select pg_temp.as_user('d'); select pg_temp.is(pg_temp.sees(:'A' || '/a1/front.jpg'), 0, 'nor anyone once the ship is off');
select pg_temp.reset(); update public.trade_lists set live = true where id = 'annlist00001';

-- 3. a plan needs photos of the dear cards on both sides
select pg_temp.as_user('b');
select public.send_offer('benlist00001', '[{"id":"b1"},{"id":"b2"}]', '[{"id":"a1"},{"id":"a2","qty":2}]') as r \gset
select pg_temp.fails(format('select public.meet_plan(%L, %L, now() + interval ''1 day'')', :'r', 'Card shop'), '%accepted first%', 'not before it’s accepted');
select pg_temp.as_user('c');
select pg_temp.is(pg_temp.sees(:'A' || '/a1/note.jpg'), 1, 'Ben sees photos of the card he’s offered');
select public.my_trades()->'got'->0->>'updated_at' as seen \gset
select public.answer_offer(:'r', 'accepted', 'ok', :'seen');
select pg_temp.fails(format('select public.meet_plan(%L, %L, now() + interval ''1 day'')', :'r', 'Card shop'), 'Add photos of Ben dear first', 'Ben’s dear card has none');
select pg_temp.as_user('b');
select pg_temp.fails(format('select public.meet_plan(%L, %L, now() + interval ''1 day'')', :'r', 'Card shop'), 'They still need%Ben dear%', 'Ann is told what’s missing');
select pg_temp.as_user('c'); select pg_temp.shoot(:'B', 'b1');
select pg_temp.fails(format('select public.meet_plan(%L, %L, now() - interval ''1 day'')', :'r', 'Card shop'), '%next 60 days%', 'not in the past');
select pg_temp.fails(format('select public.meet_plan(%L, %L, now() + interval ''1 day'')', :'r', 'shit place'), '%reword%', 'word check');
select public.meet_plan(:'r', 'Card shop', now() + interval '1 day');
select pg_temp.fails(format('select public.meet_agree(%L, 1)', :'r'), '%their turn%', 'you can’t agree with yourself');
select pg_temp.as_user('b');
select pg_temp.is(pg_temp.meet('place') || pg_temp.meet('mine'), 'Card shopfalse', 'Ann sees the plan');
select pg_temp.as_user('c'); select public.meet_plan(:'r', 'Somewhere else', now() + interval '2 days');
select pg_temp.as_user('b');
select pg_temp.fails(format('select public.meet_agree(%L, 1)', :'r'), '%changed the plan%', 'a changed plan isn’t agreed unseen');
select public.meet_agree(:'r', 2);
select pg_temp.is(pg_temp.meet('agreed'), 'true', 'agreed');
select pg_temp.reset();
select pg_temp.is((select tell::text || tell_what from public.trade_meets), :'B' || 'agree', 'and Ben is to be told');
select pg_temp.as_user('d');
select pg_temp.fails(format('select public.meet_code(%L, true)', :'r'), '%not found%', 'a stranger gets no code');

-- 4. the codes
select pg_temp.as_user('b');
select pg_temp.fails(format('select public.meet_code(%L, false)', :'r'), '%Check their cards%', 'the check comes first');
select pg_temp.fails(format('select public.meet_confirm(%L, %L)', :'r', '123456'), '%Check their cards%', 'also for confirming');
select public.meet_code(:'r', true)->>'code' as ac \gset
select pg_temp.is(public.meet_code(:'r', true)->>'code', :'ac', 'the same code while it lasts');
select pg_temp.is(public.meet_confirm(:'r', :'ac')->>'why', 'own', 'your own code does nothing');
select pg_temp.is(public.meet_confirm(:'r', '123456')->>'why', 'wait', 'they haven’t checked your cards yet');
select pg_temp.as_user('c');
select public.meet_code(:'r', true)->>'code' as bc \gset
select pg_temp.is(:'ac' <> :'bc', true, 'different codes');
select pg_temp.is(public.my_trades()::text like '%' || :'ac' || '%', false, 'the other person’s code is nowhere in what the app is sent');
select pg_temp.is(public.meet_confirm(:'r', lpad(((:'ac'::int + 1) % 1000000)::text, 6, '0'))->>'why' in ('wrong', 'own'), true, 'a wrong code');
select public.meet_confirm(:'r', lpad(((:'ac'::int + n) % 1000000)::text, 6, '0')) from generate_series(2, 9) n where lpad(((:'ac'::int + n) % 1000000)::text, 6, '0') <> :'bc';
select pg_temp.is(public.meet_confirm(:'r', :'ac')->>'why', 'old', 'after five wrong tries even the right one is dead');
select pg_temp.as_user('b'); select public.meet_code(:'r', true)->>'code' as ac \gset
select pg_temp.sql('update public.trade_meets set a_until = now() - interval ''1 second''');
select pg_temp.as_user('c'); select pg_temp.is(public.meet_confirm(:'r', :'ac')->>'why', 'old', 'a code runs out');
select pg_temp.as_user('b'); select public.meet_code(:'r', true)->>'code' as ac \gset
select pg_temp.as_user('c'); select pg_temp.is(public.meet_confirm(:'r', left(:'ac', 3) || ' ' || right(:'ac', 3)), '{"ok": true, "done": false}'::jsonb, 'Ben confirms, spaces and all');
select pg_temp.is(pg_temp.meet('i_ok') || pg_temp.meet('they_ok') || coalesce(pg_temp.meet('done_at'), '-'), 'truefalse-', 'one phone isn’t enough');
select pg_temp.fails(format('select public.meet_move(%L)', :'r'), '%isn’t finished%', 'nothing moves yet');
select pg_temp.sql('update public.trade_meets set b_ok_at = now() - interval ''3 hours''');
select pg_temp.as_user('b'); select pg_temp.is(public.meet_confirm(:'r', :'bc')->>'done', 'false', 'a confirmation from three hours ago doesn’t count');
select pg_temp.as_user('b'); select public.meet_code(:'r', true)->>'code' as ac \gset
select pg_temp.as_user('c'); select pg_temp.is(public.meet_confirm(:'r', :'ac')->>'done', 'true', 'both phones: done');

-- 5. after
select pg_temp.fails(format('select public.meet_confirm(%L, %L)', :'r', :'ac'), '%already finished%', 'done once');
select pg_temp.fails(format('select public.answer_trade(%L, %L)', :'r', 'declined'), '%already finished%', 'it can’t be declined afterwards');
select pg_temp.fails(format('select public.vt_start(%L)', :'r'), '%in person%', 'nor posted as well');
select pg_temp.as_user('b'); select pg_temp.fails(format('select public.cancel_trade(%L)', :'r'), '%already finished%', 'nor cancelled');
select pg_temp.is(public.get_ship('benlist00001')->'trust'->>'met', '1', 'it counts on Ben’s ship');
select pg_temp.is(public.meet_move(:'r'), '{"got": 2, "gone": 3}'::jsonb, 'Ann’s collection is updated');
select pg_temp.fails(format('select public.meet_move(%L)', :'r'), '%already up to date%', 'once');
select pg_temp.is((select string_agg(name || qty || grp, ',' order by name) from public.owned), 'Ann cheap1Trade,Ann private1Mine,Ben cheap1Traded for,Ben dear1Traded for', 'gave a1 and two of a2, got b1 and b2');
select pg_temp.is((public.get_ship('annlist00001')->'trunks')::text like '%Traded for%', false, 'new cards don’t go on the ship by themselves');
select pg_temp.as_user('c');
select pg_temp.is(pg_temp.sees(:'A' || '/a1/front.jpg'), 1, 'Ben still has the photos of what he was given');
select pg_temp.as_user('b'); delete from storage.objects where name = :'A' || '/a1/front.jpg';
select pg_temp.as_user('c'); select pg_temp.is(pg_temp.sees(:'A' || '/a1/front.jpg'), 1, 'and Ann can’t delete them for 90 days');
select pg_temp.as_user('d'); select pg_temp.is(pg_temp.sees(:'A' || '/a1/front.jpg'), 0, 'others can’t see them any more');

-- 6. tidying
select pg_temp.reset(); update storage.objects set created_at = now() - interval '2 days';
select pg_temp.is(public.proof_tidy()->'photos' @> to_jsonb(array[:'A' || '/a2/copy.jpg', :'B' || '/b1/stolen.jpg']), true, 'files nothing uses are listed');
select pg_temp.is(jsonb_array_length(public.proof_tidy()->'photos'), 2, 'and only those');
update public.trade_meets set done_at = now() - interval '91 days';
select pg_temp.is(jsonb_array_length(public.proof_tidy(true)->'photos'), 5, 'the trade’s own after 90 days (b1’s are still on Ben’s card)');
select pg_temp.is((select photos from public.trade_meets), '[]'::jsonb, 'then forgotten');
select pg_temp.as_user('b'); select pg_temp.fails('select public.proof_tidy()', '%permission denied%', 'nobody else can run it');

-- 7. changing the card drops its photos; a second trade with the same person isn't a second person
select pg_temp.as_user('c'); update public.owned set card = 't:2' where id = 'b3';
select pg_temp.is(public.my_card_proofs('{b3}'), '{}'::jsonb, 'another card, no photos');
select public.send_offer('annlist00001', '[{"id":"a2"}]', '[]', null, 5) as r2 \gset
select pg_temp.as_user('b'); select public.answer_trade(:'r2', 'accepted');
select public.meet_code(:'r2', true)->>'code' as ac \gset
select pg_temp.as_user('c'); select public.meet_code(:'r2', true)->>'code' as bc \gset
select public.meet_confirm(:'r2', :'ac'); select pg_temp.as_user('b'); select pg_temp.is(public.meet_confirm(:'r2', :'bc')->>'done', 'true', 'a swap on the spot needs no plan');
select pg_temp.is(public.get_ship('benlist00001')->'trust'->>'met', '1', 'still one person');

-- 8. calling it off, declining, blocks
select public.send_offer('danlist00001', '[{"id":"d1"}]', '[{"id":"a3"}]') as r3 \gset
select pg_temp.as_user('d'); select public.answer_trade(:'r3', 'accepted'); select public.meet_plan(:'r3', 'Library', now() + interval '1 day');
select pg_temp.as_user('b'); select public.meet_off(:'r3');
select pg_temp.fails(format('select public.meet_off(%L)', :'r3'), '%no plan%', 'called off once');
select pg_temp.as_user('d'); select public.meet_plan(:'r3', 'Library', now() + interval '1 day'); select public.answer_trade(:'r3', 'declined');
select pg_temp.reset(); select pg_temp.is((select count(*)::int from public.trade_meets where rid = :'r3'), 0, 'declining ends the plan');
select pg_temp.as_user('d'); select public.answer_trade(:'r3', 'accepted'); select public.report_trader(null, :'r3');
select pg_temp.as_user('b'); select pg_temp.fails(format('select public.meet_code(%L, true)', :'r3'), '%can’t trade with this person%', 'blocked: no codes');
select pg_temp.reset(); delete from auth.users where id = :'A';
select pg_temp.is((select count(*)::int from public.card_proofs where user_id = :'A'), 0, 'closing the account clears the photos');
select 'ALL OK meet';

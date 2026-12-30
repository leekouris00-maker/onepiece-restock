-- Local Postgres 16 check of supabase/2026-12-28-desk-gaps.sql (28 Dec 2026): each of the six gaps, tried as an attack.
-- Load the whole chain first (see README), then run this from the repo root.
\set ON_ERROR_STOP 1
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000a','owner@x'),('00000000-0000-0000-0000-00000000000b','ann@x'),
  ('00000000-0000-0000-0000-00000000000c','ben@x'),('00000000-0000-0000-0000-00000000000d','dan@x');
insert into public.owners values ('00000000-0000-0000-0000-00000000000a');
delete from public.members;
insert into public.testers (user_id) values ('00000000-0000-0000-0000-00000000000b'), ('00000000-0000-0000-0000-00000000000c'), ('00000000-0000-0000-0000-00000000000d');
insert into public.owned (id, user_id, card, name, qty, cond, lang, grp) values
  ('a1', '00000000-0000-0000-0000-00000000000b', 't:1', 'Ann cheap', 1, 'Raw', 'EN', 'Trade'),
  ('a2', '00000000-0000-0000-0000-00000000000b', 't:2', 'Ann dear', 1, 'Raw', 'EN', 'Trade'),
  ('a3', '00000000-0000-0000-0000-00000000000b', 't:1', 'Manga Luffy (it is not)', 1, 'Raw', 'EN', 'Trade'),
  ('a4', '00000000-0000-0000-0000-00000000000b', 't:9', 'Ann over the cap', 1, 'Raw', 'EN', 'Trade'),
  ('b1', '00000000-0000-0000-0000-00000000000c', 't:3', 'Ben chase', 1, 'Raw', 'EN', 'Trade'),
  ('b2', '00000000-0000-0000-0000-00000000000c', 't:4', 'Ben common', 3, 'Raw', 'EN', 'Trade'),
  ('b3', '00000000-0000-0000-0000-00000000000c', 't:1', 'Ben slab', 1, 'PSA 10', 'EN', 'Trade'),
  ('b4', '00000000-0000-0000-0000-00000000000c', 't:1', 'Ben Japanese copy', 1, 'Raw', 'JP', 'Trade'),
  ('b5', '00000000-0000-0000-0000-00000000000c', 't:5', 'Ben stale price', 1, 'Raw', 'EN', 'Trade'),
  ('b6', '00000000-0000-0000-0000-00000000000c', 'j:X', 'Ben Japanese card', 1, 'Raw', 'JP', 'Trade');
insert into public.desk_prices (card, name, aud, at) values ('t:1', 'Catalogue one', 10, now()), ('t:2', 'Catalogue two', 120, now()), ('t:3', 'Catalogue three', 45, now()),
  ('t:4', 'Catalogue four', 1, now()), ('t:5', 'Catalogue five', 5, now() - interval '11 days'), ('t:9', 'Catalogue nine', 1200, now()), ('j:X', 'Catalogue jp', 20, now());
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
-- a fresh trade between Ann (a) and Ben (b)
create function pg_temp.trade(vid text, b text default 'c') returns void language sql security definer as $$
  insert into public.verified_trades (id, a_user, b_user, a_name, b_name) values (vid, '00000000-0000-0000-0000-00000000000b', ('00000000-0000-0000-0000-00000000000' || b)::uuid, 'Ann', 'Ben') $$;
create function pg_temp.st(v text) returns text language sql security definer as $$ select status from public.verified_trades where id = v $$;
create function pg_temp.rev(v text) returns int language sql security definer as $$ select rev from public.verified_trades where id = v $$;
create function pg_temp.sql(q text) returns void language plpgsql security definer as $$ begin execute q; end $$;
create function pg_temp.mine(v text) returns jsonb language sql as $$ select x from jsonb_array_elements(public.my_vts()) x where x->>'id' = v $$;
grant execute on all functions in schema pg_temp to authenticated;
grant insert, select, delete, update on storage.objects to authenticated;
insert into public.desk_config (id) values (true) on conflict do nothing;
update public.desk_config set address = 'PO Box 1', pay_link = 'https://buy.stripe.com/x', post_fee = 12 where id = true;

-- 1. what you accept is what you saw
select pg_temp.trade('OM-ONE');
select pg_temp.as_user('b'); select public.vt_set_cards('OM-ONE', '[{"id":"a1"}]');
select pg_temp.as_user('c'); select public.vt_set_cards('OM-ONE', '[{"id":"b1"}]');
select pg_temp.as_user('b'); select (pg_temp.mine('OM-ONE')->>'rev')::int as seen \gset
select pg_temp.as_user('c'); select public.vt_set_cards('OM-ONE', '[{"id":"b2"}]');
select public.vt_accept('OM-ONE', pg_temp.rev('OM-ONE'), true);
select pg_temp.as_user('b');
select pg_temp.fails(format('select public.vt_accept(%L, %s, true)', 'OM-ONE', :seen), '%have changed since you opened this%', 'a stale screen can’t accept swapped cards');
select pg_temp.fails('select public.vt_accept(''OM-ONE'', null, true)', '%have changed%', 'nor can no version at all');
select pg_temp.fails('select public.vt_accept(''OM-ONE'', 1::numeric, 1::numeric, true)', '%does not exist%', 'the old accept, with values from the phone, is gone');
select pg_temp.is(pg_temp.st('OM-ONE'), 'lines', 'still agreeing');

-- 2. values, fee and cap come from the database
select pg_temp.is((pg_temp.mine('OM-ONE')->>'a_value')::numeric, 10::numeric, 'value worked out here');
select pg_temp.is(public.vt_accept('OM-ONE', pg_temp.rev('OM-ONE'), true), 'pay', 'both saw the same cards: pay');
select pg_temp.is((pg_temp.mine('OM-ONE')->>'a_fee')::numeric, 8::numeric, 'fee from that value');
select pg_temp.fails('select * from public.desk_prices', 'permission denied%', 'prices can’t be read or changed directly');
select pg_temp.fails('update public.desk_prices set aud = 1', 'permission denied%', 'or updated');
select pg_temp.as_user('b'); select public.vt_cancel('OM-ONE');
select pg_temp.reset(); select pg_temp.trade('OM-CAP');
select pg_temp.as_user('b'); select public.vt_set_cards('OM-CAP', '[{"id":"a4"}]');
select pg_temp.as_user('c'); select public.vt_set_cards('OM-CAP', '[{"id":"b2"}]');
select pg_temp.fails('select public.vt_accept(''OM-CAP'', 3, true)', '%still has photos to add', 'photos wanted for a dear card');
select pg_temp.as_user('b');
insert into storage.objects (bucket_id, name) values ('deskphotos', '00000000-0000-0000-0000-00000000000b/OM-CAP/f.jpg'), ('deskphotos', '00000000-0000-0000-0000-00000000000b/OM-CAP/k.jpg');
select public.vt_photo('OM-CAP', 'a4', 'front', '00000000-0000-0000-0000-00000000000b/OM-CAP/f.jpg');
select public.vt_photo('OM-CAP', 'a4', 'back', '00000000-0000-0000-0000-00000000000b/OM-CAP/k.jpg');
select pg_temp.fails('select public.vt_accept(''OM-CAP'', pg_temp.rev(''OM-CAP''), true)', '%capped at A$1,000%', 'the cap can’t be talked down');
select public.vt_set_cards('OM-CAP', '[{"id":"a3"}]');
select pg_temp.is(pg_temp.mine('OM-CAP')->'a_items'->0->>'name', 'Catalogue one', 'a cheap card can’t carry a dear card’s name');
select pg_temp.is(jsonb_array_length(pg_temp.mine('OM-CAP')->'photos'), 0, 'photos go with the card they were of');
-- graded, Japanese-on-English and stale prices are never guessed; a Japanese card with its own price is priced
select pg_temp.reset();
select pg_temp.is((select count(*)::int from public._desk_lines('[{"id":"b3","card":"t:1","cond":"PSA 10","lang":"EN"},{"id":"b4","card":"t:1","cond":"Raw","lang":"JP"},{"id":"b5","card":"t:5","cond":"Raw","lang":"EN"},{"id":"z","card":"u:x","cond":"Raw"},{"id":"y","card":"t:404"}]') where unit is null and needs), 5, 'five kinds of card nobody guesses a price for');
select pg_temp.is((select unit from public._desk_lines('[{"id":"b6","card":"j:X","cond":"Raw","lang":"JP"}]')), 20::numeric, 'Japanese card, Japanese price');
select pg_temp.trade('OM-VAL');
select pg_temp.as_user('b'); select public.vt_set_cards('OM-VAL', '[{"id":"a1"}]');
select pg_temp.as_user('c'); select public.vt_set_cards('OM-VAL', '[{"id":"b3"}]');
insert into storage.objects (bucket_id, name) values ('deskphotos', '00000000-0000-0000-0000-00000000000c/OM-VAL/f.jpg'), ('deskphotos', '00000000-0000-0000-0000-00000000000c/OM-VAL/k.jpg');
select public.vt_photo('OM-VAL', 'b3', 'front', '00000000-0000-0000-0000-00000000000c/OM-VAL/f.jpg'); select public.vt_photo('OM-VAL', 'b3', 'back', '00000000-0000-0000-0000-00000000000c/OM-VAL/k.jpg');
select public.vt_accept('OM-VAL', pg_temp.rev('OM-VAL'), true);
select pg_temp.as_user('b'); select pg_temp.is(public.vt_accept('OM-VAL', pg_temp.rev('OM-VAL'), true), 'value', 'a graded card waits for the owner’s value');
select pg_temp.is(pg_temp.mine('OM-VAL')->>'pay_link', null, 'nothing to pay yet');
select pg_temp.fails('select public.owner_vt(''OM-VAL'', ''value'', ''b'', ''5'')', 'Only the owner%', 'a trader can’t set it');
select pg_temp.as_user('a');
select pg_temp.fails('select public.owner_vt(''OM-VAL'', ''value'', ''b'', ''1500'')', 'Over the A$1,000 cap%', 'over the cap: refused');
select pg_temp.is(public.owner_vt('OM-VAL', 'value', 'b', '600'), 'pay', 'valued: pay');
select pg_temp.as_user('c'); select pg_temp.is((pg_temp.mine('OM-VAL')->>'b_fee')::numeric, 18::numeric, 'Ben’s fee follows the real value');
select public.vt_cancel('OM-VAL');

-- 6. one card, one trade; and photos of the card itself
select pg_temp.reset(); select pg_temp.trade('OM-SIX'); select pg_temp.trade('OM-SEV', 'd');
insert into public.owned (id, user_id, card, name, qty, cond, lang, grp) values ('d1', '00000000-0000-0000-0000-00000000000d', 't:4', 'Dan card', 1, 'Raw', 'EN', 'Trade');
select pg_temp.as_user('b'); select public.vt_set_cards('OM-SIX', '[{"id":"a2"}]'); select public.vt_set_cards('OM-SEV', '[{"id":"a2"}]');
select pg_temp.as_user('c'); select public.vt_set_cards('OM-SIX', '[{"id":"b2","qty":3}]');
select pg_temp.as_user('d'); select public.vt_set_cards('OM-SEV', '[{"id":"d1"}]');
select pg_temp.as_user('b');
select pg_temp.is(pg_temp.mine('OM-SIX')->'need', '["a2"]'::jsonb, 'A$120 needs photos, A$1 doesn’t');
select pg_temp.fails('select public.vt_accept(''OM-SIX'', pg_temp.rev(''OM-SIX''), true)', 'Add front and back photos%', 'no accepting without them');
select pg_temp.fails('select public.vt_photo(''OM-SIX'', ''a2'', ''front'', ''00000000-0000-0000-0000-00000000000b/OM-SIX/none.jpg'')', 'The photo didn’t arrive%', 'a photo that isn’t there');
select pg_temp.fails('select public.vt_photo(''OM-SIX'', ''a2'', ''front'', ''00000000-0000-0000-0000-00000000000b/OM-CAP/f.jpg'')', 'The photo didn’t arrive%', 'a photo from another trade');
select pg_temp.fails('select public.vt_photo(''OM-SIX'', ''b2'', ''front'', ''x'')', 'That card isn’t in this trade', 'only your own cards');
insert into storage.objects (bucket_id, name) select 'deskphotos', '00000000-0000-0000-0000-00000000000b/' || t || '/' || f || '.jpg' from unnest(array['OM-SIX','OM-SEV']) t, unnest(array['f','k','n']) f;
select public.vt_photo('OM-SIX', 'a2', 'front', '00000000-0000-0000-0000-00000000000b/OM-SIX/f.jpg');
select pg_temp.fails('select public.vt_photo(''OM-SIX'', ''a2'', ''back'', ''00000000-0000-0000-0000-00000000000b/OM-SIX/f.jpg'')', '%separate photo%', 'one photo can’t be both sides');
select public.vt_photo('OM-SIX', 'a2', 'back', '00000000-0000-0000-0000-00000000000b/OM-SIX/k.jpg');
select public.vt_photo('OM-SEV', 'a2', 'front', '00000000-0000-0000-0000-00000000000b/OM-SEV/f.jpg'); select public.vt_photo('OM-SEV', 'a2', 'back', '00000000-0000-0000-0000-00000000000b/OM-SEV/k.jpg');
select pg_temp.as_user('c'); select pg_temp.rev('OM-SIX') as seen2 \gset
select pg_temp.as_user('b'); select public.vt_photo('OM-SIX', 'a2', 'front', '00000000-0000-0000-0000-00000000000b/OM-SIX/n.jpg');
select pg_temp.as_user('c');
select pg_temp.fails(format('select public.vt_accept(%L, %s, true)', 'OM-SIX', :seen2), '%photos have changed%', 'a swapped photo means looking again');
select public.vt_accept('OM-SIX', pg_temp.rev('OM-SIX'), true);
-- who can see and touch the files
select pg_temp.is((select count(*)::int from storage.objects where name like '%/OM-SIX/%'), 3, 'the other trader sees this trade’s photos');
select pg_temp.is((select count(*)::int from storage.objects where name like '%/OM-SEV/%'), 0, 'but not another trade’s');
select pg_temp.fails('insert into storage.objects (bucket_id, name) values (''deskphotos'', ''00000000-0000-0000-0000-00000000000b/OM-SIX/z.jpg'')', '%row-level security%', 'no uploading as someone else');
update storage.objects set name = 'x' where name like '%/OM-SIX/%'; delete from storage.objects where name like '%/OM-SIX/%';
select pg_temp.is((select count(*)::int from storage.objects where name like '%/OM-SIX/%'), 3, 'no changing or deleting them');
select pg_temp.as_user('b'); select pg_temp.is(public.vt_accept('OM-SIX', pg_temp.rev('OM-SIX'), true), 'pay', 'agreed with photos');
delete from storage.objects where name like '%/OM-SIX/%';
select pg_temp.is((select count(*)::int from storage.objects where name like '%/OM-SIX/%'), 3, 'photos are kept once it’s agreed');
select pg_temp.fails('select public.vt_accept(''OM-SEV'', pg_temp.rev(''OM-SEV''), true)', '%already promised%', 'the same card can’t go in a second trade');
select pg_temp.fails('select public.consign_ask(''a2'', 60, 120, null, true)', '%already promised%', 'nor into the store');
select pg_temp.as_user('d'); select pg_temp.fails('select public.vt_accept(''OM-SEV'', pg_temp.rev(''OM-SEV''), true)', '%already promised%', 'whichever of them accepts');

-- a card consigned first can't be traded; a card sold or edited since it was picked can't be accepted
select pg_temp.reset(); select pg_temp.trade('OM-EDT');
select pg_temp.as_user('b'); select public.vt_set_cards('OM-EDT', '[{"id":"a1"}]'); select pg_temp.as_user('c'); select public.vt_set_cards('OM-EDT', '[{"id":"b1"}]');
select pg_temp.sql('update public.owned set cond = ''PSA 10'' where id = ''a1''');
select pg_temp.fails('select public.vt_accept(''OM-EDT'', pg_temp.rev(''OM-EDT''), true)', '%has changed or left%', 'an edited card has to be picked again');
select pg_temp.sql('update public.owned set cond = ''Raw'' where id = ''a1''');
select pg_temp.as_user('b'); select public.consign_ask('a1', 60, 80, null, true);
select pg_temp.fails('select public.vt_accept(''OM-EDT'', pg_temp.rev(''OM-EDT''), true)', '%already promised%', 'a consigned card can’t be traded');
select pg_temp.fails('select public.vt_set_cards(''OM-EDT'', ''[{"id":"a1"}]'')', '%already promised%', 'and says so as you pick it');
select public.vt_set_cards('OM-EDT', '[{"id":"a3","qty":9},{"id":"a3"}]');
select pg_temp.is(jsonb_array_length(pg_temp.mine('OM-EDT')->'a_items'), 1, 'the same card listed twice counts once');

-- 4 and 3. each check is saved, and a fake never goes ahead (OM-SIX, agreed above)
select pg_temp.as_user('a');
select public.owner_vt('OM-SIX', 'paid', 'a'); select public.owner_vt('OM-SIX', 'paid', 'b');
select pg_temp.fails('select public.owner_check(''OM-SIX'', ''a'', ''a2'', ''pass'')', 'Both parcels%', 'no checking before both are here');
select public.owner_vt('OM-SIX', 'here', 'a'); select public.owner_vt('OM-SIX', 'here', 'b');
select pg_temp.fails('select public.owner_vt(''OM-SIX'', ''result'')', 'Check every card first', 'no result without checks');
select pg_temp.fails('select public.owner_vt(''OM-SIX'', ''pass'')', 'Reload the page%', 'the old unsaved pass is gone');
select public.owner_check('OM-SIX', 'a', 'a2', 'pass');
select pg_temp.fails('select public.owner_check(''OM-SIX'', ''b'', ''a2'', ''pass'')', 'That card isn’t%', 'only cards in the trade');
select pg_temp.fails('select public.owner_check(''OM-SIX'', ''b'', ''b2'', ''fake'')', 'Say what’s wrong%', 'a fail needs words');
select public.owner_check('OM-SIX', 'b', 'b2', 'condition', 'Bent corner');
select pg_temp.is(public.owner_vt('OM-SIX', 'result'), 'problem', 'condition: Ann chooses');
select public.owner_check('OM-SIX', 'b', 'b2', 'fake', 'Stamp is printed solid');
select pg_temp.as_user('b'); select pg_temp.fails('select public.vt_choose(''OM-SIX'', ''go'')', 'This one can’t go ahead', 'no going ahead once it’s marked not genuine');
select pg_temp.fails('select public.owner_check(''OM-SIX'', ''b'', ''b2'', ''pass'')', 'Only the owner%', 'a trader can’t change a check');
select pg_temp.fails('select * from public.desk_checks', 'permission denied%', 'or read the table');
select pg_temp.as_user('a'); select pg_temp.is(public.owner_vt('OM-SIX', 'result'), 'return', 'not genuine: the trade stops');
select pg_temp.as_user('b');
select pg_temp.is(pg_temp.mine('OM-SIX')->>'problem', 'Catalogue four: didn’t pass our check for a genuine card. Stamp is printed solid', 'both read why');
select pg_temp.is(jsonb_array_length(pg_temp.mine('OM-SIX')->'checks'), 2, 'and see each card’s result');
select pg_temp.fails('select public.vt_choose(''OM-SIX'', ''go'')', 'Nothing to choose here', 'nothing to choose');
select pg_temp.as_user('a');
select pg_temp.fails('select public.owner_vt(''OM-SIX'', ''out'', ''a'', ''OUT123456'')', 'Not ready to send', 'and it can’t be sent on');
select pg_temp.reset();
select pg_temp.is((select count(*)::int from public.desk_events where ref = 'OM-SIX' and act = 'owner:check'), 3, 'every change to a check stays in the log');
select pg_temp.as_user('a');
select pg_temp.is(public.owner_vt('OM-SIX', 'recheck'), 'check', 'a mistake can be checked again while we hold both');
select public.owner_check('OM-SIX', 'b', 'b2', 'unsure', 'Can’t compare the foil'); select pg_temp.is(public.owner_vt('OM-SIX', 'result'), 'return', 'not sure counts as a fail');
select public.owner_vt('OM-SIX', 'recheck'); select public.owner_check('OM-SIX', 'b', 'b2', 'swapped', 'Different centring'); select pg_temp.is(public.owner_vt('OM-SIX', 'result'), 'return', 'a swapped card stops it');
select public.owner_vt('OM-SIX', 'recheck'); select public.owner_check('OM-SIX', 'b', 'b2', 'pass'); select pg_temp.is(public.owner_vt('OM-SIX', 'result'), 'ship', 'all pass: ship');
select public.owner_vt('OM-SIX', 'out', 'a', 'OUT123456');
select pg_temp.fails('select public.owner_vt(''OM-SIX'', ''recheck'')', 'We don’t hold%', 'no re-check once a parcel has gone');

-- 5. blocks and bans count at every step
select pg_temp.reset(); select pg_temp.trade('OM-BLK'); update public.consignments set status = 'withdrawn';
select pg_temp.as_user('b'); select public.vt_set_cards('OM-BLK', '[{"id":"a1"}]'); select pg_temp.as_user('c'); select public.vt_set_cards('OM-BLK', '[{"id":"b1"}]');
select pg_temp.sql('insert into public.trade_blocks (user_id, blocked) values (''00000000-0000-0000-0000-00000000000b'', ''00000000-0000-0000-0000-00000000000c'')');
select pg_temp.fails('select public.vt_set_cards(''OM-BLK'', ''[{"id":"b1"}]'')', 'You can’t trade with this person', 'blocked: no picking');
select pg_temp.fails('select public.vt_accept(''OM-BLK'', pg_temp.rev(''OM-BLK''), true)', 'You can’t trade with this person', 'blocked: no accepting');
select pg_temp.is((pg_temp.mine('OM-BLK')->>'apart')::boolean, true, 'the app is told');
select pg_temp.sql('delete from public.trade_blocks');
select public.vt_accept('OM-BLK', pg_temp.rev('OM-BLK'), true); select pg_temp.as_user('b'); select public.vt_accept('OM-BLK', pg_temp.rev('OM-BLK'), true);
select pg_temp.as_user('a'); select public.owner_vt('OM-BLK', 'paid', 'a');
select pg_temp.fails('select public.owner_vt(''OM-BLK'', ''ban'', null, ''x'')', 'Which side?', 'ban who?');
select public.owner_vt('OM-BLK', 'ban', 'b', 'Sent a fake');
select pg_temp.fails('select public.owner_vt(''OM-BLK'', ''paid'', ''b'')', '%blocked the other%', 'banned: can’t move on to posting');
select pg_temp.as_user('b'); select pg_temp.is(pg_temp.mine('OM-BLK')->>'pay_link', null, 'banned: no payment link');
select pg_temp.as_user('c'); select pg_temp.fails('select public.consign_ask(''b1'', 60, 80, null, true)', 'Trading is switched off%', 'banned: no consigning');
select pg_temp.as_user('a'); select public.owner_vt('OM-BLK', 'unban', 'b'); select pg_temp.is(public.owner_vt('OM-BLK', 'paid', 'b'), 'post', 'let back in');
select pg_temp.as_user('b'); select pg_temp.is(pg_temp.mine('OM-BLK')->>'address', 'PO Box 1', 'address for a good pair');
select pg_temp.sql('insert into public.trade_blocks (user_id, blocked) values (''00000000-0000-0000-0000-00000000000b'', ''00000000-0000-0000-0000-00000000000c'')');
select pg_temp.is(pg_temp.mine('OM-BLK')->>'address', null, 'blocked: the address goes');
select pg_temp.fails('select public.vt_posted(''OM-BLK'', ''AB123456'')', 'This trade is on hold%', 'blocked: told not to post');
select public.vt_cancel('OM-BLK'); select pg_temp.is(pg_temp.st('OM-BLK'), 'cancelled', 'but can always cancel');
select pg_temp.fails('select public._vt_to_pay(''OM-BLK'')', 'permission denied%', 'helpers can’t be called');
select pg_temp.fails('select public._desk_free(null, null, null)', 'permission denied%', 'none of them');
select pg_temp.reset();
select 'ALL OK' as result;

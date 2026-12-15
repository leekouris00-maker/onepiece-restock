-- Local Postgres check of supabase/2026-12-15d-looks-quests.sql (15 Dec 2026).
-- Load shim.sql and every earlier file first (as for points_retention_test.sql), then run this file.
-- Covers: the binder look guard, redeem_many (all or nothing), bundle pricing, daily quests (cap and claiming twice),
-- binder milestones, the scan cap, the Day 7 crate, the history, and that no spendable points are created.
\set ON_ERROR_STOP 1
insert into auth.users (id, email, created_at) values
  ('00000000-0000-0000-0000-0000000000b1','rich@x', now() - interval '60 days'),
  ('00000000-0000-0000-0000-0000000000b2','poor@x', now() - interval '60 days'),
  ('00000000-0000-0000-0000-0000000000b3','set@x',  now() - interval '60 days'),
  ('00000000-0000-0000-0000-0000000000b4','full@x', now() - interval '60 days');
insert into public.app_settings (key, value) values ('pro_link', '"https://buy.stripe.com/x"'), ('pro_live', 'true') on conflict (key) do update set value = excluded.value;
create function pg_temp.as_user(u text) returns void language sql as $$ select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000' || u, false), set_config('role', 'authenticated', false) $$;
create function pg_temp.reset() returns void language sql as $$ select set_config('role', 'postgres', false), set_config('request.jwt.claim.sub', '', false) $$;
create function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$ begin if not coalesce(ok, false) then raise exception 'CHECK FAILED: %', what; end if; end $$;
create function pg_temp.fails(q text, msg text) returns boolean language plpgsql as $$ begin execute q; return false; exception when others then return sqlerrm like '%' || msg || '%'; end $$;
create function pg_temp.uid(u text) returns uuid language sql as $$ select ('00000000-0000-0000-0000-0000000000' || u)::uuid $$;
create function pg_temp.bal(u text) returns integer language sql as $$ select coalesce(sum(delta), 0)::int from public.points_ledger where user_id = pg_temp.uid(u) $$;
create function pg_temp.bounty(u text) returns integer language sql as $$ select coalesce(sum(delta), 0)::int from public.bounty_log where user_id = pg_temp.uid(u) $$;
create function pg_temp.has(u text, i text) returns boolean language sql as $$ select exists (select 1 from public.unlocks where user_id = pg_temp.uid(u) and id = i) $$;
select set_config('test.today', public._mel_today()::text, false);
create function pg_temp.t() returns date language sql as $$ select current_setting('test.today')::date $$;
insert into public.points_ledger (user_id, delta, kind, label) values
  (pg_temp.uid('b1'), 5000, 'adjust', 'test'), (pg_temp.uid('b2'), 100, 'adjust', 'test'),
  (pg_temp.uid('b3'), 5000, 'adjust', 'test'), (pg_temp.uid('b4'), 100, 'adjust', 'test');

-- ===== 1. a binder only keeps looks its owner has unlocked =====
select pg_temp.as_user('b1');
insert into public.binders (id, name, source) values ('bind1', 'Mine', '{"kind":"pick","style":{"material":"canvas","metal":"brass","stitch":"gold","junk":"x"},"sub":"Trade only"}');
select pg_temp.check((select source -> 'style' from public.binders where id = 'bind1') = '{"metal":"brass"}'::jsonb, 'locked looks and unknown parts are taken off, free ones stay');
select pg_temp.check((select source ->> 'sub' from public.binders where id = 'bind1') = 'Trade only', 'the rest of source is untouched');
select pg_temp.check((select source ->> 'kind' from public.binders where id = 'bind1') = 'pick', 'kind kept');
insert into public.binders (id, name) values ('bind0', 'Old one');
select pg_temp.check((select source from public.binders where id = 'bind0') = '{"kind":"pick"}'::jsonb, 'a binder with no style saves exactly as before');

-- ===== 2. redeem_many: all or nothing =====
select pg_temp.check((public.redeem_many(array['bs_gold','bh_bronze']) ->> 'unlocked')::int = 2, 'two looks unlocked together');
select pg_temp.reset();
select pg_temp.check(pg_temp.bal('b1') = 4500, 'charged 200 + 300');
select pg_temp.check(pg_temp.has('b1', 'bs_gold') and pg_temp.has('b1', 'bh_bronze'), 'both unlocked');
select pg_temp.as_user('b1');
select pg_temp.check(pg_temp.fails($$select public.redeem_many(array['bp_cream','bs_gold'])$$, 'already have'), 'one already owned refuses the lot');
select pg_temp.reset();
select pg_temp.check(pg_temp.bal('b1') = 4500 and not pg_temp.has('b1', 'bp_cream'), 'a refused lot charges nothing and unlocks nothing');
select pg_temp.as_user('b2');
select pg_temp.check(pg_temp.fails($$select public.redeem_many(array['bm_scale'])$$, 'Not enough points'), 'not enough points');
select pg_temp.check(pg_temp.fails($$select public.redeem_many(array[]::text[])$$, 'Choose 1 to 12'), 'an empty list is refused');
-- now the unlocked looks stay on the binder
select pg_temp.as_user('b1');
update public.binders set source = '{"kind":"pick","style":{"material":"canvas","stitch":"gold","metal":"bronze"}}' where id = 'bind1';
select pg_temp.check((select source -> 'style' from public.binders where id = 'bind1') = '{"stitch":"gold","metal":"bronze"}'::jsonb, 'unlocked looks stay, the locked cover comes off');

-- ===== 3. bundles: 20% off what you don't own yet =====
select pg_temp.as_user('b3');
select pg_temp.check((public.redeem_bundle('bundle_navy') ->> 'price')::int = 680, 'navy set: 150 + 300 + 400 = 850, less 20% = 680');
select pg_temp.reset();
select pg_temp.check(pg_temp.bal('b3') = 4320, 'charged 680');
select pg_temp.check(pg_temp.has('b3', 'frame_navy') and pg_temp.has('b3', 'bm_canvas') and pg_temp.has('b3', 'bp_navy'), 'all three unlocked');
select pg_temp.as_user('b3');
select pg_temp.check(pg_temp.fails($$select public.redeem_bundle('bundle_navy')$$, 'already have everything'), 'a finished set can’t be bought again');
select pg_temp.check(pg_temp.fails($$select public.redeem_bundle('nope')$$, 'isn’t available'), 'unknown set');
select pg_temp.as_user('b1');
select pg_temp.check((public.redeem_bundle('bundle_gilded') ->> 'price')::int = 1200, 'gilded set with gold stitching already owned: 700 + 300 + 500 = 1500, less 20% = 1200');
select pg_temp.reset();
select pg_temp.check(pg_temp.bal('b1') = 3300, 'charged 1200');
select pg_temp.check((select count(*) from public.redemptions where user_id = pg_temp.uid('b1') and item = 'bundle_gilded' and status = 'sent' and cost = 1200) = 1, 'one swap recorded at the price paid');
select pg_temp.as_user('b2');
select pg_temp.check(pg_temp.fails($$select public.redeem_bundle('bundle_wanted')$$, 'Not enough points'), 'bundle: not enough points');
select pg_temp.reset();
select pg_temp.check(pg_temp.bal('b2') = 100, 'nothing charged');

-- ===== 4. daily quests: bounty only, 15 a day at most, each pays once =====
select pg_temp.check(array_length(public._daily_ids(pg_temp.t()), 1) = 3, 'three quests a day');
select pg_temp.check(public._daily_ids(pg_temp.t()) = public._daily_ids(pg_temp.t()), 'the same three for everyone');
select set_config('test.q1', (public._daily_ids(pg_temp.t()))[1], false), set_config('test.q2', (public._daily_ids(pg_temp.t()))[2], false), set_config('test.q3', (public._daily_ids(pg_temp.t()))[3], false);
select set_config('test.off', (select id from public._daily_pool() where not id = any(public._daily_ids(pg_temp.t())) limit 1), false);
select pg_temp.as_user('b2');
select pg_temp.check(pg_temp.fails(format('select public.claim_daily(%L)', current_setting('test.q1')), 'Not done yet'), 'a quest not done can’t be claimed');
select pg_temp.check(pg_temp.fails(format('select public.claim_daily(%L)', current_setting('test.off')), 'Not one of today'), 'a quest that isn’t on today can’t be claimed');
select pg_temp.reset();
-- b2 does everything in the pool today
insert into public.checkins (user_id, day) values (pg_temp.uid('b2'), pg_temp.t());
insert into public.owned (id, user_id, name, added) values ('dq1', pg_temp.uid('b2'), 'A', pg_temp.t()), ('dq2', pg_temp.uid('b2'), 'B', pg_temp.t());
insert into public.usage (user_id, name, day, n) values (pg_temp.uid('b2'), 'movers', pg_temp.t(), 1), (pg_temp.uid('b2'), 'share', pg_temp.t(), 1), (pg_temp.uid('b2'), 'search', pg_temp.t(), 3);
insert into public.binders (id, user_id, name) values ('bind2', pg_temp.uid('b2'), 'Poor one');
insert into public.scan_usage (user_id, month, n) values (pg_temp.uid('b2'), date_trunc('month', pg_temp.t())::date, 3);
select pg_temp.check((select n from public.scan_days where user_id = pg_temp.uid('b2') and day = pg_temp.t()) = 3, 'metered scans are counted per day');
select set_config('test.pts', pg_temp.bal('b2')::text, false), set_config('test.b0', pg_temp.bounty('b2')::text, false);
select pg_temp.as_user('b2');
select pg_temp.check((public.claim_daily(current_setting('test.q1')) ->> 'claimed')::boolean, 'first quest claimed');
select pg_temp.check(not (public.claim_daily(current_setting('test.q1')) ->> 'claimed')::boolean, 'claiming it again pays nothing');
select pg_temp.check((public.claim_daily(current_setting('test.q2')) ->> 'claimed')::boolean, 'second quest claimed');
select pg_temp.check(not ((public.my_points() -> 'daily' ->> 'all')::boolean), 'no bonus until all three');
select pg_temp.check((public.claim_daily(current_setting('test.q3')) ->> 'claimed')::boolean, 'third quest claimed');
select pg_temp.check((public.my_points() -> 'daily' ->> 'all')::boolean, 'the all-three bonus paid itself');
select pg_temp.check(jsonb_array_length(public.my_points() -> 'daily' -> 'list') = 3, 'the app is told today’s three');
select pg_temp.check((select bool_and((x ->> 'claimed')::boolean and (x ->> 'have')::int = (x ->> 'need')::int) from jsonb_array_elements(public.my_points() -> 'daily' -> 'list') x), 'all shown as claimed and full');
select public.claim_daily(current_setting('test.q3'));
select pg_temp.reset();
select pg_temp.check(pg_temp.bounty('b2') - current_setting('test.b0')::int = 15, 'the day pays 3 + 3 + 3 + 6 = 15 bounty, and no more');
select pg_temp.check(pg_temp.bal('b2') = current_setting('test.pts')::int, 'daily quests create no spendable points');
select pg_temp.check((select public._act_bounty(pg_temp.uid('b2'))) = (select coalesce(sum(coalesce(base, delta)), 0) from public.points_ledger where user_id = pg_temp.uid('b2') and kind in ('checkin','streak','milestone','quest')), 'daily quests don’t count towards rank-up rewards');

-- ===== 5. binder milestones: once each, bounty only =====
select pg_temp.as_user('b4');
select pg_temp.check(pg_temp.fails($$select public.claim_binder_ms('bm_first')$$, 'Not done yet'), 'no binder yet');
select pg_temp.check(pg_temp.fails($$select public.claim_binder_ms('nope')$$, 'Unknown milestone'), 'unknown milestone');
select pg_temp.as_user('b1');
select pg_temp.reset(); select set_config('test.b1', pg_temp.bounty('b1')::text, false); select pg_temp.as_user('b1');
select pg_temp.check((public.claim_binder_ms('bm_first') ->> 'claimed')::boolean, 'first binder claimed');
select pg_temp.check(not (public.claim_binder_ms('bm_first') ->> 'claimed')::boolean, 'first binder pays once');
select pg_temp.check((public.claim_binder_ms('bm_style') ->> 'claimed')::boolean, 'a binder with its own look');
select pg_temp.check(pg_temp.fails($$select public.claim_binder_ms('bm_page')$$, 'Not done yet'), 'no full page yet');
update public.binders set slots = '["o:1","o:2","o:3",null,"o:4","o:5","o:6","o:7","o:8","o:9"]' where id = 'bind1';
select pg_temp.check((public.claim_binder_ms('bm_page') ->> 'claimed')::boolean, 'nine cards in a binder');
select pg_temp.check((select bool_and((x ->> 'claimed')::boolean) from jsonb_array_elements(public.my_points() -> 'bms') x), 'the app is told all three are claimed');
select pg_temp.reset();
select pg_temp.check(pg_temp.bounty('b1') - current_setting('test.b1')::int = 100, 'binder milestones pay 25 + 25 + 50 bounty');
select pg_temp.check(pg_temp.bal('b1') = 3300, 'binder milestones create no spendable points');

-- ===== 6. scans: no more than 12 cards for each scan the database metered today =====
select pg_temp.as_user('b4');
select pg_temp.check(public.log_scanned(60) = 0, 'no metered scans today: nothing counts');
select public.use_scan(); select public.use_scan();
select pg_temp.check(public.log_scanned(60) = 24, 'two metered scans: 24 cards at most');
select pg_temp.check(public.log_scanned(60) = 24, 'asking again adds nothing');
select pg_temp.reset();
update public.scan_usage set n = n + 20 where user_id = pg_temp.uid('b4');
select pg_temp.as_user('b4');
select public.log_scanned(60); select public.log_scanned(60); select public.log_scanned(60);
select pg_temp.check(public.log_scanned(60) = 120, 'the 120-a-day limit still holds');

-- ===== 7. the Day 7 crate: fixed order, skips what you own, then bounty =====
select pg_temp.as_user('b1');
select pg_temp.check(pg_temp.fails($$select public.claim_crate()$$, 'No crate waiting'), 'no streak bonus, no crate');
select pg_temp.reset();
insert into public.points_ledger (user_id, delta, kind, label, ref) values (pg_temp.uid('b1'), 50, 'streak', '7 days in a row', '2026-12-10');
select pg_temp.check((select public._crates_earned(pg_temp.uid('b1'))) = 0, 'streak bonuses before 15 Dec don’t count');
insert into public.points_ledger (user_id, delta, kind, label, ref) values (pg_temp.uid('b1'), 50, 'streak', '14 days in a row', pg_temp.t()::text);
select set_config('test.c1', pg_temp.bal('b1')::text, false);
select pg_temp.as_user('b1');
select pg_temp.check((public.my_points() -> 'crate' ->> 'waiting')::int = 1, 'one crate waiting');
-- b1 owns bs_gold, bh_bronze (bought) and bh_gold (gilded set): the first crate is the Compass crest
select pg_temp.check(public.claim_crate() ->> 'crate_item' = 'bc_compass', 'the crate skips looks already owned and gives the next in order');
select pg_temp.check(pg_temp.fails($$select public.claim_crate()$$, 'No crate waiting'), 'one streak bonus, one crate');
select pg_temp.reset();
select pg_temp.check(pg_temp.has('b1', 'bc_compass'), 'the look is unlocked');
select pg_temp.check(pg_temp.bal('b1') = current_setting('test.c1')::int, 'a crate costs and pays no points');
-- b4 owns every crate look: the crate pays bounty
insert into public.unlocks (user_id, id) select pg_temp.uid('b4'), unnest(public._crate_order());
insert into public.points_ledger (user_id, delta, kind, label, ref) values (pg_temp.uid('b4'), 50, 'streak', '7 days in a row', pg_temp.t()::text);
select set_config('test.b4', pg_temp.bounty('b4')::text, false);
select pg_temp.as_user('b4');
select pg_temp.check((public.claim_crate() ->> 'crate_bounty')::int = 50, 'every look owned: the crate pays bounty');
select pg_temp.reset();
select pg_temp.check(pg_temp.bounty('b4') - current_setting('test.b4')::int = 50, '50 bounty paid once');

-- ===== 8. history and what the app is told =====
select pg_temp.as_user('b1');
select pg_temp.check(jsonb_array_length(public.points_history(null, 100)) = (select count(*) from public.points_ledger where user_id = pg_temp.uid('b1')) + (select count(*) from public.bounty_log where user_id = pg_temp.uid('b1')), 'history has every points and bounty row');
select pg_temp.check(jsonb_array_length(public.points_history(null, 3)) = 3, 'a page is as long as asked');
select pg_temp.check((select count(distinct x ->> 'unit') from jsonb_array_elements(public.points_history(null, 100)) x) = 2, 'points and bounty are both in it');
select pg_temp.check(jsonb_array_length(public.points_history(now() - interval '1 day', 100)) = 0, 'older pages stop at the date given');
select pg_temp.check((public.my_points() ->> 'bind_v')::int = 1 and (public.my_points() ->> 'econ_v')::int = 1 and (public.my_points() ->> 'rank_v')::int = 1
  and public.my_points() ? 'voyage' and public.my_points() ? 'looks' and public.my_points() ? 'unlocks' and public.my_points() ? 'pts', 'my_points keeps everything the earlier files added');
select pg_temp.check((public.my_points() ->> 'pts')::int = current_setting('test.c1')::int, 'the balance the app is told matches the ledger');
select pg_temp.reset();
select 'ALL OK' as looks_quests;

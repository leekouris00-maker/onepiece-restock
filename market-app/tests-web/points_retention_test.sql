-- Local Postgres check of supabase/2026-12-15-points-retention.sql (15 Dec 2026).
-- Load shim.sql and every earlier file first (as for rank_rewards_test.sql), then run this file.
-- The streak-repair case needs a missed day 5 days back in this calendar month: run it on the 7th or later.
\set ON_ERROR_STOP 1
insert into auth.users (id, email, created_at) values
  ('00000000-0000-0000-0000-0000000000a1','free@x', now() - interval '60 days'),
  ('00000000-0000-0000-0000-0000000000a2','pro@x',  now() - interval '60 days'),
  ('00000000-0000-0000-0000-0000000000a3','safe@x', now() - interval '60 days'),
  ('00000000-0000-0000-0000-0000000000a4','broke@x', now() - interval '60 days'),
  ('00000000-0000-0000-0000-0000000000a5','sail@x', now() - interval '60 days'),
  ('00000000-0000-0000-0000-0000000000a6','back@x', now() - interval '60 days'),
  ('00000000-0000-0000-0000-0000000000a7','again@x', now() - interval '60 days');
delete from public.members where user_id::text like '00000000-0000-0000-0000-0000000000a_';
insert into public.members (user_id, source, until, status) values ('00000000-0000-0000-0000-0000000000a2','gift', now() + interval '30 days','gift');
insert into public.app_settings (key, value) values ('pro_link', '"https://buy.stripe.com/x"'), ('pro_live', 'true') on conflict (key) do update set value = excluded.value;
create function pg_temp.as_user(u text) returns void language sql as $$ select set_config('request.jwt.claim.sub', u, false), set_config('role', 'authenticated', false) $$;
create function pg_temp.reset() returns void language sql as $$ select set_config('role', 'postgres', false), set_config('request.jwt.claim.sub', '', false) $$;
create function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$ begin if not coalesce(ok, false) then raise exception 'CHECK FAILED: %', what; end if; end $$;
create function pg_temp.fails(q text, msg text) returns boolean language plpgsql as $$ begin execute q; return false; exception when others then return sqlerrm like '%' || msg || '%'; end $$;
create function pg_temp.bal(u text) returns integer language sql as $$ select coalesce(sum(delta), 0)::int from public.points_ledger where user_id = u::uuid $$;
select set_config('test.today', public._mel_today()::text, false);
create function pg_temp.t() returns date language sql as $$ select current_setting('test.today')::date $$;
insert into public.points_ledger (user_id, delta, kind, label)
select ('00000000-0000-0000-0000-0000000000a' || i)::uuid, 3000, 'adjust', 'test' from generate_series(1, 7) i;
-- a3: 4 days in a row, missed yesterday (the monthly freeze covers it)
insert into public.checkins (user_id, day) select '00000000-0000-0000-0000-0000000000a3', pg_temp.t() - i from generate_series(2, 5) i;
-- a4: missed 5 days back (uses the freeze) and yesterday (streak broken)
insert into public.checkins (user_id, day) select '00000000-0000-0000-0000-0000000000a4', pg_temp.t() - i from generate_series(2, 9) i where i <> 5;
-- a5: checked in on the first 7 days of this month
insert into public.checkins (user_id, day) select '00000000-0000-0000-0000-0000000000a5', date_trunc('month', pg_temp.t())::date + i from generate_series(0, 6) i;
-- a6 (free) and a2 (Pro): away 18 days, back 2 days ago and yesterday. a7: same, but had a welcome back 30 days before
insert into public.checkins (user_id, day) select u::uuid, pg_temp.t() - i
  from unnest(array['00000000-0000-0000-0000-0000000000a6','00000000-0000-0000-0000-0000000000a2','00000000-0000-0000-0000-0000000000a7']) u, unnest(array[20, 2, 1]) i;

\ir ../supabase/2026-12-15-points-retention.sql
\ir ../supabase/2026-12-15-points-retention.sql
insert into public.comebacks (user_id, day) values ('00000000-0000-0000-0000-0000000000a7', pg_temp.t() - 32);

-- flags, and nothing earlier lost
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.check(public.my_points() ->> 'econ_v' = '1' and public.my_points() ->> 'rank_v' = '1' and public.my_points() ->> 'set_v' = '2'
  and public.my_points() ->> 'looks' = '2' and (public.my_points() ->> 'pts')::int = 3000 and (public.my_points() ->> 'ppa')::int = 750, 'flags kept');
select pg_temp.check((public.my_points() ->> 'spent')::int = 0 and public.my_points() -> 'comeback' = 'null'::jsonb
  and (public.my_points() -> 'voyage' ->> 'knots')::int = 0, 'empty start');

-- +10 scans
select pg_temp.check((public.my_scans() ->> 'limit')::int = 30, 'limit 30');
select public.redeem('scans10'); select public.redeem('scans10');
select pg_temp.check((public.my_scans() ->> 'limit')::int = 50 and (public.my_scans() ->> 'extra')::int = 20 and (public.my_scans() ->> 'left')::int = 50, 'limit 50 after two');
select pg_temp.reset();
insert into public.scan_usage (user_id, month, n) values ('00000000-0000-0000-0000-0000000000a1', date_trunc('month', pg_temp.t())::date, 49)
  on conflict (user_id, month) do update set n = 49;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.check((public.use_scan() ->> 'ok')::boolean, 'scan 50 allowed');
select pg_temp.check(not (public.use_scan() ->> 'ok')::boolean, 'scan 51 refused');
-- +1 alert, five times
select public.redeem('alert1') from generate_series(1, 5);
select pg_temp.check(pg_temp.fails($$select public.redeem('alert1')$$, 'all 5 extra'), 'sixth alert refused');
select pg_temp.check((public.my_points() ->> 'alerts_extra')::int = 5, 'alerts_extra 5');
-- 24 hours of Pro
select public.redeem('pass1');
select pg_temp.check(pg_temp.fails($$select public.redeem('pass1')$$, 'already have Pro'), 'no second pass while Pro');
select pg_temp.check(pg_temp.fails($$select public.redeem('scans10')$$, 'unlimited scans'), 'no scans while Pro');
select pg_temp.check((public.my_points() ->> 'spent')::int = 300 + 750 + 200 and (public.my_points() ->> 'pts')::int = 3000 - 1250, 'spent 1250, refusals took nothing');
select pg_temp.check((public.my_points() ->> 'bounty')::int = 0 and (public.my_points() ->> 'act')::int = 0, 'spending adds no bounty');
select pg_temp.reset();
select pg_temp.check((select until between now() + interval '23 hours' and now() + interval '25 hours' and source = 'pass' from public.members where user_id = '00000000-0000-0000-0000-0000000000a1'), '24h pass');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
select pg_temp.check(pg_temp.fails($$select public.redeem('pass1')$$, 'already have Pro') and pg_temp.fails($$select public.redeem('scans10')$$, 'unlimited scans'), 'Pro member refused both');

-- streak repair
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select pg_temp.check((public.my_points() ->> 'streak')::int = 4, 'a3 streak 4 (freeze)');
select pg_temp.check(pg_temp.fails($$select public.redeem('repair')$$, 'Nothing to repair'), 'safe streak: refused');
select pg_temp.check((public.my_points() ->> 'pts')::int = 3000 and (public.my_points() ->> 'repairs')::int = 0, 'a3 kept points, no patched day');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a4');
select pg_temp.check((public.my_points() ->> 'streak')::int = 3, 'a4 streak 3 before');
select public.redeem('repair');
select pg_temp.check((public.my_points() ->> 'streak')::int = 8 and (public.my_points() ->> 'repairs')::int = 1 and (public.my_points() ->> 'pts')::int = 2800, 'a4 streak 8 after, 200 taken');
select pg_temp.check((public.my_points() ->> 'bounty')::int = 0, 'repair pays nothing');
select pg_temp.check(pg_temp.fails($$select public.redeem('repair')$$, 'Nothing to repair'), 'nothing left to repair');
select pg_temp.reset();
insert into public.checkins (user_id, day, patched) values ('00000000-0000-0000-0000-0000000000a3', pg_temp.t() - 1, true), ('00000000-0000-0000-0000-0000000000a3', pg_temp.t() - 6, true);
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select pg_temp.check(pg_temp.fails($$select public.redeem('repair')$$, 'Two streak repairs'), 'two a month');

-- voyage
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a5');
select pg_temp.check((public.my_points() -> 'voyage' ->> 'knots')::int = 7, '7 knots');
select public.claim_voyage(1); select public.claim_voyage(2); select public.claim_voyage(2);
select pg_temp.check(pg_temp.fails($$select public.claim_voyage(3)$$, 'Not that far yet') and pg_temp.fails($$select public.claim_voyage(9)$$, 'No stop like that'), 'stop 3 too far, stop 9 unknown');
select pg_temp.check((public.my_points() ->> 'bounty')::int = 75 and (public.my_points() ->> 'pts')::int = 3000 and (public.my_points() ->> 'act')::int = 0, 'bounty 75, no points, no activity bounty');
select pg_temp.check(public.my_points() -> 'voyage' -> 'got' @> '[1,2]'::jsonb and jsonb_array_length(public.my_points() -> 'voyage' -> 'got') = 2, 'got 1 and 2 once');
select pg_temp.reset();
insert into public.quest_claims (user_id, week, id) select '00000000-0000-0000-0000-0000000000a5', public._week_start(pg_temp.t()), 'q' || i from generate_series(1, 5) i;
insert into public.checkins (user_id, day, patched) values ('00000000-0000-0000-0000-0000000000a5', date_trunc('month', pg_temp.t())::date + 8, true);
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a5');
select pg_temp.check((public.my_points() -> 'voyage' ->> 'knots')::int = 12, '12 knots with weekly bounties; a repaired day does not count');
select public.claim_voyage(3);
select pg_temp.check((public.my_points() ->> 'bounty')::int = 175 and (public.my_points() -> 'voyage' ->> 'done')::int = 0, 'stop 3 paid');

-- welcome back
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a6');
select pg_temp.check((public.my_points() -> 'comeback' ->> 'days')::int = 2 and (public.my_points() -> 'comeback' ->> 'from')::date = pg_temp.t() - 2, 'back 2 days ago, 2 days in');
select pg_temp.check(pg_temp.fails($$select public.claim_comeback()$$, 'Check in on 3 days first'), 'needs 3 days');
select public.check_in();
select pg_temp.check((public.claim_comeback() ->> 'pro_days')::int = 3, '3 days of Pro');
select pg_temp.check((public.claim_comeback() ->> 'claimed')::boolean = false and (public.my_points() -> 'comeback' ->> 'claimed')::boolean, 'once');
select pg_temp.reset();
select pg_temp.check((select until between now() + interval '71 hours' and now() + interval '73 hours' from public.members where user_id = '00000000-0000-0000-0000-0000000000a6'), 'Pro for 3 days');
select pg_temp.check((select sum(delta) from public.bounty_log where user_id = '00000000-0000-0000-0000-0000000000a6') = 100, 'bounty 100');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
select public.check_in();
select pg_temp.check((public.claim_comeback() ->> 'pro_days')::int = 0, 'Pro member: bounty only');
select pg_temp.reset();
select pg_temp.check((select until > now() + interval '29 days' and source = 'gift' from public.members where user_id = '00000000-0000-0000-0000-0000000000a2'), 'membership untouched');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a7');
select pg_temp.check(public.my_points() -> 'comeback' = 'null'::jsonb and pg_temp.fails($$select public.claim_comeback()$$, 'No welcome-back'), 'not twice in 60 days');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select pg_temp.check(public.my_points() -> 'comeback' = 'null'::jsonb, 'no gap: none');

-- trade list shows points spent; the app cannot write the new tables
select pg_temp.reset();
insert into public.trade_lists (user_id, id, name, live, groups) values ('00000000-0000-0000-0000-0000000000a1', 'abcdefabc999', 'Shop', true, '{Binder}');
set role anon;
select pg_temp.check((public.get_trade_list('abcdefabc999') -> 'poster' ->> 'spent')::int = 1250 and public.get_trade_list('abcdefabc999') -> 'poster' ? 'bounty', 'trade list spent');
select pg_temp.check(public.get_trade_list('zzzzzzzzzzzz') is null, 'unknown list');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.check(pg_temp.fails($$insert into public.scan_extra (user_id, month, n) values (auth.uid(), current_date, 999)$$, 'permission denied')
  and pg_temp.fails($$insert into public.comebacks (user_id, day) values (auth.uid(), current_date)$$, 'permission denied')
  and pg_temp.fails($$select public._spent(auth.uid())$$, 'permission denied'), 'app cannot write or call helpers');
select pg_temp.reset();
select 'ALL OK' as result;

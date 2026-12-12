-- Local Postgres check of supabase/2026-12-12-points-economy.sql (12 Dec 2026).
-- Load shim.sql and every earlier file first (earn.sql before earn-rates.sql), then run this file: it sets up
-- balances, runs the update itself (twice) and checks the results. Any failed check stops with an error.
\set ON_ERROR_STOP 1
insert into auth.users (id, email, created_at) values
  ('00000000-0000-0000-0000-00000000000a','owner@x', now() - interval '60 days'),
  ('00000000-0000-0000-0000-00000000000b','free@x',  now() - interval '60 days'),
  ('00000000-0000-0000-0000-00000000000c','pro@x',   now() - interval '60 days'),
  ('00000000-0000-0000-0000-00000000000d','new@x',   now() - interval '2 days');
insert into public.owners (user_id) values ('00000000-0000-0000-0000-00000000000a');
delete from public.members;  -- the 7-day trial gives every new test account Pro
insert into public.members (user_id, source, until, status) values ('00000000-0000-0000-0000-00000000000c','gift', now() + interval '10 days','gift');
create function pg_temp.as_user(u text) returns void language sql as $$ select set_config('request.jwt.claim.sub', u, false), set_config('role', 'authenticated', false) $$;
create function pg_temp.reset() returns void language sql as $$ select set_config('role', 'postgres', false), set_config('request.jwt.claim.sub', '', false) $$;
create function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$ begin if not coalesce(ok, false) then raise exception 'CHECK FAILED: %', what; end if; end $$;

-- before the update: Pro on. Free earns 25% of a 400 milestone (100 points, bounty 400); Pro 150% of 1000 = 1500, then a 500-point swap waits
insert into public.app_settings (key, value) values ('pro_link', '"https://buy.stripe.com/x"'), ('pro_live', 'true') on conflict (key) do update set value = excluded.value;
insert into public.points_ledger (user_id, delta, kind, label, base) values
  ('00000000-0000-0000-0000-00000000000b', 400, 'milestone', 'old', 400),
  ('00000000-0000-0000-0000-00000000000c', 1000, 'milestone', 'old', 1000);
insert into public.redemptions (id, user_id, item, label, cost) values ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-00000000000c', 'c5', 'A$5 store credit', 500);
insert into public.points_ledger (user_id, delta, kind, label, ref) values ('00000000-0000-0000-0000-00000000000c', -500, 'redeem', 'Swapped', '00000000-0000-0000-0000-0000000000f1');
select pg_temp.check(public._bounty('00000000-0000-0000-0000-00000000000b') = 400, 'bounty before');

-- the update, twice (the top-up must only happen once)
\ir ../supabase/2026-12-12-points-economy.sql
\ir ../supabase/2026-12-12-points-economy.sql
select pg_temp.check(public._balance('00000000-0000-0000-0000-00000000000b') = 750, 'free 100 -> 750');
select pg_temp.reset();
insert into public.points_ledger (user_id, delta, kind, label) values ('00000000-0000-0000-0000-00000000000b', 7000, 'adjust', 'test');
select pg_temp.check(public._balance('00000000-0000-0000-0000-00000000000c') = 7500, 'pro 1000 -> 7500');
select pg_temp.check(public._bounty('00000000-0000-0000-0000-00000000000b') = 400, 'bounty unchanged');
select pg_temp.check((select cost from public.redemptions where id = '00000000-0000-0000-0000-0000000000f1') = 3750, 'waiting swap re-priced');
select pg_temp.check((select count(*) from public.points_ledger where ref = 'rate-750') = 2, 'one top-up each');
-- before 11 Jan 2027 the old shop rules still apply: a free account can swap a pack, posted free
update public.app_settings set value = '"2099-01-01"' where key = 'shop_rules_from';
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select pg_temp.check(not (public.my_points()->>'rules')::boolean, 'old rules until the notice ends');
select public.redeem('pack', 'post');
select pg_temp.check((select fee from public.redemptions where item = 'pack' and user_id = '00000000-0000-0000-0000-00000000000b') = 0, 'old rules: free posting');
select pg_temp.reset();
-- from here on: the new rules
update public.app_settings set value = '"2026-01-01"' where key = 'shop_rules_from';
select pg_temp.check((select cost from public.shop_items where id = 'c5') = 3750 and (select min_order from public.shop_items where id = 'c5') = 40, 'c5 price');

-- undoing the old swap gives back the new amount
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select public.cancel_redemption('00000000-0000-0000-0000-0000000000f1');
select pg_temp.check((public.my_points()->>'pts')::int = 11250, 'refund at new rate');
select pg_temp.check((public.my_points()->>'ppa')::int = 750, 'ppa');

-- free account: store discount is Pro-only; digital rewards work at once; once-only
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$ begin perform public.redeem('c5'); raise exception 'should fail'; exception when others then if sqlerrm not like '%Pro members%' then raise; end if; end $$;
select pg_temp.check(public.redeem('frame_sail') ? 'redemption', 'frame unlock');
select pg_temp.check((public.my_points()->'unlocks') @> '["frame_sail"]', 'unlocks listed');
do $$ begin perform public.redeem('frame_sail'); raise exception 'should fail'; exception when others then if sqlerrm not like '%already have%' then raise; end if; end $$;
select pg_temp.check((select status from public.redemptions where item = 'frame_sail') = 'sent', 'digital = sent');
do $$ begin perform public.cancel_redemption((select id from public.redemptions where item = 'frame_sail')); raise exception 'should fail'; exception when others then if sqlerrm not like '%already been%' then raise; end if; end $$;
-- 7 days of Pro, once
select public.redeem('pass7');
select pg_temp.check((select source from public.members where user_id = '00000000-0000-0000-0000-00000000000b') = 'pass', 'pass member');
select pg_temp.check(public._has_pro('00000000-0000-0000-0000-00000000000b'), 'pass = pro');
-- poster: frame must be unlocked; item must be owned
select public.set_poster(null, 'sail');
do $$ begin perform public.set_poster(null, 'navy'); raise exception 'should fail'; exception when others then if sqlerrm not like 'Unlock that frame%' then raise; end if; end $$;
do $$ begin perform public.set_poster('nope', null); raise exception 'should fail'; exception when others then if sqlerrm not like '%isn’t in your collection%' then raise; end if; end $$;
select pg_temp.check(public.my_points()->'poster'->>'frame' = 'sail', 'poster frame saved');

-- Pro member: physical with options
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
do $$ begin perform public.redeem('pack', 'post'); raise exception 'should fail'; exception when others then if sqlerrm not like '%only comes with a store order over A$50%' then raise; end if; end $$;
select public.redeem('pack', 'order');
select pg_temp.check((select terms from public.redemptions where item = 'pack' and user_id = '00000000-0000-0000-0000-00000000000c') = 'Comes with your next paid store order over A$50.00', 'pack terms');
select public.redeem('c5');
select pg_temp.check((select terms from public.redemptions where item = 'c5' and status = 'requested') like 'A$5 off a store order of A$40 or more%', 'voucher terms');
-- new account: digital fine, physical waits 30 days
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
do $$ begin perform public.redeem('alerts5'); raise exception 'should fail'; exception when others then if sqlerrm not like 'Not enough points%' then raise; end if; end $$;
select pg_temp.reset();
insert into public.points_ledger (user_id, delta, kind, label) values ('00000000-0000-0000-0000-00000000000d', 30000, 'adjust', 'test');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
select public.redeem('alerts5');
do $$ begin perform public.redeem('pack3', 'post'); raise exception 'should fail'; exception when others then if sqlerrm not like 'Swaps open 30 days%' then raise; end if; end $$;

-- Pro Vault: free account earns 25%, Pro 150%; this month's check-in of base 10 → earned 3, missed 12
select pg_temp.reset();
delete from public.members where user_id = '00000000-0000-0000-0000-00000000000b';
insert into public.points_ledger (user_id, delta, kind, label) values ('00000000-0000-0000-0000-00000000000b', 10, 'checkin', 'Daily check-in');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select pg_temp.check((public.my_points()->'month'->>'missed')::int >= 12, 'missed counted');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select pg_temp.check((public.my_points()->'month'->>'missed')::int = 0, 'pro misses nothing');
-- owner can't set the rate from the app
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
do $$ begin perform public.owner_set_setting('points_per_aud', '500'); raise exception 'should fail'; exception when others then if sqlerrm not like '%database update%' then raise; end if; end $$;
select public.owner_set_setting('post_link', '"https://buy.stripe.com/post"');
select pg_temp.reset();
select 'ALL POINTS ECONOMY CHECKS PASSED';

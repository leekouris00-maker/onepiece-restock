\set ON_ERROR_STOP 1
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000a','owner@x'),('00000000-0000-0000-0000-00000000000b','free@x'),('00000000-0000-0000-0000-00000000000c','pro@x');
insert into public.owners (user_id) values ('00000000-0000-0000-0000-00000000000a');
insert into public.members (user_id, source, until, status) values ('00000000-0000-0000-0000-00000000000c','gift', now() + interval '10 days','gift');
create function pg_temp.as_user(u text) returns void language sql as $$ select set_config('request.jwt.claim.sub', u, false), set_config('role', 'authenticated', false) $$;
create function pg_temp.reset() returns void language sql as $$ select set_config('role', 'postgres', false), set_config('request.jwt.claim.sub', '', false) $$;

-- Pro off: free account unlimited
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select 'off', public.use_scan()->>'ok' ok, public.my_scans()->>'unlimited' unl, public.my_scans()->>'used' used;
-- owner switches Pro on (needs pro_link) and sets 3 free scans
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select public.owner_set_setting('pro_link', '"https://buy.stripe.com/x"');
select public.owner_set_setting('pro_link_year', '"https://buy.stripe.com/y"');
select public.owner_set_setting('pro_price_year', '"A$59.99 a year"');
select public.owner_set_setting('pro_live', 'true');
select public.owner_set_setting('scan_free', '3');
do $$ begin perform public.owner_set_setting('scan_free', '"lots"'); raise exception 'should fail'; exception when others then if sqlerrm not like 'Free scans%' then raise; end if; end $$;
do $$ begin perform public.owner_set_setting('pro_link_year', '"http://x"'); raise exception 'should fail'; exception when others then if sqlerrm not like 'Paste a link%' then raise; end if; end $$;
select 'owner', public.use_scan()->>'ok', public.use_scan()->>'unlimited';
-- free: 1 used already (while off) -> 2 more then refused
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select 'free', (public.my_scans())->>'left' as left_before;
select 'free', public.use_scan()->>'ok', public.use_scan()->>'ok', public.use_scan()->>'ok' as third, (public.my_scans())->>'left' left_after, (public.my_scans())->>'resets' resets;
-- member unlimited
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select 'pro', count(*) filter (where (r->>'ok')::boolean) from (select public.use_scan() r from generate_series(1,10)) x;
-- free account can't touch the table or change settings
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$ begin perform * from public.scan_usage; raise exception 'should fail'; exception when insufficient_privilege then null; end $$;
do $$ begin perform public.owner_set_setting('scan_free', '100'); raise exception 'should fail'; exception when others then if sqlerrm not like 'Only the owner%' then raise; end if; end $$;
do $$ begin perform public._scan_free(); raise exception 'should fail'; exception when insufficient_privilege then null; end $$;
-- last month's use doesn't count
select pg_temp.reset();
update public.scan_usage set month = (month - interval '1 month')::date where user_id = '00000000-0000-0000-0000-00000000000b';
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select 'new month', public.use_scan()->>'ok', (public.my_scans())->>'left';
-- anon refused
select pg_temp.reset(); set role anon;
do $$ begin perform public.use_scan(); raise exception 'should fail'; exception when insufficient_privilege then null; end $$;
reset role;
-- account deleted: rows go
delete from auth.users where id = '00000000-0000-0000-0000-00000000000b';
select 'after delete', count(*) from public.scan_usage where user_id = '00000000-0000-0000-0000-00000000000b';

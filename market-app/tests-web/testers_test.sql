-- Local Postgres 16 check of supabase/2026-12-17-testers.sql (17 Dec 2026). Load tests-web/shim.sql first, run from the repo root.
-- owners, members, _is_owner, _me_owner and _has_pro are stand-ins here; the real ones are in 2026-11-25-rewards.sql and 2026-11-29-earn.sql.
\set ON_ERROR_STOP 1
create table public.owners (user_id uuid primary key);
create table public.members (user_id uuid primary key, until timestamptz);
create function public._is_owner(uid uuid) returns boolean language sql stable set search_path = '' as $$ select exists (select 1 from public.owners where user_id = uid) $$;
create function public._me_owner() returns boolean language sql stable security definer set search_path = '' as $$ select auth.uid() is not null and public._is_owner(auth.uid()) $$;
create function public._has_pro(uid uuid) returns boolean language sql stable security definer set search_path = '' as $$ select exists (select 1 from public.members m where m.user_id = uid and m.until > now()) $$;
\i market-app/supabase/2026-12-16-deal-checks.sql
\i market-app/supabase/2026-12-17-testers.sql
\i market-app/supabase/2026-12-17-testers.sql
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000a','owner@x'),('00000000-0000-0000-0000-00000000000b','free@x'),('00000000-0000-0000-0000-00000000000c','Pro@X'),('00000000-0000-0000-0000-00000000000d','pro2@x');
insert into public.owners values ('00000000-0000-0000-0000-00000000000a');
insert into public.members values ('00000000-0000-0000-0000-00000000000c', now() + interval '10 days'), ('00000000-0000-0000-0000-00000000000d', now() + interval '10 days');
create function pg_temp.as_user(u text) returns void language sql as $$ select set_config('request.jwt.claim.sub', u, false), set_config('role', 'authenticated', false) $$;
create function pg_temp.reset() returns void language sql as $$ select set_config('role', 'postgres', false), set_config('request.jwt.claim.sub', '', false) $$;
create function pg_temp.is(got jsonb, want jsonb, what text) returns text language plpgsql as $$ begin if got is distinct from want then raise exception '% : got % want %', what, got, want; end if; return 'ok ' || what; end $$;

-- a Pro member who isn't a tester: not a tester, no checks
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select pg_temp.is(to_jsonb(public.am_tester()), 'false', 'Pro member is not a tester');
select pg_temp.is(public.deal_check_start('ebay', '123'), '{"ok":false,"why":"beta"}', 'Pro member refused: beta');
do $$ begin perform public.owner_testers(); raise exception 'member listing testers should fail'; exception when raise_exception then if sqlerrm <> 'Only the owner can do this' then raise; end if; end $$;
do $$ begin perform public.owner_set_tester('pro@x', true); raise exception 'member adding a tester should fail'; exception when raise_exception then if sqlerrm <> 'Only the owner can do this' then raise; end if; end $$;
do $$ begin perform public._is_tester('00000000-0000-0000-0000-00000000000c'); raise exception 'calling _is_tester directly should fail'; exception when insufficient_privilege then null; end $$;
do $$ begin perform 1 from public.testers; raise exception 'reading testers directly should fail'; exception when insufficient_privilege then null; end $$;
do $$ begin insert into public.testers (user_id) values ('00000000-0000-0000-0000-00000000000c'); raise exception 'adding yourself should fail'; exception when insufficient_privilege then null; end $$;

-- the owner: always a tester, can add and remove
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.is(to_jsonb(public.am_tester()), 'true', 'owner is a tester');
select pg_temp.is(public.deal_check_start('ebay', '1') - 'id', '{"ok":true,"left":29}', 'owner can check');
select pg_temp.is(public.owner_testers(), '[]', 'no testers yet');
select pg_temp.is(public.owner_set_tester('nobody@x', true), '{"ok":false,"why":"noaccount"}', 'unknown email');
select pg_temp.is(public.owner_set_tester('  PRO@x ', true), '{"ok":true,"email":"Pro@X","on":true}', 'added, any capitals and spaces');
select pg_temp.is(public.owner_set_tester('pro@x', true), '{"ok":true,"email":"Pro@X","on":true}', 'adding twice is fine');
select pg_temp.is(public.owner_set_tester('free@x', true), '{"ok":true,"email":"free@x","on":true}', 'a free account can be a tester');
select pg_temp.is(to_jsonb(jsonb_array_length(public.owner_testers())), '2', 'two testers listed');
select pg_temp.is((select jsonb_agg(x - 'added' order by x->>'email') from jsonb_array_elements(public.owner_testers()) x), '[{"email":"Pro@X","member":true},{"email":"free@x","member":false}]', 'list has email and Pro');

-- testers: Pro or not
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select pg_temp.is(to_jsonb(public.am_tester()), 'true', 'Pro tester');
select pg_temp.is(public.deal_check_start('ebay', '2') - 'id', '{"ok":true,"left":29}', 'Pro tester can check');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select pg_temp.is(to_jsonb(public.am_tester()), 'true', 'free tester');
select pg_temp.is(public.deal_check_start('text', 'x') - 'id', '{"ok":true,"left":29}', 'free tester can check');
select count(public.deal_check_start('text', 'x')) from generate_series(1, 29);
select pg_temp.is(public.deal_check_start('text', 'one more'), '{"ok":false,"why":"limit"}', '31st in a day refused');
-- another Pro member, never added
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
select pg_temp.is(to_jsonb(public.am_tester()), 'false', 'other Pro member still not a tester');

-- taken off again
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.is(public.owner_set_tester('pro@x', false), '{"ok":true,"email":"Pro@X","on":false}', 'removed');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select pg_temp.is(to_jsonb(public.am_tester()), 'false', 'no longer a tester');
select pg_temp.is(public.deal_check_start('ebay', '3'), '{"ok":false,"why":"beta"}', 'refused again');
-- deleting the account takes the tester row with it
select pg_temp.reset();
delete from auth.users where email = 'free@x';
select pg_temp.is(to_jsonb((select count(*) from public.testers)), '0', 'tester row goes with the account');
select set_config('role','anon',false);
do $$ begin perform public.am_tester(); raise exception 'anon should fail'; exception when insufficient_privilege then null; end $$;
select set_config('role','postgres',false);
select 'ALL OK';

-- Local Postgres 16 check of supabase/2026-12-16-deal-checks.sql (16 Dec 2026). Load tests-web/shim.sql first, run from the repo root.
-- _has_pro is a stand-in here (members with a date in the future); the real one is in 2026-11-29-earn.sql.
\set ON_ERROR_STOP 1
create table public.members (user_id uuid primary key, until timestamptz);
create function public._has_pro(uid uuid) returns boolean language sql stable as $$ select exists (select 1 from public.members m where m.user_id = uid and m.until > now()) $$;
\i market-app/supabase/2026-12-16-deal-checks.sql
\i market-app/supabase/2026-12-16-deal-checks.sql
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000b','free@x'),('00000000-0000-0000-0000-00000000000c','pro@x'),('00000000-0000-0000-0000-00000000000d','pro2@x');
insert into public.members values ('00000000-0000-0000-0000-00000000000c', now() + interval '10 days'), ('00000000-0000-0000-0000-00000000000d', now() + interval '10 days');
create function pg_temp.as_user(u text) returns void language sql as $$ select set_config('request.jwt.claim.sub', u, false), set_config('role', 'authenticated', false) $$;
create function pg_temp.reset() returns void language sql as $$ select set_config('role', 'postgres', false), set_config('request.jwt.claim.sub', '', false) $$;
create function pg_temp.is(got jsonb, want jsonb, what text) returns text language plpgsql as $$ begin if got is distinct from want then raise exception '% : got % want %', what, got, want; end if; return 'ok ' || what; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select pg_temp.is(public.deal_check_start('ebay', '123'), '{"ok":false,"why":"pro"}', 'free account refused');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select pg_temp.is(public.deal_check_start('ebay', '137984628284') - 'id', '{"ok":true,"left":29}', 'first check');
select public.deal_check_save((select max(id) from public.deal_checks), 'ja|OP12-031|tournament', 'good', 39.99, 54.44);
select pg_temp.is(to_jsonb((select row(card, verdict, total, value)::text from public.deal_checks)), '"(ja|OP12-031|tournament,good,39.99,54.44)"', 'result kept');
do $$ begin perform public.deal_check_save(1, 'x', 'great', 1, 1); raise exception 'bad verdict should fail'; exception when raise_exception then if sqlerrm <> 'Unknown verdict' then raise; end if; end $$;
do $$ begin perform public.deal_check_start('web', 'x'); raise exception 'bad kind should fail'; exception when raise_exception then if sqlerrm <> 'Unknown kind of check' then raise; end if; end $$;
do $$ begin insert into public.deal_checks (user_id, src) values ('00000000-0000-0000-0000-00000000000c', 'text'); raise exception 'direct insert should fail'; exception when insufficient_privilege then null; end $$;
do $$ begin update public.deal_checks set verdict = 'good'; raise exception 'direct update should fail'; exception when insufficient_privilege then null; end $$;
select count(public.deal_check_start('text', repeat('x', 500))) from generate_series(1, 29);
select pg_temp.is(public.deal_check_start('text', 'one more'), '{"ok":false,"why":"limit"}', '31st in a day refused');
select pg_temp.is(to_jsonb((select count(*) from public.deal_checks)), '30', 'sees own 30');
select pg_temp.is(to_jsonb((select max(char_length(listing)) from public.deal_checks)), '200', 'long text cut to 200');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
select pg_temp.is(to_jsonb((select count(*) from public.deal_checks)), '0', 'another member sees none');
select public.deal_check_save((select min(id) from public.deal_checks), 'x', 'over', 1, 1);
select pg_temp.reset();
select pg_temp.is(to_jsonb((select verdict from public.deal_checks order by id limit 1)), '"good"', 'another member cannot change it');
update public.deal_checks set at = now() - interval '2 days' where user_id = '00000000-0000-0000-0000-00000000000c';
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select pg_temp.is(public.deal_check_start('ebay', '1') - 'id', '{"ok":true,"left":29}', 'next day: allowed again');
select public.deal_check_save((select min(id) from public.deal_checks), 'x', 'over', 1, 1);
select pg_temp.reset();
select pg_temp.is(to_jsonb((select verdict from public.deal_checks order by id limit 1)), '"good"', 'an old check cannot be rewritten');
select set_config('role','anon',false);
do $$ begin perform public.deal_check_start('ebay', '1'); raise exception 'anon should fail'; exception when insufficient_privilege then null; end $$;
select set_config('role','postgres',false);
select 'ALL OK';

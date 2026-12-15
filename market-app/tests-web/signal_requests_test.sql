-- Local Postgres 16 check of supabase/2026-12-15b-signal-requests.sql (15 Dec 2026). Load tests-web/shim.sql first, run from the repo root.
-- _has_pro is a stand-in here (members with a date in the future); the real one is in 2026-11-29-earn.sql.
\set ON_ERROR_STOP 1
create table public.members (user_id uuid primary key, until timestamptz);
create function public._has_pro(uid uuid) returns boolean language sql stable as $$ select exists (select 1 from public.members m where m.user_id = uid and m.until > now()) $$;
\i market-app/supabase/2026-12-15b-signal-requests.sql
\i market-app/supabase/2026-12-15b-signal-requests.sql
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000b','free@x'),('00000000-0000-0000-0000-00000000000c','pro@x'),('00000000-0000-0000-0000-00000000000d','pro2@x');
insert into public.members values ('00000000-0000-0000-0000-00000000000c', now() + interval '10 days'), ('00000000-0000-0000-0000-00000000000d', now() + interval '10 days');
create function pg_temp.as_user(u text) returns void language sql as $$ select set_config('request.jwt.claim.sub', u, false), set_config('role', 'authenticated', false) $$;
create function pg_temp.reset() returns void language sql as $$ select set_config('role', 'postgres', false), set_config('request.jwt.claim.sub', '', false) $$;
create function pg_temp.is(got jsonb, want jsonb, what text) returns text language plpgsql as $$ begin if got is distinct from want then raise exception '% : got % want %', what, got, want; end if; return 'ok ' || what; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select pg_temp.is(public.request_signals('t:1'), '{"ok":false,"why":"pro"}', 'free account refused');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select pg_temp.is(public.request_signals('j:OP01-001'), '{"ok":false,"why":"card"}', 'only English catalogue keys');
select pg_temp.is(public.request_signals('t:1'), '{"ok":true,"left":4}', 'first request');
select pg_temp.is(public.request_signals('t:1'), '{"ok":true,"left":4}', 'same card again costs nothing');
select public.request_signals('t:2'), public.request_signals('t:3'), public.request_signals('t:4');
select pg_temp.is(public.request_signals('t:5'), '{"ok":true,"left":0}', 'fifth');
select pg_temp.is(public.request_signals('t:6'), '{"ok":false,"why":"limit"}', 'sixth refused');
select pg_temp.is(to_jsonb((select count(*) from public.signal_requests)), '5', 'sees only own rows (5)');
do $$ begin insert into public.signal_requests (user_id, card) values ('00000000-0000-0000-0000-00000000000c', 't:99'); raise exception 'direct insert should fail'; exception when insufficient_privilege then null; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
select pg_temp.is(to_jsonb((select count(*) from public.signal_requests)), '0', 'another member sees none');
select pg_temp.is(public.request_signals('t:1'), '{"ok":true,"left":4}', 'another member has their own 5');
select pg_temp.reset();
update public.signal_requests set at = now() - interval '2 days' where user_id = '00000000-0000-0000-0000-00000000000c';
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select pg_temp.is(public.request_signals('t:6'), '{"ok":true,"left":4}', 'next day: allowed again');
select pg_temp.reset();
update public.signal_requests set at = now() - interval '31 days' where card = 't:2';
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select pg_temp.is(public.request_signals('t:2'), '{"ok":true,"left":3}', 'after 30 days a card can be asked for again');
select pg_temp.reset();
select pg_temp.is(to_jsonb((select at > now() - interval '1 minute' from public.signal_requests where card = 't:2')), 'true', 'its date is renewed');
select set_config('role','anon',false);
do $$ begin perform public.request_signals('t:1'); raise exception 'anon should fail'; exception when insufficient_privilege then null; end $$;

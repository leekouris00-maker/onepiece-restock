-- Local Postgres check of supabase/2026-12-12c-pick-reviews.sql (after shim.sql; owners/_is_owner as in 2026-11-25-rewards.sql).
\set ON_ERROR_STOP 1
create table if not exists public.owners (user_id uuid primary key, created_at timestamptz not null default now());
create or replace function public._is_owner(uid uuid) returns boolean language sql stable security definer set search_path = '' as
  $$ select exists (select 1 from public.owners where user_id = uid) $$;
create or replace function public._gh_dispatch(wf text) returns bigint language plpgsql security definer set search_path = '' as
  $$ begin raise exception 'no vault here'; end $$;
\i supabase/2026-12-12c-pick-reviews.sql
\i supabase/2026-12-12c-pick-reviews.sql
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1','owner@x'),('00000000-0000-0000-0000-0000000000b1','b@x');
insert into public.owners (user_id) values ('00000000-0000-0000-0000-0000000000a1');
create function pg_temp.as_user(u text) returns void language sql as $$ select set_config('request.jwt.claim.sub', u, false), set_config('role', 'authenticated', false) $$;
create function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$ begin if not ok then raise exception 'FAIL: %', what; end if; raise notice 'ok: %', what; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
do $$ begin perform public.review_pick('v1|1|0', 'approved'); raise exception 'FAIL: non-owner could review'; exception when others then
  if sqlerrm like 'FAIL%' then raise; end if; raise notice 'ok: non-owner refused (%)', sqlerrm; end $$;
select pg_temp.check((select count(*) from public.pick_reviews) = 0, 'non-owner sees no reviews');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.check(public.review_pick('v1|1|0', 'approved', 'shopA', 't:1', 'Shanks', 95), 'owner approves (no GitHub token: still saved)');
select pg_temp.check(public.review_pick('v1|2|0', 'rejected', 'shopB'), 'owner rejects');
select pg_temp.check(public.review_pick('v1|1|0', 'rejected', null), 'owner changes their mind');
select pg_temp.check((select decision || ':' || seller from public.pick_reviews where listing_id = 'v1|1|0') = 'rejected:shopA', 'seller kept when not given again');
select pg_temp.check((select count(*) from public.pick_reviews) = 2, 'owner reads reviews');
do $$ begin perform public.review_pick('v1|3|0', 'maybe'); raise exception 'FAIL: odd decision saved'; exception when others then
  if sqlerrm like 'FAIL%' then raise; end if; raise notice 'ok: odd decision refused'; end $$;
reset role;

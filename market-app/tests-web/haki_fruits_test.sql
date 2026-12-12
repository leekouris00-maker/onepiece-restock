-- Local Postgres check of supabase/2026-12-12e-haki-devil-fruits.sql (12 Dec 2026).
-- Load shim.sql and every earlier file first (as for poster_looks_test.sql), then run this file.
\set ON_ERROR_STOP 1
insert into auth.users (id, email, created_at) values
  ('00000000-0000-0000-0000-0000000000b2','free2@x', now() - interval '60 days'),
  ('00000000-0000-0000-0000-0000000000c2','pro2@x',  now() - interval '60 days');
delete from public.members;
insert into public.members (user_id, source, until, status) values ('00000000-0000-0000-0000-0000000000c2','gift', now() + interval '30 days','gift');
insert into public.app_settings (key, value) values ('pro_link', '"https://buy.stripe.com/x"'), ('pro_live', 'true') on conflict (key) do update set value = excluded.value;
create function pg_temp.as_user(u text) returns void language sql as $$ select set_config('request.jwt.claim.sub', u, false), set_config('role', 'authenticated', false) $$;
create function pg_temp.reset() returns void language sql as $$ select set_config('role', 'postgres', false), set_config('request.jwt.claim.sub', '', false) $$;
create function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$ begin if not coalesce(ok, false) then raise exception 'CHECK FAILED: %', what; end if; end $$;
create function pg_temp.fails(q text, msg text) returns boolean language plpgsql as $$ begin execute q; return false; exception when others then return sqlerrm like '%' || msg || '%'; end $$;
insert into public.points_ledger (user_id, delta, kind, label) values
  ('00000000-0000-0000-0000-0000000000b2', 20000, 'adjust', 'test'), ('00000000-0000-0000-0000-0000000000c2', 40000, 'adjust', 'test');

\ir ../supabase/2026-12-12d-poster-looks.sql
-- before 12e: no Haki slot yet
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b2');
select pg_temp.check(public.my_points() ->> 'looks' = '1', 'looks 1 before 12e');
select pg_temp.check(pg_temp.fails($$select public.set_poster_look('haki', 'observe')$$, 'Unknown poster slot'), 'no haki slot before 12e');
select pg_temp.reset();

\ir ../supabase/2026-12-12e-haki-devil-fruits.sql
\ir ../supabase/2026-12-12e-haki-devil-fruits.sql
select pg_temp.check((select count(*) from public.shop_items where tier in ('haki','fruit')) = 12, '12 new looks incl. bonuses');
select pg_temp.check((select count(*) from public.shop_items where tier is not null) = 33, '33 looks in all');
select pg_temp.check((select cost from public.shop_items where id = 'fx_embers') = 2500, 'old prices unchanged');

-- free account: Haki is for everyone; Devil Fruits are Pro
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b2');
select pg_temp.check(public.my_points() ->> 'looks' = '2', 'looks flag 2');
select pg_temp.check(pg_temp.fails($$select public.redeem('fx_flame')$$, 'for Pro members'), 'Devil Fruits are Pro only');
select pg_temp.check(pg_temp.fails($$select public.set_poster_look('haki', 'observe')$$, 'Unlock that look'), 'locked haki refused');
select pg_temp.check(pg_temp.fails($$select public.redeem('bonus_haki')$$, 'isn’t available'), 'haki bonus cannot be bought');
select public.redeem(x) from unnest(array['haki_observe','haki_armament']) x;
select pg_temp.check(not exists (select 1 from public.unlocks where user_id = '00000000-0000-0000-0000-0000000000b2' and id = 'bonus_haki'), 'no bonus yet');
select pg_temp.check(public.redeem('haki_conqueror') ->> 'bonus' = 'bonus_haki', 'bonus with the last Haki');
select pg_temp.check((public.my_points() ->> 'pts')::int = 20000 - 8400, 'Haki costs 8,400');
select pg_temp.check(public.set_poster_look('haki', 'all') -> 'style' ->> 'haki' = 'all', 'All Three Haki usable');
select pg_temp.check(public.set_poster_look('haki', null) -> 'style' ? 'haki' = false, 'haki back to none');
select pg_temp.check(public.set_poster_look('haki', 'conqueror') -> 'style' ->> 'haki' = 'conqueror', 'one haki on');
select pg_temp.check(pg_temp.fails($$select public.set_poster_look('fx', 'flame')$$, 'Unlock that look'), 'locked fruit refused');
select pg_temp.reset();

-- Pro: every Devil Fruit, the pin bonus, and a fruit with a Haki at once
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c2');
select public.redeem(x) from unnest(array['fx_flame','fx_ice','fx_thunder','fx_quake','fx_magma','fx_light']) x;
select pg_temp.check(public.redeem('fx_dark') ->> 'bonus' = 'bonus_fruit', 'Devil Fruit bonus');
select pg_temp.check((public.my_points() ->> 'pts')::int = 40000 - 22000, 'Devil Fruits cost 22,000');
select pg_temp.check(public.set_poster_look('pin', 'fruit') -> 'style' ->> 'pin' = 'fruit', 'fruit pin usable');
select pg_temp.check(public.set_poster_look('fx', 'magma') -> 'style' ->> 'fx' = 'magma', 'fruit on');
select public.redeem('haki_observe');
select pg_temp.check(public.set_poster_look('haki', 'observe') -> 'style' = '{"fx": "magma", "pin": "fruit", "haki": "observe"}'::jsonb, 'fruit and haki together');
select pg_temp.check(pg_temp.fails($$select public.redeem('fx_flame')$$, 'already have'), 'once each');
-- Pro ends: fruits stay yours
select pg_temp.reset(); update public.members set until = now() - interval '1 day'; select pg_temp.as_user('00000000-0000-0000-0000-0000000000c2');
select pg_temp.check(public.set_poster_look('fx', 'dark') -> 'style' ->> 'fx' = 'dark', 'kept after Pro ends');
select pg_temp.reset();
\echo 'haki and devil fruits: all checks passed'

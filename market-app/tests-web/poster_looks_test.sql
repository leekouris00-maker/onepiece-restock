-- Local Postgres check of supabase/2026-12-12d-poster-looks.sql (12 Dec 2026).
-- Load shim.sql and every earlier file first (earn.sql before earn-rates.sql), then run this file.
\set ON_ERROR_STOP 1
insert into auth.users (id, email, created_at) values
  ('00000000-0000-0000-0000-0000000000b1','free@x', now() - interval '60 days'),
  ('00000000-0000-0000-0000-0000000000c1','pro@x',  now() - interval '60 days'),
  ('00000000-0000-0000-0000-0000000000d1','new@x',  now() - interval '1 day');
delete from public.members;
insert into public.members (user_id, source, until, status) values ('00000000-0000-0000-0000-0000000000c1','gift', now() + interval '30 days','gift');
insert into public.app_settings (key, value) values ('pro_link', '"https://buy.stripe.com/x"'), ('pro_live', 'true') on conflict (key) do update set value = excluded.value;
create function pg_temp.as_user(u text) returns void language sql as $$ select set_config('request.jwt.claim.sub', u, false), set_config('role', 'authenticated', false) $$;
create function pg_temp.reset() returns void language sql as $$ select set_config('role', 'postgres', false), set_config('request.jwt.claim.sub', '', false) $$;
create function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$ begin if not coalesce(ok, false) then raise exception 'CHECK FAILED: %', what; end if; end $$;
create function pg_temp.fails(q text, msg text) returns boolean language plpgsql as $$ begin execute q; return false; exception when others then return sqlerrm like '%' || msg || '%'; end $$;
insert into public.points_ledger (user_id, delta, kind, label) values
  ('00000000-0000-0000-0000-0000000000b1', 20000, 'adjust', 'test'), ('00000000-0000-0000-0000-0000000000c1', 40000, 'adjust', 'test'),
  ('00000000-0000-0000-0000-0000000000d1', 1000, 'adjust', 'test');

\ir ../supabase/2026-12-12d-poster-looks.sql
\ir ../supabase/2026-12-12d-poster-looks.sql
select pg_temp.check((select count(*) from public.shop_items where tier is not null) = 21, '21 looks incl. bonuses');
select pg_temp.check((select cost from public.shop_items where id = 'frame_sail') = 150, 'old prices unchanged');

-- a brand-new account can unlock looks straight away
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
select pg_temp.check((public.redeem('pin_wax') ->> 'pts')::int = 750, 'new account buys wax seal');
select pg_temp.check(pg_temp.fails($$select public.redeem('bonus_east')$$, 'isn’t available'), 'bonus cannot be bought');

-- free account: East Blue, then the bonus arrives with the last one
select pg_temp.reset(); select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select pg_temp.check(pg_temp.fails($$select public.redeem('fx_embers')$$, 'for Pro members'), 'New World is Pro only');
select pg_temp.check(pg_temp.fails($$select public.set_poster_look('paper', 'salt')$$, 'Unlock that look'), 'locked look refused');
select public.redeem(x) from unnest(array['frame_sail','frame_navy','holo','pin_wax','stamp_doa']) x;
select pg_temp.check(not exists (select 1 from public.unlocks where user_id = '00000000-0000-0000-0000-0000000000b1' and id = 'bonus_east'), 'no bonus yet');
select pg_temp.check(public.redeem('paper_salt') ->> 'bonus' = 'bonus_east', 'bonus on the last East Blue look');
select pg_temp.check(public.my_points() -> 'unlocks' ? 'bonus_east', 'bonus in unlocks');
select pg_temp.check(public.my_points() ->> 'looks' = '1', 'looks flag');
select pg_temp.check(public.set_poster_look('pin', 'compass') -> 'style' ->> 'pin' = 'compass', 'bonus look usable');
select pg_temp.check(public.set_poster_look('paper', 'salt') -> 'style' = '{"pin": "compass", "paper": "salt"}'::jsonb, 'looks combine');
select pg_temp.check(public.set_poster_look('pin', null) -> 'style' = '{"paper": "salt"}'::jsonb, 'back to default');
select pg_temp.check(public.set_poster_look('paper', 'parchment') -> 'style' ->> 'paper' = 'parchment', 'free default ok');
select pg_temp.check(pg_temp.fails($$select public.set_poster_look('frame', 'map')$$, 'Unknown poster slot'), 'frame goes through set_poster');
select pg_temp.check(pg_temp.fails($$select public.set_poster(null, 'map')$$, 'Unlock that frame'), 'locked frame');
select pg_temp.check(public.set_poster(null, 'navy') ->> 'frame' = 'navy', 'unlocked frame');
select pg_temp.check(public.set_poster(null, 'gold') ->> 'frame' = 'gold', 'rank frame (client checks rank)');
select pg_temp.check(public.my_points() -> 'poster' -> 'style' ->> 'paper' = 'parchment', 'style survives set_poster');
select pg_temp.check(pg_temp.fails($$select public.redeem('paper_salt')$$, 'already have'), 'once each');

-- Pro: New World, and its bonus
select pg_temp.reset(); select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select public.redeem(x) from unnest(array['border_prism','stamp_seal','frame_storm','frame_seaking','fx_embers']) x;
select pg_temp.check(public.redeem('paper_black') ->> 'bonus' = 'bonus_new', 'New World bonus');
select pg_temp.check(public.set_poster_look('fx', 'aura') -> 'style' ->> 'fx' = 'aura', 'aura usable');
select pg_temp.check((public.my_points() ->> 'pts')::int = 40000 - 12500, 'New World costs 12,500');
-- Pro ends: what you unlocked stays yours
select pg_temp.reset(); update public.members set until = now() - interval '1 day'; select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select pg_temp.check(public.set_poster_look('paper', 'black') -> 'style' ->> 'paper' = 'black', 'kept after Pro ends');
select pg_temp.reset();
\echo 'poster looks: all checks passed'

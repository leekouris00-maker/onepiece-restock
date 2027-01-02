-- Local Postgres check of supabase/2027-01-03-poster-designs.sql. Load shim.sql and every earlier file first, then this.
\set ON_ERROR_STOP 1
create function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$ begin if not coalesce(ok, false) then raise exception 'CHECK FAILED: %', what; end if; end $$;
insert into auth.users (id, email, created_at) values ('00000000-0000-0000-0000-00000000d001','a@d', now() - interval '60 days'), ('00000000-0000-0000-0000-00000000d002','b@d', now() - interval '60 days');
-- a owns every design and edge in East Blue and none of the small looks; b owns only one
insert into public.unlocks (user_id, id) values ('00000000-0000-0000-0000-00000000d001','frame_sail'), ('00000000-0000-0000-0000-00000000d001','frame_navy'), ('00000000-0000-0000-0000-00000000d001','holo'),
  ('00000000-0000-0000-0000-00000000d002','frame_sail'), ('00000000-0000-0000-0000-00000000d002','pin_wax');
select pg_temp.check(public._tier_bonus('00000000-0000-0000-0000-00000000d001','east') is null, 'before: the bonus still asks for the pin, stamp and paper');
create temp table before as select id, cost, active from public.shop_items;
\ir ../supabase/2027-01-03-poster-designs.sql
\ir ../supabase/2027-01-03-poster-designs.sql
select pg_temp.check(exists (select 1 from public.unlocks where user_id = '00000000-0000-0000-0000-00000000d001' and id = 'bonus_east'), 'a has the East Blue bonus now');
select pg_temp.check(not exists (select 1 from public.unlocks where user_id = '00000000-0000-0000-0000-00000000d002' and id like 'bonus%'), 'b has no bonus');
select pg_temp.check((select count(*) from public.unlocks where user_id = '00000000-0000-0000-0000-00000000d002') = 2, 'b keeps what they had');
select pg_temp.check(not exists (select 1 from public.shop_items s join before b using (id) where s.cost <> b.cost or s.active <> b.active), 'no price or sale changed');
insert into public.unlocks (user_id, id) values ('00000000-0000-0000-0000-00000000d002','frame_navy'), ('00000000-0000-0000-0000-00000000d002','holo');
select pg_temp.check(public._tier_bonus('00000000-0000-0000-0000-00000000d002','east') = 'bonus_east', 'finishing the collection gives it');
select pg_temp.check((select label from public.shop_items where id = 'paper_black') = 'Design: Black Notice', 'new names');
select pg_temp.check(not has_function_privilege('authenticated', 'public._tier_bonus(uuid, text)', 'execute'), 'not callable by the app');
select 'ALL OK';

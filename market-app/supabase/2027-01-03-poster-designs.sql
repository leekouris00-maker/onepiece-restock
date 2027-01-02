-- Poster designs (3 Jan 2027). Run once in the Supabase SQL editor, before the new points shop goes live. Safe to run twice.
-- Frames and two of the papers are whole-poster designs now (the drawing is in the app). Here:
--   1. Seven small looks are leaving the shop, so a collection's bonus no longer asks for them.
--   2. Anyone who already owns the rest of a collection gets its bonus now.
--   3. The designs' new names, for the swap history.
-- Nobody loses anything: no unlock, point or price is changed.

-- the looks that are leaving (the app has the same list: RETIRED in src/points.js)
create or replace function public._retired_looks() returns text[]
language sql immutable set search_path = '' as $$
  select array['pin_wax','pin_dagger','stamp_doa','stamp_most','stamp_seal','paper_salt','fx_embers']
$$;
revoke all on function public._retired_looks() from public, anon, authenticated;

-- 1. a collection's bonus, if every look still sold in it is unlocked and the bonus isn't yet
create or replace function public._tier_bonus(uid uuid, t text) returns text
language plpgsql security definer set search_path = '' as $$
declare b text;
begin
  if t is null then return null; end if;
  if exists (select 1 from public.shop_items s where s.tier = t and s.active and not s.bonus and s.id <> all (public._retired_looks())
             and not exists (select 1 from public.unlocks u where u.user_id = uid and u.id = s.id)) then return null; end if;
  select id into b from public.shop_items where tier = t and bonus order by sort limit 1;
  if b is null or exists (select 1 from public.unlocks where user_id = uid and id = b) then return null; end if;
  insert into public.unlocks (user_id, id) values (uid, b) on conflict do nothing;
  return b;
end $$;
revoke all on function public._tier_bonus(uuid, text) from public, anon, authenticated;

-- 2. bonuses already earned under the new rule
select count(public._tier_bonus(x.user_id, x.tier)) as bonuses_given
  from (select distinct u.user_id, s.tier from public.unlocks u join public.shop_items s on s.id = u.id
         where s.tier in ('east','grand','new','haki','fruit') and not s.bonus) x;

-- 3. names
update public.shop_items s set label = v.label
  from (values ('frame_sail','Design: Sailcloth'), ('frame_navy','Design: Navy Bond'), ('frame_drift','Design: Driftwood'), ('frame_map','Design: Treasure Map'),
               ('frame_seaking','Design: Sea King'), ('frame_storm','Design: Storm Front'), ('paper_scorch','Design: Scorched'), ('paper_black','Design: Black Notice'),
               ('holo','Holographic card edge'), ('border_gold','Gold Foil card edge'), ('border_prism','Prism Foil card edge')) as v(id, label)
 where s.id = v.id;

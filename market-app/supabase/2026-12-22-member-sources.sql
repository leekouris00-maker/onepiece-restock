-- OneMate · every kind of Pro membership allowed (22 Dec 2026). Run once in Supabase → SQL Editor. Safe to run again.
--
-- Why: 2026-12-08-app-store.sql let `members` hold Pro bought in the iPhone app ('apple' / 'google'), but two later
-- files (2026-12-08e-pro-trial.sql and 2026-12-12-points-economy.sql) rebuilt the same rule without them. With the
-- later rule in place an App Store purchase is charged and then refused by the database, so Pro never switches on.
-- This file sets the rule to all six kinds. Those two files now carry the same list, so running one again is harmless.
-- Needs 2026-11-29-earn.sql (members, _me_owner).

alter table public.members drop constraint if exists members_source_check;
alter table public.members add constraint members_source_check
  check (source in ('stripe', 'gift', 'trial', 'pass', 'apple', 'google'));

-- gift Pro: never over someone who pays (Stripe, Apple or Google). Same as 2026-12-08-app-store.sql.
create or replace function public.owner_gift_pro(email text, days integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid; m record;
begin
  if not public._me_owner() then raise exception 'Only the owner can do this'; end if;
  if days is null or days < 0 or days > 3660 then raise exception 'Days must be 0 to 3660'; end if;
  select id into uid from auth.users where lower(auth.users.email) = lower(btrim(owner_gift_pro.email));
  if uid is null then raise exception 'No account with that email'; end if;
  select * into m from public.members where user_id = uid;
  if m.user_id is not null and m.source in ('stripe', 'apple', 'google') and m.until > now() then raise exception 'They already pay for Pro'; end if;
  if days = 0 then delete from public.members where user_id = uid and source = 'gift'; return jsonb_build_object('until', null); end if;
  insert into public.members (user_id, source, until, status, note, updated_at)
  values (uid, 'gift', greatest(coalesce(m.until, now()), now()) + make_interval(days => days), 'gift', 'Gift from the owner', now())
  on conflict (user_id) do update set source = 'gift', until = excluded.until, status = 'gift', stripe_sub = null, updated_at = now();
  return jsonb_build_object('until', (select until from public.members where user_id = uid));
end $$;
revoke all on function public.owner_gift_pro(text, integer) from public, anon;
grant execute on function public.owner_gift_pro(text, integer) to authenticated;

select 'members_source_check is now: ' || pg_get_constraintdef(oid) as result
from pg_constraint where conname = 'members_source_check';

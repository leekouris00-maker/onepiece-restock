-- OneMate in the App Store / Google Play (8 Dec 2026). Run once in Supabase → SQL Editor, after 2026-11-29-earn.sql.
-- Pro bought inside the phone app is sold by Apple or Google (through RevenueCat). The `iap-check` Edge Function
-- (supabase/functions/iap-check) and iap_sync.py write those memberships into `members` with source 'apple' / 'google'.
-- Safe to run twice.

alter table public.members drop constraint if exists members_source_check;
alter table public.members add constraint members_source_check check (source in ('stripe', 'gift', 'trial', 'pass', 'apple', 'google'));   -- every kind (22 Dec 2026): same list as 2026-12-22-member-sources.sql

-- gift Pro: still never over someone who pays (Stripe, Apple or Google)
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

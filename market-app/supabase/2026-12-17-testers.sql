-- 17 Dec 2026: testers. The owner picks accounts that get the tools still being tested (the Deal Checker, market
-- signals on card pages, the top pick and deals board). Everyone else, Pro members included, doesn't see those
-- tools until they're switched on for all. The owner is always a tester. eBay deal alerts are not part of this.
-- Needs 2026-11-25-rewards.sql, 2026-11-29-earn.sql and 2026-12-16-deal-checks.sql. Safe to run more than once.
create table if not exists public.testers (
  user_id  uuid primary key references auth.users (id) on delete cascade,
  added_at timestamptz not null default now()
);
alter table public.testers enable row level security;   -- no policies: only the functions below read or change it
revoke all on public.testers from anon, authenticated;

create or replace function public._is_tester(uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select uid is not null and (public._is_owner(uid) or exists (select 1 from public.testers t where t.user_id = uid))
$$;

-- the app asks this once per sign-in
create or replace function public.am_tester() returns boolean
language sql stable security definer set search_path = '' as $$ select public._is_tester(auth.uid()) $$;

-- Owner: everyone who is a tester, newest first
create or replace function public.owner_testers() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public._me_owner() then raise exception 'Only the owner can do this'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('email', u.email, 'added', t.added_at,
                                                       'member', exists (select 1 from public.members m where m.user_id = t.user_id and m.until > now()))
                                    order by t.added_at desc)
                   from public.testers t join auth.users u on u.id = t.user_id), '[]'::jsonb);
end $$;

-- Owner: make the account with this email a tester, or stop it being one.
-- Returns {ok: true, email, on} or {ok: false, why: 'noaccount'}.
create or replace function public.owner_set_tester(p_email text, p_on boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare e text := lower(btrim(coalesce(p_email, ''))); who uuid; mail text;
begin
  if not public._me_owner() then raise exception 'Only the owner can do this'; end if;
  if p_on is null then raise exception 'On or off?'; end if;
  select u.id, u.email into who, mail from auth.users u where lower(u.email) = e order by u.created_at limit 1;
  if who is null then return jsonb_build_object('ok', false, 'why', 'noaccount'); end if;
  if p_on then insert into public.testers (user_id) values (who) on conflict do nothing;
  else delete from public.testers t where t.user_id = who; end if;
  return jsonb_build_object('ok', true, 'email', mail, 'on', p_on);
end $$;

-- Deal Checker: testers only while it's being tested (was: any Pro member). Same 30 a day.
-- Returns {ok: true, id, left} or {ok: false, why: 'beta' | 'limit'}.
create or replace function public.deal_check_start(p_src text, p_listing text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); used int; new_id bigint;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  if p_src is null or p_src not in ('ebay', 'text') then raise exception 'Unknown kind of check'; end if;
  if not public._is_tester(uid) then return jsonb_build_object('ok', false, 'why', 'beta'); end if;
  select count(*) into used from public.deal_checks d where d.user_id = uid and d.at > now() - interval '1 day';
  if used >= 30 then return jsonb_build_object('ok', false, 'why', 'limit'); end if;
  insert into public.deal_checks (user_id, src, listing) values (uid, p_src, left(p_listing, 200)) returning id into new_id;
  return jsonb_build_object('ok', true, 'id', new_id, 'left', 29 - used);
end $$;

revoke all on function public._is_tester(uuid) from public, anon, authenticated;
revoke all on function public.am_tester() from public, anon;
revoke all on function public.owner_testers() from public, anon;
revoke all on function public.owner_set_tester(text, boolean) from public, anon;
revoke all on function public.deal_check_start(text, text) from public, anon;
grant execute on function public.am_tester() to authenticated;
grant execute on function public.owner_testers() to authenticated;
grant execute on function public.owner_set_tester(text, boolean) to authenticated;
grant execute on function public.deal_check_start(text, text) to authenticated;

-- OneMate: Pro like Collectr (30 Nov 2026). Paste into Supabase > SQL Editor > New query, then Run. Safe to run again.
-- Needs 2026-11-29-earn.sql and 2026-11-29-earn-rates.sql first.
--
--   Free scans: once Pro is switched on, a free account gets scan_free camera/photo scans a calendar month
--   (Melbourne time; default 30). Pro members and the owner scan as much as they like. While Pro is off,
--   nobody is limited. Typing a card number never counts.
--   Yearly plan: the owner can add a second Stripe payment link (pro_link_year) and its price (pro_price_year).

create table if not exists public.scan_usage (
  user_id uuid not null references auth.users on delete cascade,
  month date not null,                 -- first day of the month, Melbourne time
  n integer not null default 0 check (n >= 0),
  primary key (user_id, month)
);
alter table public.scan_usage enable row level security;
revoke all on public.scan_usage from anon, authenticated;
grant all on public.scan_usage to service_role;

create or replace function public._scan_free() returns integer
language sql stable security definer set search_path = '' as $$
  select coalesce((public._setting('scan_free') #>> '{}')::integer, 30)
$$;

create or replace function public._scan_info(uid uuid, used integer) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'unlimited', public._has_pro(uid),
    'limit', public._scan_free(),
    'used', used,
    'left', case when public._has_pro(uid) then null else greatest(0, public._scan_free() - used) end,
    'resets', (date_trunc('month', public._mel_today()) + interval '1 month')::date)
$$;

-- how many scans this month (doesn't use one)
create or replace function public.my_scans() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); m date := date_trunc('month', public._mel_today())::date; used integer;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  select n into used from public.scan_usage where user_id = uid and month = m;
  return public._scan_info(uid, coalesce(used, 0));
end $$;

-- the scanner read a card: use one scan. ok = false when a free account has none left this month.
create or replace function public.use_scan() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); m date := date_trunc('month', public._mel_today())::date; used integer;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  insert into public.scan_usage (user_id, month, n) values (uid, m, 0) on conflict do nothing;
  select n into used from public.scan_usage where user_id = uid and month = m for update;
  if not public._has_pro(uid) and used >= public._scan_free() then
    return public._scan_info(uid, used) || jsonb_build_object('ok', false);
  end if;
  update public.scan_usage set n = least(n + 1, 100000) where user_id = uid and month = m returning n into used;
  return public._scan_info(uid, used) || jsonb_build_object('ok', true);
end $$;

-- settings: earlier keys + the free scan allowance and the yearly plan
create or replace function public.owner_set_setting(k text, v jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare s text := case when jsonb_typeof(v) = 'string' then v #>> '{}' else null end;
begin
  if not public._me_owner() then raise exception 'Only the owner can change this'; end if;
  if k not in ('ebay_campid','tcg_link','pro_live','pro_link','pro_portal','pro_price','store_live','store_note','earn_free','earn_pro',
               'scan_free','pro_link_year','pro_price_year') then raise exception 'Unknown setting'; end if;
  if v is null or v = 'null'::jsonb or s = '' then delete from public.app_settings where key = k; return; end if;
  if k in ('earn_free','earn_pro') and (jsonb_typeof(v) <> 'number' or (v #>> '{}') !~ '^[0-9]+$' or (v #>> '{}')::integer not between 10 and 1000) then
    raise exception 'Use a whole percent from 10 to 1000'; end if;
  if k = 'scan_free' and (jsonb_typeof(v) <> 'number' or (v #>> '{}') !~ '^[0-9]+$' or (v #>> '{}')::integer not between 0 and 1000) then
    raise exception 'Free scans: a whole number from 0 to 1000'; end if;
  if k in ('pro_live','store_live') and jsonb_typeof(v) <> 'boolean' then raise exception 'Use on or off'; end if;
  if k = 'ebay_campid' and (s is null or s !~ '^[0-9]{10}$') then raise exception 'The eBay Partner Network campaign ID is 10 digits'; end if;
  if k = 'tcg_link' and (s is null or s !~ '^https://' or position('{url}' in s) = 0) then raise exception 'Paste your TCGplayer affiliate link with {url} where the page address goes'; end if;
  if k in ('pro_link','pro_portal','pro_link_year') and (s is null or s !~ '^https://') then raise exception 'Paste a link starting with https://'; end if;
  if k in ('pro_price','pro_price_year','store_note') and (s is null or length(s) > case when k = 'store_note' then 400 else 40 end) then raise exception 'Too long'; end if;
  if k = 'pro_live' and v = 'true'::jsonb and public._setting('pro_link') is null then raise exception 'Add the Pro payment link first'; end if;
  insert into public.app_settings (key, value, updated_at) values (k, v, now())
  on conflict (key) do update set value = excluded.value, updated_at = now();
end $$;

do $$
declare f text;
begin
  foreach f in array array['_scan_free()','_scan_info(uuid, integer)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
  foreach f in array array['my_scans()','use_scan()'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

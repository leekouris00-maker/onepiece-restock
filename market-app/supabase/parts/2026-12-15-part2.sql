-- ---------- Part 2 of 10: the scan allowance counts scans bought with points ----------
create or replace function public._scan_limit(uid uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select public._scan_free() + coalesce((select n from public.scan_extra
    where user_id = uid and month = date_trunc('month', public._mel_today())::date), 0)
$$;
revoke all on function public._scan_limit(uuid) from public, anon, authenticated;
create or replace function public._scan_info(uid uuid, used integer) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'unlimited', public._has_pro(uid),
    'limit', public._scan_limit(uid),
    'extra', public._scan_limit(uid) - public._scan_free(),
    'used', used,
    'left', case when public._has_pro(uid) then null else greatest(0, public._scan_limit(uid) - used) end,
    'resets', (date_trunc('month', public._mel_today()) + interval '1 month')::date)
$$;
create or replace function public.use_scan() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); m date := date_trunc('month', public._mel_today())::date; used integer;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  insert into public.scan_usage (user_id, month, n) values (uid, m, 0) on conflict do nothing;
  select n into used from public.scan_usage where user_id = uid and month = m for update;
  if not public._has_pro(uid) and used >= public._scan_limit(uid) then
    return public._scan_info(uid, used) || jsonb_build_object('ok', false);
  end if;
  update public.scan_usage set n = least(n + 1, 100000) where user_id = uid and month = m returning n into used;
  return public._scan_info(uid, used) || jsonb_build_object('ok', true);
end $$;

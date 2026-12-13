-- ---------- Part 3 of 7: cards added from the scanner ----------
create table if not exists public.scan_log (
  user_id uuid not null references auth.users on delete cascade,
  day date not null,
  n integer not null default 0,
  primary key (user_id, day)
);
alter table public.scan_log enable row level security;
revoke all on public.scan_log from anon, authenticated;
grant all on public.scan_log to service_role;
create or replace function public._scanned(uid uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(n), 0)::integer from public.scan_log where user_id = uid
$$;
-- at most 60 cards a call and 120 a day count, so a milestone can't be reached in one go
create or replace function public.log_scanned(n integer) returns integer
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); k integer := least(greatest(coalesce(n, 0), 0), 60);
begin
  if uid is null then return 0; end if;
  if k > 0 then
    insert into public.scan_log (user_id, day, n) values (uid, public._mel_today(), k)
    on conflict (user_id, day) do update set n = least(public.scan_log.n + k, 120);
  end if;
  return public._scanned(uid);
end $$;
-- scans before today: each day someone scanned and added counts once (at least one card each time)
insert into public.scan_log (user_id, day, n)
select user_id, day, least(n, 120) from public.usage where name = 'scan_add'
on conflict (user_id, day) do nothing;
revoke all on function public._scanned(uuid) from public, anon, authenticated;
revoke all on function public.log_scanned(integer) from public, anon;
grant execute on function public.log_scanned(integer) to authenticated;

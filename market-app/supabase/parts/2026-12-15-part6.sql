-- ---------- Part 6 of 10: welcome back (7+ days away, then 3 check-in days within a week; once every 60 days) ----------
create or replace function public._comeback(uid uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare today date := public._mel_today(); r date; n integer;
begin
  select x.day into r
    from (select day, lag(day) over (order by day) as prev from public.checkins where user_id = uid) x
   where x.day > today - 7 and x.prev is not null and x.day - x.prev > 7
   order by x.day desc limit 1;
  if r is null then return null; end if;
  if exists (select 1 from public.comebacks where user_id = uid and day > r - 60 and day <> r) then return null; end if;
  select count(*) into n from public.checkins where user_id = uid and day between r and r + 6;
  return jsonb_build_object('from', r, 'days', n, 'need', 3, 'until', r + 6,
    'claimed', exists (select 1 from public.comebacks where user_id = uid and day = r));
end $$;
revoke all on function public._comeback(uuid) from public, anon, authenticated;

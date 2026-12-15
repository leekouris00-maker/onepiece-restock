-- ---------- Part 9 of 10: tells the app (econ_v 1: spent, extra alerts, repairs, welcome back, voyage) ----------
do $$ begin
  if to_regprocedure('public._my_points_v4()') is null then
    alter function public.my_points() rename to _my_points_v4;
  end if;
end $$;
create or replace function public.my_points() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); today date := public._mel_today(); mon text := to_char(public._mel_today(), 'YYYY-MM');
begin
  return public._my_points_v4() || jsonb_build_object('econ_v', 1, 'spent', public._spent(uid),
    'alerts_extra', (select count(*) from public.redemptions where user_id = uid and item = 'alert1' and status = 'sent'),
    'repairs', (select count(*) from public.checkins where user_id = uid and patched and day >= date_trunc('month', today)::date),
    'comeback', public._comeback(uid),
    'voyage', jsonb_build_object('month', mon, 'knots', public._voy_knots(uid),
      'got', coalesce((select jsonb_agg(split_part(ref, ':', 3)::integer) from public.bounty_log
                        where user_id = uid and ref like 'voy:' || mon || ':%'), '[]'::jsonb),
      'done', (select count(*) from public.bounty_log where user_id = uid and ref like 'voy:%:5')));
end $$;
revoke all on function public._my_points_v4() from public, anon, authenticated;
revoke all on function public.my_points() from public, anon;
grant execute on function public.my_points() to authenticated;

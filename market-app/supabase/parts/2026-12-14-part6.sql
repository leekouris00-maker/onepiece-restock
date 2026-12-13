-- ---------- Part 6 of 7: tells the app (rank_v 1, activity bounty, scanned cards, rank rewards claimed) ----------
do $$ begin
  if to_regprocedure('public._my_points_v3()') is null then
    alter function public.my_points() rename to _my_points_v3;
  end if;
end $$;
create or replace function public.my_points() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  return public._my_points_v3() || jsonb_build_object('rank_v', 1, 'act', public._act_bounty(uid), 'scanned', public._scanned(uid),
    'ranks', coalesce((select jsonb_agg(id) from public.rank_claims where user_id = uid), '[]'::jsonb));
end $$;
revoke all on function public._my_points_v3() from public, anon, authenticated;
revoke all on function public.my_points() from public, anon;
grant execute on function public.my_points() to authenticated;

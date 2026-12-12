-- OneMate 12e, Part 5 of 5: tells the app the new collections are there (looks = 2). Run the parts in order.
-- keeps the existing my_points as _my_points_base and adds 'looks': 2 on top (short, so it pastes whole)
do $$ begin
  if to_regprocedure('public._my_points_base()') is null then
    alter function public.my_points() rename to _my_points_base;
  end if;
end $$;
create or replace function public.my_points() returns jsonb
language sql security definer set search_path = '' as $$
  select public._my_points_base() || jsonb_build_object('looks', 2)
$$;
revoke all on function public._my_points_base() from public, anon, authenticated;
revoke all on function public.my_points() from public, anon;
grant execute on function public.my_points() to authenticated;

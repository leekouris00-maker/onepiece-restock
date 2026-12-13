-- OneMate set bounties, part 8 of 8 (13 Dec 2026). Run the parts in order, one at a time.
-- ---------- Part 4 of 4: tells the app (set_v = 2), with your Leader/SEC claims and release weeks ----------
create or replace function public.my_points() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); today date := public._mel_today();
begin
  return public._my_points_base() || jsonb_build_object('looks', 2, 'set_v', 2,
    'parts', coalesce((select jsonb_agg(ref) from public.bounty_log where user_id = uid and ref like 'part:%'), '[]'::jsonb),
    'events', coalesce((select jsonb_agg(jsonb_build_object('code', s.code, 'name', s.name, 'starts', s.released, 'ends', s.released + 13,
                              'open', today >= s.released, 'have', case when today >= s.released then public._event_have(uid, s) else 0 end,
                              'need', 10, 'amt', 50, 'claimed', exists (select 1 from public.bounty_log b where b.user_id = uid and b.ref = 'event:' || s.code))
                              order by s.released)
                        from public.set_info s
                       where s.kind in ('booster','extra') and s.released is not null
                         and today <= s.released + 13 and s.released <= today + 45), '[]'::jsonb));
end $$;
revoke all on function public.my_points() from public, anon;
grant execute on function public.my_points() to authenticated;

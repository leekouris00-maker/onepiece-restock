-- OneMate set bounties, part 7 of 8 (13 Dec 2026). Run the parts in order, one at a time.
create or replace function public.claim_event(code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); s public.set_info; today date := public._mel_today();
begin
  if uid is null then raise exception 'Sign in first'; end if;
  select * into s from public.set_info i where i.code = upper(claim_event.code) and i.kind in ('booster','extra');
  if s.code is null or s.released is null or today not between s.released and s.released + 13 then
    raise exception 'That release-week bounty isn’t open';
  end if;
  if public._event_have(uid, s) < 10 then raise exception 'Not there yet (% of 10)', public._event_have(uid, s); end if;
  insert into public.bounty_log (user_id, delta, label, ref)
  values (uid, 50, s.code || ' release week', 'event:' || s.code)
  on conflict (user_id, ref) do nothing;
  return public.my_points();
end $$;

revoke all on function public.claim_set(text, integer, integer) from public, anon;
revoke all on function public.claim_part(text, text) from public, anon;
revoke all on function public.claim_event(text) from public, anon;
grant execute on function public.claim_set(text, integer, integer) to authenticated;
grant execute on function public.claim_part(text, text) to authenticated;
grant execute on function public.claim_event(text) to authenticated;

-- steps people already claimed go up to the new amounts (once: the 'setup:' ref is unique per person)
insert into public.bounty_log (user_id, delta, label, ref)
select b.user_id, public._set_amt(i.kind, split_part(b.ref, ':', 3)::int) - b.delta,
       i.code || ' ' || split_part(b.ref, ':', 3) || '% bounty raised', 'setup:' || i.code || ':' || split_part(b.ref, ':', 3)
  from public.bounty_log b join public.set_info i on i.code = split_part(b.ref, ':', 2)
 where b.ref like 'set:%' and public._set_amt(i.kind, split_part(b.ref, ':', 3)::int) > b.delta
on conflict (user_id, ref) do nothing;

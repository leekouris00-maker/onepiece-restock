-- OneMate set bounties, part 6 of 8 (13 Dec 2026). Run the parts in order, one at a time.
-- part: 'lead' (every Leader, 2+ in the set) or 'sec' (every Secret Rare)
create or replace function public.claim_part(code text, part text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); s public.set_info; nums text[]; amt integer; what text;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  select * into s from public.set_info i where i.code = upper(claim_part.code);
  if s.code is null then raise exception 'That set isn’t ready for bounties yet. Try again tomorrow.'; end if;
  if part = 'lead' and cardinality(s.leaders) >= 2 then nums := s.leaders; amt := 50; what := 'every Leader';
  elsif part = 'sec' and cardinality(s.secs) >= 1 then nums := s.secs; amt := 100; what := 'every Secret Rare';
  else raise exception 'No bounty like that for this set'; end if;
  if public._set_have(uid, nums) < cardinality(nums) then
    raise exception 'Not there yet (% of %)', public._set_have(uid, nums), cardinality(nums);
  end if;
  insert into public.bounty_log (user_id, delta, label, ref)
  values (uid, amt, s.code || ': ' || what, 'part:' || s.code || ':' || part)
  on conflict (user_id, ref) do nothing;
  return public.my_points();
end $$;

-- release week: 10 different card numbers from a new booster or extra set, added in its first 14 days
create or replace function public._event_have(uid uuid, s public.set_info) returns integer
language sql stable set search_path = '' as $$
  select count(distinct upper(num))::integer from public.owned
   where user_id = uid and upper(num) like s.code || '-%' and added between s.released and s.released + 13
$$;

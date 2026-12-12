-- OneMate set bounties, part 5 of 8 (13 Dec 2026). Run the parts in order, one at a time.
create or replace function public._set_have(uid uuid, nums text[]) returns integer
language sql stable set search_path = '' as $$
  select count(distinct upper(num))::integer from public.owned where user_id = uid and status = 'owned' and upper(num) = any(nums)
$$;

-- size comes from set_info now; the app's size is ignored (kept so older app versions still call it the same way)
create or replace function public.claim_set(code text, size integer, pct integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); s public.set_info; have integer; need integer; amt integer;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  select * into s from public.set_info i where i.code = upper(claim_set.code);
  if s.code is null then raise exception 'That set isn’t ready for bounties yet. Try again tomorrow.'; end if;
  amt := public._set_amt(s.kind, pct);
  if amt is null then raise exception 'Bad step'; end if;
  select count(distinct upper(num)) into have from public.owned
   where user_id = uid and status = 'owned' and upper(num) like s.code || '-%';
  need := ceil(s.size * pct / 100.0);
  if have < need then raise exception 'Not there yet (% of %)', have, need; end if;
  insert into public.bounty_log (user_id, delta, label, ref)
  values (uid, amt, s.code || ' ' || pct || '% complete', 'set:' || s.code || ':' || pct)
  on conflict (user_id, ref) do nothing;
  return public.my_points();
end $$;

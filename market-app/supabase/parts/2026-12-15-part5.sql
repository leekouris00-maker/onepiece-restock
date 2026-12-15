-- ---------- Part 5 of 10: the monthly voyage (bounty only; days you check in + weekly bounties you claim) ----------
create or replace function public._voy_steps() returns table (n integer, knots integer, amt integer, label text)
language sql immutable set search_path = '' as $$
  values (1, 3, 25, 'Set sail'), (2, 7, 50, 'Open water'), (3, 12, 100, 'Halfway'),
         (4, 18, 175, 'Last island'), (5, 25, 300, 'Voyage complete')
$$;
create or replace function public._voy_knots(uid uuid) returns integer
language sql stable security definer set search_path = '' as $$
  with m as (select date_trunc('month', public._mel_today())::date as a)
  select ((select count(*) from public.checkins c, m where c.user_id = uid and c.day >= m.a and not c.patched)
        + (select count(*) from public.quest_claims q, m where q.user_id = uid
            and (q.created_at at time zone 'Australia/Melbourne')::date >= m.a))::integer
$$;
revoke all on function public._voy_knots(uuid) from public, anon, authenticated;
create or replace function public.claim_voyage(stop integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); r record; today date := public._mel_today();
begin
  if uid is null then raise exception 'Sign in first'; end if;
  select * into r from public._voy_steps() s where s.n = stop;
  if r.n is null then raise exception 'No stop like that'; end if;
  if public._voy_knots(uid) < r.knots then raise exception 'Not that far yet'; end if;
  insert into public.bounty_log (user_id, delta, label, ref)
  values (uid, r.amt, to_char(today, 'FMMonth') || ' voyage: ' || r.label, 'voy:' || to_char(today, 'YYYY-MM') || ':' || r.n)
  on conflict (user_id, ref) do nothing;
  return public.my_points();
end $$;
revoke all on function public.claim_voyage(integer) from public, anon;
grant execute on function public.claim_voyage(integer) to authenticated;

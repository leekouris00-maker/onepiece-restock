-- ---------- Part 7 of 10: claim the welcome-back bonus (bounty, and 3 days of Pro if you have none) ----------
create or replace function public.claim_comeback() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); b jsonb; added integer; pro boolean := false;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  b := public._comeback(uid);
  if b is null then raise exception 'No welcome-back bonus right now'; end if;
  if (b ->> 'days')::integer < 3 then raise exception 'Check in on 3 days first'; end if;
  insert into public.comebacks (user_id, day) values (uid, (b ->> 'from')::date) on conflict do nothing;
  get diagnostics added = row_count;
  if added > 0 then
    insert into public.bounty_log (user_id, delta, label, ref)
    values (uid, 100, 'Welcome back', 'back:' || (b ->> 'from')) on conflict (user_id, ref) do nothing;
    if public._pro_live() and not public._has_pro(uid) then
      insert into public.members (user_id, source, until, status, note, updated_at)
      values (uid, 'pass', now() + interval '3 days', 'pass', 'Welcome back: 3 days of Pro', now())
      on conflict (user_id) do update set source = 'pass', until = excluded.until, status = 'pass',
        note = excluded.note, updated_at = now();
      pro := true;
    end if;
  end if;
  return public.my_points() || jsonb_build_object('claimed', added > 0, 'pro_days', case when pro then 3 else 0 end);
end $$;
revoke all on function public.claim_comeback() from public, anon;
grant execute on function public.claim_comeback() to authenticated;

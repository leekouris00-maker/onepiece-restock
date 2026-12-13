-- ---------- Part 2 of 7: claim a rank-up reward ----------
create or replace function public.claim_rank(rid text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); r record; added integer;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  perform pg_advisory_xact_lock(hashtext('points:' || uid::text));
  select * into r from public._rank_steps() s where s.id = rid;
  if r.id is null then raise exception 'No rank like that'; end if;
  if public._act_bounty(uid) < r.at then raise exception 'Rank not reached yet'; end if;
  insert into public.rank_claims (user_id, id, pts) values (uid, r.id, r.pts) on conflict do nothing;
  get diagnostics added = row_count;
  if added > 0 then
    insert into public.points_ledger (user_id, delta, kind, label, ref) values (uid, r.pts, 'rank', 'Reached ' || r.label, 'rank:' || r.id);
  end if;
  return public.my_points() || jsonb_build_object('claimed', added > 0, 'points', r.pts);
end $$;
revoke all on function public.claim_rank(text) from public, anon;
grant execute on function public.claim_rank(text) to authenticated;

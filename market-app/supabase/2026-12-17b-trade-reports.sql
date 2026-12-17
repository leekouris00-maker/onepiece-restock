-- 17 Dec 2026: trade reports reach the owner. Until now a report only sat in trade_reports and nobody was told.
--   * restock_alerts.py sends the owner a phone notification for each new report (notified_at), and once more
--     if it's still open 12 hours later (reminded_at). The terms promise an answer within 24 hours.
--   * Owner stats > Trade reports lists them: mark one dealt with, or stop the reported person trading.
-- Needs 2026-11-25-rewards.sql, 2026-11-29-earn.sql and 2026-12-15c-trade-safety.sql. Safe to run more than once.
alter table public.trade_reports add column if not exists notified_at timestamptz;
alter table public.trade_reports add column if not exists reminded_at timestamptz;
alter table public.trade_reports add column if not exists done_at timestamptz;
create index if not exists trade_reports_open on public.trade_reports (created_at) where not done;

-- Owner: open reports first (oldest first, so the one closest to 24 hours is on top), then the last 20 dealt with.
create or replace function public.owner_reports() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public._me_owner() then raise exception 'Only the owner can do this'; end if;
  return coalesce((select jsonb_agg(x order by ord, at_sort) from (
    select jsonb_build_object('id', r.id, 'reason', r.reason, 'note', r.note, 'said', r.said, 'at', r.created_at, 'done', r.done, 'done_at', r.done_at,
             'name', r.said->>'name', 'place', r.said->>'place',
             'reported', (select u.email from auth.users u where u.id = r.reported),
             'reporter', (select u.email from auth.users u where u.id = r.reporter),
             'banned', exists (select 1 from public.trade_bans b where b.user_id = r.reported),
             'others', (select count(*) from public.trade_reports o where o.reported = r.reported and o.id <> r.id)) x,
           case when r.done then 1 else 0 end ord,
           case when r.done then -extract(epoch from coalesce(r.done_at, r.created_at)) else extract(epoch from r.created_at) end at_sort
      from public.trade_reports r
     where not r.done or r.id in (select d.id from public.trade_reports d where d.done order by coalesce(d.done_at, d.created_at) desc limit 20)) s), '[]'::jsonb);
end $$;

-- Owner: mark a report dealt with. p_ban true also stops the reported person trading (off search, no requests in or out)
-- and declines their open requests. Returns {ok: true, banned}.
create or replace function public.owner_report_done(p_id uuid, p_ban boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare who uuid; why text;
begin
  if not public._me_owner() then raise exception 'Only the owner can do this'; end if;
  select r.reported, r.reason into who, why from public.trade_reports r where r.id = p_id;
  if not found then raise exception 'Report not found'; end if;
  if coalesce(p_ban, false) and who is not null then
    insert into public.trade_bans (user_id, why) values (who, left('Reported: ' || coalesce(why, ''), 200)) on conflict (user_id) do nothing;
    update public.trade_requests q set status = case when q.from_user = who then 'cancelled' else 'declined' end, updated_at = now(), answer_notified_at = now()
     where q.status = 'new' and who in (q.from_user, q.to_user);
  end if;
  update public.trade_reports r set done = true, done_at = coalesce(r.done_at, now()) where r.id = p_id;
  return jsonb_build_object('ok', true, 'banned', who is not null and exists (select 1 from public.trade_bans b where b.user_id = who));
end $$;

-- Owner: let the person on this report trade again.
create or replace function public.owner_report_unban(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare who uuid;
begin
  if not public._me_owner() then raise exception 'Only the owner can do this'; end if;
  select r.reported into who from public.trade_reports r where r.id = p_id;
  if not found then raise exception 'Report not found'; end if;
  delete from public.trade_bans b where b.user_id = who;
  return jsonb_build_object('ok', true, 'banned', false);
end $$;

revoke all on function public.owner_reports() from public, anon;
revoke all on function public.owner_report_done(uuid, boolean) from public, anon;
revoke all on function public.owner_report_unban(uuid) from public, anon;
grant execute on function public.owner_reports() to authenticated;
grant execute on function public.owner_report_done(uuid, boolean) to authenticated;
grant execute on function public.owner_report_unban(uuid) to authenticated;

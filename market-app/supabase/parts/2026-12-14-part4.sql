-- ---------- Part 4 of 7: milestones for 100, 250 and 500 scanned cards ----------
create or replace function public.claim_milestone(mid text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); pts integer; lbl text; ok boolean := false; items integer; added integer;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  select x.p, x.l into pts, lbl from (values
    ('card1', 50, 'Add your first card'), ('card10', 100, '10 things in your collection'), ('card50', 200, '50 things in your collection'),
    ('scan', 50, 'Scan a card with the camera'), ('alert', 25, 'Set a price alert'), ('import', 100, 'Import your collection'),
    ('scan100', 150, 'Scan 100 cards'), ('scan250', 300, 'Scan 250 cards'), ('scan500', 600, 'Scan 500 cards')
  ) as x(id, p, l) where x.id = mid;
  if pts is null then raise exception 'Unknown milestone'; end if;
  select count(*) into items from public.owned where user_id = uid and status = 'owned';
  ok := case mid
    when 'card1' then items >= 1
    when 'card10' then items >= 10
    when 'card50' then items >= 50
    when 'scan' then exists (select 1 from public.usage where user_id = uid and name = 'scan_add')
    when 'import' then exists (select 1 from public.usage where user_id = uid and name = 'import')
    when 'alert' then exists (select 1 from public.watchlist where user_id = uid and (below is not null or above is not null))
    when 'scan100' then public._scanned(uid) >= 100
    when 'scan250' then public._scanned(uid) >= 250
    when 'scan500' then public._scanned(uid) >= 500
  end;
  if not ok then raise exception 'Not done yet'; end if;
  insert into public.milestones (user_id, id) values (uid, mid) on conflict do nothing;
  get diagnostics added = row_count;
  if added > 0 then
    insert into public.points_ledger (user_id, delta, kind, label, ref) values (uid, pts, 'milestone', lbl, mid);
  end if;
  return public.my_points() || jsonb_build_object('claimed', added > 0, 'points', pts);
end $$;

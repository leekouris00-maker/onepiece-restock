-- ---------- Part 8 of 10: points spent so far, and switching on the four new shop items ----------
create or replace function public._spent(uid uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select greatest(0, -coalesce(sum(delta), 0))::integer from public.points_ledger
   where user_id = uid and kind in ('redeem','refund')
$$;
revoke all on function public._spent(uuid) from public, anon, authenticated;
drop trigger if exists redemptions_buy_scans on public.redemptions;
create trigger redemptions_buy_scans before insert on public.redemptions
  for each row when (new.item = 'scans10') execute function public._buy_scans();
drop trigger if exists redemptions_buy_alert on public.redemptions;
create trigger redemptions_buy_alert before insert on public.redemptions
  for each row when (new.item = 'alert1') execute function public._buy_alert();
drop trigger if exists redemptions_buy_pass1 on public.redemptions;
create trigger redemptions_buy_pass1 before insert on public.redemptions
  for each row when (new.item = 'pass1') execute function public._buy_pass1();
drop trigger if exists redemptions_buy_repair on public.redemptions;
create trigger redemptions_buy_repair before insert on public.redemptions
  for each row when (new.item = 'repair') execute function public._buy_repair();
revoke all on function public._buy_scans() from public, anon, authenticated;
revoke all on function public._buy_alert() from public, anon, authenticated;
revoke all on function public._buy_pass1() from public, anon, authenticated;
revoke all on function public._buy_repair() from public, anon, authenticated;

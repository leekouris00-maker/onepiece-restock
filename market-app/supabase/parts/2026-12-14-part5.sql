-- ---------- Part 5 of 7: 30 days of Pro in the shop (again whenever Pro has run out) ----------
insert into public.shop_items (id, label, cost, aud, sort, active, kind, pro_only, once, sub)
values ('pass30', '30 days of Pro', 3750, 0, 61, true, 'digital', false, false, 'Every Pro feature for 30 days. Not while you already have Pro')
on conflict (id) do update set label = excluded.label, cost = excluded.cost, active = true, kind = 'digital',
  pro_only = false, once = false, sub = excluded.sub;
-- runs inside redeem(): if Pro can't be given, the whole swap is undone and no points are taken
create or replace function public._pass30() returns trigger
language plpgsql security definer set search_path = '' as $$
declare m record;
begin
  if not public._pro_live() then raise exception 'Everyone has Pro features right now'; end if;
  select * into m from public.members where user_id = new.user_id;
  if m.user_id is not null and m.until > now() then
    raise exception 'You already have Pro until %', to_char(m.until at time zone 'Australia/Melbourne', 'FMDD Mon'); end if;
  insert into public.members (user_id, source, until, status, note, updated_at)
  values (new.user_id, 'pass', now() + interval '30 days', 'pass', '30 days of Pro from points', now())
  on conflict (user_id) do update set source = 'pass', until = excluded.until, status = 'pass', note = excluded.note, updated_at = now();
  return new;
end $$;
revoke all on function public._pass30() from public, anon, authenticated;
drop trigger if exists redemptions_pass30 on public.redemptions;
create trigger redemptions_pass30 before insert on public.redemptions
  for each row when (new.item = 'pass30') execute function public._pass30();

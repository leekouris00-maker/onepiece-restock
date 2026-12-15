-- ---------- Part 3 of 10: +10 scans and +1 price alert (run inside the swap: a refusal takes no points) ----------
create or replace function public._buy_scans() returns trigger
language plpgsql security definer set search_path = '' as $$
declare m date := date_trunc('month', public._mel_today())::date;
begin
  if public._has_pro(new.user_id) then raise exception 'You have unlimited scans right now'; end if;
  insert into public.scan_extra (user_id, month, n) values (new.user_id, m, 10)
  on conflict (user_id, month) do update set n = public.scan_extra.n + 10;
  return new;
end $$;
create or replace function public._buy_alert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.redemptions where user_id = new.user_id and item = 'alert1' and status = 'sent') >= 5 then
    raise exception 'You have all 5 extra price alerts';
  end if;
  return new;
end $$;
-- 24 hours of Pro: never while a membership, trial or pass is running
create or replace function public._buy_pass1() returns trigger
language plpgsql security definer set search_path = '' as $$
declare m record;
begin
  if not public._pro_live() then raise exception 'Everyone has Pro features right now'; end if;
  select * into m from public.members where user_id = new.user_id;
  if m.user_id is not null and m.until > now() then
    raise exception 'You already have Pro until %', to_char(m.until at time zone 'Australia/Melbourne', 'FMDD Mon'); end if;
  insert into public.members (user_id, source, until, status, note, updated_at)
  values (new.user_id, 'pass', now() + interval '24 hours', 'pass', '24 hours of Pro from points', now())
  on conflict (user_id) do update set source = 'pass', until = excluded.until, status = 'pass', note = excluded.note, updated_at = now();
  return new;
end $$;

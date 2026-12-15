-- ---------- Part 4 of 10: streak repair (fills one missed day from the last 2 days; pays no points; 2 a month) ----------
create or replace function public._buy_repair() returns trigger
language plpgsql security definer set search_path = '' as $$
declare uid uuid := new.user_id; today date := public._mel_today(); d date; s0 integer; s1 integer;
begin
  if (select count(*) from public.checkins where user_id = uid and patched
       and day >= date_trunc('month', today)::date) >= 2 then
    raise exception 'Two streak repairs a month is the limit';
  end if;
  select max(g::date) into d from generate_series(today - 2, today - 1, interval '1 day') g
   where not exists (select 1 from public.checkins c where c.user_id = uid and c.day = g::date);
  s0 := (public._streak(uid, today)).n;
  if d is not null then
    insert into public.checkins (user_id, day, patched) values (uid, d, true);
    s1 := (public._streak(uid, today)).n;
  end if;
  if d is null or s1 <= s0 + 1 then
    raise exception 'Nothing to repair: it fills one missed day from the last 2 days';
  end if;
  return new;
end $$;

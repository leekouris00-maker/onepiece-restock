-- Free Pro trial for new accounts (8 Dec 2026).
-- Every new account gets Pro for `trial_days` days (default 7) the moment it's made. No card, nothing to cancel:
-- it simply ends and the account goes back to free. Buying Pro during the trial replaces it (stripe_sync.py).
-- The app shows a countdown on Home and the Pro page; push_alerts.py sends one reminder the day before it ends.
--
-- Change the length:  update public.app_settings set value = '14' where key = 'trial_days';
-- Turn trials off:    update public.app_settings set value = '0'  where key = 'trial_days';
-- Needs 2026-11-29-earn.sql (members, app_settings). Safe to run more than once.

-- 1. members may now say 'trial'
alter table public.members drop constraint if exists members_source_check;
alter table public.members add constraint members_source_check check (source in ('stripe', 'gift', 'trial', 'pass', 'apple', 'google'));   -- every kind, so running this file again can't lock out App Store Pro (22 Dec 2026)

-- 2. the length (public, like the other settings, so the app can say "includes 7 days of Pro free")
insert into public.app_settings (key, value) values ('trial_days', '7'::jsonb) on conflict (key) do nothing;

create or replace function public._trial_days() returns integer
language sql stable security definer set search_path = '' as $$
  select greatest(0, least(60, coalesce((select (value #>> '{}')::integer from public.app_settings where key = 'trial_days'), 7)))
$$;

-- 3. start it when an account is made (never touches someone who already has a members row)
create or replace function public._start_trial() returns trigger
language plpgsql security definer set search_path = '' as $$
declare days integer;
begin
  begin
    days := public._trial_days();
    if days > 0 then
      insert into public.members (user_id, source, until, status, note, updated_at)
      values (new.id, 'trial', now() + make_interval(days => days), 'trialing', 'Free trial for new accounts', now())
      on conflict (user_id) do nothing;
    end if;
  exception when others then
    raise warning 'Pro trial not started for %: %', new.id, sqlerrm;   -- never block a sign-up
  end;
  return new;
end $$;
revoke all on function public._start_trial() from public, anon, authenticated;
revoke all on function public._trial_days() from public, anon, authenticated;

drop trigger if exists onemate_pro_trial on auth.users;
create trigger onemate_pro_trial after insert on auth.users for each row execute function public._start_trial();

-- 4. owner gifts: a gift on top of a running trial adds to it (owner_gift_pro already handles any non-Stripe row)

-- Optional, once: give accounts made before tonight a 7-day trial too (skips anyone who has or had Pro).
-- insert into public.members (user_id, source, until, status, note, updated_at)
-- select u.id, 'trial', now() + interval '7 days', 'trialing', 'Free trial (launch)', now()
-- from auth.users u where not exists (select 1 from public.members m where m.user_id = u.id)
-- on conflict (user_id) do nothing;

select key, value from public.app_settings where key = 'trial_days';

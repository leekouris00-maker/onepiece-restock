-- Refer a friend (5 Dec 2026). Run in Supabase › SQL editor after 2026-11-29-earn-rates.sql. Safe to run twice.
-- Everyone gets a personal invite link (onemate.au/?ref=CODE). A friend who opens it and makes an account
-- within 7 days is linked to you. Points arrive only once the friend has checked in on 3 different days,
-- so throwaway accounts earn nothing: you get 200, your friend 100 (both scaled by Pro/free earn rates).
-- At most 10 rewarded friends a month per person. Deleting either account removes the link.

create table if not exists public.ref_codes (
  user_id uuid primary key references auth.users on delete cascade,
  code text not null unique,
  created_at timestamptz not null default now()
);
create table if not exists public.referrals (
  friend uuid primary key references auth.users on delete cascade,
  referrer uuid not null references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  rewarded_at timestamptz
);
create index if not exists referrals_referrer on public.referrals (referrer, created_at desc);
alter table public.ref_codes enable row level security;
alter table public.referrals enable row level security;
revoke all on public.ref_codes, public.referrals from anon, authenticated;
grant all on public.ref_codes, public.referrals to service_role;

-- your code (made on first ask) and how your invites are going
create or replace function public.my_referral() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); c text; tries integer := 0;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  select code into c from public.ref_codes where user_id = uid;
  while c is null and tries < 8 loop
    tries := tries + 1;
    begin
      c := upper(substr(translate(md5(random()::text || clock_timestamp()::text || uid::text), '01', ''), 1, 6));
      if length(c) < 6 then c := null; continue; end if;
      insert into public.ref_codes (user_id, code) values (uid, c);
    exception when unique_violation then c := null;
    end;
  end loop;
  return jsonb_build_object('code', c,
    'joined', (select count(*) from public.referrals where referrer = uid),
    'rewarded', (select count(*) from public.referrals where referrer = uid and rewarded_at is not null),
    'referred_by', exists (select 1 from public.referrals where friend = uid));
end $$;

-- called by the app once, right after a new account signs in with a saved invite code
create or replace function public.claim_referral(ref_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); who uuid; made timestamptz;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  select user_id into who from public.ref_codes where code = upper(trim(ref_code));
  if who is null then return jsonb_build_object('ok', false, 'why', 'unknown code'); end if;
  if who = uid then return jsonb_build_object('ok', false, 'why', 'own code'); end if;
  select created_at into made from auth.users where id = uid;
  if made < now() - interval '7 days' then return jsonb_build_object('ok', false, 'why', 'account too old'); end if;
  insert into public.referrals (friend, referrer) values (uid, who) on conflict (friend) do nothing;
  return jsonb_build_object('ok', found);
end $$;

-- the reward: when a referred friend's 3rd different check-in day lands
create or replace function public._referral_reward() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r record; days integer; month_n integer;
begin
  select * into r from public.referrals where friend = new.user_id and rewarded_at is null for update;
  if not found then return new; end if;
  select count(*) into days from public.checkins where user_id = new.user_id;
  if days < 3 then return new; end if;
  select count(*) into month_n from public.referrals where referrer = r.referrer and rewarded_at > now() - interval '30 days';
  update public.referrals set rewarded_at = now() where friend = new.user_id;
  if month_n < 10 then
    insert into public.points_ledger (user_id, delta, kind, label, ref) values (r.referrer, 200, 'milestone', 'A friend you invited joined', 'ref:' || new.user_id);
  end if;
  insert into public.points_ledger (user_id, delta, kind, label, ref) values (new.user_id, 100, 'milestone', 'Joined with a friend’s invite', 'ref:' || r.referrer);
  return new;
end $$;
drop trigger if exists referral_reward on public.checkins;
create trigger referral_reward after insert on public.checkins for each row execute function public._referral_reward();

revoke all on function public._referral_reward() from public, anon, authenticated;
revoke all on function public.my_referral(), public.claim_referral(text) from public, anon;
grant execute on function public.my_referral(), public.claim_referral(text) to authenticated;

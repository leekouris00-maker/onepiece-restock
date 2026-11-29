-- OneMate: points earn rates by plan (29 Nov 2026). Paste into Supabase > SQL Editor > New query, then Run. Safe to run again.
-- Needs 2026-11-27-bounty.sql and 2026-11-29-earn.sql first.
--
--   While Pro is switched off: everyone earns the normal amounts (100%), same as before.
--   Once Pro is on: Pro members (and the owner) earn earn_pro % of every check-in, streak bonus, milestone and
--   weekly bounty (default 150%); everyone else earns earn_free % (default 25%). The owner sets both in Earn settings.
--   Rounded to the nearest point, never less than 1. Points already earned don't change.
--   Bounty and ranks still count the full normal amount for everyone, so free people still rank up.

-- the normal amount before the plan's rate (null on rows from before this update: they were all 100%)
alter table public.points_ledger add column if not exists base integer;

create or replace function public._earn_pct(uid uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select case
    when not public._pro_live() then 100
    when uid is not null and (public._is_owner(uid) or exists (select 1 from public.members m where m.user_id = uid and m.until > now()))
      then coalesce((public._setting('earn_pro') #>> '{}')::integer, 150)
    else coalesce((public._setting('earn_free') #>> '{}')::integer, 25) end
$$;

create or replace function public._rate_info(uid uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'pct', public._earn_pct(uid),
    'live', public._pro_live(),
    'free', coalesce((public._setting('earn_free') #>> '{}')::integer, 25),
    'pro', coalesce((public._setting('earn_pro') #>> '{}')::integer, 150))
$$;

-- every earned row is scaled as it's written, so check_in / claim_milestone / claim_quest don't need changing
create or replace function public._scale_earned() returns trigger
language plpgsql security definer set search_path = '' as $$
declare p integer;
begin
  if new.kind in ('checkin','streak','milestone','quest') and new.delta > 0 then
    new.base := coalesce(new.base, new.delta);
    p := public._earn_pct(new.user_id);
    new.delta := greatest(1, (new.base * p + 50) / 100);
  end if;
  return new;
end $$;
drop trigger if exists scale_earned on public.points_ledger;
create trigger scale_earned before insert on public.points_ledger for each row execute function public._scale_earned();

-- bounty keeps counting the normal amount
create or replace function public._bounty(uid uuid) returns integer
language sql stable set search_path = '' as $$
  select (coalesce((select sum(coalesce(base, delta)) from public.points_ledger where user_id = uid and kind in ('checkin','streak','milestone','quest')), 0)
        + coalesce((select sum(delta) from public.bounty_log where user_id = uid), 0))::integer
$$;

-- the Rewards page also gets the rate, so it shows the real amounts
create or replace function public.my_points() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); today date := public._mel_today(); s record; wk date; qs text[];
begin
  if uid is null then raise exception 'Sign in first'; end if;
  s := public._streak(uid, today);
  wk := public._week_start(today);
  qs := public._week_quests(wk);
  return jsonb_build_object(
    'pts', public._balance(uid),
    'bounty', public._bounty(uid),
    'today', today,
    'streak', s.n,
    'freeze_left', s.freeze_left,
    'checked_in', exists (select 1 from public.checkins where user_id = uid and day = today),
    'days', coalesce((select jsonb_agg(day order by day) from public.checkins where user_id = uid and day > today - 45), '[]'::jsonb),
    'ms', coalesce((select jsonb_object_agg(id, created_at) from public.milestones where user_id = uid), '{}'::jsonb),
    'log', coalesce((select jsonb_agg(jsonb_build_object('at', created_at, 'delta', delta, 'why', label) order by created_at desc, id desc)
                     from (select * from public.points_ledger where user_id = uid order by created_at desc, id desc limit 25) l), '[]'::jsonb),
    'swaps', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'label', label, 'cost', cost, 'status', status, 'at', created_at) order by created_at desc)
                       from (select * from public.redemptions where user_id = uid order by created_at desc limit 10) r), '[]'::jsonb),
    'week', wk,
    'quests', (select jsonb_agg(jsonb_build_object('id', q, 'label', p.label,
                                                   'done', public._quest_done(uid, q, wk),
                                                   'claimed', exists (select 1 from public.quest_claims c where c.user_id = uid and c.week = wk and c.id = q))
                                order by array_position(qs, q))
               from unnest(qs) q join public._quest_pool() p on p.id = q),
    'sets', coalesce((select jsonb_agg(ref) from public.bounty_log where user_id = uid and ref like 'set:%'), '[]'::jsonb),
    'remind', coalesce((select streak from public.notify_prefs where user_id = uid), false),
    'rate', public._rate_info(uid)
  );
end $$;


-- the owner can set the two rates (Earn settings)
create or replace function public.owner_set_setting(k text, v jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare s text := case when jsonb_typeof(v) = 'string' then v #>> '{}' else null end;
begin
  if not public._me_owner() then raise exception 'Only the owner can change this'; end if;
  if k not in ('ebay_campid','tcg_link','pro_live','pro_link','pro_portal','pro_price','store_live','store_note','earn_free','earn_pro') then raise exception 'Unknown setting'; end if;
  if v is null or v = 'null'::jsonb or s = '' then delete from public.app_settings where key = k; return; end if;
  if k in ('earn_free','earn_pro') and (jsonb_typeof(v) <> 'number' or (v #>> '{}') !~ '^[0-9]+$' or (v #>> '{}')::integer not between 10 and 1000) then
    raise exception 'Use a whole percent from 10 to 1000'; end if;
  if k in ('pro_live','store_live') and jsonb_typeof(v) <> 'boolean' then raise exception 'Use on or off'; end if;
  if k = 'ebay_campid' and (s is null or s !~ '^[0-9]{10}$') then raise exception 'The eBay Partner Network campaign ID is 10 digits'; end if;
  if k = 'tcg_link' and (s is null or s !~ '^https://' or position('{url}' in s) = 0) then raise exception 'Paste your TCGplayer affiliate link with {url} where the page address goes'; end if;
  if k in ('pro_link','pro_portal') and (s is null or s !~ '^https://') then raise exception 'Paste a link starting with https://'; end if;
  if k in ('pro_price','store_note') and (s is null or length(s) > case when k = 'pro_price' then 40 else 400 end) then raise exception 'Too long'; end if;
  if k = 'pro_live' and v = 'true'::jsonb and public._setting('pro_link') is null then raise exception 'Add the Pro payment link first'; end if;
  insert into public.app_settings (key, value, updated_at) values (k, v, now())
  on conflict (key) do update set value = excluded.value, updated_at = now();
end $$;


do $$
declare f text;
begin
  foreach f in array array['_earn_pct(uuid)','_rate_info(uuid)','_scale_earned()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
end $$;

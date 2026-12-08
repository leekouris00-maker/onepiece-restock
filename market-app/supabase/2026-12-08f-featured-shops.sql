-- Featured shops (8 Dec 2026): paid ad spots for card shops, supply brands and graders.
-- The owner adds advertisers in the app (Profile › Featured shops). Each shows as a "Featured shop · Ad" card on the
-- places picked (home, market, deals, card). The app counts views (once per person per place per day) and clicks,
-- per advertiser per day, so the owner can send each one a monthly report.
-- Needs 2026-11-29-earn.sql (_me_owner, the 'store' picture bucket). Safe to run more than once.

create table if not exists public.sponsors (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 60),
  tagline text check (tagline is null or length(tagline) <= 90),
  url text not null check (url ~* '^https://[^ ]+$' and length(url) <= 300),
  logo text check (logo is null or length(logo) <= 300),          -- a path in the 'store' bucket, or an https address
  places text[] not null default '{home,market,deals,card}',
  active boolean not null default true,
  starts date,
  ends date,                                                       -- shown up to and including this day (Melbourne)
  note text check (note is null or length(note) <= 300),           -- owner only: price, contact, what was agreed
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.sponsors enable row level security;
-- everyone sees the ones running today; the owner sees all (the note column is only read through owner_sponsors)
create or replace function public._mel_day() returns date language sql stable set search_path = '' as $$ select (now() at time zone 'Australia/Melbourne')::date $$;
drop policy if exists "running" on public.sponsors;
create policy "running" on public.sponsors for select to anon, authenticated
  using ((active and (starts is null or starts <= public._mel_day()) and (ends is null or ends >= public._mel_day())) or public._me_owner());
revoke all on public.sponsors from anon, authenticated;
grant select (id, name, tagline, url, logo, places, active, starts, ends) on public.sponsors to anon, authenticated;
grant all on public.sponsors to service_role;

create table if not exists public.sponsor_days (
  sponsor_id uuid not null references public.sponsors on delete cascade,
  day date not null,
  place text not null,
  views integer not null default 0,
  clicks integer not null default 0,
  primary key (sponsor_id, day, place)
);
alter table public.sponsor_days enable row level security;
revoke all on public.sponsor_days from anon, authenticated;
grant all on public.sponsor_days to service_role;

-- the app counts a view or a click (anyone, signed in or not)
drop function if exists public.sponsor_hit(uuid, text, text);
create function public.sponsor_hit(sid uuid, spot text, what text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if what not in ('view', 'click') or spot not in ('home', 'market', 'deals', 'card') then return; end if;
  if not exists (select 1 from public.sponsors s where s.id = sid and s.active) then return; end if;
  insert into public.sponsor_days as d (sponsor_id, day, place, views, clicks)
  values (sid, public._mel_day(), spot, (what = 'view')::int, (what = 'click')::int)
  on conflict (sponsor_id, day, place) do update
    set views = d.views + (what = 'view')::int, clicks = d.clicks + (what = 'click')::int;
end $$;

-- owner: every advertiser with this month's and last month's numbers
create or replace function public.owner_sponsors() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m0 date := date_trunc('month', public._mel_day())::date; m1 date := (date_trunc('month', public._mel_day()) - interval '1 month')::date;
begin
  if not public._me_owner() then raise exception 'Only the owner can see this'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', s.id, 'name', s.name, 'tagline', s.tagline, 'url', s.url, 'logo', s.logo, 'places', s.places, 'active', s.active,
      'starts', s.starts, 'ends', s.ends, 'note', s.note, 'created_at', s.created_at,
      'month', (select jsonb_build_object('views', coalesce(sum(views), 0), 'clicks', coalesce(sum(clicks), 0)) from public.sponsor_days d where d.sponsor_id = s.id and d.day >= m0),
      'last', (select jsonb_build_object('views', coalesce(sum(views), 0), 'clicks', coalesce(sum(clicks), 0)) from public.sponsor_days d where d.sponsor_id = s.id and d.day >= m1 and d.day < m0),
      'by_place', (select coalesce(jsonb_object_agg(place, jsonb_build_object('views', v, 'clicks', c)), '{}'::jsonb)
                   from (select place, sum(views) v, sum(clicks) c from public.sponsor_days d where d.sponsor_id = s.id and d.day >= m0 group by place) x)
    ) order by s.active desc, s.created_at desc) from public.sponsors s), '[]'::jsonb);
end $$;

create or replace function public.owner_save_sponsor(s jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare sid uuid := nullif(s->>'id', '')::uuid; pl text[];
begin
  if not public._me_owner() then raise exception 'Only the owner can change this'; end if;
  select coalesce(array_agg(x), '{}') into pl from jsonb_array_elements_text(coalesce(s->'places', '[]'::jsonb)) x where x in ('home', 'market', 'deals', 'card');
  if sid is null then
    insert into public.sponsors (name, tagline, url, logo, places, active, starts, ends, note)
    values (btrim(s->>'name'), nullif(btrim(s->>'tagline'), ''), btrim(s->>'url'), nullif(s->>'logo', ''), pl, coalesce((s->>'active')::boolean, true),
            nullif(s->>'starts', '')::date, nullif(s->>'ends', '')::date, nullif(btrim(s->>'note'), ''))
    returning id into sid;
  else
    update public.sponsors set name = btrim(s->>'name'), tagline = nullif(btrim(s->>'tagline'), ''), url = btrim(s->>'url'), logo = nullif(s->>'logo', ''),
      places = pl, active = coalesce((s->>'active')::boolean, true), starts = nullif(s->>'starts', '')::date, ends = nullif(s->>'ends', '')::date,
      note = nullif(btrim(s->>'note'), ''), updated_at = now()
    where id = sid;
  end if;
  return sid;
end $$;

create or replace function public.owner_delete_sponsor(sid uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public._me_owner() then raise exception 'Only the owner can change this'; end if;
  delete from public.sponsors where id = sid;
end $$;

-- owner: one advertiser's day-by-day numbers for a month (for the report)
create or replace function public.owner_sponsor_days(sid uuid, month date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public._me_owner() then raise exception 'Only the owner can see this'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('day', day, 'views', v, 'clicks', c) order by day)
    from (select day, sum(views) v, sum(clicks) c from public.sponsor_days
          where sponsor_id = sid and day >= date_trunc('month', month)::date and day < (date_trunc('month', month) + interval '1 month')::date group by day) x), '[]'::jsonb);
end $$;

revoke all on function public.sponsor_hit(uuid, text, text) from public;
grant execute on function public.sponsor_hit(uuid, text, text) to anon, authenticated;
do $$ declare f text; begin
  foreach f in array array['owner_sponsors()', 'owner_save_sponsor(jsonb)', 'owner_delete_sponsor(uuid)', 'owner_sponsor_days(uuid, date)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

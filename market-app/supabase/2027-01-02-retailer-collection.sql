-- Shop collection (2 Jan 2027): one shared memory of how each shop has answered, and no limit of 12 shops.
-- Adds three tables nobody can read from the app, two functions for the restock bot (same feed key as the Restocks feed)
-- and one for the owner. Changes no existing table. Safe to run again. Undo: 2027-01-02-retailer-collection-rollback.sql

-- what every copy of the bot must respect, one row per shop address
create table if not exists public.retailer_state (
  host text primary key,
  cooldown double precision not null default 0,     -- nobody asks the shop anything until then (unix time)
  why text,
  set_at double precision not null default 0,       -- when that was decided
  cleared double precision not null default 0,      -- a person said "try again" at this time: anything decided before is void
  suspended double precision not null default 0,    -- the shop refused access: no requests until a person lifts it
  suspended_why text,
  updated_at timestamptz not null default now()
);
-- what each copy has seen (requests, refusals, last complete list...), for the owner's report
create table if not exists public.retailer_health (
  host text not null,
  worker text not null,
  health jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (host, worker)
);
-- who is reading which shop's list right now
create table if not exists public.retailer_leases (
  name text primary key,
  worker text not null,
  until_at timestamptz not null
);
alter table public.retailer_state enable row level security;
alter table public.retailer_health enable row level security;
alter table public.retailer_leases enable row level security;
revoke all on public.retailer_state, public.retailer_health, public.retailer_leases from anon, authenticated;
grant all on public.retailer_state, public.retailer_health, public.retailer_leases to service_role;

create or replace function public._bot_key_ok(p_token text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(p_token is not null and encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
                  = (select value from public.app_keys where name = 'bot_feed_sha'), false)
$$;
revoke all on function public._bot_key_ok(text) from public, anon, authenticated;

-- A copy sends what it knows and gets back what everyone knows. The LATER cooldown wins, never the earlier one.
create or replace function public.bot_retailer_sync(p_token text, p_worker text, p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r jsonb; h text; far double precision := extract(epoch from now()) + 400 * 86400;
begin
  if not public._bot_key_ok(p_token) then raise exception 'Not allowed'; end if;
  if p_worker is null or p_worker !~ '^[a-z0-9_-]{1,30}$' then raise exception 'Bad worker'; end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 1000
     or pg_column_size(p_rows) > 4000000 then raise exception 'Bad rows'; end if;
  for r in select value from jsonb_array_elements(p_rows) order by value ->> 'host' loop      -- one order: no deadlocks
    h := lower(r ->> 'host');
    continue when h is null or h !~ '^(platform:[a-z]{1,20}|[a-z0-9.-]{3,120})$';
    insert into public.retailer_state as s (host, cooldown, why, set_at, cleared, suspended, suspended_why)
    values (h, least(coalesce((r ->> 'cooldown')::double precision, 0), far), left(r ->> 'why', 40),
            coalesce((r ->> 'set_at')::double precision, 0), coalesce((r ->> 'cleared')::double precision, 0),
            coalesce((r ->> 'suspended')::double precision, 0), left(r ->> 'suspended_why', 200))
    on conflict (host) do update set
      cleared = greatest(s.cleared, excluded.cleared),
      cooldown = greatest(case when s.set_at > greatest(s.cleared, excluded.cleared) then s.cooldown else 0 end,
                          case when excluded.set_at > greatest(s.cleared, excluded.cleared) then excluded.cooldown else 0 end),
      why = case when excluded.set_at > greatest(s.cleared, excluded.cleared)
                  and (excluded.cooldown > s.cooldown or s.set_at <= greatest(s.cleared, excluded.cleared)) then excluded.why else s.why end,
      set_at = case when excluded.set_at > greatest(s.cleared, excluded.cleared)
                  and (excluded.cooldown > s.cooldown or s.set_at <= greatest(s.cleared, excluded.cleared)) then excluded.set_at else s.set_at end,
      suspended = greatest(case when s.suspended > greatest(s.cleared, excluded.cleared) then s.suspended else 0 end,
                           case when excluded.suspended > greatest(s.cleared, excluded.cleared) then excluded.suspended else 0 end),
      suspended_why = case when excluded.suspended > s.suspended then excluded.suspended_why else s.suspended_why end,
      updated_at = now();
    insert into public.retailer_health as x (host, worker, health) values (h, p_worker, coalesce(r -> 'health', '{}'::jsonb))
    on conflict (host, worker) do update set health = excluded.health, updated_at = now();
  end loop;
  return coalesce((select jsonb_agg(jsonb_build_object('host', s.host, 'cooldown', s.cooldown, 'why', s.why, 'set_at', s.set_at,
      'cleared', s.cleared, 'suspended', s.suspended, 'suspended_why', s.suspended_why,
      'health', jsonb_build_object('scan', (select x.health -> 'scan' from public.retailer_health x
         where x.host = s.host and x.health #>> '{scan,complete}' is not null
         order by (x.health #>> '{scan,complete}')::double precision desc limit 1))) order by s.host)
    from public.retailer_state s), '[]'::jsonb);
end $$;
revoke all on function public.bot_retailer_sync(text, text, jsonb) from public;
grant execute on function public.bot_retailer_sync(text, text, jsonb) to anon, authenticated, service_role;

-- true = this copy may do p_name for p_ttl seconds; false = another copy is doing it. p_ttl 0 = finished.
create or replace function public.bot_retailer_lease(p_token text, p_worker text, p_name text, p_ttl integer) returns boolean
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if not public._bot_key_ok(p_token) then raise exception 'Not allowed'; end if;
  if p_worker is null or p_worker !~ '^[a-z0-9_-]{1,30}$' or p_name is null or length(p_name) not between 1 and 160
     or p_ttl is null or p_ttl not between 0 and 7200 then raise exception 'Bad lease'; end if;
  if p_ttl = 0 then
    delete from public.retailer_leases where name = p_name and worker = p_worker;
    return true;
  end if;
  insert into public.retailer_leases as l (name, worker, until_at) values (p_name, p_worker, now() + make_interval(secs => p_ttl))
  on conflict (name) do update set worker = excluded.worker, until_at = excluded.until_at
  where l.until_at < now() or l.worker = excluded.worker;
  get diagnostics n = row_count;
  return n = 1;
end $$;
revoke all on function public.bot_retailer_lease(text, text, text, integer) from public;
grant execute on function public.bot_retailer_lease(text, text, text, integer) to anon, authenticated, service_role;

-- the owner's private report
create or replace function public.owner_retailer_health() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if public._me_owner() is not true then raise exception 'Only the owner can see this'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('host', s.host, 'cooldown', s.cooldown, 'why', s.why,
      'suspended', s.suspended, 'suspended_why', s.suspended_why, 'seen', (select jsonb_object_agg(x.worker,
        x.health || jsonb_build_object('updated_at', x.updated_at)) from public.retailer_health x where x.host = s.host)) order by s.host)
    from public.retailer_state s), '[]'::jsonb);
end $$;
revoke all on function public.owner_retailer_health() from public, anon;
grant execute on function public.owner_retailer_health() to authenticated, service_role;

-- The shop readings function as it was (16 Dec 2026), without the limit of 12 shops: same name, arguments and answer. 2,000 is
-- only there so a leaked key can't fill the table.
create or replace function public.bot_put_shop_prices(p_token text, p_shop text, p_base text, p_read_at bigint, p_items jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare want text := (select value from public.app_keys where name = 'bot_feed_sha'); now_s bigint := extract(epoch from now())::bigint;
begin
  if want is null or p_token is null or encode(sha256(convert_to(p_token, 'UTF8')), 'hex') <> want then raise exception 'Not allowed'; end if;
  if p_shop is null or length(p_shop) not between 1 and 60 or p_base is null or p_base !~ '^https://[a-z0-9.-]{4,80}$' then raise exception 'Bad shop'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 12000 then raise exception 'Send up to 12000 cards'; end if;
  if p_read_at is null or p_read_at > now_s + 600 or p_read_at < now_s - 14 * 86400 then raise exception 'Bad reading time'; end if;
  if not exists (select 1 from public.shop_reads s where s.shop = p_shop) and (select count(*) from public.shop_reads) >= 2000 then
    raise exception 'Too many shops';
  end if;
  insert into public.shop_reads as s (shop, base, read_at, items, updated_at)
  values (p_shop, p_base, p_read_at, p_items, now())
  on conflict (shop) do update set base = excluded.base, read_at = excluded.read_at, items = excluded.items, updated_at = now()
  where excluded.read_at >= s.read_at;      -- an older reading never replaces a newer one
  return jsonb_array_length(p_items);
end $$;
revoke all on function public.bot_put_shop_prices(text, text, text, bigint, jsonb) from public;
grant execute on function public.bot_put_shop_prices(text, text, text, bigint, jsonb) to anon, authenticated, service_role;

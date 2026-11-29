-- One Piece Market: making money (29 Nov 2026). Paste into Supabase > SQL Editor > New query, then Run. Safe to run again.
-- Needs the rewards update (owners) and the restocks update first.
--
--   app_settings     public switches and IDs the owner sets in the app (Profile > Settings > Earn): affiliate IDs,
--                    payment links, Pro on/off. Everyone can read them, so never put a secret key here.
--   members          who has Pro and until when (written by stripe_sync.py on GitHub, or gifted by the owner)
--   store_listings   cards and sealed product the owner sells (anyone can see live ones, even signed out)
--   store_requests   "I'd like to buy this" messages from signed-in people to the owner
--   store_payments   "Buy now" payments matched by stripe_sync.py (buyer, address, what to post)
--   storage bucket 'store'  listing photos, public, only the owner can upload
--
-- Pro stays switched off until the owner turns it on: while it's off, everyone keeps every feature as before.
-- With Pro on: restocks from shops and the watcher show 10 minutes sooner for Pro (and the owner), eBay deal
-- alerts run for Pro members, and Pro tracked cards go first in the daily eBay sold-price lookups.

-- ---------- helpers ----------
create or replace function public._me_owner() returns boolean
language sql stable security definer set search_path = '' as $$ select auth.uid() is not null and public._is_owner(auth.uid()) $$;

create table if not exists public.app_settings (
  key text primary key check (key ~ '^[a-z_]{2,40}$'),
  value jsonb,
  updated_at timestamptz not null default now()
);
alter table public.app_settings enable row level security;
drop policy if exists "anyone reads" on public.app_settings;
create policy "anyone reads" on public.app_settings for select to anon, authenticated using (true);
grant select on public.app_settings to anon, authenticated;
grant all on public.app_settings to service_role;

create or replace function public._setting(k text) returns jsonb
language sql stable security definer set search_path = '' as $$ select value from public.app_settings where key = k $$;
create or replace function public._pro_live() returns boolean
language sql stable security definer set search_path = '' as $$ select coalesce(public._setting('pro_live') = 'true'::jsonb, false) $$;

create table if not exists public.members (
  user_id uuid primary key references auth.users on delete cascade,
  source text not null check (source in ('stripe','gift')),
  until timestamptz not null,
  status text,                         -- Stripe's word: active, trialing, past_due, canceled…
  stripe_sub text unique,
  stripe_customer text,
  note text check (note is null or length(note) <= 200),
  updated_at timestamptz not null default now()
);
alter table public.members enable row level security;
drop policy if exists "own row" on public.members;
create policy "own row" on public.members for select to authenticated using (user_id = auth.uid());
grant select on public.members to authenticated;
grant all on public.members to service_role;

-- true = this person gets Pro features. While Pro is switched off, that's everyone.
create or replace function public._has_pro(uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select not public._pro_live()
      or (uid is not null and (public._is_owner(uid) or exists (select 1 from public.members m where m.user_id = uid and m.until > now())))
$$;

-- ---------- settings (owner only) ----------
create or replace function public.owner_set_setting(k text, v jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare s text := case when jsonb_typeof(v) = 'string' then v #>> '{}' else null end;
begin
  if not public._me_owner() then raise exception 'Only the owner can change this'; end if;
  if k not in ('ebay_campid','tcg_link','pro_live','pro_link','pro_portal','pro_price','store_live','store_note') then raise exception 'Unknown setting'; end if;
  if v is null or v = 'null'::jsonb or s = '' then delete from public.app_settings where key = k; return; end if;
  if k in ('pro_live','store_live') and jsonb_typeof(v) <> 'boolean' then raise exception 'Use on or off'; end if;
  if k = 'ebay_campid' and (s is null or s !~ '^[0-9]{10}$') then raise exception 'The eBay Partner Network campaign ID is 10 digits'; end if;
  if k = 'tcg_link' and (s is null or s !~ '^https://' or position('{url}' in s) = 0) then raise exception 'Paste your TCGplayer affiliate link with {url} where the page address goes'; end if;
  if k in ('pro_link','pro_portal') and (s is null or s !~ '^https://') then raise exception 'Paste a link starting with https://'; end if;
  if k in ('pro_price','store_note') and (s is null or length(s) > case when k = 'pro_price' then 40 else 400 end) then raise exception 'Too long'; end if;
  if k = 'pro_live' and v = 'true'::jsonb and public._setting('pro_link') is null then raise exception 'Add the Pro payment link first'; end if;
  insert into public.app_settings (key, value, updated_at) values (k, v, now())
  on conflict (key) do update set value = excluded.value, updated_at = now();
end $$;

-- ---------- Pro ----------
create or replace function public.my_plan() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'live', public._pro_live(),
    'owner', public._is_owner(auth.uid()),
    'member', coalesce(m.until > now(), false),
    'until', m.until, 'source', m.source, 'status', m.status)
  from (select 1) one left join public.members m on m.user_id = auth.uid()
$$;

-- gift Pro to a friend or tester for some days (0 = take it away). Stripe members are left alone.
create or replace function public.owner_gift_pro(email text, days integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid; m record;
begin
  if not public._me_owner() then raise exception 'Only the owner can do this'; end if;
  if days is null or days < 0 or days > 3660 then raise exception 'Days must be 0 to 3660'; end if;
  select id into uid from auth.users where lower(auth.users.email) = lower(btrim(owner_gift_pro.email));
  if uid is null then raise exception 'No account with that email'; end if;
  select * into m from public.members where user_id = uid;
  if m.user_id is not null and m.source = 'stripe' and m.until > now() then raise exception 'They already pay for Pro'; end if;
  if days = 0 then delete from public.members where user_id = uid and source = 'gift'; return jsonb_build_object('until', null); end if;
  insert into public.members (user_id, source, until, status, note, updated_at)
  values (uid, 'gift', greatest(coalesce(m.until, now()), now()) + make_interval(days => days), 'gift', 'Gift from the owner', now())
  on conflict (user_id) do update set source = 'gift', until = excluded.until, status = 'gift', stripe_sub = null, updated_at = now();
  return jsonb_build_object('until', (select until from public.members where user_id = uid));
end $$;

create or replace function public.owner_members() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public._me_owner() then raise exception 'Only the owner can see this'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('email', u.email, 'source', m.source, 'until', m.until, 'status', m.status, 'active', m.until > now()) order by m.until desc)
    from public.members m join auth.users u on u.id = m.user_id), '[]'::jsonb);
end $$;

-- ---------- store ----------
create table if not exists public.store_listings (
  id uuid primary key default gen_random_uuid(),
  k text check (k is null or length(k) <= 40),             -- card key (t:123 / u:…) when it's a catalogue card
  owned_id text check (owned_id is null or length(owned_id) <= 60),   -- the collection entry it came from
  title text not null check (length(title) between 2 and 120),
  kind text not null default 'single' check (kind in ('single','sealed','graded','other')),
  cond text check (cond is null or length(cond) <= 30),
  lang text check (lang is null or length(lang) <= 10),
  grade text check (grade is null or length(grade) <= 30),
  price numeric not null check (price > 0 and price < 1000000),   -- A$, each
  qty integer not null default 1 check (qty between 0 and 999),
  photos text[] not null default '{}' check (cardinality(photos) <= 4),
  note text check (note is null or length(note) <= 1000),
  pay_link text check (pay_link is null or pay_link ~ '^https://'),
  status text not null default 'live' check (status in ('live','hidden','sold')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  sold_at timestamptz
);
create index if not exists store_listings_live on public.store_listings (created_at desc) where status = 'live';
alter table public.store_listings enable row level security;
drop policy if exists "live ones" on public.store_listings;
create policy "live ones" on public.store_listings for select to anon, authenticated using (status = 'live' or public._me_owner());
grant select on public.store_listings to anon, authenticated;
grant all on public.store_listings to service_role;

create table if not exists public.store_requests (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.store_listings on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  email text,
  offer numeric check (offer is null or (offer > 0 and offer < 1000000)),
  qty integer not null default 1 check (qty between 1 and 99),
  message text check (message is null or length(message) <= 600),
  status text not null default 'new' check (status in ('new','replied','done','declined')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  notified_at timestamptz
);
alter table public.store_requests add column if not exists notified_at timestamptz;
create index if not exists store_requests_new on public.store_requests (created_at desc) where status = 'new';
alter table public.store_requests enable row level security;
drop policy if exists "own requests" on public.store_requests;
create policy "own requests" on public.store_requests for select to authenticated using (user_id = auth.uid());
grant select on public.store_requests to authenticated;
grant all on public.store_requests to service_role;

create or replace function public.owner_save_listing(l jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare lid uuid := nullif(l->>'id', '')::uuid; st text := coalesce(nullif(l->>'status', ''), 'live');
begin
  if not public._me_owner() then raise exception 'Only the owner can sell here'; end if;
  if lid is null then
    insert into public.store_listings (k, owned_id, title, kind, cond, lang, grade, price, qty, photos, note, pay_link, status, sold_at)
    values (public._nz(l->>'k'), public._nz(l->>'owned_id'), btrim(l->>'title'), coalesce(public._nz(l->>'kind'), 'single'), public._nz(l->>'cond'),
            public._nz(l->>'lang'), public._nz(l->>'grade'), (l->>'price')::numeric, coalesce((l->>'qty')::integer, 1),
            coalesce(array(select jsonb_array_elements_text(coalesce(l->'photos', '[]'::jsonb))), '{}'), public._nz(l->>'note'), public._nz(l->>'pay_link'),
            st, case when st = 'sold' then now() end)
    returning id into lid;
  else
    update public.store_listings set k = public._nz(l->>'k'), owned_id = public._nz(l->>'owned_id'), title = btrim(l->>'title'),
      kind = coalesce(public._nz(l->>'kind'), 'single'), cond = public._nz(l->>'cond'), lang = public._nz(l->>'lang'), grade = public._nz(l->>'grade'),
      price = (l->>'price')::numeric, qty = coalesce((l->>'qty')::integer, 1),
      photos = coalesce(array(select jsonb_array_elements_text(coalesce(l->'photos', '[]'::jsonb))), '{}'),
      note = public._nz(l->>'note'), pay_link = public._nz(l->>'pay_link'), status = st,
      sold_at = case when st = 'sold' then coalesce(sold_at, now()) else null end, updated_at = now()
    where id = lid;
    if not found then raise exception 'Listing not found'; end if;
  end if;
  return lid;
end $$;

create or replace function public.owner_listing_status(lid uuid, new_status text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public._me_owner() then raise exception 'Only the owner can do this'; end if;
  if new_status = 'deleted' then delete from public.store_listings where id = lid; return; end if;
  if new_status not in ('live','hidden','sold') then raise exception 'Unknown status'; end if;
  update public.store_listings set status = new_status, updated_at = now(),
    sold_at = case when new_status = 'sold' then coalesce(sold_at, now()) else null end where id = lid;
end $$;

-- a signed-in person asks to buy (or offers). One open request per listing per person; 10 a day at most.
create or replace function public.ask_listing(lid uuid, msg text, offer numeric, qty integer default 1) returns uuid
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); l record; rid uuid;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  select * into l from public.store_listings where id = lid;
  if l.id is null or l.status <> 'live' or l.qty < 1 then raise exception 'This one isn''t for sale any more'; end if;
  if (select count(*) from public.store_requests r where r.user_id = uid and r.created_at > now() - interval '1 day') >= 10 then
    raise exception 'That''s a lot of requests today. Try again tomorrow.'; end if;
  if ask_listing.offer is not null and (ask_listing.offer <= 0 or ask_listing.offer >= 1000000) then raise exception 'Check the offer'; end if;
  select r.id into rid from public.store_requests r where r.listing_id = lid and r.user_id = uid and r.status = 'new';
  if rid is not null then
    update public.store_requests set message = left(btrim(msg), 600), offer = ask_listing.offer, qty = greatest(1, least(coalesce(ask_listing.qty, 1), 99)),
      updated_at = now(), notified_at = null where id = rid;
    return rid;
  end if;
  insert into public.store_requests (listing_id, user_id, email, offer, qty, message)
  values (lid, uid, (select email from auth.users where id = uid), ask_listing.offer, greatest(1, least(coalesce(ask_listing.qty, 1), 99)), left(btrim(msg), 600))
  returning id into rid;
  return rid;
end $$;

create or replace function public.owner_requests() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public._me_owner() then raise exception 'Only the owner can see this'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'listing_id', r.listing_id, 'title', l.title, 'price', l.price, 'email', r.email,
      'offer', r.offer, 'qty', r.qty, 'message', r.message, 'status', r.status, 'created_at', r.created_at) order by (r.status = 'new') desc, r.created_at desc)
    from public.store_requests r join public.store_listings l on l.id = r.listing_id where r.created_at > now() - interval '120 days'), '[]'::jsonb);
end $$;

create or replace function public.owner_request_status(rid uuid, new_status text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public._me_owner() then raise exception 'Only the owner can do this'; end if;
  if new_status not in ('new','replied','done','declined') then raise exception 'Unknown status'; end if;
  update public.store_requests set status = new_status, updated_at = now() where id = rid;
end $$;

-- "Buy now" payments (Stripe payment links on listings), written by stripe_sync.py: who paid and where to post it
create table if not exists public.store_payments (
  session_id text primary key,
  listing_id uuid references public.store_listings on delete set null,
  title text,
  amount numeric,                      -- A$ paid, postage included
  qty integer not null default 1,
  email text,
  name text,
  address jsonb,
  status text not null default 'paid' check (status in ('paid','sent','refunded')),
  paid_at timestamptz not null default now()
);
alter table public.store_payments enable row level security;   -- no policies: the owner reads them through owner_payments()
revoke all on public.store_payments from anon, authenticated;
grant all on public.store_payments to service_role;

create or replace function public.owner_payments() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public._me_owner() then raise exception 'Only the owner can see this'; end if;
  return coalesce((select jsonb_agg(to_jsonb(p) order by (p.status = 'paid') desc, p.paid_at desc) from public.store_payments p
    where p.paid_at > now() - interval '180 days'), '[]'::jsonb);
end $$;
create or replace function public.owner_payment_status(sid text, new_status text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public._me_owner() then raise exception 'Only the owner can do this'; end if;
  if new_status not in ('paid','sent','refunded') then raise exception 'Unknown status'; end if;
  update public.store_payments set status = new_status where session_id = sid;
end $$;

-- a paid "Buy now": one less in stock, sold when none are left (stripe_sync.py calls this once per payment)
create or replace function public.record_store_payment(p jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
declare lid uuid := nullif(p->>'listing_id', '')::uuid; n integer := greatest(coalesce((p->>'qty')::integer, 1), 1);
begin
  insert into public.store_payments (session_id, listing_id, title, amount, qty, email, name, address, paid_at)
  values (p->>'session_id', lid, (select title from public.store_listings where id = lid), (p->>'amount')::numeric, n, p->>'email', p->>'name', p->'address',
          coalesce((p->>'paid_at')::timestamptz, now()))
  on conflict (session_id) do nothing;
  if not found then return false; end if;
  update public.store_listings set qty = greatest(qty - n, 0), updated_at = now(),
    status = case when qty - n <= 0 then 'sold' else status end, sold_at = case when qty - n <= 0 then now() else sold_at end
  where id = lid;
  return true;
end $$;

-- listing photos: a public bucket, only the owner can add or remove
insert into storage.buckets (id, name, public) values ('store', 'store', true) on conflict (id) do update set public = true;
drop policy if exists "store owner write" on storage.objects;
drop policy if exists "store owner update" on storage.objects;
drop policy if exists "store owner delete" on storage.objects;
create policy "store owner write" on storage.objects for insert to authenticated with check (bucket_id = 'store' and public._me_owner());
create policy "store owner update" on storage.objects for update to authenticated using (bucket_id = 'store' and public._me_owner());
create policy "store owner delete" on storage.objects for delete to authenticated using (bucket_id = 'store' and public._me_owner());

-- ---------- owner summary for the Earn page ----------
create or replace function public.owner_earn_stats() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public._me_owner() then raise exception 'Only the owner can see this'; end if;
  return jsonb_build_object(
    'clicks', coalesce((select jsonb_object_agg(name, n) from (select name, sum(n)::integer n from public.usage
                 where name in ('buy_tcg','buy_ebay','store','listing','store_ask','store_pay','pro','pro_start') and day > public._mel_today() - 30 group by name) q), '{}'::jsonb),
    'listings', (select count(*) from public.store_listings where status = 'live'),
    'sold30', (select count(*) from public.store_listings where status = 'sold' and sold_at > now() - interval '30 days'),
    'sold30_value', (select coalesce(sum(price), 0) from public.store_listings where status = 'sold' and sold_at > now() - interval '30 days'),
    'requests_new', (select count(*) from public.store_requests where status = 'new'),
    'paid_to_send', (select count(*) from public.store_payments where status = 'paid'),
    'members', (select count(*) from public.members where until > now()),
    'paying', (select count(*) from public.members where until > now() and source = 'stripe'));
end $$;

-- ---------- restocks: Pro sees shop and watcher posts 10 minutes sooner (only while Pro is on) ----------
create or replace function public.restock_feed(st text default null, lim integer default 60) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x order by x->>'created_at' desc), '[]'::jsonb) from (
    select jsonb_build_object(
      'id', p.id, 'source', p.source, 'k', p.k, 'title', p.title, 'kind', p.kind, 'price', p.price,
      'store', p.store, 'chain', p.chain, 'suburb', p.suburb, 'state', p.state, 'url', p.url, 'photo', p.photo, 'note', p.note,
      'created_at', p.created_at, 'expires_at', p.expires_at,
      'still', (select count(*) from public.restock_votes v where v.post_id = p.id and v.still),
      'gone', (select count(*) from public.restock_votes v where v.post_id = p.id and not v.still),
      'mine', p.user_id is not null and p.user_id = auth.uid(),
      'my_vote', (select v.still from public.restock_votes v where v.post_id = p.id and v.user_id = auth.uid()),
      'poster_bounty', case when p.user_id is null then null else public._bounty(p.user_id) end
    ) x
    from public.restock_posts p
    where not p.hidden and p.gone_at is null and p.expires_at > now()
      and (st is null or p.state = st or p.state = 'ONLINE')
      and (p.source = 'sighting' or p.created_at <= now() - interval '10 minutes' or public._has_pro(auth.uid()))
    order by p.created_at desc
    limit least(greatest(coalesce(lim, 60), 1), 200)
  ) q
$$;

-- how many newer posts are held back for me (0 for Pro, or while Pro is off)
create or replace function public.restock_held(st text default null) returns integer
language sql stable security definer set search_path = '' as $$
  select case when public._has_pro(auth.uid()) then 0 else (
    select count(*)::integer from public.restock_posts p
    where not p.hidden and p.gone_at is null and p.expires_at > now() and p.source <> 'sighting'
      and p.created_at > now() - interval '10 minutes' and (st is null or p.state = st or p.state = 'ONLINE')) end
$$;

create or replace function public.restock_targets(pid uuid) returns table (user_id uuid)
language plpgsql security definer set search_path = '' as $$
declare p record;
begin
  select * into p from public.restock_posts where id = pid;
  if p.id is null or p.hidden or p.gone_at is not null then return; end if;
  return query
  with want as (
    select a.user_id from public.restock_alerts a
    where a.enabled and p.kind = any(a.kinds) and p.source = any(a.sources)
      and (a.max_price is null or p.price is null or p.price <= a.max_price)
      and (cardinality(a.states) = 0 or p.state = any(a.states) or p.state = 'ONLINE')
      and a.user_id is distinct from p.user_id
      and exists (select 1 from public.push_subs s where s.user_id = a.user_id)
      and (p.source = 'sighting' or p.created_at <= now() - interval '10 minutes' or public._has_pro(a.user_id))
  ), ins as (
    insert into public.restock_sent (post_id, user_id) select pid, w.user_id from want w on conflict do nothing returning restock_sent.user_id
  )
  select ins.user_id from ins;
end $$;

-- usage counts: adds the store, Pro and buy-link clicks
create or replace function public.track(what text) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then return; end if;
  if what not in ('open','search','card_add','scan_add','alert_set','import','export','trade','deck','sets','sales','watchlist','rewards','shop','share','meta','promos','binders','movers','poster','restocks',
                  'buy_tcg','buy_ebay','store','listing','store_ask','store_pay','pro','pro_start') then return; end if;
  insert into public.usage (user_id, name, day) values (uid, what, public._mel_today())
  on conflict (user_id, name, day) do update set n = least(public.usage.n + 1, 500);
end $$;

-- ---------- who can call what ----------
do $$
declare f text;
begin
  foreach f in array array['_me_owner()','_setting(text)','_pro_live()','_has_pro(uuid)'] loop
    execute format('revoke all on function public.%s from public', f);
    execute format('grant execute on function public.%s to anon, authenticated, service_role', f);
  end loop;
  foreach f in array array['my_plan()','restock_feed(text, integer)','restock_held(text)'] loop
    execute format('revoke all on function public.%s from public', f);
    execute format('grant execute on function public.%s to anon, authenticated', f);
  end loop;
  foreach f in array array['owner_set_setting(text, jsonb)','owner_gift_pro(text, integer)','owner_members()','owner_save_listing(jsonb)',
                           'owner_listing_status(uuid, text)','ask_listing(uuid, text, numeric, integer)','owner_requests()','owner_request_status(uuid, text)',
                           'owner_earn_stats()','owner_payments()','owner_payment_status(text, text)','track(text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  revoke all on function public.record_store_payment(jsonb) from public, anon, authenticated;
  grant execute on function public.record_store_payment(jsonb) to service_role;
  revoke all on function public.restock_targets(uuid) from public, anon, authenticated;
  grant execute on function public.restock_targets(uuid) to service_role;
end $$;

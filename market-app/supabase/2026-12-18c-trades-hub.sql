-- OneMate: Market › Trades (18 Dec 2026): matches for you, a community feed, wanted cards and trust badges.
-- Paste into Supabase > SQL Editor > New query, then Run. Safe to run again.
-- Needs 2026-12-02-traders.sql and 2026-12-15c-trade-safety.sql first (2026-12-18-verified-consign.sql is optional:
-- without it nobody has a "verified trades" count yet).
--
--   trade_wants      cards a person says they're after (12 at most). Shown to others only while that person's trade
--                    list is on and findable, next to the same name and place they already chose to show.
--   trade_proofs     one "binder sighted" photo per person: a page of their trade binder beside a handwritten note
--                    of their trade name and the date. The owner glances at it and says yes or no. Yes shows
--                    "Binder sighted · 18 Dec" beside their name. It means the owner saw that photo; it does not
--                    vouch for any card's authenticity or condition.
--   trade_hub(keys)  everything the Trades tab shows, in one call: people whose trade lists hold cards you're after
--                    (keys = your watchlist + missing binder slots, sent by the app), people after cards on YOUR
--                    trade list, and the feed (lists put up or updated, wanted cards, verified trades completed).
--   find_traders / trade_place   as before, plus each person's trust line (sighted date, verified trades, trades agreed).
-- Nothing here shows anyone's email, watchlist, prices paid, notes or photos. Blocks and bans apply everywhere.

-- ---------- wanted cards ----------
create table if not exists public.trade_wants (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  card text not null check (card ~ '^[tj]:[^[:space:]]{1,60}$'),
  created_at timestamptz not null default now(),
  primary key (user_id, card)
);
create index if not exists trade_wants_card on public.trade_wants (card);
alter table public.trade_wants enable row level security;
revoke all on public.trade_wants from anon, authenticated;
grant all on public.trade_wants to service_role;

-- add or remove one of your wanted cards; returns your list, newest first
create or replace function public.set_want(p_card text, p_on boolean default true) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Sign in first'; end if;
  if p_on then
    if p_card is null or p_card !~ '^[tj]:[^[:space:]]{1,60}$' then raise exception 'Pick a card from the catalogue'; end if;
    if exists (select 1 from public.trade_bans b where b.user_id = uid) then raise exception 'Trading is switched off for this account'; end if;
    if not exists (select 1 from public.trade_wants w where w.user_id = uid and w.card = p_card)
       and (select count(*) from public.trade_wants w where w.user_id = uid) >= 12 then
      raise exception 'That’s 12 wanted cards: take one off first'; end if;
    insert into public.trade_wants (user_id, card) values (uid, p_card) on conflict (user_id, card) do nothing;
  else
    delete from public.trade_wants w where w.user_id = uid and w.card = p_card;
  end if;
  return coalesce((select jsonb_agg(w.card order by w.created_at desc) from public.trade_wants w where w.user_id = uid), '[]'::jsonb);
end $$;
revoke all on function public.set_want(text, boolean) from public, anon;
grant execute on function public.set_want(text, boolean) to authenticated;

-- ---------- "binder sighted" photo ----------
create table if not exists public.trade_proofs (
  user_id uuid primary key references auth.users on delete cascade,
  path text not null,
  status text not null default 'new' check (status in ('new', 'ok', 'no')),
  note text check (note is null or length(note) <= 200),
  sent_at timestamptz not null default now(),
  seen_at timestamptz,
  sighted_at timestamptz,
  notified_at timestamptz
);
alter table public.trade_proofs enable row level security;
revoke all on public.trade_proofs from anon, authenticated;
grant all on public.trade_proofs to service_role;

-- the photos: private. You can add and remove your own; only you and the owner can open them.
insert into storage.buckets (id, name, public) values ('proofs', 'proofs', false) on conflict (id) do update set public = false;
drop policy if exists "proofs read" on storage.objects;
drop policy if exists "proofs write" on storage.objects;
drop policy if exists "proofs delete" on storage.objects;
create policy "proofs read" on storage.objects for select to authenticated
  using (bucket_id = 'proofs' and ((storage.foldername(name))[1] = auth.uid()::text or public._me_owner()));
create policy "proofs write" on storage.objects for insert to authenticated
  with check (bucket_id = 'proofs' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "proofs delete" on storage.objects for delete to authenticated
  using (bucket_id = 'proofs' and ((storage.foldername(name))[1] = auth.uid()::text or public._me_owner()));

-- send (or replace) your photo. A badge you already have stays until the new photo is answered.
create or replace function public.send_proof(p_path text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Sign in first'; end if;
  if p_path is null or p_path !~ ('^' || uid::text || '/[A-Za-z0-9_.-]{1,80}$') then raise exception 'That photo didn’t upload properly. Try again.'; end if;
  if not exists (select 1 from public.trade_lists t where t.user_id = uid and t.live) then raise exception 'Switch your trade list on first'; end if;
  if exists (select 1 from public.trade_bans b where b.user_id = uid) then raise exception 'Trading is switched off for this account'; end if;
  insert into public.trade_proofs (user_id, path) values (uid, p_path)
  on conflict (user_id) do update set path = excluded.path, status = 'new', note = null, sent_at = now(), seen_at = null, notified_at = null;
  return public.my_proof();
end $$;
create or replace function public.my_proof() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('status', p.status, 'note', p.note, 'sent_at', p.sent_at, 'sighted_at', p.sighted_at)
    from public.trade_proofs p where p.user_id = auth.uid()
$$;
revoke all on function public.send_proof(text) from public, anon;
revoke all on function public.my_proof() from public, anon;
grant execute on function public.send_proof(text) to authenticated;
grant execute on function public.my_proof() to authenticated;

-- owner: photos waiting first, then the answered ones
create or replace function public.owner_proofs() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public._me_owner() then raise exception 'Only the owner can see this'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('user_id', p.user_id, 'name', coalesce(public._trader_name(t), 'A OneMate collector'), 'place', t.place, 'state', t.state,
      'list', case when t.live then t.id end, 'email', u.email, 'path', p.path, 'status', p.status, 'note', p.note, 'sent_at', p.sent_at, 'seen_at', p.seen_at, 'sighted_at', p.sighted_at)
      order by (p.status = 'new') desc, p.sent_at desc)
    from public.trade_proofs p left join public.trade_lists t on t.user_id = p.user_id left join auth.users u on u.id = p.user_id), '[]'::jsonb);
end $$;
-- owner: yes (badge shows from today) or no (no badge; the note tells them why)
create or replace function public.owner_proof_set(p_user uuid, p_ok boolean, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public._me_owner() then raise exception 'Only the owner can change this'; end if;
  update public.trade_proofs set status = case when p_ok then 'ok' else 'no' end, seen_at = now(),
         sighted_at = case when p_ok then now() end, note = left(nullif(btrim(p_note), ''), 200)
   where user_id = p_user;
  if not found then raise exception 'Photo not found'; end if;
end $$;
revoke all on function public.owner_proofs() from public, anon;
revoke all on function public.owner_proof_set(uuid, boolean, text) from public, anon;
grant execute on function public.owner_proofs() to authenticated;
grant execute on function public.owner_proof_set(uuid, boolean, text) to authenticated;

-- ---------- trust line: { sighted, verified, agreed } ----------
-- sighted = the day the owner saw their binder photo; verified = verified trades finished; agreed = trade requests accepted
create or replace function public._trader_trust(uid uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v int := 0;
begin
  if to_regclass('public.verified_trades') is not null then
    execute 'select count(*) from public.verified_trades x where x.status = ''done'' and $1 in (x.a_user, x.b_user)' into v using uid;
  end if;
  return jsonb_build_object(
    'sighted', (select p.sighted_at from public.trade_proofs p where p.user_id = uid),
    'verified', v,
    'agreed', (select count(*) from public.trade_requests r where r.status = 'accepted' and uid in (r.from_user, r.to_user)));
end $$;
revoke all on function public._trader_trust(uuid) from public, anon, authenticated;

-- ---------- the Trades tab ----------
create or replace function public.trade_hub(keys text[] default '{}') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); me public.trade_lists; mine text[] := '{}'; matches jsonb := '[]'::jsonb; feed jsonb; done jsonb := '[]'::jsonb;
        people int; cards int; k text[] := coalesce(keys, '{}');
begin
  if cardinality(k) > 6000 then k := k[1:6000]; end if;
  if uid is not null then
    select * into me from public.trade_lists t where t.user_id = uid;
    if me.user_id is not null and me.live then
      select coalesce(array_agg(distinct o.card), '{}') into mine from public._trade_items(me) o where o.card is not null;
    end if;
    -- people who have what you're after, and / or are after what you have (both first)
    select coalesce(jsonb_agg(x order by ((x->>'has_n')::int > 0 and (x->>'wants_n')::int > 0) desc,
                                         (x->>'has_n')::int + (x->>'wants_n')::int desc, x->>'updated' desc), '[]'::jsonb) into matches
    from (
      select jsonb_build_object('id', t.id, 'name', public._trader_name(t), 'place', t.place, 'state', t.state, 'updated', t.updated_at,
               'trust', public._trader_trust(t.user_id),
               'has', coalesce(h.cards, '[]'::jsonb), 'has_n', coalesce(h.n, 0),
               'wants', coalesce(w.cards, '[]'::jsonb), 'wants_n', coalesce(w.n, 0)) x
        from public.trade_lists t
        left join lateral (
          select count(*)::int n, jsonb_agg(jsonb_build_object('id', s.id, 'card', s.card, 'qty', s.qty, 'cond', s.cond, 'lang', s.lang)) filter (where s.rn <= 8) cards
            from (select o.id, o.card, o.qty, o.cond, o.lang, row_number() over (order by o.name) rn
                    from public._trade_items(t) o where o.card = any(k)) s) h on true
        left join lateral (
          select count(*)::int n, jsonb_agg(s.card) filter (where s.rn <= 8) cards
            from (select q.card, row_number() over (order by q.created_at desc) rn
                    from public.trade_wants q where q.user_id = t.user_id and q.card = any(mine)) s) w on true
       where t.live and t.listed and t.user_id <> uid and not public._kept_apart(t.user_id, uid)
         and (coalesce(h.n, 0) > 0 or coalesce(w.n, 0) > 0)
       limit 40) s;
  end if;

  -- verified trades finished in the last 60 days (no names: only that it happened, and how many cards)
  if to_regclass('public.verified_trades') is not null then
    execute $q$ select coalesce(jsonb_agg(jsonb_build_object('t', 'done', 'at', v.updated_at, 'id', v.id,
                  'n', jsonb_array_length(v.a_items) + jsonb_array_length(v.b_items))), '[]'::jsonb)
                  from (select * from public.verified_trades x where x.status = 'done' and x.updated_at > now() - interval '60 days'
                         order by x.updated_at desc limit 10) v $q$ into done;
  end if;

  select coalesce(jsonb_agg(x order by x->>'at' desc), '[]'::jsonb) into feed from (
    select x from (
      -- trade lists put up or changed in the last 30 days
      select jsonb_build_object('t', 'list', 'at', t.updated_at, 'id', t.id, 'name', public._trader_name(t), 'place', t.place, 'state', t.state,
               'trust', public._trader_trust(t.user_id), 'count', c.n, 'cards', c.cards) x
        from public.trade_lists t
        cross join lateral (
          select coalesce(sum(s.qty), 0)::int n, coalesce(jsonb_agg(s.card) filter (where s.card is not null and s.rn <= 5), '[]'::jsonb) cards
            from (select o.card, o.qty, row_number() over (order by (o.card is null), o.updated_at desc) rn from public._trade_items(t) o) s) c
       where t.live and t.listed and t.user_id is distinct from uid and not public._kept_apart(t.user_id, uid)
         and t.updated_at > now() - interval '30 days' and c.n > 0
      union all
      -- wanted cards (one row per person), last 30 days
      select jsonb_build_object('t', 'want', 'at', w.at, 'id', t.id, 'name', public._trader_name(t), 'place', t.place, 'state', t.state,
               'trust', public._trader_trust(t.user_id), 'cards', w.cards,
               'yours', (select count(*) from public.trade_wants q where q.user_id = t.user_id and q.card = any(mine))) x
        from public.trade_lists t
        join lateral (select max(q.created_at) at, jsonb_agg(q.card order by q.created_at desc) cards
                        from public.trade_wants q where q.user_id = t.user_id and q.created_at > now() - interval '30 days') w on w.at is not null
       where t.live and t.listed and t.user_id is distinct from uid and not public._kept_apart(t.user_id, uid)
      union all
      select d from jsonb_array_elements(done) d
    ) u order by x->>'at' desc limit 40) f;

  select count(*)::int, coalesce(sum((select coalesce(sum(o.qty), 0) from public._trade_items(t) o)), 0)::int into people, cards
    from public.trade_lists t where t.live and t.listed and not public._kept_apart(t.user_id, uid);

  return jsonb_build_object('matches', matches, 'feed', feed, 'people', people, 'cards', cards,
    'me', case when uid is null then null else jsonb_build_object(
      'list', me.id, 'live', coalesce(me.live, false), 'listed', coalesce(me.live and me.listed, false), 'on_list', cardinality(mine),
      'wants', coalesce((select jsonb_agg(w.card order by w.created_at desc) from public.trade_wants w where w.user_id = uid), '[]'::jsonb),
      'waiting', (select count(*) from public.trade_requests r where r.to_user = uid and r.status = 'new'
                     and not exists (select 1 from public.trade_blocks b where b.user_id = uid and b.blocked = r.from_user)),
      'proof', public.my_proof(), 'trust', public._trader_trust(uid)) end);
end $$;
revoke all on function public.trade_hub(text[]) from public;
grant execute on function public.trade_hub(text[]) to anon, authenticated;

-- ---------- browse and the top of a list: now with the trust line ----------
-- sighted binders first, then newest
create or replace function public.find_traders(st text default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x order by (x->'trust'->>'sighted' is not null) desc, (x->>'updated') desc), '[]'::jsonb) from (
    select jsonb_build_object('id', t.id, 'name', public._trader_name(t), 'place', t.place, 'state', t.state, 'updated', t.updated_at,
             'count', (select coalesce(sum(o.qty), 0) from public._trade_items(t) o),
             'cards', (select coalesce(jsonb_agg(c.card), '[]'::jsonb) from (select o.card from public._trade_items(t) o where o.card is not null limit 6) c),
             'trust', public._trader_trust(t.user_id),
             'mine', t.user_id = auth.uid()) x
      from public.trade_lists t
     where t.live and t.listed and (st is null or st = '' or t.state = st) and (t.user_id = auth.uid() or not public._kept_apart(t.user_id, auth.uid()))
     order by t.updated_at desc limit 200) s
$$;
create or replace function public.trade_place(lid text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('place', t.place, 'state', t.state, 'listed', t.listed, 'trust', public._trader_trust(t.user_id))
    from public.trade_lists t where t.id = lid and (t.live or t.user_id = auth.uid())
$$;

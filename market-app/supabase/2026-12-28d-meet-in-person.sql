-- OneMate card photos and in-person trades (28 Dec 2026), testers only.
-- Paste into Supabase > SQL Editor > New query, then Run. Safe to run again.
-- Run after 2026-12-28c-ships.sql. If that file (or an older trade file) is run again, run this one after it.
--
--   card_proofs    photos of the actual card: front, back, beside a handwritten ship name and date, and a corner close-up.
--                  Files are in the private bucket 'cardproofs'. Seen by: you, the owner, testers who can see the card on your
--                  ship, and someone you're trading that card with. Changing which card an entry is, or deleting it, drops them.
--   trade_meets    one per accepted request: where and when, and the two confirmations.
--   How a meet finishes: each person ticks the card check, then gets a 6-digit code that lasts 5 minutes. You type (or scan)
--   the OTHER person's code. The trade is done only when both have. Five wrong tries and that code is dead.
--   Cards worth A$50 or more (or that we can't price) need photos before a time can be set. Swapping on the spot
--   doesn't: the cards are in your hands.
--   When it's done a copy of the photo list is kept for 90 days in case something turns out wrong.
--   The trust line gains "met": how many DIFFERENT people someone has finished a trade with in person, so two friends
--   trading back and forth can't run it up.

-- ---------- card photos ----------
create table if not exists public.card_proofs (
  user_id uuid not null references auth.users on delete cascade,
  owned_id text not null references public.owned on delete cascade,
  face text not null check (face in ('front', 'back', 'note', 'corners')),
  path text not null unique,
  etag text,
  at timestamptz not null default now(),
  primary key (owned_id, face)
);
create index if not exists card_proofs_user on public.card_proofs (user_id);
create index if not exists card_proofs_etag on public.card_proofs (etag) where etag is not null;
alter table public.card_proofs enable row level security;      -- no policies: the functions below are the only way in
revoke all on public.card_proofs from anon, authenticated;
grant all on public.card_proofs to service_role;

create table if not exists public.trade_meets (
  rid uuid primary key references public.trade_requests on delete cascade,
  place text check (place is null or length(place) <= 80),
  at timestamptz,
  by_user uuid,
  agreed_at timestamptz,
  rev int not null default 0,
  a_code text, a_until timestamptz, a_tries int not null default 0, a_ok_at timestamptz, a_moved boolean not null default false,   -- a = who asked
  b_code text, b_until timestamptz, b_tries int not null default 0, b_ok_at timestamptz, b_moved boolean not null default false,   -- b = who was asked
  done_at timestamptz,
  photos jsonb not null default '[]'::jsonb,
  tell uuid, tell_what text, told_at timestamptz,             -- the phone notification waiting to go out (restock_alerts.py)
  updated_at timestamptz not null default now()
);
create index if not exists trade_meets_tell on public.trade_meets (updated_at) where tell is not null and told_at is null;
alter table public.trade_meets enable row level security;      -- no policies: codes must never be readable
revoke all on public.trade_meets from anon, authenticated;
grant all on public.trade_meets to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('cardproofs', 'cardproofs', false, 5242880, '{image/jpeg}')
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- a different card behind the same entry: its photos no longer show it
create or replace function public._proof_card_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.card is distinct from old.card or new.cond is distinct from old.cond or new.lang is distinct from old.lang then
    delete from public.card_proofs p where p.owned_id = new.id; end if;
  return new;
end $$;
drop trigger if exists proof_card_changed on public.owned;
create trigger proof_card_changed after update on public.owned for each row
  when (new.card is distinct from old.card or new.cond is distinct from old.cond or new.lang is distinct from old.lang) execute function public._proof_card_changed();

-- a file is <person>/<collection entry>/<name>.jpg. what = 'read' | 'write' | 'delete'
create or replace function public._card_photo_ok(fname text, what text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); p public.card_proofs; t public.trade_lists;
begin
  if uid is null then return false; end if;
  if split_part(fname, '/', 1) = uid::text then
    if what = 'read' then return true; end if;
    if what = 'write' then
      return public._is_tester(uid) and array_length(string_to_array(fname, '/'), 1) = 3
        and exists (select 1 from public.owned o where o.user_id = uid and o.id = split_part(fname, '/', 2) and o.status = 'owned')
        and (select count(*) from storage.objects f where f.bucket_id = 'cardproofs' and f.name like uid::text || '/%') < 1500;
    end if;
    -- yours to delete, unless a trade you finished in the last 90 days relies on it
    return not exists (select 1 from public.trade_meets m join public.trade_requests r on r.id = m.rid
      where uid in (r.from_user, r.to_user) and m.done_at > now() - interval '90 days' and m.photos @> jsonb_build_array(jsonb_build_object('path', fname)));
  end if;
  if what <> 'read' then return false; end if;
  if public._me_owner() then return true; end if;
  if exists (select 1 from public.trade_meets m join public.trade_requests r on r.id = m.rid
      where uid in (r.from_user, r.to_user) and m.done_at > now() - interval '90 days' and m.photos @> jsonb_build_array(jsonb_build_object('path', fname))) then return true; end if;
  select * into p from public.card_proofs x where x.path = fname;
  if p.user_id is null or public._kept_apart(p.user_id, uid) then return false; end if;
  if exists (select 1 from public.trade_requests r where r.status in ('new', 'accepted') and r.created_at > now() - interval '120 days'
      and ((r.from_user = uid and r.to_user = p.user_id and r.items @> jsonb_build_array(jsonb_build_object('id', p.owned_id)))
        or (r.to_user = uid and r.from_user = p.user_id and r.offer @> jsonb_build_array(jsonb_build_object('id', p.owned_id))))) then return true; end if;
  if not public._is_tester(uid) then return false; end if;
  select * into t from public.trade_lists x where x.user_id = p.user_id;
  return coalesce(t.live, false) and exists (select 1 from public._ship_cards(t) c where c.id = p.owned_id);
end $$;
revoke all on function public._card_photo_ok(text, text) from public, anon;
grant execute on function public._card_photo_ok(text, text) to authenticated;
drop policy if exists "cardproofs read" on storage.objects;
drop policy if exists "cardproofs write" on storage.objects;
drop policy if exists "cardproofs delete" on storage.objects;
create policy "cardproofs read" on storage.objects for select to authenticated using (bucket_id = 'cardproofs' and public._card_photo_ok(name, 'read'));
create policy "cardproofs write" on storage.objects for insert to authenticated with check (bucket_id = 'cardproofs' and public._card_photo_ok(name, 'write'));
create policy "cardproofs delete" on storage.objects for delete to authenticated using (bucket_id = 'cardproofs' and public._card_photo_ok(name, 'delete'));
-- no update policy: a photo can't be swapped behind the same name

-- { "<entry id>": { at, front, back, note, corners } } for these entries, if they belong to one of these people
create or replace function public._proofs_for(who uuid[], ids text[]) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(x.owned_id, x.v), '{}'::jsonb) from (
    select p.owned_id, jsonb_object_agg(p.face, p.path) || jsonb_build_object('at', min(p.at)) v
      from public.card_proofs p where p.user_id = any(who) and p.owned_id = any(ids) group by p.owned_id) x
$$;
-- which of these cards need photos: A$50 or more each, graded, or (once prices are in) no price
create or replace function public._photo_need(items jsonb) returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(l.id), '{}') from public._desk_lines(items) l
   where l.unit >= 50 or (l.unit is null and exists (select 1 from public.desk_prices p where p.at > now() - interval '10 days'))
$$;
-- one side's cards that still need a front, back or dated photo: their names
create or replace function public._photo_missing(uid uuid, items jsonb) returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(i->>'name'), '{}') from jsonb_array_elements(coalesce(items, '[]'::jsonb)) i
   where i->>'id' = any(public._photo_need(items))
     and (select count(*) from public.card_proofs p where p.user_id = uid and p.owned_id = i->>'id' and p.face in ('front', 'back', 'note')) < 3
$$;
revoke all on function public._proofs_for(uuid[], text[]) from public, anon, authenticated;
revoke all on function public._photo_need(jsonb) from public, anon, authenticated;
revoke all on function public._photo_missing(uuid, jsonb) from public, anon, authenticated;

create or replace function public.my_card_proofs(ids text[]) returns jsonb
language sql stable security definer set search_path = '' as $$ select public._proofs_for(array[auth.uid()], ids) $$;

-- the file has uploaded: put it on the card. Returns the card's photos.
create or replace function public.card_proof_saved(oid text, p_face text, p_path text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); tag text;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  if not public._is_tester(uid) then raise exception 'Card photos are being tested and aren’t open yet'; end if;
  if p_face not in ('front', 'back', 'note', 'corners') then raise exception 'Unknown photo'; end if;
  if not exists (select 1 from public.owned o where o.id = oid and o.user_id = uid and o.status = 'owned') then raise exception 'That card isn’t in your collection any more'; end if;
  select f.metadata->>'eTag' into tag from storage.objects f where f.bucket_id = 'cardproofs' and f.name = p_path;
  if not found or p_path not like uid::text || '/' || oid || '/%' then raise exception 'That photo didn’t upload properly. Try again.'; end if;
  -- the very same file on another card, or another person's card (an exact copy: it can't spot a photo of a photo)
  if exists (select 1 from public.card_proofs p where (p.path = p_path or (tag is not null and p.etag = tag)) and not (p.owned_id = oid and p.face = p_face)) then
    raise exception 'That photo is already used. Take a new one of this card.'; end if;
  insert into public.card_proofs as p (user_id, owned_id, face, path, etag) values (uid, oid, p_face, p_path, tag)
    on conflict (owned_id, face) do update set path = excluded.path, etag = excluded.etag, at = now();
  return public._proofs_for(array[uid], array[oid]) -> oid;
end $$;
create or replace function public.card_proof_remove(oid text, p_face text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  delete from public.card_proofs p where p.owned_id = oid and p.user_id = auth.uid() and (p_face is null or p.face = p_face);
end $$;

-- ---------- meeting in person ----------
-- the request, locked, if uid is part of it and it can still be finished in person
create or replace function public._meet_req(p_rid uuid, uid uuid) returns public.trade_requests
language plpgsql security definer set search_path = '' as $$
declare r public.trade_requests; other uuid;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  select * into r from public.trade_requests x where x.id = p_rid and uid in (x.from_user, x.to_user) for update;
  if r.id is null then raise exception 'Request not found'; end if;
  if r.status <> 'accepted' then raise exception 'The request has to be accepted first'; end if;
  other := case when r.from_user = uid then r.to_user else r.from_user end;
  if public._kept_apart(uid, other) then raise exception 'You can’t trade with this person'; end if;
  if not public._is_tester(uid) then raise exception 'Trading in person is being tested and isn’t open yet'; end if;
  if not public._is_tester(other) then raise exception 'The other person isn’t testing this yet'; end if;
  if exists (select 1 from public.verified_trades v where v.request_id = r.id and v.status <> 'cancelled') then raise exception 'This is already a verified trade'; end if;
  if exists (select 1 from public.trade_meets m where m.rid = r.id and m.done_at is not null) then raise exception 'This trade is already finished'; end if;
  return r;
end $$;
revoke all on function public._meet_req(uuid, uuid) from public, anon, authenticated;

-- suggest a place and time, or change them. The other person has to agree again after any change.
create or replace function public.meet_plan(p_rid uuid, p_place text, p_at timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); r public.trade_requests; pl text := nullif(btrim(p_place), ''); mis text[]; theirs text[];
begin
  r := public._meet_req(p_rid, uid);
  if pl is null then raise exception 'Say where you’d meet'; end if;
  if length(pl) > 80 then raise exception 'Keep the place under 80 letters'; end if;
  if public._rude(pl) then raise exception 'Please reword the place: it has a word we don’t allow'; end if;
  if p_at is null or p_at < now() or p_at > now() + interval '60 days' then raise exception 'Pick a time in the next 60 days'; end if;
  mis := public._photo_missing(uid, case when r.from_user = uid then r.offer else r.items end);
  theirs := public._photo_missing(case when r.from_user = uid then r.to_user else r.from_user end, case when r.from_user = uid then r.items else r.offer end);
  if cardinality(mis) > 0 then raise exception 'Add photos of % first', array_to_string(mis[1:3], ', ') || case when cardinality(mis) > 3 then ' and ' || (cardinality(mis) - 3) || ' more' else '' end; end if;
  if cardinality(theirs) > 0 then raise exception 'They still need to add photos of %', array_to_string(theirs[1:3], ', ') || case when cardinality(theirs) > 3 then ' and ' || (cardinality(theirs) - 3) || ' more' else '' end; end if;
  insert into public.trade_meets as m (rid, place, at, by_user, rev, tell, tell_what)
  values (r.id, pl, p_at, uid, 1, case when r.from_user = uid then r.to_user else r.from_user end, 'plan')
  on conflict (rid) do update set place = excluded.place, at = excluded.at, by_user = uid, agreed_at = null, rev = m.rev + 1,
    tell = excluded.tell, tell_what = 'plan', told_at = null, updated_at = now();
end $$;
create or replace function public.meet_agree(p_rid uuid, p_rev int) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); r public.trade_requests; m public.trade_meets;
begin
  r := public._meet_req(p_rid, uid);
  select * into m from public.trade_meets x where x.rid = r.id;
  if m.rid is null or m.place is null then raise exception 'There’s no plan to agree to yet'; end if;
  if m.by_user = uid then raise exception 'It’s their turn to agree'; end if;
  if m.rev is distinct from p_rev then raise exception 'They changed the plan. Have another look.'; end if;
  update public.trade_meets set agreed_at = now(), tell = m.by_user, tell_what = 'agree', told_at = null, updated_at = now() where rid = r.id;
end $$;
-- "Can't make it"
create or replace function public.meet_off(p_rid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); r public.trade_requests;
begin
  r := public._meet_req(p_rid, uid);
  update public.trade_meets set place = null, at = null, agreed_at = null, by_user = uid, rev = rev + 1,
    tell = case when r.from_user = uid then r.to_user else r.from_user end, tell_what = 'off', told_at = null, updated_at = now() where rid = r.id and place is not null;
  if not found then raise exception 'There’s no plan to call off'; end if;
end $$;

-- you've looked over their cards: here is your code to show them. Lasts 5 minutes.
create or replace function public.meet_code(p_rid uuid, p_checked boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); r public.trade_requests; m public.trade_meets; is_a boolean; c text; u timestamptz; t int;
begin
  r := public._meet_req(p_rid, uid);
  if p_checked is not true then raise exception 'Check their cards first'; end if;
  is_a := r.from_user = uid;
  insert into public.trade_meets (rid) values (r.id) on conflict (rid) do nothing;
  select * into m from public.trade_meets x where x.rid = r.id for update;
  c := case when is_a then m.a_code else m.b_code end; u := case when is_a then m.a_until else m.b_until end; t := case when is_a then m.a_tries else m.b_tries end;
  if c is null or t >= 5 or u < now() + interval '20 seconds' then
    -- a random uuid is the database's own secure randomness; never the same as the other person's live code
    loop
      c := lpad(((('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))::bit(32)::bigint) % 1000000)::text, 6, '0');
      exit when c is distinct from (case when is_a then m.b_code else m.a_code end);
    end loop;
    u := now() + interval '5 minutes';
    if is_a then update public.trade_meets set a_code = c, a_until = u, a_tries = 0 where rid = r.id;
    else update public.trade_meets set b_code = c, b_until = u, b_tries = 0 where rid = r.id; end if;
  end if;
  return jsonb_build_object('code', c, 'left', greatest(0, floor(extract(epoch from u - now())))::int);
end $$;

-- the code on THEIR phone. { ok, done, why }: a wrong code is an answer, not an error, so the try is counted.
create or replace function public.meet_confirm(p_rid uuid, p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); r public.trade_requests; m public.trade_meets; is_a boolean; c text; u timestamptz; t int; other_ok timestamptz; typed text := regexp_replace(coalesce(p_code, ''), '\D', '', 'g');
begin
  r := public._meet_req(p_rid, uid);
  is_a := r.from_user = uid;
  select * into m from public.trade_meets x where x.rid = r.id for update;
  if m.rid is null or (case when is_a then m.a_code else m.b_code end) is null then raise exception 'Check their cards first'; end if;
  if typed = (case when is_a then m.a_code else m.b_code end) then return jsonb_build_object('ok', false, 'why', 'own'); end if;
  c := case when is_a then m.b_code else m.a_code end; u := case when is_a then m.b_until else m.a_until end; t := case when is_a then m.b_tries else m.a_tries end;
  if c is null then return jsonb_build_object('ok', false, 'why', 'wait'); end if;
  if t >= 5 or u < now() then return jsonb_build_object('ok', false, 'why', 'old'); end if;
  if typed <> c then
    if is_a then update public.trade_meets set b_tries = b_tries + 1 where rid = r.id; else update public.trade_meets set a_tries = a_tries + 1 where rid = r.id; end if;
    return jsonb_build_object('ok', false, 'why', case when t >= 4 then 'old' else 'wrong' end, 'left', 4 - t);
  end if;
  other_ok := case when is_a then m.b_ok_at else m.a_ok_at end;
  if is_a then update public.trade_meets set a_ok_at = now(), updated_at = now() where rid = r.id; else update public.trade_meets set b_ok_at = now(), updated_at = now() where rid = r.id; end if;
  -- both within two hours of each other: it's done
  if other_ok is not null and other_ok > now() - interval '2 hours' then
    update public.trade_meets set done_at = now(), a_code = null, b_code = null, tell = null, photos = coalesce((
        select jsonb_agg(jsonb_build_object('side', case when p.user_id = r.from_user then 'a' else 'b' end, 'item', p.owned_id, 'face', p.face, 'path', p.path))
          from public.card_proofs p where (p.user_id = r.from_user and p.owned_id in (select i->>'id' from jsonb_array_elements(r.offer) i))
                                       or (p.user_id = r.to_user and p.owned_id in (select i->>'id' from jsonb_array_elements(r.items) i))), '[]'::jsonb)
      where rid = r.id;
    return jsonb_build_object('ok', true, 'done', true);
  end if;
  return jsonb_build_object('ok', true, 'done', false);
end $$;

-- after it's done: take what you gave out of your collection and put what you got in (group "Traded for"). Once.
create or replace function public.meet_move(p_rid uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); r public.trade_requests; m public.trade_meets; is_a boolean; i jsonb; q int; gone int := 0; got int := 0;
begin
  select * into r from public.trade_requests x where x.id = p_rid and uid in (x.from_user, x.to_user);
  select * into m from public.trade_meets x where x.rid = r.id for update;
  if m.done_at is null then raise exception 'This trade isn’t finished yet'; end if;
  is_a := r.from_user = uid;
  if (case when is_a then m.a_moved else m.b_moved end) then raise exception 'Your collection is already up to date'; end if;
  for i in select * from jsonb_array_elements(case when is_a then r.offer else r.items end) loop
    q := greatest(1, coalesce((i->>'qty')::int, 1));
    update public.owned o set qty = o.qty - q, updated_at = now() where o.id = i->>'id' and o.user_id = uid and o.status = 'owned' and o.qty > q;
    if not found then delete from public.owned o where o.id = i->>'id' and o.user_id = uid and o.status = 'owned'; end if;
    if found then gone := gone + q; end if;
  end loop;
  for i in select * from jsonb_array_elements(case when is_a then r.items else r.offer end) loop
    q := greatest(1, coalesce((i->>'qty')::int, 1));
    insert into public.owned (id, user_id, card, name, qty, kind, cond, lang, grp, num, added)
    values (substr(replace(gen_random_uuid()::text, '-', ''), 1, 14), uid, i->>'card', coalesce(i->>'name', 'Card'), q, 'Card', i->>'cond', coalesce(i->>'lang', 'EN'), 'Traded for', i->>'num', (now() at time zone 'Australia/Sydney')::date);
    got := got + q;
  end loop;
  if is_a then update public.trade_meets set a_moved = true where rid = r.id; else update public.trade_meets set b_moved = true where rid = r.id; end if;
  return jsonb_build_object('gone', gone, 'got', got);
end $$;

-- a finished trade can't be re-answered or changed; a request that stops being accepted takes its plan with it
create or replace function public._meet_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status is distinct from old.status or new.items is distinct from old.items or new.offer is distinct from old.offer then
    if exists (select 1 from public.trade_meets m where m.rid = old.id and m.done_at is not null) then raise exception 'This trade is already finished'; end if;
    if old.status = 'accepted' and new.status <> 'accepted' then delete from public.trade_meets m where m.rid = old.id; end if;
  end if;
  return new;
end $$;
drop trigger if exists trade_meet_guard on public.trade_requests;
create trigger trade_meet_guard before update on public.trade_requests for each row execute function public._meet_guard();

do $$ declare f text; begin
  foreach f in array array['my_card_proofs(text[])', 'card_proof_saved(text, text, text)', 'card_proof_remove(text, text)', 'meet_plan(uuid, text, timestamptz)', 'meet_agree(uuid, int)',
    'meet_off(uuid)', 'meet_code(uuid, boolean)', 'meet_confirm(uuid, text)', 'meet_move(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- ---------- what a request carries for the person looking at it ----------
create or replace function public._trade_more(r public.trade_requests, uid uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when r.status not in ('new', 'accepted') then '{}'::jsonb else jsonb_build_object(
    'proofs', public._proofs_for(array[r.to_user], array(select i->>'id' from jsonb_array_elements(r.items) i))
           || public._proofs_for(array[r.from_user], array(select i->>'id' from jsonb_array_elements(r.offer) i)),
    'need', to_jsonb(public._photo_need(r.items || r.offer)),
    'can_meet', public._is_tester(r.from_user) and public._is_tester(r.to_user),
    'meet', (select jsonb_build_object('place', m.place, 'at', m.at, 'mine', m.by_user = uid, 'agreed', m.agreed_at is not null, 'rev', m.rev, 'done_at', m.done_at,
        'i_ok', coalesce((case when r.from_user = uid then m.a_ok_at else m.b_ok_at end) > now() - interval '2 hours', false),
        'they_ok', coalesce((case when r.from_user = uid then m.b_ok_at else m.a_ok_at end) > now() - interval '2 hours', false),
        'moved', case when r.from_user = uid then m.a_moved else m.b_moved end) from public.trade_meets m where m.rid = r.id)) end
$$;
revoke all on function public._trade_more(public.trade_requests, uuid) from public, anon, authenticated;

-- ---------- trust line: now with the people someone has met ----------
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
    'met', (select count(distinct case when r.from_user = uid then r.to_user else r.from_user end) from public.trade_meets m join public.trade_requests r on r.id = m.rid
             where m.done_at is not null and uid in (r.from_user, r.to_user)),
    'agreed', (select count(*) from public.trade_requests r where r.status = 'accepted' and uid in (r.from_user, r.to_user)));
end $$;
revoke all on function public._trader_trust(uuid) from public, anon, authenticated;

-- ---------- tidying (service key only, each morning from desk_prices.py) ----------
-- p_do = false: photo files nothing uses any more (only the storage service can delete those); p_do = true: then forget them
create or replace function public.proof_tidy(p_do boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare paths jsonb;
begin
  select coalesce(jsonb_agg(f.name), '[]'::jsonb) into paths from (select o.name from storage.objects o
    where o.bucket_id = 'cardproofs' and o.created_at < now() - interval '1 day'
      and not exists (select 1 from public.card_proofs p where p.path = o.name)
      and not exists (select 1 from public.trade_meets m where m.done_at > now() - interval '90 days' and m.photos @> jsonb_build_array(jsonb_build_object('path', o.name))) limit 1000) f;
  if p_do then update public.trade_meets set photos = '[]'::jsonb where done_at <= now() - interval '90 days' and photos <> '[]'::jsonb; end if;
  return jsonb_build_object('photos', paths);
end $$;
revoke all on function public.proof_tidy(boolean) from public, anon, authenticated;
grant execute on function public.proof_tidy(boolean) to service_role;

-- ---------- existing functions, carried over ----------
-- as in 2026-12-28c-ships.sql, plus each card's photos and which cards need them
create or replace function public.get_ship(lid text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); t public.trade_lists;
begin
  if not public._is_tester(uid) then return null; end if;
  select * into t from public.trade_lists x where x.id = lid;
  if t.user_id is null or (t.user_id <> uid and (not t.live or public._kept_apart(t.user_id, uid))) then return null; end if;
  return jsonb_build_object('id', t.id, 'name', public._trader_name(t), 'ship', nullif(btrim(t.ship_name), ''), 'look', coalesce(t.ship_look, 'navy'),
    'live', t.live, 'listed', t.listed, 'mine', t.user_id = uid, 'place', t.place, 'state', t.state, 'updated', t.updated_at,
    'trust', public._trader_trust(t.user_id), 'trunks', public._ship_trunks(t),
    'proofs', (select public._proofs_for(array[t.user_id], array(select c.id from public._ship_cards(t) c))),
    'need', (select to_jsonb(public._photo_need((select coalesce(jsonb_agg(to_jsonb(c)), '[]'::jsonb) from public._ship_cards(t) c)))),
    'wants', case when t.live and t.listed then coalesce((select jsonb_agg(w.card order by w.created_at desc) from public.trade_wants w where w.user_id = t.user_id), '[]'::jsonb) else '[]'::jsonb end,
    'open', (select r.id from public.trade_requests r where r.from_user = uid and r.to_user = t.user_id and r.status = 'new' order by r.created_at desc limit 1));
end $$;

-- as in 2026-12-28c-ships.sql, plus photos and the meet
create or replace function public.my_trades() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then return jsonb_build_object('got', '[]'::jsonb, 'sent', '[]'::jsonb); end if;
  return jsonb_build_object(
    'got', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'name', r.from_name, 'their_list', r.from_list, 'items', r.items, 'offer', r.offer, 'cash', r.cash, 'cash_want', r.cash_want,
        'counters', r.counters, 'countered', exists (select 1 from public.trade_requests k where k.counters = r.id),
        'message', r.message, 'status', r.status, 'reply', r.reply, 'created_at', r.created_at, 'updated_at', r.updated_at) || public._trade_more(r, uid)
        order by (r.status = 'new') desc, r.created_at desc)
      from public.trade_requests r where r.to_user = uid and r.status <> 'cancelled' and r.created_at > now() - interval '120 days'
       and not exists (select 1 from public.trade_blocks b where b.user_id = uid and b.blocked = r.from_user)), '[]'::jsonb),
    'sent', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'name', coalesce(public._trader_name(t), 'A OneMate collector'), 'list_id', r.list_id,
        'place', t.place, 'items', r.items, 'offer', r.offer, 'cash', r.cash, 'cash_want', r.cash_want,
        'counters', r.counters, 'countered', exists (select 1 from public.trade_requests k where k.counters = r.id), 'message', r.message, 'status', r.status, 'reply', r.reply,
        'created_at', r.created_at, 'updated_at', r.updated_at) || public._trade_more(r, uid) order by r.updated_at desc)
      from public.trade_requests r left join public.trade_lists t on t.user_id = r.to_user
     where r.from_user = uid and r.created_at > now() - interval '120 days'
       and not exists (select 1 from public.trade_blocks b where b.user_id = uid and b.blocked = r.to_user)), '[]'::jsonb));
end $$;

-- as in 2026-12-28c-ships.sql; not once it's finished in person
create or replace function public.vt_start(rid uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); r public.trade_requests; t public.trade_lists; vid text; other uuid;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  select * into r from public.trade_requests where id = rid and (from_user = uid or to_user = uid);
  if r.id is null then raise exception 'Request not found'; end if;
  if r.status <> 'accepted' then raise exception 'The request has to be accepted first'; end if;
  select v.id into vid from public.verified_trades v where v.request_id = rid;
  if exists (select 1 from public.trade_meets m where m.rid = r.id and m.done_at is not null) then raise exception 'You’ve already finished this trade in person'; end if;
  if vid is not null then return jsonb_build_object('ok', true, 'id', vid); end if;
  if not public._desk_can(uid) then return jsonb_build_object('ok', false, 'why', 'beta'); end if;
  other := case when r.from_user = uid then r.to_user else r.from_user end;
  if public._kept_apart(uid, other) then raise exception 'You can’t trade with this person'; end if;
  if not public._desk_can(other) then return jsonb_build_object('ok', false, 'why', 'them'); end if;
  if (select count(*) from public.verified_trades v where (v.a_user = uid or v.b_user = uid) and v.status not in ('done', 'cancelled')) >= 5 then
    raise exception 'Finish one of your open verified trades first (5 at a time)'; end if;
  select * into t from public.trade_lists where user_id = r.to_user;
  vid := public._desk_id('OM');
  insert into public.verified_trades (id, request_id, a_user, b_user, a_name, b_name, a_items, b_items)
  values (vid, rid, r.from_user, r.to_user, coalesce(r.from_name, 'A OneMate collector'),
          case when t.user_id is null then 'A OneMate collector' else public._trader_name(t) end, coalesce(r.offer, '[]'::jsonb), r.items);
  delete from public.trade_meets m where m.rid = r.id;      -- one way or the other: a plan to meet ends here
  perform public._desk_log('vt', vid, 'start');
  return jsonb_build_object('ok', true, 'id', vid);
end $$;

notify pgrst, 'reload schema';

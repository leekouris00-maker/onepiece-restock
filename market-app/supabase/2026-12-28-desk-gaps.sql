-- OneMate: six safety gaps in the trade desk closed (28 Dec 2026).
-- Paste into Supabase > SQL Editor > New query, then Run. Safe to run again.
-- (If you do, run 2026-12-28b-account-delete.sql after it.)
-- Needs 2026-12-18-verified-consign.sql and 2026-12-15c-trade-safety.sql. If the 18 Dec file is ever run again, run this one after it.
--
--   1. Accepting is tied to the exact cards on screen (verified_trades.rev): if anything changed, you look again first.
--   2. The database works out the values, the fee and the A$1,000 cap (desk_prices, filled each morning by
--      desk_prices.py). Cards it can't price (graded, no recent price, own cards) wait for the owner: status 'value'.
--   3. "Go ahead" exists only when the condition differs. Not genuine / not the listed card / can't confirm stops the trade.
--   4. Every card's check is saved: result, note, who and when (desk_checks).
--   5. Blocks and trading bans count at every step until cards are in the post, and the owner sees them after that.
--   6. A card can only be in one agreed trade or consignment at a time, and cards worth A$50+ (or with no price) need
--      front and back photos, the front one with the trade's number in it (desk_photos, private bucket 'deskphotos').

-- ---------- new columns and tables ----------
alter table public.verified_trades add column if not exists rev int not null default 1;
alter table public.verified_trades add column if not exists a_unpriced int not null default 0;   -- cards the owner still has to value
alter table public.verified_trades add column if not exists b_unpriced int not null default 0;
alter table public.verified_trades drop constraint if exists verified_trades_status_check;
alter table public.verified_trades add constraint verified_trades_status_check
  check (status in ('lines','value','pay','post','check','problem','ship','sent','done','return','cancelled'));

create table if not exists public.desk_prices (     -- today's A$ value of each catalogue card (aud null = no price)
  card text primary key,
  name text,
  aud numeric check (aud is null or aud > 0),
  at timestamptz not null default now()
);
create table if not exists public.desk_photos (
  vid text not null references public.verified_trades on delete cascade,
  side text not null check (side in ('a', 'b')),
  item text not null,
  face text not null check (face in ('front', 'back')),
  path text not null,
  at timestamptz not null default now(),
  primary key (vid, side, item, face)
);
create table if not exists public.desk_checks (
  vid text not null references public.verified_trades on delete cascade,
  side text not null check (side in ('a', 'b')),
  item text not null,
  name text,
  result text not null check (result in ('pass', 'condition', 'fake', 'swapped', 'unsure')),
  note text check (note is null or length(note) <= 300),
  who uuid,
  at timestamptz not null default now(),
  primary key (vid, side, item)
);
alter table public.desk_prices enable row level security;
alter table public.desk_photos enable row level security;
alter table public.desk_checks enable row level security;   -- no policies: the functions below are the only way in
revoke all on public.desk_prices, public.desk_photos, public.desk_checks from anon, authenticated;
grant all on public.desk_prices, public.desk_photos, public.desk_checks to service_role;

-- ---------- card photos: private, for the two traders and the owner ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('deskphotos', 'deskphotos', false, 5242880, '{image/jpeg}')
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- a file is <person>/<trade>/<name>.jpg. what = 'read' | 'write' | 'delete'
create or replace function public._desk_photo_ok(fname text, what text) returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and (
    (what = 'read' and public._me_owner())
    or exists (select 1 from public.verified_trades v
        where v.id = split_part(fname, '/', 2) and auth.uid() in (v.a_user, v.b_user)
          and case what when 'read' then split_part(fname, '/', 1) in (v.a_user::text, v.b_user::text)
                        when 'write' then split_part(fname, '/', 1) = auth.uid()::text and v.status = 'lines'
                        when 'delete' then split_part(fname, '/', 1) = auth.uid()::text and v.status in ('lines', 'done', 'cancelled') end))
$$;
revoke all on function public._desk_photo_ok(text, text) from public, anon;
grant execute on function public._desk_photo_ok(text, text) to authenticated;
drop policy if exists "deskphotos read" on storage.objects;
drop policy if exists "deskphotos write" on storage.objects;
drop policy if exists "deskphotos delete" on storage.objects;
create policy "deskphotos read" on storage.objects for select to authenticated using (bucket_id = 'deskphotos' and public._desk_photo_ok(name, 'read'));
create policy "deskphotos write" on storage.objects for insert to authenticated with check (bucket_id = 'deskphotos' and public._desk_photo_ok(name, 'write'));
create policy "deskphotos delete" on storage.objects for delete to authenticated using (bucket_id = 'deskphotos' and public._desk_photo_ok(name, 'delete'));
-- no update policy: a photo can't be swapped behind the same name

-- ---------- helpers ----------
-- each line with its price. unit is null when we can't say: graded or opened, no price, a price over 10 days old,
-- or a Japanese copy saved against the English card. needs = photos wanted (A$50 or more each, or no price).
create or replace function public._desk_lines(items jsonb) returns table (id text, name text, qty int, unit numeric, needs boolean)
language sql stable security definer set search_path = '' as $$
  select x.id, x.name, x.qty, p.aud, p.aud is null or p.aud >= 50
    from (select i->>'id' id, i->>'name' name, coalesce((i->>'qty')::int, 1) qty, i->>'card' card, coalesce(i->>'cond', 'Raw') cond, coalesce(i->>'lang', 'EN') lang
            from jsonb_array_elements(coalesce(items, '[]'::jsonb)) i) x
    left join public.desk_prices p on p.card = x.card and p.at > now() - interval '10 days' and x.cond = 'Raw'
      and ((x.card like 't:%' and x.lang = 'EN') or (x.card like 'j:%' and x.lang = 'JP'))
$$;

-- photos still missing on one side: how many
create or replace function public._desk_missing(v public.verified_trades, s text) returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public._desk_lines(case when s = 'a' then v.a_items else v.b_items end) l, unnest(array['front', 'back']) f(face)
   where l.needs and not exists (select 1 from public.desk_photos p where p.vid = v.id and p.side = s and p.item = l.id and p.face = f.face)
$$;

-- copies of a card promised elsewhere: agreed trades that aren't finished, and open consignments
create or replace function public._desk_held(oid text, not_vid text default null) returns int
language sql stable security definer set search_path = '' as $$
  select (coalesce((select sum(coalesce((i->>'qty')::int, 1)) from public.verified_trades v, jsonb_array_elements(v.a_items || v.b_items) i
                     where v.status not in ('lines', 'done', 'cancelled') and v.id is distinct from not_vid and i->>'id' = oid), 0)
        + (select count(*) from public.consignments c where c.owned_id = oid and c.status not in ('declined', 'withdrawn', 'returned', 'paid')))::int
$$;

-- stop unless every card in items is still owned by uid, as listed, and not promised elsewhere
create or replace function public._desk_free(uid uuid, items jsonb, not_vid text) returns void
language plpgsql stable security definer set search_path = '' as $$
declare i record; o public.owned;
begin
  for i in select x->>'id' id, x->>'name' name, coalesce((x->>'qty')::int, 1) qty, x->>'card' card, x->>'cond' cond, x->>'lang' lang from jsonb_array_elements(items) x loop
    select * into o from public.owned w where w.id = i.id and w.user_id = uid and w.status = 'owned';
    if o.id is null or o.card is distinct from i.card or o.cond is distinct from i.cond or o.lang is distinct from i.lang then
      raise exception '% has changed or left the collection since it was picked. Pick the cards again.', i.name; end if;
    if o.qty < i.qty + public._desk_held(i.id, not_vid) then
      raise exception '% is already promised in another trade or consignment', i.name; end if;
  end loop;
end $$;

-- both sides valued: check the cap, set the fees, on to paying
create or replace function public._vt_to_pay(p_vid text) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.verified_trades;
begin
  select * into v from public.verified_trades where id = p_vid;
  if v.a_value > 1000 or v.b_value > 1000 then raise exception 'Verified trades are capped at A$1,000 a side for now'; end if;
  update public.verified_trades set status = 'pay', a_pro = public._desk_pro(v.a_user), b_pro = public._desk_pro(v.b_user),
    a_fee = public._vt_fee(v.a_value, public._desk_pro(v.a_user)), b_fee = public._vt_fee(v.b_value, public._desk_pro(v.b_user)),
    post_fee = (select c.post_fee from public.desk_config c), updated_at = now() where id = p_vid;
  perform public._desk_log('vt', p_vid, 'agreed', concat_ws(' / ', v.a_value, v.b_value));
end $$;

-- the caller's own cards as they are now, each once, under the catalogue's name so a cheap card can't carry a dear one's
create or replace function public._desk_cards(uid uuid, items jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'card', o.card, 'name', coalesce(p.name, o.name), 'cond', o.cond, 'lang', o.lang, 'num', o.num,
           'qty', least(greatest(i.qty, 1), o.qty)) order by i.n), '[]'::jsonb)
    from (select x->>'id' id, min(n) n, max(coalesce((x->>'qty')::int, 1)) qty
            from jsonb_array_elements(case when jsonb_typeof(items) = 'array' then items else '[]'::jsonb end) with ordinality t(x, n) group by 1) i
    join public.owned o on o.id = i.id and o.user_id = uid and o.status = 'owned'
    left join public.desk_prices p on p.card = o.card
$$;

-- ---------- the traders ----------
create or replace function public.vt_start(rid uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); r public.trade_requests; t public.trade_lists; vid text; other uuid;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  select * into r from public.trade_requests where id = rid and (from_user = uid or to_user = uid);
  if r.id is null then raise exception 'Request not found'; end if;
  if r.status <> 'accepted' then raise exception 'The request has to be accepted first'; end if;
  select v.id into vid from public.verified_trades v where v.request_id = rid;
  if vid is not null then return jsonb_build_object('ok', true, 'id', vid); end if;
  if not public._desk_can(uid) then return jsonb_build_object('ok', false, 'why', 'beta'); end if;
  other := case when r.from_user = uid then r.to_user else r.from_user end;
  if public._kept_apart(uid, other) then raise exception 'You can’t trade with this person'; end if;
  if not public._desk_can(other) then return jsonb_build_object('ok', false, 'why', 'them'); end if;
  if (select count(*) from public.verified_trades v where (v.a_user = uid or v.b_user = uid) and v.status not in ('done', 'cancelled')) >= 5 then
    raise exception 'Finish one of your open verified trades first (5 at a time)'; end if;
  select * into t from public.trade_lists where user_id = r.to_user;
  vid := public._desk_id('OM');
  insert into public.verified_trades (id, request_id, a_user, b_user, a_name, b_name, b_items)
  values (vid, rid, r.from_user, r.to_user, coalesce(r.from_name, 'A OneMate collector'),
          case when t.user_id is null then 'A OneMate collector' else public._trader_name(t) end, r.items);
  perform public._desk_log('vt', vid, 'start');
  return jsonb_build_object('ok', true, 'id', vid);
end $$;

-- set the cards you're sending. Any change means both of you look and accept again.
create or replace function public.vt_set_cards(vid text, items jsonb) returns void
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_variable
declare uid uuid := auth.uid(); v public.verified_trades; picked jsonb;
begin
  select * into v from public.verified_trades where id = vid and (a_user = uid or b_user = uid) for update;
  if v.id is null then raise exception 'Trade not found'; end if;
  if v.status <> 'lines' then raise exception 'The cards are already agreed'; end if;
  if public._kept_apart(v.a_user, v.b_user) then raise exception 'You can’t trade with this person'; end if;
  picked := public._desk_cards(uid, items);
  if jsonb_array_length(picked) = 0 then raise exception 'Pick at least one card from your collection'; end if;
  if jsonb_array_length(picked) > 60 then raise exception 'That’s a lot of cards: 60 at most per side'; end if;
  perform public._desk_free(uid, picked, vid);
  if v.a_user = uid then update public.verified_trades set a_items = picked, a_ok = false, b_ok = false, rev = rev + 1, updated_at = now() where id = vid;
  else update public.verified_trades set b_items = picked, a_ok = false, b_ok = false, rev = rev + 1, updated_at = now() where id = vid; end if;
  delete from public.desk_photos p where p.vid = v.id and p.side = case when v.a_user = uid then 'a' else 'b' end
    and not exists (select 1 from jsonb_array_elements(picked) x where x->>'id' = p.item);
  perform public._desk_log('vt', vid, 'cards', (select string_agg(x->>'name', ', ') from jsonb_array_elements(picked) x));
end $$;

-- a photo of one of your cards, after the file is up. Changing one means both accept again.
create or replace function public.vt_photo(vid text, item text, face text, path text) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); v public.verified_trades; s text;
begin
  select * into v from public.verified_trades t where t.id = $1 and uid in (t.a_user, t.b_user) for update;
  if v.id is null then raise exception 'Trade not found'; end if;
  if v.status <> 'lines' then raise exception 'The cards are already agreed'; end if;
  s := case when v.a_user = uid then 'a' else 'b' end;
  if $3 not in ('front', 'back') then raise exception 'Front or back?'; end if;
  if not exists (select 1 from jsonb_array_elements(case when s = 'a' then v.a_items else v.b_items end) x where x->>'id' = $2) then raise exception 'That card isn’t in this trade'; end if;
  if $4 not like uid::text || '/' || v.id || '/%' or not exists (select 1 from storage.objects o where o.bucket_id = 'deskphotos' and o.name = $4) then
    raise exception 'The photo didn’t arrive. Try again.'; end if;
  if exists (select 1 from public.desk_photos p where p.path = $4) then raise exception 'Take a separate photo of each side'; end if;
  insert into public.desk_photos as p (vid, side, item, face, path) values (v.id, s, $2, $3, $4)
    on conflict on constraint desk_photos_pkey do update set path = excluded.path, at = now();
  update public.verified_trades t set a_ok = false, b_ok = false, rev = t.rev + 1, updated_at = now() where t.id = v.id;
  perform public._desk_log('vt', v.id, 'photo', $3 || ' ' || $2);
end $$;

-- accept the cards exactly as shown: p_rev is the version of the trade on your screen. The old four-value version took
-- the values from the phone, so it goes.
drop function if exists public.vt_accept(text, numeric, numeric, boolean);
create or replace function public.vt_accept(vid text, p_rev int, agree boolean) returns text
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); v public.verified_trades; a_sum numeric; b_sum numeric; a_un int; b_un int; mine text;
begin
  select * into v from public.verified_trades t where t.id = vid and uid in (t.a_user, t.b_user) for update;
  if v.id is null then raise exception 'Trade not found'; end if;
  if v.status <> 'lines' then return v.status; end if;
  if agree is not true then raise exception 'Tick the box to agree to the verified trade rules'; end if;
  if public._kept_apart(v.a_user, v.b_user) then raise exception 'You can’t trade with this person'; end if;
  if jsonb_array_length(v.a_items) = 0 or jsonb_array_length(v.b_items) = 0 then raise exception 'Both sides need at least one card'; end if;
  if p_rev is distinct from v.rev then raise exception 'The cards or photos have changed since you opened this. Look again, then accept.'; end if;
  mine := case when v.a_user = uid then 'a' else 'b' end;
  if public._desk_missing(v, mine) > 0 then raise exception 'Add front and back photos of your cards first'; end if;
  if public._desk_missing(v, case mine when 'a' then 'b' else 'a' end) > 0 then raise exception 'The other trader still has photos to add'; end if;
  -- hold these collection rows, always in the same order, so two trades can't both promise the same card
  perform 1 from public.owned o where o.id in (select x->>'id' from jsonb_array_elements(v.a_items || v.b_items) x) order by o.id for update;
  perform public._desk_free(v.a_user, v.a_items, v.id);
  perform public._desk_free(v.b_user, v.b_items, v.id);
  select coalesce(sum(l.unit * l.qty), 0), count(*) filter (where l.unit is null) into a_sum, a_un from public._desk_lines(v.a_items) l;
  select coalesce(sum(l.unit * l.qty), 0), count(*) filter (where l.unit is null) into b_sum, b_un from public._desk_lines(v.b_items) l;
  if a_sum > 1000 or b_sum > 1000 then raise exception 'Verified trades are capped at A$1,000 a side for now'; end if;
  update public.verified_trades t set a_ok = t.a_ok or mine = 'a', b_ok = t.b_ok or mine = 'b', a_value = round(a_sum, 2), b_value = round(b_sum, 2),
    a_unpriced = a_un, b_unpriced = b_un, updated_at = now() where t.id = v.id returning * into v;
  perform public._desk_log('vt', vid, 'accept', 'version ' || v.rev);
  if not (v.a_ok and v.b_ok) then return 'lines'; end if;
  if v.a_unpriced + v.b_unpriced > 0 then
    update public.verified_trades t set status = 'value', updated_at = now() where t.id = v.id;
    perform public._desk_log('vt', vid, 'to value');
    return 'value';
  end if;
  perform public._vt_to_pay(v.id);
  return 'pay';
end $$;

create or replace function public.vt_posted(vid text, tracking text) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); v public.verified_trades; t text := left(btrim(coalesce(tracking, '')), 60);
begin
  select * into v from public.verified_trades where id = vid and (a_user = uid or b_user = uid) for update;
  if v.id is null then raise exception 'Trade not found'; end if;
  if v.status <> 'post' then raise exception 'Not ready to post yet'; end if;
  if public._kept_apart(v.a_user, v.b_user) then raise exception 'This trade is on hold. Don’t post anything: email hello@onemate.au.'; end if;
  if length(t) < 6 then raise exception 'Enter the tracking number from your receipt'; end if;
  if v.a_user = uid then update public.verified_trades set a_track = t, a_posted_at = now(), updated_at = now() where id = vid;
  else update public.verified_trades set b_track = t, b_posted_at = now(), updated_at = now() where id = vid; end if;
  perform public._desk_log('vt', vid, 'posted', t);
end $$;

-- the condition of a card on the other side differs: go ahead anyway, or cancel and have everything returned
create or replace function public.vt_choose(vid text, choice text) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); v public.verified_trades; side text;
begin
  select * into v from public.verified_trades where id = vid and (a_user = uid or b_user = uid) for update;
  if v.id is null then raise exception 'Trade not found'; end if;
  side := case when v.a_user = uid then 'a' else 'b' end;
  if v.status <> 'problem' or v.problem_side is null or v.problem_side in (side, 'both') then raise exception 'Nothing to choose here'; end if;
  if choice not in ('go', 'cancel') then raise exception 'Go ahead or cancel?'; end if;
  if choice = 'go' then
    if exists (select 1 from public.desk_checks k where k.vid = v.id and k.result in ('fake', 'swapped', 'unsure')) then raise exception 'This one can’t go ahead'; end if;
    if public._kept_apart(v.a_user, v.b_user) then raise exception 'This trade can’t go ahead now. You can cancel it.'; end if;
  end if;
  update public.verified_trades set status = case when choice = 'go' then 'ship' else 'return' end, updated_at = now() where id = vid;
  perform public._desk_log('vt', vid, 'choose', choice);
end $$;

create or replace function public.vt_cancel(vid text) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); v public.verified_trades;
begin
  select * into v from public.verified_trades where id = vid and (a_user = uid or b_user = uid) for update;
  if v.id is null then raise exception 'Trade not found'; end if;
  if v.status not in ('lines', 'value', 'pay', 'post') or v.a_posted_at is not null or v.b_posted_at is not null then
    raise exception 'Cards are already in the post. Email hello@onemate.au and we’ll sort it out.'; end if;
  update public.verified_trades set status = 'cancelled', updated_at = now() where id = vid;
  perform public._desk_log('vt', vid, 'cancel');
end $$;

-- one trade as its two traders see it
create or replace function public._vt_view(v public.verified_trades, uid uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', v.id, 'request_id', v.request_id, 'side', case when v.a_user = uid then 'a' else 'b' end, 'status', v.status,
    'a_name', v.a_name, 'b_name', v.b_name, 'a_items', v.a_items, 'b_items', v.b_items, 'a_value', case when v.status = 'lines' then (select round(coalesce(sum(l.unit * l.qty), 0), 2) from public._desk_lines(v.a_items) l) else v.a_value end,
    'b_value', case when v.status = 'lines' then (select round(coalesce(sum(l.unit * l.qty), 0), 2) from public._desk_lines(v.b_items) l) else v.b_value end,
    'a_ok', v.a_ok, 'b_ok', v.b_ok, 'a_fee', v.a_fee, 'b_fee', v.b_fee, 'a_pro', v.a_pro, 'b_pro', v.b_pro, 'post_fee', v.post_fee,
    'a_paid', v.a_paid_at is not null, 'b_paid', v.b_paid_at is not null, 'post_by', v.post_by,
    'a_posted', v.a_posted_at is not null, 'b_posted', v.b_posted_at is not null,
    'a_here', v.a_here_at is not null, 'b_here', v.b_here_at is not null,
    'my_track', case when v.a_user = uid then v.a_track else v.b_track end,
    'my_out', case when v.a_user = uid then v.a_out else v.b_out end,
    'a_got', v.a_got_at is not null, 'b_got', v.b_got_at is not null,
    'problem_side', v.problem_side, 'problem', v.problem, 'note', v.note, 'created_at', v.created_at, 'updated_at', v.updated_at,
    'rev', v.rev, 'apart', v.status in ('lines', 'value', 'pay', 'post', 'problem') and public._kept_apart(v.a_user, v.b_user),
    -- while the cards are being agreed the values are worked out fresh; after that they're the agreed ones
    'a_unpriced', case when v.status = 'lines' then (select count(*) from public._desk_lines(v.a_items) l where l.unit is null) else v.a_unpriced end,
    'b_unpriced', case when v.status = 'lines' then (select count(*) from public._desk_lines(v.b_items) l where l.unit is null) else v.b_unpriced end,
    'need', (select coalesce(jsonb_agg(l.id), '[]'::jsonb) from public._desk_lines(v.a_items || v.b_items) l where l.needs),
    'photos', (select coalesce(jsonb_agg(jsonb_build_object('side', p.side, 'item', p.item, 'face', p.face, 'path', p.path)), '[]'::jsonb) from public.desk_photos p where p.vid = v.id),
    'checks', case when v.status in ('problem', 'ship', 'sent', 'done', 'return') then (select coalesce(jsonb_agg(jsonb_build_object('side', k.side, 'item', k.item, 'name', k.name, 'result', k.result, 'note', k.note)), '[]'::jsonb) from public.desk_checks k where k.vid = v.id) else '[]'::jsonb end,
    'pay_link', case when v.status = 'pay' and not public._kept_apart(v.a_user, v.b_user) then (select c.pay_link from public.desk_config c) end,
    'address', case when v.status = 'post' and not public._kept_apart(v.a_user, v.b_user) then (select c.address from public.desk_config c) end)
$$;

-- ---------- consignment: the same card can't be promised twice, and a banned account can't start one ----------
create or replace function public.consign_ask(oid text, p_floor numeric, p_est numeric, p_note text, agree boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); o public.owned; cid text;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  if not public._desk_can(uid) then return jsonb_build_object('ok', false, 'why', 'beta'); end if;
  if exists (select 1 from public.trade_bans b where b.user_id = uid) then raise exception 'Trading is switched off for this account. Email hello@onemate.au.'; end if;
  if agree is not true then raise exception 'Tick the box to agree to the consignment rules'; end if;
  select * into o from public.owned where id = oid and user_id = uid and status = 'owned' for update;
  if o.id is null then raise exception 'Pick a card from your collection'; end if;
  if p_est is null or p_est < 50 then raise exception 'We take cards worth A$50 or more'; end if;
  if p_est > 1000 then raise exception 'Consignment is capped at A$1,000 a card for now'; end if;
  if p_floor is null or p_floor <= 0 or p_floor > 5000 then raise exception 'Set the lowest price you’d accept'; end if;
  if exists (select 1 from public.consignments c where c.user_id = uid and c.owned_id = oid and c.status not in ('declined', 'withdrawn', 'returned', 'paid')) then
    raise exception 'You’ve already asked us to sell this one'; end if;
  if o.qty < 1 + public._desk_held(oid) then raise exception 'This card is already promised in a verified trade'; end if;
  if (select count(*) from public.consignments c where c.user_id = uid and c.status not in ('declined', 'withdrawn', 'returned', 'paid')) >= 10 then
    raise exception 'That’s 10 open at once. Wait for one to finish first.'; end if;
  cid := public._desk_id('CS');
  insert into public.consignments (id, user_id, owned_id, card, name, cond, lang, num, est, floor, note)
  values (cid, uid, o.id, o.card, o.name, o.cond, o.lang, o.num, round(p_est, 2), round(p_floor, 2), nullif(left(btrim(coalesce(p_note, '')), 400), ''));
  perform public._desk_log('cs', cid, 'ask', p_floor::text);
  return jsonb_build_object('ok', true, 'id', cid);
end $$;

-- ---------- the owner's desk ----------
create or replace function public.owner_desk() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public._me_owner() then raise exception 'Only the owner can do this'; end if;
  return jsonb_build_object(
    'config', (select to_jsonb(c) - 'id' from public.desk_config c),
    'trades', coalesce((select jsonb_agg(to_jsonb(v) || jsonb_build_object(
        'a_email', (select u.email from auth.users u where u.id = v.a_user), 'b_email', (select u.email from auth.users u where u.id = v.b_user),
        'apart', public._kept_apart(v.a_user, v.b_user),
        'a_banned', exists (select 1 from public.trade_bans b where b.user_id = v.a_user), 'b_banned', exists (select 1 from public.trade_bans b where b.user_id = v.b_user),
        'photos', (select coalesce(jsonb_agg(jsonb_build_object('side', p.side, 'item', p.item, 'face', p.face, 'path', p.path)), '[]'::jsonb) from public.desk_photos p where p.vid = v.id),
        'checks', (select coalesce(jsonb_agg(jsonb_build_object('side', k.side, 'item', k.item, 'name', k.name, 'result', k.result, 'note', k.note, 'at', k.at)), '[]'::jsonb) from public.desk_checks k where k.vid = v.id),
        'log', (select coalesce(jsonb_agg(jsonb_build_object('at', e.at, 'act', e.act, 'detail', e.detail, 'side', case when e.who = v.a_user then 'a' when e.who = v.b_user then 'b' else 'us' end) order by e.at desc), '[]'::jsonb)
                  from (select * from public.desk_events e where e.kind = 'vt' and e.ref = v.id order by e.at desc limit 12) e))
        order by (v.status in ('done', 'cancelled')), v.updated_at desc)
      from public.verified_trades v where v.status not in ('done', 'cancelled') or v.updated_at > now() - interval '30 days'), '[]'::jsonb),
    'consignments', coalesce((select jsonb_agg(to_jsonb(c) || jsonb_build_object(
        'email', (select u.email from auth.users u where u.id = c.user_id), 'member', public._desk_pro(c.user_id))
        order by (c.status in ('paid', 'declined', 'withdrawn', 'returned')), c.updated_at desc)
      from public.consignments c where c.status not in ('paid', 'declined', 'withdrawn', 'returned') or c.updated_at > now() - interval '30 days'), '[]'::jsonb));
end $$;

-- one card's check, saved as it's done. p_result = pass | condition | fake | swapped | unsure, or null to clear it.
create or replace function public.owner_check(p_vid text, p_side text, p_item text, p_result text, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.verified_trades; nm text; t text := nullif(left(btrim(coalesce(p_note, '')), 300), '');
begin
  if not public._me_owner() then raise exception 'Only the owner can do this'; end if;
  select * into v from public.verified_trades x where x.id = p_vid for update;
  if v.id is null then raise exception 'Trade not found'; end if;
  if v.status not in ('check', 'problem') then raise exception 'Both parcels have to be here first'; end if;
  if p_side is null or p_side not in ('a', 'b') then raise exception 'Which side?'; end if;
  select x->>'name' into nm from jsonb_array_elements(case when p_side = 'a' then v.a_items else v.b_items end) x where x->>'id' = p_item;
  if nm is null then raise exception 'That card isn’t in this trade'; end if;
  if p_result is null then
    delete from public.desk_checks k where k.vid = p_vid and k.side = p_side and k.item = p_item;
  else
    if p_result not in ('pass', 'condition', 'fake', 'swapped', 'unsure') then raise exception 'Unknown result'; end if;
    if p_result <> 'pass' and t is null then raise exception 'Say what’s wrong, for both traders to read'; end if;
    insert into public.desk_checks as k (vid, side, item, name, result, note, who) values (p_vid, p_side, p_item, nm, p_result, t, auth.uid())
      on conflict on constraint desk_checks_pkey do update set result = excluded.result, note = excluded.note, name = excluded.name, who = excluded.who, at = now();
  end if;
  perform public._desk_log('vt', p_vid, 'owner:check', concat_ws(' ', p_side, nm || ':', coalesce(p_result, 'cleared'), t));   -- every change stays in the log
end $$;
revoke all on function public.owner_check(text, text, text, text, text) from public, anon;
grant execute on function public.owner_check(text, text, text, text, text) to authenticated;

-- one step on a verified trade. side = 'a' | 'b' where it matters; val = a tracking number, a note or an amount.
--   value (side, val: what that side's cards are worth)   paid / unpaid (side)   here (side: their parcel arrived)
--   result (from the saved checks: all pass > ship; condition > the other trader chooses; anything worse > returned)
--   recheck (back to checking, while we still hold everything)   out (side, val = tracking of the parcel going to that side)
--   noshow   returned   fee (side, val)   note (val)   ban / unban (side, val = why)   done   cancel
create or replace function public.owner_vt(vid text, act text, side text default null, val text default null) returns text
language plpgsql security definer set search_path = '' as $$
declare v public.verified_trades; n int; ca boolean; cb boolean; stopped boolean; words text; who uuid; t text := nullif(left(btrim(coalesce(val, '')), 600), '');
begin
  if not public._me_owner() then raise exception 'Only the owner can do this'; end if;
  select * into v from public.verified_trades where id = vid for update;
  if v.id is null then raise exception 'Trade not found'; end if;
  if act in ('paid', 'unpaid', 'here', 'out', 'fee', 'value', 'ban', 'unban') and (side is null or side not in ('a', 'b')) then raise exception 'Which side?'; end if;
  if act = 'paid' then
    if v.status <> 'pay' then raise exception 'Not at the paying step'; end if;
    if public._kept_apart(v.a_user, v.b_user) then raise exception 'One of them has blocked the other, or is stopped from trading. Cancel this one and refund the fee.'; end if;
    if side = 'a' then update public.verified_trades set a_paid_at = now() where id = vid; else update public.verified_trades set b_paid_at = now() where id = vid; end if;
    update public.verified_trades set status = 'post', post_by = now() + interval '5 days' where id = vid and a_paid_at is not null and b_paid_at is not null;
  elsif act = 'unpaid' then
    if v.status not in ('pay', 'post') or v.a_posted_at is not null or v.b_posted_at is not null then raise exception 'Too late to undo that'; end if;
    if side = 'a' then update public.verified_trades set a_paid_at = null, status = 'pay', post_by = null where id = vid;
    else update public.verified_trades set b_paid_at = null, status = 'pay', post_by = null where id = vid; end if;
  elsif act = 'here' then
    if v.status <> 'post' then raise exception 'Not at the posting step'; end if;
    if side = 'a' then update public.verified_trades set a_here_at = now() where id = vid; else update public.verified_trades set b_here_at = now() where id = vid; end if;
    update public.verified_trades set status = 'check' where id = vid and a_here_at is not null and b_here_at is not null;
  elsif act = 'value' then
    if v.status <> 'value' then raise exception 'Not waiting for a value'; end if;
    if t is null or t !~ '^[0-9]+(\.[0-9]{1,2})?$' then raise exception 'Enter the value in A$'; end if;
    if t::numeric > 1000 then raise exception 'Over the A$1,000 cap. Cancel the trade and tell them why.'; end if;
    if side = 'a' then update public.verified_trades set a_value = t::numeric, a_unpriced = 0 where id = vid; else update public.verified_trades set b_value = t::numeric, b_unpriced = 0 where id = vid; end if;
    if exists (select 1 from public.verified_trades x where x.id = vid and x.a_unpriced = 0 and x.b_unpriced = 0) then perform public._vt_to_pay(vid); end if;
  elsif act = 'result' then
    if v.status not in ('check', 'problem') then raise exception 'Both parcels have to be here first'; end if;
    select count(*), coalesce(bool_or(k.side = 'a' and k.result <> 'pass'), false), coalesce(bool_or(k.side = 'b' and k.result <> 'pass'), false),
           coalesce(bool_or(k.result in ('fake', 'swapped', 'unsure')), false),
           left(string_agg(k.name || ': ' || case k.result when 'condition' then 'the condition isn’t as listed' when 'fake' then 'didn’t pass our check for a genuine card'
             when 'swapped' then 'isn’t the card that was listed' else 'we couldn’t confirm it’s genuine' end || '. ' || coalesce(k.note, ''), ' ' order by k.side, k.item) filter (where k.result <> 'pass'), 600)
      into n, ca, cb, stopped, words from public.desk_checks k where k.vid = v.id;
    if stopped or (ca and cb) then
      if not stopped and n < jsonb_array_length(v.a_items) + jsonb_array_length(v.b_items) then raise exception 'Check every card first'; end if;
      update public.verified_trades set status = 'return', problem_side = case when ca and cb then 'both' when ca then 'a' else 'b' end, problem = words where id = vid;
    elsif n < jsonb_array_length(v.a_items) + jsonb_array_length(v.b_items) then raise exception 'Check every card first';
    elsif ca or cb then update public.verified_trades set status = 'problem', problem_side = case when ca then 'a' else 'b' end, problem = words where id = vid;
    else update public.verified_trades set status = 'ship', problem_side = null, problem = null where id = vid;
    end if;
  elsif act = 'recheck' then
    if v.status not in ('return', 'problem', 'ship') or v.a_here_at is null or v.b_here_at is null or v.a_out is not null or v.b_out is not null then raise exception 'We don’t hold both parcels any more'; end if;
    update public.verified_trades set status = 'check', problem_side = null, problem = null where id = vid;
  elsif act in ('pass', 'problem') then raise exception 'Reload the page: each card’s check is saved on its own now';
  elsif act in ('ban', 'unban') then
    who := case when side = 'a' then v.a_user else v.b_user end;
    if who = auth.uid() then raise exception 'That’s your own account'; end if;
    if act = 'ban' then insert into public.trade_bans (user_id, why) values (who, left(coalesce(t, 'Verified trade ' || vid), 300)) on conflict (user_id) do nothing;
    else delete from public.trade_bans b where b.user_id = who; end if;
  elsif act = 'out' then
    if v.status not in ('ship', 'sent') then raise exception 'Not ready to send'; end if;
    if t is null or length(t) < 6 then raise exception 'Enter the tracking number'; end if;
    if side = 'a' then update public.verified_trades set a_out = left(t, 60) where id = vid; else update public.verified_trades set b_out = left(t, 60) where id = vid; end if;
    update public.verified_trades set status = 'sent' where id = vid and a_out is not null and b_out is not null;
  elsif act = 'noshow' then
    if v.status <> 'post' then raise exception 'Not at the posting step'; end if;
    update public.verified_trades set status = case when v.a_here_at is null and v.b_here_at is null and v.a_posted_at is null and v.b_posted_at is null then 'cancelled' else 'return' end,
      note = coalesce(t, 'One side didn’t post in time, so the trade is cancelled.') where id = vid;
  elsif act = 'returned' then
    if v.status <> 'return' then raise exception 'Nothing to return'; end if;
    update public.verified_trades set status = 'cancelled' where id = vid;
  elsif act = 'fee' then
    if v.status <> 'pay' or t is null or t !~ '^[0-9]+(\.[0-9]{1,2})?$' then raise exception 'Fees can be changed at the paying step, as a number'; end if;
    if side = 'a' then update public.verified_trades set a_fee = t::numeric where id = vid; else update public.verified_trades set b_fee = t::numeric where id = vid; end if;
  elsif act = 'note' then
    update public.verified_trades set note = t where id = vid;
  elsif act = 'done' then
    if v.status <> 'sent' then raise exception 'Not sent yet'; end if;
    update public.verified_trades set status = 'done' where id = vid;
  elsif act = 'cancel' then
    if v.status in ('done', 'cancelled') then raise exception 'Already closed'; end if;
    update public.verified_trades set status = case when v.a_here_at is not null or v.b_here_at is not null or v.a_posted_at is not null or v.b_posted_at is not null then 'return' else 'cancelled' end,
      note = coalesce(t, v.note) where id = vid;
  else raise exception 'Unknown step'; end if;
  update public.verified_trades set updated_at = now() where id = vid;
  perform public._desk_log('vt', vid, 'owner:' || act, concat_ws(' ', side, t));
  return (select status from public.verified_trades where id = vid);
end $$;

-- ---------- who may call what ----------
do $$ declare f text; begin
  foreach f in array array['_desk_lines(jsonb)', '_desk_missing(public.verified_trades, text)', '_desk_held(text, text)', '_desk_free(uuid, jsonb, text)', '_vt_to_pay(text)',
    '_desk_cards(uuid, jsonb)', '_vt_view(public.verified_trades, uuid)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
  foreach f in array array['vt_start(uuid)', 'vt_set_cards(text, jsonb)', 'vt_photo(text, text, text, text)', 'vt_accept(text, int, boolean)', 'vt_posted(text, text)', 'vt_choose(text, text)',
    'vt_cancel(text)', 'consign_ask(text, numeric, numeric, text, boolean)', 'owner_desk()', 'owner_vt(text, text, text, text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
notify pgrst, 'reload schema';

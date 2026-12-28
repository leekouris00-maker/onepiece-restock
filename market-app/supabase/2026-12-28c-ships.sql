-- OneMate ships (28 Dec 2026): each trader is a ship; the binders and groups on their trade list are its trunks.
-- Paste into Supabase > SQL Editor > New query, then Run. Safe to run again.
-- Run after 2026-12-28-desk-gaps.sql and 2026-12-28b-account-delete.sql (this file replaces vt_start from the first).
--
--   trade_lists.ship_name / ship_look / trunk_order   the ship's name, sail colour and the order of its trunks
--   trade_requests.offer      the cards the person asking puts up in return (from their own collection)
--   trade_requests.cash_want  cash they'd like on top (cash = cash they'd add; never both)
--   trade_requests.counters   the request this one answers with different cards
--   harbour(keys)   ships you can board: ones holding cards you're after first, then your state, then newest
--   get_ship(lid)   one ship and its trunks, each with its cards. A card shows once, in the first trunk that has it.
--                   Cards with a Hold ribbon in a binder stay off the ship.
--   save_ship / send_offer / answer_offer
-- Ships are for testers only for now: harbour, get_ship, save_ship and send_offer answer nobody else.
-- What a ship shows is what the trade list already shows (name, place, cards), grouped, plus each binder's name and
-- cover. No email, prices paid, asking prices, notes or photos, and no "last seen". Blocks and bans apply.

alter table public.trade_lists add column if not exists ship_name text;
alter table public.trade_lists add column if not exists ship_look text;
alter table public.trade_lists add column if not exists trunk_order text[] not null default '{}';
do $$ begin
  alter table public.trade_lists add constraint trade_lists_ship_ok check ((ship_name is null or length(ship_name) <= 30)
    and (ship_look is null or ship_look in ('navy', 'canvas', 'black', 'crimson')) and cardinality(trunk_order) <= 200);
exception when duplicate_object then null; end $$;
alter table public.trade_requests add column if not exists offer jsonb not null default '[]'::jsonb;
alter table public.trade_requests add column if not exists cash_want numeric;
alter table public.trade_requests add column if not exists counters uuid;
do $$ begin
  alter table public.trade_requests add constraint trade_requests_cash_want_ok check (cash_want is null or (cash_want > 0 and cash_want < 1000000 and cash is null));
exception when duplicate_object then null; end $$;
create index if not exists trade_requests_counters on public.trade_requests (counters) where counters is not null;

-- the word check also covers a ship's name
create or replace function public._ship_name_check() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public._rude(new.ship_name) then raise exception 'Please choose a different ship name: that has a word we don’t allow'; end if;
  return new;
end $$;
drop trigger if exists ship_name_check on public.trade_lists;
create trigger ship_name_check before insert or update of ship_name on public.trade_lists for each row execute function public._ship_name_check();

-- ---------- trunks ----------
-- one row per card on the ship: which trunk it's in, and its place there
create or replace function public._ship_cards(t public.trade_lists)
returns table (trunk text, ord bigint, id text, card text, name text, qty int, kind text, cond text, lang text, num text)
language sql stable security definer set search_path = '' as $$
  with items as (select o.* from public._trade_items(t) o),
  b as (
    select x.id, x.source, x.position, case when jsonb_typeof(x.slots) = 'array' then x.slots else '[]'::jsonb end slots
      from public.binders x where x.user_id = t.user_id and x.id = any(t.binders) and x.source->>'kind' in ('pick', 'group')),
  slot as (select b.id bid, s.v, min(s.n) n from b, jsonb_array_elements_text(b.slots) with ordinality s(v, n) where s.v like 'o:%' group by b.id, s.v),
  held as (select distinct split_part(substr(k.key, 3), '#', 1) id
             from b, jsonb_each(case when jsonb_typeof(b.source->'tags') = 'object' then b.source->'tags' else '{}'::jsonb end) k
            where k.key like 'o:%' and k.value->>'tag' = 'hold'),
  spots as (
    select i.id, 'b:' || b.id trunk, 0 grp, b.position pos, slot.n
      from items i cross join b left join slot on slot.bid = b.id and slot.v = 'o:' || i.id
     where slot.n is not null or (b.source->>'kind' = 'group' and coalesce(i.grp, 'Other') = b.source->>'group')
    union all
    select i.id, 'g:' || coalesce(i.grp, 'Other'), 1, 0, null from items i where coalesce(i.grp, 'Other') = any(t.groups)),
  best as (select distinct on (s.id) s.id, s.trunk, s.n from spots s
            order by s.id, s.grp, array_position(t.trunk_order, s.trunk) nulls last, s.pos, s.trunk)
  select best.trunk, best.n, i.id, i.card, i.name, i.qty::int, i.kind, i.cond, i.lang, i.num
    from best join items i on i.id = best.id
   where not exists (select 1 from held where held.id = i.id)
$$;
revoke all on function public._ship_cards(public.trade_lists) from public, anon, authenticated;

create or replace function public._ship_trunks(t public.trade_lists) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', c.trunk, 'name', case when b.id is null then substr(c.trunk, 3) else b.name end,
           'color', b.color, 'grid', b.grid, 'sort', b.sort,
           'source', case when b.id is null then null else jsonb_strip_nulls(jsonb_build_object('style', b.source->'style', 'sub', b.source->'sub', 'coverCard', b.source->'coverCard')) end,
           'count', c.count, 'cards', c.cards)
           order by array_position(t.trunk_order, c.trunk) nulls last, (b.id is null), b.position, c.trunk), '[]'::jsonb)
    from (select s.trunk, sum(s.qty) count, jsonb_agg(jsonb_build_object('id', s.id, 'card', s.card, 'name', s.name, 'qty', s.qty, 'kind', s.kind,
                   'cond', s.cond, 'lang', s.lang, 'num', s.num) order by s.ord nulls last, s.num, s.name) cards
            from public._ship_cards(t) s group by s.trunk) c
    left join public.binders b on b.user_id = t.user_id and 'b:' || b.id = c.trunk
$$;
revoke all on function public._ship_trunks(public.trade_lists) from public, anon, authenticated;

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
    'wants', case when t.live and t.listed then coalesce((select jsonb_agg(w.card order by w.created_at desc) from public.trade_wants w where w.user_id = t.user_id), '[]'::jsonb) else '[]'::jsonb end,
    'open', (select r.id from public.trade_requests r where r.from_user = uid and r.to_user = t.user_id and r.status = 'new' order by r.created_at desc limit 1));
end $$;
revoke all on function public.get_ship(text) from public, anon;
grant execute on function public.get_ship(text) to authenticated;

create or replace function public.harbour(keys text[] default '{}') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); me public.trade_lists; k text[] := coalesce(keys, '{}'); out jsonb;
begin
  if not public._is_tester(uid) then return null; end if;
  if cardinality(k) > 6000 then k := k[1:6000]; end if;
  select * into me from public.trade_lists x where x.user_id = uid;
  select coalesce(jsonb_agg(s.x order by (s.has_n > 0) desc, s.near desc, s.has_n desc, s.updated_at desc), '[]'::jsonb) into out from (
    select t.updated_at, h.has_n, coalesce(t.state = me.state, false) near,
           jsonb_build_object('id', t.id, 'name', public._trader_name(t), 'ship', nullif(btrim(t.ship_name), ''), 'look', coalesce(t.ship_look, 'navy'),
             'place', t.place, 'state', t.state, 'updated', t.updated_at, 'near', coalesce(t.state = me.state, false), 'trust', public._trader_trust(t.user_id),
             'count', h.n, 'trunks', h.trunks, 'has_n', h.has_n, 'has', h.has) x
      from public.trade_lists t
      cross join lateral (
        select coalesce(sum(c.qty), 0)::int n, count(distinct c.trunk)::int trunks, count(*) filter (where c.card = any(k))::int has_n,
               coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'card', c.card) order by c.name) filter (where c.card = any(k)), '[]'::jsonb) has
          from public._ship_cards(t) c) h
     where t.live and t.listed and t.user_id <> uid and h.n > 0 and not public._kept_apart(t.user_id, uid)
     order by (h.has_n > 0) desc, coalesce(t.state = me.state, false) desc, t.updated_at desc limit 60) s;
  return jsonb_build_object('ships', out, 'mine', case when me.user_id is null then null else jsonb_build_object('id', me.id, 'name', public._trader_name(me),
    'ship', nullif(btrim(me.ship_name), ''), 'look', coalesce(me.ship_look, 'navy'), 'live', me.live, 'listed', me.listed,
    'count', (select coalesce(sum(c.qty), 0) from public._ship_cards(me) c)) end);
end $$;
revoke all on function public.harbour(text[]) from public, anon;
grant execute on function public.harbour(text[]) to authenticated;

create or replace function public.save_ship(p_name text, p_look text, p_order text[]) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if not public._is_tester(uid) then raise exception 'Ships are being tested and aren’t open yet'; end if;
  if p_look is not null and p_look not in ('navy', 'canvas', 'black', 'crimson') then raise exception 'Unknown sail colour'; end if;
  if length(btrim(p_name)) > 30 then raise exception 'Ship names can be 30 letters at most'; end if;
  update public.trade_lists set ship_name = nullif(btrim(p_name), ''), ship_look = p_look, trunk_order = coalesce(p_order, '{}') where user_id = uid;
  if not found then raise exception 'Set up your trade list first'; end if;
end $$;
revoke all on function public.save_ship(text, text, text[]) from public, anon;
grant execute on function public.save_ship(text, text, text[]) to authenticated;

-- ---------- offers ----------
-- your own cards, as they are now: [{ id, qty }] in, details out
create or replace function public._offer_cards(uid uuid, items jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'card', o.card, 'name', o.name, 'cond', o.cond, 'lang', o.lang, 'num', o.num,
           'qty', least(greatest(i.q, 1), o.qty)) order by o.name), '[]'::jsonb)
    from (select x->>'id' id, max(case when x->>'qty' ~ '^[0-9]{1,4}$' then (x->>'qty')::int else 1 end) q
            from jsonb_array_elements(case when jsonb_typeof(items) = 'array' then items else '[]'::jsonb end) x group by 1) i
    join public.owned o on o.id = i.id and o.user_id = uid and o.status = 'owned'
$$;
revoke all on function public._offer_cards(uuid, jsonb) from public, anon, authenticated;

-- lid: whose ship. p_counter: a request they sent you that this answers (lid is then ignored).
-- want: cards from their ship (or, in a counter, also any card they offered). give: cards from your collection.
create or replace function public.send_offer(lid text, want jsonb, give jsonb default '[]', msg text default null,
  p_cash numeric default null, p_cash_want numeric default null, p_counter uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); t public.trade_lists; mine public.trade_lists; r public.trade_requests; them uuid;
        picked jsonb; giving jsonb; rid uuid; nm text;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  if not public._is_tester(uid) then raise exception 'Ships are being tested and aren’t open yet'; end if;
  if p_counter is not null then
    select * into r from public.trade_requests x where x.id = p_counter and x.to_user = uid for update;
    if r.id is null then raise exception 'Request not found'; end if;
    if r.status <> 'new' then raise exception 'That request has already been answered'; end if;
    them := r.from_user;
    select * into t from public.trade_lists x where x.user_id = them;
  else
    select * into t from public.trade_lists x where x.id = lid;
    if t.user_id is null or not t.live then raise exception 'This ship has left the harbour'; end if;
    them := t.user_id;
  end if;
  if them = uid then raise exception 'That’s your own ship'; end if;
  if public._kept_apart(them, uid) then raise exception 'You can’t trade with this person'; end if;
  if (select count(*) from public.trade_requests x where x.from_user = uid and x.created_at > now() - interval '1 day') >= 15 then
    raise exception 'That’s a lot of requests today. Try again tomorrow.'; end if;
  if (p_cash is not null and (p_cash <= 0 or p_cash >= 1000000)) or (p_cash_want is not null and (p_cash_want <= 0 or p_cash_want >= 1000000))
     or (p_cash is not null and p_cash_want is not null) then raise exception 'Check the cash amount'; end if;
  -- only cards they really have up for trade (or offered you), with the details as they are now
  select coalesce(jsonb_agg(c.v), '[]'::jsonb) into picked from jsonb_array_elements(public._offer_cards(them, want)) c(v)
   where (coalesce(t.live, false) and exists (select 1 from public._ship_cards(t) s where s.id = c.v->>'id'))
      or exists (select 1 from jsonb_array_elements(coalesce(r.offer, '[]'::jsonb)) o where o->>'id' = c.v->>'id');
  giving := public._offer_cards(uid, give);
  if jsonb_array_length(picked) < (select count(distinct x->>'id') from jsonb_array_elements(case when jsonb_typeof(want) = 'array' then want else '[]'::jsonb end) x) then
    raise exception 'One of those cards isn’t up for trade any more. Have another look.'; end if;
  if jsonb_array_length(giving) < (select count(distinct x->>'id') from jsonb_array_elements(case when jsonb_typeof(give) = 'array' then give else '[]'::jsonb end) x) then
    raise exception 'One of your cards isn’t in your collection any more. Take it off the offer.'; end if;
  if jsonb_array_length(picked) = 0 then raise exception 'Pick at least one of their cards'; end if;
  if jsonb_array_length(picked) > 60 or jsonb_array_length(giving) > 60 then raise exception 'That’s a lot of cards: 60 at most each way'; end if;
  select * into mine from public.trade_lists x where x.user_id = uid;
  nm := case when mine.user_id is null then 'A OneMate collector' else public._trader_name(mine) end;
  -- one open request to each person: sending again replaces it
  select x.id into rid from public.trade_requests x where x.from_user = uid and x.to_user = them and x.status = 'new' order by x.created_at desc limit 1 for update;
  if rid is not null then
    update public.trade_requests set items = picked, offer = giving, message = left(btrim(msg), 600), cash = p_cash, cash_want = p_cash_want,
      counters = coalesce(p_counter, counters), from_name = nm, from_list = case when mine.live then mine.id end, updated_at = now(), notified_at = null where id = rid;
  else
    insert into public.trade_requests (list_id, to_user, from_user, from_name, from_list, items, offer, cash, cash_want, message, counters)
    values (coalesce(case when t.live then t.id end, ''), them, uid, nm, case when mine.live then mine.id end, picked, giving, p_cash, p_cash_want, left(btrim(msg), 600), p_counter)
    returning id into rid;
  end if;
  -- the request it answers is closed; they hear about the new one, not a "declined"
  if p_counter is not null then
    update public.trade_requests set status = 'declined', reply = 'Sent you a counter-offer', updated_at = now(), answer_notified_at = now() where id = p_counter;
  end if;
  return rid;
end $$;
revoke all on function public.send_offer(text, jsonb, jsonb, text, numeric, numeric, uuid) from public, anon;
grant execute on function public.send_offer(text, jsonb, jsonb, text, numeric, numeric, uuid) to authenticated;

-- answer a request, saying which version you were looking at: if they changed it since, nothing is accepted
create or replace function public.answer_offer(rid uuid, p_status text, p_reply text, p_seen timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.trade_requests;
begin
  if p_status not in ('accepted', 'declined') then raise exception 'Unknown answer'; end if;
  select * into r from public.trade_requests x where x.id = rid and x.to_user = auth.uid() for update;
  if r.id is null or r.status not in ('new', 'accepted', 'declined') then raise exception 'Request not found'; end if;
  if p_status = 'accepted' and r.updated_at is distinct from p_seen then raise exception 'They changed this offer since you opened it. Have another look.'; end if;
  if p_status = 'accepted' and exists (select 1 from public.trade_requests k where k.counters = rid) then raise exception 'You’ve already sent a counter-offer to this one'; end if;
  update public.trade_requests set status = p_status, reply = left(btrim(p_reply), 600), updated_at = now(), answer_notified_at = null where id = rid;
end $$;
revoke all on function public.answer_offer(uuid, text, text, timestamptz) from public, anon;
grant execute on function public.answer_offer(uuid, text, text, timestamptz) to authenticated;

-- ---------- existing functions, carried over with the offer added ----------
-- as in 2026-12-02-traders.sql; asking again without an offer clears an earlier one
create or replace function public.ask_trade(lid text, items jsonb, msg text default null, cash numeric default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); t public.trade_lists; mine public.trade_lists; picked jsonb; rid uuid;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  select * into t from public.trade_lists where id = lid;
  if t.user_id is null or not t.live then raise exception 'This trade list is switched off'; end if;
  if t.user_id = uid then raise exception 'That’s your own list'; end if;
  if (select count(*) from public.trade_requests r where r.from_user = uid and r.created_at > now() - interval '1 day') >= 15 then
    raise exception 'That’s a lot of requests today. Try again tomorrow.'; end if;
  if ask_trade.cash is not null and (ask_trade.cash <= 0 or ask_trade.cash >= 1000000) then raise exception 'Check the cash amount'; end if;
  -- only cards that really are on their list, with the details as they are now
  select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'card', o.card, 'name', o.name, 'cond', o.cond, 'lang', o.lang, 'num', o.num,
           'qty', least(greatest(coalesce((i->>'qty')::int, 1), 1), o.qty))), '[]'::jsonb) into picked
    from jsonb_array_elements(case when jsonb_typeof(items) = 'array' then items else '[]'::jsonb end) i
    join public._trade_items(t) o on o.id = i->>'id';
  if jsonb_array_length(picked) = 0 then raise exception 'Pick at least one card from their list'; end if;
  if jsonb_array_length(picked) > 60 then raise exception 'That’s a lot of cards: 60 at most per request'; end if;
  select * into mine from public.trade_lists where user_id = uid;
  select r.id into rid from public.trade_requests r where r.list_id = t.id and r.from_user = uid and r.status = 'new';
  if rid is not null then
    update public.trade_requests set items = picked, offer = '[]'::jsonb, cash_want = null, message = left(btrim(msg), 600), cash = ask_trade.cash, updated_at = now(), notified_at = null,
      from_name = case when mine.user_id is null then 'A OneMate collector' else public._trader_name(mine) end,
      from_list = case when mine.live then mine.id end where id = rid;
    return rid;
  end if;
  insert into public.trade_requests (list_id, to_user, from_user, from_name, from_list, items, cash, message)
  values (t.id, t.user_id, uid, case when mine.user_id is null then 'A OneMate collector' else public._trader_name(mine) end,
          case when mine.live then mine.id end, picked, ask_trade.cash, left(btrim(msg), 600))
  returning id into rid;
  return rid;
end $$;

-- as in 2026-12-15c-trade-safety.sql, plus the offer, cash wanted and counter-offers
create or replace function public.my_trades() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then return jsonb_build_object('got', '[]'::jsonb, 'sent', '[]'::jsonb); end if;
  return jsonb_build_object(
    'got', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'name', r.from_name, 'their_list', r.from_list, 'items', r.items, 'offer', r.offer, 'cash', r.cash, 'cash_want', r.cash_want,
        'counters', r.counters, 'countered', exists (select 1 from public.trade_requests k where k.counters = r.id),
        'message', r.message, 'status', r.status, 'reply', r.reply, 'created_at', r.created_at, 'updated_at', r.updated_at)
        order by (r.status = 'new') desc, r.created_at desc)
      from public.trade_requests r where r.to_user = uid and r.status <> 'cancelled' and r.created_at > now() - interval '120 days'
       and not exists (select 1 from public.trade_blocks b where b.user_id = uid and b.blocked = r.from_user)), '[]'::jsonb),
    'sent', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'name', coalesce(public._trader_name(t), 'A OneMate collector'), 'list_id', r.list_id,
        'place', t.place, 'items', r.items, 'offer', r.offer, 'cash', r.cash, 'cash_want', r.cash_want,
        'counters', r.counters, 'countered', exists (select 1 from public.trade_requests k where k.counters = r.id), 'message', r.message, 'status', r.status, 'reply', r.reply,
        'created_at', r.created_at, 'updated_at', r.updated_at) order by r.updated_at desc)
      from public.trade_requests r left join public.trade_lists t on t.user_id = r.to_user
     where r.from_user = uid and r.created_at > now() - interval '120 days'
       and not exists (select 1 from public.trade_blocks b where b.user_id = uid and b.blocked = r.to_user)), '[]'::jsonb));
end $$;

-- as in 2026-12-28-desk-gaps.sql; the cards offered are already filled in on the asker's side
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
  insert into public.verified_trades (id, request_id, a_user, b_user, a_name, b_name, a_items, b_items)
  values (vid, rid, r.from_user, r.to_user, coalesce(r.from_name, 'A OneMate collector'),
          case when t.user_id is null then 'A OneMate collector' else public._trader_name(t) end, coalesce(r.offer, '[]'::jsonb), r.items);
  perform public._desk_log('vt', vid, 'start');
  return jsonb_build_object('ok', true, 'id', vid);
end $$;

notify pgrst, 'reload schema';

-- OneMate: verified trades and consignment (18 Dec 2026).
-- Paste into Supabase > SQL Editor > New query, then Run. Safe to run again, but then run 2026-12-28-desk-gaps.sql
-- after it: that file replaces several functions here with safer ones.
-- Then 2026-12-28b-account-delete.sql.
-- Needs 2026-12-02-traders.sql (trade requests), 2026-11-29-earn.sql (members, owner) and 2026-12-17-testers.sql.
--
-- Verified trade: two members swap cards through OneMate. Both post their cards to us, we check every card, then
--   post each side's cards to the other. Cards for cards only: no money moves between the two traders. Each pays
--   a service fee by the value of the cards they send (members pay less) plus return postage.
-- Consignment: a member posts us a card, we sell it in the OneMate store, and pay them the sale price minus our
--   commission (15%, members 10%, A$5 at least).
--
-- While desk_config.open is false (how it starts) only testers (Owner stats > Testers) and the owner can use either.
-- The posting address and the payment link live in desk_config, which nobody can read directly: the address is only
-- handed to a trader who has paid, or a consignor whose card has been accepted.
--
--   desk_info()                              what the app may show this person: { can, open, post_fee, cap, min }
--   vt_start / vt_set_cards / vt_accept / vt_posted / vt_choose / vt_got / vt_cancel / my_vts     the traders
--   consign_ask / consign_posted / consign_floor / consign_withdraw / my_consignments            the consignor
--   owner_desk / owner_set_desk / owner_vt / owner_consign                                       the owner
--   desk_events                              a log of every step (who, when, what), for disputes

-- ---------- setup ----------
create table if not exists public.desk_config (
  id boolean primary key default true check (id),
  open boolean not null default false,
  address text check (address is null or length(address) <= 300),
  pay_link text check (pay_link is null or pay_link ~ '^https://'),
  post_fee numeric not null default 0 check (post_fee >= 0 and post_fee <= 100),
  updated_at timestamptz not null default now()
);
insert into public.desk_config (id) values (true) on conflict do nothing;
alter table public.desk_config enable row level security;   -- no policies: only the functions below read or change it
revoke all on public.desk_config from anon, authenticated;
grant all on public.desk_config to service_role;

create table if not exists public.desk_events (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('vt', 'cs')),
  ref text not null,
  at timestamptz not null default now(),
  who uuid,
  act text not null,
  detail text
);
create index if not exists desk_events_ref on public.desk_events (kind, ref, at);
alter table public.desk_events enable row level security;
revoke all on public.desk_events from anon, authenticated;
grant all on public.desk_events to service_role;

create or replace function public._desk_log(k text, r text, a text, d text default null) returns void
language sql security definer set search_path = '' as $$
  insert into public.desk_events (kind, ref, who, act, detail) values (k, r, auth.uid(), a, left(d, 500))
$$;

-- may this account use the trade desk? (testers and the owner until it's opened to everyone)
create or replace function public._desk_can(uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select uid is not null and ((select c.open from public.desk_config c) or public._is_tester(uid))
$$;
-- a paying or gifted member right now (not "everyone" while Pro is switched off, unlike _has_pro)
create or replace function public._desk_pro(uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select uid is not null and (public._is_owner(uid) or exists (select 1 from public.members m where m.user_id = uid and m.until > now()))
$$;
-- the fee for one side of a verified trade, by the value of the cards that side sends (src/desk.js has the same table)
create or replace function public._vt_fee(v numeric, pro boolean) returns numeric
language sql immutable set search_path = '' as $$
  select case when coalesce(v, 0) < 100 then case when pro then 5 else 8 end
              when v < 500 then case when pro then 7 else 12 end
              else case when pro then 11 else 18 end end::numeric
$$;
-- our commission on a consigned card: 15%, members 10%, A$5 at least
create or replace function public._consign_cut(price numeric, pro boolean) returns numeric
language sql immutable set search_path = '' as $$
  select greatest(5, round(price * case when pro then 0.10 else 0.15 end, 2))
$$;
create or replace function public._desk_id(prefix text) returns text
language sql volatile set search_path = '' as $$
  select prefix || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6))
$$;

create or replace function public.desk_info() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('can', public._desk_can(auth.uid()), 'open', c.open, 'post_fee', c.post_fee, 'cap', 1000, 'min', 50,
                            'pro', public._desk_pro(auth.uid()))
    from public.desk_config c
$$;

-- ---------- verified trades ----------
-- a = the person who sent the trade request, b = the person who was asked. *_out = tracking of the parcel going TO that side.
-- status: lines (agreeing the cards) > pay > post > check > ship > sent > done;  problem (a card failed: the other side
-- chooses) ; return (we're posting everything back) ; cancelled
create table if not exists public.verified_trades (
  id text primary key,
  request_id uuid unique references public.trade_requests on delete set null,
  a_user uuid not null references auth.users on delete cascade,
  b_user uuid not null references auth.users on delete cascade,
  a_name text, b_name text,
  a_items jsonb not null default '[]'::jsonb,
  b_items jsonb not null default '[]'::jsonb,
  a_value numeric, b_value numeric,
  a_ok boolean not null default false, b_ok boolean not null default false,
  a_pro boolean, b_pro boolean,
  a_fee numeric, b_fee numeric, post_fee numeric,
  a_paid_at timestamptz, b_paid_at timestamptz,
  post_by timestamptz,
  a_track text, b_track text, a_posted_at timestamptz, b_posted_at timestamptz,
  a_here_at timestamptz, b_here_at timestamptz,
  problem_side text check (problem_side in ('a', 'b', 'both')),
  problem text check (problem is null or length(problem) <= 600),
  a_out text, b_out text,
  a_got_at timestamptz, b_got_at timestamptz,
  note text check (note is null or length(note) <= 600),
  status text not null default 'lines' check (status in ('lines','pay','post','check','problem','ship','sent','done','return','cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists verified_trades_a on public.verified_trades (a_user, created_at desc);
create index if not exists verified_trades_b on public.verified_trades (b_user, created_at desc);
alter table public.verified_trades enable row level security;   -- no policies: the functions below are the only way in
revoke all on public.verified_trades from anon, authenticated;
grant all on public.verified_trades to service_role;

-- the caller's own cards, with the details as they are now: items = [{ id, qty }]
create or replace function public._desk_cards(uid uuid, items jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'card', o.card, 'name', o.name, 'cond', o.cond, 'lang', o.lang, 'num', o.num,
           'qty', least(greatest(coalesce((i->>'qty')::int, 1), 1), o.qty))), '[]'::jsonb)
    from jsonb_array_elements(case when jsonb_typeof(items) = 'array' then items else '[]'::jsonb end) i
    join public.owned o on o.id = i->>'id' and o.user_id = uid and o.status = 'owned'
$$;

-- make an accepted trade request a verified trade. { ok, id } or { ok: false, why: 'beta' | 'them' }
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

-- set the cards you're sending (from your own collection). Any change means both of you accept again.
create or replace function public.vt_set_cards(vid text, items jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); v public.verified_trades; picked jsonb;
begin
  select * into v from public.verified_trades where id = vid and (a_user = uid or b_user = uid);
  if v.id is null then raise exception 'Trade not found'; end if;
  if v.status <> 'lines' then raise exception 'The cards are already agreed'; end if;
  picked := public._desk_cards(uid, items);
  if jsonb_array_length(picked) = 0 then raise exception 'Pick at least one card from your collection'; end if;
  if jsonb_array_length(picked) > 60 then raise exception 'That’s a lot of cards: 60 at most per side'; end if;
  if v.a_user = uid then update public.verified_trades set a_items = picked, a_ok = false, b_ok = false, updated_at = now() where id = vid;
  else update public.verified_trades set b_items = picked, a_ok = false, b_ok = false, updated_at = now() where id = vid; end if;
  perform public._desk_log('vt', vid, 'cards', jsonb_array_length(picked)::text);
end $$;

-- accept the cards as listed (and the terms). av / bv = today's value of each side as the app shows it.
-- When both have accepted the same cards the fees are set and the trade moves to paying.
create or replace function public.vt_accept(vid text, av numeric, bv numeric, agree boolean) returns text
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); v public.verified_trades;
begin
  select * into v from public.verified_trades where id = vid and (a_user = uid or b_user = uid) for update;
  if v.id is null then raise exception 'Trade not found'; end if;
  if v.status <> 'lines' then return v.status; end if;
  if agree is not true then raise exception 'Tick the box to agree to the verified trade rules'; end if;
  if jsonb_array_length(v.a_items) = 0 or jsonb_array_length(v.b_items) = 0 then raise exception 'Both sides need at least one card'; end if;
  if av is null or bv is null or av < 0 or bv < 0 then raise exception 'Couldn’t work out the value of the cards'; end if;
  if av > 1000 or bv > 1000 then raise exception 'Verified trades are capped at A$1,000 a side for now'; end if;
  if v.a_user = uid then update public.verified_trades set a_ok = true, a_value = av, b_value = bv, updated_at = now() where id = vid;
  else update public.verified_trades set b_ok = true, a_value = av, b_value = bv, updated_at = now() where id = vid; end if;
  perform public._desk_log('vt', vid, 'accept');
  select * into v from public.verified_trades where id = vid;
  if v.a_ok and v.b_ok then
    update public.verified_trades set status = 'pay', a_pro = public._desk_pro(v.a_user), b_pro = public._desk_pro(v.b_user),
      a_fee = public._vt_fee(v.a_value, public._desk_pro(v.a_user)), b_fee = public._vt_fee(v.b_value, public._desk_pro(v.b_user)),
      post_fee = (select c.post_fee from public.desk_config c), updated_at = now() where id = vid;
    perform public._desk_log('vt', vid, 'agreed');
    return 'pay';
  end if;
  return 'lines';
end $$;

-- "I've posted my cards" with the tracking number
create or replace function public.vt_posted(vid text, tracking text) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); v public.verified_trades; t text := left(btrim(coalesce(tracking, '')), 60);
begin
  select * into v from public.verified_trades where id = vid and (a_user = uid or b_user = uid);
  if v.id is null then raise exception 'Trade not found'; end if;
  if v.status <> 'post' then raise exception 'Not ready to post yet'; end if;
  if length(t) < 6 then raise exception 'Enter the tracking number from your receipt'; end if;
  if v.a_user = uid then update public.verified_trades set a_track = t, a_posted_at = now(), updated_at = now() where id = vid;
  else update public.verified_trades set b_track = t, b_posted_at = now(), updated_at = now() where id = vid; end if;
  perform public._desk_log('vt', vid, 'posted', t);
end $$;

-- a card on the other side failed our check: go ahead anyway, or cancel and have everything returned
create or replace function public.vt_choose(vid text, choice text) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); v public.verified_trades; side text;
begin
  select * into v from public.verified_trades where id = vid and (a_user = uid or b_user = uid);
  if v.id is null then raise exception 'Trade not found'; end if;
  side := case when v.a_user = uid then 'a' else 'b' end;
  if v.status <> 'problem' or v.problem_side is null or v.problem_side in (side, 'both') then raise exception 'Nothing to choose here'; end if;
  if choice not in ('go', 'cancel') then raise exception 'Go ahead or cancel?'; end if;
  update public.verified_trades set status = case when choice = 'go' then 'ship' else 'return' end, updated_at = now() where id = vid;
  perform public._desk_log('vt', vid, 'choose', choice);
end $$;

-- "My cards arrived". When both have, the trade is done.
create or replace function public.vt_got(vid text) returns text
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); v public.verified_trades;
begin
  select * into v from public.verified_trades where id = vid and (a_user = uid or b_user = uid);
  if v.id is null then raise exception 'Trade not found'; end if;
  if v.status <> 'sent' then raise exception 'Your cards haven’t been sent yet'; end if;
  if v.a_user = uid then update public.verified_trades set a_got_at = now(), updated_at = now() where id = vid;
  else update public.verified_trades set b_got_at = now(), updated_at = now() where id = vid; end if;
  update public.verified_trades set status = 'done' where id = vid and a_got_at is not null and b_got_at is not null;
  perform public._desk_log('vt', vid, 'got');
  return (select status from public.verified_trades where id = vid);
end $$;

-- cancel: free until anyone has posted. After that, email us (the owner returns the cards).
create or replace function public.vt_cancel(vid text) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); v public.verified_trades;
begin
  select * into v from public.verified_trades where id = vid and (a_user = uid or b_user = uid);
  if v.id is null then raise exception 'Trade not found'; end if;
  if v.status not in ('lines', 'pay', 'post') or v.a_posted_at is not null or v.b_posted_at is not null then
    raise exception 'Cards are already in the post. Email hello@onemate.au and we’ll sort it out.'; end if;
  update public.verified_trades set status = 'cancelled', updated_at = now() where id = vid;
  perform public._desk_log('vt', vid, 'cancel');
end $$;

-- one trade as its two traders see it. The posting address and payment link only when they're needed.
create or replace function public._vt_view(v public.verified_trades, uid uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', v.id, 'request_id', v.request_id, 'side', case when v.a_user = uid then 'a' else 'b' end, 'status', v.status,
    'a_name', v.a_name, 'b_name', v.b_name, 'a_items', v.a_items, 'b_items', v.b_items, 'a_value', v.a_value, 'b_value', v.b_value,
    'a_ok', v.a_ok, 'b_ok', v.b_ok, 'a_fee', v.a_fee, 'b_fee', v.b_fee, 'a_pro', v.a_pro, 'b_pro', v.b_pro, 'post_fee', v.post_fee,
    'a_paid', v.a_paid_at is not null, 'b_paid', v.b_paid_at is not null, 'post_by', v.post_by,
    'a_posted', v.a_posted_at is not null, 'b_posted', v.b_posted_at is not null,
    'a_here', v.a_here_at is not null, 'b_here', v.b_here_at is not null,
    'my_track', case when v.a_user = uid then v.a_track else v.b_track end,
    'my_out', case when v.a_user = uid then v.a_out else v.b_out end,
    'a_got', v.a_got_at is not null, 'b_got', v.b_got_at is not null,
    'problem_side', v.problem_side, 'problem', v.problem, 'note', v.note, 'created_at', v.created_at, 'updated_at', v.updated_at,
    'pay_link', case when v.status = 'pay' then (select c.pay_link from public.desk_config c) end,
    'address', case when v.status = 'post' then (select c.address from public.desk_config c) end)
$$;

create or replace function public.my_vts() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(public._vt_view(v, uid) order by (v.status in ('done', 'cancelled')), v.updated_at desc)
    from public.verified_trades v where (v.a_user = uid or v.b_user = uid) and v.created_at > now() - interval '180 days'), '[]'::jsonb);
end $$;

-- ---------- consignment ----------
-- status: asked > accepted > posted > here > listed > sold > paid;  declined ; withdrawn (before we hold it) ;
-- return (we're posting it back) > returned
create table if not exists public.consignments (
  id text primary key,
  user_id uuid not null references auth.users on delete cascade,
  owned_id text,
  card text, name text not null, cond text, lang text, num text,
  est numeric not null check (est >= 0),
  floor numeric not null check (floor > 0),
  note text check (note is null or length(note) <= 400),
  status text not null default 'asked' check (status in ('asked','accepted','declined','posted','here','listed','sold','paid','withdrawn','return','returned')),
  track text,
  listing_id uuid,
  sale_price numeric, pro boolean, cut numeric, payout numeric,
  owner_note text check (owner_note is null or length(owner_note) <= 600),
  listed_at timestamptz, sold_at timestamptz, paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists consignments_user on public.consignments (user_id, created_at desc);
alter table public.consignments enable row level security;
revoke all on public.consignments from anon, authenticated;
grant all on public.consignments to service_role;

-- ask us to sell one card from your collection. est = today's value as the app shows it, floor = the least you'll take.
-- { ok, id } or { ok: false, why: 'beta' }
create or replace function public.consign_ask(oid text, p_floor numeric, p_est numeric, p_note text, agree boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); o public.owned; cid text;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  if not public._desk_can(uid) then return jsonb_build_object('ok', false, 'why', 'beta'); end if;
  if agree is not true then raise exception 'Tick the box to agree to the consignment rules'; end if;
  select * into o from public.owned where id = oid and user_id = uid and status = 'owned';
  if o.id is null then raise exception 'Pick a card from your collection'; end if;
  if p_est is null or p_est < 50 then raise exception 'We take cards worth A$50 or more'; end if;
  if p_est > 1000 then raise exception 'Consignment is capped at A$1,000 a card for now'; end if;
  if p_floor is null or p_floor <= 0 or p_floor > 5000 then raise exception 'Set the lowest price you’d accept'; end if;
  if exists (select 1 from public.consignments c where c.user_id = uid and c.owned_id = oid and c.status not in ('declined', 'withdrawn', 'returned', 'paid')) then
    raise exception 'You’ve already asked us to sell this one'; end if;
  if (select count(*) from public.consignments c where c.user_id = uid and c.status not in ('declined', 'withdrawn', 'returned', 'paid')) >= 10 then
    raise exception 'That’s 10 open at once. Wait for one to finish first.'; end if;
  cid := public._desk_id('CS');
  insert into public.consignments (id, user_id, owned_id, card, name, cond, lang, num, est, floor, note)
  values (cid, uid, o.id, o.card, o.name, o.cond, o.lang, o.num, round(p_est, 2), round(p_floor, 2), nullif(left(btrim(coalesce(p_note, '')), 400), ''));
  perform public._desk_log('cs', cid, 'ask', p_floor::text);
  return jsonb_build_object('ok', true, 'id', cid);
end $$;

create or replace function public.consign_posted(cid text, tracking text) returns void
language plpgsql security definer set search_path = '' as $$
declare t text := left(btrim(coalesce(tracking, '')), 60);
begin
  if length(t) < 6 then raise exception 'Enter the tracking number from your receipt'; end if;
  update public.consignments set status = 'posted', track = t, updated_at = now() where id = cid and user_id = auth.uid() and status in ('accepted', 'posted');
  if not found then raise exception 'Not ready to post yet'; end if;
  perform public._desk_log('cs', cid, 'posted', t);
end $$;

-- change your lowest price while it's unsold
create or replace function public.consign_floor(cid text, p_floor numeric) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_floor is null or p_floor <= 0 or p_floor > 5000 then raise exception 'Set the lowest price you’d accept'; end if;
  update public.consignments set floor = round(p_floor, 2), updated_at = now() where id = cid and user_id = auth.uid() and status in ('asked', 'accepted', 'posted', 'here', 'listed');
  if not found then raise exception 'This one can’t be changed now'; end if;
  perform public._desk_log('cs', cid, 'floor', p_floor::text);
end $$;

-- take it back: straight away if we don't hold it yet, otherwise we post it back to you
create or replace function public.consign_withdraw(cid text) returns text
language plpgsql security definer set search_path = '' as $$
declare c public.consignments; s text;
begin
  select * into c from public.consignments where id = cid and user_id = auth.uid();
  if c.id is null then raise exception 'Not found'; end if;
  if c.status in ('asked', 'accepted') then s := 'withdrawn';
  elsif c.status in ('here', 'listed') then s := 'return';
  elsif c.status = 'posted' then raise exception 'It’s in the post to us. You can take it back once it arrives.';
  else raise exception 'This one can’t be withdrawn now'; end if;
  update public.consignments set status = s, updated_at = now() where id = cid;
  perform public._desk_log('cs', cid, 'withdraw', s);
  return s;
end $$;

create or replace function public.my_consignments() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'owned_id', c.owned_id, 'card', c.card, 'name', c.name, 'cond', c.cond, 'lang', c.lang, 'num', c.num,
      'est', c.est, 'floor', c.floor, 'note', c.note, 'status', c.status, 'track', c.track, 'listing_id', c.listing_id, 'sale_price', c.sale_price,
      'pro', c.pro, 'cut', c.cut, 'payout', c.payout, 'owner_note', c.owner_note, 'created_at', c.created_at, 'updated_at', c.updated_at,
      'address', case when c.status in ('accepted', 'posted') then (select d.address from public.desk_config d) end)
      order by (c.status in ('paid', 'declined', 'withdrawn', 'returned')), c.updated_at desc)
    from public.consignments c where c.user_id = uid and c.created_at > now() - interval '365 days'), '[]'::jsonb);
end $$;

-- ---------- the owner's desk ----------
-- everything open, plus what finished in the last 30 days, with emails and the last steps of each
create or replace function public.owner_desk() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public._me_owner() then raise exception 'Only the owner can do this'; end if;
  return jsonb_build_object(
    'config', (select to_jsonb(c) - 'id' from public.desk_config c),
    'trades', coalesce((select jsonb_agg(to_jsonb(v) || jsonb_build_object(
        'a_email', (select u.email from auth.users u where u.id = v.a_user), 'b_email', (select u.email from auth.users u where u.id = v.b_user),
        'log', (select coalesce(jsonb_agg(jsonb_build_object('at', e.at, 'act', e.act, 'detail', e.detail, 'side', case when e.who = v.a_user then 'a' when e.who = v.b_user then 'b' else 'us' end) order by e.at desc), '[]'::jsonb)
                  from (select * from public.desk_events e where e.kind = 'vt' and e.ref = v.id order by e.at desc limit 12) e))
        order by (v.status in ('done', 'cancelled')), v.updated_at desc)
      from public.verified_trades v where v.status not in ('done', 'cancelled') or v.updated_at > now() - interval '30 days'), '[]'::jsonb),
    'consignments', coalesce((select jsonb_agg(to_jsonb(c) || jsonb_build_object(
        'email', (select u.email from auth.users u where u.id = c.user_id), 'member', public._desk_pro(c.user_id))
        order by (c.status in ('paid', 'declined', 'withdrawn', 'returned')), c.updated_at desc)
      from public.consignments c where c.status not in ('paid', 'declined', 'withdrawn', 'returned') or c.updated_at > now() - interval '30 days'), '[]'::jsonb));
end $$;

-- cfg: any of { open, address, pay_link, post_fee }
create or replace function public.owner_set_desk(cfg jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public._me_owner() then raise exception 'Only the owner can do this'; end if;
  if cfg ? 'pay_link' and nullif(btrim(cfg->>'pay_link'), '') is not null and (cfg->>'pay_link') !~ '^https://' then raise exception 'Paste a link starting with https://'; end if;
  if cfg ? 'post_fee' and ((cfg->>'post_fee')::numeric < 0 or (cfg->>'post_fee')::numeric > 100) then raise exception 'Postage between A$0 and A$100'; end if;
  update public.desk_config set
    open = case when cfg ? 'open' then (cfg->>'open')::boolean else open end,
    address = case when cfg ? 'address' then nullif(left(btrim(cfg->>'address'), 300), '') else address end,
    pay_link = case when cfg ? 'pay_link' then nullif(btrim(cfg->>'pay_link'), '') else pay_link end,
    post_fee = case when cfg ? 'post_fee' then round((cfg->>'post_fee')::numeric, 2) else post_fee end,
    updated_at = now()
  where id = true;   -- Supabase refuses an UPDATE with no WHERE ("UPDATE requires a WHERE clause")
end $$;

-- one step on a verified trade. side = 'a' | 'b' where it matters; val = a tracking number, a note or an amount.
--   paid / unpaid (side)   here (side: their parcel arrived)   pass (every card passed)
--   problem (side | 'both', val = what's wrong)   out (side, val = tracking of the parcel going to that side)
--   noshow (cancel and return what did arrive)   returned (everything posted back: closes it)
--   fee (side, val)   note (val)   done   cancel
create or replace function public.owner_vt(vid text, act text, side text default null, val text default null) returns text
language plpgsql security definer set search_path = '' as $$
declare v public.verified_trades; t text := nullif(left(btrim(coalesce(val, '')), 600), '');
begin
  if not public._me_owner() then raise exception 'Only the owner can do this'; end if;
  select * into v from public.verified_trades where id = vid for update;
  if v.id is null then raise exception 'Trade not found'; end if;
  if act in ('paid', 'unpaid', 'here', 'out', 'fee') and (side is null or side not in ('a', 'b')) then raise exception 'Which side?'; end if;
  if act = 'paid' then
    if v.status <> 'pay' then raise exception 'Not at the paying step'; end if;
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
  elsif act = 'pass' then
    if v.status not in ('check', 'problem') then raise exception 'Both parcels have to be here first'; end if;
    update public.verified_trades set status = 'ship', problem_side = null, problem = null where id = vid;
  elsif act = 'problem' then
    if v.status not in ('check', 'problem') then raise exception 'Both parcels have to be here first'; end if;
    if side is null or side not in ('a', 'b', 'both') then raise exception 'Whose cards have the problem?'; end if;
    if t is null then raise exception 'Say what’s wrong, for both traders to read'; end if;
    -- both sides failed: nothing to choose, everything goes back
    update public.verified_trades set status = case when side = 'both' then 'return' else 'problem' end, problem_side = side, problem = t where id = vid;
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

-- one step on a consignment. val = a note, a listing id or the sale price.
--   accept   decline (val = why)   here (it arrived and passed)   list (val = store listing id, optional)
--   sold (val = sale price: sets our cut by whether they're a member right now)   paid   return (val = why)   returned   note (val)
create or replace function public.owner_consign(cid text, act text, val text default null) returns text
language plpgsql security definer set search_path = '' as $$
declare c public.consignments; t text := nullif(left(btrim(coalesce(val, '')), 600), ''); p numeric; is_pro boolean;
begin
  if not public._me_owner() then raise exception 'Only the owner can do this'; end if;
  select * into c from public.consignments where id = cid for update;
  if c.id is null then raise exception 'Not found'; end if;
  if act = 'accept' then
    if c.status <> 'asked' then raise exception 'Already answered'; end if;
    update public.consignments set status = 'accepted' where id = cid;
  elsif act = 'decline' then
    if c.status <> 'asked' then raise exception 'Already answered'; end if;
    update public.consignments set status = 'declined', owner_note = coalesce(t, owner_note) where id = cid;
  elsif act = 'here' then
    if c.status not in ('accepted', 'posted') then raise exception 'Not on its way'; end if;
    update public.consignments set status = 'here' where id = cid;
  elsif act = 'list' then
    if c.status not in ('here', 'listed') then raise exception 'It has to be here and checked first'; end if;
    update public.consignments set status = 'listed', listed_at = coalesce(listed_at, now()),
      listing_id = case when t ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then t::uuid else listing_id end where id = cid;
  elsif act = 'sold' then
    if c.status <> 'listed' then raise exception 'It isn’t listed'; end if;
    if t is null or t !~ '^[0-9]+(\.[0-9]{1,2})?$' then raise exception 'Enter the sale price'; end if;
    p := t::numeric;
    if p < c.floor then raise exception 'That’s under their lowest price (A$%)', c.floor; end if;
    is_pro := public._desk_pro(c.user_id);
    update public.consignments set status = 'sold', sale_price = p, pro = is_pro, cut = public._consign_cut(p, is_pro),
      payout = p - public._consign_cut(p, is_pro), sold_at = now() where id = cid;
  elsif act = 'paid' then
    if c.status <> 'sold' then raise exception 'Not sold yet'; end if;
    update public.consignments set status = 'paid', paid_at = now() where id = cid;
  elsif act = 'return' then
    if c.status not in ('here', 'listed', 'sold') then raise exception 'We don’t hold it'; end if;
    update public.consignments set status = 'return', owner_note = coalesce(t, owner_note), sale_price = null, cut = null, payout = null, sold_at = null where id = cid;
  elsif act = 'returned' then
    if c.status <> 'return' then raise exception 'Nothing to return'; end if;
    update public.consignments set status = 'returned' where id = cid;
  elsif act = 'note' then
    update public.consignments set owner_note = t where id = cid;
  else raise exception 'Unknown step'; end if;
  update public.consignments set updated_at = now() where id = cid;
  perform public._desk_log('cs', cid, 'owner:' || act, t);
  return (select status from public.consignments where id = cid);
end $$;

-- ---------- who may call what ----------
revoke all on function public._desk_log(text, text, text, text) from public, anon, authenticated;
revoke all on function public._desk_can(uuid) from public, anon, authenticated;
revoke all on function public._desk_pro(uuid) from public, anon, authenticated;
revoke all on function public._desk_id(text) from public, anon, authenticated;
revoke all on function public._desk_cards(uuid, jsonb) from public, anon, authenticated;
revoke all on function public._vt_view(public.verified_trades, uuid) from public, anon, authenticated;
do $$ declare f text; begin
  foreach f in array array['desk_info()', 'vt_start(uuid)', 'vt_set_cards(text, jsonb)', 'vt_accept(text, numeric, numeric, boolean)', 'vt_posted(text, text)',
    'vt_choose(text, text)', 'vt_got(text)', 'vt_cancel(text)', 'my_vts()', 'consign_ask(text, numeric, numeric, text, boolean)', 'consign_posted(text, text)',
    'consign_floor(text, numeric)', 'consign_withdraw(text)', 'my_consignments()', 'owner_desk()', 'owner_set_desk(jsonb)',
    'owner_vt(text, text, text, text)', 'owner_consign(text, text, text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- OneMate: find people trading a card + trade requests (2 Dec 2026).
-- Paste into Supabase > SQL Editor > New query, then Run. Safe to run again. Needs 2026-11-30-trade-list.sql first.
--
--   trade_lists.listed   "Show my trade list in search" (off by default). Only lists that are on AND listed can be
--                        found by card or browsed; the QR link keeps working as before.
--   trade_lists.place / state   where they are, as they typed it ("Clayton"), and a state for the filter.
--   traders_for(keys, nums)     people with a listed trade list holding one of these cards (card keys, or numbers
--                        for cards they added themselves): name, place, state, link id, and the matching cards.
--   traded_cards()       every card key / number up for trade on listed lists, with how many people (Search filter).
--   find_traders(st)     browse listed trade lists (optionally one state), newest first.
--   trade_requests       "I'd like these cards": who asked whom, the cards, a message, an optional cash amount,
--                        their own trade list link (so you can see what they have), the answer and a reply.
--   ask_trade / answer_trade / cancel_trade / my_trades   the only way in and out (both sides only see their own).
-- Nothing here shows anyone's email, prices paid, notes or photos.

alter table public.trade_lists add column if not exists listed boolean not null default false;
alter table public.trade_lists add column if not exists place text;
alter table public.trade_lists add column if not exists state text;
do $$ begin
  alter table public.trade_lists add constraint trade_lists_place_len check (place is null or length(place) <= 40);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.trade_lists add constraint trade_lists_state_ok check (state is null or state in ('VIC','NSW','QLD','SA','WA','TAS','ACT','NT','NZ'));
exception when duplicate_object then null; end $$;

-- the owned rows on one trade list (the same choice get_trade_list makes)
create or replace function public._trade_items(t public.trade_lists) returns setof public.owned
language plpgsql stable security definer set search_path = '' as $$
declare pick text[] := '{}'; bgroups text[] := '{}';
begin
  if to_regclass('public.binders') is not null and cardinality(t.binders) > 0 then
    select coalesce(array_agg(distinct substr(x, 3)), '{}') into pick
      from public.binders b, jsonb_array_elements_text(case when jsonb_typeof(b.slots) = 'array' then b.slots else '[]'::jsonb end) x
     where b.user_id = t.user_id and b.id = any(t.binders) and b.source->>'kind' in ('pick', 'group') and x like 'o:%';
    select coalesce(array_agg(distinct b.source->>'group'), '{}') into bgroups
      from public.binders b where b.user_id = t.user_id and b.id = any(t.binders) and b.source->>'kind' = 'group';
  end if;
  return query select * from public.owned o
   where o.user_id = t.user_id and o.status = 'owned' and not (o.id = any(t.hidden))
     and (coalesce(o.grp, 'Other') = any(t.groups) or coalesce(o.grp, 'Other') = any(bgroups) or o.id = any(pick));
end $$;
revoke all on function public._trade_items(public.trade_lists) from public, anon, authenticated;

create or replace function public._trader_name(t public.trade_lists) returns text
language sql stable set search_path = '' as $$ select coalesce(nullif(btrim(t.name), ''), 'A OneMate collector') $$;

-- who has these cards up for trade (listed lists only; not you)
create or replace function public.traders_for(keys text[], nums text[] default '{}') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare out jsonb;
begin
  if coalesce(cardinality(keys), 0) + coalesce(cardinality(nums), 0) = 0 or coalesce(cardinality(keys), 0) > 200 then return '[]'::jsonb; end if;
  select coalesce(jsonb_agg(x order by (x->>'updated') desc), '[]'::jsonb) into out from (
    select jsonb_build_object('id', t.id, 'name', public._trader_name(t), 'place', t.place, 'state', t.state, 'updated', t.updated_at,
             'cards', jsonb_agg(jsonb_build_object('id', o.id, 'card', o.card, 'name', o.name, 'qty', o.qty, 'cond', o.cond, 'lang', o.lang, 'num', o.num))) x
      from public.trade_lists t, lateral public._trade_items(t) o
     where t.live and t.listed and t.user_id is distinct from auth.uid()
       and (o.card = any(keys) or upper(coalesce(o.num, '')) = any(nums))
     group by t.user_id, t.id, t.name, t.place, t.state, t.updated_at
     limit 50) s;
  return out;
end $$;
revoke all on function public.traders_for(text[], text[]) from public;
grant execute on function public.traders_for(text[], text[]) to anon, authenticated;

-- every card up for trade on listed lists: [{ k, num, people }]
create or replace function public.traded_cards() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('k', k, 'num', num, 'people', n)), '[]'::jsonb) from (
    select o.card k, upper(o.num) num, count(distinct t.user_id) n
      from public.trade_lists t, lateral public._trade_items(t) o
     where t.live and t.listed and t.user_id is distinct from auth.uid()
     group by o.card, upper(o.num) limit 20000) s
$$;
revoke all on function public.traded_cards() from public;
grant execute on function public.traded_cards() to anon, authenticated;

-- browse: listed trade lists, newest first (st = a state, or null for all)
create or replace function public.find_traders(st text default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x order by (x->>'updated') desc), '[]'::jsonb) from (
    select jsonb_build_object('id', t.id, 'name', public._trader_name(t), 'place', t.place, 'state', t.state, 'updated', t.updated_at,
             'count', (select coalesce(sum(o.qty), 0) from public._trade_items(t) o),
             'cards', (select coalesce(jsonb_agg(c.card), '[]'::jsonb) from (select o.card from public._trade_items(t) o where o.card is not null limit 6) c),
             'mine', t.user_id = auth.uid()) x
      from public.trade_lists t
     where t.live and t.listed and (st is null or st = '' or t.state = st)
     order by t.updated_at desc limit 200) s
$$;
revoke all on function public.find_traders(text) from public;
grant execute on function public.find_traders(text) to anon, authenticated;

-- trade requests
create table if not exists public.trade_requests (
  id uuid primary key default gen_random_uuid(),
  list_id text not null,
  to_user uuid not null references auth.users on delete cascade,
  from_user uuid not null references auth.users on delete cascade,
  from_name text,
  from_list text,
  items jsonb not null default '[]'::jsonb,
  cash numeric check (cash is null or (cash > 0 and cash < 1000000)),
  message text check (message is null or length(message) <= 600),
  status text not null default 'new' check (status in ('new','accepted','declined','cancelled')),
  reply text check (reply is null or length(reply) <= 600),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  notified_at timestamptz,
  answer_notified_at timestamptz
);
create index if not exists trade_requests_to on public.trade_requests (to_user, created_at desc);
create index if not exists trade_requests_from on public.trade_requests (from_user, created_at desc);
create index if not exists trade_requests_unsent on public.trade_requests (created_at) where notified_at is null;
alter table public.trade_requests enable row level security;
drop policy if exists "both sides read" on public.trade_requests;
create policy "both sides read" on public.trade_requests for select to authenticated using (from_user = auth.uid() or to_user = auth.uid());
grant select on public.trade_requests to authenticated;
revoke all on public.trade_requests from anon;
grant all on public.trade_requests to service_role;

-- ask for cards from someone's trade list (QR link or search). items: [{ id }] owned row ids from their list.
-- One open request per person per list (asking again updates it); 15 a day at most.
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
    update public.trade_requests set items = picked, message = left(btrim(msg), 600), cash = ask_trade.cash, updated_at = now(), notified_at = null,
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
revoke all on function public.ask_trade(text, jsonb, text, numeric) from public, anon;
grant execute on function public.ask_trade(text, jsonb, text, numeric) to authenticated;

-- the person asked answers: accepted / declined, with a reply (how to meet or post — their choice what to share)
create or replace function public.answer_trade(rid uuid, new_status text, reply text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if new_status not in ('accepted','declined') then raise exception 'Unknown answer'; end if;
  update public.trade_requests set status = new_status, reply = left(btrim(answer_trade.reply), 600), updated_at = now(), answer_notified_at = null
   where id = rid and to_user = auth.uid() and status in ('new','accepted','declined');
  if not found then raise exception 'Request not found'; end if;
end $$;
revoke all on function public.answer_trade(uuid, text, text) from public, anon;
grant execute on function public.answer_trade(uuid, text, text) to authenticated;

create or replace function public.cancel_trade(rid uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.trade_requests set status = 'cancelled', updated_at = now() where id = rid and from_user = auth.uid() and status in ('new','accepted');
  if not found then raise exception 'Request not found'; end if;
end $$;
revoke all on function public.cancel_trade(uuid) from public, anon;
grant execute on function public.cancel_trade(uuid) to authenticated;

-- both directions, last 120 days: { got: [...], sent: [...] } with the other side's display name
create or replace function public.my_trades() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then return jsonb_build_object('got', '[]'::jsonb, 'sent', '[]'::jsonb); end if;
  return jsonb_build_object(
    'got', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'name', r.from_name, 'their_list', r.from_list, 'items', r.items, 'cash', r.cash,
        'message', r.message, 'status', r.status, 'reply', r.reply, 'created_at', r.created_at, 'updated_at', r.updated_at)
        order by (r.status = 'new') desc, r.created_at desc)
      from public.trade_requests r where r.to_user = uid and r.status <> 'cancelled' and r.created_at > now() - interval '120 days'), '[]'::jsonb),
    'sent', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'name', coalesce(public._trader_name(t), 'A OneMate collector'), 'list_id', r.list_id,
        'place', t.place, 'items', r.items, 'cash', r.cash, 'message', r.message, 'status', r.status, 'reply', r.reply,
        'created_at', r.created_at, 'updated_at', r.updated_at) order by r.updated_at desc)
      from public.trade_requests r left join public.trade_lists t on t.user_id = r.to_user
     where r.from_user = uid and r.created_at > now() - interval '120 days'), '[]'::jsonb));
end $$;
revoke all on function public.my_trades() from public, anon;
grant execute on function public.my_trades() to authenticated;

-- get_trade_list also returns where they are, for the top of their list
create or replace function public.trade_place(lid text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('place', t.place, 'state', t.state, 'listed', t.listed) from public.trade_lists t where t.id = lid and (t.live or t.user_id = auth.uid())
$$;
revoke all on function public.trade_place(text) from public;
grant execute on function public.trade_place(text) to anon, authenticated;

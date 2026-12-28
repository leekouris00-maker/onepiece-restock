-- OneMate figureheads and the trade finish (28 Dec 2026), testers only.
-- Paste into Supabase > SQL Editor > New query, then Run. Safe to run again.
-- Run after 2026-12-28d-meet-in-person.sql. If that file or 2026-12-28c-ships.sql is run again, run this one after it.
--
--   trade_lists.figurehead   one card from your ship, framed at the front of it, in the harbour too. Shown only while that
--                            card is really on the ship: trade it, hide it or hold it and the frame goes by itself.
--   set_figurehead(oid)      choose it (null = none)
--   my_trades                now says how both ships look, for the finish when both codes match.

alter table public.trade_lists add column if not exists figurehead text;
do $$ begin
  alter table public.trade_lists add constraint trade_lists_figurehead_len check (figurehead is null or length(figurehead) <= 80);
exception when duplicate_object then null; end $$;

create or replace function public._figurehead(t public.trade_lists) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when t.figurehead is null then null else (select jsonb_build_object('id', c.id, 'card', c.card, 'name', c.name, 'num', c.num, 'cond', c.cond, 'lang', c.lang, 'trunk', c.trunk)
    from public._ship_cards(t) c where c.id = t.figurehead) end
$$;
revoke all on function public._figurehead(public.trade_lists) from public, anon, authenticated;

create or replace function public.set_figurehead(oid text) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); t public.trade_lists;
begin
  if not public._is_tester(uid) then raise exception 'Ships are being tested and aren’t open yet'; end if;
  select * into t from public.trade_lists x where x.user_id = uid;
  if t.user_id is null then raise exception 'Set up your trade list first'; end if;
  if oid is not null and not exists (select 1 from public._ship_cards(t) c where c.id = oid and c.card is not null) then raise exception 'Pick a card that’s on your ship'; end if;
  update public.trade_lists set figurehead = oid where user_id = uid;
end $$;
revoke all on function public.set_figurehead(text) from public, anon;
grant execute on function public.set_figurehead(text) to authenticated;

-- how someone's ship looks to a person they're trading with: its name only while the ship is up
create or replace function public._ship_face(who uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('look', coalesce((select t.ship_look from public.trade_lists t where t.user_id = who), 'navy'),
    'ship', (select nullif(btrim(t.ship_name), '') from public.trade_lists t where t.user_id = who and (t.live or who = auth.uid())))
$$;
revoke all on function public._ship_face(uuid) from public, anon, authenticated;

-- ---------- existing functions, carried over ----------
-- as in 2026-12-28d-meet-in-person.sql, plus the figurehead
create or replace function public.get_ship(lid text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); t public.trade_lists;
begin
  if not public._is_tester(uid) then return null; end if;
  select * into t from public.trade_lists x where x.id = lid;
  if t.user_id is null or (t.user_id <> uid and (not t.live or public._kept_apart(t.user_id, uid))) then return null; end if;
  return jsonb_build_object('id', t.id, 'name', public._trader_name(t), 'ship', nullif(btrim(t.ship_name), ''), 'look', coalesce(t.ship_look, 'navy'),
    'live', t.live, 'listed', t.listed, 'mine', t.user_id = uid, 'place', t.place, 'state', t.state, 'updated', t.updated_at,
    'figurehead', public._figurehead(t), 'trust', public._trader_trust(t.user_id), 'trunks', public._ship_trunks(t),
    'proofs', (select public._proofs_for(array[t.user_id], array(select c.id from public._ship_cards(t) c))),
    'need', (select to_jsonb(public._photo_need((select coalesce(jsonb_agg(to_jsonb(c)), '[]'::jsonb) from public._ship_cards(t) c)))),
    'wants', case when t.live and t.listed then coalesce((select jsonb_agg(w.card order by w.created_at desc) from public.trade_wants w where w.user_id = t.user_id), '[]'::jsonb) else '[]'::jsonb end,
    'open', (select r.id from public.trade_requests r where r.from_user = uid and r.to_user = t.user_id and r.status = 'new' order by r.created_at desc limit 1));
end $$;

-- as in 2026-12-28c-ships.sql, plus the figurehead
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
             'place', t.place, 'state', t.state, 'updated', t.updated_at, 'figurehead', public._figurehead(t), 'near', coalesce(t.state = me.state, false), 'trust', public._trader_trust(t.user_id),
             'count', h.n, 'trunks', h.trunks, 'has_n', h.has_n, 'has', h.has) x
      from public.trade_lists t
      cross join lateral (
        select coalesce(sum(c.qty), 0)::int n, count(distinct c.trunk)::int trunks, count(*) filter (where c.card = any(k))::int has_n,
               coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'card', c.card) order by c.name) filter (where c.card = any(k)), '[]'::jsonb) has
          from public._ship_cards(t) c) h
     where t.live and t.listed and t.user_id <> uid and h.n > 0 and not public._kept_apart(t.user_id, uid)
     order by (h.has_n > 0) desc, coalesce(t.state = me.state, false) desc, t.updated_at desc limit 60) s;
  return jsonb_build_object('ships', out, 'mine', case when me.user_id is null then null else jsonb_build_object('id', me.id, 'name', public._trader_name(me),
    'ship', nullif(btrim(me.ship_name), ''), 'look', coalesce(me.ship_look, 'navy'), 'figurehead', public._figurehead(me), 'live', me.live, 'listed', me.listed,
    'count', (select coalesce(sum(c.qty), 0) from public._ship_cards(me) c)) end);
end $$;

-- as in 2026-12-28d-meet-in-person.sql, plus both ships' looks
create or replace function public._trade_more(r public.trade_requests, uid uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when r.status not in ('new', 'accepted') then '{}'::jsonb else jsonb_build_object(
    'proofs', public._proofs_for(array[r.to_user], array(select i->>'id' from jsonb_array_elements(r.items) i))
           || public._proofs_for(array[r.from_user], array(select i->>'id' from jsonb_array_elements(r.offer) i)),
    'need', to_jsonb(public._photo_need(r.items || r.offer)),
    'ships', jsonb_build_object('mine', public._ship_face(uid), 'theirs', public._ship_face(case when r.from_user = uid then r.to_user else r.from_user end)),
    'can_meet', public._is_tester(r.from_user) and public._is_tester(r.to_user),
    'meet', (select jsonb_build_object('place', m.place, 'at', m.at, 'mine', m.by_user = uid, 'agreed', m.agreed_at is not null, 'rev', m.rev, 'done_at', m.done_at,
        'i_ok', coalesce((case when r.from_user = uid then m.a_ok_at else m.b_ok_at end) > now() - interval '2 hours', false),
        'they_ok', coalesce((case when r.from_user = uid then m.b_ok_at else m.a_ok_at end) > now() - interval '2 hours', false),
        'moved', case when r.from_user = uid then m.a_moved else m.b_moved end) from public.trade_meets m where m.rid = r.id)) end
$$;

notify pgrst, 'reload schema';

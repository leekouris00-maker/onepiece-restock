-- OneMate: report and block in trading (15 Dec 2026). Apple guideline 1.2 asks for this wherever people can write to each other.
-- Paste into Supabase > SQL Editor > New query, then Run. Safe to run again. Needs 2026-12-02-traders.sql first.
--   trade_blocks    who blocked whom. Works both ways: neither finds the other or can send a trade request.
--   trade_reports   what was reported, with a copy of the words at the time. Read it in Table Editor; answer within 24 hours.
--   trade_bans      add a row here (user_id) to stop someone trading: off search, no requests in or out.

create table if not exists public.trade_blocks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  blocked uuid not null references auth.users on delete cascade,
  name text,
  created_at timestamptz not null default now(),
  unique (user_id, blocked)
);
create index if not exists trade_blocks_blocked on public.trade_blocks (blocked);
create table if not exists public.trade_reports (
  id uuid primary key default gen_random_uuid(),
  reporter uuid references auth.users on delete set null,
  reported uuid references auth.users on delete cascade,
  reason text not null,
  note text,
  said jsonb,
  done boolean not null default false,
  created_at timestamptz not null default now()
);
create table if not exists public.trade_bans (
  user_id uuid primary key references auth.users on delete cascade,
  why text,
  created_at timestamptz not null default now()
);
alter table public.trade_blocks enable row level security;
alter table public.trade_reports enable row level security;
alter table public.trade_bans enable row level security;
revoke all on public.trade_blocks, public.trade_reports, public.trade_bans from anon, authenticated;
grant all on public.trade_blocks, public.trade_reports, public.trade_bans to service_role;

-- true when these two shouldn't meet: either blocked the other, or either is banned
create or replace function public._kept_apart(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.trade_blocks x where (x.user_id = a and x.blocked = b) or (x.user_id = b and x.blocked = a))
      or exists (select 1 from public.trade_bans x where x.user_id = a or x.user_id = b)
$$;
revoke all on function public._kept_apart(uuid, uuid) from public, anon, authenticated;

-- words that can't go in a trade name, place, message or reply (common number-for-letter swaps included)
create or replace function public._rude(t text) returns boolean
language sql immutable set search_path = '' as $$
  select translate(lower(coalesce(t, '')), '013457@$!', 'oieastasi')
    ~ '\m(fuck\w*|motherfuck\w*|cunts?|shit(s|ty|head)?|bitch(es)?|whores?|sluts?|wank(er|ers)|rap(e|ist|ists)|nigg(a|as|er|ers)|fag(s|got|gots)?|chinks?|gooks?|kikes?|spics?|tranny|trannies|retard(s|ed)?|kys|kill yourself|nudes?|porn\w*)\M'
$$;
revoke all on function public._rude(text) from public, anon, authenticated;

create or replace function public._trade_list_check() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.name is not distinct from old.name and new.place is not distinct from old.place then return new; end if;
  if public._rude(new.name) or public._rude(new.place) then raise exception 'Please choose a different name or place: that has a word we don’t allow'; end if;
  return new;
end $$;
drop trigger if exists trade_list_check on public.trade_lists;
create trigger trade_list_check before insert or update on public.trade_lists for each row execute function public._trade_list_check();

create or replace function public._trade_request_check() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.message is not distinct from old.message and new.reply is not distinct from old.reply and new.items is not distinct from old.items
     and (new.status = old.status or new.status in ('declined', 'cancelled')) then return new; end if;
  if public._kept_apart(new.from_user, new.to_user) then raise exception 'You can’t trade with this person'; end if;
  if public._rude(new.message) or public._rude(new.reply) then raise exception 'Please reword your message: it has a word we don’t allow'; end if;
  return new;
end $$;
drop trigger if exists trade_request_check on public.trade_requests;
create trigger trade_request_check before insert or update on public.trade_requests for each row execute function public._trade_request_check();

-- Report and / or block the person behind a trade list (lid) or a trade request (rid). Reporting always blocks too.
create or replace function public.report_trader(lid text default null, rid uuid default null, reason text default null, note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); who uuid; nm text; words jsonb; r public.trade_requests; t public.trade_lists;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  if rid is not null then
    select * into r from public.trade_requests q where q.id = rid and uid in (q.from_user, q.to_user);
    if r.id is null then raise exception 'Request not found'; end if;
    who := case when r.to_user = uid then r.from_user else r.to_user end;
    words := jsonb_build_object('request', r.id, 'message', r.message, 'reply', r.reply, 'from_them', r.from_user = who);
  else
    select q.user_id into who from public.trade_lists q where q.id = lid and q.live;
    if who is null then raise exception 'This trade list is switched off'; end if;
  end if;
  if who = uid then raise exception 'That’s you'; end if;
  select * into t from public.trade_lists q where q.user_id = who;
  nm := case when t.user_id is null then coalesce(r.from_name, 'A OneMate collector') else public._trader_name(t) end;
  insert into public.trade_blocks (user_id, blocked, name) values (uid, who, nm) on conflict (user_id, blocked) do nothing;
  update public.trade_requests q set status = case when q.from_user = uid then 'cancelled' else 'declined' end, updated_at = now(), answer_notified_at = now()
   where q.status = 'new' and ((q.from_user = uid and q.to_user = who) or (q.from_user = who and q.to_user = uid));
  if nullif(btrim(reason), '') is not null then
    if (select count(*) from public.trade_reports q where q.reporter = uid and q.created_at > now() - interval '1 day') >= 20 then
      raise exception 'That’s a lot of reports today. Email hello@onemate.au and we’ll help.'; end if;
    insert into public.trade_reports (reporter, reported, reason, note, said)
    values (uid, who, left(btrim(report_trader.reason), 60), left(nullif(btrim(report_trader.note), ''), 600),
            coalesce(words, '{}'::jsonb) || jsonb_build_object('name', nm, 'place', t.place, 'list', t.id));
  end if;
  return jsonb_build_object('ok', true, 'name', nm);
end $$;
revoke all on function public.report_trader(text, uuid, text, text) from public, anon;
grant execute on function public.report_trader(text, uuid, text, text) to authenticated;

create or replace function public.my_blocks() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name, 'at', b.created_at) order by b.created_at desc), '[]'::jsonb)
    from public.trade_blocks b where b.user_id = auth.uid()
$$;
revoke all on function public.my_blocks() from public, anon;
grant execute on function public.my_blocks() to authenticated;
create or replace function public.unblock_trader(bid uuid) returns void
language sql security definer set search_path = '' as $$ delete from public.trade_blocks b where b.id = bid and b.user_id = auth.uid() $$;
revoke all on function public.unblock_trader(uuid) from public, anon;
grant execute on function public.unblock_trader(uuid) to authenticated;

-- search, browse and requests: the same as 2026-12-02-traders.sql, minus people you're kept apart from
create or replace function public.traders_for(keys text[], nums text[] default '{}') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare out jsonb;
begin
  if coalesce(cardinality(keys), 0) + coalesce(cardinality(nums), 0) = 0 or coalesce(cardinality(keys), 0) > 200 then return '[]'::jsonb; end if;
  select coalesce(jsonb_agg(x order by (x->>'updated') desc), '[]'::jsonb) into out from (
    select jsonb_build_object('id', t.id, 'name', public._trader_name(t), 'place', t.place, 'state', t.state, 'updated', t.updated_at,
             'cards', jsonb_agg(jsonb_build_object('id', o.id, 'card', o.card, 'name', o.name, 'qty', o.qty, 'cond', o.cond, 'lang', o.lang, 'num', o.num))) x
      from public.trade_lists t, lateral public._trade_items(t) o
     where t.live and t.listed and t.user_id is distinct from auth.uid() and not public._kept_apart(t.user_id, auth.uid())
       and (o.card = any(keys) or upper(coalesce(o.num, '')) = any(nums))
     group by t.user_id, t.id, t.name, t.place, t.state, t.updated_at
     limit 50) s;
  return out;
end $$;
create or replace function public.traded_cards() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('k', k, 'num', num, 'people', n)), '[]'::jsonb) from (
    select o.card k, upper(o.num) num, count(distinct t.user_id) n
      from public.trade_lists t, lateral public._trade_items(t) o
     where t.live and t.listed and t.user_id is distinct from auth.uid() and not public._kept_apart(t.user_id, auth.uid())
     group by o.card, upper(o.num) limit 20000) s
$$;
create or replace function public.find_traders(st text default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x order by (x->>'updated') desc), '[]'::jsonb) from (
    select jsonb_build_object('id', t.id, 'name', public._trader_name(t), 'place', t.place, 'state', t.state, 'updated', t.updated_at,
             'count', (select coalesce(sum(o.qty), 0) from public._trade_items(t) o),
             'cards', (select coalesce(jsonb_agg(c.card), '[]'::jsonb) from (select o.card from public._trade_items(t) o where o.card is not null limit 6) c),
             'mine', t.user_id = auth.uid()) x
      from public.trade_lists t
     where t.live and t.listed and (st is null or st = '' or t.state = st) and (t.user_id = auth.uid() or not public._kept_apart(t.user_id, auth.uid()))
     order by t.updated_at desc limit 200) s
$$;
create or replace function public.my_trades() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then return jsonb_build_object('got', '[]'::jsonb, 'sent', '[]'::jsonb); end if;
  return jsonb_build_object(
    'got', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'name', r.from_name, 'their_list', r.from_list, 'items', r.items, 'cash', r.cash,
        'message', r.message, 'status', r.status, 'reply', r.reply, 'created_at', r.created_at, 'updated_at', r.updated_at)
        order by (r.status = 'new') desc, r.created_at desc)
      from public.trade_requests r where r.to_user = uid and r.status <> 'cancelled' and r.created_at > now() - interval '120 days'
       and not exists (select 1 from public.trade_blocks b where b.user_id = uid and b.blocked = r.from_user)), '[]'::jsonb),
    'sent', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'name', coalesce(public._trader_name(t), 'A OneMate collector'), 'list_id', r.list_id,
        'place', t.place, 'items', r.items, 'cash', r.cash, 'message', r.message, 'status', r.status, 'reply', r.reply,
        'created_at', r.created_at, 'updated_at', r.updated_at) order by r.updated_at desc)
      from public.trade_requests r left join public.trade_lists t on t.user_id = r.to_user
     where r.from_user = uid and r.created_at > now() - interval '120 days'
       and not exists (select 1 from public.trade_blocks b where b.user_id = uid and b.blocked = r.to_user)), '[]'::jsonb));
end $$;

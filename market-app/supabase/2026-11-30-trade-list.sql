-- OneMate: trade list + QR code (30 Nov 2026). Paste into Supabase > SQL Editor > New query, then Run. Safe to run again.
-- Needs schema.sql and 2026-11-29-earn.sql first (2026-11-26-binders.sql is optional: without it only collection groups can be shared).
--
--   trade_lists   one row per person: an unguessable link id (shown as a QR code), a display name, on/off, which
--                 collection groups and binders are on the list, and cards hidden from it.
--   get_trade_list(id)  what anyone with the link sees (no sign-in): name + the cards on the list (card, name, version,
--                 condition, language, quantity). Never what you paid, your notes, photos or your email.
--                 Switched off = nothing comes back (except to you).

create table if not exists public.trade_lists (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  id text not null unique default substr(replace(gen_random_uuid()::text, '-', ''), 1, 12) check (id ~ '^[a-z0-9]{12}$'),
  name text check (name is null or length(name) <= 40),
  live boolean not null default false,
  groups text[] not null default '{}' check (cardinality(groups) <= 100),
  binders text[] not null default '{}' check (cardinality(binders) <= 100),
  hidden text[] not null default '{}' check (cardinality(hidden) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.trade_lists enable row level security;
drop policy if exists "own row" on public.trade_lists;
create policy "own row" on public.trade_lists for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on public.trade_lists to authenticated;
revoke all on public.trade_lists from anon;
grant all on public.trade_lists to service_role;

create or replace function public.get_trade_list(lid text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare t record; pick text[] := '{}'; bgroups text[] := '{}'; items jsonb;
begin
  if lid is null or lid !~ '^[a-z0-9]{12}$' then return null; end if;
  select * into t from public.trade_lists where id = lid;
  if t.user_id is null or (not t.live and t.user_id is distinct from auth.uid()) then return null; end if;
  if to_regclass('public.binders') is not null and cardinality(t.binders) > 0 then
    select coalesce(array_agg(distinct substr(x, 3)), '{}') into pick
      from public.binders b, jsonb_array_elements_text(case when jsonb_typeof(b.slots) = 'array' then b.slots else '[]'::jsonb end) x
     where b.user_id = t.user_id and b.id = any(t.binders) and b.source->>'kind' in ('pick', 'group') and x like 'o:%';
    select coalesce(array_agg(distinct b.source->>'group'), '{}') into bgroups
      from public.binders b where b.user_id = t.user_id and b.id = any(t.binders) and b.source->>'kind' = 'group';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'card', o.card, 'name', o.name, 'qty', o.qty, 'kind', o.kind,
                                               'cond', o.cond, 'lang', o.lang, 'num', o.num) order by o.name), '[]'::jsonb) into items
    from (select * from public.owned o
           where o.user_id = t.user_id and o.status = 'owned' and not (o.id = any(t.hidden))
             and (coalesce(o.grp, 'Other') = any(t.groups) or coalesce(o.grp, 'Other') = any(bgroups) or o.id = any(pick))
           order by o.name limit 2000) o;
  return jsonb_build_object('name', coalesce(nullif(btrim(t.name), ''), 'A OneMate collector'), 'live', t.live,
                            'mine', t.user_id = auth.uid(), 'updated', t.updated_at, 'items', items);
end $$;
revoke all on function public.get_trade_list(text) from public;
grant execute on function public.get_trade_list(text) to anon, authenticated;

-- usage counts learn two names: opening your trade QR, and opening someone's trade list
create or replace function public.track(what text) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then return; end if;
  if what not in ('open','search','card_add','scan_add','alert_set','import','export','trade','deck','sets','sales','watchlist','rewards','shop','share','meta','promos','binders','movers','poster','restocks',
                  'buy_tcg','buy_ebay','store','listing','store_ask','store_pay','pro','pro_start','trade_qr','trade_list') then return; end if;
  insert into public.usage (user_id, name, day) values (uid, what, public._mel_today())
  on conflict (user_id, name, day) do update set n = least(public.usage.n + 1, 500);
end $$;


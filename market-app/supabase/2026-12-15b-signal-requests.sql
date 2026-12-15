-- 15 Dec 2026: "Check eBay listings for this card" (Pro). Market signals look up eBay listings automatically for
-- cards worth A$25+ (card_signals.py). For any other card, a Pro member can ask: the card joins the daily run
-- (usually ready the next morning) and stays on the 3-day rotation for 30 days.
-- Up to 5 new requests a person a day. Safe to run more than once.
create table if not exists public.signal_requests (
  user_id uuid not null references auth.users (id) on delete cascade,
  card    text not null check (card ~ '^t:[0-9]{1,12}$'),
  at      timestamptz not null default now(),
  primary key (user_id, card)
);
create index if not exists signal_requests_at on public.signal_requests (at);
alter table public.signal_requests enable row level security;
drop policy if exists "own signal requests" on public.signal_requests;
create policy "own signal requests" on public.signal_requests for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.signal_requests from anon, authenticated;
grant select on public.signal_requests to authenticated;

-- returns {ok: true, left: n} or {ok: false, why: 'pro' | 'limit' | 'card'}
create or replace function public.request_signals(p_card text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); used int;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  if p_card is null or p_card !~ '^t:[0-9]{1,12}$' then return jsonb_build_object('ok', false, 'why', 'card'); end if;
  if not public._has_pro(uid) then return jsonb_build_object('ok', false, 'why', 'pro'); end if;
  if exists (select 1 from public.signal_requests r where r.user_id = uid and r.card = p_card and r.at > now() - interval '30 days') then
    select count(*) into used from public.signal_requests r where r.user_id = uid and r.at > now() - interval '1 day';
    return jsonb_build_object('ok', true, 'left', greatest(0, 5 - used));
  end if;
  select count(*) into used from public.signal_requests r where r.user_id = uid and r.at > now() - interval '1 day';
  if used >= 5 then return jsonb_build_object('ok', false, 'why', 'limit'); end if;
  insert into public.signal_requests (user_id, card) values (uid, p_card)
  on conflict (user_id, card) do update set at = now();
  return jsonb_build_object('ok', true, 'left', 4 - used);
end $$;
revoke all on function public.request_signals(text) from public, anon;
grant execute on function public.request_signals(text) to authenticated;

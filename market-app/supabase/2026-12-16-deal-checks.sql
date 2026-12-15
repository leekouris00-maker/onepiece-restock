-- 16 Dec 2026: Deal Checker (Pro only). A member pastes an eBay link, or the title and price of a listing anywhere
-- else, and gets Good buy / Fair / Overpriced / Can't tell. This keeps each check: for the 30-a-day limit, the
-- member's own "Checked by you" list, and a "saved you A$X" total later. Safe to run more than once.
create table if not exists public.deal_checks (
  id      bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  at      timestamptz not null default now(),
  src     text not null check (src in ('ebay', 'text')),
  listing text check (listing is null or char_length(listing) <= 200),
  card    text check (card is null or char_length(card) <= 80),
  verdict text check (verdict is null or verdict in ('good', 'fair', 'over', 'cant', 'nocard')),
  total   numeric(10, 2),
  value   numeric(10, 2)
);
create index if not exists deal_checks_user_at on public.deal_checks (user_id, at desc);
alter table public.deal_checks enable row level security;
drop policy if exists "own deal checks" on public.deal_checks;
create policy "own deal checks" on public.deal_checks for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.deal_checks from anon, authenticated;
grant select on public.deal_checks to authenticated;

-- Start a check. Returns {ok: true, id, left} or {ok: false, why: 'pro' | 'limit'}.
create or replace function public.deal_check_start(p_src text, p_listing text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); used int; new_id bigint;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  if p_src is null or p_src not in ('ebay', 'text') then raise exception 'Unknown kind of check'; end if;
  if not public._has_pro(uid) then return jsonb_build_object('ok', false, 'why', 'pro'); end if;
  select count(*) into used from public.deal_checks d where d.user_id = uid and d.at > now() - interval '1 day';
  if used >= 30 then return jsonb_build_object('ok', false, 'why', 'limit'); end if;
  insert into public.deal_checks (user_id, src, listing) values (uid, p_src, left(p_listing, 200)) returning id into new_id;
  return jsonb_build_object('ok', true, 'id', new_id, 'left', 29 - used);
end $$;

-- Keep what the check found (the member's own check, within an hour of starting it).
create or replace function public.deal_check_save(p_id bigint, p_card text, p_verdict text, p_total numeric, p_value numeric) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if p_verdict is null or p_verdict not in ('good', 'fair', 'over', 'cant', 'nocard') then raise exception 'Unknown verdict'; end if;
  update public.deal_checks d
     set card = left(p_card, 80), verdict = p_verdict,
         total = case when p_total between 0 and 9999999 then round(p_total, 2) end,
         value = case when p_value between 0 and 9999999 then round(p_value, 2) end
   where d.id = p_id and d.user_id = auth.uid() and d.at > now() - interval '1 hour';
end $$;

revoke all on function public.deal_check_start(text, text) from public, anon;
revoke all on function public.deal_check_save(bigint, text, text, numeric, numeric) from public, anon;
grant execute on function public.deal_check_start(text, text) to authenticated;
grant execute on function public.deal_check_save(bigint, text, text, numeric, numeric) to authenticated;

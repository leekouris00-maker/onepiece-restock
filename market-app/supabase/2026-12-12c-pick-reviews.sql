-- Our top pick: the owner approves every pick before it goes live (12 Dec 2026).
-- Lee: "Every top pick has been bad so far" -> he chose to approve each pick himself.
-- ebay_value.py (every 30 min) reads this table with the service key: the best listing that passes every check and
-- isn't reviewed yet is "pending" (the owner gets a phone notification and sees it on /pick with Approve / Reject);
-- the live pick is the best one the owner approved. Rejecting also bans that seller from future picks.
-- Approving or rejecting starts the eBay job straight away (public._gh_dispatch, from 2026-12-08d-on-time-starts.sql),
-- so the decision shows within a minute or two.
-- Safe to run more than once.

create table if not exists public.pick_reviews (
  listing_id text primary key,
  decision   text not null check (decision in ('approved', 'rejected')),
  seller     text,
  card       text,
  title      text,
  total      numeric,
  decided_at timestamptz not null default now(),
  decided_by uuid
);
alter table public.pick_reviews enable row level security;
revoke all on public.pick_reviews from anon, authenticated;
grant all on public.pick_reviews to service_role;

drop policy if exists "owners read pick reviews" on public.pick_reviews;
create policy "owners read pick reviews" on public.pick_reviews for select to authenticated
  using (public._is_owner(auth.uid()));
grant select on public.pick_reviews to authenticated;

create or replace function public.review_pick(p_id text, p_decision text, p_seller text default null,
                                              p_card text default null, p_title text default null, p_total numeric default null)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not public._is_owner(auth.uid()) then
    raise exception 'Only the owner can review the top pick';
  end if;
  if p_decision not in ('approved', 'rejected') then
    raise exception 'decision must be approved or rejected';
  end if;
  insert into public.pick_reviews (listing_id, decision, seller, card, title, total, decided_by)
  values (p_id, p_decision, p_seller, p_card, p_title, p_total, auth.uid())
  on conflict (listing_id) do update set decision = excluded.decision, seller = coalesce(excluded.seller, public.pick_reviews.seller),
    decided_at = now(), decided_by = excluded.decided_by;
  begin
    perform public._gh_dispatch('ebay-value.yml');      -- show the decision now, not at the next half hour
  exception when others then
    null;                                               -- no GitHub token in the Vault: the next scheduled run picks it up
  end;
  return true;
end $$;
revoke all on function public.review_pick(text, text, text, text, text, numeric) from public, anon;
grant execute on function public.review_pick(text, text, text, text, text, numeric) to authenticated;

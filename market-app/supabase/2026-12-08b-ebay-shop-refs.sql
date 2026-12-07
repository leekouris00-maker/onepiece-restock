-- eBay shop price check (8 Dec 2026): the green / yellow / red price dots on Market › Prices › Live on eBay.
-- Paste into Supabase > SQL Editor > New query, then Run. Safe to run again. Needs 2026-12-08-ebay-shop.sql.
-- ebay_shop.py keeps here, for a day, what other eBay listings of a card + version + language + grade ask
-- (key 'OP05-119|en|PSA 10|aa'), so it doesn't search eBay for the same card every 15 minutes.
-- Only the job (service role) reads or writes it.
create table if not exists public.ebay_shop_refs (
  key text primary key,
  vals jsonb not null default '[]',     -- [[eBay item id, delivered A$], ...]
  checked_at timestamptz not null default now()
);
alter table public.ebay_shop_refs enable row level security;
revoke all on public.ebay_shop_refs from anon, authenticated;
grant all on public.ebay_shop_refs to service_role;

-- eBay shop rows (8 Dec 2026): Market > Shop > eBay, like Collectr's Shop tab.
-- Paste into Supabase > SQL Editor > New query, then Run. Safe to run again.
-- ebay_shop.py (.github/workflows/ebay-shop.yml, every 15 minutes) fills one row per section:
-- auctions ending soon (graded, sealed), Buy It Now (graded, sealed) and new listings from the newest set.
-- Anyone can read it (signed in or not); only the job (service role) writes.
create table if not exists public.ebay_shop (
  id text primary key,                 -- 'ending_graded', 'ending_sealed', 'bin_graded', 'bin_sealed', 'latest_set'
  title text not null,
  sort int not null default 0,
  kind text not null default 'bin',    -- 'auction' | 'bin'
  items jsonb not null default '[]',   -- [{id, t, img, url, p, post, loc, kind, end, bids, offers, grade}]
  updated_at timestamptz not null default now()
);
alter table public.ebay_shop enable row level security;
drop policy if exists "anyone reads" on public.ebay_shop;
create policy "anyone reads" on public.ebay_shop for select to anon, authenticated using (true);
grant select on public.ebay_shop to anon, authenticated;
grant all on public.ebay_shop to service_role;

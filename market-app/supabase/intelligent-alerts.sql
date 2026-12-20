ALTER TABLE public.watchlist
  ADD COLUMN IF NOT EXISTS deal_nm boolean NOT NULL DEFAULT false;

-- Collection alerts (8 Dec 2026, Pro): two on/off settings read by push_alerts.py each morning.
--   moves  = phone alert when a card you own goes up or down 20%+ in a week, or reaches its highest price ever
--   weekly = Monday collection report
-- Both default to on. Safe to run more than once. Needs 2026-11-27-bounty.sql (notify_prefs) — this file makes
-- the table itself if that one hasn't been run.
create table if not exists public.notify_prefs (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  streak boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.notify_prefs add column if not exists moves boolean not null default true;
alter table public.notify_prefs add column if not exists weekly boolean not null default true;

alter table public.notify_prefs enable row level security;
drop policy if exists "own row" on public.notify_prefs;
create policy "own row" on public.notify_prefs for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on public.notify_prefs to authenticated;
revoke all on public.notify_prefs from anon;
grant all on public.notify_prefs to service_role;

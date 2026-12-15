-- ---------- Part 1 of 10: shop items you can buy again, and the tables they use ----------
insert into public.shop_items (id, label, cost, aud, sort, active, kind, pro_only, once, sub) values
  ('scans10', '+10 scans this month', 150, 0, 62, true, 'digital', false, false, 'Ten more camera scans, until the month resets'),
  ('alert1', '+1 price alert', 150, 0, 63, true, 'digital', false, false, 'One more price alert, for good. Up to 5'),
  ('pass1', '24 hours of Pro', 200, 0, 64, true, 'digital', false, false, 'Every Pro feature for a day. Not while you already have Pro'),
  ('repair', 'Streak repair', 200, 0, 65, true, 'digital', false, false, 'Fills in one day you missed, so your streak carries on')
on conflict (id) do update set label = excluded.label, cost = excluded.cost, active = true, kind = 'digital',
  pro_only = false, once = false, sub = excluded.sub;
create table if not exists public.scan_extra (
  user_id uuid not null references auth.users on delete cascade,
  month date not null,
  n integer not null default 0,
  primary key (user_id, month)
);
create table if not exists public.comebacks (
  user_id uuid not null references auth.users on delete cascade,
  day date not null,
  created_at timestamptz not null default now(),
  primary key (user_id, day)
);
alter table public.scan_extra enable row level security;
alter table public.comebacks enable row level security;
revoke all on public.scan_extra from anon, authenticated;
revoke all on public.comebacks from anon, authenticated;
grant all on public.scan_extra to service_role;
grant all on public.comebacks to service_role;
alter table public.checkins add column if not exists patched boolean not null default false;

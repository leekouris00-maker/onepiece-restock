-- OneMate set bounties, part 1 of 8 (13 Dec 2026). Run the parts in order, one at a time.
-- ---------- Part 1 of 4: the set facts table ----------
create table if not exists public.set_info (
  code text primary key,            -- card-number prefix: OP05, EB01, ST10
  name text not null,
  kind text not null check (kind in ('booster','extra','starter')),
  set_id text,
  released date,
  size integer not null check (size between 10 and 400),
  leaders text[] not null default '{}',
  secs text[] not null default '{}',
  updated_at timestamptz not null default now()
);
alter table public.set_info enable row level security;
drop policy if exists "read all" on public.set_info;
create policy "read all" on public.set_info for select to anon, authenticated using (true);
revoke insert, update, delete on public.set_info from anon, authenticated;
grant select on public.set_info to anon, authenticated;
grant all on public.set_info to service_role;

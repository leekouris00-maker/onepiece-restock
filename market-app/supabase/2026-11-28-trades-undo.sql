-- One Piece Market: trade history + undo for restock posts (28 Nov 2026). Every trade done with "Do this trade in my collection"
-- is kept here so it can be looked back on and undone later, from any device.
-- Paste into Supabase > SQL Editor > New query, then Run. Safe to run again.
-- Until this is run, the app keeps trade history on the device instead.
create table if not exists public.trades (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  data jsonb not null,             -- { at, pct, give:[{owned,k,name,qty,each,row}], get:[{owned,k,name,qty,each}], giveTotal, getTotal, undone }
  created_at timestamptz not null default now()
);
create index if not exists trades_user on public.trades (user_id, created_at desc);
alter table public.trades enable row level security;
drop policy if exists "own trades" on public.trades;
create policy "own trades" on public.trades for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on public.trades to authenticated;
revoke all on public.trades from anon;
grant all on public.trades to service_role;

-- Undo for restock posts: "Sold out" and "Delete my post" can be taken back for a few seconds.
-- (Delete first marks the post sold out and only deletes it once the Undo has passed.)
create or replace function public.reopen_restock(pid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Sign in first'; end if;
  update public.restock_posts set gone_at = null where id = pid and (user_id = uid or public._is_owner(uid));
end $$;
revoke all on function public.reopen_restock(uuid) from public, anon;
grant execute on function public.reopen_restock(uuid) to authenticated;

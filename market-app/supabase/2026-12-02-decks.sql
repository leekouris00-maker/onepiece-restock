-- OneMate: Decks (2 Dec 2026). Collection → Decks: decks you play, with their cards (like Binders, but a decklist).
-- Paste into Supabase > SQL Editor > New query, then Run. Safe to run again. Needs schema.sql.
-- Until this is run, decks are kept on the phone that made them (moved to the account once it is).
--
--   decks   one row per deck: name, the cards as [["OP17-039",1],["OP17-118",4],…] (leader included), a note,
--           its order in the list. Only you can read or change your decks.
-- Also adds Lee's Rocks deck (Blue Rocks.D.Xebec, from his 18 Nov list) to the owner account, once.

create table if not exists public.decks (
  id text primary key check (length(id) between 4 and 40),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null default 'My deck' check (length(name) <= 60),
  cards jsonb not null default '[]'::jsonb check (jsonb_typeof(cards) = 'array' and jsonb_array_length(cards) <= 120),
  note text check (note is null or length(note) <= 2000),
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists decks_user on public.decks (user_id, position);
alter table public.decks enable row level security;
drop policy if exists "own decks" on public.decks;
create policy "own decks" on public.decks for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on public.decks to authenticated;
revoke all on public.decks from anon;
grant all on public.decks to service_role;

-- Lee's Rocks deck for the owner account (skipped if that account already has a deck called "Rocks")
do $$ begin
  if to_regclass('public.owners') is not null then
    insert into public.decks (id, user_id, name, cards, note, position)
    select 'rocks-' || substr(md5(o.user_id::text), 1, 8), o.user_id, 'Rocks',
      '[["OP17-039",1],["OP17-118",4],["OP17-046",4],["OP17-048",4],["OP17-040",4],["OP17-049",4],["OP17-045",4],["OP17-054",4],["OP17-055",4],["OP17-056",4],["OP08-051",4],["OP17-052",4],["OP17-042",4],["OP17-044",2]]'::jsonb,
      'Blue Rocks.D.Xebec. 4 Don Marlon + 4 Kaido, 2 Captain John, no Streusen.', 0
    from public.owners o
    where not exists (select 1 from public.decks dd where dd.user_id = o.user_id and dd.name = 'Rocks')
    on conflict (id) do nothing;
  end if;
end $$;

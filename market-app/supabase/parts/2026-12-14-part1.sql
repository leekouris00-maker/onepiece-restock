-- ---------- Part 1 of 7: rank-up rewards (points, once per rank, from bounty earned by activity) ----------
do $$ declare c text; begin
  select conname into c from pg_constraint
   where conrelid = 'public.points_ledger'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%kind%';
  if c is not null then execute format('alter table public.points_ledger drop constraint %I', c); end if;
  alter table public.points_ledger add constraint points_ledger_kind_check
    check (kind in ('checkin','streak','milestone','quest','redeem','refund','adjust','rank'));
end $$;
create table if not exists public.rank_claims (
  user_id uuid not null references auth.users on delete cascade,
  id text not null,
  pts integer not null,
  created_at timestamptz not null default now(),
  primary key (user_id, id)
);
alter table public.rank_claims enable row level security;
revoke all on public.rank_claims from anon, authenticated;
grant all on public.rank_claims to service_role;
-- bounty from activity (check-ins, streaks, milestones, weekly bounties) at normal amounts; set bounty and rank rewards don't count
create or replace function public._act_bounty(uid uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(coalesce(base, delta)), 0)::integer from public.points_ledger
   where user_id = uid and kind in ('checkin','streak','milestone','quest')
$$;
create or replace function public._rank_steps() returns table (id text, label text, at integer, pts integer)
language sql immutable set search_path = '' as $$
  values ('supernova','Supernova',500,100), ('worstgen','Worst Generation',1000,250), ('warlord','Warlord',2000,500),
         ('emperor','Emperor',5000,1000), ('king','Pirate King',10000,2500)
$$;
revoke all on function public._act_bounty(uuid) from public, anon, authenticated;

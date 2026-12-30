-- OneMate audit fixes (30 Dec 2026). Run the whole file in Supabase > SQL Editor. Safe to run again.
--   1. the deals board and Lee's review list get a private place (they were readable in a public file)
--   2. the "own rows" rules check who you are once per question instead of once per row
--   3. indexes on the columns that point at other tables (faster lists, much faster account deletion)
--   4. errors people run into are counted for the owner's stats page (no names, no emails)
-- Nothing is deleted and nobody's access changes.

-- 1. ---------------------------------------------------------------------------------------------------------------
create table if not exists public.deal_private (
  id int primary key default 1 check (id = 1),
  data jsonb not null default '{}'::jsonb,
  listing_time bigint,
  updated_at timestamptz not null default now()
);
alter table public.deal_private enable row level security;      -- no rules: only the job's key and the function below
revoke all on public.deal_private from public, anon, authenticated;
grant select, insert, update on public.deal_private to service_role;

create or replace function public.deals_private() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case
    when public._is_owner(auth.uid()) then (d.data - 'suggest_checks' - 'recorded') || jsonb_build_object('listing_time', d.listing_time)
    when public._is_tester(auth.uid()) then jsonb_build_object('pick', d.data -> 'pick', 'solid', d.data -> 'solid', 'board', d.data -> 'board',
      'suggest', d.data -> 'suggest', 'listing_time', d.listing_time)
    else null end
  from public.deal_private d where d.id = 1 $$;
revoke all on function public.deals_private() from public, anon;
grant execute on function public.deals_private() to authenticated;

-- 2. ---------------------------------------------------------------------------------------------------------------
do $$
declare p record; q text; c text;
begin
  for p in select * from pg_policies where schemaname = 'public' and coalesce(qual, '') || coalesce(with_check, '') like '%auth.uid()%' loop
    q := replace(replace(p.qual, '( SELECT auth.uid() AS uid)', 'auth.uid()'), 'auth.uid()', '(select auth.uid())');
    c := replace(replace(p.with_check, '( SELECT auth.uid() AS uid)', 'auth.uid()'), 'auth.uid()', '(select auth.uid())');
    execute format('alter policy %I on public.%I', p.policyname, p.tablename)
      || case when q is null then '' else ' using (' || q || ')' end
      || case when c is null then '' else ' with check (' || c || ')' end;
  end loop;
end $$;

-- 3. ---------------------------------------------------------------------------------------------------------------
do $$
declare f record;
begin
  for f in
    select k.conrelid::regclass as tab, r.relname, a.attname
      from pg_constraint k join pg_class r on r.oid = k.conrelid
      join pg_attribute a on a.attrelid = k.conrelid and a.attnum = k.conkey[1]
     where k.contype = 'f' and k.connamespace = 'public'::regnamespace
       and not exists (select 1 from pg_index i where i.indrelid = k.conrelid and i.indkey[0] = k.conkey[1])
  loop
    execute format('create index if not exists %I on %s (%I)', left(f.relname || '_' || f.attname || '_fk', 63), f.tab, f.attname);
  end loop;
end $$;

-- 4. ---------------------------------------------------------------------------------------------------------------
create table if not exists public.app_errors (
  id text primary key,                      -- the same error on the same page and version is one row, counted
  message text not null, stack text, page text, version text, platform text,
  times int not null default 1, first_at timestamptz not null default now(), last_at timestamptz not null default now()
);
create index if not exists app_errors_last on public.app_errors (last_at desc);
alter table public.app_errors enable row level security;       -- no rules: only the functions below
revoke all on public.app_errors from public, anon, authenticated;

create or replace function public.report_error(p_message text, p_stack text default null, p_page text default null, p_version text default null, p_platform text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare m text := left(coalesce(p_message, ''), 300); k text;
begin
  if length(m) < 3 then return; end if;
  -- anything that looks like an email address or a sign-in key is taken out before it's kept
  m := regexp_replace(regexp_replace(m, '[^[:space:]@]+@[^[:space:]@]+', '[email]', 'g'), '[A-Za-z0-9_-]{30,}', '[key]', 'g');
  k := md5(m || '|' || coalesce(left(p_page, 60), '') || '|' || coalesce(left(p_version, 40), '') || '|' || coalesce(left(p_platform, 20), ''));
  update public.app_errors set times = times + 1, last_at = now() where id = k;
  if found then return; end if;
  if (select count(*) from public.app_errors where first_at > now() - interval '1 day') >= 200 then return; end if;   -- a flood stops here
  delete from public.app_errors where last_at < now() - interval '60 days';
  insert into public.app_errors (id, message, stack, page, version, platform)
  values (k, m, regexp_replace(regexp_replace(left(p_stack, 1500), '[^[:space:]@]+@[^[:space:]@/]+[.][a-z]{2,}', '[email]', 'g'), '[A-Za-z0-9_-]{40,}', '[key]', 'g'),
          left(p_page, 60), left(p_version, 40), left(p_platform, 20))
  on conflict (id) do update set times = public.app_errors.times + 1, last_at = now();
end $$;
revoke all on function public.report_error(text, text, text, text, text) from public;
grant execute on function public.report_error(text, text, text, text, text) to anon, authenticated;

create or replace function public.owner_errors() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public._me_owner() then raise exception 'Only the owner can see this'; end if;
  return coalesce((select jsonb_agg(to_jsonb(e) order by e.last_at desc) from (select * from public.app_errors order by last_at desc limit 60) e), '[]'::jsonb);
end $$;
create or replace function public.owner_errors_clear() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public._me_owner() then raise exception 'Only the owner can do this'; end if;
  delete from public.app_errors where true;
end $$;
revoke all on function public.owner_errors(), public.owner_errors_clear() from public, anon;
grant execute on function public.owner_errors(), public.owner_errors_clear() to authenticated;

notify pgrst, 'reload schema';

select (select count(*) from pg_policies where schemaname = 'public' and coalesce(qual, '') || coalesce(with_check, '') like '%auth.uid()%'
          and replace(coalesce(qual, '') || coalesce(with_check, ''), 'SELECT auth.uid()', '') like '%auth.uid()%') as rules_left,
       (select count(*) from pg_indexes where schemaname = 'public' and indexname like '%\_fk') as new_indexes,
       to_regprocedure('public.deals_private()') is not null as deals_ready,
       to_regprocedure('public.owner_errors()') is not null as errors_ready;

-- 1 Jan 2027: Owner dashboard fix ("permission denied for function _is_owner").
--
-- The owner-only tables decide who may read them by calling public._is_owner(uuid). Signed-in accounts were
-- never allowed to call that function directly (on purpose, since 25 Nov), so every read of these tables from
-- the app failed, the owner's included. The rules now call public._me_owner() instead: the same check ("is the
-- person asking the owner?"), through the function signed-in accounts are allowed to call.
--
-- Nothing is opened up: members and signed-out visitors still read none of these tables, and _is_owner(uuid)
-- stays closed. No table, column or row is changed. Safe to run more than once.
--
-- Needs (already in the database): public._me_owner() from 2026-11-29-earn.sql.

do $$
declare
  t text;
  p text;
  rules constant text[][] := array[
    ['pick_reviews',          'owners read pick reviews'],
    ['pick_records',          'owners read pick records'],
    ['pick_followups',        'owners read pick followups'],
    ['pick_flags',            'owners read pick flags'],
    ['deal_funnel_days',      'owners read deal funnel'],
    ['deal_funnel_reviews',   'owners read deal funnel reviews'],
    ['intel_settings',        'owners read intel settings'],
    ['pipeline_runs',         'owners read pipeline runs'],
    ['printing_conflicts',    'owners read printing conflicts'],
    ['printing_conflict_log', 'owners read printing conflict log'],
    ['algorithm_versions',    'owners read algorithm versions']
  ];
begin
  for i in 1 .. array_length(rules, 1) loop
    t := rules[i][1];
    p := rules[i][2];
    if to_regclass('public.' || t) is null then
      raise notice 'skipped % (table not in this database yet)', t;
      continue;
    end if;
    execute format('drop policy if exists %I on public.%I', p, t);
    execute format('create policy %I on public.%I for select to authenticated using ((select public._me_owner()))', p, t);
  end loop;
end $$;

-- the check the rules now use must be callable by the app (it already is; repeated so this file stands alone)
grant execute on function public._me_owner() to anon, authenticated, service_role;

-- Check (optional): every row should say _me_owner, none _is_owner.
-- select tablename, policyname, qual from pg_policies where schemaname = 'public' and policyname like 'owners read %' order by 1;

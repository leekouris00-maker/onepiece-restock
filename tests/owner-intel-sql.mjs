// The upgrade 6B migration (one file for 6A + 6B), run for real in an in-memory Postgres (PGlite), Supabase's roles stubbed.
//   npm install --prefix /tmp/pg @electric-sql/pglite && PGLITE=/tmp/pg node --test tests/owner-intel-sql.mjs
// Skipped when PGlite isn't installed (a test-only package, kept out of the app's package.json).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const sql = readFileSync(new URL('../market-app/supabase/2026-12-20b-owner-intelligence.sql', import.meta.url), 'utf8');
const sql6a = readFileSync(new URL('../market-app/supabase/2026-12-20-market-intelligence.sql', import.meta.url), 'utf8');
let PGlite = null;
try {
  const req = createRequire(path.join(process.env.PGLITE || process.cwd(), 'x.js'));
  ({ PGlite } = await import(pathToFileURL(req.resolve('@electric-sql/pglite')).href));
} catch { /* not installed */ }

const OWNER = '00000000-0000-0000-0000-00000000000a', MEMBER = '00000000-0000-0000-0000-00000000000b';
async function fresh(before = '') {
  const db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    grant usage on schema auth to anon, authenticated, service_role;
    grant usage on schema public to anon, authenticated, service_role;
    create function public._is_owner(u uuid) returns boolean language sql stable as $$ select u = '${OWNER}'::uuid $$;
    revoke all on function public._is_owner(uuid) from public, anon, authenticated;   -- as in the real database (2026-11-25-rewards.sql)
    create function public._me_owner() returns boolean language sql stable security definer as $$ select public._is_owner(auth.uid()) $$;
  `);
  if (before) await db.exec(before);
  await db.exec(sql);
  return db;
}
const as = async (db, role, uid, q, params) => {
  await db.exec(`reset role; select set_config('test.uid', '${uid || ''}', false); set role ${role};`);
  try { return await db.query(q, params); } finally { await db.exec('reset role;'); }
};
const REC = `insert into public.pick_records (rec_key, kind, listing_id, printing_key, published_at, total, worth, card_name, set_code, match_method, approval, algo_versions)
  values ('v1|1|0|100', 'top', 'v1|1|0', 't:1', now(), 80, 100, 'Zoro', 'OP01', 'title + photo', 'owner_approved', '{"top_pick":"v2"}')
  on conflict (rec_key) do nothing returning id`;
const CONFLICT = sig => `insert into public.printing_conflicts (conflict_key, pipeline, kind, printing_keys, sale_ids, sale_count, sale_sig, quarantined, last_seen)
  values ('comps:don:a+b', 'comps', 'don', '["a","b"]', '["1"]', 1, '${sig}', false, current_date)
  on conflict (conflict_key) do update set sale_ids = excluded.sale_ids, sale_count = excluded.sale_count, sale_sig = excluded.sale_sig, last_seen = excluded.last_seen`;
const TABLES = ['pick_records', 'pick_followups', 'pick_flags', 'deal_funnel_days', 'deal_funnel_reviews', 'intel_settings', 'pipeline_runs',
  'pipeline_listings', 'printing_conflicts', 'printing_conflict_log', 'algorithm_versions'];

const t = PGlite ? test : test.skip;

t('one file, on an empty database: every table is there, and running it again changes nothing', async () => {
  const db = await fresh();
  await as(db, 'service_role', '', REC);
  await db.exec(sql);
  const r = await db.query(`select count(*)::int n from information_schema.tables where table_schema = 'public' and table_name = any($1)`, [TABLES]);
  assert.equal(r.rows[0].n, TABLES.length);
  assert.equal((await db.query('select count(*)::int n from public.pick_records')).rows[0].n, 1);
  assert.equal((await db.query('select count(*)::int n from public.intel_settings')).rows[0].n, 2);
});

t('on a database that already ran the 6A file: records and follow-ups written before are kept, new columns are empty', async () => {
  const db = new PGlite();
  await db.exec(`create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls; create schema auth;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    create function public._is_owner(u uuid) returns boolean language sql stable as $$ select u = '${OWNER}'::uuid $$;
    revoke all on function public._is_owner(uuid) from public, anon, authenticated;   -- as in the real database (2026-11-25-rewards.sql)
    create function public._me_owner() returns boolean language sql stable security definer as $$ select public._is_owner(auth.uid()) $$;`);
  await db.exec(sql6a);
  const id = (await db.query(`insert into public.pick_records (rec_key, kind, listing_id, published_at, total, worth) values ('old|1', 'solid', 'old', now(), 10, 20) returning id`)).rows[0].id;
  await db.query(`insert into public.pick_followups (record_id, horizon_days, window_from, window_to, outcome) values ($1, 7, current_date, current_date, 'break_even')`, [id]);
  await assert.rejects(db.query(`insert into public.pick_followups (record_id, horizon_days, window_from, window_to, outcome) values ($1, 60, current_date, current_date, 'break_even')`, [id]));
  await db.exec(sql);
  await db.exec(sql);
  const r = (await db.query(`select worth, card_name, approval from public.pick_records`)).rows[0];
  assert.equal(Number(r.worth), 20); assert.equal(r.card_name, null); assert.equal(r.approval, null);
  assert.equal((await db.query('select count(*)::int n from public.pick_followups')).rows[0].n, 1);
  for (const h of [1, 60]) await db.query(`insert into public.pick_followups (record_id, horizon_days, window_from, window_to, outcome, p25_aud, p75_aud, proceeds_aud) values ($1, ${h}, current_date, current_date, 'insufficient_evidence', 1, 2, 3)`, [id]);
  await assert.rejects(db.query(`insert into public.pick_followups (record_id, horizon_days, window_from, window_to, outcome) values ($1, 45, current_date, current_date, 'break_even')`, [id]));
});

t('the published record: written once with the new fields, still locked against every change', async () => {
  const db = await fresh();
  assert.equal((await as(db, 'service_role', '', REC)).rows.length, 1);
  assert.equal((await as(db, 'service_role', '', REC)).rows.length, 0);                 // a repeated run adds nothing
  await assert.rejects(as(db, 'service_role', '', `update public.pick_records set approval = 'x'`));
  await assert.rejects(db.query(`update public.pick_records set card_name = 'Luffy'`), /cannot be changed/);
  await assert.rejects(db.query(`delete from public.pick_records`), /cannot be changed/);
  const r = (await db.query('select card_name, set_code, approval, algo_versions from public.pick_records')).rows[0];
  assert.deepEqual([r.card_name, r.set_code, r.approval, r.algo_versions.top_pick], ['Zoro', 'OP01', 'owner_approved', 'v2']);
});

t('two runs at once recording the same recommendation leave one row', async () => {
  const db = await fresh();
  const both = await Promise.all([as(db, 'service_role', '', REC), as(db, 'service_role', '', REC)]);
  assert.equal(both[0].rows.length + both[1].rows.length, 1);
  assert.equal((await db.query('select count(*)::int n from public.pick_records')).rows[0].n, 1);
});

t('funnel_seen: says which listings are new, counts repeat looks, ignores repeats in one call, service key only', async () => {
  const db = await fresh();
  const call = ids => as(db, 'service_role', '', `select public.funnel_seen($1::text[]) j`, [ids]);
  assert.deepEqual((await call(['a', 'b', 'b', '', null])).rows[0].j.new.sort(), ['a', 'b']);
  assert.deepEqual((await call(['b', 'c'])).rows[0].j.new, ['c']);
  assert.deepEqual((await call([])).rows[0].j.new, []);
  const rows = (await db.query('select listing_id, times_seen from public.pipeline_listings order by 1')).rows;
  assert.deepEqual(rows.map(r => [r.listing_id, r.times_seen]), [['a', 1], ['b', 2], ['c', 1]]);
  await assert.rejects(as(db, 'authenticated', OWNER, `select public.funnel_seen(array['z'])`), /permission denied/);
  await assert.rejects(as(db, 'anon', '', `select public.funnel_seen(array['z'])`), /permission denied/);
});

t('listings and runs past their keep time are cleared; the owner sets the keep time within limits', async () => {
  const db = await fresh();
  await db.query(`insert into public.pipeline_listings (listing_id, first_seen, last_seen) values ('old', now() - interval '90 days', now() - interval '61 days'), ('recent', now() - interval '90 days', now() - interval '10 days')`);
  await db.query(`insert into public.pipeline_runs (run_at) values (now() - interval '800 days'), (now() - interval '100 days')`);
  await as(db, 'service_role', '', `select public.funnel_seen(array['x'])`);
  assert.deepEqual((await db.query('select listing_id from public.pipeline_listings order by 1')).rows.map(r => r.listing_id), ['recent', 'x']);
  assert.equal((await db.query('select count(*)::int n from public.pipeline_runs')).rows[0].n, 1);
  await assert.rejects(as(db, 'authenticated', MEMBER, `select public.owner_set_intel('listings_keep_days', 7)`), /Only the owner/);
  await assert.rejects(as(db, 'authenticated', OWNER, `select public.owner_set_intel('listings_keep_days', 2)`), /Between/);
  await assert.rejects(as(db, 'authenticated', OWNER, `select public.owner_set_intel('pro_live', 30)`), /Unknown setting/);
  await as(db, 'authenticated', OWNER, `select public.owner_set_intel('listings_keep_days', 7)`);
  await as(db, 'service_role', '', `select public.funnel_seen(array['x'])`);
  assert.deepEqual((await db.query('select listing_id from public.pipeline_listings order by 1')).rows.map(r => r.listing_id), ['x']);
});

t('a run is saved once: the same job and time again is ignored', async () => {
  const db = await fresh();
  const RUN = `insert into public.pipeline_runs (job, run_at, populations, usage) values ('ebay-value', '2026-12-20T02:00:00Z', '{"unique": 5}', '{"ebay_calls": 9}')
    on conflict (job, run_at) do nothing returning id`;
  assert.equal((await as(db, 'service_role', '', RUN)).rows.length, 1);
  assert.equal((await as(db, 'service_role', '', RUN)).rows.length, 0);
  await assert.rejects(as(db, 'authenticated', OWNER, RUN.replace('02:00', '03:00')), /permission denied/);
});

t('owner_listing_counts: owner only, and different listings are counted apart from repeat looks', async () => {
  const db = await fresh();
  await as(db, 'service_role', '', `select public.funnel_seen(array['a','b','c'])`);
  await as(db, 'service_role', '', `select public.funnel_seen(array['a'])`);
  await as(db, 'service_role', '', `select public.funnel_seen(array['a'])`);
  const j = (await as(db, 'authenticated', OWNER, `select public.owner_listing_counts(null, null) j`)).rows[0].j;
  assert.deepEqual([j.first_seen_in_period, j.rechecked, j.checks, j.remembered, j.keep_days], [3, 1, 5, 3, 60]);
  await assert.rejects(as(db, 'authenticated', MEMBER, `select public.owner_listing_counts(null, null)`), /Only the owner/);
  await assert.rejects(as(db, 'anon', '', `select public.owner_listing_counts(null, null)`), /permission denied/);
});

t('printing conflicts: the job never overwrites the owner’s decision, new shared sales reopen it, the log is kept', async () => {
  const db = await fresh();
  await as(db, 'service_role', '', CONFLICT('s1'));
  await assert.rejects(as(db, 'authenticated', MEMBER, `select public.resolve_conflict('comps:don:a+b', 'resolved', 'checked')`), /Only the owner/);
  await assert.rejects(as(db, 'anon', '', `select public.resolve_conflict('comps:don:a+b', 'resolved', 'checked')`), /permission denied/);
  await assert.rejects(as(db, 'authenticated', OWNER, `select public.resolve_conflict('comps:don:a+b', 'resolved', ' ')`), /Say what you found/);
  await assert.rejects(as(db, 'authenticated', OWNER, `select public.resolve_conflict('nope', 'investigating', null)`), /No such conflict/);
  await assert.rejects(as(db, 'authenticated', OWNER, `select public.resolve_conflict('comps:don:a+b', 'reopened', 'x')`), /Unknown status/);
  await as(db, 'authenticated', OWNER, `select public.resolve_conflict('comps:don:a+b', 'resolved', 'both sales are the Nike card')`);
  await as(db, 'service_role', '', CONFLICT('s1'));                                 // the same audit again
  let r = (await db.query('select status, note, resolved_by from public.printing_conflicts')).rows[0];
  assert.deepEqual([r.status, r.note, r.resolved_by], ['resolved', 'both sales are the Nike card', OWNER]);
  await as(db, 'service_role', '', CONFLICT('s2'));                                 // another shared sale turned up
  r = (await db.query('select status, note from public.printing_conflicts')).rows[0];
  assert.deepEqual([r.status, r.note], ['reopened', 'both sales are the Nike card']);
  assert.equal((await db.query('select count(*)::int n from public.printing_conflict_log')).rows[0].n, 1);
  await assert.rejects(db.query('delete from public.printing_conflict_log'), /cannot be changed/);
  await assert.rejects(as(db, 'service_role', '', 'delete from public.printing_conflicts'), /permission denied/);   // evidence of a conflict is never deleted by the job
  await assert.rejects(as(db, 'authenticated', OWNER, `update public.printing_conflicts set status = 'resolved'`), /permission denied/);   // only through resolve_conflict()
});

t('every new table: the owner reads, a member sees nothing, a signed-out visitor is refused', async () => {
  const db = await fresh();
  await as(db, 'service_role', '', CONFLICT('s1'));
  await db.query(`insert into public.pipeline_runs (run_at) values (now())`);
  await db.query(`insert into public.algorithm_versions (component, version) values ('top_pick', 'v2')`);
  for (const tbl of ['printing_conflicts', 'pipeline_runs', 'algorithm_versions', 'intel_settings']) {
    assert.ok((await as(db, 'authenticated', OWNER, `select * from public.${tbl}`)).rows.length >= 1, tbl + ' owner');
    assert.equal((await as(db, 'authenticated', MEMBER, `select * from public.${tbl}`)).rows.length, 0, tbl + ' member');
    await assert.rejects(as(db, 'anon', '', `select * from public.${tbl}`), /permission denied/, tbl + ' anon');
  }
  for (const who of [['authenticated', OWNER], ['authenticated', MEMBER], ['anon', '']]) await assert.rejects(as(db, who[0], who[1], 'select * from public.pipeline_listings'), /permission denied/);
  await as(db, 'service_role', '', `insert into public.algorithm_versions (component, version) values ('top_pick', 'v2') on conflict do nothing`);
  assert.equal((await db.query('select count(*)::int n from public.algorithm_versions')).rows[0].n, 1);
});

// 1 Jan 2027: the live database ran this file while its read rules still called _is_owner(), which signed-in accounts
// may not call, so the owner dashboard answered "permission denied for function _is_owner". The fix file repairs that.
t('the 1 Jan 2027 fix: a database with the old read rules refuses the owner; after the fix the owner reads and nobody else does', async () => {
  const fix = readFileSync(new URL('../market-app/supabase/2027-01-01-owner-read-fix.sql', import.meta.url), 'utf8');
  const db = await fresh();
  const rules = (await db.query(`select tablename, policyname from pg_policies where schemaname = 'public' and policyname like 'owners read %'`)).rows;
  assert.equal(rules.length, 10);
  for (const r of rules) await db.exec(`drop policy "${r.policyname}" on public.${r.tablename};
    create policy "${r.policyname}" on public.${r.tablename} for select to authenticated using (public._is_owner(auth.uid()));`);   // as first shipped
  await db.query(`insert into public.algorithm_versions (component, version) values ('top_pick', 'v2')`);
  for (const r of rules) await assert.rejects(as(db, 'authenticated', OWNER, `select * from public.${r.tablename}`), /permission denied for function _is_owner/, r.tablename);
  await db.exec(fix);
  await db.exec(fix);                                                                                    // safe to run twice
  for (const r of rules) {
    await as(db, 'authenticated', OWNER, `select * from public.${r.tablename}`);
    assert.equal((await as(db, 'authenticated', MEMBER, `select * from public.${r.tablename}`)).rows.length, 0, r.tablename + ' member');
    await assert.rejects(as(db, 'anon', '', `select * from public.${r.tablename}`), /permission denied/, r.tablename + ' anon');
  }
  assert.equal((await as(db, 'authenticated', OWNER, 'select * from public.algorithm_versions')).rows.length, 1);
  await assert.rejects(as(db, 'authenticated', MEMBER, `select public._is_owner('${OWNER}')`), /permission denied/);   // still closed
  const left = (await db.query(`select count(*)::int n from pg_policies where schemaname = 'public' and qual like '%_is_owner%'`)).rows[0].n;
  assert.equal(left, 0);
});

// The upgrade 6 migration, run for real in an in-memory Postgres (PGlite), with Supabase's roles stubbed.
//   npm install --prefix /tmp/pg @electric-sql/pglite && PGLITE=/tmp/pg node --test tests/market-intel-sql.mjs
// Skipped when PGlite isn't installed (it is a test-only package and stays out of the app's package.json).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const sql = readFileSync(new URL('../market-app/supabase/2026-12-20-market-intelligence.sql', import.meta.url), 'utf8');
let PGlite = null;
try {
  const req = createRequire(path.join(process.env.PGLITE || process.cwd(), 'x.js'));
  ({ PGlite } = await import(pathToFileURL(req.resolve('@electric-sql/pglite')).href));
} catch { /* not installed */ }

const OWNER = '00000000-0000-0000-0000-00000000000a', MEMBER = '00000000-0000-0000-0000-00000000000b';
async function fresh() {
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
  await db.exec(sql);
  return db;
}
const as = async (db, role, uid, q, params) => {
  await db.exec(`reset role; select set_config('test.uid', '${uid || ''}', false); set role ${role};`);
  try { return await db.query(q, params); } finally { await db.exec('reset role;'); }
};
const REC = `insert into public.pick_records (rec_key, kind, listing_id, printing_key, published_at, total, worth)
  values ('v1|1|0|100', 'top', 'v1|1|0', 't:1', now(), 80, 100) on conflict (rec_key) do nothing returning id`;

const t = PGlite ? test : test.skip;

t('the migration runs twice without error', async () => {
  const db = await fresh();
  await db.exec(sql);
  const r = await db.query(`select count(*)::int n from information_schema.tables where table_schema = 'public'
    and table_name in ('pick_records', 'pick_followups', 'pick_flags', 'deal_funnel_days', 'deal_funnel_reviews')`);
  assert.equal(r.rows[0].n, 5);
});

t('a recommendation is recorded once: the same one again is ignored', async () => {
  const db = await fresh();
  assert.equal((await as(db, 'service_role', '', REC)).rows.length, 1);
  assert.equal((await as(db, 'service_role', '', REC)).rows.length, 0);
  assert.equal((await db.query('select count(*)::int n from public.pick_records')).rows[0].n, 1);
});

t('the snapshot cannot be updated, deleted or truncated, even with the service key', async () => {
  const db = await fresh();
  await as(db, 'service_role', '', REC);
  await assert.rejects(as(db, 'service_role', '', `update public.pick_records set worth = 500`));
  await assert.rejects(as(db, 'service_role', '', `delete from public.pick_records`));
  await assert.rejects(db.query(`update public.pick_records set worth = 500`), /cannot be changed/);
  await assert.rejects(db.query(`delete from public.pick_records`), /cannot be changed/);
  await assert.rejects(db.query(`truncate public.pick_records cascade`), /cannot be changed/);
  assert.equal(Number((await db.query('select worth from public.pick_records')).rows[0].worth), 100);
});

t('one follow-up per recommendation and horizon, and it cannot be rewritten', async () => {
  const db = await fresh();
  const id = (await as(db, 'service_role', '', REC)).rows[0].id;
  const F = `insert into public.pick_followups (record_id, horizon_days, window_from, window_to, n_sales, outcome)
    values ($1, 7, current_date, current_date + 7, 4, 'below_cost') on conflict (record_id, horizon_days) do nothing returning id`;
  assert.equal((await as(db, 'service_role', '', F, [id])).rows.length, 1);
  assert.equal((await as(db, 'service_role', '', F, [id])).rows.length, 0);
  await assert.rejects(db.query(`update public.pick_followups set outcome = 'supported_value'`), /cannot be changed/);
  await assert.rejects(db.query(`delete from public.pick_followups`), /cannot be changed/);
  await assert.rejects(db.query(`insert into public.pick_followups (record_id, horizon_days, window_from, window_to, outcome)
    values ($1, 14, current_date, current_date, 'sold')`, [id]));     // "sold" is not an outcome
});

t('only the owner can read: members see no rows, signed-out visitors are refused', async () => {
  const db = await fresh();
  await as(db, 'service_role', '', REC);
  await db.query(`insert into public.deal_funnel_days (day, runs, intake, feed) values (current_date, 1, '{}', '{}')`);
  for (const tbl of ['pick_records', 'deal_funnel_days']) {
    assert.equal((await as(db, 'authenticated', OWNER, `select * from public.${tbl}`)).rows.length, 1, tbl + ' owner');
    assert.equal((await as(db, 'authenticated', MEMBER, `select * from public.${tbl}`)).rows.length, 0, tbl + ' member');
    await assert.rejects(as(db, 'anon', '', `select * from public.${tbl}`), /permission denied/);
  }
  for (const tbl of ['pick_followups', 'pick_flags', 'deal_funnel_reviews']) await assert.rejects(as(db, 'anon', '', `select * from public.${tbl}`), /permission denied/);
  await assert.rejects(as(db, 'authenticated', OWNER, REC.replace('v1|1|0|100', 'x')), /permission denied/);     // not even the owner writes a record by hand
});

t('flagging: owner only, needs a reason or evidence, and the record itself is untouched', async () => {
  const db = await fresh();
  const id = (await as(db, 'service_role', '', REC)).rows[0].id;
  await assert.rejects(as(db, 'authenticated', MEMBER, `select public.flag_pick($1, 'incorrect_printing', 'alt art', null)`, [id]), /Only the owner/);
  await assert.rejects(as(db, 'anon', '', `select public.flag_pick($1, 'incorrect_printing', 'alt art', null)`, [id]), /permission denied/);
  await assert.rejects(as(db, 'authenticated', OWNER, `select public.flag_pick($1, 'incorrect_printing', '  ', null)`, [id]), /reason or a link/);
  await assert.rejects(as(db, 'authenticated', OWNER, `select public.flag_pick($1, 'looks bad', 'x', null)`, [id]), /Unknown reason/);
  await as(db, 'authenticated', OWNER, `select public.flag_pick($1, 'incorrect_printing', 'photo is the alt art', 'https://www.ebay.com.au/itm/1')`, [id]);
  const f = (await db.query('select reason, note, flagged_by from public.pick_flags')).rows;
  assert.equal(f.length, 1); assert.equal(f[0].reason, 'incorrect_printing'); assert.equal(f[0].flagged_by, OWNER);
  assert.equal(Number((await db.query('select worth from public.pick_records')).rows[0].worth), 100);
  await assert.rejects(db.query(`delete from public.pick_flags`), /cannot be changed/);
});

t('rejection reviews: owner only', async () => {
  const db = await fresh();
  await assert.rejects(as(db, 'authenticated', MEMBER, `select public.review_rejection('v1|9|0', 'seller', 'too_strict', 'T', null)`), /Only the owner/);
  await as(db, 'authenticated', OWNER, `select public.review_rejection('v1|9|0', 'seller', 'too_strict', 'T', null)`);
  await assert.rejects(as(db, 'authenticated', OWNER, `select public.review_rejection('v1|9|0', 'seller', 'maybe', 'T', null)`), /verdict/);
  assert.equal((await as(db, 'authenticated', MEMBER, `select * from public.deal_funnel_reviews`)).rows.length, 0);
});

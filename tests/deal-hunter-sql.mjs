// The upgrade 7 migration, run for real in an in-memory Postgres (PGlite), with Supabase's roles stubbed.
//   npm install --prefix /tmp/pg @electric-sql/pglite && PGLITE=/tmp/pg node --test tests/deal-hunter-sql.mjs
// Skipped when PGlite isn't installed (it is a test-only package and stays out of the app's package.json).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const sql = readFileSync(new URL('../market-app/supabase/2026-12-20c-deal-hunter.sql', import.meta.url), 'utf8');
let PGlite = null;
try {
  const req = createRequire(path.join(process.env.PGLITE || process.cwd(), 'x.js'));
  ({ PGlite } = await import(pathToFileURL(req.resolve('@electric-sql/pglite')).href));
} catch { /* not installed */ }

const id = n => `00000000-0000-0000-0000-0000000000${String(n).padStart(2, '0')}`;
const OWNER = id(1), FREE = id(2), PRO = id(3), OUT = id(4), T2 = id(5), T3 = id(6);
async function fresh({ live = false } = {}) {
  const db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key);
    insert into auth.users values ('${OWNER}'), ('${FREE}'), ('${PRO}'), ('${OUT}'), ('${T2}'), ('${T3}');
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    grant usage on schema auth to anon, authenticated, service_role;
    grant usage on schema public to anon, authenticated, service_role;
    create table public.app_settings (key text primary key, value jsonb, updated_at timestamptz not null default now());
    grant all on public.app_settings to service_role;
    create function public._setting(k text) returns jsonb language sql stable security definer as $$ select value from public.app_settings where key = k $$;
    create function public._is_owner(u uuid) returns boolean language sql stable as $$ select u = '${OWNER}'::uuid $$;
    revoke all on function public._is_owner(uuid) from public, anon, authenticated;   -- as in the real database (2026-11-25-rewards.sql)
    create function public._me_owner() returns boolean language sql stable security definer as $$ select public._is_owner(auth.uid()) $$;
    create function public._has_pro(u uuid) returns boolean language sql stable as $$ select u in ('${OWNER}'::uuid, '${PRO}'::uuid) $$;
    create function public._is_tester(u uuid) returns boolean language sql stable as $$ select u is not null and u <> '${OUT}'::uuid $$;
  `);
  await db.exec(sql);
  if (live) await db.exec(`update public.app_settings set value = 'true'::jsonb where key = 'hunt_live'`);
  return db;
}
const as = async (db, role, uid, q, params) => {
  await db.exec(`reset role; select set_config('test.uid', '${uid || ''}', false); set role ${role};`);
  try { return await db.query(q, params); } finally { await db.exec('reset role;'); }
};
const ADD = `insert into public.hunting_profiles (name, filters) values ($1, '{"targets":{"characters":["trafalgar law"]},"budget":{"max":150}}') returning id, user_id`;
const add = (db, uid, name = 'Law') => as(db, 'authenticated', uid, ADD, [name]);
const rec = (db, uid, profile, listing = 'v1|1|0', status = 'live') => as(db, 'service_role', '',
  `insert into public.hunt_recommendations (user_id, profile_id, listing_id, printing_key, kind, score, total, snapshot, status)
   values ($1, $2, $3, 't:2', 'deal', 55, 110, '{}', $4)`, [uid, profile, listing, status]);

const t = PGlite ? test : test.skip;

t('the migration runs twice without error and keeps its settings', async () => {
  const db = await fresh();
  await db.exec(`update public.app_settings set value = '3'::jsonb where key = 'hunt_profiles_free'`);
  await db.exec(sql);
  const r = await db.query(`select count(*)::int n from information_schema.tables where table_schema = 'public' and table_name like 'hunt%'`);
  assert.equal(r.rows[0].n, 9);
  assert.equal((await db.query(`select value from public.app_settings where key = 'hunt_profiles_free'`)).rows[0].value, 3);
});

t('every new table has row-level security on', async () => {
  const db = await fresh();
  const r = await db.query(`select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and relname like 'hunt%' and not relrowsecurity`);
  assert.deepEqual(r.rows, []);
});

t('free: one profile; Pro: ten; the cap is enforced in the database', async () => {
  const db = await fresh();
  assert.equal((await add(db, FREE)).rows[0].user_id, FREE);
  await assert.rejects(add(db, FREE, 'second'), /limit reached/);
  for (let i = 0; i < 10; i++) await add(db, PRO, 'p' + i);
  await assert.rejects(add(db, PRO, 'eleventh'), /limit reached/);
  await db.exec(`update public.app_settings set value = '2'::jsonb where key = 'hunt_profiles_free'`);
  await add(db, FREE, 'second');
  const a = (await as(db, 'authenticated', FREE, 'select public.hunt_access() a')).rows[0].a;
  assert.deepEqual(a, { allowed: true, pro: false, limit: 2, used: 2 });
});

t('while being tested, a non-tester cannot create a profile; once live, they can', async () => {
  let db = await fresh();
  await assert.rejects(add(db, OUT), /not available/);
  assert.equal((await as(db, 'authenticated', OUT, 'select public.hunt_access() a')).rows[0].a.allowed, false);
  db = await fresh({ live: true });
  assert.equal((await add(db, OUT)).rows.length, 1);
});

t('a profile cannot be created for, moved to or read by another account', async () => {
  const db = await fresh();
  const r = await as(db, 'authenticated', FREE, `insert into public.hunting_profiles (user_id, name) values ('${PRO}', 'x') returning user_id`);
  assert.equal(r.rows[0].user_id, FREE);                                    // the trigger puts the caller's id on it
  const mine = (await add(db, PRO)).rows[0].id;
  assert.equal((await as(db, 'authenticated', FREE, 'select * from public.hunting_profiles where id = $1', [mine])).rows.length, 0);
  assert.equal((await as(db, 'authenticated', FREE, `update public.hunting_profiles set name = 'hacked' where id = $1 returning id`, [mine])).rows.length, 0);
  assert.equal((await as(db, 'authenticated', FREE, 'delete from public.hunting_profiles where id = $1 returning id', [mine])).rows.length, 0);
  await as(db, 'authenticated', PRO, `update public.hunting_profiles set user_id = '${FREE}' where id = $1`, [mine]);
  assert.equal((await db.query('select user_id from public.hunting_profiles where id = $1', [mine])).rows[0].user_id, PRO);
  await assert.rejects(as(db, 'anon', '', 'select * from public.hunting_profiles'), /permission denied/);
});

t('bad profiles are refused', async () => {
  const db = await fresh();
  await assert.rejects(as(db, 'authenticated', PRO, `insert into public.hunting_profiles (name) values ('   ')`));
  await assert.rejects(as(db, 'authenticated', PRO, `insert into public.hunting_profiles (name, filters) values ('x', '[]')`));
  await assert.rejects(as(db, 'authenticated', PRO, `insert into public.hunting_profiles (name, template) values ('x', 'nope')`));
  await assert.rejects(as(db, 'authenticated', PRO, `insert into public.hunting_profiles (name, filters) values ('x', jsonb_build_object('a', repeat('z', 30000)))`));
});

t('recommendations and coverage: written by the job only, read by their owner only', async () => {
  const db = await fresh();
  const a = (await add(db, FREE)).rows[0].id, b = (await add(db, PRO)).rows[0].id;
  await rec(db, FREE, a); await rec(db, PRO, b);
  await as(db, 'service_role', '', `insert into public.hunt_coverage (profile_id, user_id, ran_at, ok, counts) values ($1, $2, now(), true, '{"checked":10}')`, [a, FREE]);
  const seen = await as(db, 'authenticated', FREE, 'select user_id from public.hunt_recommendations');
  assert.deepEqual(seen.rows, [{ user_id: FREE }]);
  assert.equal((await as(db, 'authenticated', PRO, 'select * from public.hunt_coverage')).rows.length, 0);
  assert.equal((await as(db, 'authenticated', FREE, 'select * from public.hunt_coverage')).rows.length, 1);
  await assert.rejects(as(db, 'authenticated', FREE, `insert into public.hunt_recommendations (user_id, profile_id, listing_id, printing_key, kind, score, total, snapshot)
    values ('${FREE}', '${a}', 'v1|9|0', 't:2', 'deal', 99, 1, '{}')`), /permission denied/);
  await assert.rejects(as(db, 'authenticated', FREE, `update public.hunt_recommendations set score = 100`), /permission denied/);
  await assert.rejects(as(db, 'anon', '', 'select * from public.hunt_recommendations'), /permission denied/);
});

t('the job writing the same recommendation twice keeps one row', async () => {
  const db = await fresh();
  const a = (await add(db, FREE)).rows[0].id;
  const up = `insert into public.hunt_recommendations (user_id, profile_id, listing_id, printing_key, kind, score, total, snapshot)
    values ($1, $2, 'v1|1|0', 't:2', 'deal', $3, 110, '{}') on conflict (user_id, profile_id, listing_id) do update set score = excluded.score, status = 'live', last_checked = now()`;
  await as(db, 'service_role', '', up, [FREE, a, 50]); await as(db, 'service_role', '', up, [FREE, a, 60]);
  const r = await db.query('select score::int s from public.hunt_recommendations');
  assert.deepEqual(r.rows, [{ s: 60 }]);
});

t('feedback: own rows, one per listing and action, temporary ones get an end date, reset removes them', async () => {
  const db = await fresh();
  const F = `insert into public.hunt_feedback (listing_id, printing_key, seller_id, action) values ('v1|1|0', 't:2', 'shop', $1) returning expires_at, user_id`;
  assert.ok((await as(db, 'authenticated', FREE, F, ['not_interested'])).rows[0].expires_at);
  assert.equal((await as(db, 'authenticated', FREE, F, ['hide_seller'])).rows[0].expires_at, null);
  await assert.rejects(as(db, 'authenticated', FREE, F, ['not_interested']), /duplicate/);
  await assert.rejects(as(db, 'authenticated', FREE, F, ['clicked']));
  await as(db, 'authenticated', PRO, F, ['wrong_printing']);
  assert.equal((await as(db, 'authenticated', PRO, 'select * from public.hunt_feedback')).rows.length, 1);
  await assert.rejects(as(db, 'authenticated', OUT, F, ['interested']), /row-level security/);
  assert.equal((await as(db, 'authenticated', FREE, 'select public.hunt_reset_learning() n')).rows[0].n, 2);
  assert.equal((await db.query('select count(*)::int n from public.hunt_feedback')).rows[0].n, 1);     // the other person's row is untouched
});

t('reported matching errors reach the owner without account ids, and nobody else', async () => {
  const db = await fresh();
  await as(db, 'authenticated', PRO, `insert into public.hunt_feedback (listing_id, printing_key, action, note) values ('v1|1|0', 't:2', 'wrong_printing', 'this is the regular one')`);
  await as(db, 'authenticated', FREE, `insert into public.hunt_feedback (listing_id, printing_key, action) values ('v1|1|0', 't:2', 'wrong_printing')`);
  const r = (await as(db, 'authenticated', OWNER, 'select public.owner_hunt_reports() r')).rows[0].r;
  assert.equal(r.length, 2);
  assert.equal(r[0].reports, 2);
  assert.ok(!JSON.stringify(r).includes(PRO) && !('user_id' in r[0]));
  await assert.rejects(as(db, 'authenticated', PRO, 'select public.owner_hunt_reports()'), /Only the owner/);
});

t('a purchase is recorded once, always self-reported, and the app cannot set its market value', async () => {
  const db = await fresh();
  const P = `insert into public.hunt_purchases (listing_id, printing_key, amount, postage) values ('v1|1|0', 't:2', 100, 10) returning self_reported`;
  assert.equal((await as(db, 'authenticated', FREE, P)).rows[0].self_reported, true);
  await assert.rejects(as(db, 'authenticated', FREE, P), /duplicate/);
  await assert.rejects(as(db, 'authenticated', FREE, `insert into public.hunt_purchases (listing_id, printing_key, amount, market_value) values ('v1|2|0', 't:2', 100, 9999)`), /permission denied/);
  await assert.rejects(as(db, 'authenticated', FREE, `insert into public.hunt_purchases (listing_id, printing_key, amount, self_reported) values ('v1|3|0', 't:2', 100, false)`), /permission denied/);
  await assert.rejects(as(db, 'authenticated', FREE, `update public.hunt_purchases set market_value = 9999`), /permission denied/);
  await assert.rejects(as(db, 'authenticated', FREE, `insert into public.hunt_purchases (listing_id, printing_key, amount) values ('v1|4|0', 't:2', -5)`));
  assert.equal((await as(db, 'authenticated', PRO, 'select * from public.hunt_purchases')).rows.length, 0);
  await as(db, 'service_role', '', `update public.hunt_purchases set market_value = 140, value_sales = 6, value_at = now()`);
  assert.equal(Number((await as(db, 'authenticated', FREE, 'select market_value from public.hunt_purchases')).rows[0].market_value), 140);
});

t('the same notification is never logged twice; a lower price is a new event', async () => {
  const db = await fresh();
  const N = `insert into public.hunt_notify_events (user_id, listing_id, printing_key, event, price) values ('${FREE}', 'v1|1|0', 't:2', $1, $2) on conflict do nothing returning 1`;
  assert.equal((await as(db, 'service_role', '', N, ['new', 110])).rows.length, 1);
  assert.equal((await as(db, 'service_role', '', N, ['new', 110])).rows.length, 0);
  assert.equal((await as(db, 'service_role', '', N, ['price_drop', 95])).rows.length, 1);
  await assert.rejects(as(db, 'authenticated', FREE, 'select * from public.hunt_notify_events'), /permission denied/);
  await assert.rejects(as(db, 'authenticated', FREE, 'select * from public.hunt_search_units'), /permission denied/);
});

t('saved deals and notification settings are per person', async () => {
  const db = await fresh();
  await as(db, 'authenticated', FREE, `insert into public.hunt_saved (listing_id, snapshot) values ('v1|1|0', '{}')`);
  await as(db, 'authenticated', FREE, `insert into public.hunt_prefs (quiet_start, quiet_end, tz) values (22, 7, 'Australia/Melbourne')`);
  assert.equal((await as(db, 'authenticated', PRO, 'select * from public.hunt_saved')).rows.length, 0);
  assert.equal((await as(db, 'authenticated', PRO, 'select * from public.hunt_prefs')).rows.length, 0);
  await assert.rejects(as(db, 'authenticated', FREE, `insert into public.hunt_prefs (user_id, quiet_start) values ('${PRO}', 30)`));
  await assert.rejects(as(db, 'authenticated', PRO, `insert into public.hunt_prefs (max_per_day) values (500)`));
});

t('deleting an account removes everything of theirs and nothing of anyone else', async () => {
  const db = await fresh();
  const a = (await add(db, FREE)).rows[0].id, b = (await add(db, PRO)).rows[0].id;
  await rec(db, FREE, a); await rec(db, PRO, b);
  for (const u of [FREE, PRO]) {
    await as(db, 'service_role', '', `insert into public.hunt_coverage (profile_id, user_id, ran_at, ok) values ($1, $2, now(), true)`, [u === FREE ? a : b, u]);
    await as(db, 'authenticated', u, `insert into public.hunt_feedback (listing_id, action) values ('v1|1|0', 'own')`);
    await as(db, 'authenticated', u, `insert into public.hunt_saved (listing_id, snapshot) values ('v1|1|0', '{}')`);
    await as(db, 'authenticated', u, `insert into public.hunt_purchases (listing_id, printing_key, amount) values ('v1|1|0', 't:2', 5)`);
    await as(db, 'authenticated', u, `insert into public.hunt_prefs (paused) values (true)`);
    await as(db, 'service_role', '', `insert into public.hunt_notify_events (user_id, listing_id, printing_key, event, price) values ($1, 'v1|1|0', 't:2', 'new', 5)`, [u]);
  }
  await db.query(`delete from auth.users where id = '${FREE}'`);
  for (const tb of ['hunting_profiles', 'hunt_recommendations', 'hunt_coverage', 'hunt_feedback', 'hunt_saved', 'hunt_purchases', 'hunt_prefs', 'hunt_notify_events']) {
    const r = await db.query(`select array_agg(distinct user_id::text) u from public.${tb}`);
    assert.deepEqual(r.rows[0].u, [PRO], tb);
  }
});

t('deleting a profile removes its recommendations and coverage', async () => {
  const db = await fresh();
  const a = (await add(db, PRO)).rows[0].id;
  await rec(db, PRO, a);
  await as(db, 'authenticated', PRO, 'delete from public.hunting_profiles where id = $1', [a]);
  assert.equal((await db.query('select count(*)::int n from public.hunt_recommendations')).rows[0].n, 0);
});

t('owner stats are aggregates: small groups are left out, and only the owner can ask', async () => {
  const db = await fresh();
  const P = `insert into public.hunting_profiles (name, template, filters) values ('h', 'character', $1)`;
  for (const u of [FREE, PRO, T2]) await as(db, 'authenticated', u, P, ['{"targets":{"characters":["trafalgar law"]},"budget":{"max":100}}']);
  await as(db, 'authenticated', T3, P, ['{"targets":{"characters":["yamato"],"printings":["t:2"]},"budget":{"max":900}}']);
  const s = (await as(db, 'authenticated', OWNER, 'select public.owner_hunt_stats() s')).rows[0].s;
  assert.equal(s.profiles, 4);
  assert.deepEqual(s.characters, [{ character: 'trafalgar law', people: 3 }]);       // one person's Yamato hunt is not shown
  assert.deepEqual(s.printings, []);
  assert.equal(Number(s.average_max_budget), 300);
  assert.equal(s.profiles_without_results, 4);
  assert.ok(!JSON.stringify(s).includes('0000-0000'));
  await assert.rejects(as(db, 'authenticated', PRO, 'select public.owner_hunt_stats()'), /Only the owner/);
  await assert.rejects(as(db, 'anon', '', 'select public.owner_hunt_stats()'), /permission denied/);
});

t('pruning removes only what has lapsed, and members cannot run it', async () => {
  const db = await fresh();
  const a = (await add(db, PRO)).rows[0].id;
  await rec(db, PRO, a, 'v1|1|0', 'live'); await rec(db, PRO, a, 'v1|2|0', 'expired'); await rec(db, PRO, a, 'v1|3|0', 'expired');
  await db.exec(`update public.hunt_recommendations set last_checked = now() - interval '200 days' where listing_id in ('v1|1|0', 'v1|2|0')`);
  await as(db, 'authenticated', PRO, `insert into public.hunt_feedback (listing_id, action) values ('v1|1|0', 'not_interested'), ('v1|1|0', 'hide_seller')`);
  await db.exec(`update public.hunt_feedback set expires_at = now() - interval '1 day' where action = 'not_interested'`);
  await as(db, 'authenticated', PRO, `insert into public.hunt_purchases (listing_id, printing_key, amount) values ('v1|1|0', 't:2', 5)`);
  const r = (await as(db, 'service_role', '', 'select public.hunt_prune() r')).rows[0].r;
  assert.deepEqual(r, { recommendations: 1, notifications: 0, feedback: 1, days: 90 });
  assert.equal((await db.query('select count(*)::int n from public.hunt_recommendations')).rows[0].n, 2);
  assert.equal((await db.query('select count(*)::int n from public.hunt_purchases')).rows[0].n, 1);
  await assert.rejects(as(db, 'authenticated', PRO, 'select public.hunt_prune()'), /permission denied/);
});

// The Owner dashboard's "At a glance" numbers (1 Jan 2027), run for real in an in-memory Postgres (PGlite).
//   npm install --prefix /tmp/pg @electric-sql/pglite && PGLITE=/tmp/pg node --test tests/owner-overview-sql.mjs
// Skipped when PGlite isn't installed (a test-only package, kept out of the app's package.json).
// The tables are cut-down copies of the real ones (same names, columns and checks the function reads).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const sql = readFileSync(new URL('../market-app/supabase/2027-01-01b-owner-overview.sql', import.meta.url), 'utf8');
let PGlite = null;
try {
  const req = createRequire(path.join(process.env.PGLITE || process.cwd(), 'x.js'));
  ({ PGlite } = await import(pathToFileURL(req.resolve('@electric-sql/pglite')).href));
} catch { /* not installed */ }

const OWNER = '00000000-0000-0000-0000-00000000000a';
const U = i => `00000000-0000-0000-0000-0000000000${String(i).padStart(2, '0')}`;
const BASE = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key, email text, created_at timestamptz not null default now());
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated, service_role;
  grant usage on schema public to anon, authenticated, service_role;
  create function public._is_owner(u uuid) returns boolean language sql stable as $$ select u = '${OWNER}'::uuid $$;
  revoke all on function public._is_owner(uuid) from public, anon, authenticated;   -- as in the real database
  create function public._me_owner() returns boolean language sql stable security definer as $$ select public._is_owner(auth.uid()) $$;
  create function public._mel_today() returns date language sql stable as $$ select (now() at time zone 'Australia/Melbourne')::date $$;
  revoke all on function public._mel_today() from public, anon, authenticated;
  create table public.usage (user_id uuid not null, name text not null, day date not null, n integer not null default 1, primary key (user_id, name, day));
  create table public.checkins (user_id uuid not null, day date not null, primary key (user_id, day));
  revoke all on public.usage, public.checkins from anon, authenticated;
`;
const LATER = `
  create table public.owned (id text primary key, user_id uuid not null, qty integer not null default 1, status text not null default 'owned', added date default current_date);
  create table public.scan_log (user_id uuid not null, day date not null, n integer not null default 0, primary key (user_id, day));
  create table public.members (user_id uuid primary key, source text not null, until timestamptz not null);
  create function public._pro_live() returns boolean language sql stable as $$ select true $$;
  create table public.store_payments (session_id text primary key, amount numeric, status text not null default 'paid', paid_at timestamptz not null default now());
  create table public.redemptions (id serial primary key, status text not null default 'requested');
  create table public.trade_reports (id serial primary key, done boolean not null default false);
  create table public.trade_proofs (user_id uuid primary key, status text not null default 'new');
  create table public.store_requests (id serial primary key, status text not null default 'new');
  create table public.app_errors (id text primary key);
  revoke all on public.owned, public.scan_log, public.members, public.store_payments from anon, authenticated;
`;
// days ago in Melbourne, as a SQL date (worked out here: a signed-in account may not call _mel_today itself)
const TODAY = new Date().toLocaleDateString('en-CA', { timeZone: 'Australia/Melbourne' });
const day = n => `('${TODAY}'::date - ${n})`;
const at = n => `(('${TODAY}'::date - ${n})::timestamp + interval '12 hours') at time zone 'Australia/Melbourne'`;
const SEED = `
  insert into auth.users (id, created_at) values ('${OWNER}', ${at(60)}),
    ('${U(1)}', ${at(40)}), ('${U(2)}', ${at(12)}), ('${U(3)}', ${at(10)}), ('${U(4)}', ${at(3)}), ('${U(5)}', ${at(3)}), ('${U(6)}', ${at(0)});
  insert into public.usage (user_id, name, day, n) values
    ('${U(1)}', 'open', ${day(39)}, 2), ('${U(1)}', 'open', ${day(1)}, 4), ('${U(1)}', 'search', ${day(1)}, 9),
    ('${U(2)}', 'open', ${day(11)}, 1), ('${U(2)}', 'open', ${day(5)}, 1), ('${U(2)}', 'scan_add', ${day(5)}, 3),
    ('${U(4)}', 'open', ${day(2)}, 1), ('${U(6)}', 'open', ${day(0)}, 1);
  insert into public.checkins (user_id, day) values ('${U(3)}', ${day(2)}), ('${U(4)}', ${day(2)}), ('${U(6)}', ${day(0)});
`;
const SEED_LATER = `
  insert into public.owned (id, user_id, qty, status, added) values ('a', '${U(1)}', 4, 'owned', ${day(1)}), ('b', '${U(1)}', 1, 'sold', ${day(1)}),
    ('c', '${U(2)}', 2, 'owned', ${day(5)}), ('d', '${U(2)}', 10, 'owned', ${day(50)});
  insert into public.scan_log (user_id, day, n) values ('${U(2)}', ${day(5)}, 7), ('${U(1)}', ${day(1)}, 3), ('${U(1)}', ${day(45)}, 20);
  insert into public.members (user_id, source, until) values
    ('${U(1)}', 'stripe', now() + interval '20 days'), ('${U(2)}', 'apple', now() + interval '5 days'), ('${U(3)}', 'trial', now() - interval '2 days'),
    ('${U(4)}', 'trial', now() + interval '2 days'), ('${U(5)}', 'trial', now() + interval '6 days'), ('${U(6)}', 'gift', now() + interval '30 days');
  insert into public.store_payments (session_id, amount, status, paid_at) values ('s1', 45.5, 'paid', ${at(2)}), ('s2', 20, 'sent', ${at(4)}),
    ('s3', 99, 'refunded', ${at(1)}), ('s4', 30, 'sent', ${at(9)}), ('s5', 12, 'sent', ${at(100)});
  insert into public.redemptions (status) values ('requested'), ('requested'), ('sent');
  insert into public.trade_reports (done) values (false), (true);
  insert into public.trade_proofs (user_id, status) values ('${U(1)}', 'new'), ('${U(2)}', 'ok');
  insert into public.store_requests (status) values ('new'), ('done');
  insert into public.app_errors (id) values ('e1'), ('e2'), ('e3');
`;
async function fresh(later = true) {
  const db = new PGlite();
  await db.exec(BASE + (later ? LATER : ''));
  await db.exec(sql);
  await db.exec(SEED + (later ? SEED_LATER : ''));
  return db;
}
const as = async (db, role, uid, q, params) => {
  await db.exec(`reset role; select set_config('test.uid', '${uid || ''}', false); set role ${role};`);
  try { return await db.query(q, params); } finally { await db.exec('reset role;'); }
};
const overview = async (db, from, to) => (await as(db, 'authenticated', OWNER, `select public.owner_overview(${from == null ? 'null' : from}, ${to == null ? 'null' : to}) j`)).rows[0].j;
const t = PGlite ? test : test.skip;

t('only the owner: a member, a signed-out visitor and a direct call without an account are refused', async () => {
  const db = await fresh();
  await assert.rejects(as(db, 'authenticated', U(1), 'select public.owner_overview(null, null)'), /Only the owner/);
  await assert.rejects(as(db, 'authenticated', '', 'select public.owner_overview(null, null)'), /Only the owner/);
  await assert.rejects(as(db, 'anon', '', 'select public.owner_overview(null, null)'), /permission denied/);
  assert.equal((await overview(db, day(6), null)).days, 7);
});

t('last 7 days: one line per day, sign-ups and active people counted on the right Melbourne day', async () => {
  const db = await fresh();
  const o = await overview(db, day(6), null);
  assert.equal(o.series.length, 7);
  assert.deepEqual(o.series.map(x => x.signups), [0, 0, 0, 2, 0, 0, 1]);          // two accounts 3 days ago, one today
  assert.deepEqual(o.series.map(x => x.active), [0, 1, 0, 0, 2, 1, 1]);           // day-5: one; day-2: two (one by check-in alone, one both ways, counted once); day-1: one; today: one
  assert.equal(o.series[6].day, o.today);
  assert.equal(o.all_time, false);
});

t('people: total, before the period, new in it, and the same number of days before it', async () => {
  const db = await fresh();
  const o = await overview(db, day(6), null);
  assert.deepEqual(o.people, { total: 7, before: 4, new: 3, new_prev: 2, active: 5, active_prev: 1, active_today: 1 });   // 7 days before: accounts 12 and 10 days ago; one person active 11 days ago
});

t('all time: starts at the first account, and gives no "before" comparison', async () => {
  const db = await fresh();
  const o = await overview(db, null, null);
  assert.equal(o.days, 61); assert.equal(o.series.length, 61); assert.equal(o.all_time, true);
  assert.equal(o.people.before, 0); assert.equal(o.people.new, 7); assert.equal(o.people.new_prev, null); assert.equal(o.people.active_prev, null);
  assert.equal(o.series.reduce((a, x) => a + x.signups, 0), 7);
});

t('a period is capped at 400 days, never ends after today, and a backwards one is one day', async () => {
  const db = await fresh();
  assert.equal((await overview(db, day(5000), null)).days, 400);
  const future = await overview(db, day(2), `${day(0)} + 30`);
  assert.equal(future.to, future.today); assert.equal(future.days, 3);
  assert.equal((await overview(db, `${day(0)} + 5`, null)).days, 1);
});

t('coming back: next day, week 2 and month 2, each with how many people it is out of', async () => {
  const db = await fresh();
  const r = (await overview(db, day(6), null)).retention;
  assert.deepEqual(r.d1, [3, 6]);      // six accounts are at least a day old; three used the app the day after signing up
  assert.deepEqual(r.d7, [2, 4]);      // four are at least a week old; two came back in days 7 to 13 (one by check-in)
  assert.deepEqual(r.d30, [1, 2]);     // two are at least 30 days old; one came back in days 30 to 59
});

t('cards and scans: per day inside the period, sold cards left out, older ones only in the total', async () => {
  const db = await fresh();
  const o = await overview(db, day(6), null);
  assert.equal(Number(o.cards.added), 6); assert.equal(Number(o.cards.total), 16); assert.equal(o.cards.people, 2);
  assert.deepEqual(Object.values(o.cards.by_day).map(Number).sort(), [2, 4]);
  assert.equal(Number(o.scans.total), 10); assert.equal(o.scans.people, 2);
  assert.equal(Object.keys(o.scans.by_day).length, 2);
});

t('Pro: paying by where they pay, trials running and run out, gifts; nobody counted twice', async () => {
  const db = await fresh();
  const p = (await overview(db, day(6), null)).pro;
  assert.deepEqual(p, { live: true, paying: 2, stripe: 1, apple: 1, google: 0, trial: 2, gift: 1, trial_ended: 1, stopped_paying: 0, trial_ending_3d: 1 });
});

t('store money: paid orders in the period, refunds left out, the days before for comparison', async () => {
  const db = await fresh();
  const m = (await overview(db, day(6), null)).money;
  assert.equal(Number(m.sales), 65.5); assert.equal(m.orders, 2); assert.equal(Number(m.sales_prev), 30);
  assert.equal(Number(m.sales_all), 107.5); assert.equal(m.orders_all, 4);
});

t('waiting for the owner: only what is still open is counted', async () => {
  const db = await fresh();
  assert.deepEqual((await overview(db, day(6), null)).todo, { swaps: 2, reports: 1, photos: 1, asks: 1, orders: 1, errors: 3 });
});

t('what people used: people and times in the period, most people first', async () => {
  const db = await fresh();
  const f = (await overview(db, day(6), null)).features;
  assert.deepEqual(f[0], { name: 'open', people: 4, times: 7 });
  assert.ok(f.find(x => x.name === 'scan_add' && x.times === 3));
  assert.ok(!f.find(x => x.name === 'open' && x.times > 7));          // the open 39 days ago is outside the period
});

t('before the later files are run: the people numbers still come back, and the missing parts are left out, not zero', async () => {
  const db = await fresh(false);
  const o = await overview(db, day(6), null);
  assert.equal(o.people.total, 7); assert.equal(o.series.length, 7);
  for (const k of ['cards', 'scans', 'pro', 'money']) assert.equal(o[k], undefined, k);
  assert.deepEqual(o.todo, {});
});

t('safe to run again, and it reads only: no row anywhere is changed', async () => {
  const db = await fresh();
  const count = async () => (await db.query(`select (select count(*) from public.usage)::int + (select count(*) from public.members)::int + (select count(*) from auth.users)::int n`)).rows[0].n;
  const before = await count();
  await db.exec(sql); await overview(db, null, null);
  assert.equal(await count(), before);
});

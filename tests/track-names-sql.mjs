// supabase/2026-12-30-track-names.sql run for real in an in-memory Postgres (PGlite), Supabase's parts stubbed.
//   npm install --prefix /tmp/pg @electric-sql/pglite && PGLITE=/tmp/pg node --test tests/track-names-sql.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
const sql = readFileSync(new URL('../market-app/supabase/2026-12-30-track-names.sql', import.meta.url), 'utf8');
let PGlite = null;
try { const req = createRequire(path.join(process.env.PGLITE || process.cwd(), 'x.js')); ({ PGlite } = await import(pathToFileURL(req.resolve('@electric-sql/pglite')).href)); } catch { /* not installed */ }
test('counts the new names for a signed-in person, once a row, and nothing else', { skip: !PGlite }, async () => {
  const db = new PGlite();
  await db.exec(`create role anon nologin; create role authenticated nologin; create schema auth;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    create function public._mel_today() returns date language sql stable as $$ select current_date $$;
    create table public.usage (user_id uuid, name text, day date, n int not null default 1, primary key (user_id, name, day));`);
  await db.exec(sql); await db.exec(sql);                                            // safe to run twice
  const go = n => db.query('select public.track($1)', [n]);
  await go('decks');
  assert.equal((await db.query('select * from usage')).rows.length, 0);              // signed out: nothing
  await db.exec(`select set_config('test.uid', '00000000-0000-0000-0000-00000000000a', false)`);
  for (const n of ['decks', 'decks', 'open', 'pnl', 'trades', 'not_a_name']) await go(n);
  assert.deepEqual((await db.query('select name, n from usage order by name')).rows, [{ name: 'decks', n: 2 }, { name: 'open', n: 1 }, { name: 'pnl', n: 1 }, { name: 'trades', n: 1 }]);
  const may = r => db.query(`select has_function_privilege($1, 'public.track(text)', 'execute') as ok`, [r]).then(x => x.rows[0].ok);
  assert.equal(await may('authenticated'), true); assert.equal(await may('anon'), false);
});

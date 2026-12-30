// Every action name the app sends must be one the database keeps (30 Dec 2026: 20 names were sent and thrown away).
// Reads the newest supabase/*.sql that defines track(). A new track('name') needs a new SQL file with that name in it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const walk = d => readdirSync(d).flatMap(f => { const p = path.join(d, f); return statSync(p).isDirectory() ? walk(p) : /\.jsx?$/.test(f) ? [p] : []; });
const newest = readdirSync(path.join(root, 'supabase')).filter(f => /^\d{4}-.*\.sql$/.test(f)).sort()
  .filter(f => readFileSync(path.join(root, 'supabase', f), 'utf8').includes('function public.track(')).pop();
const sql = readFileSync(path.join(root, 'supabase', newest), 'utf8');
const kept = new Set([...sql.slice(sql.indexOf('not in (')).split(') then')[0].matchAll(/'([a-z_]+)'/g)].map(m => m[1]));

test('every name the app counts is on the database’s list', () => {
  const sent = new Set(['board_rejected', 'board_banned']);      // built from a word: track('board_' + how), track('pick_' + how + …)
  for (const how of ['approved', 'rejected', 'banned']) sent.add('pick_' + how).add(how === 'banned' ? 'pick_banned' : `pick_${how}_suggest`);
  for (const f of [...walk(path.join(root, 'src')), ...walk(path.join(root, 'app'))])
    for (const m of readFileSync(f, 'utf8').matchAll(/(?<![\w.])(?:useTrack|track)\(\s*'([a-z_]+)'\s*\)/g)) sent.add(m[1]);
  assert.ok(sent.size > 40, 'found the names');
  assert.deepEqual([...sent].filter(n => !kept.has(n)), [], `not in ${newest}`);
});

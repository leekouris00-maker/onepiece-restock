// First-load speed and the price-file storage move (1 Jan 2027): src/bigstore.js, takeEarly in src/files.js, and the
// search index made in bursts (src/find.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { MARK, browserDb, makeBig } from '../../src/bigstore.js';
import { takeEarly } from '../../src/files.js';
import { buildIndex, buildIndexSlowly } from '../../src/find.js';

// stand-ins: the browser's small storage (with a size limit, like the real one) and its database
const small = (limit = Infinity) => {
  const m = new Map();
  const size = () => [...m].reduce((n, [k, v]) => n + k.length + v.length, 0);
  return { m, size, getItem: async k => (m.has(k) ? m.get(k) : null), removeItem: async k => { m.delete(k); },
    setItem: async (k, v) => { const old = m.get(k); m.set(k, v); if (size() > limit) { old == null ? m.delete(k) : m.set(k, old); throw new Error('QuotaExceededError'); } } };
};
const database = ({ broken = false } = {}) => {
  const m = new Map(), fail = () => { throw new Error('no database'); };
  return { m, get: async k => (broken ? fail() : m.has(k) ? m.get(k) : null), put: async (k, v) => { if (broken) fail(); m.set(k, v); }, del: async k => { m.delete(k); } };
};
const settle = () => new Promise(r => setTimeout(r, 5));

test('a price file goes into the database, not the small storage, and leaves a "saved" note there', async () => {
  const s = small(), db = database(), big = makeBig({ db, small: s, mark: true });
  assert.equal(await big.set('cache:market_catalog.json', 'x'.repeat(1400000)), true);
  assert.equal(db.m.get('cache:market_catalog.json').length, 1400000);
  assert.equal(s.m.has('cache:market_catalog.json'), false);
  assert.equal(s.m.get(MARK + 'cache:market_catalog.json'), '1');
  assert.ok(s.size() < 100, 'the small storage holds only the note');
  assert.equal((await big.get('cache:market_catalog.json')).length, 1400000);
});

test('a file saved the old way is still read, then moved over and cleared out of the small storage', async () => {
  const s = small(), db = database(), big = makeBig({ db, small: s, mark: true });
  await s.setItem('cache:ebay_comps.json', '{"items":{}}');
  assert.equal(await big.get('cache:ebay_comps.json'), '{"items":{}}');
  await settle();
  assert.equal(db.m.get('cache:ebay_comps.json'), '{"items":{}}');
  assert.equal(s.m.has('cache:ebay_comps.json'), false);
  assert.equal(s.m.get(MARK + 'cache:ebay_comps.json'), '1');
  assert.equal(await big.get('cache:ebay_comps.json'), '{"items":{}}');
});

test('the newer copy wins: the database is read before anything left in the small storage', async () => {
  const s = small(), db = database(), big = makeBig({ db, small: s, mark: true });
  await s.setItem('cache:a.json', 'old'); await db.put('cache:a.json', 'new');
  assert.equal(await big.get('cache:a.json'), 'new');
});

test('no database in this window (some private windows): the small storage is used, as before', async () => {
  const s = small(), big = makeBig({ db: null, small: s, mark: true });
  assert.equal(await big.set('cache:a.json', 'abc'), true);
  assert.equal(s.m.get('cache:a.json'), 'abc');
  assert.equal(await big.get('cache:a.json'), 'abc');
  assert.equal(browserDb(null), null);
});

test('a database that stops working falls back to the small storage for reading and saving', async () => {
  const s = small(), big = makeBig({ db: database({ broken: true }), small: s, mark: true });
  await s.setItem('cache:a.json', 'kept');
  assert.equal(await big.get('cache:a.json'), 'kept');
  assert.equal(await big.set('cache:a.json', 'newer'), true);
  assert.equal(s.m.get('cache:a.json'), 'newer');
});

test('nowhere to save (no database, small storage full): says so, leaves no "saved" note, and what was there stays', async () => {
  const s = small(3000), big = makeBig({ db: null, small: s, mark: true });
  await s.setItem('sb-auth-token', 'the sign-in');
  assert.equal(await big.set('cache:market_catalog.json', 'x'.repeat(5000)), false);
  assert.equal(s.m.has(MARK + 'cache:market_catalog.json'), false);
  assert.equal(s.m.get('sb-auth-token'), 'the sign-in');
  assert.equal(await big.get('cache:market_catalog.json'), null);
});

test('the six price files no longer count against the small storage (they had reached 2.8 of its 5 million characters)', async () => {
  const s = small(5000000), big = makeBig({ db: database(), small: s, mark: true });
  for (const [n, len] of [['market_catalog', 1355607], ['ebay_comps', 620145], ['jp_catalog', 491378], ['jp_cardmarket', 176301], ['ebay_checked_sold', 13063], ['card_images', 6999]]) {
    assert.equal(await big.set(`cache:${n}.json`, 'x'.repeat(len * 3)), true, n);      // three times today's size still fits
  }
  assert.ok(s.size() < 400, `small storage holds ${s.size()} characters`);
});

test('removing a file clears both places and the note; the iPhone app leaves no notes at all', async () => {
  const s = small(), db = database(), big = makeBig({ db, small: s, mark: true });
  await big.set('cache:a.json', 'a'); await big.remove('cache:a.json');
  assert.equal(db.m.size, 0); assert.equal(s.m.size, 0);
  const phone = small(), app = makeBig({ db: null, small: phone, mark: false });
  await app.set('cache:a.json', 'a');
  assert.deepEqual([...phone.m.keys()], ['cache:a.json']);
});

test('an early download is handed over once, as text; a failed or empty one is "none"', async () => {
  const w = { __early: { 'a.json': Promise.resolve('{"a":1}'), 'b.json': Promise.resolve(null), 'c.json': Promise.reject(new Error('offline')), 'd.json': Promise.resolve('') } };
  assert.equal(await takeEarly('a.json', w), '{"a":1}');
  assert.equal(takeEarly('a.json', w), null, 'the second time there is nothing to take');
  assert.equal(await takeEarly('b.json', w), null);
  assert.equal(await takeEarly('c.json', w), null);
  assert.equal(await takeEarly('d.json', w), null);
  assert.equal(takeEarly('never-asked.json', w), null);
  assert.equal(takeEarly('a.json', null), null);        // the iPhone app: no page, no early downloads
  assert.equal(takeEarly('a.json', {}), null);
});

const cat = { byId: { s1: { id: 's1', code: 'OP01', name: 'Romance Dawn', kind: 'booster' } } };
const cards = Array.from({ length: 2500 }, (_, i) => ({ k: 't:' + i, g: 's1', num: 'OP01-' + String(i % 999).padStart(3, '0'), n: i % 7 ? 'Card ' + i : `Card ${i} (Alternate Art)`, r: 'R', t: 'card' }));

test('the search index made in bursts is the same index as the one made in one go', () => {
  const queue = []; let clock = 0, out = null;
  buildIndexSlowly(cards, cat, x => { out = x; }, { later: f => queue.push(f), now: () => (clock += 0.02), ms: 12 });
  assert.equal(out, null, 'nothing is made until the first quiet moment');
  let bursts = 0;
  while (queue.length) { queue.shift()(); bursts++; }
  assert.deepEqual(out, buildIndex(cards, cat));
  assert.ok(bursts > 3, `made in ${bursts} bursts, not one`);
});

test('each burst stops when its time is up, and always makes at least one entry', () => {
  const queue = []; let clock = 0, out = null;
  buildIndexSlowly(cards.slice(0, 5), cat, x => { out = x; }, { later: f => queue.push(f), now: () => (clock += 100), ms: 12 });   // a very slow phone
  let bursts = 0;
  while (queue.length) { queue.shift()(); bursts++; }
  assert.equal(bursts, 5); assert.equal(out.length, 5);
});

test('stopping part-way (newer prices arrived) never hands over a half-made index; an empty list is an empty index', () => {
  const queue = []; let clock = 0, out = 'untouched';
  const stop = buildIndexSlowly(cards, cat, x => { out = x; }, { later: f => queue.push(f), now: () => (clock += 0.02), ms: 12 });
  queue.shift()(); stop();
  while (queue.length) queue.shift()();
  assert.equal(out, 'untouched');
  let none = null;
  buildIndexSlowly([], cat, x => { none = x; }, { later: f => f() });
  assert.deepEqual(none, []);
});

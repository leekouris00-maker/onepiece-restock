// Printing safety in the app (20 Dec 2026): why a card has no sold price (src/pricestatus.js), the on-hold markers and
// the stale-cache pool guard (src/comps.js), and the Deal Checker's recovery paths (src/dealcheck.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { coverage, coverageLines, soldStatus } from '../../src/pricestatus.js';
import { checkedComps, heldMarkers, mergeComps } from '../../src/comps.js';
import { fromEbay, fromText, verdict } from '../../src/dealcheck.js';

const NOW = Date.parse('2026-12-20T02:00:00Z');
const at = days => new Date(NOW - days * 864e5).toISOString().slice(0, 16) + '+00:00';

test('each missing price says its own reason', () => {
  const code = (cp, m) => soldStatus(cp, m, { now: NOW })?.code;
  assert.equal(code(null, { held: 'twins', n: 58 }), 'pending');
  assert.equal(code(null, { held: 'shared' }), 'pending');
  assert.equal(code(null, { held: 'words' }), 'pending');
  assert.equal(code({ v: 2, none: true, held: 'same-art', found: 12, at: at(1) }), 'multiple');
  assert.equal(code({ v: 2, none: true, held: 'unproven', found: 7, at: at(1) }), 'artwork');
  assert.equal(code({ v: 2, none: true, raw: 31, at: at(1) }), 'nomatch');
  assert.equal(code({ v: 2, none: true, raw: 0, at: at(1) }), 'nosales');
  assert.equal(code({ v: 2, none: true, at: at(1) }), 'nosales');                 // an older entry with no "raw"
  assert.equal(code({ v: 2, median: 20, count: 2, at: at(1) }), 'few');
  assert.equal(code({ v: 2, median: 20, count: 3, at: at(1) }), undefined);       // a price: nothing to explain
  assert.equal(code(null, null), 'none');
  const s = soldStatus(null, { held: 'twins', n: 58 }, { now: NOW });
  assert.equal(s.title, 'Price update pending');
  assert.match(s.body, /58 sales/);
  assert.equal(soldStatus({ none: true, held: 'same-art' }, null).title, 'Multiple printings detected');
  assert.equal(soldStatus({ none: true, held: 'unproven', found: 7, at: at(1) }, null, { now: NOW }).title, 'Exact artwork could not be confirmed');
  assert.equal(soldStatus({ none: true, raw: 31, at: at(1) }, null, { now: NOW }).title, 'No matching sales found');
  assert.equal(soldStatus({ none: true, raw: 0, at: at(1) }, null, { now: NOW }).title, 'No recent verified sales');
  assert.equal(soldStatus({ median: 20, count: 1, at: at(1) }, null, { now: NOW }).title, 'Not enough sales to estimate a reliable price');
});

test('a refresh button only where a new lookup could change the answer', () => {
  const can = (cp, m) => soldStatus(cp, m, { now: NOW }).refresh;
  assert.equal(can(null, { held: 'twins' }), false);                               // already first in the queue
  assert.equal(can({ none: true, held: 'same-art', at: at(30) }), false);         // no lookup can ever split these
  assert.equal(can({ none: true, raw: 0, at: at(1) }), false);                    // checked yesterday: nothing new to find
  assert.equal(can({ none: true, raw: 0, at: at(4) }), true);
  assert.equal(can({ none: true, held: 'unproven', at: at(1) }), false);
  assert.equal(can({ none: true, held: 'unproven', at: at(5) }), true);
  assert.equal(can({ median: 9, count: 2, at: at(5) }), true);
  assert.equal(can(null, null), true);                                             // never looked up: asking is the fix
});

test('collection coverage: valued, awaiting verified pricing, no price', () => {
  const cov = coverage([{ a: 120 }, { a: 80 }, { a: 0 }, { a: 33 }, { a: 200 }, { a: null, held: true }, { a: null, held: true }]);
  assert.deepEqual(cov, { total: 7, valued: 5, awaiting: 2, unpriced: 0 });
  assert.deepEqual(coverageLines(cov), ['5 of 7 cards successfully valued.', '2 cards awaiting verified pricing.']);
  assert.deepEqual(coverageLines(coverage([{ a: 1 }, { a: 2 }])), []);            // everything valued: nothing to say
  assert.deepEqual(coverageLines(coverage([{ a: 1 }, { a: null }])), ['1 of 2 cards successfully valued.', '1 card with no price yet.']);
});

test('on-hold markers are never a price, and are kept for the card page', () => {
  const items = { 'j:EB05-055_p1': { v: 1, held: 'twins', n: 58, q: 'q', at: at(4) }, 'j:EB05-055': { v: 2, median: 3, count: 9 },
    'j:EB05-055_p3': { v: 2, median: 40, count: 6, xp: 1, pv: 6 } };
  assert.deepEqual(Object.keys(checkedComps(items)).sort(), ['j:EB05-055', 'j:EB05-055_p3']);
  assert.deepEqual(Object.keys(heldMarkers(items)), ['j:EB05-055_p1']);
  assert.equal(mergeComps(items, {})['j:EB05-055_p1'], undefined);
});

test('an older copy of the file with a pool in it: the pool is refused, proven entries are not', () => {
  const pool = { v: 2, median: 14.36, count: 58, q: 'one piece EB05-055 Nami japanese parallel' };
  const items = { 'j:EB05-055_p1': { ...pool }, 'j:EB05-055_p2': { ...pool }, 'j:EB05-055_p3': { ...pool }, 'j:EB05-055': { v: 2, median: 3, count: 9 },
    'j:OP01-001_p1': { v: 2, median: 14.36, count: 58 },                           // another number: a coincidence, not a pool
    'j:OP02-001_p1': { v: 2, median: 5, count: 4, xp: 1 }, 'j:OP02-001_p2': { v: 2, median: 5, count: 4, xp: 1 } };
  assert.deepEqual(Object.keys(checkedComps(items)).sort(), ['j:EB05-055', 'j:OP01-001_p1', 'j:OP02-001_p1', 'j:OP02-001_p2']);
  assert.deepEqual(Object.keys(heldMarkers(items)).sort(), ['j:EB05-055_p1', 'j:EB05-055_p2', 'j:EB05-055_p3']);
  assert.equal(heldMarkers(items)['j:EB05-055_p2'].n, 58);
});

// ---- the Deal Checker's recovery paths
const rules = JSON.parse(fs.readFileSync(new URL('../../../deal_check.json', import.meta.url), 'utf8')).rules;
const alts = [['j:EB05-055_p1', 'Nami (Parallel 1)', null, null, 'Heroines Edition Vol.2'], ['j:EB05-055_p2', 'Nami (Parallel 2)', null, [60, 6, 50, 70], 'Heroines Edition Vol.2'],
  ['j:EB05-055_p3', 'Nami (Parallel 3)', null, null, 'Heroines Edition Vol.2']];
const data = { rules, printingSchema: 2, cards: {
  'ja|EB05-055|aa': [null, 'Nami', null, null, null, alts, ''],
  'en|OP09-004|sp': ['t:3', 'Shanks (SP)', 300, null, [[310, 'rival', '123'], [330, 'other', '456']]],
  'en|OP01-001|': ['t:2', 'Roronoa Zoro (001)', 12, [100, 5, 90, 110], null],
} };
const ebay = (o = {}) => fromEbay({ id: '9', title: 'Nami EB05-055 SR Parallel Japanese', price: 40, currency: 'AUD', post: 0, country: 'AU',
  aspects: [{ name: 'Language', value: 'Japanese' }], seller: ['99.8', 2500], sellerId: 'me', ...o }, rules);

test('Japanese twins: no verdict until a printing is chosen, then only that printing’s own proven sales', () => {
  const r = verdict(ebay(), data);
  assert.equal(r.why, 'ambiguous'); assert.equal(r.worth, null); assert.equal(r.sold, null);
  assert.deepEqual(r.versions.map(v => v.k), ['j:EB05-055_p1', 'j:EB05-055_p2', 'j:EB05-055_p3']);     // thumbnails to choose from
  const two = verdict(ebay(), data, { k: 'j:EB05-055_p2' });
  assert.equal(two.card.k, 'j:EB05-055_p2'); assert.equal(two.worth, 60); assert.equal(two.v, 'good');
  const one = verdict(ebay(), data, { k: 'j:EB05-055_p1' });                                             // chosen, but nothing proven for it yet
  assert.equal(one.why, 'nosales'); assert.equal(one.worth, null); assert.equal(one.v, 'cant');
});

test('a language conflict is settled with one tap, and the verdict says who picked', () => {
  const x = fromEbay({ title: 'Roronoa Zoro OP01-001 English Japanese', country: 'AU', currency: 'AUD', aspects: [{ name: 'Language', value: 'English' }], post: 0, price: 80, seller: ['99.9', 900] }, rules);
  const r = verdict(x, data);
  assert.equal(r.why, 'conflict'); assert.equal(r.askLang, true); assert.equal(r.num, 'OP01-001');
  const en = verdict(x, data, { lang: 'en' });
  assert.equal(en.card.by, 'you'); assert.equal(en.v, 'good'); assert.equal(en.sure, false);          // good, never "sure": the member picked
});

test('missing postage: the member types it, GST is added for an overseas seller, and it is marked', () => {
  const x = ebay({ title: 'Roronoa Zoro OP01-001 English', aspects: [{ name: 'Language', value: 'English' }], post: null, price: 60, country: 'US' });
  const r = verdict(x, data);
  assert.equal(r.why, 'delivery'); assert.equal(r.needPost, true);
  const done = verdict(x, data, { post: 10 });
  assert.equal(done.listing.total, 77); assert.equal(done.listing.gst, 7); assert.equal(done.listing.postBy, 'you');
  assert.equal(done.v, 'good'); assert.equal(done.sure, false);
  assert.ok(done.notes.some(n => /Postage entered by you/.test(n)));
  // an ended listing or an auction is not a postage problem: no box to type in
  assert.equal(verdict({ ...x, ended: true }, data).needPost, false);
  assert.equal(verdict({ ...x, auction: true }, data, { post: 10 }).why, 'delivery');
  assert.equal(verdict(x, data, { post: -5 }).why, 'delivery');
});

test('asking prices alone: shown for information, never a value or a saving', () => {
  const r = verdict(fromText('Shanks SP OP09-004 English', 75, 0, false, rules), data);
  assert.equal(r.why, 'nosales'); assert.equal(r.v, 'cant'); assert.equal(r.askingOnly, true);
  assert.equal(r.asking.low, 310); assert.equal(r.worth, null); assert.equal(r.pct, null); assert.equal(r.diff, null);
  assert.ok(r.notes.some(n => /not a market value/.test(n)));
});

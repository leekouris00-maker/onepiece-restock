import test from 'node:test';
import assert from 'node:assert/strict';
import { ESSENTIAL, INSUFFICIENT, INTEL_LIVE, evidence, pickView, view } from '../market-app/src/intelview.js';

const money = v => 'A$' + (v * 1.5).toFixed(2);
const entry = (over = {}) => ({
  ok: true, age: 2, last: '2026-12-18', looked: 1,
  w: { 7: null, 30: { n: 5, estimate: 80, median: 81, low: 74, high: 90, range_kind: 'quartiles' }, 90: { n: 18, estimate: 83, median: 82, low: 73.3, high: 92, range_kind: 'quartiles' } },
  n: { confirmed: { 7: 1, 30: 5, 90: 18 }, completed: { 7: 1, 30: 6, 90: 20 }, ambiguous: 0, offers: 2 },
  conf: { score: 81, band: 'high', label: 'High', cap: null, why: [['sales', 28, 30, '18 confirmed sales in 90 days']] },
  liq: { n30: 6, n90: 20, held90: 20, partial: false, at_least: false, gap: 4, since: 2, code: 'moderate', label: 'Moderate', listings: 7 },
  mom: { c: { 7: null, 30: 8.4, 90: null }, code: 'stable', label: 'Stable', basis: 'sales', vol: 0.1, hi: [99, '2026-11-01'], lo: [70, '2026-10-01'], days: 80, act: { last30: 6, prev30: 5 } },
  warn: [['printing', '2 sales also matched another printing'], ['few', 'Only four verified sales support this valuation.'], ['spike', 'The latest sale is well above'], ['ask_high', 'The cheapest listing is 40% above']],
  sc: { conservative: 73.3, typical: 82, optimistic: 92, basis: 'quartiles', n: 18 },
  ev: [['2026-12-18', 85, 0, 1, '123456789012'], ['2026-12-15', 80, 1, 0, '123456789013']], ...over });

test('the section stays with testers until it is switched on', () => assert.equal(INTEL_LIVE, false));

test('free: value, sales, confidence label and last sale; the rest is locked', () => {
  const v = view(entry(), { pro: false, money });
  assert.deepEqual(v.rows.map(r => r.key), ['value', 'confidence', 'sales', 'last']);
  assert.equal(v.rows[0].value, 'A$124.50');
  assert.equal(v.rows[1].value, 'High');                              // no score for free
  assert.deepEqual(v.locked.map(r => r.key), ['range', 'activity', 'move']);
  assert.equal(v.score, null);
});

test('Pro: every row, with the score', () => {
  const v = view(entry(), { pro: true, money });
  assert.deepEqual(v.rows.map(r => r.key), ['value', 'range', 'confidence', 'sales', 'activity', 'move', 'last']);
  assert.equal(v.rows[1].value, 'A$109.95–A$138.00');
  assert.equal(v.rows[2].value, 'High · 81/100');
  assert.equal(v.rows[5].value, '+8.4%');
  assert.equal(v.locked.length, 0);
});

test('accuracy warnings are never behind the lock', () => {
  const free = view(entry(), { pro: false, money }), pro = view(entry(), { pro: true, money });
  assert.deepEqual(free.warnings.map(w => w.code), ['printing', 'few']);
  assert.equal(free.hidden, 2);
  assert.equal(pro.warnings.length, 4);
  for (const code of ['printing', 'few', 'inconsistent', 'outlier_high', 'outlier_low', 'stale']) assert.ok(ESSENTIAL.has(code), code);
  const none = view(entry({ ok: false, warn: [['printing', 'x']], n: { confirmed: { 7: 0, 30: 1, 90: 2 } } }), { pro: false, money });
  assert.equal(none.warnings[0].code, 'printing');
});

test('no value is ever shown without enough sales', () => {
  const v = view(entry({ ok: false, n: { confirmed: { 7: 0, 30: 1, 90: 2 } } }), { pro: true, money });
  assert.equal(v.title, INSUFFICIENT);
  assert.ok(!v.rows.some(r => r.key === 'value' || r.key === 'range'));
  assert.match(v.note, /2 confirmed sales in 90 days; a value needs 3/);
  const empty = view(null, { pro: true, money });
  assert.equal(empty.title, INSUFFICIENT);
  assert.equal(empty.rows.length, 0);
  const searched = view(entry({ ok: false, last: null, age: null, looked: 3, n: { confirmed: { 7: 0, 30: 0, 90: 0 } } }), { pro: true, money });
  assert.match(searched.note, /searched 3 days ago/);
});

test('missing movement reads as insufficient data, not zero', () => {
  const v = view(entry({ mom: { ...entry().mom, c: { 7: null, 30: null, 90: null }, label: 'Insufficient data' } }), { pro: true, money });
  assert.equal(v.rows.find(r => r.key === 'move').value, 'Insufficient data');
});

test('partial coverage is said out loud', () => {
  const v = view(entry({ liq: { ...entry().liq, partial: true, at_least: true, n90: 31 } }), { pro: true, money });
  assert.equal(v.rows.find(r => r.key === 'sales').value, '18 of 31 reported');
  assert.equal(v.rows.find(r => r.key === 'activity').value, 'Moderate or better');
});

test('evidence lists the sales and marks accepted offers', () => {
  const e = evidence(entry(), { money });
  assert.deepEqual(e.win.map(w => [w.days, w.n, w.value]), [['7', 1, null], ['30', 5, 'A$120.00'], ['90', 18, 'A$124.50']]);
  assert.deepEqual(e.sales.map(s => [s.offer, s.photo]), [[false, true], [true, false]]);
  assert.equal(e.mom[2].text, 'Insufficient data');
});

// ---- the sales behind a Top Pick (20 Dec 2026) ----
const snap = (over = {}) => ({ v: 1, day: '2026-12-20', fx: 1.5, ok: true, age: 1, last: '2026-12-19',
  w: { 7: { n: 4, median: 90, estimate: 90, low: 88, high: 92, range_kind: 'quartiles' }, 30: { n: 4, median: 90, estimate: 90, low: 88, high: 92, range_kind: 'quartiles' }, 90: { n: 5, median: 90, estimate: 91, low: 88, high: 96, range_kind: 'quartiles' } },
  n: { 7: 4, 30: 4, 90: 5 }, conf: { score: 68, band: 'moderate', label: 'Moderate', cap: null, why: [['sales', 15, 30, '5 confirmed sales in 90 days']] },
  warn: [['outlier_high', 'An unusually expensive sale may be affecting the market estimate.']],
  sc: { conservative: 88, typical: 90, optimistic: 96, basis: 'quartiles', n: 5 },
  ev: [['2026-12-19', 90, '987654321000'], ['2026-11-10', 100, '987654321004']], ...over });

test('pick evidence: sales, range, confidence and newest sale, in A$ at the pick\'s own rate', () => {
  const v = pickView(snap(), { money });
  assert.deepEqual(v.rows.map(r => r.key), ['sales', 'range', 'confidence', 'last']);
  assert.equal(v.rows[0].value, '5 in 90 days');
  assert.equal(v.rows[1].value, 'A$132.00–A$144.00');
  assert.equal(v.rows[2].value, 'Moderate · 68/100');
  assert.equal(v.rows[3].value, '1 day before the check');
  assert.deepEqual(v.win.map(w => [w.days, w.n, w.median]), [['7', 4, 'A$135.00'], ['30', 4, 'A$135.00'], ['90', 5, 'A$135.00']]);
  assert.equal(v.sales[0].url, 'https://www.ebay.com/itm/987654321000');
  assert.equal(v.warnings.length, 1);
  assert.equal(v.sc.typical, 90);
});

test('pick evidence: nothing for a pick with no snapshot, and no made-up range from too few sales', () => {
  for (const m of [null, undefined, {}, { v: 2 }, snap({ v: 2 }), snap({ conf: null })]) assert.equal(pickView(m, { money }), null);
  const thin = pickView(snap({ ok: false, sc: null, n: { 7: 0, 30: 1, 90: 2 }, w: { 7: null, 30: null, 90: null } }), { money });
  assert.deepEqual(thin.rows.map(r => r.key), ['sales', 'confidence', 'last']);
  assert.equal(thin.sc, null);
  assert.deepEqual(thin.win.map(w => w.median), [null, null, null]);
  assert.equal(pickView(snap({ w: { ...snap().w, 90: { ...snap().w[90], range_kind: 'observed' } } }), { money }).rows[1].label, 'Observed range (3 sales)');
});

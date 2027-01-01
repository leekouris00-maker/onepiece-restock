import test from 'node:test';
import assert from 'node:assert/strict';
import { ESSENTIAL, INSUFFICIENT, INTEL_LIVE, evidence, view } from '../market-app/src/intelview.js';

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

test('under a OneMate price (lead): no value of its own, and its confidence is called sales evidence', () => {
  const free = view(entry(), { pro: false, money, lead: true }), pro = view(entry(), { pro: true, money, lead: true });
  assert.deepEqual(free.rows.map(r => r.key), ['confidence', 'sales', 'last']);
  assert.deepEqual(pro.rows.map(r => r.key), ['range', 'confidence', 'sales', 'activity', 'move', 'last']);
  assert.equal(pro.rows.find(r => r.key === 'confidence').label, 'Sales evidence');
  assert.ok(![...free.rows, ...pro.rows].some(r => /Estimated market value/.test(r.label)));
  assert.deepEqual(free.warnings.map(w => w.code), view(entry(), { pro: false, money }).warnings.map(w => w.code));      // warnings are never dropped
  const few = view(entry({ ok: false, n: { confirmed: { 7: 0, 30: 1, 90: 2 }, completed: { 90: 2 } } }), { pro: true, money, lead: true });
  assert.equal(few.title, 'Too few sales for a breakdown');
  assert.match(few.note, /2 confirmed sales in 90 days\. The range, movement and buying guide need 3\./);
  assert.equal(view(null, { pro: true, money, lead: true }).title, 'No confirmed sales yet');
  assert.equal(view(null, { pro: true, money }).title, INSUFFICIENT);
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
  assert.match(v.note, /2 confirmed sales in 90 days[.] A value needs 3/);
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

test('thin cards show dated transactions without a value or spread', () => {
  for (const pro of [false, true]) {
    const e = entry({ ok: false, n: { confirmed: { 90: 2 } }, observations: [['2026-12-15', 20], ['2026-12-12', 10]] });
    const v = view(e, { pro, money });
    assert.equal(v.state, 'insufficient');
    assert.deepEqual(v.rows.filter(r => r.key.startsWith('observed')).map(r => [r.label, r.value]),
      [['Last sold · 2026-12-15', 'A$30.00'], ['Also sold · 2026-12-12', 'A$15.00']]);
    assert.ok(!v.rows.some(r => ['value', 'range'].includes(r.key)));
    e.observations[1][1] = null;
    assert.ok(!view(e, { pro, money }).rows.some(r => r.key.startsWith('observed')));
  }
});

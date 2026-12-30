// src/recent.js (30 Dec 2026): what a card sells for now, and the Good buy lines. The cases are shared with sold_now.py.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { farOff, soldBands, soldBefore, soldFresh, soldNow } from '../../src/recent.js';
const cases = JSON.parse(readFileSync(new URL('../../../tests/sold_now_cases.json', import.meta.url), 'utf8'));
for (const c of cases) test(`now: ${c.why}`, () => assert.equal(soldNow(c.e), c.now));
test('Good buy lines keep the 90-day spread but sit around the price now', () => {
  const days = { from: '2026-12-01', p: [[0, 40], [1, 40], [2, 40], [3, 20], [4, 20], [5, 20], [6, 20], [7, 20]] };
  assert.deepEqual(soldBands({ median: 40, p25: 36, p75: 44, count: 12, days }), { lo: 18, hi: 22, now: 20 });
  assert.equal(soldBands({ median: 40, p25: 36, p75: 44, count: 4, days }), null);      // under 5 sales: no lines
});
test('a price is only current while the newest sale is 30 days old or less', () => {
  const at = Date.parse('2026-12-30T12:00:00');
  assert.equal(soldFresh({ newest: '2026-11-30' }, at), true); assert.equal(soldFresh({ newest: '2026-11-29' }, at), false); assert.equal(soldFresh({}, at), false);
});
test('four times apart from TCGplayer is another version, not a bargain', () => {
  assert.equal(farOff(20, 100), true); assert.equal(farOff(30, 100), false); assert.equal(farOff(1, 2), false); assert.equal(farOff(5, null), false);
});
test('the price a week ago comes from the sales up to then', () => {
  const e = { median: 30, count: 9, days: { from: '2026-12-01', p: [[0, 40], [1, 40], [2, 40], [10, 20], [11, 20], [12, 20], [13, 20]] } };
  assert.equal(soldNow(e), 20); assert.equal(soldBefore(e, 7, '2026-12-14'), 40); assert.equal(soldBefore(e, 12, '2026-12-14'), null);
});

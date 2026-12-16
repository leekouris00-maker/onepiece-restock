// comps.js mergeComps (16 Dec 2026): checked sold prices sit under the sweep and never replace a price it has.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeComps } from '../../src/comps.js';

test('the board’s checked price fills a card the sweep has no price for', () => {
  const sweep = { 'j:A': { v: 3, median: 9, count: 4 }, 'j:B': { v: 3, none: true }, 'j:C': { v: 3, median: null }, 'j:old': { median: 5 } };
  const extra = { 'j:A': { v: 3, median: 99, count: 9, check: true }, 'j:B': { v: 3, median: 20, count: 6, check: true }, 'j:C': { v: 3, median: 30, count: 5, check: true },
    'j:D': { v: 3, median: 35.6, count: 25, check: true }, 'j:E': { median: 1 } };
  const m = mergeComps(sweep, extra);
  assert.equal(m['j:A'].median, 9);            // the sweep's own price stands
  assert.equal(m['j:B'].median, 20); assert.equal(m['j:C'].median, 30); assert.equal(m['j:D'].median, 35.6);
  assert.equal(m['j:E'], undefined); assert.equal(m['j:old'], undefined);      // unchecked entries are ignored, as before
  assert.deepEqual(mergeComps(sweep, {}), mergeComps(sweep, undefined));
});

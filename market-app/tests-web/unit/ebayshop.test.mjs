import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
// priceSays is plain logic inside a .jsx file, which these tests can't load: run its own text
const src = fs.readFileSync(new URL('../../src/ebayshop.jsx', import.meta.url), 'utf8');
const cut = (a, b) => src.slice(src.indexOf(a), src.indexOf(b));
const { priceSays } = new Function('aud', `const endsAt = x => (x.end ? Date.parse(x.end) : null);${cut('export const JUDGE_MS', 'export function PriceDot').replaceAll('export ', '')};return { priceSays };`)(v => 'A$' + v);
const NOW = Date.parse('2026-12-30T08:00:00Z'), end = m => new Date(NOW + m * 6e4).toISOString();
const v = s => ({ r: 248.73, by: 'ask', n: 14, s, pct: s === 'high' ? 20 : -79 });
test('an auction with hours to go gets no "good" or "fair"', () => {
  assert.equal(priceSays({ kind: 'auction', end: end(360), v: v('good') }, NOW), null);
  assert.equal(priceSays({ kind: 'auction', end: end(61), v: v('fair') }, NOW), null);
});
test('in its last hour it does, and says "so far"', () => assert.equal(priceSays({ kind: 'auction', end: end(20), v: v('good') }, NOW).word, 'Good price so far'));
test('already over the usual price shows any time: bids only go up', () => assert.equal(priceSays({ kind: 'auction', end: end(600), v: v('high') }, NOW).s, 'high'));
test('Buy It Now is judged as before', () => assert.equal(priceSays({ kind: 'bin', v: v('good') }, NOW).word, 'Good price'));

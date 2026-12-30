// 30 Dec 2026: one rule for profit everywhere (src/collectionInsights.js ownPrice): a stand-in price never makes a profit.
import test from 'node:test';
import assert from 'node:assert/strict';
const C = await import('../../src/collectionInsights.js');
const B = await import('../../src/binders.js');
const V = {
  raw: { a: 100, src: 'TCGplayer' }, slab: { a: 100, src: 'raw price (TCGplayer), no PSA 10 sales found yet', rawFor: 'PSA 10' },
  sold: { a: 400, src: 'eBay recent sales, PSA 10' }, mine: { a: 350, src: 'your estimate' },
  jp: { a: 90, src: 'English price (TCGplayer) as a guide, no Japanese price yet' }, none: { a: null, src: 'no price yet' },
};
const d = { fx: 1.5, ownVal: o => V[o.id], unitAt: o => V[o.id].a, card: () => null };
const row = (id, paid, more) => ({ id, paid, qty: 1, status: 'owned', ...more });

test('a graded card at the raw price, a Japanese one at the English price and an unpriced one are left out, and counted', () => {
  const r = C.onPaper(d, [row('raw', 60), row('slab', 20), row('jp', 10), row('none', 5), row('sold', 300, { qty: 2 }), row('mine', 300), row('raw', null), row('raw', 1, { status: 'sold' })]);
  assert.deepEqual([r.paid, r.worth, r.d, r.n, r.left], [960, 1250, 290, 3, 3]);
});
test('Home and Collection add up to what Profit & loss says', () => {
  const rows = ['raw', 'slab', 'sold', 'mine', 'jp', 'none'].map((id, i) => row(id, 33.33 * (i + 1), { qty: 1 + (i % 2) }));
  const pl = C.insights({ ...d, owned: rows }, '2026-12-30', ''), r = C.onPaper(d, rows);
  assert.deepEqual([r.paid, r.worth, r.d], [pl.heldPaid, pl.worth, pl.paper]);
});
test('nothing with a price of its own: no profit, not a loss of everything paid', () => {
  const r = C.onPaper(d, [row('slab', 20), row('none', 5)]);
  assert.deepEqual([r.paid, r.d, r.p, r.left], [0, 0, null, 2]);
});
test('a binder’s gain or loss follows the same rule, while its value still counts the card', () => {
  const p = id => ({ key: 'o:' + id, own: row(id, 50), price: V[id].a, have: true });
  const s = B.binderStats([p('raw'), p('slab')], d);
  assert.deepEqual([s.value, s.paid, s.gain, s.paidCount], [200, 50, 50, 1]);
});

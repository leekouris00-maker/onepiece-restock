// Shop prices for a deck (src/shopprices.js): which shops have the deck's cards, the cost and the cart link.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { aud, readAgo, shopPlan } from '../../src/shopprices.js';

const NOW = 1_797_000_000_000, sec = NOW / 1000;
const data = {
  shops: [{ name: 'Elemental Arcade', base: 'https://elementalarcade.com.au', read: sec - 2 * 3600, n: 3 },
    { name: 'Other Shop', base: 'https://other.example', read: sec - 3 * 86400, n: 2 },
    { name: 'Old Shop', base: 'https://old.example', read: sec - 9 * 86400, n: 1 },
    { name: 'Not Secure', base: 'http://plain.example', read: sec, n: 1 }],
  cards: {
    'OP01-016': [[0, 2.5, 'nami-op01016', 111, ''], [1, 2.0, 'nami', 211, 'Alternate Art'], [2, 0.1, 'old-nami', 311, ''], [3, 0.1, 'x', 411, '']],
    'OP01-025': [[0, 9, 'zoro-op01025', 112, 'Reprint']],
    'OP01-094': [[1, 5, 'kaido', null, '']],
  },
};
const deck = [{ num: 'OP01-016', n: 4, name: 'Nami' }, { num: 'OP01-025', n: 4, name: 'Roronoa Zoro' }, { num: 'OP01-094', n: 2, name: 'Kaido' }, { num: 'OP01-120', n: 1, name: 'Shanks' }];

test('each shop: what it covers, the cost, what it lacks, one cart link', () => {
  const [a, b, ...rest] = shopPlan(data, deck, NOW);
  assert.equal(rest.length, 0);                       // the shop read 9 days ago and the http one are left out
  assert.equal(a.name, 'Elemental Arcade');           // covers more copies, so it comes first
  assert.deepEqual([a.cards, a.of, a.cost, a.stale], [8, 11, 46, false]);
  assert.equal(a.cart, 'https://elementalarcade.com.au/cart/111:4,112:4');
  assert.deepEqual(a.missing.map(m => m.num), ['OP01-094', 'OP01-120']);
  assert.deepEqual(a.lines[1], { num: 'OP01-025', n: 4, name: 'Roronoa Zoro', each: 9, cost: 36, ver: 'Reprint', url: 'https://elementalarcade.com.au/products/zoro-op01025' });
  assert.deepEqual([b.name, b.cards, b.cost, b.stale], ['Other Shop', 6, 18, true]);
  assert.equal(b.cart, null);                         // one of its cards has no variant, so no half-filled cart
});

test('only what is missing; nothing to buy; no data', () => {
  const need = shopPlan(data, [{ num: 'OP01-016', n: 1 }, { num: 'OP01-025', n: 0 }], NOW);
  assert.deepEqual(need.map(s => [s.name, s.cards, s.of, s.cost]), [['Other Shop', 1, 1, 2], ['Elemental Arcade', 1, 1, 2.5]]);   // same cover: the cheaper shop first
  assert.deepEqual(shopPlan(data, [{ num: 'OP01-016', n: 0 }], NOW), []);
  assert.deepEqual(shopPlan(data, [{ num: 'ST99-001', n: 4 }], NOW), []);
  assert.deepEqual(shopPlan(null, deck, NOW), []);
  assert.deepEqual(shopPlan({ shops: [] }, deck, NOW), []);
});

test('card numbers match whatever their case; money and "read … ago"', () => {
  assert.equal(shopPlan(data, [{ num: 'op01-016', n: 1 }], NOW)[0].cards, 1);
  assert.equal(aud(1234.5), 'A$1,234.50');
  assert.equal(readAgo(sec - 600, NOW), 'in the last hour');
  assert.equal(readAgo(sec - 5 * 3600, NOW), '5 h ago');
  assert.equal(readAgo(sec - 30 * 3600, NOW), 'yesterday');
  assert.equal(readAgo(sec - 4 * 86400, NOW), '4 days ago');
});

test('the real file (shop_prices.py) has the shape the app reads', () => {
  const file = JSON.parse(fs.readFileSync(new URL('../../../shop_prices.json', import.meta.url), 'utf8'));
  assert.ok(file.shops.length >= 1 && Object.keys(file.cards).length > 1000);
  for (const s of file.shops) assert.match(s.base, /^https:\/\/[a-z0-9.-]+$/);
  for (const [num, rows] of Object.entries(file.cards)) for (const e of rows) {
    assert.match(num, /^[A-Z]{1,4}\d{0,2}-\d{3}$/);
    assert.ok(file.shops[e[0]] && e[1] > 0 && /^[a-z0-9-]+$/.test(e[2]) && (e[3] === null || Number.isInteger(e[3])) && typeof e[4] === 'string');
  }
});

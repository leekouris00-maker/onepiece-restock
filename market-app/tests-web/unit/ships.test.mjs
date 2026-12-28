// src/ships.js: ship names, the sums on an offer, trunk order (28 Dec 2026)
import test from 'node:test';
import assert from 'node:assert/strict';
import { evenUp, moved, shipName, side, trunkCards, wantedIn, worth } from '../../src/ships.js';

const P = { 't:1': 10, 't:2': 40, 't:3': null };
const d = { ownVal: o => ({ a: o.cond === 'PSA 10' ? 500 : P[o.card] ?? null }), card: k => ({ num: { 't:1': 'OP01-010', 't:2': 'OP01-009', 't:3': 'OP01-100' }[k] }) };
const X = (id, card, more) => ({ id, card, name: id, qty: 1, ...more });

test('a ship without a name is called after its trader', () => {
  assert.equal(shipName({ ship: 'The Late Tide', name: 'Ben' }), 'The Late Tide');
  assert.equal(shipName({ name: 'Ben' }), 'Ben’s ship');
  assert.equal(shipName({ name: 'Cards by James' }), 'Cards by James’ ship');
  assert.equal(shipName({ name: 'A OneMate collector' }), 'Unnamed ship');
});
test('graded cards count at their grade, cards without a price are said', () => {
  assert.equal(worth(d, X('a', 't:1', { cond: 'PSA 10' })), 500);
  assert.deepEqual(side(d, [X('a', 't:1', { qty: 3 }), X('b', 't:2'), X('c', 't:3')]), { value: 70, n: 5, unpriced: 1 });
  assert.deepEqual(side(d, [X('a', 't:1', { qty: 3 })], () => 1), { value: 10, n: 1, unpriced: 0 });
});
test('evening up: who adds the cash', () => {
  const s = value => ({ value, unpriced: 0 });
  assert.deepEqual(evenUp(s(50), s(20.4)), { cash: 30 });
  assert.deepEqual(evenUp(s(20), s(50)), { cashWant: 30 });
  assert.equal(evenUp(s(20), s(20.3)), null);
  assert.equal(evenUp({ value: 50, unpriced: 1 }, s(0)), null);
});
test('a trunk keeps its binder’s order', () => {
  const cards = [X('c', 't:3'), X('a', 't:1'), X('b', 't:2')], ids = t => trunkCards(d, t).map(e => e.x.id).join('');
  assert.equal(ids({ cards, sort: 'custom' }), 'cab');
  assert.equal(ids({ cards, sort: 'price' }), 'bac');
  assert.equal(ids({ cards, sort: 'number' }), 'bac');
  assert.equal(ids({ cards }), 'bac');
  assert.equal(wantedIn({ cards }, new Set(['t:1', 't:9'])), 1);
});
test('moving a trunk', () => {
  assert.deepEqual(moved(['a', 'b', 'c'], 'c', -1), ['a', 'c', 'b']);
  assert.deepEqual(moved(['a', 'b'], 'a', -1), ['a', 'b']);
});

// Binders (src/binders.js, src/binderstyle.js): the layered look and its defaults, what survives a save, the cover
// window, missing-card prices for master and one-per-number set binders, and that slots / hidden cards still work.
import test from 'node:test';
import assert from 'node:assert/strict';
import { binderPockets, binderStats, hiddenOf, missingPrice, slotsWithout, themeOf } from '../../src/binders.js';
import { PARTS, THEMES, coverPocket, coverSub, lockedIn, lookOf, partOf, stripLocked, styleOf, withPart } from '../../src/binderstyle.js';
import { BINDER_LOOKS } from '../../src/economy.js';

const card = (k, num, m, g = 'S1') => ({ k, num, m, g, t: 'card', n: num });
const cat = { list: [card('t:1', 'OP01-001', 2), card('t:2', 'OP01-002', 0), card('t:3', 'OP01-002', 10), card('t:4', 'OP01-003', null)], meta: { fx: 1.5 }, byId: { S1: { code: 'OP01' } }, sets: [] };
const data = owned => ({ owned, cat, card: k => cat.list.find(x => x.k === k) || null, unitAt: o => (o.card === 't:1' ? 3 : 5) });

test('a binder saved before looks existed draws exactly as it did', () => {
  for (const b of [{ color: 'oxblood', source: { kind: 'pick' } }, { color: 'red' }, { color: 'nonsense', source: null }, {}]) {
    const t = themeOf(b.color), look = lookOf(b);
    assert.deepEqual(styleOf(b), {});
    for (const k of ['id', 'base', 'foil', 'thread', 'metal', 'kind', 'light']) assert.equal(look[k], t[k], `${b.color}: ${k}`);
    assert.deepEqual(look.backing, { id: 'black', color: '#141514', light: false });
    assert.equal(look.sleeve, 'clear'); assert.equal(look.crest, null); assert.equal(look.sub, ''); assert.equal(look.stitch, 'match');
  }
  assert.equal(themeOf('red').id, 'oxblood', 'colours from before themes still land on a leather');
});

test('style: unknown parts and choices are dropped, each part has a default, defaults are not saved', () => {
  const b = { color: 'navy', source: { kind: 'pick', style: { material: 'canvas', metal: 'gold', stitch: 'purple', junk: 'x', backing: 7 } } };
  assert.deepEqual(styleOf(b), { material: 'canvas', metal: 'gold' });
  assert.equal(partOf(b, 'material'), 'canvas'); assert.equal(partOf({ color: 'navy' }, 'material'), 'navy');
  assert.equal(partOf(b, 'sleeve'), 'clear'); assert.equal(partOf(b, 'backing'), 'black');
  assert.deepEqual(withPart(b, { metal: 'gold' }, 'metal', 'match'), {}, 'back to the default leaves nothing saved');
  assert.deepEqual(withPart(b, {}, 'sleeve', 'holo'), { sleeve: 'holo' });
  const look = lookOf(b);
  assert.equal(look.id, 'canvas'); assert.equal(look.metal, 'gold'); assert.notEqual(look.foil, lookOf({ ...b, source: { style: { material: 'canvas' } } }).foil, 'the foil follows the metal');
  assert.equal(lookOf({ source: { style: { stitch: 'none' } } }).thread, null, 'stitchless has no thread');
  assert.equal(lookOf({ source: { style: { backing: 'cream' } } }).backing.light, true);
  // the row that is saved keeps style inside source, untouched
  const source = { ...b.source, stack: false };
  assert.deepEqual(JSON.parse(JSON.stringify(source)).style, b.source.style);
});

test('locked looks: found, priced by a real shop item, and taken off like the database does', () => {
  const style = { material: 'parchment', metal: 'brass', stitch: 'gold', sleeve: 'holo' };
  assert.deepEqual(lockedIn(style, new Set()).map(x => x.shop), ['bm_parchment', 'bs_gold', 'bv_holo']);
  assert.deepEqual(lockedIn(style, new Set(['bs_gold'])).map(x => x.shop), ['bm_parchment', 'bv_holo']);
  assert.deepEqual(stripLocked(style, new Set(['bs_gold'])), { metal: 'brass', stitch: 'gold' });
  assert.deepEqual(stripLocked(style, new Set(['bm_parchment', 'bs_gold', 'bv_holo'])), style);
  // every shop choice has a shop item with the matching slot and value, and every binder shop item has a choice
  const items = new Map(BINDER_LOOKS.map(x => [x.id, x]));
  let n = 0;
  for (const [part, list] of Object.entries(PARTS)) for (const ch of list) if (ch.shop) {
    const it = items.get(ch.shop); n++;
    assert.ok(it, `${ch.shop} is in the shop`); assert.equal(it.slot, 'b_' + part); assert.equal(it.val, ch.id);
  }
  assert.equal(n, BINDER_LOOKS.length);
  for (const t of THEMES) assert.ok(!PARTS.material.find(x => x.id === t.id).shop, `${t.id} stays free`);
});

test('cover window: the picked card, else the first you have; none for an emblem cover; a short sub line', () => {
  const pockets = [null, { key: 'k:t:9', have: false }, { key: 'o:a', have: true }, { key: 'o:b', have: true }, { key: 'o:b#1', copyOf: 'o:b', have: true }];
  assert.equal(coverPocket({ source: {} }, pockets).pocket.key, 'o:a');
  assert.equal(coverPocket({ source: { coverCard: 'o:b' } }, pockets).pocket.key, 'o:b');
  assert.equal(coverPocket({ source: { coverCard: 'o:gone' } }, pockets).pocket.key, 'o:a', 'a card that left the binder falls back');
  assert.deepEqual(coverPocket({ source: { coverCard: 'none' } }, pockets), { none: true, pocket: null });
  assert.equal(coverPocket({}, []).pocket, null);
  assert.equal(coverSub({ source: { sub: '  OP-13 Master  ' } }), 'OP-13 Master');
  assert.equal(coverSub({ source: { sub: 'x'.repeat(60) } }).length, 24);
});

test('missing cards cost the same in master and one-per-number set binders, and count in missingCost', () => {
  assert.equal(missingPrice({ m: 2 }, { cat }), 3);
  assert.equal(missingPrice({ m: null }, { cat }), 0); assert.equal(missingPrice({ m: 2 }, {}), 3, 'the fallback rate is 1.5');
  const d = data([{ id: 'a', card: 't:1', num: 'OP01-001', status: 'owned', qty: 1 }]);
  const master = binderPockets(d, { source: { kind: 'set', set: 'S1', master: true }, sort: 'number', slots: [] });
  const each = binderPockets(d, { source: { kind: 'set', set: 'S1', master: false }, sort: 'number', slots: [] });
  const price = (list, k) => list.find(p => p.key === k).price;
  assert.equal(price(master, 'k:t:3'), 15); assert.equal(price(master, 'k:t:2'), 0); assert.equal(price(master, 'k:t:4'), 0);
  assert.equal(price(each, 'k:t:3'), 15, 'one per number: the cheapest priced version, at the same sum');
  assert.equal(price(each, 'k:t:3'), price(master, 'k:t:3'));
  assert.equal(binderStats(master, d).missingCost, 15); assert.equal(binderStats(each, d).missingCost, 15);
  assert.equal(binderStats(master, d).value, 3, 'the card you have counts at its own price');
});

test('slots, hidden cards and copies still work with a styled binder', () => {
  const d = data([{ id: 'a', card: 't:1', num: 'OP01-001', status: 'owned', qty: 2 }, { id: 'b', card: 't:3', num: 'OP01-002', status: 'owned', qty: 1 }]);
  const b = { source: { kind: 'pick', style: { material: 'canvas' }, coverCard: 'o:b', sub: 'Trade' }, sort: 'number', slots: ['o:b', null, 'o:a', 'x:o:zz'] };
  assert.deepEqual(binderPockets(d, b).map(p => (p ? p.key : null)), ['o:b', null, 'o:a', 'o:a#1']);
  assert.deepEqual(binderPockets(d, b, { stack: true }).map(p => (p ? p.key : null)), ['o:b', null, 'o:a']);
  assert.deepEqual(hiddenOf(b), ['x:o:zz']);
  assert.deepEqual(slotsWithout(b, 'o:a'), ['o:b', null, 'x:o:zz']);
  assert.deepEqual(slotsWithout({ ...b, source: { kind: 'group', group: 'G' } }, 'o:a'), ['o:b', null, 'x:o:zz', 'x:o:a']);
});

// ---- 16 Dec 2026 audit fixes ----
test('a set binder has one pocket per card, however many copies you own', () => {
  const d = data([{ id: 'a', card: 't:1', qty: 3 }]);
  for (const master of [false, true]) {
    const p = binderPockets(d, { source: { kind: 'set', set: 'S1', master }, sort: 'number', slots: [] });
    const st = binderStats(p, d);
    assert.equal(st.have, 1); assert.equal(st.total, master ? 4 : 3);
    assert.equal(st.value, 9);                       // three copies at 3 each
  }
});
test('a raw and a graded copy of one card share a set pocket and both count', () => {
  const d = data([{ id: 'a', card: 't:1', qty: 2, cond: 'Raw' }, { id: 'z', card: 't:1', qty: 1, cond: 'PSA 10' }]);
  const p = binderPockets(d, { source: { kind: 'set', set: 'S1', master: true }, sort: 'number', slots: [] });
  assert.equal(p[0].own.qty, 3); assert.deepEqual(p[0].keys.sort(), ['o:a', 'o:z']);
  assert.equal(binderStats(p, d).value, 9);
});
test('cards missing a price are counted, not silently left out of the cost to finish', () => {
  const st = binderStats(binderPockets(data([]), { source: { kind: 'set', set: 'S1', master: true }, sort: 'number', slots: [] }), data([]));
  assert.equal(st.unpriced, 2);
});
test('a sold card leaves its pocket empty, so the cards after it stay where they are', () => {
  const owned = [{ id: 'a', card: 't:1' }, { id: 'b', card: 't:2', status: 'sold' }, { id: 'c', card: 't:3' }];
  const p = binderPockets(data(owned), { source: { kind: 'pick' }, sort: 'number', slots: ['o:a', 'o:b', 'o:c'] });
  assert.deepEqual(p.map(x => (x ? x.key : null)), ['o:a', null, 'o:c']);
  // a pocket at the end just goes; and nothing is blanked while the collection hasn't loaded
  assert.equal(binderPockets(data(owned), { source: { kind: 'pick' }, sort: 'number', slots: ['o:a', 'o:b'] }).length, 1);
  assert.equal(binderPockets(data([]), { source: { kind: 'pick' }, sort: 'number', slots: ['o:a', 'o:b'] }).length, 0);
});

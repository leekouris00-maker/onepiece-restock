// One price wherever a card is listed or added up (src/shown.js, 3 Jan 2027).
import test from 'node:test';
import assert from 'node:assert/strict';
import { isEstimate, isFirm, priceOf, shownBefore, wellPriced, withShown } from '../../src/shown.js';
import { setProgress } from '../../src/sets.js';
import { cardsFor, deckRows, playableOf } from '../../src/game.js';

const C = (k, m, o = {}) => ({ k, t: 'card', num: k.slice(2), n: k, m, h: [], g: 1, r: 'C', ...o });
const make = l => ({ list: l, byKey: Object.fromEntries(l.map(x => [x.k, x])), sets: {} });
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

test('no price file: the same catalogue, and every price is the US price it was', () => {
  const cat = make([C('t:1', 10), C('t:2', null)]);
  assert.equal(withShown(cat, null), cat);
  assert.equal(priceOf(cat.byKey['t:1']), 10);
  assert.equal(priceOf(cat.byKey['t:2']), null);
  assert.equal(priceOf(null), null);
  assert.equal(priceOf(undefined), null);
});

test('the OneMate price is added beside the US price, never over it, and the old catalogue is untouched', () => {
  const cat = make([C('t:1', 10)]), out = withShown(cat, { 't:1': [7, 1, 12] });
  const x = out.byKey['t:1'];
  assert.equal(x.m, 10); assert.equal(priceOf(x), 7); assert.equal(x.pn, 12);
  assert.ok(isFirm(x) && !isEstimate(x));
  assert.equal(out.list[0], x);                       // the list and the look-up hand out the same card
  assert.equal(cat.byKey['t:1'].p, undefined);
});

test('only cards whose own page leads with it: not sealed, Japanese, own cards, extras, or one on hold', () => {
  const l = [C('t:1', 10, { t: 'sealed' }), C('j:2', 10, { jp: true }), C('m:3', null, { mine: true }), C('t:x-4', 10, { x: true }), C('t:5', 10)];
  const out = withShown(make(l), Object.fromEntries(l.map(x => [x.k, [3, 1, 9]])), k => k === 't:5');
  for (const x of out.list) { assert.equal(x.p, undefined, x.k); assert.equal(priceOf(x), x.m); }
});

test('sales that disagree: no OneMate price, back to the US price, and marked so those sales are not used either', () => {
  const x = withShown(make([C('t:1', 10)]), { 't:1': [null, 6, 8] }).byKey['t:1'];
  assert.equal(priceOf(x), 10); assert.equal(x.mixed, true); assert.equal(isFirm(x), false);
});

test('a card TCGplayer has no price for still gets one', () => {
  assert.equal(priceOf(withShown(make([C('t:1', null)]), { 't:1': [4, 3, 5] }).byKey['t:1']), 4);
});

test('ratings: moderate or better is firm; low, too few sales and guides are not', () => {
  const r = i => withShown(make([C('t:1', 10)]), { 't:1': [5, i, 3] }).byKey['t:1'];
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(i => [isFirm(r(i)), isEstimate(r(i))]), [[true, false], [true, false], [true, false], [false, false], [false, true], [false, true]]);
});

test('what it was worth before: moved by its own sales, else by the US price, else unknown', () => {
  const sold = { ...C('t:1', 10), p: 8, pc: 1 }, est = { ...C('t:1', 10), p: 8, pc: 5 };
  near(shownBefore(sold, { soldNow: 20, soldBefore: 10, usBefore: 10 }), 4);
  near(shownBefore(sold, { soldNow: 20, soldBefore: null, usBefore: 5 }), 4);
  near(shownBefore(est, { soldNow: 20, soldBefore: 10, usBefore: 20 }), 16);          // an estimate doesn't follow sales it wasn't built on
  assert.equal(shownBefore(sold, {}), null);
  assert.equal(shownBefore(C('t:1', 10), { usBefore: 5 }), null);
});

test('share of a collection on firm prices', () => {
  const firm = { p: 5, pc: 1 }, low = { p: 5, pc: 3 };
  assert.deepEqual(wellPriced([{ a: 75, card: firm, src: 'OneMate price' }, { a: 25, card: low, src: 'OneMate price' }]), { pct: 75, n: 1, left: 1 });
  assert.equal(wellPriced([{ a: 50, card: firm, src: 'your estimate' }]), null);       // their own figure isn't ours to rate
  assert.equal(wellPriced([]), null);
});

test('decks and sets: the cheapest version and the sums use the same figure', () => {
  const a = C('t:1', 10, { num: 'OP01-001' }), b = C('t:2', 12, { num: 'OP01-001' });
  const mk = items => { const c0 = withShown(make([a, b]), items), cat = { ...c0, byId: {}, inSet: () => c0.list }, byNum = new Map([['OP01-001', cat.list]]); return { cat, byNum, card: k => cat.byKey[k], owned: [], favs: [] }; };
  const members = mk(null), testers = mk({ 't:1': [11, 1, 9], 't:2': [6, 1, 9] });
  assert.equal(playableOf(members, 'OP01-001').k, 't:1');
  assert.equal(playableOf(testers, 'OP01-001').k, 't:2');
  assert.equal(cardsFor(testers, 'OP01-001')[0].k, 't:1');
  assert.equal(deckRows(members, { cards: [['OP01-001', 4]] }).rows[0].each, 10);
  assert.equal(deckRows(testers, { cards: [['OP01-001', 4]] }).rows[0].each, 6);
  const cost = d => { const r = setProgress(d, 1, true); return Object.values(r).filter(v => typeof v === 'number'); };
  assert.ok(cost(members).includes(22), 'members: 10 + 12'); assert.ok(cost(testers).includes(17), 'testers: 11 + 6');
});

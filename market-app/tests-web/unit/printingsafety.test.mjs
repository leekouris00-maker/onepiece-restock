// src/printingSafety.js (20 Dec 2026): when a picture may name a printing, and which eBay sold entries may be shown.
// The patch's own cases are in tests/printing-safety.mjs (repo root); these are the edges found while integrating it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { displayableSale, saleSummary, selectSale, uniquePicture } from '../../src/printingSafety.js';

const keys = n => Array.from({ length: n }, (_, i) => 't:' + (i + 1));
test('a picture names a printing only when every candidate was compared', () => {
  const hit = { status: 'match', k: 't:1', group: ['t:1'], drawing: ['t:1'], compared: 3 };
  assert.equal(uniquePicture(hit, keys(3)), 't:1');
  assert.equal(uniquePicture({ ...hit, compared: 2 }, keys(3)), null);                    // one picture didn't load
  assert.equal(uniquePicture({ ...hit, compared: 24 }, keys(25)), null);                  // more printings than the matcher takes (24)
  assert.equal(uniquePicture({ ...hit, compared: 0, status: 'off' }, keys(3)), null);     // no matching here (the iPhone app)
  assert.equal(uniquePicture({ ...hit, status: 'unsure' }, keys(3)), null);
  assert.equal(uniquePicture(hit, [{ k: 't:1' }, { k: 't:2' }, { k: 't:3' }]), 't:1');    // cards or keys
  assert.equal(uniquePicture({ ...hit, k: 't:9', group: ['t:9'], drawing: ['t:9'] }, keys(3)), null);      // not one of the candidates
});
test('one drawing shared by several printings is not a match unless a stamp or the colours settle it clearly', () => {
  const shared = { status: 'match', k: 't:1', group: ['t:1'], drawing: ['t:1', 't:2'], compared: 2 };
  assert.equal(uniquePicture(shared, keys(2)), null);
  assert.equal(uniquePicture({ ...shared, by: 'part', sure: 1.49 }, keys(2)), null);
  assert.equal(uniquePicture({ ...shared, by: 'part', sure: 1.5 }, keys(2)), 't:1');
  assert.equal(uniquePicture({ ...shared, by: 'drawing', sure: 9 }, keys(2)), null);
});
test('DON!! and special cards: only sales looked up with their own check are shown', () => {
  const sale = { v: 3, median: 20, count: 6, sales: [{ price: 20 }] };
  assert.equal(displayableSale({ k: 't:1', t: 'don' }, { ...sale, v: 2, dc: 1 }), null);      // cleaned once, not looked up again yet
  assert.equal(displayableSale({ k: 't:1', t: 'don' }, { ...sale, dc: 1 }), null);
  const v2 = { ...sale, v: 2 };
  assert.equal(displayableSale({ k: 't:1', t: 'card' }, v2), v2);                             // an ordinary card's checked sales are shown as before
  assert.equal(displayableSale({ k: 't:1', t: 'card' }, { ...sale, v: 1 }), null);
  assert.equal(displayableSale(undefined, sale), null);                                       // not in the catalogue (or it hasn't loaded)
  const nike = { k: 't:x-nike-ope-en', t: 'don', x: true };
  assert.equal(displayableSale(nike, { ...sale, v: 2 }), null);                               // looked up before the Nike title check
  assert.equal(displayableSale(nike, { ...sale, v: 2, dc: 1 }), null);                        // cleaned, not looked up again yet
  assert.equal(displayableSale(nike, sale), sale);                                            // looked up with it (ebay_comps.py EXTRA_CHECK)
  assert.ok(displayableSale({ k: 't:x-promo', t: 'card', x: true }, { ...sale, v: 2, exactPrinting: 't:x-promo' }));      // or a source that names the exact card
  assert.ok(displayableSale(nike, { v: 3, none: true }));                                     // "looked up, nothing found" may still be said
});
test('a set file’s entry is only used for the card it was loaded for', () => {
  const a = { k: 'j:A', jp: true }, sale = { v: 3, median: 9, count: 4, sales: [{ price: 9 }] };
  assert.equal(selectSale(a, null, { key: 'j:B', entry: sale }), null);
  assert.equal(selectSale(a, null, { key: 'j:A', entry: sale }), sale);
  assert.equal(selectSale(a, { v: 3, none: true }, { key: 'j:A', entry: sale }), sale);
  assert.equal(saleSummary({ check: true, source_key: 'ja|A|sp', v: 3, count: 4, median: 9 }), false);      // under 5 sales: no summary
});

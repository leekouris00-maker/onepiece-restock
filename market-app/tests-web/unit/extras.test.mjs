// src/extras.js (1 Jan 2027): hand-added cards with a number, and their retirement once the official lists catch up.
import test from 'node:test';
import assert from 'node:assert/strict';
import { current, extraCard, jpHand, listed } from '../../src/extras.js';

// market_catalog.json rows of hand-added cards: [id, set, '', name, rarity, kind, null, null, [], lang, now, number]
const row = r => { const [id, g, num, n, rr, t, , , , lang, now, xnum] = r; return extraCard(id, g, num, n, rr, t, lang, now, xnum); };

test('the number comes from the last field, the language from the tenth', () => {
  const c = row(['x-p163-ja', 'x-new', '', 'Dracule Mihawk (Japan event promo) (Japanese)', 'PR', 'card', null, null, [], 'JP', '', 'P-163']);
  assert.equal(c.k, 't:x-p163-ja'); assert.equal(c.num, 'P-163'); assert.equal(c.lang, 'JP'); assert.equal(c.x, true);
  assert.equal(c.m, null); assert.equal('gone' in c, false);
});

test('an older catalogue file (no extra fields) still reads', () => {
  const c = row(['x-nike-gomu-en', 'x-nike', '', 'Gomu Gomu DON!! (Nike x One Piece) (English)', 'DON', 'don', null, null, [], 'EN']);
  assert.equal(c.num, ''); assert.equal(c.lang, 'EN'); assert.equal('gone' in c, false);
  assert.equal(row(['x-a', 'x-nike', '', 'A', '', 'don', null, null, []]).lang, 'EN');
});

test('a retired card leaves the lists but is still found by its key, as the official card', () => {
  const old = row(['x-p163-en', 'x-new', '', 'Dracule Mihawk (Pirates Party 2027 Vol. 1)', 'PR', 'card', null, null, [], 'EN', 't:730000', 'P-163']);
  const ja = row(['x-p163-ja', 'x-new', '', 'Dracule Mihawk (Japan event promo) (Japanese)', 'PR', 'card', null, null, [], 'JP', '', 'P-163']);
  const real = { k: 't:730000', num: 'P-163', n: 'Dracule Mihawk (Pirates Party 2027 Vol. 1)', m: 9 };
  const all = [real, old, ja];
  assert.deepEqual(listed(all).map(x => x.k), ['t:730000', 't:x-p163-ja']);
  const byKey = Object.fromEntries(all.map(x => [x.k, x]));
  assert.equal(current(byKey['t:x-p163-en'], byKey), real);          // valued and opened as the official card
  assert.equal(current(ja, byKey), ja);
  assert.equal(current(old, {}), old);                               // the official card isn't loaded: the card itself
  assert.equal(current(null, byKey), null);
});

test('a Japanese hand-added copy is not an English print for deck prices', () => {
  assert.equal(jpHand({ x: true, lang: 'JP' }), true);
  assert.equal(jpHand({ x: true, lang: 'EN' }), false);
  assert.equal(jpHand({ jp: true, lang: 'JP' }), false);             // a card from Bandai's list is handled as Japanese already
  assert.equal(jpHand(null), false);
});

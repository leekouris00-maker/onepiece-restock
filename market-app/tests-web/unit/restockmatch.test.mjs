// The Restocks board: which product a shop's listing is. Titles are real ones the bot sent on 2 Jan 2027.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { againstMarket, checkedWords, restockProduct } from '../../src/restockmatch.js';

const cat = JSON.parse(readFileSync(new URL('../../../market_catalog.json', import.meta.url)));
const code = Object.fromEntries(cat.sets.map(s => [String(s.id), s.code]));
const sealed = cat.cards.filter(c => c[5] === 'sealed').map(c => ({ k: 't:' + c[0], g: String(c[1]), n: c[3], m: c[6] }));
const name = t => restockProduct(t, sealed, x => code[x.g])?.n ?? null;

test('real shop titles find their product', () => {
  for (const [t, want] of [
    ['One Piece Booster Box OP-18 : The Dominance of God (Limit 2 per customer)', 'The Dominance of God Booster Box'],
    ['ONE PIECE TCG: The Azure Seas Seven - Booster Box [OP-14]', "The Azure Sea's Seven Booster Box"],
    ['ONE PIECE TCG: The Dominance of God - Booster Box Case [OP-18]', 'The Dominance of God Booster Box Case'],
    ['One Piece Card Game: Booster Display – The World\'s Strongest Warriors [OP-17]', "The World's Strongest Warriors Booster Box"],
    ['Bandai One Piece Card Game Awakening of the New Era OP-05 Booster Box', 'Awakening of the New Era - Booster Box'],
    ['One Piece Card Game: Starter Deck [ST-38] Baroque Works', 'Starter Deck 38: Baroque Works'],
    ['ONE PIECE TCG: The Three Brothers - Ultra Deck [ST-13]', 'Ultra Deck: The Three Brothers'],
    ['ONE PIECE TCG: The Dominance of God - Double Pack [DP-13]', 'Double Pack Set Vol. 13'],
    ['ONE PIECE TCG: The Dominance of God - Double Pack Display [DP-13]', 'Double Pack Set Vol. 13 Display'],
    ['One Piece Card Game: Illustration Box Vol.9 (IB-09) - English Sealed', 'One Piece Card Game Illustration Box Vol. 9'],
    ['One Piece Card Game: EB-03 Extra Booster Heroines Edition Booster Box', 'Extra Booster: One Piece Heroines Edition Box'],
    ['OP-17 Booster Pack', "The World's Strongest Warriors Booster Pack"],
  ]) assert.equal(name(t), want, t);
});

test('anything unsure is left alone', () => {
  for (const t of [
    'JAPANESE One Piece Card Game [OP-18] The Dominance of God Booster Box',
    'One Piece Card Game - The Best Vol.2 PRB-02 Booster Box - Japanese',
    'Romance Dawn OP-01 Booster Box',                                                 // two printings, two prices
    'One Piece OP-14 / EB-04 Booster Box', 'One Piece Card Game Booster Box', 'OP-17 Booster Box x 3', 'OP-17 Playmat', '',
  ]) assert.equal(name(t), null, t);
});

test('the comparison is left out when it is small or not believable', () => {
  assert.equal(againstMarket(300, 200), 50);
  assert.equal(againstMarket(180, 200), -10);
  assert.equal(againstMarket(201, 200), null);
  assert.equal(againstMarket(39.99, 149), null);      // one deck called a "display"
  assert.equal(againstMarket(900, 200), null);
  assert.equal(againstMarket(0, 200), null);
});

test('when it was last checked', () => {
  const now = Date.parse('2027-01-02T05:00:00Z');
  assert.equal(checkedWords('2027-01-02T04:54:00Z', now), 'In stock 6 min ago');
  assert.equal(checkedWords('2027-01-02T04:59:40Z', now), 'In stock, checked just now');
  assert.equal(checkedWords('2027-01-02T02:00:00Z', now), 'In stock 3 h ago');
  assert.equal(checkedWords(null, now), 'Was in stock when found');
  assert.equal(checkedWords('2027-01-02T04:54:00Z', now, true), 'Open to pre-order 6 min ago');
});

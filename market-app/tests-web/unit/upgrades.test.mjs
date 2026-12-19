// Possible upgrades for the active deck (src/upgrades.js): which cards the leader's published lists run that yours
// doesn't, and which of yours each could replace.
import test from 'node:test';
import assert from 'node:assert/strict';
import { deckUpgrades, UP_MAX } from '../../src/upgrades.js';

const L = 'OP17-039';
// 10 lists for the leader. A1-A9: in every list. NEW: in 8. FLEX: in 4. TECH: in 2. OLD: in 1.
const prof = (lists = 10, extra = []) => ({ id: L, name: 'Rocks.D.Xebec', lists, share: 0.2,
  cards: [...['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'A9'].map(n => [n, lists, 4]), ['NEW', 8, 3.5], ['FLEX', 4, 2], ['TECH', 2, 2], ['OLD', 1, 2], ...extra] });
const meta = (p = prof(), more = {}) => ({ profile_days: 56, profiles: [p], decks: [], rising: [], ...more });
const full = rest => [[L, 1], ...['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'A9'].map(n => [n, 4]), ...rest];   // 37 + rest

test('a card most lists run that you don\'t, in place of the one of yours they run least', () => {
  const r = deckUpgrades(meta(), full([['FLEX', 4], ['TECH', 4], ['OLD', 4], ['HOME', 2]]), L);   // 51
  assert.equal(r.status, 'ok'); assert.equal(r.short, 0);
  assert.deepEqual(r.leader, { id: L, name: 'Rocks.D.Xebec', lists: 10 });
  assert.equal(r.ups.length, 1);
  const u = r.ups[0];
  assert.equal(u.num, 'NEW'); assert.equal(u.inLists, 8); assert.equal(u.share, 0.8); assert.equal(u.copies, 3.5);
  assert.deepEqual(u.out, { num: 'HOME', n: 2, inLists: 0, share: 0, banned: false });   // in none of the lists, before OLD (1) and TECH (2)
  assert.deepEqual(r.core, { have: 9, all: 10 });
});

test('nothing to flag when you already run it, or when nothing of yours is far enough behind', () => {
  assert.equal(deckUpgrades(meta(), full([['NEW', 4], ['FLEX', 4], ['TECH', 4], ['OLD', 2]]), L).ups.length, 0);
  // yours are all in 40%+ of lists: no swap is suggested
  const p = prof(10, [['B1', 5, 4], ['B2', 5, 4], ['B3', 6, 2]]);
  assert.equal(deckUpgrades(meta(p), full([['FLEX', 4], ['B1', 4], ['B2', 4], ['B3', 2]]), L).ups.length, 0);
});

test('the pair comes from the lists that play the new card', () => {
  // OLD is in fewer lists overall, but every list with NEW also plays OLD and none plays TECH: TECH is the one to drop
  const dk = cs => ({ key: L, leader: 'Rocks.D.Xebec', cards: [[L, 1], ...cs.map(n => [n, 4])] });
  const m = meta(prof(), { decks: [dk(['NEW', 'OLD']), dk(['NEW', 'OLD']), dk(['NEW', 'OLD']), dk(['TECH']), { key: 'OTHER', leader: 'Buggy', cards: [['NEW', 4], ['TECH', 4]] }] });
  const r = deckUpgrades(m, full([['FLEX', 4], ['TECH', 4], ['OLD', 4], ['A1', 2]]), L);
  assert.equal(r.ups[0].out.num, 'TECH');
  // with fewer than 3 such lists, it falls back to the card in the fewest lists
  const few = meta(prof(), { decks: [dk(['NEW', 'OLD']), dk(['NEW', 'OLD'])] });
  assert.equal(deckUpgrades(few, full([['FLEX', 4], ['TECH', 4], ['OLD', 4], ['A1', 2]]), L).ups[0].out.num, 'OLD');
});

test('each of your cards is offered up once; several upgrades, most played first', () => {
  const p = prof(10, [['NEW2', 6, 4], ['NEW3', 5, 2]]);
  const r = deckUpgrades(meta(p, { rising: [{ num: 'new2' }] }), full([['TECH', 4], ['OLD', 4], ['HOME', 4], ['FLEX', 2]]), L);
  assert.deepEqual(r.ups.map(u => u.num), ['NEW', 'NEW2', 'NEW3']);
  assert.deepEqual(r.ups.map(u => u.out.num), ['HOME', 'OLD', 'TECH']);
  assert.deepEqual(r.ups.map(u => u.rising), [false, true, false]);
  assert.ok(UP_MAX >= 3);
});

test('a short deck has room: the card is suggested with nothing to take out', () => {
  const r = deckUpgrades(meta(), full([['FLEX', 4], ['A1', 0]]), L);   // 41 cards, nothing of yours is rare
  assert.equal(r.short, 10); assert.equal(r.ups.length, 1); assert.equal(r.ups[0].num, 'NEW'); assert.equal(r.ups[0].out, null);
});

test('banned cards: never suggested, and yours goes first', () => {
  const banned = n => n === 'NEW' || n === 'A9';
  const p = prof(10, [['NEW2', 6, 4]]);
  const r = deckUpgrades(meta(p), full([['FLEX', 4], ['TECH', 4], ['OLD', 4], ['HOME', 2]]), L, banned);
  assert.deepEqual(r.ups.map(u => u.num), ['NEW2']);
  assert.equal(r.ups[0].out.num, 'A9'); assert.equal(r.ups[0].out.banned, true);
});

test('not enough to go on', () => {
  assert.equal(deckUpgrades(meta(), full([]), '').status, 'noleader');
  assert.equal(deckUpgrades(meta(), full([]), 'ST01-001').status, 'nolists');
  assert.equal(deckUpgrades(null, full([]), L).status, 'nolists');
  const few = deckUpgrades(meta(prof(4)), full([['HOME', 14]]), L);
  assert.equal(few.status, 'few'); assert.equal(few.leader.lists, 4); assert.equal(few.ups.length, 0);
});

test('card numbers match whatever their case, and the leader is never a card to swap', () => {
  const r = deckUpgrades(meta(), [[L.toLowerCase(), 1], ...full([['flex', 4], ['tech', 4], ['old', 4], ['home', 2]]).slice(1)], L.toLowerCase());
  assert.equal(r.ups[0].num, 'NEW'); assert.equal(r.ups[0].out.num, 'HOME');
});

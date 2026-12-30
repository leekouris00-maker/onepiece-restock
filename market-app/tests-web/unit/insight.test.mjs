// 30 Dec 2026: the sums behind each page's opening sentence (src/insight.js).
import test from 'node:test';
import assert from 'node:assert/strict';
process.env.TZ = 'Australia/Melbourne';
const I = await import('../../src/insight.js');

test('a card name splits into who it is and which version', () => {
  assert.deepEqual(I.nameParts('Rebecca (October Championship 2024 Online Regional)'), ['Rebecca', 'October Championship 2024 Online Regional']);
  assert.deepEqual(I.nameParts('Crocodile - OP14-120 (CS26-27 Regionals)'), ['Crocodile', 'CS26-27 Regionals']);
  assert.deepEqual(I.nameParts('Trafalgar Law (Alternate Art) (Manga)'), ['Trafalgar Law', 'Alternate Art · Manga']);
  assert.deepEqual(I.nameParts('Mr.3(Galdino) (Alternate Art)'), ['Mr.3(Galdino)', 'Alternate Art']);
  assert.deepEqual(I.nameParts('Eustass"Captain"Kid (OP05-074) (001)'), ['Eustass"Captain"Kid', '']);
  assert.deepEqual(I.nameParts('Sanji - OP06-119 (Manga)'), ['Sanji', 'Manga']);
  assert.deepEqual(I.nameParts('O-Robi'), ['O-Robi', '']); assert.deepEqual(I.nameParts(''), ['', '']);
});
test('event countdown runs on the reader’s own day', () => {
  const now = new Date('2026-12-30T16:00:00+11:00');
  assert.equal(I.endsText('2026-12-31', now), 'Ends tomorrow'); assert.equal(I.endsText('2026-12-30', now), 'Last day today');
  assert.equal(I.endsText('2027-01-10', now), '11 days left'); assert.equal(I.endsText('2027-02-20', now), null); assert.equal(I.endsText('2026-12-29', now), 'Finished');
  assert.equal(I.forEveryone({ prizes: [{ who: 'Everyone', what: 'Tournament Pack 2026 Vol. 4 (1 card, 4 types)' }] }), 'Tournament Pack 2026 Vol. 4');
  assert.equal(I.forEveryone({ prizes: [{ who: 'Winner', what: 'x' }] }), '');
});
test('promos you own: copies counted, sold ones not', () => {
  const p = [{ k: 'a', m: 10 }, { k: 'b', m: 100 }];
  const r = I.promosOwned({ owned: [{ card: 'a', qty: 2 }, { card: 'b', qty: 1 }, { card: 'b', qty: 1, status: 'sold' }, { card: 'z' }] }, p);
  assert.equal(r.n, 3); assert.equal(r.usd, 120); assert.equal(r.top.k, 'b');
});
test('eBay against the TCGplayer price needs 3 sales and a real gap', () => {
  const cp = (median, count) => ({ median, count });
  assert.deepEqual(I.soldGap(100, cp(63, 4)), { pct: 37, under: true, at: 63, n: 4 });
  assert.equal(I.soldGap(100, cp(63, 2)), null); assert.equal(I.soldGap(100, cp(95, 9)), null);
  assert.equal(I.soldGap(100, cp(10, 9)), null); assert.equal(I.soldGap(100, { none: true }), null);
  assert.equal(I.soldGap(100, cp(150, 5)).under, false);
});
test('a deal is measured on real sales first, and says when it is dearer', () => {
  assert.equal(I.dealEvidence({ pct: 19, ref: 40, ref_kind: 'tcgplayer', tr: { s: 66, n: 55, u: 51 } }).pct, 51);
  assert.equal(I.dealEvidence({ pct: 19, ref: 40, ref_kind: 'tcgplayer', tr: { s: 30, n: 5, u: -8 } }).pct, -8);
  assert.equal(I.dealEvidence({ pct: 19, ref: 40, ref_kind: 'tcgplayer', tr: { s: 66, n: 2, u: 51 } }).by, 'tcgplayer');
  assert.equal(I.dealEvidence({ pct: 46, ref: 55, ref_kind: 'tcgplayer', tr: { s: 82, n: 9, u: 60, w: ['cheap'] } }).pct, 46);
});
test('watchlist deals match the exact card, never an unsure photo', () => {
  const d = { favs: [{ card: 't:1' }] };
  const l = [{ card: 't:1' }, { card: null, pcheck: { v: 'match', k: 't:1' } }, { card: null, pcheck: { v: 'unsure', k: 't:1' } }, { card: 't:2' }];
  assert.equal(I.watchedDeals(d, l).length, 2);
});
const L = { L1: { k: 't:L1', num: 'OP01-001', r: 'L', t: 'card', m: 1 }, A: { k: 't:A', num: 'OP01-002', t: 'card', m: 10 }, B: { k: 't:B', num: 'OP01-003', t: 'card', m: null } };
const world = owned => ({ owned, card: k => Object.values(L).find(x => x.k === k), byNum: new Map(Object.values(L).map(x => [x.num, [x]])) });
const meta = { min_players: 16, leaders: [{ name: 'Kid', share: 0.2, prev: 0.1 }], decks: [
  { id: '1', leader: 'Kid', place: 1, players: 87, top: true, cards: [['OP01-001', 1], ['OP01-002', 4]] },
  { id: '2', leader: 'Kid', place: 3, players: 87, top: true, cards: [['OP01-001', 1], ['OP01-003', 4]] },
  { id: '3', leader: 'Low', place: 9, players: 20, top: false, cards: [['OP01-001', 1]] }] };
test('decks: one row a leader, and a list with an unpriced card is never “cheapest”', () => {
  const rows = I.leaderRows(world([]), meta);
  assert.equal(rows.length, 1); assert.equal(rows[0].lists, 2); assert.equal(rows[0].wins, 1); assert.equal(rows[0].cheap.total, 41);
  assert.equal(I.deckLead(rows).kind, 'cheap');
});
test('decks: the one you’re closest to finishing leads, with what’s left to buy', () => {
  const lead = I.deckLead(I.leaderRows(world([{ card: 't:L1', qty: 1 }, { card: 't:A', qty: 2 }]), meta));
  assert.equal(lead.kind, 'near'); assert.equal(lead.have, 3); assert.equal(lead.finish, 20);
  assert.equal(I.deckLead(I.leaderRows(world([{ card: 't:L1', qty: 1 }, { card: 't:A', qty: 4 }]), meta)).kind, 'have');
  assert.equal(I.deckLead([]), null);
});
test('what Pro would show: only counts that exist', () => {
  const w = { highs: [], nearAll: [{ now: 50, o: { card: 't:A' } }], rows: [{ unit: 12, now: 12, then: 9, o: { card: 't:A' } }, { unit: 3, now: 3, then: 1, o: {} }] };
  const r = I.proNow({ cat: null }, w, null, null, new Set());
  assert.deepEqual(r.map(x => [x.id, x.n]), [['high', 1], ['jump', 1]]);
  assert.deepEqual(I.proNow({ cat: null }, { rows: [] }, null, null, new Set()), []);
});

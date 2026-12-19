// Possible upgrades for your active deck (19 Dec 2026): Market › Meta → Your deck.
// Compares your list with what the published decklists for the same leader run (meta.json "profiles", pooled over the
// last 8 weeks of the format; meta_radar.py) and pairs each card they run that you don't with the card of yours they
// run least. No app imports here, so the rules can be tested without a browser (tests-web/unit/upgrades.test.mjs).
//
// The rules:
// - Needs UP_MIN_LISTS published lists for your leader; fewer is not enough to call anything "usual".
// - A card to try: in UP_IN (half) or more of those lists, and not in your deck at all. Banned cards are left out.
// - A card it could replace: one of yours in under UP_OUT (30%) of those lists, and at least UP_GAP (25 points)
//   behind the card coming in. A banned card in your deck always counts as replaceable.
// - Which of yours goes with which: among the recent lists that play the new card, the card of yours they play
//   least (needs UP_PAIR_MIN such lists; otherwise the one in the fewest lists overall). Each of yours is used once.
// - A deck short of 51 cards has room, so a card can be suggested with nothing to take out.
export const UP_MIN_LISTS = 5, UP_IN = 0.5, UP_OUT = 0.3, UP_GAP = 0.25, UP_PAIR_MIN = 3, UP_MAX = 8, DECK_SIZE = 51;
const U = s => String(s || '').toUpperCase();

// meta: meta.json. cards: [[number, count]] (leader included). leaderNum: the deck's leader card number.
// isBanned(num) → true for a banned card (optional).
// → { status: 'ok' | 'noleader' | 'nolists' | 'few', leader: { id, name, lists }, days, ups: [...], core: { have, all }, short }
//   ups: { num, inLists, lists, share, copies, rising, out: null | { num, n, inLists, share, banned } }
export function deckUpgrades(meta, cards, leaderNum, isBanned = () => false) {
  const days = (meta && meta.profile_days) || 56;
  const none = (status, leader = null) => ({ status, leader, days, ups: [], core: { have: 0, all: 0 }, short: 0 });
  const lead = U(leaderNum);
  if (!lead) return none('noleader');
  const prof = ((meta && meta.profiles) || []).find(p => U(p.id) === lead);
  if (!prof || !prof.lists) return none('nolists');
  const leader = { id: prof.id, name: prof.name, lists: prof.lists };
  if (prof.lists < UP_MIN_LISTS) return none('few', leader);

  const mine = new Map();
  for (const [num, n] of cards || []) { const k = U(num); if (k && k !== lead) mine.set(k, (mine.get(k) || 0) + (Number(n) || 0)); }
  const total = [...mine.values()].reduce((s, n) => s + n, 0) + 1;
  let room = Math.max(0, DECK_SIZE - total);
  const rows = new Map((prof.cards || []).map(r => [U(r[0]), r]));
  const inLists = num => (rows.get(num) ? rows.get(num)[1] : 0);
  const share = num => inLists(num) / prof.lists;
  const rising = new Set(((meta && meta.rising) || []).map(r => U(r.num)));

  const coreAll = [...rows.keys()].filter(n => n !== lead && share(n) >= 0.8);
  const core = { have: coreAll.filter(n => mine.has(n)).length, all: coreAll.length };

  const ins = [...rows.keys()].filter(n => n !== lead && !mine.has(n) && share(n) >= UP_IN && !isBanned(n))
    .sort((a, b) => share(b) - share(a) || (rows.get(b)[2] || 0) - (rows.get(a)[2] || 0) || a.localeCompare(b));
  const outs = [...mine.keys()].filter(n => isBanned(n) || share(n) < UP_OUT);
  // this leader's recent decklists, for "lists that play the new card rarely play this one of yours"
  const lists = ((meta && meta.decks) || []).filter(dk => U(dk.key) === lead || (!dk.key && dk.leader === prof.name))
    .map(dk => new Set((dk.cards || []).map(c => U(c[0]))));

  const used = new Set(), ups = [];
  for (const num of ins) {
    if (ups.length >= UP_MAX) break;
    const withIt = lists.filter(s => s.has(num));
    const beside = y => (withIt.length >= UP_PAIR_MIN ? withIt.filter(s => s.has(y)).length / withIt.length : share(y));
    const free = outs.filter(y => !used.has(y) && (isBanned(y) || share(num) - share(y) >= UP_GAP))
      .sort((a, b) => (isBanned(b) - isBanned(a)) || beside(a) - beside(b) || share(a) - share(b) || mine.get(a) - mine.get(b) || a.localeCompare(b));
    const y = free[0];
    const up = { num, inLists: inLists(num), lists: prof.lists, share: share(num), copies: rows.get(num)[2] || 0, rising: rising.has(num), out: null };
    if (y) { used.add(y); up.out = { num: y, n: mine.get(y), inLists: inLists(y), share: share(y), banned: !!isBanned(y) }; }
    else if (room > 0) room -= Math.max(1, Math.round(up.copies));
    else continue;
    ups.push(up);
  }
  return { status: 'ok', leader, days, ups, core, short: Math.max(0, DECK_SIZE - total) };
}

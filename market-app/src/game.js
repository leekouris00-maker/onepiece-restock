// Game news for the app: Bandai's ban list, ban news and prize events (game.json, kept by hand from Bandai's site)
// and the daily Meta Radar from Limitless TCG tournaments (meta.json, written by meta_radar.py).
// Both are files in the repo, fetched like the price files, so they update without a new app build.
import { useEffect, useState } from 'react';
import { clean, freshCopy, loadJSON } from './data';
import { parseDeck } from './deckparse';
import { jpHand } from './extras';
import { priceOf } from './shown';
// checking: a newer meta.json is still on its way behind the saved copy. metaFailed: it couldn't be downloaded.
let cache = { game: null, meta: null, metaError: null, metaFailed: false, checking: false, ready: false };
const subs = new Set();
let started = false;
const put = x => { cache = { ...cache, ...x }; subs.forEach(f => f(cache)); };
const metaOf = m => ({ meta: m && !m.error && m.leaders ? m : null, metaError: m && m.error ? m.error : null });
async function start() {
  if (started) return;
  started = true;
  const [[g], [m, failed]] = await Promise.all([loadJSON('game.json'), loadJSON('meta.json')]);
  const g2 = freshCopy('game.json'), m2 = freshCopy('meta.json');
  put({ game: g || null, ...metaOf(m), metaFailed: failed, checking: !!m2, ready: true });
  // 16 Dec 2026: the saved copy shows first; when the newer file lands, show it without a reload (the Decks tab
  // stayed empty all day on phones whose saved copy was from a day with no decklists)
  if (g2) g2.then(([j]) => { if (j) put({ game: j }); });
  if (m2) m2.then(([j, bad]) => put({ ...(j ? metaOf(j) : {}), metaFailed: bad, checking: false }));
}
// "Try again" after a failed download
export async function retryMeta() {
  if (cache.checking) return;
  put({ checking: true });
  const [m, failed] = await loadJSON('meta.json', true, 15000);
  put({ ...(m ? metaOf(m) : {}), metaFailed: failed, checking: false });
}
export function useGame() {
  const [c, setC] = useState(cache);
  useEffect(() => { subs.add(setC); setC(cache); start(); return () => { subs.delete(setC); }; }, []);
  return c;
}

export const todayIso = () => { const t = new Date(); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; };
export const niceDate = iso => (iso ? new Date(iso + 'T12:00:00').toLocaleDateString('en-AU', { day: 'numeric', month: 'short' }) : '');
const U = s => String(s || '').toUpperCase();

// What the ban list says about one card number: { banned, restricted, pairs: [{ with: [{num,name}], since }] }
export function banInfo(game, num) {
  if (!game || !num) return null;
  const n = U(num);
  const banned = (game.banned || []).find(b => U(b.num) === n);
  const restricted = (game.restricted || []).find(b => U(b.num) === n);
  const pairs = [];
  for (const p of game.pairs || []) {
    if (U(p.a.num) === n) pairs.push({ with: p.b, since: p.since });
    else if (p.b.some(b => U(b.num) === n)) pairs.push({ with: [p.a], since: p.since });
  }
  if (!banned && !restricted && !pairs.length) return null;
  return { banned, restricted, pairs };
}
export function banText(info) {
  if (!info) return '';
  if (info.banned) return `Banned in official tournaments${info.banned.since ? ` (since ${niceDate(info.banned.since)})` : ''}`;
  if (info.restricted) return `Restricted to ${info.restricted.limit || 1} copy`;
  const p = info.pairs[0];
  const upcoming = p.since && p.since > todayIso();
  return `${upcoming ? `From ${niceDate(p.since)}: c` : 'C'}an’t share a deck with ${p.with.map(w => `${w.name} (${w.num})`).join(' or ')}`;
}

// card numbers you own (not sold) and in the deck you pasted into Deck price
export function myNums(d, deckText) {
  const own = new Set();
  for (const o of d.owned || []) {
    if (o.status === 'sold') continue;
    const num = o.num || (o.card && d.card(o.card)?.num);
    if (num) own.add(U(num));
  }
  const deck = new Set(parseDeck(deckText || '').map(x => U(x.num)));
  return { own, deck };
}
// every ban-list entry that touches your cards or your deck
export function affected(game, own, deck) {
  if (!game) return [];
  const out = [];
  for (const num of new Set([...own, ...deck])) {
    const info = banInfo(game, num);
    if (!info) continue;
    // a banned pair only matters for a deck holding both halves; for a collection, it's worth knowing either way
    const inDeckClash = info.pairs.some(p => deck.has(num) && p.with.some(w => deck.has(U(w.num))));
    out.push({ num, info, owned: own.has(num), inDeck: deck.has(num), clash: inDeckClash || (!!info.banned && deck.has(num)) });
  }
  return out.sort((a, b) => Number(b.clash) - Number(a.clash) || a.num.localeCompare(b.num));
}

export const newsWithin = (game, days = 21) => {
  const t = todayIso(), from = new Date(); from.setDate(from.getDate() - days);
  const f = `${from.getFullYear()}-${String(from.getMonth() + 1).padStart(2, '0')}-${String(from.getDate()).padStart(2, '0')}`;
  return (game?.news || []).filter(n => (n.effective || n.announced) >= f || (n.effective && n.effective >= t));
};
export const eventsNow = game => (game?.events || []).filter(e => e.start <= todayIso() && e.end >= todayIso());
export const eventsSoon = (game, days = 45) => {
  const t = todayIso(), to = new Date(); to.setDate(to.getDate() + days);
  const lim = `${to.getFullYear()}-${String(to.getMonth() + 1).padStart(2, '0')}-${String(to.getDate()).padStart(2, '0')}`;
  return (game?.events || []).filter(e => e.start > t && e.start <= lim).sort((a, b) => a.start.localeCompare(b.start));
};

// the catalogue cards for a card number, most valuable first
export function cardsFor(d, num) {
  const list = (d.byNum && d.byNum.get(U(num))) || [];
  return [...list].sort((a, b) => (priceOf(b) || 0) - (priceOf(a) || 0));
}
export const nameFor = (d, num) => { const c = cardsFor(d, num)[0]; return c ? clean(c.n).replace(/\s*\(.*\)\s*$/, '') : num; };

// ---- Top decks (meta.json "decks", Dec 2026) ----
// the version of a card number people actually play: cheapest priced English print (same rule as Deck price)
export function playableOf(d, num) {
  const vs = ((d.byNum && d.byNum.get(U(num))) || []).filter(x => !x.mine && x.t === 'card' && !jpHand(x));
  const priced = vs.filter(x => priceOf(x) != null).sort((a, b) => priceOf(a) - priceOf(b));
  return priced[0] || vs[0] || null;
}
// is any version of this card number on the watchlist?
export function watchedNum(d, num) {
  const n = U(num);
  return (d.favs || []).find(f => { const c = d.card(f.card); return c && U(c.num) === n; }) || null;
}
export const deckDecks = meta => (meta && Array.isArray(meta.decks) ? meta.decks : []);
export const placeText = p => (p === 1 ? '1st' : p === 2 ? '2nd' : p === 3 ? '3rd' : `${p}th`);
// did this list win a proper event? (15 Dec 2026: meta.json keeps small events' lists too; a 6-player win isn't a "win")
export const deckWon = (meta, dk) => dk.place === 1 && (dk.players || 99) >= ((meta && meta.min_players) || 16);
// card number -> { decks, wins, copies } across the published decklists
export function deckStats(meta) {
  const out = new Map(), decks = deckDecks(meta);
  for (const dk of decks) for (const [num, n] of dk.cards) {
    const s = out.get(num) || { decks: 0, wins: 0, copies: 0 };
    s.decks += 1; s.copies += n; if (deckWon(meta, dk)) s.wins += 1;
    out.set(num, s);
  }
  for (const s of out.values()) s.rate = decks.length ? s.decks / decks.length : 0;
  return { map: out, total: decks.length };
}
// a decklist priced at today's prices, with what you already own and the leader card
export function deckRows(d, dk) {
  const ownBy = new Map();
  for (const o of d.owned || []) {
    if (o.status === 'sold') continue;
    const num = U(o.num || (o.card && d.card(o.card)?.num));
    if (num) ownBy.set(num, (ownBy.get(num) || 0) + (Number(o.qty) || 1));
  }
  const rows = dk.cards.map(([num, n]) => {
    const card = playableOf(d, num);
    const have = Math.min(ownBy.get(U(num)) || 0, n);
    return { num: U(num), n, card, each: priceOf(card), have, miss: n - have, leader: !!card && card.r === 'L' };
  }).sort((a, b) => (b.leader - a.leader) || (b.n - a.n) || a.num.localeCompare(b.num, undefined, { numeric: true }));
  const total = rows.reduce((s, r) => s + (r.each || 0) * r.n, 0);
  const finish = rows.reduce((s, r) => s + (r.each || 0) * r.miss, 0);
  const count = rows.reduce((s, r) => s + r.n, 0), have = rows.reduce((s, r) => s + r.have, 0);
  return { rows, total, finish, count, have, leader: rows.find(r => r.leader) || null };
}
export const deckText = dk => dk.cards.map(([num, n]) => `${n}x${num}`).join('\n');

// ---- Found in (15 Dec 2026) ----
// meta.json "profiles" (meta_radar.py): for each leader, the cards its published decklists run:
// cards = [number, lists with the card, average copies in those lists]. Pooled over the last 8 weeks of the format.
export const profilesOf = meta => (meta && Array.isArray(meta.profiles) ? meta.profiles : []);
export const shortLeader = n => String(n || '').replace(/^(Monkey|Portgas|Rocks|Trafalgar|Roronoa|Charlotte|Vinsmoke|Nefeltari|Marshall|Gol|Silvers|Donquixote|Saint)\.?\s?D?\.?\s?/, '') || String(n || '');
// "4 copies", "1 copy", "2–3 copies"
export function copiesText(x) {
  const r = Math.round((x || 0) * 2) / 2;
  if (!r) return '';
  return Number.isInteger(r) ? `${r} cop${r === 1 ? 'y' : 'ies'}` : `${Math.floor(r)}–${Math.ceil(r)} copies`;
}
// Which leaders' decks run this card number, biggest slice of the field first, plus the decklists that play it
// (winners, then lists that placed well, then newest) and its share of all decks now / before.
export function foundIn(meta, num) {
  const n = U(num), leaders = [];
  let asLeader = null;
  for (const p of profilesOf(meta)) {
    if (U(p.id) === n) { asLeader = p; continue; }
    const row = (p.cards || []).find(c => c[0] === n);
    if (row && p.lists) leaders.push({ id: p.id, name: p.name, lists: p.lists, inLists: row[1], share: row[1] / p.lists, copies: row[2], field: p.share || 0 });
  }
  leaders.sort((a, b) => (b.share * b.field - a.share * a.field) || (b.share - a.share) || (b.lists - a.lists));
  const decks = deckDecks(meta).filter(dk => dk.cards.some(([c]) => c === n))
    .sort((a, b) => (deckWon(meta, b) - deckWon(meta, a)) || ((b.top !== false) - (a.top !== false)) || String(b.date).localeCompare(String(a.date)) || (a.place - b.place));
  const fl = !asLeader && (meta?.field_leaders || []).find(l => U(l.id) === n);
  const r = [...(meta?.played || []), ...(meta?.rising || []), ...(meta?.falling || [])].find(x => U(x.num) === n) || null;
  return { num: n, leaders, decks, asLeader: asLeader || fl || null, rate: r ? r.rate : null, prev: r ? r.prev : null,
    pool: (meta && meta.lists_pool) || 0, days: (meta && meta.profile_days) || 56 };
}
// One leader: share of all players, record, top-8 finishes, its cards split into core (80%+ of its lists),
// often played (30%+) and sometimes, its matchups and its decklists. `id` = leader card number or name.
export function leaderInfo(meta, id) {
  if (!meta || !id) return null;
  const key = U(id);
  const prof = profilesOf(meta).find(p => U(p.id) === key || p.name === id) || null;
  const fld = (meta.field_leaders || []).find(l => U(l.id) === key || l.name === id) || null;
  const name = (prof && prof.name) || (fld && fld.name) || String(id);
  const lid = (prof && prof.id) || (fld && fld.id) || String(id);
  const top = (meta.leaders || []).find(l => l.name === name) || null;
  const o = ((meta.matchups && meta.matchups.overall) || []).find(x => x.name === name) || fld;
  const games = o ? (o.w || 0) + (o.l || 0) + (o.t || 0) : 0;
  const cards = prof ? prof.cards.map(([num, n, copies]) => ({ num, n, copies, share: n / prof.lists })) : [];
  const decks = deckDecks(meta).filter(dk => (dk.key && U(dk.key) === U(lid)) || dk.leader === name);
  return { id: lid, name, lists: prof ? prof.lists : 0, field: fld, top,
    record: games ? { w: o.w || 0, l: o.l || 0, t: o.t || 0, n: games, pct: ((o.w || 0) + (o.t || 0) / 2) / games } : null,
    core: cards.filter(x => x.share >= 0.8), flex: cards.filter(x => x.share < 0.8 && x.share >= 0.3), tech: cards.filter(x => x.share < 0.3),
    mu: matchupsFor(meta, name), decks, days: meta.profile_days || 56 };
}
// the leader card number for a leader name (the "What's winning" table only knows names)
export const leaderIdFor = (meta, name) => { const l = (meta?.field_leaders || []).find(x => x.name === name) || profilesOf(meta).find(x => x.name === name); return l ? l.id : name; };

// ---- Before it spikes (6 Dec 2026) ----
// ---- How meta.json counts a card's share (12 Dec 2026) ----
// "field": estimated over every player's deck (the leader each player used x how often that leader's published
// lists run the card), because the big online cups stopped publishing decklists. Older files: top-8 decklists.
export const fieldBasis = meta => !!meta && meta.card_basis === 'field';
export const deckWord = meta => (fieldBasis(meta) ? 'decks' : 'top decks');
export const basisText = meta => (!meta ? '' : fieldBasis(meta)
  ? `estimated from the leader each of ${meta.field_now} players used and ${(meta.lists_now || 0) + (meta.lists_before || 0)} published decklists`
  : `from ${meta.decks_now} top decklists`);

// Cards showing up in more winning decks (meta.json "rising") whose price hasn't caught up yet. For each card number:
// the version worth watching = the most valuable English print worth A$10+ whose price is flat or down over the same
// 2 weeks (+5% at most). If every version worth A$10+ has already gone up more than that, it's "already moving".
// Bulk-only cards (no version worth A$10) are left out: nothing worth buying ahead. Banned cards are left out.
// 12 Dec 2026: with the "field" basis (meta_radar.py: every player's leader x that leader's published lists) a
// card's share is of ALL decks, so shares are smaller: 8%+ of decks and up 4+ points counts (was 20% / 10 points
// of top-8 lists).
export const SPIKE_MIN_AUD = 10, SPIKE_MAX_UP = 5;
export function beforeSpike(d, meta, game) {
  const before = [], moving = [];
  if (!meta || !d.cat || !d.priceAt) return { before, moving };
  const days = meta.window_days || 14, lists = meta.decks_now || 0;
  const [minRate, minUp] = fieldBasis(meta) ? [0.08, 0.04] : [0.2, 0.1];
  for (const r of meta.rising || []) {
    if (r.rate < minRate || r.delta < minUp) continue;
    const info = banInfo(game, r.num);
    if (info && info.banned) continue;
    const vs = ((d.byNum && d.byNum.get(U(r.num))) || []).filter(x => x.t === 'card' && !x.mine && !x.jp && !jpHand(x) && x.m != null);
    const withChg = vs.map(x => { const o = d.priceAt(x, days); return { x, aud: x.m * d.fx, chg: o ? ((x.m - o) / o) * 100 : null }; })
      .filter(v => v.aud >= SPIKE_MIN_AUD && v.chg != null);
    if (!withChg.length) continue;
    const play = playableOf(d, r.num);
    const row = { num: r.num, rate: r.rate, prev: r.prev, delta: r.delta, lists, inLists: Math.round(r.rate * lists), play };
    const calm = withChg.filter(v => v.chg <= SPIKE_MAX_UP).sort((a, b) => b.aud - a.aud);
    if (calm.length) before.push({ ...row, watch: calm[0], more: calm.length - 1 });
    else moving.push({ ...row, watch: withChg.sort((a, b) => b.chg - a.chg)[0] });
  }
  const order = (a, b) => b.delta - a.delta || b.watch.aud - a.watch.aud;
  return { before: before.sort(order), moving: moving.sort(order) };
}

// ---- Matchups (6 Dec 2026) ----
// meta.json "matchups": every round of current-format events in the last 28 days, leader vs leader (mirrors left out).
// For one leader: its overall record and each matchup, best first. A matchup needs `min` games before it shows a %.
export function matchupsFor(meta, leader) {
  const mu = meta && meta.matchups;
  if (!mu || !leader) return null;
  const rows = (mu.rows || []).filter(r => r.a === leader).map(r => {
    const n = r.w + r.l + r.t;
    return { vs: r.b, w: r.w, l: r.l, t: r.t, n, pct: n ? (r.w + r.t / 2) / n : null, enough: n >= (mu.min || 5) };
  }).sort((a, b) => (b.enough - a.enough) || (b.pct ?? 0) - (a.pct ?? 0));
  const o = (mu.overall || []).find(x => x.name === leader);
  const n = o ? o.w + o.l + o.t : 0;
  return { rows, overall: o ? { ...o, n, pct: n ? (o.w + o.t / 2) / n : null } : null, games: mu.games, days: mu.days, min: mu.min || 5 };
}

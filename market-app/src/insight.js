// What a page means for the person reading it (30 Dec 2026). Lee: pages felt like information overload, with nothing
// saying why the information is useful. Each busy page now opens on one sentence about the reader's own cards; the
// sums behind those sentences live here, with no React in them, so they can be tested (tests-web/unit/insight.test.mjs).
// Every sentence is something we can count. No advice, no guesses.
import { beforeSpike, deckDecks, deckRows, deckWon, eventsNow } from './game';

// "Rebecca (October Championship 2024 Online Regional)" -> ["Rebecca", "October Championship 2024 Online Regional"].
// In a list the long name was cut off exactly where it said which version the card is. "(001)" style numbers and a
// repeated card number ("Crocodile - OP14-120") go; "Mr.0(Crocodile)" is one name (no space before the bracket).
export function nameParts(n) {
  const s = String(n || '').trim(), i = s.search(/\s[([]/);
  const base = (i > 0 ? s.slice(0, i) : s).replace(/\s*-\s*[A-Z]{1,4}\d{0,2}-\d{3}\s*$/i, '').trim();
  const tags = i > 0 ? (s.slice(i).match(/\(([^)]*)\)|\[([^\]]*)\]/g) || []).map(t => t.slice(1, -1).trim())
    .filter(t => t && !/^\d+$/.test(t) && !/^[A-Z]{1,4}\d{0,2}-\d{3}$/i.test(t)) : [];
  return [base || s, tags.join(' · ')];
}

const q = o => Number(o.qty) || 1;
const liveOf = d => (d.owned || []).filter(o => o.status !== 'sold' && o.card);

// the promos you own, from the list the Promos page is showing: { n, usd, top }
export function promosOwned(d, promos) {
  const by = new Map(promos.map(x => [x.k, x])), seen = new Map();
  for (const o of liveOf(d)) { const x = by.get(o.card); if (x) seen.set(x.k, (seen.get(x.k) || 0) + q(o)); }
  const rows = [...seen].map(([k, n]) => ({ x: by.get(k), n }));
  return { n: rows.reduce((a, r) => a + r.n, 0), usd: rows.reduce((a, r) => a + (r.x.m || 0) * r.n, 0),
    top: rows.sort((a, b) => (b.x.m || 0) - (a.x.m || 0))[0]?.x || null, keys: new Set(seen.keys()) };
}

// whole days from today to an ISO day, on the reader's own calendar
export function daysTo(iso, now = new Date()) {
  const [y, m, dd] = String(iso).split('-').map(Number);
  return Math.round((new Date(y, m - 1, dd, 12) - new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12)) / 864e5);
}
export const endsText = (iso, now) => { const n = daysTo(iso, now); return n < 0 ? 'Finished' : n === 0 ? 'Last day today' : n === 1 ? 'Ends tomorrow' : n <= 21 ? `${n} days left` : null; };
// what turning up to an event gets you, without the "see the event page" aside
export const forEveryone = e => { const p = (e.prizes || []).find(x => /everyone/i.test(x.who)); return p ? p.what.replace(/\s*\((?:see|\d+ card)[^)]*\)/gi, '').trim().replace(/^Prize /, 'prize ') : ''; };
export const eventsLeft = game => eventsNow(game).sort((a, b) => a.end.localeCompare(b.end));

// One row per leader for the Decks page: how it's doing, what a list costs, and how much of one you already have.
export function leaderRows(d, meta) {
  const by = new Map();
  for (const dk of deckDecks(meta)) {
    if (dk.top === false) continue;
    const r = by.get(dk.leader) || { name: dk.leader, lists: 0, wins: 0, cheap: null, near: null, art: null };
    r.lists += 1; if (deckWon(meta, dk)) r.wins += 1;
    const p = deckRows(d, dk), sure = p.rows.every(x => x.each != null);      // a card with no price would make it look cheap
    r.art = r.art || p.leader;
    if (sure && (!r.cheap || p.total < r.cheap.total)) r.cheap = { dk, total: p.total };
    const left = p.rows.every(x => x.miss === 0 || x.each != null);
    if (p.count && left && (!r.near || p.have / p.count > r.near.share)) r.near = { dk, share: p.have / p.count, have: p.have, count: p.count, finish: p.finish };
    by.set(dk.leader, r);
  }
  const l = new Map(((meta && meta.leaders) || []).map(x => [x.name, x]));
  return [...by.values()].map(r => ({ ...r, share: l.get(r.name)?.share ?? null, prev: l.get(r.name)?.prev ?? null, top8: l.get(r.name)?.top8 ?? null }))
    .sort((a, b) => (b.share ?? 0) - (a.share ?? 0) || b.lists - a.lists);
}
// The deck you're closest to finishing (at least 40% of its cards), else the cheapest one that placed
export const NEAR = 0.4;
export function deckLead(rows) {
  const near = rows.map(r => r.near && { ...r.near, name: r.name }).filter(x => x && x.share >= NEAR).sort((a, b) => b.share - a.share)[0];
  if (near) return { kind: near.have === near.count ? 'have' : 'near', ...near };
  const cheap = rows.map(r => r.cheap && { ...r.cheap, name: r.name }).filter(Boolean).sort((a, b) => a.total - b.total)[0];
  return cheap ? { kind: 'cheap', ...cheap } : null;
}

// Your cards that more (or fewer) decks run than two weeks ago
export function metaMoves(meta, own) {
  const mine = l => (l || []).filter(r => own.has(String(r.num).toUpperCase()));
  return { up: mine(meta && meta.rising), down: mine(meta && meta.falling) };
}

// eBay listings (ebay_value.json) for cards on your watchlist: exact card where the listing names it
export function watchedDeals(d, items) {
  const keys = new Set((d.favs || []).map(f => f.card));
  return (items || []).filter(x => (x.card && keys.has(x.card)) || (x.pcheck && x.pcheck.v === 'match' && x.pcheck.k && keys.has(x.pcheck.k)));
}

// How far under a listing really is, on the best evidence there is: recent sales of the exact card (3+) before an
// asking or guide price. { pct, by } with pct < 0 = dearer than it sells for.
export function dealEvidence(x) {
  const tr = x.tr || {};
  if (tr.s != null && tr.n >= 3 && !(tr.w || []).includes('cheap')) return { pct: tr.u, by: 'sold', at: tr.s, n: tr.n };
  return { pct: x.pct, by: x.ref_kind, at: x.ref, n: x.ref_n || x.sold_n || null };
}

// What eBay buyers paid against the TCGplayer price: null unless there are 3+ sales and a real gap (10%+). Four times
// apart or more is nearly always another version caught in the search, which the page warns about separately.
export function soldGap(m, cp) {
  if (m == null || m < 3 || !cp || cp.none || cp.median == null || (cp.count || 0) < 3) return null;
  const r = cp.median / m;
  if (r < 0.25 || r > 4 || Math.abs(r - 1) < 0.1) return null;
  return { pct: Math.round(Math.abs(r - 1) * 100), under: r < 1, at: cp.median, n: cp.count };
}

// What Pro would be showing this person about the cards they own today. week = weekOf() from the weekly report.
// Only lines with something in them; the Pro page leaves the panel out when there are none.
export function proNow(d, week, meta, game, own) {
  const out = [];
  const near = [...(week?.highs || []), ...(week?.nearAll || [])];
  if (near.length) out.push({ id: 'high', n: near.length, aud: near.reduce((a, x) => a + x.now, 0), items: near.map(x => x.o) });
  const jumps = (week?.rows || []).filter(x => x.then && x.unit >= 10 && Math.abs(x.now - x.then) / x.then >= 0.2);
  if (jumps.length) out.push({ id: 'jump', n: jumps.length, items: jumps.map(x => x.o) });
  const spikes = beforeSpike(d, meta, game).before;
  if (spikes.length) out.push({ id: 'spike', n: spikes.length, mine: spikes.filter(r => own.has(r.num)).length, items: [] });
  return out;
}

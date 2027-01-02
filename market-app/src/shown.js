// One price for a card wherever it is listed, added up or sorted (3 Jan 2027). No React in here, so it can be tested.
//
// A catalogue card's `m` is TCGplayer's US price and stays that: movers, price history and everything labelled "US price"
// read it. Where the app says what a card is worth, it asks priceOf(card). For members that is `m`, as it always was. For
// testers (everyone once PRICE_LIVE is on, src/ompview.js) an English card also carries the OneMate price, the same figure
// its own page leads with, so a card can't be worth one thing in a list and another on its page.
//
//   p      US$, the OneMate price, or undefined
//   pc     its rating: 0 very high … 3 low, 4 too few sales (an estimate), 5 an estimate from price guides
//   pn     how many of its own sales it rests on
//   mixed  true: no OneMate price because its sales don't agree or are too few, so they aren't used as its value either
//
// onemate_prices.json, written by onemate_price.py: {"v": 1, "built", "fx", "items": {"t:<id>": [price or null, rating, sales]}}
import { ESTIMATE_LEADS, canLead } from './ompview';

export const priceOf = c => (c ? c.p ?? c.m ?? null : null);
export const isEstimate = c => !!c && c.p != null && c.pc >= 4;
export const isFirm = c => !!c && c.p != null && c.pc <= 2;         // moderate or better

// The catalogue with the OneMate prices on its cards, or the same catalogue when there are none to add. held(k): this card's
// sold prices are on hold until each one is checked, and then its page has no OneMate price either.
export function withShown(cat, items, held = () => false) {
  if (!cat || !items) return cat;
  const put = x => {
    const r = canLead(x) && !held(x.k) ? items[x.k] : null;
    if (!r) return x;
    const [p, pc, pn] = r;
    if (!(p > 0)) return { ...x, mixed: true };
    return pc >= 4 && !ESTIMATE_LEADS ? x : { ...x, p, pc, pn: pn || 0 };
  };
  const byKey = {};
  for (const k of Object.keys(cat.byKey)) byKey[k] = put(cat.byKey[k]);
  return { ...cat, byKey, list: cat.list.map(x => byKey[x.k] || x) };
}

// What the same card was worth `back` days ago (US$), for the collection's chart and changes: today's OneMate price moved by
// what its own sales did, or by what the US price did when it is an estimate or its sales don't go back that far.
// null: nothing to go by. soldNow / soldBefore: src/recent.js figures for its sales. usBefore: the US price that day.
export function shownBefore(c, { soldNow = null, soldBefore = null, usBefore = null } = {}) {
  if (!c || c.p == null) return null;
  if (!isEstimate(c) && soldNow > 0 && soldBefore > 0) return c.p * (soldBefore / soldNow);
  return c.m > 0 && usBefore > 0 ? c.p * (usBefore / c.m) : null;
}

// How much of a collection's value rests on a price rated moderate or better: { pct, n, left }, or null with none rated.
// rows: [{ a: A$ for all its copies, card, src }]
export function wellPriced(rows) {
  let all = 0, good = 0, n = 0, left = 0;
  for (const r of rows) {
    if (!(r.a > 0)) continue;
    all += r.a;
    if (/^OneMate price/.test(r.src || '') && isFirm(r.card)) { good += r.a; n += 1; } else left += 1;
  }
  return all > 0 && n ? { pct: Math.round((good / all) * 100), n, left } : null;
}

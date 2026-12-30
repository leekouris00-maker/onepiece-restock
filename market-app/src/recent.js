// What a card sells for now (30 Dec 2026). No React in here, so the unit tests can read it. sold_now.py is the same rule
// for the notifications; tests/sold_now_cases.json holds the cases both have to pass.
//
// The eBay price used to be the middle of 90 days of sales, and the big number was TCGplayer's US price. Guessing each
// eBay sale from what was known before it (5,618 sales, 314 English cards, Sep-Dec 2026):
//   TCGplayer 11.5% too high · 90-day middle 9.8% too high · middle of the last five days with a sale 2.1% too high
// and it held from three days with a sale up. So: the middle of the last five days that had a sale.
export const NOW_DAYS = 5;         // days with a sale, not calendar days
export const NOW_MIN = 3;          // fewer than this: the middle of everything found, as before
export const FRESH_DAYS = 30;      // the newest sale older than this: no Good buy line, and not the main price

const mid = a => { const v = [...a].sort((x, y) => x - y), m = v.length >> 1; return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2; };
const cents = x => Math.round(x * 100) / 100;
const good = p => Number.isFinite(p) && p > 0;

const dayNo = iso => Math.round(Date.parse(String(iso).slice(0, 10) + 'T00:00:00Z') / 864e5);

// [day number, price], one price a day, oldest first. ebay_comps.py saves them ("days"); a slab's entry only has its newest sales
function dayPrices(e) {
  const from = e.days && dayNo(e.days.from);
  const saved = e.days && Array.isArray(e.days.p) ? e.days.p.filter(x => good(x[1])).map(x => [from + x[0], x[1]]) : [];
  if (saved.length) return saved;
  const by = new Map();
  for (const s of e.sales || []) {
    const day = String((s && s.sold) || '').slice(0, 10);
    if (day && s && good(s.price)) (by.get(day) || by.set(day, []).get(day)).push(s.price);
  }
  return [...by].sort((a, b) => a[0].localeCompare(b[0])).map(x => [dayNo(x[0]), mid(x[1])]);
}

// US$, or null when there's nothing sold to go on
export function soldNow(e) {
  if (!e || e.none || e.held || !good(e.median)) return null;
  const p = dayPrices(e).map(x => x[1]);
  return p.length >= NOW_MIN ? cents(mid(p.slice(-NOW_DAYS))) : e.median;
}
// the same price as it stood `back` days ago, from the sales up to then (US$); null when there weren't enough by then.
// The change shown beside an eBay price comes from here, never from TCGplayer's moves.
export function soldBefore(e, back, today = new Date().toISOString().slice(0, 10)) {
  if (soldNow(e) == null) return null;
  const p = dayPrices(e).filter(x => x[0] <= dayNo(today) - back).map(x => x[1]);
  return p.length >= NOW_MIN ? cents(mid(p.slice(-NOW_DAYS))) : null;
}
// Good buy / Fair / High: how widely this card's sales spread over 90 days, placed around what it sells for now. The old
// lines were around the 90-day middle, and 45% of the sales that followed came in under "Good buy" (33% now; 25% is the aim)
export function soldBands(e) {
  const now = soldNow(e);
  if (now == null || !good(e.p25) || !good(e.p75) || !((e.count || 0) >= 5)) return null;
  const k = now / e.median;
  return { lo: cents(e.p25 * k), hi: cents(e.p75 * k), now };
}
export const newestSale = e => String((e && (e.newest || (e.sales && e.sales[0] && e.sales[0].sold))) || '').slice(0, 10);
export function soldFresh(e, at = Date.now()) {
  const t = Date.parse(newestSale(e) + 'T12:00:00');
  return Number.isFinite(t) && (at - t) / 864e5 <= FRESH_DAYS;
}
// an eBay price 4× away from TCGplayer's is nearly always a search catching another version: don't lead with it
export const farOff = (usd, m) => usd != null && m != null && m >= 3 && (usd < m / 4 || usd > m * 4);

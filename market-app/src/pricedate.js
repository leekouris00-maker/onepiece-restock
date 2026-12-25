// The day TCGplayer's prices were fetched, as the person reading sees it (25 Dec 2026).
// market_catalog.json's meta.updated is a UTC date, and the job runs at about 21:17 UTC, which is already the next
// morning in Australia. Shown as it was, prices fetched at 8 am on the 24th read "23 Dec" and, by night, "2 days ago".
const RUN = 'T21:17:00Z';

export function pricedAt(updated, now = Date.now()) {
  const t = new Date(String(updated || '').slice(0, 10) + RUN).getTime();
  return isNaN(t) ? null : new Date(Math.min(t, now));       // a run by hand earlier in the day: never in the future
}
// "24 Dec"
export function priceDay(updated, now) {
  const t = pricedAt(updated, now);
  return t ? t.toLocaleDateString('en-AU', { day: 'numeric', month: 'short' }) : '';
}
// "today", "yesterday", "3 days ago": by calendar day, not by hours
export function priceAge(updated, now = Date.now()) {
  const t = pricedAt(updated, now);
  if (!t) return '';
  const day = x => { const y = new Date(x); return Date.UTC(y.getFullYear(), y.getMonth(), y.getDate()); };
  const n = Math.round((day(now) - day(t)) / 864e5);
  return n <= 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`;
}

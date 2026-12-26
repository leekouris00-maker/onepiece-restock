// The currency prices are SHOWN in (27 Dec 2026). Everything is still kept and worked out as before: card prices in US$,
// what people type (paid, own value, alerts) in A$. Only the last step, the figure on screen, is converted.
// A currency is offered only when today's price file has its exchange rate, so a missing rate never shows a wrong price:
// AUD from meta.fx (as always), the others from meta.rates ({GBP, EUR, NZD}, all "one US dollar =", tcgplayer.py).
// Real amounts of money stay in A$ whatever is chosen: Pro, the store, consignment, verified trades, eBay AU deals.
export const CURRENCIES = [
  ['AUD', 'A$', 'A$ Australian'], ['USD', 'US$', 'US$ American'], ['GBP', '£', '£ British'], ['EUR', '€', '€ Euro'], ['NZD', 'NZ$', 'NZ$ New Zealand'],
];
const NF0 = new Intl.NumberFormat('en-AU', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
const NF2 = new Intl.NumberFormat('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const symbolOf = cur => (CURRENCIES.find(x => x[0] === cur) || CURRENCIES[0])[1];

// one US dollar in that currency, or null when we don't have today's rate. fx: the A$ rate the app is using
export function rateOf(cur, fx, rates) {
  if (cur === 'USD') return 1;
  if (cur === 'AUD') return fx;
  const r = CURRENCIES.some(x => x[0] === cur) ? Number(rates && rates[cur]) : NaN;
  return r > 0 && Number.isFinite(r) ? r : null;
}
export const available = (fx, rates) => CURRENCIES.filter(([k]) => rateOf(k, fx, rates) != null);
// what's really shown: the person's choice, or A$ while its rate is missing (their choice is kept for later)
export const usable = (want, fx, rates) => (rateOf(want, fx, rates) != null ? want : 'AUD');

export function show(usd, cur, rate) {
  if (usd == null || isNaN(usd)) return '–';
  const v = usd * rate;
  return symbolOf(cur) + (Math.abs(v) >= 1000 ? NF0 : NF2).format(v);
}
export const showWhole = (usd, cur, rate) => symbolOf(cur) + Math.round(usd * rate).toLocaleString('en-AU');

// Boxes people type an amount into (price alerts): A$ kept <-> the currency shown
const cents = v => Math.round(v * 100) / 100;
export const fromAud = (a, fx, rate) => (a == null || a === '' ? '' : String(cents((Number(a) / fx) * rate)));
// text: what's in the box; was: the A$ amount already saved. Left untouched, the saved amount stays exactly as it was.
export function toAud(text, was, fx, rate) {
  const n = parseFloat(String(text).replace(',', '.'));
  if (isNaN(n)) return null;
  if (was != null && String(text) === fromAud(was, fx, rate)) return Number(was);
  return cents((n / rate) * fx);
}
// "US$1 = £0.79", for the small print under prices
export const rateLine = (cur, fx, rates) => { const k = cur === 'USD' ? 'AUD' : cur; return `US$1 = ${symbolOf(k)}${rateOf(k, fx, rates)}`; };

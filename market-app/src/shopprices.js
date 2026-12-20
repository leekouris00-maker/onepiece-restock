// Shop prices for a deck (16 Dec 2026): "the cards in this deck can be found here".
// No React in here. shop_prices.json (shop_prices.py) is what the restock watcher last read at each Australian card
// shop it is let into: for every card number, the cheapest copy in stock at that shop.
//   shops  [{ name, base, read, n }]                                   read = unix time of the shop's last reading
//   cards  "OP13-046" -> [[shop index, A$ price, product handle, variant id, version words], ...]
// Prices are Australian dollars as the shop shows them (never converted).
import { RAW_BASE } from './data';

export const SHOP_STALE_HOURS = 36;     // older than this: the section says when the prices were read
export const SHOP_HIDE_DAYS = 7;        // older than this: the shop isn't shown at all

let file = null, cachedHour = -1;
export function loadShopPrices(refresh = false) {
  const hour = Math.floor(Date.now() / 36e5);
  if (!refresh && file && hour === cachedHour) return file;
  cachedHour = hour;
  file = fetch(RAW_BASE + 'shop_prices.json?h=' + (refresh ? Date.now() : hour))
    .then(r => r.ok ? r.json() : null).catch(() => null)
    .then(j => {
      if (j && Array.isArray(j.shops) && j.cards) return j;
      if (cachedHour === hour) file = null;
      return null;
    });
  return file;
}

export const aud = v => (v == null ? '–' : 'A$' + Number(v).toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const r2 = v => Math.round(v * 100) / 100;

// "2 h ago", "yesterday", "4 days ago"
export function readAgo(read, now = Date.now()) {
  const h = Math.max(0, (now / 1000 - read) / 3600);
  if (h < 1) return 'in the last hour';
  if (h < 24) return `${Math.round(h)} h ago`;
  const d = Math.round(h / 24);
  return d <= 1 ? 'yesterday' : `${d} days ago`;
}

// wants: [{ num, n, name? }] (n = copies to buy). One entry per shop that has at least one of the cards, the shop
// covering the most copies first (then the cheaper one):
//   { name, base, read, stale, lines: [{ num, n, name, each, cost, ver, url }], missing: [{ num, n, name }],
//     cards (copies it covers), of (copies wanted), cost, cart (one link that fills the shop's cart) }
export function shopPlan(data, wants, now = Date.now()) {
  if (!data || !Array.isArray(data.shops) || !data.cards) return [];
  const merged = new Map();
  for (const w of wants || []) {
    const id = String(w?.num || '').toUpperCase();
    if (!id || !Number.isSafeInteger(w.n) || w.n <= 0) continue;
    const prev = merged.get(id);
    merged.set(id, { ...w, num: id, n: (prev?.n || 0) + w.n });
  }
  const list = [...merged.values()];
  const of = list.reduce((s, w) => s + w.n, 0);
  if (!of) return [];
  const out = [];
  data.shops.forEach((shop, idx) => {
    if (!shop || !Number.isFinite(shop.read)) return;
    const base = String(shop.base || '').replace(/\/+$/, '');
    const age = now / 1000 - (shop.read || 0);
    if (!/^https:\/\/[a-z0-9.-]+$/i.test(base) || age < 0 || age > SHOP_HIDE_DAYS * 86400) return;
    const lines = [], missing = [], cart = [];
    for (const w of list) {
      const rows = data.cards[w.num];
      const e = Array.isArray(rows) && rows.find(x => Array.isArray(x) && x[0] === idx &&
        Number.isFinite(x[1]) && x[1] > 0 && x[1] <= 20000 && /^[a-z0-9][a-z0-9-]*$/.test(x[2] || ''));
      if (!e) { missing.push({ num: w.num, n: w.n, name: w.name || '' }); continue; }
      lines.push({ num: w.num, n: w.n, name: w.name || '', each: e[1], cost: r2(e[1] * w.n), ver: e[4] || '', url: `${base}/products/${e[2]}` });
      if (Number.isSafeInteger(e[3]) && e[3] > 0) cart.push(`${e[3]}:${w.n}`);
    }
    if (!lines.length) return;
    out.push({
      name: shop.name, base, read: shop.read, stale: age > SHOP_STALE_HOURS * 3600, lines, missing, of,
      cards: lines.reduce((s, l) => s + l.n, 0), cost: r2(lines.reduce((s, l) => s + l.cost, 0)),
      cart: cart.length === lines.length ? `${base}/cart/${cart.join(',')}` : null,
    });
  });
  return out.sort((a, b) => (b.cards - a.cards) || (a.cost - b.cost));
}

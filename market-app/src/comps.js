// eBay sold entries the app may show (no React in here, so the unit tests can read it).
// 12 Dec 2026: eBay sold entries only count once ebay_comps.py has checked every sale is this exact printing
// ("v"): before that, a search for a card also counted its Alt Art / SP sales. An older copy (cached file) is ignored.
// 20 Dec 2026 (printing_identity.py): the files are cleaned before the site reads them, but a phone can hold an older
// copy. So the one pool the app can see for itself is refused here too: Japanese printings of one number showing the
// same median from the same number of sales (EB05-055 Parallel 1, 2 and 3: US$14.36 from 58) are one pool of sales
// saved three times, and none of them is shown. An entry whose every sale was photo-proven ("xp") is never a pool.
const pooled = items => {
  const seen = {}, out = new Set();
  for (const k in items || {}) {
    const e = items[k];
    if (!k.startsWith('j:') || k.includes('|') || !e || e.none || e.median == null || e.xp) continue;
    const id = `${k.slice(2).split('_')[0]}|${e.median}|${e.count}`;
    if (seen[id]) { out.add(k); out.add(seen[id]); } else seen[id] = k;
  }
  return out;
};
export const checkedComps = items => {
  const out = {}, pool = pooled(items);
  for (const k in items || {}) if (items[k]?.v >= 2 && (!items[k].check || items[k].source_key) && !pool.has(k)) out[k] = items[k];
  return out;
};
// Cards whose sold price is on hold: { key: { held, n, at, q } } (the marker printing_identity.py leaves in place of
// the entry), plus the pools refused above. The card page says why; the collection counts them as awaiting a price.
export const heldMarkers = items => {
  const out = {};
  for (const k in items || {}) if (items[k]?.held && !(items[k].v >= 2)) out[k] = items[k];
  for (const k of pooled(items)) out[k] = { held: 'twins', n: items[k].count || 0, at: items[k].at, q: items[k].q };
  return out;
};
// 16 Dec 2026: ebay_checked_sold.json (checked_sold.py) lays the deals board's sold checks under the sweep, so a promo
// or prize card the sweep hasn't reached shows the price the board already knows. The sweep wins when it has one.
export const mergeComps = (main, extra) => {
  const out = checkedComps(main), more = checkedComps(extra);
  for (const k in more) if (!out[k] || out[k].none || out[k].median == null) out[k] = more[k];
  return out;
};

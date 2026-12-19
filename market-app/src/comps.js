// eBay sold entries the app may show (no React in here, so the unit tests can read it).
// 12 Dec 2026: eBay sold entries only count once ebay_comps.py has checked every sale is this exact printing
// ("v"): before that, a search for a card also counted its Alt Art / SP sales. An older copy (cached file) is ignored.
export const checkedComps = items => {
  const out = {};
  for (const k in items || {}) if (items[k]?.v >= 2 && (!items[k].check || items[k].source_key)) out[k] = items[k];
  return out;
};
// 16 Dec 2026: ebay_checked_sold.json (checked_sold.py) lays the deals board's sold checks under the sweep, so a promo
// or prize card the sweep hasn't reached shows the price the board already knows. The sweep wins when it has one.
export const mergeComps = (main, extra) => {
  const out = checkedComps(main), more = checkedComps(extra);
  for (const k in more) if (!out[k] || out[k].none || out[k].median == null) out[k] = more[k];
  return out;
};

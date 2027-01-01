// The OneMate price (1 Jan 2027): what the card page and the owner page show from onemate_price.py's files.
// No React here, so tests/onemate-price-view.mjs can check the wording and who sees what.
//
// onemate_price/<set>.json  {v, built, fx, items: {key: {p, b, c, src: [[source, its figure, at eBay's level, share]],
//                            sold: [sale days, days since the newest], f: [flags]}}}   (US$)
// onemate_price_model.json  the record behind it: each source's accuracy, what is in use, what is still waiting.
//
// Rules this file keeps: a price with none of the card's own sales in it is called an estimate, every time; a guide's
// own figure is always shown beside the figure it was moved to; nothing is shown for a card whose sources disagree.

export const PRICE_LIVE = false;      // false = testers only (src/beta.jsx)
export const SOURCE = { sold: 'eBay sold', tcg: 'TCGplayer', cm: 'Cardmarket' };
export const WHERE = { sold: 'this exact printing, last 90 days', tcg: 'US market price', cm: 'Europe, 30-day average' };
export const CONFIDENCE = { high: 'High', moderate: 'Moderate', limited: 'Limited', low: 'Low' };
export const TONE = { high: 'up', moderate: null, limited: 'warn', low: 'warn' };
const FLAG = {
  sales_old: 'Its own sales are over 30 days old, so the price guides count for more here.',
  guides_far_from_sales: 'The price guides are far from what this card has sold for, so only its own sales are used.',
};
const days = n => (n === 1 ? '1 sale day' : `${n} sale days`);
const ago = n => (n === 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`);

// e: the card's entry or null; money: US$ -> display text
export function priceView(e, { money }) {
  if (!e || !(e.p > 0) || !Array.isArray(e.src) || !e.src.length) return null;
  const estimate = e.b !== 'sales';
  // shares as whole percentages that add up to 100: the last one takes what the others leave
  const whole = e.src.map(x => Math.round(x[3] * 100));
  if (whole.length > 1) whole[whole.length - 1] = 100 - whole.slice(0, -1).reduce((a, b) => a + b, 0);
  const sources = e.src.map(([key, own, level], i) => ({
    key, label: SOURCE[key] || key, where: WHERE[key] || '', own: money(own),
    moved: key !== 'sold' && Math.abs(level - own) >= 0.005 ? money(level) : null,        // a card's own sales are never moved
    share: e.src.length > 1 ? `${whole[i]}%` : null,
  }));
  const notes = [];
  if (estimate) notes.push('No sales of this exact printing are on record, so this is an estimate from price guides, not a sold price.');
  if (e.sold) notes.push(`Its own sales: ${days(e.sold[0])}, the newest ${ago(e.sold[1])}.`);
  (e.f || []).forEach(f => { if (FLAG[f]) notes.push(FLAG[f]); });
  return {
    title: estimate ? 'OneMate estimate' : 'OneMate price', estimate, price: money(e.p),
    from: `from ${e.src.length} source${e.src.length === 1 ? '' : 's'}`,
    confidence: !estimate && e.c && CONFIDENCE[e.c] ? { label: CONFIDENCE[e.c], tone: TONE[e.c] } : null,
    sources, notes,
  };
}

// --- owner page ---
const METHODS = [['onemate', 'OneMate price'], ['today', 'What the page shows today'], ['sold_alone', 'eBay sold alone'], ['tcg_alone', 'TCGplayer alone']];
const line = (key, label, s) => (s && s.n ? { key, label, n: s.n, miss: s.mae, runs: s.bias, within20: s.w20 } : null);
const block = (title, b, methods = METHODS) => {
  const rows = methods.map(([k, l]) => line(k, l, b && b[k])).filter(Boolean);
  return rows.length ? { title, rows, notPriced: (b && b.not_priced) || 0 } : null;
};
const LANG = { en: 'English', ja: 'Japanese' };

// model: onemate_price_model.json -> what the owner page lists (nothing invented: a block with no checkpoints is left out)
export function sourceReport(model) {
  if (!model || !model.walk_forward) return null;
  const langs = ['en', 'ja'].map(lang => {
    const w = model.walk_forward[lang] || {}, cm = (model.cardmarket || {})[lang] || {};
    const blocks = [
      block('Every checkpoint', w.all),
      block('Cards with 3 or more sale days', (w.by_sales || {})['3+ sale days']),
      block('Cards with 1 or 2 sale days', (w.by_sales || {})['1-2 sale days']),
      block('With its own sales hidden (how good an estimate is)', w.estimate, [['onemate', 'OneMate estimate'], ['tcg_alone', 'TCGplayer alone']]),
    ].filter(Boolean);
    const cardmarket = cm.with_cardmarket && cm.with_cardmarket.n ? {
      n: cm.n, horizon: cm.horizon_days,
      rows: [line('with', 'Price, with Cardmarket', cm.with_cardmarket), line('without', 'Price, without it', cm.without_cardmarket),
        line('est_with', 'Estimate, with Cardmarket', cm.estimate_with_cardmarket), line('est_without', 'Estimate, without it', cm.estimate_without_cardmarket),
        line('alone', 'Cardmarket alone', cm.cardmarket_alone_levelled)].filter(Boolean),
    } : (cm.n != null ? { n: cm.n, rows: [] } : null);
    const counts = model.counts || {};
    return { lang, label: LANG[lang], checkpoints: w.checkpoints || 0, printings: w.printings || 0, blocks, cardmarket,
      inUse: ((model.in_use || {})[lang] || []).map(s => SOURCE[s] || s),
      waiting: Object.entries(model.not_in_use || {}).filter(([k]) => k.startsWith(lang + ':')).map(([k, why]) => ({ source: SOURCE[k.split(':')[1]] || k, why })),
      priced: { sales: counts[lang + ':sales'] || 0, estimate: counts[lang + ':estimate'] || 0, disagree: counts[lang + ':sources_disagree'] || 0, none: counts[lang + ':no_source_in_use'] || 0 },
      confidence: ((model.confidence || {})[lang] || []).map(([, label, miss, n]) => ({ label: CONFIDENCE[label] || label, miss, n })) };
  });
  return { built: model.built, version: model.v, horizon: (model.config || {}).horizon_days, langs };
}

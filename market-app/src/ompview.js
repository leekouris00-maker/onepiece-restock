// The OneMate price (1 Jan 2027): what the card page and the owner page show from onemate_price.py's files.
// No React here, so tests/onemate-price-view.mjs can check the wording and who sees what.
//
// onemate_price/<set>.json  {v, built, fx, items: {key: {p, b, c, src: [[source, its figure, at eBay's level, share]],
//                            sold: [sale days, days since the newest], f: [flags]}}}   (US$)
//   since 2 Jan 2027 (v 2)   cf: the rating (price_confidence.py), r: [low, high], ms: typical miss %, ev: [sales, sale days,
//                            days since the newest, spread], au / os: [middle, sales, days since the newest] of its
//                            Australian / overseas sales, ch: {7 | 30 | 90: [change %, sales since]}; and for a card with
//                            no price: {p: null, no: why, ev, obs: [[day, US$]]}
// onemate_price_model.json  the record behind it: each source's accuracy, what is in use, what is still waiting.
//
// Rules this file keeps: a price with none of the card's own sales in it is called an estimate, every time; a guide's
// own figure is always shown beside the figure it was moved to; nothing is shown for a card whose sources disagree.

export const PRICE_LIVE = false;      // false = testers only (src/beta.jsx)
// May an estimate (no sales of the card's own in it) be a card page's main figure? It is always called an estimate.
// Lee hasn't decided this for the public page (1 Jan 2027); false = such a card keeps the figure it leads with today.
export const ESTIMATE_LEADS = true;
export const SOURCE = { sold: 'eBay sold', tcg: 'TCGplayer', cm: 'Cardmarket' };
export const WHERE = { sold: 'this exact printing, last 90 days', tcg: 'US market price', cm: 'Europe, 30-day average' };
// 1 Jan 2027 (Lee): the OneMate price doesn't name where its figures come from. A card page says what KIND of figure
// each one is (sales of the card itself, a price guide and its market) and nothing more. The names above are for the
// owner: the Owner dashboard's Price sources, and the owner's own view of a card page (named: true).
// This is only about the OneMate price. The page's other sections keep their own credits (the TCGplayer credit line,
// the "Last sold on eBay" box with its links): those show that source's own data and say so.
export const PLAIN = { sold: 'Recent sales', tcg: 'US price guide', cm: 'Europe price guide' };
export const PLAIN_WHERE = { sold: 'this exact printing, last 90 days', tcg: 'market price', cm: '30-day average' };
const kinds = src => { const s = src.some(x => x[0] === 'sold'), g = src.some(x => x[0] !== 'sold'); return s && g ? 'from recent sales and price guides' : s ? 'from recent sales' : 'from price guides'; };
export const CONFIDENCE = { very_high: 'Very high', high: 'High', moderate: 'Moderate', limited: 'Limited', low: 'Low', insufficient: 'Insufficient data' };
export const TONE = { very_high: 'up', high: 'up', moderate: null, limited: 'warn', low: 'warn', insufficient: 'warn' };
const FLAG = {
  sales_old: 'Its own sales are over 30 days old, so the price guides count for more here.',
  guides_far_from_sales: 'The price guides are far from what this card has sold for, so only its own sales are used.',
  thin_move: 'Unusual price movement on few recent sales. It may not hold.',
  source_missing: 'One of the sources this price usually uses has gone quiet, so it rests on the others and is less certain.',
};
const days = n => (n === 1 ? '1 sale day' : `${n} sale days`);
const ago = n => (n === 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`);

const few = n => ({ 1: 'one', 2: 'two', 3: 'three', 4: 'four' }[n] || String(n));
const nSales = n => `${few(n)} matching sale${n === 1 ? '' : 's'}`;
// The rating in one sentence: the word, and what it rests on. Files from before 2 Jan 2027 have no rating: null.
// What counts against a price is said in the order it weighs (price_confidence.py): how far apart, how few, how old.
export function confidenceWhy(e) {
  if (!e || !e.cf || !e.ev) return null;
  const [n, d, age, spread] = e.ev;
  if (e.cf === 'insufficient') return `Too few sales to rate: only ${nSales(n)} ${n === 1 ? 'was' : 'were'} found${n > d ? `, on ${few(d)} day${d === 1 ? '' : 's'}` : ''}.`;
  const but = [spread >= 0.25 ? 'their prices vary a lot' : null, d < 6 ? `they fall on only ${few(d)} days` : null, age > 30 ? `the newest is ${age} days old` : null].filter(Boolean);
  const on = `${CONFIDENCE[e.cf]} confidence based on ${nSales(n)}${age <= 30 ? ' in the last 90 days' : ''}`;
  if (e.cf === 'low' && !e.ms && !but.length) return `${on}. Not enough history yet to check how well prices like this one hold up.`;
  return but.length ? `${on}, but ${but.length > 1 ? but.slice(0, -1).join(', ') + ' and ' + but[but.length - 1] : but[0]}.` : `${on}.`;
}
// Is this a figure to call something cheap against? Not an estimate, not a low or missing rating.
export const firm = e => !!e && e.p > 0 && e.b === 'sales' && !['low', 'insufficient'].includes(e.cf);

// The figures beside the price, for "More about this price". Each is there only when there is enough to say it.
export function facts(e, { money }) {
  if (!e || !(e.p > 0)) return [];
  const out = [], add = (key, label, value, sub) => out.push({ key, label, value, sub: sub || null });
  if (e.r) add('range', 'Likely range', `${money(e.r[0])} to ${money(e.r[1])}`, 'about half of cards rated like this went on to sell inside it');
  if (e.ev) add('sales', 'Matching sales, 90 days', String(e.ev[0]), `on ${e.ev[1]} day${e.ev[1] === 1 ? '' : 's'}, the newest ${ago(e.ev[2])}`);
  if (e.au) add('au', 'Sold in Australia', money(e.au[0]), `middle of ${e.au[1]} sales, the newest ${ago(e.au[2])}`);
  if (e.os) add('os', 'Sold overseas', money(e.os[0]), `middle of ${e.os[1]} sales, the newest ${ago(e.os[2])}`);
  if (e.b === 'sales' && !e.au) add('noau', 'Sold in Australia', 'Not enough yet', 'this price rests mostly on sales we can’t confirm as Australian');
  for (const n of ['7', '30', '90']) if (e.ch && e.ch[n]) add('ch' + n, `Change over ${n} days`, `${e.ch[n][0] > 0 ? '+' : e.ch[n][0] < 0 ? '−' : ''}${Math.abs(e.ch[n][0])}%`, `${e.ch[n][1]} sales in that time`);
  if (e.ms) add('miss', 'How close prices like this get', `within ${Math.round(e.ms)}%`, 'the typical gap to the next two weeks of sales, measured on past prices');
  return out;
}

// A card with no price, and why: { title, text, sales: [{ day, price }] }, or null when the file says nothing about it
const NO_PRICE = {
  too_few_sales: ['Not enough sales for a price', 'It takes sales on three different days to call it a price. These are the ones we have, as they are.'],
  sales_disagree: ['Its sales are too far apart', 'Recent sales of this card differ so much that one figure would mislead. Some may be another version or condition.'],
  sources_disagree: ['The evidence doesn’t agree', 'What this card sold for and what the price guides say are too far apart to combine, and its sales are too few or too mixed to go on alone.'],
};
export function noPrice(e, { money }) {
  const w = e && !(e.p > 0) && NO_PRICE[e.no];
  return w ? { title: w[0], text: w[1], sales: (e.obs || []).map(([day, p]) => ({ day, price: money(p) })) } : null;
}

// e: the card's entry or null; money: US$ -> display text; named: say which source each figure is (the owner only)
export function priceView(e, { money, named = false }) {
  if (!e || !(e.p > 0) || !Array.isArray(e.src) || !e.src.length) return null;
  // one or two sale days beside a guide: the guide does the work, so it is called an estimate like any other (2 Jan 2027)
  const thin = e.b === 'sales' && e.cf === 'insufficient', estimate = e.b !== 'sales' || thin, word = e.cf || e.c;
  // shares as whole percentages that add up to 100: the last one takes what the others leave
  const whole = e.src.map(x => Math.round(x[3] * 100));
  if (whole.length > 1) whole[whole.length - 1] = 100 - whole.slice(0, -1).reduce((a, b) => a + b, 0);
  const sources = e.src.map(([key, own, level], i) => ({
    key, label: (named ? SOURCE : PLAIN)[key] || (named ? key : 'Price guide'), where: (named ? WHERE : PLAIN_WHERE)[key] || '', own: money(own),
    moved: key !== 'sold' && Math.abs(level - own) >= 0.005 ? money(level) : null,        // a card's own sales are never moved
    share: e.src.length > 1 ? `${whole[i]}%` : null,
  }));
  const notes = [];
  if (thin) notes.push('It has sold on too few days for a price of its own, so this is an estimate that leans on price guides.');
  else if (estimate) notes.push('No sales of this exact printing are on record, so this is an estimate from price guides, not a sold price.');
  if (e.sold) notes.push(`Its own sales: ${days(e.sold[0])}, the newest ${ago(e.sold[1])}.`);
  (e.f || []).forEach(f => { if (FLAG[f]) notes.push(FLAG[f]); });
  return {
    title: estimate ? 'OneMate estimate' : 'OneMate price', estimate, price: money(e.p),
    from: named ? `from ${e.src.length} source${e.src.length === 1 ? '' : 's'}` : kinds(e.src), named,
    confidence: !estimate && word && CONFIDENCE[word] ? { label: CONFIDENCE[word], tone: TONE[word] } : null,
    why: confidenceWhy(e), sources, notes,
  };
}

// --- one main figure on a card page (1 Jan 2027) ---
// A tester's card page showed three figures for one card: "Selling for now" on top, this price in a panel further down
// and Market intelligence's own value under that. Where a card has a OneMate price, that is the page's one figure now,
// and everything else on the page is the evidence for it (app/card/[k].jsx, src/marketintel.jsx).

// English catalogue cards only: a Japanese card's page has no main figure, and hand-added cards aren't priced here.
export const canLead = card => !!card && card.t === 'card' && !card.mine && !card.jp && !card.x;

// The figure that leads the page, or null: then the page leads with what it always has.
// e: the card's entry. held: its sold prices are on hold. us / lowest: TCGplayer's market price and cheapest listing (US$).
export function headline(e, { money, held = false, us = null, lowest = null, named = false } = {}) {
  if (held) return null;
  const v = priceView(e, { money, named });
  if (!v || (v.estimate && !ESTIMATE_LEADS)) return null;
  // the strip under the figure: each source's own figure first, then the page's other facts up to three cells
  const cells = v.sources.map(s => ({ key: s.key, label: s.label, value: s.own, sub: s.share ? `${s.share} of the price` : null }));
  if (us != null && !v.sources.some(s => s.key === 'tcg')) cells.push({ key: 'us', label: named ? SOURCE.tcg : PLAIN.tcg, value: money(us), sub: 'not counted' });
  if (cells.length < 3) cells.push(e.sold ? { key: 'days', label: 'Days with a sale', value: String(e.sold[0]), sub: `newest ${ago(e.sold[1])}` }
    : { key: 'days', label: named ? 'eBay sales' : 'Sales on record', value: 'None yet' });
  if (cells.length < 3 && lowest != null) cells.push({ key: 'low', label: 'Lowest in the US', value: money(lowest) });
  return {
    usd: e.p, estimate: v.estimate, price: v.price, title: v.title, confidence: v.confidence, cells,
    // the word is beside the figure already, so the sentence under it starts at "Based on"; a change on fewer than five sales
    // is in the details, not the headline
    why: v.why && v.why.replace(/^.* confidence based on/, 'Based on'), firm: firm(e), moved30: e.ch && e.ch['30'] && e.ch['30'][1] >= 5 && !(e.f || []).includes('thin_move') ? e.ch['30'][0] : null,
    label: v.estimate ? (e.b === 'sales' ? 'OneMate estimate · too few sales for a price' : 'OneMate estimate · from price guides, not a sold price') : `OneMate price · ${v.from}`,
    src: v.estimate ? 'OneMate estimate' : 'OneMate price',       // what the page's tools call the figure they start from
  };
}

// Resale scenarios (market_intel's, US$) set around the page's figure, the way src/recent.js places the 90-day spread
// around what a card sells for now: the spread is the card's own, the middle is the one figure the page shows.
// Not for an estimate (nothing of the card's own to place a spread around), and not when the two are 2.5x apart.
export function around(sc, h) {
  if (!sc || !h || h.estimate || !(h.usd > 0) || !(sc.typical > 0)) return sc;
  const k = h.usd / sc.typical;
  if (k > 2.5 || k < 0.4) return sc;
  const r = x => Math.round(x * k * 100) / 100;
  return { ...sc, conservative: r(sc.conservative), typical: r(sc.typical), optimistic: r(sc.optimistic), around: true };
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

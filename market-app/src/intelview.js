// What a card page shows from market_intel/<set>.json, and who sees which part (upgrade 6, 20 Dec 2026).
// No React here, so tests/intel-view.mjs can check the Free / Pro split.
//
// Free:  estimated market value, number of verified sales, the confidence label, last confirmed sale.
// Pro:   typical selling range, the confidence score and its reasons, sales activity, 7 / 30 / 90-day movement,
//        volatility, the 7 / 30-day values, the sales behind it, and the buying guide.
// Everyone, always: accuracy warnings. A warning that a price may belong to another printing, that only a few
// sales back the value, that prices are inconsistent, that a sale looks out of line or that the data is old is
// never behind the lock. Only the market-reading extras (asking vs sold, thin moves, latest-sale spikes) are Pro.

export const INTEL_LIVE = false;      // false = testers only (src/beta.jsx), like the other tools still being proven
export const ESSENTIAL = new Set(['printing', 'few', 'inconsistent', 'outlier_high', 'outlier_low', 'stale', 'offers', 'dupes']);
export const TONE = { very_high: 'up', high: 'up', moderate: null, limited: 'warn', insufficient: 'down' };
export const INSUFFICIENT = 'Insufficient market data';

export const agoDays = n => (n == null ? null : n === 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`);
export const signed = p => (p == null ? null : `${p > 0 ? '+' : p < 0 ? '−' : ''}${Math.abs(p).toFixed(1)}%`);

// e: the card's entry (or null); pro: may see the Pro rows. money: US$ -> display text.
export function view(e, { pro, money }) {
  if (!e) return { state: 'none', title: INSUFFICIENT, note: 'No completed sales of this exact printing on record yet.', rows: [], warnings: [], locked: [] };
  const v = e.w && e.w['90'];
  const warnings = (e.warn || []).filter(w => pro || ESSENTIAL.has(w[0])).map(w => ({ code: w[0], text: w[1], essential: ESSENTIAL.has(w[0]) }));
  const hidden = (e.warn || []).length - warnings.length;
  const n = (e.n && e.n.confirmed && e.n.confirmed['90']) || 0;
  const rows = [], locked = [];
  const add = (key, label, value, opt = {}) => { if (opt.pro && !pro) locked.push({ key, label }); else rows.push({ key, label, value, ...opt }); };
  if (!e.ok) {
    const why = n ? `${n} confirmed sale${n === 1 ? '' : 's'} in 90 days; a value needs 3.`
      : e.looked != null ? `eBay searched ${agoDays(e.looked)}: no confirmed sales of this exact printing in 90 days.` : 'No confirmed sales of this exact printing in 90 days.';
    add('sales', 'Verified sales', String(n));
    if (e.last) add('last', 'Last confirmed sale', agoDays(e.age));
    add('activity', 'Sales activity', e.liq.label + (e.liq.at_least ? ' or better' : ''), { pro: true });
    return { state: 'insufficient', title: INSUFFICIENT, note: why, rows, warnings, locked, hidden, band: e.conf.band, score: pro ? e.conf.score : null };
  }
  add('value', 'Estimated market value', money(v.estimate), { strong: true });
  add('range', v.range_kind === 'quartiles' ? 'Typical selling range' : 'Observed range (3 sales)', `${money(v.low)}–${money(v.high)}`, { pro: true });
  add('confidence', 'Confidence', pro ? `${e.conf.label} · ${e.conf.score}/100` : e.conf.label, { tone: TONE[e.conf.band] });
  add('sales', 'Verified sales', `${n}${e.liq.partial ? ` of ${e.liq.n90} reported` : ''}`);
  add('activity', 'Sales activity', e.liq.label + (e.liq.at_least ? ' or better' : ''), { pro: true });
  const m30 = e.mom && e.mom.c ? e.mom.c['30'] : null;
  add('move', '30-day movement', m30 == null ? 'Insufficient data' : signed(m30), { pro: true, tone: m30 == null ? null : m30 > 0 ? 'up' : m30 < 0 ? 'down' : null, trend: e.mom ? e.mom.label : null });
  add('last', 'Last confirmed sale', agoDays(e.age));
  return { state: 'ok', title: null, rows, warnings, locked, hidden, band: e.conf.band, score: pro ? e.conf.score : null };
}

// the expanded evidence (Pro): windows, confidence parts, movement, sales
export function evidence(e, { money }) {
  if (!e) return null;
  const win = ['7', '30', '90'].map(d => { const w = e.w[d]; return { days: d, n: e.n.confirmed[d], value: w ? money(w.estimate) : null, median: w ? money(w.median) : null, range: w ? `${money(w.low)}–${money(w.high)}` : null }; });
  const mom = ['7', '30', '90'].map(d => ({ days: d, text: e.mom.c[d] == null ? 'Insufficient data' : signed(e.mom.c[d]) }));
  return { win, mom, why: e.conf.why.map(([code, pts, max, text]) => ({ code, pts, max, text })), cap: e.conf.cap,
    trend: e.mom.label, basis: e.mom.basis, vol: e.mom.vol, hi: e.mom.hi, lo: e.mom.lo, historyDays: e.mom.days,
    liq: e.liq, counts: e.n, ask: e.ask || null,
    sales: (e.ev || []).map(([day, price, offer, ph, id]) => ({ day, price: money(price), offer: !!offer, photo: !!ph, url: id ? `https://www.ebay.com/itm/${id}` : null })) };
}

// The sales behind one Top Pick (20 Dec 2026). m: the pick's "market" snapshot, frozen when the pick was checked
// (pick_evidence.market_snapshot): every sale in it was photo-matched to this exact printing, ungraded, and accepted
// offers were left out. Same engine and wording as a card page, but only this pick's own check, so it can never
// disagree with the pick about which sales were counted. null when the pick carries no snapshot (older picks).
export function pickView(m, { money }) {
  if (!m || m.v !== 1 || !m.w || !m.n || !m.conf) return null;
  const v = m.w['90'], n = m.n['90'] || 0;
  const rows = [{ key: 'sales', label: 'Photo-matched sales', value: `${n} in 90 days` }];
  if (m.ok && v) rows.push({ key: 'range', label: v.range_kind === 'quartiles' ? 'Typical selling range' : 'Observed range (3 sales)', value: `${money(v.low)}–${money(v.high)}` });
  rows.push({ key: 'confidence', label: 'Confidence', value: `${m.conf.label} · ${m.conf.score}/100`, tone: TONE[m.conf.band] });
  if (m.last) rows.push({ key: 'last', label: 'Newest sale', value: m.age === 0 ? 'the day it was checked' : `${m.age} day${m.age === 1 ? '' : 's'} before the check` });
  return { rows, checked: m.day,
    warnings: (m.warn || []).map(w => ({ code: w[0], text: w[1] })),
    win: ['7', '30', '90'].map(d => { const w = m.w[d]; return { days: d, n: m.n[d] || 0, median: w ? money(w.median) : null, range: w ? `${money(w.low)}–${money(w.high)}` : null }; }),
    why: (m.conf.why || []).map(([code, pts, max, text]) => ({ code, pts, max, text })), cap: m.conf.cap || null,
    sales: (m.ev || []).map(([day, price, id]) => ({ day, price: money(price), url: id ? `https://www.ebay.com/itm/${id}` : null })),
    sc: m.ok ? m.sc : null, fx: m.fx };
}

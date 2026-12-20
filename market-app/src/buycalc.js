// Maximum purchase price calculator (upgrade 6, 20 Dec 2026). Plain maths, no React, so tests/buy-calc.mjs runs it.
// Everything is in A$. Two different percentages, never mixed up:
//   profit margin = profit / resale price        (how much of the sale you keep)
//   ROI           = profit / purchase price      (what your money earned)
// A 20% margin is a 25% ROI or more, never the same number.
//
// Resale proceeds = resale price - selling fee (% of the price + a fixed fee) - postage - packaging - other costs.
// Break-even purchase = proceeds (pay this and you make nothing).
// Maximum purchase for a margin m = proceeds - m x resale price.
// No fee is built in here: presets come from market_config.json and the person can change every figure.

export const toNum = v => {
  if (typeof v === 'number') return v;
  const s = String(v ?? '').trim().replace(',', '.');
  return s === '' ? 0 : /^-?\d*\.?\d+$/.test(s) || /^-?\d+\.$/.test(s) ? Number(s) : NaN;
};
const r2 = x => Math.round((x + Number.EPSILON) * 100) / 100;

// what's wrong with the assumptions: [] when they can be used
export function problems(a) {
  const out = [];
  const pct = (k, name) => { const v = toNum(a[k]); if (!Number.isFinite(v) || v < 0 || v >= 100) out.push(`${name} must be between 0 and 99%`); };
  const amt = (k, name) => { const v = toNum(a[k]); if (!Number.isFinite(v) || v < 0) out.push(`${name} can't be negative or blank text`); };
  pct('margin', 'Profit margin'); pct('feePct', 'Selling fee');
  amt('feeFixed', 'Fixed fee'); amt('postage', 'Postage'); amt('packaging', 'Packaging'); amt('other', 'Other costs');
  if (!out.length && toNum(a.margin) + toNum(a.feePct) >= 100) out.push('Margin and selling fee together leave nothing to buy with');
  return out;
}

// resale: the price you expect to sell for (A$). Returns null when it or the assumptions can't be used.
export function plan(resale, a) {
  const p = toNum(resale);
  if (!Number.isFinite(p) || p <= 0 || problems(a).length) return null;
  const m = toNum(a.margin) / 100;
  const fees = p * toNum(a.feePct) / 100 + toNum(a.feeFixed);
  const costs = toNum(a.postage) + toNum(a.packaging) + toNum(a.other);
  const proceeds = p - fees - costs;
  const maxBuy = proceeds - m * p;
  const ok = maxBuy > 0;
  const profit = ok ? proceeds - maxBuy : null;
  return { resale: r2(p), fees: r2(fees), costs: r2(costs), proceeds: r2(proceeds), breakEven: r2(Math.max(0, proceeds)),
    maxBuy: ok ? r2(maxBuy) : null, profit: ok ? r2(profit) : null, margin: ok ? r2(m * 100) : null,
    roi: ok ? r2(profit / maxBuy * 100) : null, viable: ok && proceeds > 0 };
}

// buying at a known price (a listing's delivered total): what's left, as a margin and as an ROI
export function outcome(resale, buy, a) {
  const b = toNum(buy), base = plan(resale, { ...a, margin: 0 });
  if (!base || !Number.isFinite(b) || b <= 0) return null;
  const profit = base.proceeds - b;
  return { ...base, buy: r2(b), profit: r2(profit), margin: r2(profit / base.resale * 100), roi: r2(profit / b * 100), under: r2(base.breakEven - b) };
}

export const SCENARIOS = [['conservative', 'Conservative'], ['typical', 'Typical'], ['optimistic', 'Optimistic']];
// sc: market_intel's scenarios in US$ ({conservative, typical, optimistic, basis, n}); fx: US$ -> A$
export function scenarioPlans(sc, fx, a, buy) {
  if (!sc || !fx) return null;
  return SCENARIOS.map(([k, label]) => {
    const resale = r2(sc[k] * fx);
    return { key: k, label, resale, plan: plan(resale, a), at: buy != null ? outcome(resale, buy, a) : null };
  });
}

// assumptions from market_config.json (null when it couldn't be loaded: then nothing is pre-filled as a fee)
export function defaults(cfg, saved = {}) {
  const sel = cfg && cfg.selling ? (saved.selling === 'custom' ? 'custom' : saved.selling && cfg.selling[saved.selling] ? saved.selling : cfg.default_selling) : 'custom';
  const s = cfg && cfg.selling && cfg.selling[sel];
  const pick = (k, d) => (saved[k] != null && saved[k] !== '' ? saved[k] : d);
  return { selling: s ? sel : 'custom', margin: pick('margin', cfg ? cfg.margin_pct : 20),
    feePct: s ? s.fee_pct : pick('feePct', ''), feeFixed: s ? s.fee_fixed : pick('feeFixed', ''),
    postage: pick('postage', cfg ? cfg.postage_out : ''), packaging: pick('packaging', cfg ? cfg.packaging : ''), other: pick('other', cfg ? cfg.other : 0) };
}

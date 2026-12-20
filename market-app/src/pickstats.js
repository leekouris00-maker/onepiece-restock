// Top Pick accuracy dashboard maths (upgrade 6, 20 Dec 2026). No React: tests/pick-stats.mjs runs it.
// Input: rows of pick_records, pick_followups and pick_flags (owner-only tables). Every percentage comes back as
// { n, of, pct } so the page always shows its denominator, and unresolved recommendations are never folded into a rate.

export const HORIZONS = [1, 7, 14, 30, 60, 90];          // 6B: 24 hours and 60 days added
export const horizonLabel = h => (h === 1 ? '24 hours' : `${h} days`);
// A rate from fewer assessed recommendations than this is shown with a small-sample warning (6B).
export const SMALL_SAMPLE = 20;
export const OUTCOMES = { supported_value: 'Supported value', break_even: 'Approximately break-even', below_cost: 'Below purchase cost',
  incorrect_printing: 'Incorrect printing', insufficient_evidence: 'Insufficient subsequent evidence', pending: 'Pending assessment' };
export const RANGES = [['Under A$25', 0, 25], ['A$25–50', 25, 50], ['A$50–100', 50, 100], ['A$100–250', 100, 250], ['A$250+', 250, Infinity]];
const BANDS = [['Very high (90–100)', 90], ['High (75–89)', 75], ['Moderate (60–74)', 60], ['Limited (40–59)', 40], ['Insufficient (under 40)', 0]];

export const rate = (n, of) => ({ n, of, pct: of ? Math.round(n / of * 1000) / 10 : null });
export const median = xs => { const v = xs.filter(x => x != null && Number.isFinite(Number(x))).map(Number).sort((a, b) => a - b); if (!v.length) return null; const m = v.length >> 1; return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2; };

// the flag in force for each record: the newest one, unless it is 'cleared'
export function flagsOf(flags) {
  const out = {};
  for (const f of [...(flags || [])].sort((a, b) => String(a.flagged_at).localeCompare(String(b.flagged_at)))) {
    if (f.reason === 'cleared') delete out[f.record_id]; else out[f.record_id] = f;
  }
  return out;
}

// one line per recommendation at a horizon: its record, the follow-up (if written), the flag and the outcome shown
export function resolve(records, followups, flags, horizon, now = Date.now()) {
  const fu = {}, fl = flagsOf(flags);
  for (const f of followups || []) if (f.horizon_days === horizon) fu[f.record_id] = f;
  return (records || []).map(r => {
    const f = fu[r.id] || null, flag = fl[r.id] || null;
    const due = now >= Date.parse(r.published_at) + horizon * 864e5;
    const outcome = flag && flag.reason === 'incorrect_printing' ? 'incorrect_printing' : f ? f.outcome : 'pending';
    return { r, f, flag, due, outcome, measured: f ? f.outcome : null };
  });
}

// days: a number of days back from now (0 = all time), or { from, to } in milliseconds (either may be null)
export function inRange(records, days, now = Date.now()) {
  if (days && typeof days === 'object') {
    const { from, to } = days;
    return (records || []).filter(r => { const t = Date.parse(r.published_at); return (from == null || t >= from) && (to == null || t < to); });
  }
  return days ? (records || []).filter(r => now - Date.parse(r.published_at) <= days * 864e5) : (records || []);
}
const mean = xs => { const v = xs.filter(x => x != null && Number.isFinite(Number(x))).map(Number); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
const r1 = x => (x == null ? null : Math.round(x * 10) / 10);

function block(lines) {
  const assessed = lines.filter(l => ['supported_value', 'break_even', 'below_cost'].includes(l.outcome));
  const n = assessed.length;
  const kept = assessed.filter(l => l.f && l.f.discount_supported != null);
  return {
    total: lines.length, eligible: lines.filter(l => l.due).length,
    awaiting: lines.filter(l => l.outcome === 'pending').length,
    notDue: lines.filter(l => l.outcome === 'pending' && !l.due).length,
    insufficient: lines.filter(l => l.outcome === 'insufficient_evidence').length,
    assessed: n,
    printingErrors: rate(lines.filter(l => l.outcome === 'incorrect_printing').length, lines.length),
    flagged: lines.filter(l => l.flag).length,
    keptDiscount: rate(kept.filter(l => l.f.discount_supported).length, kept.length),
    aboveCost: rate(assessed.filter(l => l.outcome === 'supported_value').length, n),
    breakEven: rate(assessed.filter(l => l.outcome === 'break_even').length, n),
    belowCost: rate(assessed.filter(l => l.outcome === 'below_cost').length, n),
    medianNet: median(assessed.map(l => l.f.net_outcome_aud)),
    medianError: median(assessed.map(l => l.f.valuation_error_pct)),
    medianAbsError: median(assessed.map(l => (l.f.valuation_error_pct == null ? null : Math.abs(l.f.valuation_error_pct)))),
    // ---- upgrade 6B ----
    positiveNet: rate(assessed.filter(l => l.f.net_outcome_aud != null && l.f.net_outcome_aud > 0).length, assessed.filter(l => l.f.net_outcome_aud != null).length),
    medianSavings: median(lines.map(l => l.r.savings)),                       // what was claimed, across everything published
    // valuation error in A$: value claimed at publication minus the later median (plus = we valued it too high)
    meanAbsErrorAud: r1(mean(assessed.map(l => (l.r.worth == null || l.f.median_aud == null ? null : Math.abs(l.r.worth - l.f.median_aud))))),
    largestOver: extreme(assessed, 1), largestUnder: extreme(assessed, -1),
    best: byNet(assessed, -1), worst: byNet(assessed, 1),
    avgEvidence: r1(mean(assessed.map(l => l.f.outcome_confidence))),
    wrongHighConfidence: lines.filter(l => l.outcome === 'incorrect_printing' && l.r.confidence != null && l.r.confidence >= 75).length,
    smallSample: n > 0 && n < SMALL_SAMPLE,
  };
}
// the assessed recommendation valued furthest too high (sign 1) or too low (sign -1), or null when none erred that way
function extreme(assessed, sign) {
  const v = assessed.filter(l => l.f.valuation_error_pct != null && l.f.valuation_error_pct * sign > 0).sort((a, b) => (b.f.valuation_error_pct - a.f.valuation_error_pct) * sign)[0];
  return v ? { id: v.r.id, title: v.r.title || v.r.listing_id, pct: v.f.valuation_error_pct, worth: v.r.worth, median: v.f.median_aud } : null;
}
function byNet(assessed, dir) {
  const v = assessed.filter(l => l.f.net_outcome_aud != null).sort((a, b) => (a.f.net_outcome_aud - b.f.net_outcome_aud) * dir)[0];
  return v ? { id: v.r.id, title: v.r.title || v.r.listing_id, net: v.f.net_outcome_aud, outcome: v.outcome } : null;
}

const groupers = {
  confidence: l => (l.r.confidence == null ? 'Not scored' : BANDS.find(b => l.r.confidence >= b[1])[0]),
  algo: l => l.r.algo || 'unknown',
  valuation: l => (l.f && l.f.engine_version ? `Valuation engine ${l.f.engine_version}` : l.r.algo_versions && l.r.algo_versions.valuation_engine ? `Valuation engine ${l.r.algo_versions.valuation_engine}` : 'Not recorded'),
  matcher: l => (l.r.algo_versions ? `Printing ${l.r.algo_versions.printing_matcher || '?'} · image ${l.r.algo_versions.image_matcher || '?'}` : 'Not recorded'),
  price: l => (l.r.total == null ? 'Unknown' : RANGES.find(g => l.r.total >= g[1] && l.r.total < g[2])[0]),
  language: l => (l.r.lang === 'ja' ? 'Japanese' : l.r.lang === 'en' ? 'English' : 'Unknown'),
  rarity: l => l.r.rarity || 'Unknown',
  liquidity: l => ({ very_active: 'Very active', active: 'Active', moderate: 'Moderate', slow: 'Slow', rare: 'Rarely traded' }[l.r.liquidity] || 'Insufficient data'),
};
export const GROUPS = [['confidence', 'By confidence band'], ['algo', 'By algorithm version'], ['valuation', 'By valuation engine version'],
  ['matcher', 'By matcher versions'], ['price', 'By card price range'],
  ['language', 'English vs Japanese'], ['rarity', 'By rarity'], ['liquidity', 'By liquidity']];

export function summary(records, followups, flags, { horizon = 30, days = 0, kind = 'top', now = Date.now() } = {}) {
  const recs = inRange((records || []).filter(r => !kind || r.kind === kind), days, now);
  const lines = resolve(recs, followups, flags, horizon, now);
  const by = {};
  for (const [k] of GROUPS) {
    const g = {};
    for (const l of lines) (g[groupers[k](l)] = g[groupers[k](l)] || []).push(l);
    by[k] = Object.entries(g).map(([name, ls]) => ({ name, ...block(ls) })).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  }
  return { horizon, days, kind, ...block(lines), by, lines,
    unresolved: lines.filter(l => l.outcome === 'pending' || l.outcome === 'insufficient_evidence') };
}

const csvCell = v => { const s = v == null ? '' : String(v); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export function toCsv(records, followups, flags) {
  const head = ['recommendation', 'kind', 'published_at', 'listing_id', 'printing', 'card_number', 'language', 'title', 'price_aud', 'postage_aud', 'gst_aud',
    'total_cost_aud', 'value_at_publication_aud', 'claimed_saving_aud', 'claimed_resale_profit_aud', 'confidence', 'supporting_sales', 'algorithm', 'rarity', 'liquidity',
    'flag', 'flag_note'];
  for (const h of HORIZONS) head.push(`d${h}_outcome`, `d${h}_later_sales`, `d${h}_median_aud`, `d${h}_vs_cost_pct`, `d${h}_net_aud`, `d${h}_valuation_error_pct`, `d${h}_discount_supported`);
  const fl = flagsOf(flags), rows = [head];
  for (const r of records || []) {
    const row = [r.rec_key, r.kind, r.published_at, r.listing_id, r.printing_key, r.num, r.lang, r.title, r.price, r.post, r.gst, r.total, r.worth, r.savings,
      r.resale_profit, r.confidence, r.sold_n, r.algo, r.rarity, r.liquidity, fl[r.id] ? fl[r.id].reason : '', fl[r.id] ? fl[r.id].note : ''];
    for (const h of HORIZONS) {
      const f = (followups || []).find(x => x.record_id === r.id && x.horizon_days === h);
      row.push(f ? f.outcome : 'pending', f ? f.n_sales : '', f ? f.median_aud : '', f ? f.change_vs_cost_pct : '', f ? f.net_outcome_aud : '', f ? f.valuation_error_pct : '',
        f && f.discount_supported != null ? (f.discount_supported ? 'yes' : 'no') : '');
    }
    rows.push(row);
  }
  return rows.map(r => r.map(csvCell).join(',')).join('\r\n');
}

// ---- rejection funnel (deal_funnel_days rows) ----
export function funnelSum(days, part) {
  const out = { stages: {}, first: {}, all: {}, examples: {}, words: {}, accepted: {}, runs: 0, n: 0 };
  for (const d of days || []) {
    const v = part === 'feed' ? d.feed : d.intake;
    if (!v) continue;
    out.n++; out.runs += d.runs || 0;
    if (part === 'feed' && out.n > 1) continue;                      // the feed is a snapshot: only the newest day's
    for (const k of ['stages', 'first', 'all', 'accepted']) for (const [a, n] of Object.entries(v[k] || {})) out[k][a] = (out[k][a] || 0) + n;
    for (const [a, eg] of Object.entries(v.examples || {})) if (!out.examples[a]) out.examples[a] = eg;
    for (const [a, w] of Object.entries(v.words || {})) if (!out.words[a]) out.words[a] = w;
  }
  return out;
}
export function funnelRows(sum, totalKey, labels, reviews) {
  const total = sum.stages[totalKey] || 0;
  const rv = {};
  for (const r of reviews || []) { const g = (rv[r.reason] = rv[r.reason] || { n: 0, strict: 0 }); g.n++; if (r.verdict === 'too_strict') g.strict++; }
  return Object.entries(sum.first).sort((a, b) => b[1] - a[1]).map(([code, n]) => ({ code, label: labels[code] || code, first: rate(n, total), all: rate(sum.all[code] || n, total),
    examples: sum.examples[code] || [], words: sum.words[code] || {}, reviewed: rv[code] ? rv[code].n : 0, tooStrict: rv[code] ? rv[code].strict : 0 }));
}

// Labels: the same words as deal_funnel.py (tests/pick-stats.mjs checks the two lists hold the same codes).
export const FUNNEL_STAGES = [['retrieved', 'Retrieved'], ['parsed', 'Successfully parsed'], ['numbered', 'Matched to a card number'],
  ['printing', 'Matched to an exact printing'], ['kept', 'Kept as good value']];
export const FUNNEL_REASONS = {
  language: 'Rejected for language', condition: 'Rejected for condition', grading: 'Rejected for grading', bundle: 'Rejected for bundles',
  postage: 'Rejected for missing postage', artwork: 'Rejected for ambiguous artwork', no_sales: 'Rejected for missing sales evidence',
  stale: 'Rejected for stale data', savings: 'Rejected for insufficient savings', profit: 'Rejected for insufficient estimated profit',
  seller: 'Rejected for seller requirements', no_number: 'No single card number in the title', no_printing: 'Card number didn’t match one exact printing',
  low_value: 'Card worth too little to be a deal', too_cheap: 'Too cheap to trust', not_card: 'Not a genuine single card',
  price: 'No Australian-dollar price', falling: 'Price falling', gone: 'Sold or ended', other: 'Other',
  proxy: 'Suspected proxy or custom card', dispersion: 'Rejected for prices too spread out',
  photo_unsure: 'Photo match inconclusive', owner_rejected: 'Rejected by the owner',
};
export const FUNNEL_ACCEPTED = { top: 'Accepted as Top Pick', solid: 'Accepted as Solid Value', board: 'On the deals board (lower tier)', eligible: 'Passes the rules, waiting for a live check',
  pending: 'Waiting for the owner’s approval' };
// Checks that keep a price on its own printing, language and kind of item. However many "too strict" reviews one
// collects, the page never suggests loosening it.
export const SAFETY = new Set(['language', 'artwork', 'no_printing', 'no_number', 'grading', 'bundle', 'condition', 'not_card', 'proxy', 'photo_unsure']);
// a filter is worth a second look only with enough manual reviews behind it, and never a safety check
export const REVIEW_MIN = 5, STRICT_SHARE = 0.5;
export const overStrict = row => !SAFETY.has(row.code) && row.reviewed >= REVIEW_MIN && row.tooStrict / row.reviewed >= STRICT_SHARE;

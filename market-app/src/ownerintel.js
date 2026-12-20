// Owner dashboard maths (upgrade 6B, 20 Dec 2026). No React: tests/owner-intel.mjs runs it.
// Input: rows of pipeline_runs, printing_conflicts, algorithm_versions, pick_records and pick_followups (owner-only
// tables). Nothing here invents a number: a count the data can't give comes back as null and the page shows a dash.
import { rate } from './pickstats.js';

export const TZ = 'Australia/Melbourne';
// times are stored in UTC and shown in Melbourne time
export const auTime = (iso, withTime = true) => {
  if (!iso) return '–';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '–';
  return d.toLocaleString('en-AU', { timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric', ...(withTime ? { hour: 'numeric', minute: '2-digit' } : {}) });
};
// the calendar day in Melbourne for a UTC time, as YYYY-MM-DD
export const auDay = ms => new Date(ms).toLocaleDateString('en-CA', { timeZone: TZ });
// midnight in Melbourne on a YYYY-MM-DD day, as a UTC time in milliseconds (handles daylight saving)
export function auMidnight(day) {
  const guess = Date.parse(day + 'T00:00:00Z');
  if (Number.isNaN(guess)) return null;
  for (const h of [-11, -10]) { const t = guess + h * 36e5; if (auDay(t) === day && auDay(t - 1) !== day) return t; }
  return guess - 10 * 36e5;
}

export const PRESETS = [['today', 'Today'], ['7', 'Last 7 days'], ['30', 'Last 30 days'], ['90', 'Last 90 days'], ['all', 'All time'], ['custom', 'Custom']];
// { from, to } in milliseconds for a preset (null = open-ended), or { error } for a custom range that can't be used
export function rangeOf(preset, custom = {}, now = Date.now()) {
  if (preset === 'all') return { from: null, to: null };
  if (preset === 'today') return { from: auMidnight(auDay(now)), to: null };
  if (preset === 'custom') {
    const ok = d => /^\d{4}-\d{2}-\d{2}$/.test(String(d || '')) && !Number.isNaN(Date.parse(d + 'T00:00:00Z'));
    if (!ok(custom.from) || !ok(custom.to)) return { error: 'Dates as YYYY-MM-DD, e.g. 2026-12-01' };
    if (custom.from > custom.to) return { error: 'The first day is after the last day' };
    return { from: auMidnight(custom.from), to: auMidnight(custom.to) + 864e5 };      // the last day is included
  }
  return { from: now - Number(preset) * 864e5, to: null };
}
export const within = (iso, range) => { const t = Date.parse(iso); return !Number.isNaN(t) && (range.from == null || t >= range.from) && (range.to == null || t < range.to); };

const add = (into, from) => { for (const [k, n] of Object.entries(from || {})) if (typeof n === 'number') into[k] = (into[k] || 0) + n; return into; };
const sumOf = (rows, pick) => rows.reduce((a, r) => a + (Number(pick(r)) || 0), 0);

// The runs of a period added up. The four populations stay four numbers:
//   results     search results, repeats included        duplicates  repeats inside one run
//   uniqueRuns  listings per run, added over the runs (one listing looked at in 40 runs counts 40 times here)
//   fresh       listings no earlier run had returned (null when no run could say)
// "of" for a share of new listings is fresh, never results or uniqueRuns.
export function runSum(runs) {
  const rs = runs || [];
  const known = rs.filter(r => r.populations && r.populations.new != null);
  const out = { runs: rs.length, runsWithNew: known.length,
    results: sumOf(rs, r => r.populations && r.populations.results), duplicates: sumOf(rs, r => r.populations && r.populations.duplicates),
    uniqueRuns: sumOf(rs, r => r.populations && r.populations.unique),
    uniqueKnown: sumOf(known, r => r.populations.unique),        // the looks made by the runs that could tell new from seen
    fresh: known.length ? sumOf(known, r => r.populations.new) : null,
    seenBefore: known.length ? sumOf(known, r => r.populations.seen_before) : null,
    firstNew: {}, firstAny: {}, kept: sumOf(rs, r => r.stages && r.stages.kept), latest: rs[0] || null };
  for (const r of known) add(out.firstNew, r.populations.first_new);
  for (const r of rs) add(out.firstAny, r.first_stop);
  const feed = out.latest && out.latest.populations;
  out.feed = feed ? { total: feed.feed, fresh: feed.feed_new, retained: feed.feed_retained } : null;
  out.accepted = (out.latest && out.latest.accepted) || {};
  return out;
}
// rejection rows for listings never seen before: each share is of the new listings only
export function newRows(sum, labels) {
  const of = sum.fresh || 0;
  return Object.entries(sum.firstNew).sort((a, b) => b[1] - a[1]).map(([code, n]) => ({ code, label: labels[code] || code, r: rate(n, of) }));
}

// Measured usage, added over the runs. Every figure is a count the job made itself; nothing is estimated.
export const USAGE = [['ebay_calls', 'eBay API requests'], ['sold_calls', 'CompsAPI sold searches (deal job)'], ['photo_checks', 'Listing photos checked'], ['language_reads', 'Photos read for language']];
export function usageSum(runs) {
  const rs = (runs || []).filter(r => r.usage);
  const out = { runs: rs.length, totals: {}, seconds: sumOf(rs, r => r.seconds), soldDay: null };
  for (const [k] of USAGE) out.totals[k] = sumOf(rs, r => r.usage[k]);
  // the day's CompsAPI allowance for deal checks: the highest "used today" any run in the newest day reported
  const day = rs.length ? auDay(Date.parse(rs[0].run_at)) : null;
  const today = rs.filter(r => auDay(Date.parse(r.run_at)) === day && r.usage.sold_day_cap);
  if (today.length) {
    const used = Math.max(...today.map(r => Number(r.usage.sold_day_used) || 0)), cap = Number(today[0].usage.sold_day_cap);
    out.soldDay = { day, used, cap, ...rate(used, cap), level: budgetLevel(used, cap) };
  }
  out.photoCapHit = rs.filter(r => r.usage.photo_cap && r.usage.photo_checks >= r.usage.photo_cap).length;
  return out;
}
// 70 / 85 / 95% of a configured budget
export const BUDGET_STEPS = [95, 85, 70];
export const budgetLevel = (used, cap) => { if (!cap) return null; const p = used / cap * 100; return BUDGET_STEPS.find(s => p >= s) || null; };

export const CONFLICT_KINDS = { language: 'English and Japanese share a sale', don: 'DON!! cards share a sale', jp_parallel: 'Japanese parallels share a sale',
  promo_regular: 'Promo and regular share a sale', alt_art: 'Different artwork shares a sale', different_card: 'Different cards share a sale', graded_in_raw: 'Graded sale in a raw price' };
export const CONFLICT_STATUS = { open: 'Open', reopened: 'Reopened (new shared sales)', investigating: 'Investigating', resolved: 'Resolved', not_a_conflict: 'Not a conflict' };
export const PIPELINES = { ledger: 'Market intelligence record', comps: 'Card page sold prices' };
export const isOpen = c => ['open', 'reopened', 'investigating'].includes(c.status);
// the largest change the shared sales make to any of the printings' medians, in percent (null when it can't be sized)
export const impactOf = c => { const v = Object.values(c.impact || {}).map(x => x && x.pct).filter(x => x != null).map(Math.abs); return v.length ? Math.max(...v) : null; };
export function conflictSum(rows) {
  const open = (rows || []).filter(isOpen);
  const by = {};
  for (const c of open) by[c.kind] = (by[c.kind] || 0) + 1;
  return { total: (rows || []).length, open: open.length, settled: (rows || []).length - open.length, byKind: by,
    live: open.filter(c => !c.quarantined).length,          // shared sales still counted in a price shown to members
    held: open.filter(c => c.quarantined).length };
}
export const conflictOrder = rows => [...(rows || [])].sort((a, b) => (isOpen(b) - isOpen(a)) || ((b.quarantined ? 0 : 1) - (a.quarantined ? 0 : 1)) || ((impactOf(b) || 0) - (impactOf(a) || 0)) || a.conflict_key.localeCompare(b.conflict_key));

// history: one line per Melbourne calendar month, newest first
export function history(records, followups, horizon = 30) {
  const fu = {};
  for (const f of followups || []) if (f.horizon_days === horizon) fu[f.record_id] = f;
  const months = {};
  for (const r of records || []) {
    const m = auDay(Date.parse(r.published_at)).slice(0, 7), g = (months[m] = months[m] || { month: m, published: 0, top: 0, solid: 0, assessed: 0, above: 0, below: 0, unresolved: 0 });
    g.published++; g[r.kind === 'top' ? 'top' : 'solid']++;
    const f = fu[r.id];
    if (f && f.outcome !== 'insufficient_evidence') { g.assessed++; if (f.outcome === 'supported_value') g.above++; if (f.outcome === 'below_cost') g.below++; } else g.unresolved++;
  }
  return Object.values(months).sort((a, b) => b.month.localeCompare(a.month)).map(g => ({ ...g, aboveRate: rate(g.above, g.assessed) }));
}

// versions in force (the newest first_seen per component), with how many earlier versions are on record
export function versionsNow(rows) {
  const by = {};
  for (const v of [...(rows || [])].sort((a, b) => String(a.first_seen).localeCompare(String(b.first_seen)))) (by[v.component] = by[v.component] || []).push(v);
  return Object.values(by).map(list => ({ ...list[list.length - 1], earlier: list.length - 1 })).sort((a, b) => a.component.localeCompare(b.component));
}

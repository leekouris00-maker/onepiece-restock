// Owner dashboard, "At a glance" (1 Jan 2027): the sums behind the charts. No React: tests/owner-glance.mjs runs it.
// Input: the answer of owner_overview() (supabase/2027-01-01b-owner-overview.sql) and the sums src/ownerintel.js and
// src/pickstats.js already make. Like them, nothing here invents a number: what the data can't give comes back null
// and the page shows a dash or leaves the part out.
import { auDay } from './ownerintel.js';

const DAY = 864e5;
const num = v => (v == null || Number.isNaN(Number(v)) ? null : Number(v));
// a Melbourne day (YYYY-MM-DD) moved by whole days
export const shiftDay = (day, by) => new Date(Date.parse(day + 'T00:00:00Z') + by * DAY).toISOString().slice(0, 10);

// The first and last Melbourne day of a period, for owner_overview(p_from, p_to). null = open (all time / up to today).
// "Last 7 days" is today and the six days before it, so a week has seven columns, not eight.
export function dayRange(preset, custom = {}, now = Date.now()) {
  const today = auDay(now);
  if (preset === 'all') return { from: null, to: null };
  if (preset === 'today') return { from: today, to: today };
  if (preset === 'custom') {
    const ok = d => /^\d{4}-\d{2}-\d{2}$/.test(String(d || '')) && !Number.isNaN(Date.parse(d + 'T00:00:00Z'));
    if (!ok(custom.from) || !ok(custom.to) || custom.from > custom.to) return { error: true };
    return { from: custom.from, to: custom.to };
  }
  const n = Math.max(1, Number(preset) || 30);
  return { from: shiftDay(today, -(n - 1)), to: today };
}

// the words for a period, used in tile captions ("in the last 30 days")
export function periodWords(preset, custom = {}) {
  if (preset === 'all') return 'since the start';
  if (preset === 'today') return 'today';
  if (preset === 'custom') return custom.from && custom.to ? `${dayLabel(custom.from)} to ${dayLabel(custom.to)}` : 'in this period';
  return `in the last ${preset} days`;
}
export function beforeWords(preset, days) {
  if (preset === 'today') return 'yesterday';
  return `the ${days} days before`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// "2026-12-25" -> "25 Dec"
export const dayLabel = day => { const [, m, d] = String(day).split('-'); return `${Number(d)} ${MONTHS[Number(m) - 1]}`; };

// One line per day with everything the charts plot. total = accounts in all by the end of that day.
export function daily(ov) {
  if (!ov || !Array.isArray(ov.series)) return [];
  let total = num(ov.people && ov.people.before) || 0;
  const cards = (ov.cards && ov.cards.by_day) || null, scans = (ov.scans && ov.scans.by_day) || null;
  return ov.series.map(r => {
    total += num(r.signups) || 0;
    return { day: r.day, signups: num(r.signups) || 0, active: num(r.active) || 0, total,
      cards: cards ? num(cards[r.day]) || 0 : null, scans: scans ? num(scans[r.day]) || 0 : null };
  });
}

// Columns get too thin to read past about two months of days, so longer periods are added up by week (Monday to
// Sunday would need a calendar; these are plain runs of 7 days ending on the last day, so the newest column is whole).
// mode 'sum' for counts made that day (sign-ups, cards), 'max' for a level (people active: the busiest day of the week).
export function buckets(rows, key, maxBars = 62, mode = 'sum') {
  const pts = rows.map(r => ({ from: r.day, to: r.day, v: r[key] == null ? 0 : r[key] }));
  if (pts.length <= maxBars) return { step: 1, pts };
  const step = 7, out = [];
  for (let end = pts.length; end > 0; end -= step) {
    const part = pts.slice(Math.max(0, end - step), end);
    out.unshift({ from: part[0].from, to: part[part.length - 1].to, v: mode === 'max' ? Math.max(...part.map(p => p.v)) : part.reduce((a, p) => a + p.v, 0) });
  }
  return { step, pts: out };
}
export const spanLabel = p => (p.from === p.to ? dayLabel(p.from) : `${dayLabel(p.from)} – ${dayLabel(p.to)}`);

// Axis ticks: 0 and two or three round numbers up to just past the biggest value. Counts stay whole.
export function ticks(max, whole = true) {
  const m = Math.max(whole ? 1 : 0.0001, max || 0);
  const raw = m / 3, mag = 10 ** Math.floor(Math.log10(raw)), f = raw / mag;
  let step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * mag;
  if (whole) step = Math.max(1, Math.round(step));
  const top = Math.ceil(m / step) * step, out = [];
  for (let v = 0; v <= top + step / 1e6; v += step) out.push(Math.round(v * 1e6) / 1e6);
  return { top, values: out };
}
// 1,284 / 12.9K / 4.2M
export function compact(v) {
  if (v == null) return '–';
  const a = Math.abs(v);
  if (a >= 1e6) return (v / 1e6).toFixed(a >= 1e7 ? 0 : 1).replace(/\.0$/, '') + 'M';
  if (a >= 1e4) return (v / 1e3).toFixed(a >= 1e5 ? 0 : 1).replace(/\.0$/, '') + 'K';
  return Math.round(v).toLocaleString('en-AU');
}

// A change against the days before. null when there is nothing fair to compare with (all time, or nothing before).
// From zero to something has no percentage, so it says "new" instead of a made-up figure.
export function change(now, prev) {
  const a = num(now), b = num(prev);
  if (a == null || b == null) return null;
  if (b === 0) return a === 0 ? { pct: 0, diff: 0, dir: 0 } : { pct: null, diff: a, dir: 1, fromZero: true };
  const pct = Math.round(((a - b) / b) * 1000) / 10;
  return { pct, diff: a - b, dir: pct > 0 ? 1 : pct < 0 ? -1 : 0 };
}

// Every account, split by what it has right now. The owner always has Pro without a row, so "free" is what is left.
// The colours follow the group, never its size: a group at zero draws nothing and the others keep theirs.
export const PLAN_PARTS = [['paying', 'Paying for Pro'], ['trial', 'On the free trial'], ['gift', 'Given Pro'], ['free', 'Free accounts']];
export function planSplit(ov) {
  if (!ov || !ov.pro || !ov.people) return null;
  const total = num(ov.people.total) || 0, p = ov.pro;
  const paying = num(p.paying) || 0, trial = num(p.trial) || 0, gift = num(p.gift) || 0;
  const free = Math.max(0, total - paying - trial - gift);
  const of = paying + trial + gift + free;
  return { total: of, parts: PLAN_PARTS.map(([key, label]) => { const n = { paying, trial, gift, free }[key]; return { key, label, n, pct: of ? Math.round((n / of) * 1000) / 10 : null }; }) };
}
export function paidWhere(pro) {
  if (!pro) return '';
  const bits = [[pro.stripe, 'on the website'], [pro.apple, 'in the iPhone app'], [pro.google, 'in the Android app']].filter(x => num(x[0]) > 0).map(([n, w]) => `${n} ${w}`);
  return bits.join(' · ');
}

// What happened to the deals we published, in four plain groups. s = a summary() block from src/pickstats.js.
export const OUTCOME_PARTS = [['good', 'Paid off'], ['even', 'About even'], ['bad', 'Lost money'], ['wait', 'Too early or too few sales to tell']];
export function outcomeSplit(s) {
  if (!s || !s.total) return null;
  const good = s.aboveCost.n, even = s.breakEven.n, bad = s.belowCost.n, wrong = s.printingErrors.n;
  const wait = Math.max(0, s.total - good - even - bad - wrong);
  const n = { good, even, bad, wait };
  return { total: s.total, judged: good + even + bad, wrong, parts: OUTCOME_PARTS.map(([key, label]) => ({ key, label, n: n[key], pct: Math.round((n[key] / s.total) * 1000) / 10 })) };
}

// Why a listing was turned down, in the words you'd say out loud (the detail page keeps the exact names).
export const PLAIN_REASONS = {
  stale: 'Listed too long ago', seller: 'Seller’s rating too low', condition: 'Damaged or played', language: 'Wrong language for the card',
  grading: 'Graded card (we price ungraded)', bundle: 'A bundle, not one card', postage: 'No postage price shown', artwork: 'Can’t tell which artwork it is',
  no_sales: 'No recent sales to compare with', savings: 'Not cheap enough', profit: 'Not enough left after fees', no_number: 'No card number in the title',
  no_printing: 'Can’t tell which version it is', low_value: 'Card worth too little', too_cheap: 'Suspiciously cheap', not_card: 'Not a real single card',
  price: 'No price in A$', falling: 'Its price is falling', gone: 'Already sold or ended', proxy: 'Looks like a fake or custom card',
  dispersion: 'Sale prices too spread out', photo_unsure: 'Photo doesn’t clearly match', owner_rejected: 'Turned down by you', other: 'Other',
};
// New listings in the period: how many were turned down at the first check, why (biggest first, a tail folded into
// "Everything else"), and how many got past every check. r = runSum() from src/ownerintel.js.
export function funnel(r, keep = 5) {
  if (!r || r.fresh == null) return null;
  const all = Object.entries(r.firstNew || {}).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  const stopped = all.reduce((a, [, n]) => a + n, 0), fresh = r.fresh, passed = Math.max(0, fresh - stopped);
  const top = all.slice(0, keep).map(([code, n]) => ({ code, label: PLAIN_REASONS[code] || code, n }));
  const rest = all.slice(keep).reduce((a, [, n]) => a + n, 0);
  if (rest) top.push({ code: 'rest', label: 'Everything else', n: rest });
  const share = n => (fresh ? Math.round((n / fresh) * 1000) / 10 : null);
  return { fresh, stopped, passed, passedPct: share(passed), rows: top.map(x => ({ ...x, pct: share(x.n) })) };
}

// "3 hours ago", "2 days ago"
export function agoWords(iso, now = Date.now()) {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  const m = Math.max(0, Math.round((now - t) / 6e4));
  if (m < 2) return 'just now';
  if (m < 60) return `${m} minutes ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} hour${h === 1 ? '' : 's'} ago`;
  const d = Math.round(h / 24);
  return `${d} days ago`;
}

// Is everything running? One line each, with a state: good / warn / bad / none (nothing recorded, so nothing claimed).
// The deal job is started every 2 hours, so a last run over 6 hours old has missed two and over a day is broken.
export function health({ latestRun, conflicts, soldDay, errors, now = Date.now() }) {
  const rows = [];
  const age = latestRun ? (now - Date.parse(latestRun.run_at)) / 36e5 : null;
  rows.push({ key: 'job', label: 'Deal finder last ran', value: latestRun ? agoWords(latestRun.run_at, now) : 'No run on record',
    state: age == null ? 'none' : age <= 6 ? 'good' : age <= 24 ? 'warn' : 'bad',
    note: age == null ? 'Nothing has been recorded in this period.' : age <= 6 ? 'It runs every 2 hours.' : age <= 24 ? 'It should run every 2 hours. It has missed a few.' : 'It should run every 2 hours. It looks stopped.' });
  if (conflicts) rows.push({ key: 'mix', label: 'Price mix-ups to look at', value: String(conflicts.live),
    state: conflicts.live ? 'warn' : 'good',
    note: conflicts.live ? 'A sale is being counted for two different cards, so a price you show may be off.' : conflicts.held ? `${conflicts.held} more are already kept out of prices.` : 'No sale is counted for two different cards.' });
  if (soldDay) rows.push({ key: 'lookups', label: 'Sold-price lookups used today', value: `${soldDay.used} of ${soldDay.cap}`, meter: soldDay.cap ? soldDay.used / soldDay.cap : null,
    state: soldDay.level === 95 ? 'bad' : soldDay.level ? 'warn' : 'good',
    note: soldDay.level ? 'Close to the day’s limit. Checks stop when it is reached.' : 'Plenty left for today.' });
  if (errors != null) rows.push({ key: 'errors', label: 'Errors people ran into', value: String(errors),
    state: errors ? 'warn' : 'good', note: errors ? 'Pages that broke for someone. The list is on Owner stats.' : 'No page has broken for anyone.' });
  return rows;
}

// What is waiting for you, biggest first; nothing at zero. where = the page that deals with it.
export const TODO = [['reports', 'trade report', 'trade reports', 'to answer within 24 hours', '/stats'], ['orders', 'store order', 'store orders', 'paid and waiting to be posted', '/selling'],
  ['asks', 'store question', 'store questions', 'from buyers', '/selling'], ['swaps', 'points swap', 'points swaps', 'to send', '/stats'], ['photos', 'binder photo', 'binder photos', 'to look at', '/stats']];
export function todo(ov) {
  const t = (ov && ov.todo) || {};
  return TODO.map(([key, one, many, what, where]) => ({ key, n: num(t[key]) || 0, label: `${num(t[key]) || 0} ${num(t[key]) === 1 ? one : many}`, what, where })).filter(x => x.n > 0);
}

// "62%" with its "5 of 8" for a [returned, eligible] pair; null when nobody is old enough yet
export function back(pair) {
  const [r, e] = pair || [];
  return e ? { pct: Math.round((r / e) * 100), n: r, of: e } : { pct: null, n: r || 0, of: 0 };
}

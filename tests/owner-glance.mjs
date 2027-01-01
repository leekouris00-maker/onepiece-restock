// The sums behind Owner dashboard › At a glance (market-app/src/ownerglance.js). No packages needed:
//   node --test tests/owner-glance.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { back, beforeWords, buckets, change, compact, daily, dayLabel, dayRange, funnel, health, outcomeSplit, paidWhere, periodWords, planSplit, shiftDay, spanLabel, ticks, todo, agoWords,
  PLAIN_REASONS } from '../market-app/src/ownerglance.js';
import { FUNNEL_REASONS, summary } from '../market-app/src/pickstats.js';
import { runSum } from '../market-app/src/ownerintel.js';

const NOW = Date.parse('2027-01-01T07:43:00Z');                          // 6:43pm on 1 Jan in Melbourne

test('a period in Melbourne days: "last 7 days" is today and the six before it', () => {
  assert.deepEqual(dayRange('7', {}, NOW), { from: '2026-12-26', to: '2027-01-01' });
  assert.deepEqual(dayRange('30', {}, NOW), { from: '2026-12-03', to: '2027-01-01' });
  assert.deepEqual(dayRange('today', {}, NOW), { from: '2027-01-01', to: '2027-01-01' });
  assert.deepEqual(dayRange('all', {}, NOW), { from: null, to: null });
  assert.deepEqual(dayRange('custom', { from: '2026-12-01', to: '2026-12-20' }, NOW), { from: '2026-12-01', to: '2026-12-20' });
  assert.ok(dayRange('custom', { from: '2026-12-20', to: '2026-12-01' }, NOW).error);
  assert.ok(dayRange('custom', { from: 'x', to: '' }, NOW).error);
  // just after midnight in Melbourne is still the day before in UTC
  assert.equal(dayRange('today', {}, Date.parse('2026-12-31T13:30:00Z')).from, '2027-01-01');
  assert.equal(shiftDay('2027-01-01', -1), '2026-12-31');
  assert.equal(dayLabel('2026-12-05'), '5 Dec');
  assert.equal(periodWords('30'), 'in the last 30 days'); assert.equal(periodWords('all'), 'since the start');
  assert.equal(beforeWords('7', 7), 'the 7 days before'); assert.equal(beforeWords('today', 1), 'yesterday');
});

const OV = {
  today: '2027-01-01', from: '2026-12-29', to: '2027-01-01', days: 4, all_time: false,
  series: [{ day: '2026-12-29', signups: 2, active: 3 }, { day: '2026-12-30', signups: 0, active: 1 }, { day: '2026-12-31', signups: 1, active: 4 }, { day: '2027-01-01', signups: 0, active: 2 }],
  people: { total: 13, before: 10, new: 3, new_prev: 2, active: 6, active_prev: 6, active_today: 2 },
  retention: { d1: [3, 6], d7: [0, 0], d30: [1, 2] },
  cards: { by_day: { '2026-12-31': 12 }, total: 400, people: 5, added: 12 },
  pro: { live: true, paying: 2, stripe: 1, apple: 1, google: 0, trial: 3, gift: 1, trial_ended: 4, stopped_paying: 0, trial_ending_3d: 1 },
  money: { sales: 65.5, orders: 2, sales_prev: 0 },
  todo: { swaps: 2, reports: 1, photos: 0, asks: 0, orders: 1, errors: 3 },
  features: [{ name: 'open', people: 6, times: 40 }],
};

test('one line per day: the running total starts from the accounts there were before', () => {
  const d = daily(OV);
  assert.deepEqual(d.map(x => x.total), [12, 12, 13, 13]);
  assert.deepEqual(d.map(x => x.cards), [0, 0, 12, 0]);
  assert.deepEqual(d.map(x => x.scans), [null, null, null, null]);      // scans weren't in the answer: not zero, unknown
  assert.deepEqual(daily(null), []);
});

test('long periods are added up by the week, ending on the last day', () => {
  const rows = Array.from({ length: 90 }, (_, i) => ({ day: shiftDay('2026-10-04', i), signups: 1, active: i }));
  const b = buckets(rows, 'signups');
  assert.equal(b.step, 7); assert.equal(b.pts.length, 13);
  assert.equal(b.pts[12].to, '2027-01-01'); assert.equal(b.pts[12].v, 7);
  assert.equal(b.pts[0].v, 6);                                          // the oldest week is the short one
  assert.equal(b.pts.reduce((a, p) => a + p.v, 0), 90);                 // nothing lost
  assert.equal(buckets(rows, 'active', 62, 'max').pts[12].v, 89);
  assert.equal(buckets(rows.slice(0, 30), 'signups').step, 1);
  assert.equal(spanLabel(b.pts[12]), '26 Dec – 1 Jan'); assert.equal(spanLabel({ from: '2026-12-05', to: '2026-12-05' }), '5 Dec');
});

test('axis numbers are round and whole, and always reach past the biggest value', () => {
  assert.deepEqual(ticks(0).values, [0, 1]);
  assert.deepEqual(ticks(3).values, [0, 1, 2, 3]);
  assert.deepEqual(ticks(7).values, [0, 5, 10]);
  assert.deepEqual(ticks(47).values, [0, 20, 40, 60]);
  assert.deepEqual(ticks(1300).values, [0, 500, 1000, 1500]);
  for (const m of [1, 2, 9, 11, 99, 101, 12345]) assert.ok(ticks(m).top >= m && ticks(m).values.length <= 6, String(m));
  assert.equal(compact(1284), '1,284'); assert.equal(compact(12900), '12.9K'); assert.equal(compact(4200000), '4.2M'); assert.equal(compact(null), '–');
});

test('a change against the days before: no made-up percentage from zero, none at all for all time', () => {
  assert.deepEqual(change(3, 2), { pct: 50, diff: 1, dir: 1 });
  assert.deepEqual(change(6, 6), { pct: 0, diff: 0, dir: 0 });
  assert.equal(change(1, 4).pct, -75);
  assert.deepEqual(change(65.5, 0), { pct: null, diff: 65.5, dir: 1, fromZero: true });
  assert.equal(change(0, 0).dir, 0);
  assert.equal(change(5, null), null);
});

test('who has Pro: every account is in exactly one group, and free is what is left', () => {
  const s = planSplit(OV);
  assert.deepEqual(s.parts.map(p => [p.key, p.n]), [['paying', 2], ['trial', 3], ['gift', 1], ['free', 7]]);
  assert.equal(s.parts.reduce((a, p) => a + p.n, 0), 13);
  assert.equal(Math.round(s.parts.reduce((a, p) => a + p.pct, 0)), 100);
  assert.equal(paidWhere(OV.pro), '1 on the website · 1 in the iPhone app');
  assert.equal(planSplit({ people: { total: 3 } }), null);               // members table not there: no chart, not zeros
  assert.equal(planSplit({ people: { total: 1 }, pro: { paying: 2, trial: 0, gift: 0 } }).parts[3].n, 0);   // never negative
});

test('coming back: a percentage only when somebody is old enough', () => {
  assert.deepEqual(back([3, 6]), { pct: 50, n: 3, of: 6 });
  assert.deepEqual(back([0, 0]), { pct: null, n: 0, of: 0 });
});

const rec = (id, daysAgo, o = {}) => ({ id, kind: 'top', published_at: new Date(NOW - daysAgo * 864e5).toISOString(), listing_id: 'v1|' + id, title: 'T' + id, total: 80, worth: 100, savings: 20, confidence: 82, ...o });
const fu = (record_id, outcome) => ({ record_id, horizon_days: 7, outcome, n_sales: 4, median_aud: 90, net_outcome_aud: -3, valuation_error_pct: 11.1, outcome_confidence: 70 });
test('deals in four plain groups that add up to everything published', () => {
  const recs = [rec(1, 20), rec(2, 20), rec(3, 20), rec(4, 20), rec(5, 20), rec(6, 1)];
  const fus = [fu(1, 'supported_value'), fu(2, 'supported_value'), fu(3, 'break_even'), fu(4, 'below_cost'), fu(5, 'insufficient_evidence')];
  const s = outcomeSplit(summary(recs, fus, [], { horizon: 7, kind: '', now: NOW }));
  assert.deepEqual(s.parts.map(p => [p.key, p.n]), [['good', 2], ['even', 1], ['bad', 1], ['wait', 2]]);     // too few sales + not due yet
  assert.equal(s.judged, 4); assert.equal(s.total, 6);
  assert.equal(s.parts.reduce((a, p) => a + p.n, 0) + s.wrong, s.total);
  const flagged = outcomeSplit(summary(recs, fus, [{ record_id: 1, reason: 'incorrect_printing', flagged_at: '2026-12-30' }], { horizon: 7, kind: '', now: NOW }));
  assert.equal(flagged.wrong, 1); assert.equal(flagged.parts[0].n, 1);                                        // a wrong card is not a deal that paid off
  assert.equal(outcomeSplit(summary([], [], [], { horizon: 7, kind: '', now: NOW })), null);
});

test('listings to deals: shares are of the new listings, the tail is folded, and every reason has plain words', () => {
  const run = (nw, first) => ({ run_at: '2027-01-01T05:00:00Z', populations: { results: 900, duplicates: 100, unique: 800, new: nw, seen_before: 800 - nw, first_new: first }, first_stop: {}, accepted: { solid: 6 } });
  const f = funnel(runSum([run(60, { stale: 30, seller: 10, condition: 5, language: 3, grading: 2, bundle: 1, postage: 1 }), run(40, { stale: 20, seller: 10 })]));
  assert.equal(f.fresh, 100); assert.equal(f.stopped, 82); assert.equal(f.passed, 18); assert.equal(f.passedPct, 18);
  assert.deepEqual(f.rows.map(x => [x.code, x.n, x.pct]), [['stale', 50, 50], ['seller', 20, 20], ['condition', 5, 5], ['language', 3, 3], ['grading', 2, 2], ['rest', 2, 2]]);
  assert.equal(f.rows[0].label, 'Listed too long ago');
  assert.equal(f.rows.reduce((a, x) => a + x.n, 0) + f.passed, f.fresh);
  assert.equal(funnel(runSum([{ run_at: 'x', populations: { results: 5, unique: 5, new: null } }])), null);   // no run could tell new from seen: say so, don't show 0
  for (const code of Object.keys(FUNNEL_REASONS)) assert.ok(PLAIN_REASONS[code], `plain words for "${code}"`);
});

test('is everything running: fine, look at this, or problem, and nothing claimed when nothing is recorded', () => {
  const at = h => ({ run_at: new Date(NOW - h * 36e5).toISOString() });
  const h = health({ latestRun: at(1), conflicts: { live: 0, held: 2 }, soldDay: { used: 30, cap: 60, level: null }, errors: 0, now: NOW });
  assert.deepEqual(h.map(x => [x.key, x.state]), [['job', 'good'], ['mix', 'good'], ['lookups', 'good'], ['errors', 'good']]);
  assert.equal(h[0].value, '1 hour ago'); assert.equal(h[2].meter, 0.5);
  assert.equal(health({ latestRun: at(9), now: NOW })[0].state, 'warn');
  assert.equal(health({ latestRun: at(40), now: NOW })[0].state, 'bad');
  assert.deepEqual(health({ latestRun: null, now: NOW }).map(x => x.state), ['none']);
  const bad = health({ latestRun: at(1), conflicts: { live: 3, held: 0 }, soldDay: { used: 58, cap: 60, level: 95 }, errors: 4, now: NOW });
  assert.deepEqual(bad.map(x => x.state), ['good', 'warn', 'bad', 'warn']);
  assert.equal(agoWords(new Date(NOW - 50 * 6e4).toISOString(), NOW), '50 minutes ago'); assert.equal(agoWords(new Date(NOW - 72 * 36e5).toISOString(), NOW), '3 days ago');
});

test('waiting for you: only what is above zero, each with the page that deals with it', () => {
  assert.deepEqual(todo(OV).map(x => [x.key, x.label, x.where]), [['reports', '1 trade report', '/stats'], ['orders', '1 store order', '/selling'], ['swaps', '2 points swaps', '/stats']]);
  assert.deepEqual(todo({ todo: {} }), []); assert.deepEqual(todo(null), []);
});

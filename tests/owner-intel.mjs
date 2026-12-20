import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { summary, inRange, HORIZONS, horizonLabel, SMALL_SAMPLE } from '../market-app/src/pickstats.js';
import { auDay, auMidnight, auTime, budgetLevel, conflictOrder, conflictSum, history, impactOf, newRows, rangeOf, runSum, usageSum, versionsNow, within, CONFLICT_KINDS } from '../market-app/src/ownerintel.js';

const NOW = Date.parse('2026-12-20T02:00:00Z');                         // 1pm on 20 Dec in Melbourne
const rec = (id, daysAgo, o = {}) => ({ id, kind: 'top', published_at: new Date(NOW - daysAgo * 864e5).toISOString(), listing_id: 'v1|' + id, title: 'T' + id,
  total: 80, worth: 100, savings: 20, confidence: 82, ...o });
const fu = (record_id, outcome, o = {}) => ({ record_id, horizon_days: 30, outcome, n_sales: 4, median_aud: 90, net_outcome_aud: -3, valuation_error_pct: 11.1, outcome_confidence: 70, ...o });

test('dates: stored in UTC, shown and filtered by the Melbourne calendar day', () => {
  assert.equal(auDay(Date.parse('2026-12-19T13:30:00Z')), '2026-12-20');           // 12:30am on the 20th in Melbourne
  assert.equal(auMidnight('2026-12-20'), Date.parse('2026-12-19T13:00:00Z'));      // daylight saving: UTC+11
  assert.equal(auMidnight('2026-06-20'), Date.parse('2026-06-19T14:00:00Z'));      // winter: UTC+10
  assert.match(auTime('2026-12-19T13:30:00Z'), /20 Dec 2026/);
  assert.equal(auTime(null), '–');
  const today = rangeOf('today', {}, NOW);
  assert.equal(within('2026-12-19T13:30:00Z', today), true);
  assert.equal(within('2026-12-19T12:59:00Z', today), false);                      // still the 19th in Melbourne
});

test('filters: today, 7 / 30 / 90 days, all time and a custom range that includes its last day', () => {
  assert.deepEqual(rangeOf('all'), { from: null, to: null });
  assert.equal(rangeOf('7', {}, NOW).from, NOW - 7 * 864e5);
  const c = rangeOf('custom', { from: '2026-12-01', to: '2026-12-10' });
  assert.equal(within('2026-12-10T12:00:00Z', c), true);                           // 11pm on the 10th in Melbourne
  assert.equal(within('2026-12-10T13:30:00Z', c), false);                          // the 11th
  assert.equal(within('2026-11-30T12:00:00Z', c), false);
  assert.ok(rangeOf('custom', { from: '2026-12-10', to: '2026-12-01' }).error);
  assert.ok(rangeOf('custom', { from: '1/12/26', to: '2026-12-10' }).error);
  assert.equal(inRange([rec('a', 5), rec('b', 15)], c, NOW).length, 1);            // pickstats takes the same range (b was published on the 5th)
  assert.equal(inRange([rec('a', 5), rec('b', 15)], 7, NOW).length, 1);
});

test('populations are added up apart, and a share of new listings is of new listings', () => {
  const runs = [
    { run_at: '2026-12-20T01:41:00Z', populations: { results: 900, duplicates: 100, unique: 800, new: 40, seen_before: 760, feed: 1400, feed_new: 6, feed_retained: 1394, first_new: { stale: 10, seller: 20 } }, stages: { kept: 6 }, first_stop: { stale: 500, seller: 200 }, accepted: { solid: 6 } },
    { run_at: '2026-12-20T01:11:00Z', populations: { results: 880, duplicates: 80, unique: 800, new: 10, seen_before: 790, feed: 1399, feed_new: 2, feed_retained: 1397, first_new: { stale: 5 } }, stages: { kept: 2 }, first_stop: { stale: 510 }, accepted: { solid: 5 } },
    { run_at: '2026-12-20T00:41:00Z', populations: { results: 700, duplicates: 50, unique: 650, new: null, seen_before: null, first_new: null }, first_stop: { stale: 400 } }];
  const s = runSum(runs);
  assert.deepEqual([s.runs, s.runsWithNew, s.results, s.duplicates, s.uniqueRuns, s.fresh, s.seenBefore], [3, 2, 2480, 230, 2250, 50, 1550]);
  assert.deepEqual(s.firstNew, { stale: 15, seller: 20 });
  assert.equal(s.uniqueKnown, 1600);                                              // seen-before (1550) is a share of these, not of all 2250 looks
  assert.deepEqual(s.feed, { total: 1400, fresh: 6, retained: 1394 });            // the feed is the newest run's, never added up
  assert.deepEqual(s.accepted, { solid: 6 });
  const rows = newRows(s, { stale: 'Stale', seller: 'Seller' });
  assert.deepEqual(rows[0], { code: 'seller', label: 'Seller', r: { n: 20, of: 50, pct: 40 } });
  assert.equal(runSum([{ run_at: 'x', populations: { results: 5, unique: 5, new: null } }]).fresh, null);       // unknown is not zero
  assert.deepEqual(runSum([]).firstNew, {});
});

test('usage is measured counts only, with 70 / 85 / 95% warnings against the cap in force', () => {
  const runs = [{ run_at: '2026-12-20T01:41:00Z', seconds: 60, usage: { ebay_calls: 20, sold_calls: 3, sold_day_used: 52, sold_day_cap: 60, photo_checks: 60, photo_cap: 60, language_reads: 4 } },
    { run_at: '2026-12-20T01:11:00Z', seconds: 50, usage: { ebay_calls: 18, sold_calls: 6, sold_day_used: 49, sold_day_cap: 60, photo_checks: 12, photo_cap: 60, language_reads: 0 } },
    { run_at: '2026-12-18T01:11:00Z', seconds: 40, usage: { ebay_calls: 10, sold_calls: 1, sold_day_used: 60, sold_day_cap: 60 } }, { run_at: 'x' }];
  const u = usageSum(runs);
  assert.deepEqual(u.totals, { ebay_calls: 48, sold_calls: 10, photo_checks: 72, language_reads: 4 });
  assert.deepEqual([u.runs, u.seconds, u.photoCapHit], [3, 150, 1]);
  assert.deepEqual([u.soldDay.used, u.soldDay.cap, u.soldDay.pct, u.soldDay.level], [52, 60, 86.7, 85]);   // the newest day only
  assert.deepEqual([budgetLevel(41, 60), budgetLevel(42, 60), budgetLevel(51, 60), budgetLevel(57, 60), budgetLevel(5, 0)], [null, 70, 85, 95, null]);
  assert.equal(usageSum([]).soldDay, null);
});

test('conflicts: open ones first, those still counted in a member-facing price before those already on hold, then by size', () => {
  const c = (k, o) => ({ conflict_key: k, kind: 'alt_art', status: 'open', quarantined: true, impact: { a: { pct: 5 } }, ...o });
  const rows = [c('held-big', { impact: { a: { pct: 50 }, b: { pct: -80 } } }), c('done', { status: 'resolved', quarantined: false, impact: { a: { pct: 99 } } }),
    c('live-small', { quarantined: false, impact: { a: { pct: 2 } } }), c('reopened', { status: 'reopened', kind: 'don', impact: { a: { pct: null } } })];
  assert.deepEqual(conflictOrder(rows).map(r => r.conflict_key), ['live-small', 'held-big', 'reopened', 'done']);
  assert.equal(impactOf(rows[0]), 80);
  assert.equal(impactOf(rows[3]), null);
  assert.deepEqual(conflictSum(rows), { total: 4, open: 3, settled: 1, byKind: { alt_art: 2, don: 1 }, live: 1, held: 2 });
  const py = readFileSync(new URL('../printing_conflicts.py', import.meta.url), 'utf8');
  const kinds = [...py.slice(py.indexOf('RESOLUTION = {'), py.indexOf('\n}', py.indexOf('RESOLUTION = {'))).matchAll(/"([a-z_]+)":/g)].map(m => m[1]).sort();
  assert.deepEqual(kinds, Object.keys(CONFLICT_KINDS).sort());                     // the page names every kind the audit can produce
});

test('accuracy: failed picks stay in, denominators travel with every rate, small samples are flagged', () => {
  const recs = [rec('a', 40), rec('b', 40, { worth: 200 }), rec('c', 40), rec('d', 40), rec('e', 3)];
  const fus = [fu('a', 'supported_value', { net_outcome_aud: 12, median_aud: 110, valuation_error_pct: -9.1 }), fu('b', 'below_cost', { net_outcome_aud: -40, median_aud: 60, valuation_error_pct: 233.3, outcome_confidence: 50 }),
    fu('c', 'insufficient_evidence', { median_aud: null, net_outcome_aud: null, valuation_error_pct: null, outcome_confidence: null })];
  const s = summary(recs, fus, [], { horizon: 30, now: NOW });
  assert.deepEqual([s.total, s.assessed, s.insufficient, s.awaiting], [5, 2, 1, 2]);
  assert.deepEqual(s.positiveNet, { n: 1, of: 2, pct: 50 });
  assert.equal(s.medianSavings, 20);
  assert.equal(s.meanAbsErrorAud, 75);                                             // (|100-110| + |200-60|) / 2
  assert.deepEqual([s.largestOver.id, s.largestOver.pct, s.largestUnder.id, s.largestUnder.pct], ['b', 233.3, 'a', -9.1]);
  assert.deepEqual([s.best.id, s.best.net, s.worst.id, s.worst.net], ['a', 12, 'b', -40]);
  assert.equal(s.avgEvidence, 60);
  assert.equal(s.smallSample, true);
  assert.ok(SMALL_SAMPLE >= 20);
  const none = summary([rec('z', 2)], [], [], { horizon: 30, now: NOW });
  assert.deepEqual([none.positiveNet.pct, none.largestOver, none.best, none.meanAbsErrorAud, none.smallSample], [null, null, null, null, false]);
  const flagged = summary(recs, fus, [{ record_id: 'a', reason: 'incorrect_printing', flagged_at: '2026-12-19' }], { horizon: 30, now: NOW });
  assert.equal(flagged.wrongHighConfidence, 1);                                    // confidence 82 and confirmed wrong
  assert.equal(flagged.total, 5);                                                  // and it is still counted as published
});

test('six checkpoints, with 24 hours named as such', () => {
  assert.deepEqual(HORIZONS, [1, 7, 14, 30, 60, 90]);
  assert.deepEqual([horizonLabel(1), horizonLabel(60)], ['24 hours', '60 days']);
  const cfg = JSON.parse(readFileSync(new URL('../market_config.json', import.meta.url), 'utf8'));
  assert.deepEqual(cfg.followup.horizons_days, HORIZONS);                          // the page and the job agree
});

test('history by Melbourne month and versions in force', () => {
  const recs = [rec('a', 1), rec('b', 2, { kind: 'solid' }), rec('c', 25)];
  const h = history(recs, [fu('a', 'supported_value'), fu('c', 'insufficient_evidence')], 30);
  assert.deepEqual(h.map(m => [m.month, m.published, m.top, m.solid, m.assessed, m.unresolved]), [['2026-12', 2, 1, 1, 1, 1], ['2026-11', 1, 1, 0, 0, 1]]);
  assert.deepEqual(h[0].aboveRate, { n: 1, of: 1, pct: 100 });
  const v = versionsNow([{ component: 'top_pick', version: 'v1', first_seen: '2026-12-01' }, { component: 'top_pick', version: 'v2', first_seen: '2026-12-20' }, { component: 'alerts', version: 'v1', first_seen: '2026-12-20' }]);
  assert.deepEqual(v.map(x => [x.component, x.version, x.earlier]), [['alerts', 'v1', 0], ['top_pick', 'v2', 1]]);
});

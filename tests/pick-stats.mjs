import test from 'node:test';
import assert from 'node:assert/strict';
import { flagsOf, funnelRows, funnelSum, rate, resolve, summary, toCsv } from '../market-app/src/pickstats.js';

const NOW = Date.parse('2026-12-20T00:00:00Z');
const rec = (id, daysAgo, o = {}) => ({ id, rec_key: 'k' + id, kind: 'top', published_at: new Date(NOW - daysAgo * 864e5).toISOString(), listing_id: 'v1|' + id + '|0',
  printing_key: 't:' + id, lang: 'en', total: 80, worth: 100, savings: 20, confidence: 82, algo: 'top-pick-evidence-v2', rarity: 'SR', liquidity: 'active', ...o });
const fu = (record_id, horizon_days, outcome, o = {}) => ({ record_id, horizon_days, outcome, n_sales: 4, median_aud: 90, change_vs_cost_pct: 12.5, net_outcome_aud: -3,
  valuation_error_pct: 11.1, discount_supported: outcome === 'supported_value', ...o });

const RECS = [rec('a', 40), rec('b', 40, { lang: 'ja', total: 300, confidence: 55 }), rec('c', 40), rec('d', 40), rec('e', 3), rec('f', 40, { kind: 'solid' })];
const FUS = [fu('a', 30, 'supported_value', { net_outcome_aud: 5 }), fu('b', 30, 'below_cost', { net_outcome_aud: -40, valuation_error_pct: 60 }),
  fu('c', 30, 'insufficient_evidence', { n_sales: 1, net_outcome_aud: null, valuation_error_pct: null, discount_supported: null }), fu('a', 7, 'break_even')];

test('every percentage carries its denominator', () => {
  assert.deepEqual(rate(1, 3), { n: 1, of: 3, pct: 33.3 });
  assert.deepEqual(rate(0, 0), { n: 0, of: 0, pct: null });
});

test('totals, eligible, awaiting and unresolved are kept apart', () => {
  const s = summary(RECS, FUS, [], { horizon: 30, now: NOW });
  assert.equal(s.total, 5);                    // the solid-value one is another list
  assert.equal(s.eligible, 4);                 // e is only 3 days old
  assert.equal(s.assessed, 2);
  assert.equal(s.insufficient, 1);
  assert.equal(s.awaiting, 2);                 // d (due, no evidence yet) and e (not due)
  assert.equal(s.notDue, 1);
  assert.equal(s.unresolved.length, 3);
  assert.deepEqual(s.aboveCost, { n: 1, of: 2, pct: 50 });
  assert.deepEqual(s.belowCost, { n: 1, of: 2, pct: 50 });
  assert.equal(s.medianNet, -17.5);
  assert.equal(s.medianError, 35.55);
});

test('a bad result stays in the numbers', () => {
  const s = summary(RECS, FUS, [], { horizon: 30, now: NOW });
  assert.ok(s.lines.some(l => l.r.id === 'b' && l.outcome === 'below_cost'));
  assert.equal(s.keptDiscount.of, 2);
  assert.equal(s.keptDiscount.n, 1);
});

test('an owner flag shows as incorrect printing and the measured outcome is kept beside it', () => {
  const flags = [{ record_id: 'a', reason: 'incorrect_printing', note: 'alt art', flagged_at: '2026-12-10T00:00:00Z' }];
  const s = summary(RECS, FUS, flags, { horizon: 30, now: NOW });
  assert.deepEqual(s.printingErrors, { n: 1, of: 5, pct: 20 });
  const a = s.lines.find(l => l.r.id === 'a');
  assert.deepEqual([a.outcome, a.measured], ['incorrect_printing', 'supported_value']);
  assert.equal(s.assessed, 1);
  const cleared = flagsOf([...flags, { record_id: 'a', reason: 'cleared', flagged_at: '2026-12-11T00:00:00Z' }]);
  assert.deepEqual(cleared, {});
  assert.equal(flagsOf([{ record_id: 'a', reason: 'bad_valuation', flagged_at: '1' }]).a.reason, 'bad_valuation');
});

test('breakdowns by language, price, confidence, version, rarity and liquidity', () => {
  const s = summary(RECS, FUS, [], { horizon: 30, now: NOW });
  assert.deepEqual(s.by.language.map(g => [g.name, g.total]), [['English', 4], ['Japanese', 1]]);
  assert.equal(s.by.price.find(g => g.name === 'A$250+').belowCost.n, 1);
  assert.equal(s.by.confidence.find(g => g.name.startsWith('Limited')).total, 1);
  assert.equal(s.by.algo[0].name, 'top-pick-evidence-v2');
  assert.equal(s.by.rarity[0].name, 'SR');
  assert.equal(s.by.liquidity[0].name, 'Active');
});

test('date filters and horizons', () => {
  assert.equal(summary(RECS, FUS, [], { horizon: 30, days: 7, now: NOW }).total, 1);
  assert.equal(summary(RECS, FUS, [], { horizon: 7, now: NOW }).breakEven.n, 1);
  assert.equal(summary(RECS, FUS, [], { horizon: 30, kind: 'solid', now: NOW }).total, 1);
  assert.equal(resolve([rec('z', 1)], [], [], 7, NOW)[0].outcome, 'pending');
});

test('CSV has one row per recommendation, pending where nothing is measured, and quotes commas', () => {
  const csv = toCsv([rec('a', 40, { title: 'Luffy, alt art "SP"' })], FUS, []).split('\r\n');
  assert.equal(csv.length, 2);
  assert.ok(csv[0].startsWith('recommendation,kind,published_at'));
  assert.ok(csv[1].includes('"Luffy, alt art ""SP"""'));
  assert.ok(csv[1].includes('break_even') && csv[1].includes('supported_value') && csv[1].includes('pending'));
});

test('funnel: counts, percentages with denominators, and the owner reviews beside each reason', () => {
  const days = [{ runs: 3, intake: { stages: { retrieved: 100, parsed: 60 }, first: { seller: 25, grading: 15 }, all: { seller: 30, grading: 15 }, examples: { seller: [{ id: '1', title: 'x' }] } }, feed: { stages: { feed: 50 }, first: { stale: 40 }, all: { stale: 40 }, accepted: { solid: 2 } } },
    { runs: 2, intake: { stages: { retrieved: 50, parsed: 20 }, first: { seller: 30 }, all: { seller: 30 } }, feed: { stages: { feed: 999 }, first: { stale: 999 }, all: {} } }];
  const i = funnelSum(days, 'intake');
  assert.deepEqual([i.stages.retrieved, i.first.seller, i.runs], [150, 55, 5]);
  const f = funnelSum(days, 'feed');
  assert.equal(f.stages.feed, 50);                                   // newest snapshot only, never added up
  const rows = funnelRows(i, 'retrieved', { seller: 'Rejected for seller requirements' }, [{ reason: 'seller', verdict: 'too_strict' }, { reason: 'seller', verdict: 'correct' }]);
  assert.deepEqual(rows[0].first, { n: 55, of: 150, pct: 36.7 });
  assert.deepEqual([rows[0].reviewed, rows[0].tooStrict, rows[0].examples.length], [2, 1, 1]);
});

test('funnel labels cover exactly the codes deal_funnel.py uses, and a safety check is never called over-strict', async () => {
  const { FUNNEL_REASONS, FUNNEL_STAGES, FUNNEL_ACCEPTED, SAFETY, overStrict } = await import('../market-app/src/pickstats.js');
  const { readFileSync } = await import('node:fs');
  const py = readFileSync(new URL('../deal_funnel.py', import.meta.url), 'utf8');
  const block = (name, close) => { const a = py.indexOf(name + ' = '); return py.slice(a, py.indexOf(close, a)); };
  const keys = s => [...s.matchAll(/"([a-z_]+)":/g)].map(m => m[1]).sort();
  assert.deepEqual(keys(block('REASONS', '\n}')), Object.keys(FUNNEL_REASONS).sort());
  assert.deepEqual(keys(block('ACCEPTED', '}')), Object.keys(FUNNEL_ACCEPTED).sort());
  assert.deepEqual([...block('STAGES', '\nREASONS').matchAll(/\("([a-z]+)",/g)].map(m => m[1]), FUNNEL_STAGES.map(s => s[0]));
  for (const k of SAFETY) assert.ok(k in FUNNEL_REASONS);
  assert.equal(overStrict({ code: 'seller', reviewed: 6, tooStrict: 4 }), true);
  assert.equal(overStrict({ code: 'seller', reviewed: 3, tooStrict: 3 }), false);     // too few reviews to say
  assert.equal(overStrict({ code: 'artwork', reviewed: 20, tooStrict: 20 }), false);  // printing safety: never
  assert.equal(overStrict({ code: 'language', reviewed: 20, tooStrict: 20 }), false);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { defaults, outcome, plan, problems, scenarioPlans, toNum } from '../market-app/src/buycalc.js';

const A = { margin: 20, feePct: 13.4, feeFixed: 0.3, postage: 10.55, packaging: 1, other: 0 };

test('proceeds, break-even and the maximum purchase price', () => {
  const p = plan(100, A);
  assert.equal(p.fees, 13.7);
  assert.equal(p.costs, 11.55);
  assert.equal(p.proceeds, 74.75);
  assert.equal(p.breakEven, 74.75);
  assert.equal(p.maxBuy, 54.75);                 // proceeds - 20% of the A$100 sale
  assert.equal(p.profit, 20);
});

test('profit margin and ROI are different numbers', () => {
  const p = plan(100, A);
  assert.equal(p.margin, 20);                    // A$20 profit on a A$100 sale
  assert.equal(p.roi, 36.53);                    // A$20 profit on A$54.75 spent
  assert.notEqual(p.margin, p.roi);
  const o = outcome(100, 50, A);
  assert.deepEqual([o.profit, o.margin, o.roi], [24.75, 24.75, 49.5]);
});

test('buying above break-even is a loss, shown as one', () => {
  const o = outcome(100, 90, A);
  assert.equal(o.profit, -15.25);
  assert.ok(o.roi < 0 && o.margin < 0 && o.under < 0);
});

test('invalid fee and cost entries are refused, not guessed', () => {
  assert.equal(plan(100, { ...A, feePct: 'abc' }), null);
  assert.equal(plan(100, { ...A, feePct: 100 }), null);
  assert.equal(plan(100, { ...A, feePct: -5 }), null);
  assert.equal(plan(100, { ...A, postage: -1 }), null);
  assert.equal(plan(100, { ...A, margin: 95 }), null);            // 95% margin + 13.4% fee: nothing left
  assert.equal(plan('', A), null);
  assert.equal(plan(0, A), null);
  assert.ok(problems({ ...A, feePct: '13,4' }).length === 0);     // a comma decimal is a number
  assert.ok(Number.isNaN(toNum('1.2.3')));
  assert.match(problems({ ...A, feePct: 'x' })[0], /Selling fee/);
});

test('missing postage is zero only when the person leaves it blank, and a card too cheap to resell has no max price', () => {
  assert.equal(plan(100, { ...A, postage: '' }).proceeds, 85.3);
  const p = plan(8, A);
  assert.equal(p.maxBuy, null);
  assert.equal(p.viable, false);
  assert.equal(p.breakEven, 0);
});

test('three scenarios from the observed sales, converted once', () => {
  const s = scenarioPlans({ conservative: 60, typical: 70, optimistic: 80, basis: 'quartiles', n: 8 }, 1.5, A, 70);
  assert.deepEqual(s.map(x => x.resale), [90, 105, 120]);
  assert.ok(s[0].plan.maxBuy < s[1].plan.maxBuy && s[1].plan.maxBuy < s[2].plan.maxBuy);
  assert.equal(s[1].at.buy, 70);
  assert.equal(scenarioPlans(null, 1.5, A), null);
  assert.equal(scenarioPlans({ typical: 1 }, 0, A), null);
});

test('no fee is assumed when the presets could not be loaded', () => {
  const d = defaults(null);
  assert.equal(d.selling, 'custom');
  assert.equal(d.feePct, '');
  const cfg = { selling: { store: { fee_pct: 13.4, fee_fixed: 0.3 }, private: { fee_pct: 0, fee_fixed: 0 } }, default_selling: 'store', postage_out: 10.55, packaging: 1, other: 0, margin_pct: 20 };
  assert.deepEqual(defaults(cfg), { selling: 'store', margin: 20, feePct: 13.4, feeFixed: 0.3, postage: 10.55, packaging: 1, other: 0 });
  assert.equal(defaults(cfg, { selling: 'private', margin: '35' }).feePct, 0);
  assert.equal(defaults(cfg, { margin: '35' }).margin, '35');
});

test('choosing "Other" keeps the person\'s own fee and is not replaced by a preset', () => {
  const cfg = { selling: { store: { fee_pct: 13.4, fee_fixed: 0.3 } }, default_selling: 'store', margin_pct: 20, postage_out: 10.55, packaging: 1, other: 0 };
  const a = defaults(cfg, { selling: 'custom', feePct: '10' });
  assert.deepEqual([a.selling, a.feePct, a.feeFixed], ['custom', '10', '']);
  assert.equal(plan(100, a).fees, 10);
  assert.equal(defaults(cfg, { selling: 'nonsense' }).selling, 'store');
});

import test from 'node:test';
import assert from 'node:assert/strict';
const { available, fromAud, rateLine, rateOf, show, showWhole, toAud, usable } = await import('../../src/currency.js');
const { badgeOf } = await import('../../src/binders.js');
const fx = 1.5, rates = { GBP: 0.8, EUR: 0.9, NZD: 1.7 };

test('A$ and US$ read as they always did', () => {
  assert.equal(show(10, 'AUD', 1.5), 'A$15.00'); assert.equal(show(10, 'USD', 1), 'US$10.00');
  assert.equal(show(1000, 'AUD', 1.5), 'A$1,500'); assert.equal(show(null, 'AUD', 1.5), '–');
});
test('the others are converted from US$', () => {
  assert.equal(show(10, 'GBP', rateOf('GBP', fx, rates)), '£8.00'); assert.equal(show(10, 'EUR', rateOf('EUR', fx, rates)), '€9.00');
  assert.equal(showWhole(10, 'NZD', rateOf('NZD', fx, rates)), 'NZ$17');
  assert.equal(rateLine('GBP', fx, rates), 'US$1 = £0.8'); assert.equal(rateLine('USD', fx, rates), 'US$1 = A$1.5');
});
test('no rate: not offered, and a saved choice falls back to A$', () => {
  assert.deepEqual(available(fx, undefined).map(x => x[0]), ['AUD', 'USD']);
  assert.deepEqual(available(fx, rates).map(x => x[0]), ['AUD', 'USD', 'GBP', 'EUR', 'NZD']);
  assert.equal(usable('GBP', fx, undefined), 'AUD'); assert.equal(usable('GBP', fx, { GBP: 0 }), 'AUD'); assert.equal(usable('XXX', fx, rates), 'AUD');
  assert.equal(usable('GBP', fx, rates), 'GBP');
});
test('alerts: typed in the currency shown, kept in A$, untouched ones never drift', () => {
  assert.equal(toAud('8', null, fx, 0.8), 15); assert.equal(toAud('8,50', null, fx, 0.8), 15.94); assert.equal(toAud('', 15, fx, 0.8), null);
  for (const a of [0.07, 12.34, 45.5, 99.99, 1234]) {
    assert.equal(toAud(fromAud(a, 1.5345, 0.7431), a, 1.5345, 0.7431), a);
    assert.equal(fromAud(a, 1.5345, 1.5345), String(a));
  }
  assert.equal(fromAud(null, fx, 1), '');
});
test('a sale ribbon is an asking price: always A$', () => {
  assert.equal(badgeOf({ tag: 'sale', ask: 85 }).text, 'SALE A$85'); assert.equal(badgeOf({ tag: 'sale', ask: 85.5 }).text, 'SALE A$85.50');
});

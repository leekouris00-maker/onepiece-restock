// Website pass, 25 Dec 2026: the price date Australians see, set links by code, and the browser tab's name.
import test from 'node:test';
import assert from 'node:assert/strict';
process.env.TZ = 'Australia/Melbourne';
const { priceAge, priceDay } = await import('../../src/pricedate.js');
const { setDate, setIdOf } = await import('../../src/setlink.js');
const at = s => new Date(s).getTime();

test('prices fetched at 8 am in Melbourne carry that day, not the UTC day before', () => {
  assert.match(priceDay('2026-12-23', at('2026-12-24T01:00:00Z')), /^24 Dec/);
  assert.equal(priceAge('2026-12-23', at('2026-12-23T22:00:00Z')), 'today');            // 9 am on the 24th
  assert.equal(priceAge('2026-12-23', at('2026-12-24T12:00:00Z')), 'today');            // 11 pm on the 24th
  assert.equal(priceAge('2026-12-23', at('2026-12-24T15:00:00Z')), 'yesterday');        // 2 am on the 25th
  assert.equal(priceAge('2026-12-20', at('2026-12-24T15:00:00Z')), '4 days ago');
});
test('a run by hand earlier in the UTC day is never in the future, and no date is no words', () => {
  assert.equal(priceAge('2026-12-24', at('2026-12-24T05:00:00Z')), 'today');
  assert.equal(priceDay('', at('2026-12-24T05:00:00Z')), ''); assert.equal(priceAge(undefined), '');
});
test('a set opens by its id or its code; an unknown one stays unknown', () => {
  const sets = [{ id: '24967', code: 'OP19 RE' }, { id: '24966', code: 'OP19' }, { id: '1', code: '' }, { id: '7', code: 'ST-37' }];
  const cat = { sets, byId: Object.fromEntries(sets.map(s => [s.id, s])) };
  assert.equal(setIdOf(cat, '24966'), '24966'); assert.equal(setIdOf(cat, 'op-19'), '24966'); assert.equal(setIdOf(cat, 'st37'), '7');
  assert.equal(setIdOf(cat, 'nope'), 'nope'); assert.equal(setIdOf(cat, 'mine:Promos'), 'mine:Promos'); assert.equal(setIdOf(null, 'OP19'), 'OP19');
});
test('a set still to come is "out", not "released"', () => {
  const now = at('2026-12-25T00:00:00Z');
  assert.match(setDate('2027-03-05', now), /^out 5 Mar/); assert.match(setDate('2025-12-05', now), /^released 5 Dec/); assert.equal(setDate('', now), null);
});

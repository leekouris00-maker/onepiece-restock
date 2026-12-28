import test from 'node:test';
import assert from 'node:assert/strict';
import { GRACE, decided, remember } from '../../src/pickdone.js';
const now = 1798439314000, q = { id: 's:t:1' };
test('a decided pick stays away until a job that started well after the decision says otherwise', () => {
  const done = remember({}, 's:t:1', 'skip', now);
  assert.equal(decided(q, done, now / 1000 - 900), true);          // the old file
  assert.equal(decided(q, done, now / 1000 + 60), true);           // a run already under way when Skip was tapped
  assert.equal(decided(q, done, (now + GRACE) / 1000 + 1), false); // a later run still lists it: show it
  assert.equal(decided({ id: 's:t:2' }, done, 0), false);
  assert.equal(decided(q, undefined, 0), false);
});
test('only a week of decisions is kept', () => {
  assert.deepEqual(Object.keys(remember({ old: { how: 'skip', at: now - 8 * 86400000 }, a: { how: 'skip', at: now - 1000 } }, 'b', 'approved', now)), ['a', 'b']);
});

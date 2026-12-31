// Cards saved before signing up (src/guest.js)
import test from 'node:test';
import assert from 'node:assert/strict';
import { GUEST_MAX, copies, guestLeft, guestRoom, guestToMove, readGuestText, guestFull } from '../../src/guest.js';

const row = (id, qty = 1) => ({ id, name: 'Card ' + id, qty });

test('copies counts cards, not entries', () => {
  assert.equal(copies([]), 0);
  assert.equal(copies([row('a'), row('b', 3)]), 4);
  assert.equal(copies([{ id: 'x', name: 'n' }, row('y', 0), row('z', '2')]), 4);   // no qty and 0 count as 1
});

test('room: up to the limit, never over it', () => {
  const nine = [row('a', 9)];
  assert.equal(GUEST_MAX, 10);
  assert.equal(guestLeft(nine), 1);
  assert.ok(guestRoom(nine, [...nine, row('b')]));            // the 10th card
  assert.ok(!guestRoom([...nine, row('b')], [...nine, row('b'), row('c')]));   // the 11th
  assert.ok(!guestRoom([], [row('a', 11)]));                  // one entry of ×11
  assert.equal(guestLeft([row('a', 14)]), 0);
});

test('room: a full list can still be edited, undone and made smaller', () => {
  const full = [row('a', 10)];
  assert.ok(guestRoom(full, [{ ...row('a', 10), cond: 'PSA 10' }]));
  assert.ok(guestRoom(full, [row('a', 4)]));
  assert.ok(guestRoom(full, []));
  const over = [row('a', 14)];                                // saved under an older, higher limit
  assert.ok(guestRoom(over, [row('a', 14)]));
  assert.ok(!guestRoom(over, [row('a', 15)]));
});

test('moving into an account: every card once, and twice changes nothing', () => {
  const guest = [row('g1'), row('g2', 2)];
  assert.deepEqual(guestToMove([], guest), guest);
  assert.deepEqual(guestToMove([row('m1')], guest), guest);
  assert.deepEqual(guestToMove([row('m1'), row('g1')], guest), [row('g2', 2)]);   // g1 already moved
  assert.deepEqual(guestToMove([row('g1'), row('g2', 2)], guest), []);
  assert.deepEqual(guestToMove(null, null), []);
});

test('a broken saved value is an empty list', () => {
  assert.deepEqual(readGuestText(null), []);
  assert.deepEqual(readGuestText('{oops'), []);
  assert.deepEqual(readGuestText('{"a":1}'), []);
  assert.deepEqual(readGuestText(JSON.stringify([row('a'), null, { id: 'b' }, 5])), [row('a')]);
});

test('the over-the-limit error can be told apart', () => {
  const e = guestFull();
  assert.ok(e.guestFull);
  assert.match(e.message, /10 cards on this device/);
});

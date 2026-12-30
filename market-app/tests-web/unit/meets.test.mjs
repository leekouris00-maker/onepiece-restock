// src/meets.js: codes, times, whose cards, photos still missing (28 Dec 2026)
import test from 'node:test';
import assert from 'node:assert/strict';
import { TIMES, clock, codeIn, dayChoices, fullProof, lacking, looksLikeHome, momentOf, mySide, qrText, readMatch, spaced, whyText } from '../../src/meets.js';

test('only our own QR codes are read', () => {
  assert.equal(codeIn(qrText('012345')), '012345');
  for (const x of ['012345', 'https://onemate.au/t/abc', 'onemate-meet:12345', 'onemate-meet:1234567', null]) assert.equal(codeIn(x), null);
  assert.equal(spaced('012345'), '012 345'); assert.equal(clock(65), '1:05'); assert.equal(clock(-3), '0:00');
  assert.match(whyText({ why: 'wrong', left: 1 }), /1 try left/);
});
test('days and times', () => {
  const now = new Date(2026, 11, 28, 21, 0), days = dayChoices(now);
  assert.equal(days.length, 14); assert.equal(days[1][1], 'Tomorrow'); assert.match(days[3][1], /Thu/);
  assert.deepEqual([TIMES[0][1], TIMES[6][1], TIMES.at(-1)[1]], ['9:00 am', '12:00 pm', '8:00 pm']);
  const at = momentOf(4, 810, now); assert.deepEqual([at.getFullYear(), at.getMonth(), at.getDate(), at.getHours(), at.getMinutes()], [2027, 0, 1, 13, 30]);
});
test('a street address gets a second look, a shop name doesn’t', () => {
  for (const x of ['12 Smith St', 'Unit 4/9 Hill Road, Clayton', '7a Rose Avenue']) assert.equal(looksLikeHome(x), true, x);
  for (const x of ['Clayton library', 'Food court, Chadstone', 'Gate 3, Melbourne Central', 'Cherry Collectables']) assert.equal(looksLikeHome(x), false, x);
});
test('whose cards, and which still need photos', () => {
  const r = { items: [{ id: 'm' }], offer: [{ id: 't' }] };
  assert.deepEqual(mySide(r, true), { mine: r.items, theirs: r.offer }); assert.deepEqual(mySide(r, false), { mine: r.offer, theirs: r.items });
  const full = { front: 'a', back: 'b', note: 'c' };
  assert.equal(fullProof(full), true); assert.equal(fullProof({ front: 'a', back: 'b', corners: 'c' }), false);
  assert.deepEqual(lacking([{ id: 'x' }, { id: 'y' }, { id: 'z' }], { x: full }, ['x', 'y']).map(i => i.id), ['y']);
});
test('the picture check only speaks up when it’s sure', () => {
  const of = k => ({ k });
  assert.deepEqual(readMatch({ status: 'match', k: 't:2', group: ['t:2'] }, 't:1', of), { is: 'other', card: { k: 't:2' } });
  assert.deepEqual(readMatch({ status: 'match', k: 't:2', group: ['t:2', 't:1'] }, 't:1', of), { is: 'same' });
  for (const m of [null, { status: 'unsure', k: 't:2' }, { status: 'off' }, { status: 'none' }]) assert.deepEqual(readMatch(m, 't:1', of), { is: 'unsure' });
});

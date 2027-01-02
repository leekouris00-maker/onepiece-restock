import test from 'node:test';
import assert from 'node:assert/strict';
import { POINTS, mix, mixColor, pathOf, smoothHeights, stepHeights } from '../../src/linemath.js';

test('a smooth line read at even places starts, ends and passes through its own days', () => {
  const ys = [100, 40, 60, 10], h = smoothHeights(ys, 31);
  assert.equal(h.length, 31);
  [0, 10, 20, 30].forEach((i, k) => assert.ok(Math.abs(h[i] - ys[k]) < 0.1, `${h[i]} ${ys[k]}`));
  assert.ok(h.every(v => v >= 10 - 1e-6 && v <= 100 + 1e-6));
  assert.equal(smoothHeights([5, 5]).length, POINTS);
});
test('a stepped line holds each price until the next', () => {
  assert.deepEqual(stepHeights([[0, 9], [0.5, 3]], 5), [9, 9, 3, 3, 3]);
  assert.deepEqual(stepHeights([[0.4, 7]], 3), [7, 7, 7]);
});
test('part way is part way, and the ends are exact', () => {
  assert.deepEqual(mix([0, 10], [10, 0], 0), [0, 10]); assert.deepEqual(mix([0, 10], [10, 0], 1), [10, 0]); assert.deepEqual(mix([0, 10], [10, 0], 0.5), [5, 5]);
  assert.equal(mixColor('#000000', '#ff0000', 0.5), 'rgb(128,0,0)'); assert.equal(mixColor('red', '#00ff00', 0.5), '#00ff00');
  assert.equal(pathOf([1, 2, 3], 0, 10), 'M0.0,1.0L5.0,2.0L10.0,3.0');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { inReach } from '../../src/near.js';
const at = (left, top, w = 120, h = 168) => ({ left, top, right: left + w, bottom: top + h });
test('pictures on screen, or within a screen of it, load; the rest wait', () => {
  assert.ok(inReach(at(18, 260), 390, 844));
  assert.ok(inReach(at(700, 260), 390, 844), 'next few cards along a row');
  assert.ok(!inReach(at(1200, 260), 390, 844), 'far along a row');
  assert.ok(inReach(at(18, 1500), 390, 844), 'a screen further down');
  assert.ok(!inReach(at(18, 2400), 390, 844), 'two screens further down');
  assert.ok(inReach(at(18, -600), 390, 844), 'just scrolled past');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readReturn } from '../../src/oauth.js';
const H = '#access_token=a&refresh_token=b&expires_in=3600', NOW = 1e12;
test('keys are taken when this tab left for Apple or Google', () => assert.deepEqual(readReturn(H, NOW - 60e3, NOW), { access_token: 'a', refresh_token: 'b' }));
test('a link from someone else never signs you in', () => { assert.equal(readReturn(H, null, NOW), null); assert.equal(readReturn(H, NOW - 16 * 60e3, NOW), null); });
test('a password reset link is left to the reset page', () => assert.equal(readReturn(H + '&type=recovery', NOW - 1, NOW), null));
test('changing your mind is not an error; a real one is passed on', () => {
  assert.deepEqual(readReturn('#error=access_denied', NOW - 1, NOW), { error: 'cancelled' });
  assert.deepEqual(readReturn('#error=server_error&error_description=Nope', NOW - 1, NOW), { error: 'Nope' });
});

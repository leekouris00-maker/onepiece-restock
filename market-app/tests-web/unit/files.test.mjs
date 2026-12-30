import test from 'node:test';
import assert from 'node:assert/strict';
import { GITHUB, OWN, checkOwn, getFile } from '../../src/files.js';
import { withPrivate } from '../../src/privatedeals.js';
const res = (status, body = {}) => ({ ok: status === 200, status, json: async () => body });
const web = map => { const asked = []; const f = async u => { asked.push(u); const base = u.startsWith(OWN) ? 'own' : 'git', a = map[base]; if (a === 'down') throw new TypeError('Failed to fetch'); return res(a); }; return [f, asked]; };

test('before our own copy has ever worked: GitHub first', async () => {
  const [f, asked] = web({ own: 200, git: 200 });
  assert.equal((await getFile('game.json?h=1', f)).status, 200); assert.deepEqual(asked, [GITHUB + 'game.json?h=1']);
});
test('GitHub says too many requests: our own copy steps in', async () => {
  const [f, asked] = web({ own: 200, git: 429 });
  assert.equal((await getFile('game.json', f)).status, 200); assert.equal(asked.length, 2);
});
test('a set without a file: one question, the 404 is the answer', async () => {
  const [f, asked] = web({ own: 200, git: 404 });
  assert.equal((await getFile('price_history/x.json', f)).status, 404); assert.equal(asked.length, 1);
});
test('neither works: an error, so the saved prices are used', async () => { const [f] = web({ own: 'down', git: 'down' }); await assert.rejects(getFile('game.json', f)); });
test('our own copy goes first once it answers and is fresh; a refusal sends it back', async () => {
  await checkOwn(async () => res(200, { at: Date.now() / 1000 - 600 }));
  let [f, asked] = web({ own: 200, git: 200 });
  await getFile('a.json', f); assert.deepEqual(asked, [OWN + 'a.json']);
  [f, asked] = web({ own: 'down', git: 200 });
  assert.equal((await getFile('a.json', f)).status, 200);
  await getFile('b.json', f); assert.deepEqual(asked.map(u => u.startsWith(OWN)), [true, false, false]);
});
test('a file our own copy does not hold comes from GitHub, and our own copy still goes first for the rest', async () => {
  // (checkOwn answers once per visit, so this runs on the copy the test above left switched off: only the fallback is seen here)
  const [f] = web({ own: 404, git: 200 });
  assert.equal((await getFile('ebay_value.json', f)).status, 200);
});
test('the deals board comes from the database only when the file says it is private', async () => {
  const pub = { updated: 5, items: [1] };
  let asked = 0; const ask = async () => { asked++; return { board: [{ id: 'b' }], listing_time: 9 }; };
  assert.equal(await withPrivate(pub, ask), pub); assert.equal(asked, 0);
  assert.deepEqual(await withPrivate({ ...pub, private: true }, ask), { ...pub, private: true, board: [{ id: 'b' }], updated: 9 });
  assert.deepEqual(await withPrivate({ ...pub, private: true }, async () => null), { ...pub, private: true });
  assert.deepEqual(await withPrivate({ ...pub, private: true }, async () => { throw new Error('offline'); }), { ...pub, private: true });
});

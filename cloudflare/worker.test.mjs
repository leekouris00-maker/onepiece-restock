import test from 'node:test';
import assert from 'node:assert/strict';
import { about, rewrite, shard } from './worker.js';
const files = { [`names/${shard('t:77')}.json`]: { 't:77': ['Shanks "Red" (Alternate Art)', 'OP09-001', 'Emperors', 1234.5] }, [`names/${shard('s:OP09')}.json`]: { 's:OP09': ['Emperors', null, 160] } };
const get = async u => { const f = files[u.split('/data/')[1]]; return { ok: !!f, json: async () => f }; };
test('a card link says which card and what it is worth', async () => {
  assert.equal((await about('/card/t%3A77', get)).title, 'Shanks "Red" (Alternate Art) OP09-001 · A$1,235');
  assert.equal((await about('/card/t:77', get)).title, (await about('/card/t%3A77', get)).title);
  assert.match((await about('/set/op09', get)).title, /^Emperors/);
});
test('anything unknown keeps the ordinary page', async () => { for (const p of ['/card/t:1', '/market', '/card/%E0%A4%A', '/card/t:77/x']) assert.equal(await about(p, get), null, p); });
test('names are written into the page safely, "$" included', () => {
  const html = '<title>OneMate</title><meta name="description" content="a"><meta property="og:title" content="b"><meta property="og:description" content="c"><meta property="og:url" content="d">';
  const h = rewrite(html, 'https://onemate.au/card/t:77', { title: 'A <b>"x"</b> · A$12 $& $1', text: 't' });
  assert.ok(h.includes('<title>A &lt;b&gt;&quot;x&quot;&lt;/b&gt; · A$12 $&amp; $1 · OneMate</title>')); assert.ok(!h.includes('<b>')); assert.ok(h.includes('rel="canonical" href="https://onemate.au/card/t:77"'));
});

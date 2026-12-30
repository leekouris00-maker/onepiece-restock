import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const src = fs.readFileSync(new URL('../../src/errors.jsx', import.meta.url), 'utf8');
const { worthTelling, pageName } = new Function(src.slice(src.indexOf('const NOISE'), src.indexOf('const told')).replaceAll('export ', '') + ';return { worthTelling, pageName };')();
test('real errors are told, a dropped connection is not', () => {
  assert.ok(worthTelling("Cannot read properties of undefined (reading 'k')"));
  for (const m of ['Failed to fetch', 'Load failed', 'AbortError: The operation was aborted', 'Script error.', 'ResizeObserver loop completed', '']) assert.ok(!worthTelling(m), m);
});
test('the page is named without saying which card, list or person', () => {
  assert.equal(pageName('/card/t:12345'), '/card/*'); assert.equal(pageName('/t/ab12cd34?x=1'), '/t/*'); assert.equal(pageName('/market?tab=deals'), '/market'); assert.equal(pageName(''), '/');
});

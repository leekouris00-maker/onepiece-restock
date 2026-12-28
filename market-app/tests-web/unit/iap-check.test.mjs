// The purchase check (supabase/functions/iap-check): run the real function against a pretend database and RevenueCat.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const day = 864e5, at = n => new Date(Date.now() + n * day).toISOString();
let src = fs.readFileSync(new URL('../../supabase/functions/iap-check/index.ts', import.meta.url), 'utf8');
src = stripTypeScriptTypes(src).replace(/^import .*$/m, '').replace(/export function/g, 'function');

async function call(cur, rcUntil, extra = {}) {
  let handler, saved = null;
  const createClient = () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: cur }) }) }), upsert: async r => { saved = r; return {}; } }),
  });
  const sub = rcUntil ? { entitlements: { pro: { expires_date: rcUntil, product_identifier: 'onemate_pro_1y' } }, subscriptions: { onemate_pro_1y: { store: 'app_store', period_type: 'normal', ...extra } } } : {};
  new Function('createClient', 'Deno', 'fetch', src)(createClient, { env: { get: () => 'x' }, serve: h => { handler = h; } }, async () => ({ ok: true, json: async () => ({ subscriber: sub }) }));
  const r = await (await handler(new Request('https://x.test', { method: 'POST', headers: { Authorization: 'Bearer t' } }))).json();
  return { r, saved };
}

test('buying during the free trial switches to the bought plan, even a one-day test plan', async () => {
  const { r, saved } = await call({ source: 'trial', until: at(7) }, at(1));
  assert.equal(r.member, true); assert.equal(r.changed, true);
  assert.equal(saved.source, 'apple'); assert.equal(saved.status, 'active');
});
test('no Pro yet: the plan is saved', async () => assert.equal((await call(null, at(365))).saved.source, 'apple'));
test('an expired or refunded plan does not take the trial away', async () => {
  assert.equal((await call({ source: 'trial', until: at(5) }, at(-1))).saved, null);
  assert.equal((await call({ source: 'trial', until: at(5) }, at(-1), { refunded_at: at(-1) })).saved, null);
});
test('a longer website plan or gift is still kept', async () => {
  for (const source of ['stripe', 'gift', 'pass']) assert.equal((await call({ source, until: at(300) }, at(30))).saved, null);
});
test('nothing bought: the trial stays', async () => { const { r, saved } = await call({ source: 'trial', until: at(7) }, null); assert.equal(saved, null); assert.equal(r.member, true); });

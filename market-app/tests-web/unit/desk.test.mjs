// The trade desk's numbers and steps (src/desk.js): verified trade fees by value, consignment commission and payout,
// who sees what on a trade, and the payment link. The same fee tables are in supabase/2026-12-18-verified-consign.sql.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CAP, CONSIGN_MIN, FEE_TIERS, VT_STEPS, CS_STEPS, consignCut, consignPayout, csOpen, csStep, dollars, itemsValue, tierWords, tradeFee, vtPayLink, vtSides, vtStep, vtTotal } from '../../src/desk.js';

test('verified trade fee: by the value of the cards you send, less for members', () => {
  assert.deepEqual([0, 50, 99.99].map(v => tradeFee(v, false)), [8, 8, 8]);
  assert.deepEqual([100, 250, 499.99].map(v => tradeFee(v, false)), [12, 12, 12]);
  assert.deepEqual([500, 999, 1000].map(v => tradeFee(v, false)), [18, 18, 18]);
  assert.deepEqual([50, 250, 800].map(v => tradeFee(v, true)), [5, 7, 11]);
  assert.equal(tradeFee(null, false), 8); assert.equal(tradeFee(undefined, true), 5);
  for (const t of FEE_TIERS) assert.ok(t[2] < t[1], 'members always pay less');
  assert.deepEqual(FEE_TIERS.map(tierWords), ['Under A$100', 'A$100 to A$500', 'A$500 to A$1,000']);
  assert.equal(vtTotal(8, 9.5), 17.5); assert.equal(vtTotal(8, null), 8);
});

test('consignment: 15%, members 10%, A$5 at least; the payout is the rest', () => {
  assert.equal(consignCut(200, false), 30); assert.equal(consignPayout(200, false), 170);
  assert.equal(consignCut(200, true), 20); assert.equal(consignPayout(200, true), 180);
  assert.equal(consignCut(20, false), 5); assert.equal(consignCut(40, true), 5);
  assert.equal(consignCut(159.99, false), 24); assert.equal(consignPayout(159.99, false), 135.99);
  assert.equal(CONSIGN_MIN, 50); assert.equal(CAP, 1000);
});

test('money words', () => {
  assert.equal(dollars(8), 'A$8'); assert.equal(dollars(17.5), 'A$17.50'); assert.equal(dollars(1000), 'A$1,000'); assert.equal(dollars('12'), 'A$12');
});

test('value of a side: catalogue price × rate × how many; cards with no price count as nothing', () => {
  const d = { fx: 1.5, card: k => (k === 't:1' ? { k, m: 10 } : k === 't:2' ? { k, m: null } : null), refPrice: c => ({ usd: c.m }) };
  assert.equal(itemsValue(d, [{ card: 't:1', qty: 2 }, { card: 't:2', qty: 1 }, { card: 'u:x' }, { card: null }]), 30);
  assert.equal(itemsValue(d, null), 0);
});

test('a trade as each trader sees it', () => {
  const v = { side: 'b', status: 'problem', a_name: 'Ann', b_name: 'Ben', a_items: [{ id: 'a1' }], b_items: [{ id: 'b1' }, { id: 'b2' }], a_ok: true, b_ok: false,
    a_fee: 8, b_fee: 7, b_pro: true, a_paid: true, b_paid: false, problem_side: 'a' };
  const s = vtSides(v);
  assert.equal(s.theirName, 'Ann'); assert.equal(s.mine.length, 2); assert.equal(s.theirs.length, 1);
  assert.equal(s.myOk, false); assert.equal(s.theirOk, true); assert.equal(s.myFee, 7); assert.equal(s.myPro, true);
  assert.equal(s.myPaid, false); assert.equal(s.theirPaid, true);
  assert.equal(s.iChoose, true, 'Ben chooses when Ann’s card failed'); assert.equal(s.myProblem, false);
  const a = vtSides({ ...v, side: 'a' });
  assert.equal(a.iChoose, false); assert.equal(a.myProblem, true);
  assert.equal(vtSides({ ...v, problem_side: 'both' }).iChoose, false, 'nobody chooses when both failed');
  assert.equal(vtSides({ side: 'a' }).theirName, 'A OneMate collector');
});

test('trackers: every status lands on a step, or stops the tracker', () => {
  assert.deepEqual(['lines', 'pay', 'post', 'check', 'problem', 'ship', 'sent', 'done'].map(vtStep), [0, 1, 2, 3, 3, 3, 4, 5]);
  assert.equal(vtStep('cancelled'), -1); assert.equal(vtStep('return'), -1); assert.equal(VT_STEPS.length, 6);
  assert.deepEqual(['asked', 'accepted', 'posted', 'here', 'listed', 'sold', 'paid'].map(csStep), [0, 1, 1, 2, 3, 4, 5]);
  assert.equal(csStep('declined'), -1); assert.equal(CS_STEPS.length, 6);
  assert.deepEqual(['asked', 'listed', 'sold', 'return'].map(csOpen), [true, true, true, true]);
  assert.deepEqual(['paid', 'declined', 'withdrawn', 'returned'].map(csOpen), [false, false, false, false]);
});

test('the payment link says which trade and side it is for', () => {
  const u = new URL(vtPayLink('https://buy.stripe.com/abc', { id: 'OM-1A2B3C', side: 'b' }, { user: { email: 'ben@x.au' } }));
  assert.equal(u.searchParams.get('client_reference_id'), 'vt-OM-1A2B3C-b');
  assert.equal(u.searchParams.get('prefilled_email'), 'ben@x.au');
  assert.equal(vtPayLink(null, { id: 'x', side: 'a' }), null);
});

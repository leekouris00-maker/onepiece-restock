// Card-matching audit (20 Dec 2026): how the Deal Checker picks a printing when several share a card number.
// Nothing in src/dealcheck.js is changed by this file. The first tests pin down what works; the `todo` tests state
// the behaviour the audit wants and fail today (node reports them as todo, the run stays green). See
// tests/test_audit_card_matching.py for the Python side and audit/README.md for the findings.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { pickVersion, verdict, fromEbay } from '../../src/dealcheck.js';

const rules = JSON.parse(fs.readFileSync(new URL('../../../deal_check.json', import.meta.url), 'utf8')).rules;
// One row of deal_check.json: OP01-016 with no version words is six different English products (16 Dec 2026).
// [app key, name, market A$, sold [median, n, p25, p75], asking, the other printings, the row's set]
const NAMI = ['t:454534', 'Nami', 3.85, [4, 12, 3, 5], null,
  [['t:706310', 'Nami', 0.71, null, 'ST-31: Starter Deck'], ['t:656656', 'Nami - OP01-016 (Luffy Deck)', 0.84, null, 'Learn Together Deck Set'],
    ['t:523775', 'Nami (Gift Collection 2023)', 84.34, [80, 6, 70, 90], 'Gift Collection 2023']], 'OP01: Romance Dawn'];
const data = { rules, cards: { 'en|OP01-016|': NAMI } };
const listing = (title, price) => fromEbay({ id: '111111111111', title, price, currency: 'AUD', post: 0, country: 'AU',
  aspects: [{ name: 'Language', value: 'English' }], seller: ['99.9', 5000], sellerId: 's', url: 'https://www.ebay.com.au/itm/111111111111' }, rules);

test('a title that names a product picks that product', () => {
  assert.equal(pickVersion('Nami OP01-016 Gift Collection 2023 English', NAMI, null, 'OP01-016').how, 'title');
  assert.equal(pickVersion('Nami OP01-016 Gift Collection 2023 English', NAMI, null, 'OP01-016').at, 3);
  assert.equal(pickVersion('Nami OP01-016 ST31 Starter Deck English', NAMI, null, 'OP01-016').at, 1);
});

test('the member’s own choice always wins', () => {
  const v = pickVersion('Nami OP01-016 R English', NAMI, 't:523775', 'OP01-016');
  assert.deepEqual([v.at, v.how], [3, 'you']);
});

test('today: a title that names nothing falls back to the original set printing, and says so', () => {
  const v = pickVersion('One Piece Nami OP01-016 R English NM', NAMI, null, 'OP01-016');
  assert.deepEqual([v.at, v.how], [0, 'home']);
  const r = verdict(listing('One Piece Nami OP01-016 R English NM', 3), data);
  assert.equal(r.picked.how, 'home');
  assert.equal(r.versions.length, 4);
});

// KNOWN FAILURE (audit finding 5). Wanted: when the title can't place the listing on one printing and no photo
// or member choice has settled it, there is no price verdict, only "which of these is it?".
test('an unresolved printing gets no price verdict until the photo or the member settles it', { todo: 'audit finding 5: pickVersion defaults to the home printing' }, () => {
  const r = verdict(listing('One Piece Nami OP01-016 R English NM', 3), data);
  assert.equal(r.v, 'cant');
  assert.equal(r.why, 'version');
});

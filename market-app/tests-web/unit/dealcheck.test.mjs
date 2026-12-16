// Deal Checker (src/dealcheck.js): what was pasted, the landed cost, and the verdict. Uses the rules the Python
// writes (run `python deal_check_data.py` first; tests/test_deal_check.py checks the title reading itself).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fromEbay, fromText, keyOf, landed, parseInput, verdict, verdictWord } from '../../src/dealcheck.js';

const file = JSON.parse(fs.readFileSync(new URL('../../../deal_check.json', import.meta.url), 'utf8'));
const rules = file.rules;
// one Japanese alt art that sells for A$100 (9 sales, A$90-110) and one English card with no sales
const cards = {
  'ja|OP05-119|aa': ['j:OP05-119_p1', 'Monkey.D.Luffy', 105, [100, 9, 90, 110], [[98, 'shopa', '111111111111'], [104, 'shopb', '222222222222'], [120, 'shopc', '333333333333']]],
  'en|OP05-119|aa': ['t:1', 'Monkey.D.Luffy (119) (Alternate Art)', 220, null, null],
  'en|OP01-001|': ['t:2', 'Roronoa Zoro (001)', 12, [10, 5, 9, 11], null],
  'en|OP09-004|sp': ['t:3', 'Shanks (SP)', 300, [300, 6, 100, 400], null],
};
const data = { rules, cards };
const ebay = (o = {}) => fromEbay({ id: '999999999999', title: 'One Piece Luffy OP05-119 SEC Parallel Japanese', price: 80, currency: 'AUD', post: 0, country: 'AU',
  aspects: [{ name: 'Language', value: 'Japanese' }], seller: ['99.8', 2500], sellerId: 'me', url: 'https://www.ebay.com.au/itm/999999999999', ...o }, rules);

test('what was pasted: eBay links, item numbers, short links, text with a price', () => {
  assert.deepEqual(parseInput('https://www.ebay.com.au/itm/137984628284?hash=abc'), { item: '137984628284' });
  assert.deepEqual(parseInput('Look: https://www.ebay.com/itm/one-piece-luffy/137984628284'), { item: '137984628284' });
  assert.deepEqual(parseInput('137984628284'), { item: '137984628284' });
  assert.deepEqual(parseInput('https://ebay.us/m/AbCdEf'), { link: 'https://ebay.us/m/AbCdEf' });
  assert.deepEqual(parseInput('https://ebay.io/m/Fo95cg'), { link: 'https://ebay.io/m/Fo95cg' });      // what the eBay app's Share gives
  assert.deepEqual(parseInput('Check out this item on eBay! https://ebay.io/m/Fo95cg'), { link: 'https://ebay.io/m/Fo95cg' });
  assert.deepEqual(parseInput('ebay.com.au/sch/i.html?_nkw=luffy'), { shortLink: true });
  assert.deepEqual(parseInput('Nami OP02-036 SR Japanese $45'), { text: 'Nami OP02-036 SR Japanese $45', price: 45 });
  assert.equal(parseInput('Luffy OP05-119 manga A$1,570.70 ono').price, 1570.7);
  assert.equal(parseInput('Luffy OP05-119').price, null);       // the card number is never read as a price
  assert.equal(parseInput('  '), null);
});

test('landed cost: GST only from overseas, and A$8 assumed when postage is not shown', () => {
  assert.deepEqual(landed(100, 10, false, rules), { price: 100, post: 10, gst: 0, postGuess: false, total: 110 });
  assert.deepEqual(landed(100, 10, true, rules), { price: 100, post: 10, gst: 11, postGuess: false, total: 121 });
  assert.equal(landed(100, null, false, rules).total, 108);
  assert.equal(ebay({ country: 'JP', price: 50, post: 5 }).total, 60.5);
});

test('good buy: 10%+ under the exact card’s sales, established seller, language on the listing', () => {
  const r = verdict(ebay(), data);
  assert.equal(r.v, 'good'); assert.equal(r.sure, true); assert.equal(verdictWord(r), 'Good buy');
  assert.equal(r.card.key, 'ja|OP05-119|aa'); assert.equal(r.worth, 100); assert.equal(r.worthFrom, 'sold'); assert.equal(r.diff, 20); assert.equal(r.pct, 20);
  assert.deepEqual(r.flags, []);
});
test('fair inside 10% either way, overpriced beyond it', () => {
  assert.equal(verdict(ebay({ price: 95 }), data).v, 'fair');
  assert.equal(verdict(ebay({ price: 105 }), data).v, 'fair');
  const r = verdict(ebay({ price: 130 }), data);
  assert.equal(r.v, 'over'); assert.equal(r.diff, -30);
});
test('what established sellers ask now caps the value when it is under the sales', () => {
  const c = { ...cards, 'ja|OP05-119|aa': [null, 'Luffy', null, [100, 9, 90, 110], [[60, 'a', '1'], [62, 'b', '2'], [64, 'c', '3']]] };
  const r = verdict(ebay({ price: 80 }), { rules, cards: c });
  assert.equal(r.worth, 62); assert.equal(r.worthFrom, 'going'); assert.equal(r.v, 'over');
  assert.ok(r.notes.some(n => /established seller has the same card for A\$60\.00/.test(n)));
});
test('the listing itself and its own seller are not "other sellers"', () => {
  const own = verdict(ebay({ id: '111111111111' }), data), mine = verdict(ebay({ sellerId: 'shopb' }), data);
  assert.equal(own.asking.n, 2); assert.equal(own.asking.low, 104);
  assert.equal(mine.asking.n, 2); assert.deepEqual(mine.asking.list, [98, 120]);
});
test('too cheap to trust at 55% under: no verdict, a red flag', () => {
  const r = verdict(ebay({ price: 40 }), data);
  assert.equal(r.v, 'cant'); assert.equal(r.why, 'cheap'); assert.equal(r.flags.length, 1);
});
test('a weak seller, a guessed language or a pasted listing is a good price, not a "Good buy"', () => {
  const weak = verdict(ebay({ seller: ['97.5', 40] }), data);
  assert.equal(weak.v, 'good'); assert.equal(weak.sure, false); assert.equal(verdictWord(weak), 'Good price'); assert.match(weak.flags[0], /97\.5% positive from 40/);
  const pasted = verdict(fromText('Luffy OP05-119 parallel japanese', 70, 10, false, rules), data);
  assert.equal(pasted.v, 'good'); assert.equal(pasted.sure, false); assert.equal(pasted.total, 80);
});
test('no sales of the exact card: can’t tell, with what we do know', () => {
  const r = verdict(fromText('Luffy OP05-119 alt art english', 150, 0, false, rules), data);
  assert.equal(r.v, 'cant'); assert.equal(r.why, 'nosales'); assert.equal(r.market, 220); assert.equal(r.sold, null); assert.equal(r.worth, null);
});
test('sales spread too wide to be one version are not used', () => {
  const r = verdict(fromText('Shanks OP09-004 SP english', 120, 0, false, rules), data);
  assert.equal(r.v, 'cant'); assert.equal(r.sold, null); assert.ok(r.soldMixed);
});
test('another version is never priced as this card', () => {
  const manga = verdict(ebay({ title: 'One Piece Luffy OP05-119 Manga Parallel Japanese' }), data);
  assert.equal(manga.card.key, 'ja|OP05-119|manga'); assert.equal(manga.v, 'cant'); assert.equal(manga.why, 'unknown'); assert.equal(manga.sold, null);
  const promo = verdict(fromText('Zoro OP01-001 english grand battle promo', 5, 0, false, rules), data);
  assert.equal(promo.v, 'cant'); assert.equal(promo.why, 'printing'); assert.equal(promo.sold, null);      // the pack card's sales are not this promo's
  const plain = verdict(fromText('Zoro OP01-001 english', 8, 0, false, rules), data);
  assert.equal(plain.v, 'good'); assert.equal(plain.card.key, keyOf('en', 'OP01-001', []));
});
test('graded, damaged, lots and proxies get no verdict', () => {
  for (const t of ['Luffy OP05-119 parallel japanese PSA 10', 'Luffy OP05-119 parallel japanese damaged', 'Luffy OP05-119 parallel japanese x4 playset', 'Custom proxy Luffy OP05-119 parallel japanese']) {
    const r = verdict(ebay({ title: t }), data);
    assert.equal(r.v, 'cant', t); assert.equal(r.why, 'flag', t); assert.equal(r.worth, null, t);
  }
});
test('no card number, two card numbers, unclear language', () => {
  assert.equal(verdict(fromText('Luffy alt art', 50, 0, false, rules), data).v, 'nocard');
  assert.equal(verdict(fromText('OP05-119 and OP01-001', 50, 0, false, rules), data).why, 'more than one card number');
  const both = fromText('Luffy OP05-119 parallel japanese english', 80, 0, false, rules);
  assert.equal(verdict(both, data).why, 'language');
  assert.equal(verdict(both, data, { lang: 'ja' }).v, 'good');
  assert.equal(verdict(both, data, { lang: 'ja' }).card.by, 'you');
});
test('an offer is suggested only where offers are on and it is not already good', () => {
  const r = verdict(ebay({ price: 100, offers: true, country: 'JP', post: 5 }), data);     // lands at 115.5: over
  assert.equal(r.v, 'over'); assert.equal(r.offer, 76);                                    // (90 / 1.1) - 5 = 76.8
  assert.equal(verdict(ebay({ offers: true }), data).offer, null);
  assert.equal(verdict(ebay({ price: 100 }), data).offer, null);
});
test('every card in the real table has a readable row', () => {
  let n = 0;
  for (const [k, row] of Object.entries(file.cards)) {
    assert.match(k, /^(en|ja)\|[^|]+\|[a-z_,0-9]*$/); assert.equal(row.length, 5);
    if (row[3]) { assert.ok(row[3][0] > 0 && row[3][1] >= rules.min_sold, k); n++; }
  }
  assert.ok(n > 0);
});

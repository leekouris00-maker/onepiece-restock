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
// printingSchema 2: a table built with the printing checks (20 Dec 2026). An older one gets no Japanese or shared-number verdict.
const data = { rules, printingSchema: 2, cards };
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
  const c = { ...cards, 'ja|OP05-119|aa': ['j:OP05-119_p1', 'Luffy', null, [100, 9, 90, 110], [[60, 'a', '1'], [62, 'b', '2'], [64, 'c', '3']]] };
  const r = verdict(ebay({ price: 80 }), { rules, printingSchema: 2, cards: c });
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
test('a number shared by several printings: no verdict until the title names one or the member picks (20 Dec 2026: never the set printing by default)', () => {
  const nami = { 'en|OP01-016|': ['t:454534', 'Nami', 3.85, [4, 6, 3.5, 4.5], null, [['t:706310', 'Nami', 0.71, null, 'ST-31: Starter Deck 31 RED Monkey.D.Luffy'],
    ['t:656656', 'Nami - OP01-016 (Luffy Deck)', 0.84, null, 'LT01: Learn Together Deck Set'], ['t:523775', 'Nami (Gift Collection 2023)', 84.34, [80, 5, 75, 85], 'One Piece Promotion Cards']], 'OP01: Romance Dawn'],
    'en|OP05-119|aa': ['t:530122', 'Monkey.D.Luffy (119) (Alternate Art)', 219, [200, 5, 190, 210], null, [['t:586960', 'Monkey.D.Luffy (OP05-119) (Alternate Art)', 308, [300, 5, 290, 310], 'PRB01: Premium Booster -The Best-']], 'OP05: Awakening of the New Era'] };
  const d2 = { rules, printingSchema: 2, cards: nami };
  const plain = verdict(fromText('Nami OP01-016 Rare One Piece English', 3, 0, false, rules), d2);
  assert.equal(plain.v, 'cant'); assert.equal(plain.why, 'ambiguous'); assert.equal(plain.card.k, null); assert.equal(plain.picked.how, 'unresolved'); assert.equal(plain.versions.length, 4);
  assert.equal(plain.sold, null); assert.equal(plain.worth, null); assert.equal(plain.market, null); assert.equal(plain.confirm, null);
  const set = verdict(fromText('Nami OP01-016 Rare One Piece English', 3, 0, false, rules), d2, { k: 't:454534' });      // the member picks the set printing
  assert.equal(set.card.k, 't:454534'); assert.equal(set.picked.how, 'you'); assert.equal(set.market, 3.85); assert.equal(set.sold.median, 4); assert.equal(set.v, 'good');
  const deck = verdict(fromText('Nami OP01-016 Luffy Deck English', 3, 0, false, rules), d2);
  assert.equal(deck.card.k, 't:656656'); assert.equal(deck.picked.how, 'title'); assert.equal(deck.sold, null); assert.equal(deck.v, 'cant');      // not the set printing's sales
  const gift = verdict(fromText('Nami OP01-016 Gift Collection 2023 English', 60, 0, false, rules), d2);
  assert.equal(gift.v, 'cant'); assert.equal(gift.why, 'flag');      // the feed reads "gift collection" as a boxed product: no verdict
  const st = verdict(fromText('Nami OP01-016 ST31 starter deck English', 3, 0, false, rules), d2);
  assert.equal(st.card.k, 't:706310');
  const you = verdict(fromText('Nami OP01-016 Rare One Piece English', 60, 0, false, rules), d2, { k: 't:523775' });
  assert.equal(you.card.k, 't:523775'); assert.equal(you.picked.how, 'you'); assert.equal(you.v, 'good');
  const prb = verdict(fromText('Luffy OP05-119 alt art PRB01 English', 250, 0, false, rules), d2);
  assert.equal(prb.card.k, 't:586960'); assert.equal(prb.sold.median, 300); assert.equal(prb.v, 'good');          // the reprint, on its own sales
  const orig = verdict(fromText('Luffy OP05-119 alt art English', 250, 0, false, rules), d2);
  assert.equal(orig.why, 'ambiguous'); assert.equal(orig.v, 'cant'); assert.equal(orig.worth, null);      // the original or the reprint? Ask.
  const origYou = verdict(fromText('Luffy OP05-119 alt art English', 250, 0, false, rules), d2, { k: 't:530122' });
  assert.equal(origYou.card.k, 't:530122'); assert.equal(origYou.v, 'over');
  assert.equal(verdict(ebay(), data).versions.length, 1);
});
test('picture matching: the photo picks the printing, and a photo of another version stops the verdict', () => {
  const cards2 = { ...cards, 'en|OP01-016|': ['t:454534', 'Nami', 3.85, [4, 6, 3.5, 4.5], null, [['t:706310', 'Nami', 0.71, [1, 5, 0.8, 1.2], 'ST-31: Starter Deck 31']], 'OP01: Romance Dawn'] };
  const x = fromText('Nami OP01-016 Rare One Piece English', 0.5, 0, false, rules), d2 = { rules, printingSchema: 2, cards: cards2 };
  const byPhoto = verdict(x, d2, { k: 't:706310', how: 'photo', photo: { ok: true } });
  assert.equal(byPhoto.card.k, 't:706310'); assert.equal(byPhoto.picked.how, 'photo'); assert.equal(byPhoto.photo.ok, true); assert.equal(byPhoto.sold.median, 1); assert.equal(byPhoto.v, 'good');
  const other = verdict(ebay(), data, { photo: { other: 'Monkey.D.Luffy (Manga)' } });
  assert.equal(other.v, 'cant'); assert.equal(other.why, 'photo'); assert.equal(other.worth, null); assert.match(other.flags[0], /photo shows Monkey\.D\.Luffy \(Manga\)/);
  assert.equal(verdict(ebay(), data, { photo: { ok: true, shared: 2 } }).v, 'good');
});
test('a single printing the photo could not confirm: no verdict until the member confirms it (20 Dec 2026)', () => {
  const unsure = verdict(ebay(), data, { photo: { uncertain: true } });
  assert.equal(unsure.v, 'cant'); assert.equal(unsure.why, 'ambiguous'); assert.equal(unsure.worth, null); assert.equal(unsure.card.k, null);
  assert.equal(unsure.confirm, 'j:OP05-119_p1');                                   // what app/check.jsx offers as "Yes, this is the card"
  const yes = verdict(ebay(), data, { k: unsure.confirm });
  assert.equal(yes.v, 'good'); assert.equal(yes.card.k, 'j:OP05-119_p1'); assert.equal(yes.worth, 100);
  // a row with no card of its own (printings that share their words): nothing to confirm, never a price
  const pooled = { rules, printingSchema: 2, cards: { 'ja|OP05-119|aa': [null, 'Luffy', null, null, null] } };
  const none = verdict(ebay(), pooled, { photo: { uncertain: true } });
  assert.equal(none.why, 'ambiguous'); assert.equal(none.confirm, null); assert.equal(none.worth, null);
  assert.equal(verdict(ebay(), pooled, { k: 'j:OP05-119_p1' }).worth, null);
});
test('a table built before the printing checks gives no Japanese verdict', () => {
  const r = verdict(ebay(), { rules, cards });
  assert.equal(r.v, 'cant'); assert.equal(r.why, 'stale'); assert.equal(r.worth, null);
  assert.equal(verdict(fromText('Zoro OP01-001 english', 8, 0, false, rules), { rules, cards }).v, 'good');      // one English printing: unaffected
});
test('every card in the real table has a readable row', () => {
  let n = 0;
  for (const [k, row] of Object.entries(file.cards)) {
    assert.match(k, /^(en|ja)\|[^|]+\|[a-z_,0-9]*$/); assert.ok(row.length === 5 || row.length === 7, k);
    if (row[3]) { assert.ok(row[3][0] > 0 && row[3][1] >= rules.min_sold, k); n++; }
  }
  assert.ok(n > 0);
});

// ---------- 1 Jan 2027: an item picked from the catalogue (cards and sealed products) ----------
import { fromPick, verdictPicked } from '../../src/dealcheck.js';
const sealed = {
  't:900': ['t:900', 'Pillars of Strength - Booster Box', 720, [650, 12, 600, 700], 'box', 'OP03: Pillars of Strength'],
  't:901': ['t:901', 'Pillars of Strength - Booster Pack', 40, null, 'pack', 'OP03: Pillars of Strength'],
  't:902': ['t:902', 'Gift Collection 2023', 600, [600, 8, 150, 700], 'other', 'One Piece Promotion Cards'],
};
const shared = {
  ...cards,
  // two printings share "OP01-016 aa": the row has none of its own, each rides along with its own sales
  'ja|OP01-016|aa': [null, 'Nami', null, null, null, [['j:OP01-016_p1', 'Nami (Parallel)', null, [50, 6, 45, 55], 'OP01'], ['j:OP01-016_p2', 'Nami (Parallel 2)', null, null, 'PRB01']], ''],
  'ja|OP05-119|': ['j:OP05-119_p1', 'Monkey.D.Luffy', null, null, null],      // an alias row with no price: the priced row wins
};
const pdata = { rules, printingSchema: 2, cards: shared, sealed };
const box = { k: 't:900', name: 'Pillars of Strength - Booster Box', lang: 'en', sealed: true, market: 719 };

test('a picked booster box is judged on its own checked sales', () => {
  const good = verdictPicked(box, fromPick(box, 520, 20, false, rules), pdata);
  assert.equal(good.v, 'good'); assert.equal(good.worth, 650); assert.equal(good.total, 540);
  assert.equal(good.sure, false); assert.equal(verdictWord(good), 'Good price');        // nothing was checked but the price
  assert.equal(good.card.sealed, true); assert.equal(good.card.kind, 'box'); assert.equal(good.picked.set, 'OP03: Pillars of Strength');
  assert.equal(good.card.key, 'sealed|Pillars of Strength - Booster Box|');
  assert.equal(verdictPicked(box, fromPick(box, 640, 0, false, rules), pdata).v, 'fair');
  const over = verdictPicked(box, fromPick(box, 700, 30, true, rules), pdata);          // overseas: 10% GST on card + postage
  assert.equal(over.total, 803); assert.equal(over.v, 'over');
  const cheap = verdictPicked(box, fromPick(box, 200, 0, false, rules), pdata);
  assert.equal(cheap.v, 'cant'); assert.equal(cheap.why, 'cheap'); assert.match(cheap.flags[0], /opened, resealed/);
});
test('a sealed product with no checked sales gets no verdict, only the market price for information', () => {
  const pack = { k: 't:901', name: 'Pillars of Strength - Booster Pack', lang: 'en', sealed: true };
  const r = verdictPicked(pack, fromPick(pack, 30, 0, false, rules), pdata);
  assert.equal(r.v, 'cant'); assert.equal(r.why, 'nosales'); assert.equal(r.market, 40); assert.equal(r.worth, null);
  assert.match(r.notes.join(' '), /exact product/);
  // sales too far apart to be one product are not used
  const gift = { k: 't:902', name: 'Gift Collection 2023', lang: 'en', sealed: true };
  const g = verdictPicked(gift, fromPick(gift, 500, 0, false, rules), pdata);
  assert.equal(g.v, 'cant'); assert.ok(g.soldMixed);
  // a price list from before sealed products were added
  const old = verdictPicked(box, fromPick(box, 520, 0, false, rules), { rules, printingSchema: 2, cards });
  assert.equal(old.v, 'cant'); assert.equal(old.why, 'unknown'); assert.equal(old.market, 719); assert.match(old.notes.join(' '), /next price update/);
  assert.equal(verdictPicked(box, fromPick(box, 0, 0, false, rules), pdata).why, 'delivery');
});
test('a picked card is judged as that exact printing: no title, no language to guess', () => {
  const luffy = { k: 'j:OP05-119_p1', name: 'Monkey.D.Luffy', num: 'OP05-119', lang: 'ja', sub: 'Japanese · Parallel' };
  const r = verdictPicked(luffy, fromPick(luffy, 80, 0, false, rules), pdata);
  assert.equal(r.v, 'good'); assert.equal(r.card.key, 'ja|OP05-119|aa'); assert.equal(r.card.by, 'you'); assert.equal(r.asking.n, 3);
  assert.equal(r.sold.median, 100); assert.equal(r.card.picked, true);
  // one of two printings that share a row: its own sales only, and no asking prices (those belong to the words)
  const nami = { k: 'j:OP01-016_p1', name: 'Nami', num: 'OP01-016', lang: 'ja' };
  const n = verdictPicked(nami, fromPick(nami, 50, 0, false, rules), pdata);
  assert.equal(n.v, 'fair'); assert.equal(n.asking, null); assert.equal(n.sold.n, 6);
  const twin = { k: 'j:OP01-016_p2', name: 'Nami', num: 'OP01-016', lang: 'ja' };
  assert.equal(verdictPicked(twin, fromPick(twin, 50, 0, false, rules), pdata).why, 'nosales');
  // an English card with no sales: TCGplayer's price is shown, never judged on
  const en = { k: 't:1', name: 'Monkey.D.Luffy (119) (Alternate Art)', num: 'OP05-119', lang: 'en' };
  const e = verdictPicked(en, fromPick(en, 150, 0, false, rules), pdata);
  assert.equal(e.v, 'cant'); assert.equal(e.market, 220); assert.equal(e.worth, null);
  // a card the table doesn't have: the app's own price is shown for information
  const gone = { k: 't:404', name: 'Someone', num: 'OP09-999', lang: 'en', market: 12.5 };
  const x = verdictPicked(gone, fromPick(gone, 10, 0, false, rules), pdata);
  assert.equal(x.why, 'unknown'); assert.equal(x.market, 12.5); assert.equal(x.card.key, 'en|OP09-999|');
});

// ---------- 2 Jan 2027: the OneMate price's own rating reaches the verdict (deal_check_data.shaky) ----------
test('a card whose sales can’t carry it never gets a firm "good price"', () => {
  const luffy = { k: 'j:OP05-119_p1', name: 'Monkey.D.Luffy', num: 'OP05-119', lang: 'ja' };
  const at = (price, trust) => verdictPicked(luffy, fromPick(luffy, price, 0, false, rules), { ...pdata, trust });
  assert.equal(at(80, undefined).v, 'good');                                             // an older price list: as before
  const low = at(80, { 'j:OP05-119_p1': 1 });
  assert.equal(low.v, 'good'); assert.equal(low.sure, false); assert.match(low.notes.join(' '), /Low confidence/);
  const none = at(80, { 'j:OP05-119_p1': 2 });
  assert.equal(none.v, 'cant'); assert.equal(none.why, 'shaky'); assert.match(none.notes.join(' '), /too far apart/);
  assert.equal(at(150, { 'j:OP05-119_p1': 2 }).v, 'over');                                 // it only ever holds back a bargain call
  assert.equal(verdictPicked(box, fromPick(box, 520, 20, false, rules), { ...pdata, trust: { 't:900': 2 } }).v, 'good');      // sealed has its own check
});

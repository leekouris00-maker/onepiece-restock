// The OneMate price's wording (market-app/src/ompview.js): what a card page says and what the owner page lists.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PRICE_LIVE, priceView, sourceReport } from '../market-app/src/ompview.js';

const money = v => 'A$' + (v * 1.5).toFixed(2);
const sales = { p: 67.31, b: 'sales', c: 'moderate', src: [['sold', 69.95, 69.95, 0.485], ['tcg', 67.92, 64.92, 0.515]], sold: [6, 5] };
const estimate = { p: 100, b: 'estimate', c: null, src: [['tcg', 200, 100, 1]] };

test('it stays with testers until it is switched on', () => assert.equal(PRICE_LIVE, false));

test('a price built on the card’s own sales: its sources, their shares, and a confidence word', () => {
  const v = priceView(sales, { money });
  assert.equal(v.title, 'OneMate price');
  assert.equal(v.price, 'A$100.97');
  assert.equal(v.from, 'from 2 sources');
  assert.deepEqual(v.confidence, { label: 'Moderate', tone: null });
  assert.deepEqual(v.sources.map(s => [s.label, s.own, s.moved, s.share]), [['eBay sold', 'A$104.93', null, '49%'], ['TCGplayer', 'A$101.88', 'A$97.38', '51%']]);
  assert.match(v.notes[0], /6 sale days, the newest 5 days ago/);
});

test('a card’s own sales are never shown as moved, even if a file said so', () => {
  const v = priceView({ ...sales, src: [['sold', 69.95, 50, 1]] }, { money });
  assert.equal(v.sources[0].moved, null);
});

test('with none of its own sales it is called an estimate, every time, and carries no confidence word', () => {
  const v = priceView({ ...estimate, c: 'high' }, { money });
  assert.equal(v.title, 'OneMate estimate');
  assert.equal(v.estimate, true);
  assert.equal(v.confidence, null);
  assert.match(v.notes[0], /estimate from price guides, not a sold price/);
  assert.deepEqual(v.sources.map(s => [s.own, s.moved, s.share]), [['A$300.00', 'A$150.00', null]]);       // the guide's own figure stays visible
});

test('flags become plain sentences; unknown ones say nothing', () => {
  const v = priceView({ ...sales, sold: [1, 66], f: ['sales_old', 'something_new'] }, { money });
  assert.equal(v.notes.length, 2);
  assert.match(v.notes[0], /1 sale day, the newest 66 days ago/);
  assert.match(v.notes[1], /over 30 days old/);
});

test('no entry, no price or no sources: nothing is shown', () => {
  for (const e of [null, undefined, {}, { p: 0, src: [['tcg', 1, 1, 1]] }, { p: 5, src: [] }, { p: null, f: ['sources_disagree'] }]) assert.equal(priceView(e, { money }), null);
});

const S = (n, mae, bias, w20) => ({ n, mae, bias, w10: 0, w20 });
const model = { v: 1, built: '2027-01-01', config: { horizon_days: 14 }, in_use: { en: ['sold', 'tcg'], ja: ['sold'] }, not_in_use: { 'en:cm': 'logged for 21 of 30 days', 'ja:cm': 'logged for 21 of 30 days' },
  counts: { 'en:sales': 801, 'en:estimate': 6808, 'en:sources_disagree': 70, 'ja:sales': 696, 'ja:no_source_in_use': 3082 },
  walk_forward: { en: { checkpoints: 2261, printings: 475, all: { onemate: S(2230, 13, 5.1, 67), today: S(2218, 15.8, 7.6, 60), sold_alone: S(2230, 15.6, 6.3, 60), tcg_alone: S(2212, 18.8, 13.1, 52), not_priced: 31 },
    by_sales: { '1-2 sale days': { onemate: S(230, 17.7, 8.4, 55), today: S(218, 22.6, 20.7, 39), sold_alone: { n: 0 }, tcg_alone: { n: 0 }, not_priced: 31 }, '3+ sale days': { onemate: { n: 0 }, today: { n: 0 }, sold_alone: { n: 0 }, tcg_alone: { n: 0 }, not_priced: 0 } },
    estimate: { onemate: S(2243, 14.5, 5, 62), tcg_alone: S(2243, 19.1, 13.4, 52) } }, ja: { checkpoints: 0, printings: 0, by_sales: {}, by_band: {} } },
  cardmarket: { en: { n: 238, horizon_days: 14, with_cardmarket: S(237, 11.9, 4.1, 73), without_cardmarket: S(237, 11.8, 5.6, 71), estimate_with_cardmarket: S(237, 12.5, 3.8, 71), estimate_without_cardmarket: S(237, 14.5, 4.8, 65), cardmarket_alone_levelled: S(238, 18.3, 5.6, 53) }, ja: { n: 31 } },
  confidence: { en: [[0.12, 'moderate', 11.4, 371]] } };

test('owner page: what is in use, what is waiting and why, and each method’s record', () => {
  const r = sourceReport(model), en = r.langs[0], ja = r.langs[1];
  assert.equal(r.horizon, 14);
  assert.deepEqual(en.inUse, ['eBay sold', 'TCGplayer']);
  assert.deepEqual(en.waiting, [{ source: 'Cardmarket', why: 'logged for 21 of 30 days' }]);
  assert.deepEqual(en.priced, { sales: 801, estimate: 6808, disagree: 70, none: 0 });
  assert.deepEqual(en.blocks.map(b => b.title), ['Every checkpoint', 'Cards with 1 or 2 sale days', 'With its own sales hidden (how good an estimate is)']);   // an empty block is left out
  assert.deepEqual(en.blocks[0].rows.map(x => [x.label, x.miss, x.runs, x.within20, x.n]), [['OneMate price', 13, 5.1, 67, 2230], ['What the page shows today', 15.8, 7.6, 60, 2218], ['eBay sold alone', 15.6, 6.3, 60, 2230], ['TCGplayer alone', 18.8, 13.1, 52, 2212]]);
  assert.deepEqual(en.blocks[1].rows.map(x => x.key), ['onemate', 'today']);          // a method with no checks is left out, never shown as 0
  assert.equal(en.cardmarket.rows.length, 5);
  assert.deepEqual(en.confidence, [{ label: 'Moderate', miss: 11.4, n: 371 }]);
  assert.equal(ja.blocks.length, 0);
  assert.deepEqual(ja.cardmarket, { n: 31, rows: [] });                                // too few to say: no figures
  assert.deepEqual(ja.priced, { sales: 696, estimate: 0, disagree: 0, none: 3082 });
});

test('owner page: no model, nothing to list', () => { assert.equal(sourceReport(null), null); assert.equal(sourceReport({}), null); });

test('the model file in the repo reads cleanly', () => {
  const real = JSON.parse(readFileSync(new URL('../onemate_price_model.json', import.meta.url), 'utf8'));
  const r = sourceReport(real);
  assert.equal(r.langs.length, 2);
  for (const l of r.langs) for (const b of l.blocks) for (const row of b.rows) assert.ok(Number.isFinite(row.miss) && row.n > 0, b.title);
});

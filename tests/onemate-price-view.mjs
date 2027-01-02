// The OneMate price's wording (market-app/src/ompview.js): what a card page says and what the owner page lists.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CONFIDENCE, ESTIMATE_LEADS, PRICE_LIVE, around, canLead, confidenceWhy, facts, firm, headline, noPrice, priceView, sourceReport } from '../market-app/src/ompview.js';

const money = v => 'A$' + (v * 1.5).toFixed(2);
const sales = { p: 67.31, b: 'sales', c: 'moderate', src: [['sold', 69.95, 69.95, 0.485], ['tcg', 67.92, 64.92, 0.515]], sold: [6, 5] };
const estimate = { p: 100, b: 'estimate', c: null, src: [['tcg', 200, 100, 1]] };

test('it stays with testers until it is switched on', () => assert.equal(PRICE_LIVE, false));

test('no source is named on a card page: each figure is called by its kind', () => {
  const v = priceView(sales, { money });
  assert.equal(v.from, 'from recent sales and price guides');
  assert.deepEqual(v.sources.map(s => [s.label, s.where, s.own, s.moved, s.share]), [['Recent sales', 'this exact printing, last 90 days', 'A$104.93', null, '49%'], ['US price guide', 'market price', 'A$101.88', 'A$97.38', '51%']]);
  const cm = priceView({ ...sales, src: [['sold', 69.95, 69.95, 0.4], ['tcg', 67.92, 64.92, 0.35], ['cm', 60, 66, 0.25]] }, { money });
  assert.deepEqual(cm.sources.map(s => s.label), ['Recent sales', 'US price guide', 'Europe price guide']);
  assert.equal(priceView({ ...sales, src: [['sold', 69.95, 69.95, 1]] }, { money }).from, 'from recent sales');
  assert.equal(priceView(estimate, { money }).from, 'from price guides');
  assert.equal(priceView({ ...estimate, src: [['new', 200, 100, 1]] }, { money }).sources[0].label, 'Price guide');      // a source added later is never named by its key
  const all = JSON.stringify([v, cm, priceView(estimate, { money }), headline(sales, { money, us: 67.92, lowest: 60 }), headline(estimate, { money, us: 200, lowest: 180 }),
    headline({ p: 50, b: 'sales', c: 'limited', src: [['sold', 50, 50, 1]], sold: [4, 2] }, { money, us: 150 })]);
  assert.doesNotMatch(all, /ebay|tcgplayer|cardmarket/i);
});

test('the owner’s view (named): a price built on the card’s own sales, its sources, their shares, and a confidence word', () => {
  const v = priceView(sales, { money, named: true });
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
  const v = priceView({ ...estimate, c: 'high' }, { money, named: true });
  assert.equal(v.title, 'OneMate estimate');
  assert.equal(priceView(estimate, { money }).title, 'OneMate estimate');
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

// --- 2 Jan 2027: the rating, its reason, and the figures beside the price ---
const rated = (cf, ev, more = {}) => ({ ...sales, c: 'moderate', cf, ev, ms: 11, ...more });

test('the rating replaces the old word, and says in one sentence what it rests on', () => {
  const v = priceView(rated('very_high', [34, 20, 1, 0.08]), { money });
  assert.deepEqual(v.confidence, { label: 'Very high', tone: 'up' });
  assert.equal(v.why, 'Very high confidence based on 34 matching sales in the last 90 days.');
  assert.equal(confidenceWhy(rated('moderate', [9, 4, 2, 0.4])), 'Moderate confidence based on 9 matching sales in the last 90 days, but their prices vary a lot and they fall on only four days.');
  assert.equal(confidenceWhy(rated('low', [3, 3, 50, 0.5])), 'Low confidence based on three matching sales, but their prices vary a lot, they fall on only three days and the newest is 50 days old.');
  assert.match(confidenceWhy({ ...rated('low', [20, 12, 1, 0.1]), ms: undefined }), /Not enough history yet to check/);      // Japanese, until it can be checked
  assert.equal(confidenceWhy(sales), null);                                              // a file from before the rating: nothing is made up
  assert.deepEqual(priceView(sales, { money }).confidence, { label: 'Moderate', tone: null });
  assert.ok(['very_high', 'high', 'moderate', 'low', 'insufficient'].every(k => CONFIDENCE[k]));
});

test('one or two sale days beside a guide: an estimate, no confidence word, and it says how few', () => {
  const e = rated('insufficient', [2, 2, 5, null], { ms: undefined }), v = priceView(e, { money }), h = headline(e, { money, us: 67.92 });
  assert.equal(v.title, 'OneMate estimate');
  assert.equal(v.confidence, null);
  assert.equal(v.why, 'Too few sales to rate: only two matching sales were found.');
  assert.match(v.notes[0], /too few days for a price of its own/);
  assert.doesNotMatch(v.notes.join(' '), /No sales of this exact printing/);               // it does have some
  assert.equal(h.label, 'OneMate estimate · too few sales for a price');
  assert.equal(h.firm, false);
});

test('only a rated price built on sales is firm enough to call something a good buy against', () => {
  for (const cf of ['very_high', 'high', 'moderate']) assert.equal(firm(rated(cf, [9, 9, 1, 0.1])), true);
  for (const e of [rated('low', [9, 9, 1, 0.1]), rated('insufficient', [1, 1, 1, null]), estimate, { p: null, no: 'sales_disagree' }, null]) assert.equal(firm(e), false);
});

test('the figures beside the price: only what there is enough to say, and no source named', () => {
  const e = rated('high', [34, 20, 1, 0.1], { r: [60, 75], au: [70, 5, 3], os: [64, 12, 1], ch: { 7: [-2.1, 9], 30: [4, 20] } });
  const f = facts(e, { money }), by = Object.fromEntries(f.map(x => [x.key, x]));
  assert.deepEqual(f.map(x => x.key), ['range', 'sales', 'au', 'os', 'ch7', 'ch30', 'miss']);
  assert.equal(by.range.value, 'A$90.00 to A$112.50');
  assert.deepEqual([by.au.value, by.au.sub], ['A$105.00', 'middle of 5 sales, the newest 3 days ago']);
  assert.deepEqual([by.ch7.value, by.ch30.value], ['−2.1%', '+4%']);
  assert.ok(!by.ch90);                                                                   // no 90-day figure, so it isn't mentioned
  assert.equal(facts(rated('high', [34, 20, 1, 0.1]), { money }).find(x => x.key === 'noau').value, 'Not enough yet');
  assert.deepEqual(facts({ p: null, no: 'too_few_sales' }, { money }), []);
  assert.doesNotMatch(JSON.stringify(f), /ebay|tcgplayer|cardmarket/i);
});

test('a big move on few sales is called unusual and never shown as the headline change', () => {
  const e = rated('moderate', [6, 5, 1, 0.2], { ch: { 30: [41, 3] }, f: ['thin_move'] });
  assert.match(priceView(e, { money }).notes.join(' '), /Unusual price movement on few recent sales/);
  assert.equal(headline(e, { money }).moved30, null);
  const h = headline(rated('high', [30, 20, 1, 0.1], { ch: { 30: [4, 20] } }), { money });
  assert.equal(h.moved30, 4);
  assert.equal(h.why, 'Based on 30 matching sales in the last 90 days.');                   // the word itself is beside the figure
  assert.equal(headline(rated('high', [30, 20, 1, 0.1], { ch: { 30: [4, 3] } }), { money }).moved30, null);
});

test('a card with no price says why, and shows one or two sales as they are', () => {
  const n = noPrice({ p: null, no: 'too_few_sales', ev: [2, 2, 3, null], obs: [['2026-12-30', 50], ['2026-12-20', 60]] }, { money });
  assert.equal(n.title, 'Not enough sales for a price');
  assert.deepEqual(n.sales, [{ day: '2026-12-30', price: 'A$75.00' }, { day: '2026-12-20', price: 'A$90.00' }]);
  assert.match(noPrice({ p: null, no: 'sales_disagree' }, { money }).text, /one figure would mislead/);
  for (const e of [null, sales, { p: null, no: 'something_new' }, { p: null }]) assert.equal(noPrice(e, { money }), null);
  assert.equal(headline({ p: null, no: 'sales_disagree' }, { money }), null);              // the page keeps its own figure
});

// --- one main figure on a card page ---
test('which pages it can lead: English catalogue cards only', () => {
  assert.equal(canLead({ t: 'card', k: 't:1' }), true);
  for (const c of [null, { t: 'sealed' }, { t: 'don' }, { t: 'card', jp: true }, { t: 'card', x: true }, { t: 'card', mine: true }]) assert.equal(canLead(c), false);
});

test('a price built on sales leads the page: one figure, each figure behind it under it, unnamed', () => {
  const p = headline(sales, { money, us: 67.92, lowest: 60 });
  assert.equal(p.label, 'OneMate price · from recent sales and price guides');
  assert.deepEqual(p.cells.map(c => [c.key, c.label, c.value, c.sub]), [['sold', 'Recent sales', 'A$104.93', '49% of the price'], ['tcg', 'US price guide', 'A$101.88', '51% of the price'], ['days', 'Days with a sale', '6', 'newest 5 days ago']]);
  const h = headline(sales, { money, us: 67.92, lowest: 60, named: true });
  assert.equal(h.usd, 67.31);
  assert.equal(h.price, 'A$100.97');
  assert.equal(h.label, 'OneMate price · from 2 sources');
  assert.equal(h.src, 'OneMate price');
  assert.equal(h.estimate, false);
  assert.deepEqual(h.confidence, { label: 'Moderate', tone: null });
  assert.deepEqual(h.cells.map(c => [c.key, c.label, c.value, c.sub]), [['sold', 'eBay sold', 'A$104.93', '49% of the price'], ['tcg', 'TCGplayer', 'A$101.88', '51% of the price'], ['days', 'Days with a sale', '6', 'newest 5 days ago']]);
  assert.ok(!h.cells.some(c => c.value === h.price));            // the strip never repeats the main figure as if it were a source
});

test('an estimate may lead, and is called an estimate everywhere it is named', () => {
  assert.equal(ESTIMATE_LEADS, true);
  assert.deepEqual(headline(estimate, { money, us: 200, lowest: 180 }).cells.map(c => [c.label, c.value]), [['US price guide', 'A$300.00'], ['Sales on record', 'None yet'], ['Lowest in the US', 'A$270.00']]);
  const h = headline(estimate, { money, us: 200, lowest: 180, named: true });
  assert.equal(h.estimate, true);
  assert.equal(h.price, 'A$150.00');
  assert.match(h.label, /^OneMate estimate · .*not a sold price/);
  assert.equal(h.src, 'OneMate estimate');
  assert.equal(h.confidence, null);
  assert.deepEqual(h.cells.map(c => [c.label, c.value]), [['TCGplayer', 'A$300.00'], ['eBay sales', 'None yet'], ['Lowest in the US', 'A$270.00']]);
});

test('its own sales standing alone: TCGplayer is still shown, marked as not counted', () => {
  const far = { p: 50, b: 'sales', c: 'limited', src: [['sold', 50, 50, 1]], sold: [4, 2], f: ['guides_far_from_sales'] };
  const h = headline(far, { money, us: 150, lowest: 140, named: true });
  assert.deepEqual(h.cells.map(c => [c.label, c.value, c.sub]), [['eBay sold', 'A$75.00', null], ['TCGplayer', 'A$225.00', 'not counted'], ['Days with a sale', '4', 'newest 2 days ago']]);
  assert.equal(h.label, 'OneMate price · from 1 source');
  const p = headline(far, { money, us: 150, lowest: 140 });
  assert.deepEqual(p.cells.map(c => [c.label, c.sub]), [['Recent sales', null], ['US price guide', 'not counted'], ['Days with a sale', 'newest 2 days ago']]);
  assert.equal(p.label, 'OneMate price · from recent sales');
});

test('nothing leads for a card on hold, with no entry, or whose sources disagree: the page keeps its own figure', () => {
  assert.equal(headline(sales, { money, held: true }), null);
  for (const e of [null, {}, { p: null, f: ['sources_disagree'] }]) assert.equal(headline(e, { money }), null);
});

test('the buying guide’s resale prices are set around the figure on top, keeping the card’s own spread', () => {
  const sc = { conservative: 60, typical: 80, optimistic: 100, basis: 'quartiles', n: 12 };
  const a = around(sc, { usd: 88, estimate: false });
  assert.deepEqual([a.conservative, a.typical, a.optimistic, a.around, a.n], [66, 88, 110, true, 12]);
  assert.equal(around(sc, { usd: 88, estimate: true }), sc);          // an estimate has no sales of its own to place a spread around
  assert.equal(around(sc, { usd: 300, estimate: false }), sc);        // too far apart to be the same market: left as it was
  assert.equal(around(sc, null), sc);
  assert.equal(around(null, { usd: 88 }), null);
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

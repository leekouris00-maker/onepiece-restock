// Deal Hunter panel rules (src/hunterview.js): the form, the saved filters, the inbox tabs and the purchase totals.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BLANK, amount, problem, toRow, toForm, summary, inbox, gone, receipt, coverageLine, aud, TEMPLATES } from '../../src/hunterview.js';

const form = over => ({ ...BLANK, ...over });
test('amounts: blank is "no limit", anything odd is refused', () => {
  assert.equal(amount(''), null); assert.equal(amount('12,50'), 12.5); assert.equal(amount('0'), 0);
  for (const bad of ['-1', '2.222', 'x', '1e3', '$5']) assert.ok(Number.isNaN(amount(bad)), bad);
});
test('the form says what is wrong', () => {
  assert.equal(problem(BLANK), null);
  assert.match(problem(form({ name: ' ' })), /name/);
  assert.match(problem(form({ scope: 'character' })), /character/);
  assert.match(problem(form({ scope: 'number', query: 'Law' })), /OP05-069/);
  assert.match(problem(form({ max: '50', min: '80' })), /above the maximum/);
  assert.match(problem(form({ max: '0' })), /above zero/);
  assert.match(problem(form({ discount: '99' })), /95%/);
  assert.match(problem(form({ sellerCount: '2.5' })), /whole number/);
  assert.match(problem(form({ saving: 'lots' })), /Minimum saving/);
  assert.equal(problem(form({ scope: 'number', query: 'op05-069', max: '' })), null);         // a budget is optional
});
test('the saved filters are the shape the server reads, and blanks are left out', () => {
  const r = toRow(form({ name: '  Law  ', scope: 'character', query: ' Law ', lang: 'en', max: '150', discount: '20', nm: true, multi: true }));
  assert.deepEqual(r, { name: 'Law', template: null, filters: { targets: { characters: ['Law'] }, lang: 'en', owned: 'exclude', ui: { scope: 'character', query: 'Law' },
    budget: { max: 150 }, deal: { min_pct: 20 }, condition: { nm_stated: true }, include_multi: true } });
  assert.deepEqual(toRow(form({ scope: 'all', owned: false })).filters, { targets: {}, lang: 'both', owned: 'include', ui: { scope: 'all', query: '' } });
  assert.deepEqual(toRow(form({ scope: 'missing', query: 'op05' })).filters.targets, { missing_sets: ['OP05'] });
  assert.deepEqual(toRow(form({ scope: 'set', query: 'op05', au: true, sellerPct: '99.5' })).filters.seller, { min_pct: 99.5, au_only: true });
  assert.equal(toRow(form({ scope: 'set', query: 'OP05', multi: true })).filters.include_multi, undefined);
});
test('a saved hunt opens in the form as it was saved', () => {
  for (const f of [form({ scope: 'character', query: 'Law', max: '150', discount: '20', nm: true }), form({ scope: 'missing', query: 'OP05', lang: 'ja' }),
    form({ scope: 'all', profit: '15', conf: 'moderate', owned: false, sellerCount: '100' }), BLANK]) {
    const back = toForm({ name: f.name, template: f.template, filters: toRow(f).filters });
    assert.deepEqual(toRow(back), toRow(f));
  }
  assert.equal(toForm({ name: 'x', filters: { targets: { numbers: ['OP05-069'] } } }).scope, 'number');      // a row without the ui hint
  assert.equal(toForm(null).scope, 'watch');
});
test('every template is a valid starting point once its blank is filled', () => {
  for (const [id, label, opts] of TEMPLATES) {
    const f = form({ ...opts, name: label, template: id, query: opts.scope === 'character' ? 'Law' : opts.scope === 'missing' ? 'OP05' : '' });
    assert.equal(problem(f), null, id);
    assert.equal(toRow(f).template, id);
  }
});
test('the one-line summary', () => {
  assert.equal(summary(toRow(form({ scope: 'character', query: 'Law', lang: 'en', max: '150', discount: '20', nm: true }))), 'Law · English · up to A$150 · 20% under market · NM stated · not owned');
  assert.equal(summary(toRow(form({ scope: 'missing', query: 'op05' }))), 'Missing from OP05 · not owned');
});

const rec = (n, o = {}) => ({ listing_id: 'v1|' + n + '|0', profile_id: o.profile || 'p1', printing_key: o.key || 't:' + n, kind: o.kind || 'deal', score: o.score ?? 50, last_checked: '2026-12-20T02:00:00Z',
  snapshot: { card: { num: 'OP05-069', name: 'Card ' + n, lang: 'en' }, listing: { seller_id: o.seller || 'shop', listed: o.listed || 0 },
    money: o.kind === 'match' ? { total: o.total ?? 100 } : { total: o.total ?? 100, save: o.save ?? 20, pct: o.pct ?? 20, conf: o.conf ?? 60 } } });
const ctx = { watch: new Set(['t:1']), owns: k => (k === 't:2' ? 1 : 0), profiles: [{ id: 'p1', name: 'Law' }, { id: 'p2', name: 'Bargains' }] };
const ids = rows => rows.map(r => r.id.split('|')[1]);
test('For you is verified deals only: best first, one per printing, five at most, never padded with matches', () => {
  const recs = [rec(1, { score: 40 }), rec(2, { score: 90 }), rec(3, { kind: 'match', score: 99 }), rec(4, { key: 't:2', score: 80 }), rec(5), rec(6), rec(7), rec(8)];
  assert.deepEqual(ids(inbox(recs, [], [], [], ctx)), ['2', '5', '6', '7', '8']);
  assert.deepEqual(ids(inbox(recs, [], [], [], ctx, 'matches')), ['3']);
  assert.deepEqual(ids(inbox([rec(3, { kind: 'match' })], [], [], [], ctx)), []);
});
test('a listing two hunts found is one row naming both', () => {
  const [r] = inbox([rec(1, { score: 40 }), rec(1, { profile: 'p2', score: 70 })], [], [], [], ctx);
  assert.deepEqual([r.hunts, r.score], [['Law', 'Bargains'], 70]);
});
test('watchlist and missing tabs go by the exact printing', () => {
  const recs = [rec(1), rec(2), rec(3, { kind: 'match' })];
  assert.deepEqual(ids(inbox(recs, [], [], [], ctx, 'watch')), ['1']);
  assert.deepEqual(ids(inbox(recs, [], [], [], ctx, 'missing')), ['1', '3']);
});
test('dismissed, hidden sellers, saved and purchased', () => {
  const recs = [rec(1), rec(2, { seller: 'BadShop' }), rec(3), rec(4)];
  const fb = [{ listing_id: 'v1|1|0', action: 'not_interested', expires_at: '2027-01-10T00:00:00Z' }, { listing_id: 'v1|9|0', action: 'hide_seller', seller_id: 'badshop' },
    { listing_id: 'v1|3|0', action: 'too_expensive', expires_at: '2026-12-01T00:00:00Z' }];
  const now = Date.parse('2026-12-20T00:00:00Z');
  const saved = [{ listing_id: 'v1|3|0' }, { listing_id: 'v1|77|0' }], bought = [{ listing_id: 'v1|4|0' }];
  assert.deepEqual(ids(inbox(recs, fb, saved, bought, ctx, 'top', 'rank', now)), ['3']);                 // the lapsed "too expensive" no longer hides it
  assert.deepEqual(ids(inbox(recs, fb, saved, bought, ctx, 'hidden', 'rank', now)), ['1', '2']);
  assert.deepEqual(ids(inbox(recs, fb, saved, bought, ctx, 'saved', 'rank', now)), ['3']);
  assert.deepEqual(ids(inbox(recs, fb, saved, bought, ctx, 'bought', 'rank', now)), ['4']);
  assert.deepEqual(gone(saved, inbox(recs, fb, saved, bought, ctx, 'saved', 'rank', now)), [{ listing_id: 'v1|77|0' }]);
});
test('sorting', () => {
  const recs = [rec(1, { total: 90, pct: 10, save: 30, conf: 80, listed: 5 }), rec(2, { total: 50, pct: 30, save: 10, conf: 40, listed: 9 }), rec(3, { kind: 'match', total: 10 })];
  const all = s => ids(inbox(recs, [], [], [], ctx, 'missing', s).concat(inbox(recs, [], [], [], ctx, 'top', s).filter(r => r.have)));
  assert.deepEqual(all('cost'), ['3', '1', '2']);
  assert.deepEqual(ids(inbox(recs, [], [], [], ctx, 'top', 'pct')), ['2', '1']);
  assert.deepEqual(ids(inbox(recs, [], [], [], ctx, 'top', 'save')), ['1', '2']);
  assert.deepEqual(ids(inbox(recs, [], [], [], ctx, 'top', 'conf')), ['1', '2']);
  assert.deepEqual(ids(inbox(recs, [], [], [], ctx, 'top', 'new')), ['2', '1']);
});
test('rows without a usable snapshot are left out, not drawn half-empty', () => {
  assert.deepEqual(inbox([{ listing_id: 'v1|1|0', profile_id: 'p1', printing_key: 't:1', kind: 'deal', score: 9, snapshot: {} }], [], [], [], ctx), []);
});
test('purchase totals: savings only where a market value was on file', () => {
  assert.deepEqual(receipt([{ amount: 100, postage: 10, market_value: 140, qty: 1 }, { amount: 50 }]), { n: 2, paid: 160, valued: 1, saved: 30 });
  assert.deepEqual(receipt([]), { n: 0, paid: 0, valued: 0, saved: 0 });
});
test('coverage wording and money', () => {
  assert.match(coverageLine(undefined), /Not searched yet/);
  assert.equal(coverageLine({ ok: true, counts: { note: 'We checked 10 listings.' } }), 'We checked 10 listings.');
  assert.match(coverageLine({ ok: false, counts: {} }), /did not finish/);
  assert.equal(aud(1234.5), 'A$1,234.50'); assert.equal(aud(-3), '−A$3.00'); assert.equal(aud(null), '');
});

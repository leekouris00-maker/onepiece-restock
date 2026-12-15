// Points economy rules (src/economy.js): bundle pricing, the daily quest cap, crates, the ladder, rarity, featured.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BINDER_LOOKS, BUNDLES, BUNDLE_PCT, CRATE_BOUNTY, CRATE_ORDER, DAILY, DAILY_ALL, DAILY_EACH, DAILY_MAX, bundlePrice, dailyState, featured, ladder, mondayOf, nextCrate, rarityOf } from '../../src/economy.js';
import { SHOP, shopShows } from '../../src/points.js';

const byId = id => SHOP.find(x => x.id === id);

test('every binder look is in the shop once, for everyone, and waits for its database update', () => {
  assert.equal(new Set(SHOP.map(x => x.id)).size, SHOP.length, 'no shop id is used twice');
  for (const x of BINDER_LOOKS) {
    assert.ok(byId(x.id), x.id);
    assert.ok(!x.pro, `${x.id} is not Pro-only`);
    assert.equal(shopShows(x, { bindV: 0 }), false, 'hidden before the update');
    assert.equal(shopShows(x, { bindV: 1 }), true, 'shown after it');
  }
  assert.equal(new Set(BINDER_LOOKS.map(x => x.slot + ':' + x.val)).size, BINDER_LOOKS.length, 'no look is sold twice');
});

test('bundle pricing: 20% off what you do not own, rounded down', () => {
  const navy = BUNDLES.find(b => b.id === 'bundle_navy');
  assert.deepEqual((({ full, price, save, done }) => ({ full, price, save, done }))(bundlePrice(navy, SHOP, new Set())), { full: 850, price: 680, save: 170, done: false });
  // owning one look: only the rest is charged
  const part = bundlePrice(navy, SHOP, new Set(['bm_canvas']));
  assert.equal(part.full, 550); assert.equal(part.price, 440); assert.deepEqual(part.left.map(x => x.id), ['frame_navy', 'bp_navy']);
  // owning all: nothing to buy
  const all = bundlePrice(navy, SHOP, new Set(navy.items));
  assert.equal(all.done, true); assert.equal(all.price, 0);
  // rounding down, the same as the database's integer division
  const odd = bundlePrice({ items: ['a', 'b'] }, [{ id: 'a', cost: 33 }, { id: 'b', cost: 14 }], new Set());
  assert.equal(odd.full, 47); assert.equal(odd.price, Math.floor(47 * (100 - BUNDLE_PCT) / 100)); assert.equal(odd.price, 37);
  for (const b of BUNDLES) {
    for (const id of b.items) assert.ok(byId(id), `${b.id} has a real item ${id}`);
    const p = bundlePrice(b, SHOP, new Set());
    assert.ok(p.price < p.full && p.price > 0, b.id);
    assert.ok(b.items.some(id => byId(id).group === 'binder') && b.items.some(id => byId(id).group !== 'binder'), `${b.id} mixes a poster look and a binder look`);
  }
});

test('daily quests: the most a day can pay is 15 bounty, and a claimed quest never pays again', () => {
  assert.equal(DAILY_MAX, 15); assert.equal(DAILY_EACH * 3 + DAILY_ALL, 15);
  const q = (id, have, need, claimed) => ({ id, have, need, claimed });
  let s = dailyState([q('a', 0, 1, false), q('b', 2, 2, false), q('c', 1, 3, false)], false);
  assert.equal(s.paid, 0); assert.equal(s.left, 15); assert.deepEqual(s.ready.map(x => x.id), ['b']); assert.equal(s.bonusReady, false);
  s = dailyState([q('a', 1, 1, true), q('b', 2, 2, true), q('c', 3, 3, false)], false);
  assert.equal(s.paid, 6); assert.equal(s.left, 9); assert.deepEqual(s.ready.map(x => x.id), ['c']);
  s = dailyState([q('a', 1, 1, true), q('b', 2, 2, true), q('c', 3, 3, true)], true);
  assert.equal(s.paid, 15); assert.equal(s.left, 0); assert.equal(s.ready.length, 0, 'nothing left to claim');
  for (const id of Object.keys(DAILY)) assert.ok(DAILY[id].label && DAILY[id].go, id);
});

test('the Day 7 crate: a fixed order, skipping looks you own, then bounty', () => {
  assert.equal(nextCrate(new Set()).item.id, CRATE_ORDER[0]);
  assert.equal(nextCrate(new Set([CRATE_ORDER[0], CRATE_ORDER[1]])).item.id, CRATE_ORDER[2]);
  assert.deepEqual(nextCrate(new Set(CRATE_ORDER)), { bounty: CRATE_BOUNTY });
  for (const id of CRATE_ORDER) { assert.ok(byId(id), id); assert.equal(rarityOf(byId(id)).id, 'common', `${id} is a Common look`); }
  // the same input always gives the same crate: nothing is random
  assert.equal(nextCrate(new Set(['bs_gold'])).item.id, nextCrate(new Set(['bs_gold'])).item.id);
});

test('the 7-day ladder ends on the streak bonus day', () => {
  const l = ladder(3, true);
  assert.deepEqual(l.map(s => s.day), [1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(l.map(s => s.pts), [10, 10, 10, 10, 10, 10, 60]);
  assert.equal(l.filter(s => s.done).length, 3); assert.equal(l.find(s => s.today).day, 3); assert.equal(l[6].crate, true);
  assert.equal(ladder(3, false).find(s => s.today).day, 4, 'not checked in yet: today is the next step');
  assert.deepEqual(ladder(7, true).map(s => s.day), [1, 2, 3, 4, 5, 6, 7], 'on day 7 the full ladder still shows');
  assert.deepEqual(ladder(7, false).map(s => s.day), [8, 9, 10, 11, 12, 13, 14], 'the day after, the next ladder starts');
  assert.deepEqual(ladder(0, false).map(s => s.done), Array(7).fill(false));
});

test('rarity is a label for the price', () => {
  assert.equal(rarityOf({ cost: 200 }).id, 'common'); assert.equal(rarityOf({ cost: 300 }).id, 'common');
  assert.equal(rarityOf({ cost: 301 }).id, 'rare'); assert.equal(rarityOf({ cost: 1200 }).id, 'rare');
  assert.equal(rarityOf({ cost: 2500 }).id, 'super'); assert.equal(rarityOf({ cost: 3600 }).id, 'secret');
  assert.ok(['common', 'rare', 'super'].every(r => BINDER_LOOKS.some(x => rarityOf(x).id === r)));
});

test('featured this week: looks you do not own, the same for a week, different the next', () => {
  const shop = SHOP.filter(x => shopShows(x, { bindV: 1, looks: true, lookLv: 2, rankV: 1, econV: 1 }));
  const a = featured('2026-12-14', shop, new Set()), again = featured('2026-12-14', shop, new Set()), next = featured('2026-12-21', shop, new Set());
  assert.equal(a.length, 4); assert.deepEqual(a.map(x => x.id), again.map(x => x.id));
  assert.notDeepEqual(a.map(x => x.id), next.map(x => x.id));
  assert.ok(a.every(x => !x.pro && x.slot && x.once));
  const owned = new Set(a.map(x => x.id));
  assert.ok(featured('2026-12-14', shop, owned).every(x => !owned.has(x.id)), 'never shows a look you own');
  assert.equal(mondayOf('2026-12-15'), '2026-12-14'); assert.equal(mondayOf('2026-12-14'), '2026-12-14'); assert.equal(mondayOf('2026-12-20'), '2026-12-14'); assert.equal(mondayOf('2027-01-01'), '2026-12-28');
});

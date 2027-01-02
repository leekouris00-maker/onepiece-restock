// Rewards points.
// Signed in: saved to your account in the database (supabase/2026-11-25-rewards.sql). The database does the
// counting and checks the rules: one check-in per Melbourne day, milestones really done, enough points to swap.
// Until that SQL has been run, points fall back to this device (the old preview) so nothing breaks.
// No chance anywhere: every reward is fixed and known in advance. Points are only ever earned (never bought,
// sold or transferred) and have no cash value. Once Pro is switched on, Pro members earn more of every reward
// than free accounts (rates set by the owner in Earn settings; the database scales each one as it's written).
// The amounts below are the normal (100%) amounts; pts.e(x) gives what this person actually gets.
import { useCallback, useEffect, useState } from 'react';
import { supabase, useData } from './data';
import { usePref } from './prefs';
// 15 Dec 2026 (supabase/2026-12-15d-looks-quests.sql, bind_v 1): binder looks, bundles, daily quests, binder
// milestones and the Day 7 crate. Their lists and sums are in src/economy.js (no React in it, so tests can load it).
import { BINDER_LOOKS } from './economy';
export * from './economy';

// what someone on `pct` % actually gets for a normal amount (same rounding as the database: nearest, at least 1)
export const earnAt = (base, pct = 100) => (base > 0 ? Math.max(1, Math.floor((base * pct + 50) / 100)) : base);
const RATE100 = { pct: 100, live: false, free: 100, pro: 100 };
// 12 Dec 2026: what the same reward pays with Pro, for free accounts while Pro is on (null otherwise). Shown as
// "+3 (+15 with Pro)" wherever points are earned, so the difference isn't hidden.
export function proPays(pts, base) {
  const r = pts && pts.rate;
  if (!r || !r.live || pts.mode !== 'server' || r.pct >= r.pro) return null;
  return earnAt(base, r.pro);
}
export const withPro = (pts, base) => { const p = proPays(pts, base); return p == null ? '' : ` (+${p} with Pro)`; };
// Shop rate (12 Dec 2026): 750 points = A$1 of shop value (was 100 = A$1; every balance held then was multiplied by 7.5,
// supabase/2026-12-12-points-economy.sql). Earning didn't change. The database sends the live rate as pts.ppa; this is
// the fallback. Every points-to-dollars sum in the app goes through audOf().
export const POINTS_PER_AUD = 750;
export const audOf = (points, ppa = POINTS_PER_AUD) => (Number(points) || 0) / (Number(ppa) || POINTS_PER_AUD);
export const CHECKIN = 10;              // one check-in a day
export const WEEK_BONUS = 50;           // every 7th day in a row
export const MONTH_BONUS = 250;         // day 30 in a row (instead of the 7-day bonus that day)

// One-off rewards. Each pays once per account, ever (the database checks they're really done).
export const MILESTONES = [
  { id: 'card1', label: 'Add your first card', sub: 'Anything in your collection', pts: 50, icon: 'add-circle-outline', go: '/search', done: s => s.items >= 1 },
  { id: 'card10', label: '10 things in your collection', sub: 'Cards, sealed, anything', pts: 100, icon: 'albums-outline', go: '/search', done: s => s.items >= 10 },
  { id: 'card50', label: '50 things in your collection', sub: 'A proper collection', pts: 200, icon: 'library-outline', go: '/search', done: s => s.items >= 50 },
  { id: 'scan', label: 'Scan a card with the camera', sub: 'Scan one and add it', pts: 50, icon: 'scan-outline', go: '/scan', done: s => s.scanned },
  { id: 'alert', label: 'Set a price alert', sub: 'On any card you watch', pts: 25, icon: 'notifications-outline', go: '/watchlist', done: s => s.alert },
  { id: 'import', label: 'Import your collection', sub: 'From Collectr or a spreadsheet', pts: 100, icon: 'cloud-upload-outline', go: '/import', done: s => s.imported },
  // 14 Dec 2026 (supabase/2026-12-14-rank-rewards.sql, rank_v 1): cards added from the scanner. Up to 120 a day count.
  { id: 'scan100', label: 'Scan 100 cards', sub: 'Scanned and added, up to 120 a day', pts: 150, icon: 'scan-outline', go: '/scan', done: s => s.scanCount >= 100, of: 100, rankV: 1 },
  { id: 'scan250', label: 'Scan 250 cards', sub: 'Scanned and added, up to 120 a day', pts: 300, icon: 'scan-circle-outline', go: '/scan', done: s => s.scanCount >= 250, of: 250, rankV: 1 },
  { id: 'scan500', label: 'Scan 500 cards', sub: 'Scanned and added, up to 120 a day', pts: 600, icon: 'scan-circle', go: '/scan', done: s => s.scanCount >= 500, of: 500, rankV: 1 },
];
// milestones this account can see (the scan ones wait for their database update)
export const msShows = (m, pts) => !m.rankV || (!!pts && (pts.rankV || 0) >= m.rankV);
export const MILESTONE_TOTAL = MILESTONES.filter(m => !m.rankV).reduce((s, m) => s + m.pts, 0);

// The shop (12 Dec 2026). The database has the same list (shop_items) and charges from it.
//   digital  anyone, straight away (no 30-day wait), once per account. They cost nothing to give.
//   credit   Pro only: a discount on a store order of at least minOrder (one points discount per order).
//   physical Pro only: comes with a paid store order (over orderOver, if set) or posted on its own for postFee.
// Poster looks (12 Dec 2026, supabase/2026-12-12d-poster-looks.sql) are digital rewards with a tier, the poster slot they
// fill and the look (src/posterart.js). `looks: true` ones only show once that file has been run (pts.looks).
export const SHOP = [
  // East Blue
  { id: 'frame_sail', kind: 'digital', tier: 'east', slot: 'frame', val: 'sail', label: 'Sailcloth', sub: 'Hemmed canvas laced to a spar, lettered in deck paint', icon: 'image-outline', cost: 150, once: true },
  { id: 'frame_navy', kind: 'digital', tier: 'east', slot: 'frame', val: 'navy', label: 'Navy Bond', sub: 'An engraved government bond with a gold seal', icon: 'image-outline', cost: 150, once: true },
  { id: 'holo', kind: 'digital', tier: 'east', slot: 'border', val: 'holo', label: 'Holographic edge', sub: 'A rainbow edge round the card on your poster', icon: 'color-palette-outline', cost: 200, once: true },
  { id: 'pin_wax', kind: 'digital', tier: 'east', slot: 'pin', val: 'wax', looks: true, label: 'Pin: Wax Seal', sub: 'Red sealing wax pressed with an anchor', icon: 'ellipse', cost: 250, once: true },
  { id: 'stamp_doa', kind: 'digital', tier: 'east', slot: 'stamp', val: 'doa', looks: true, label: 'Stamp: Dead or Alive', sub: 'The classic notice stamp, in red ink', icon: 'document-text-outline', cost: 300, once: true },
  { id: 'paper_salt', kind: 'digital', tier: 'east', slot: 'paper', val: 'salt', looks: true, label: 'Paper: Salt-Stained', sub: 'Bleached by sea spray, tide lines and salt', icon: 'water-outline', cost: 400, once: true },
  // Grand Line
  { id: 'frame_drift', kind: 'digital', tier: 'grand', slot: 'frame', val: 'drift', looks: true, label: 'Driftwood', sub: 'Iron-strapped planks, carved and burnt, bound in rope', icon: 'image-outline', cost: 600, once: true },
  { id: 'border_gold', kind: 'digital', tier: 'grand', slot: 'border', val: 'gold', looks: true, label: 'Gold Foil edge', sub: 'An embossed gold edge with corner pieces', icon: 'color-palette-outline', cost: 700, once: true },
  { id: 'stamp_most', kind: 'digital', tier: 'grand', slot: 'stamp', val: 'most', looks: true, label: 'Stamp: Most Wanted', sub: 'A bold oval stamp across your portrait', icon: 'document-text-outline', cost: 800, once: true },
  { id: 'pin_dagger', kind: 'digital', tier: 'grand', slot: 'pin', val: 'dagger', looks: true, label: 'Pin: Dagger', sub: 'Your notice, nailed up with a dagger', icon: 'flash-outline', cost: 900, once: true },
  { id: 'frame_map', kind: 'digital', tier: 'grand', slot: 'frame', val: 'map', looks: true, label: 'Treasure Map', sub: 'An old chart with its coasts, soundings and a marked route', icon: 'map-outline', cost: 1000, once: true },
  { id: 'paper_scorch', kind: 'digital', tier: 'grand', slot: 'paper', val: 'scorch', looks: true, label: 'Scorched', sub: 'Pulled from the fire, its edge still glowing', icon: 'flame-outline', cost: 1200, once: true },
  // New World (Pro members; kept for good once unlocked)
  { id: 'border_prism', kind: 'digital', tier: 'new', slot: 'border', val: 'prism', looks: true, pro: true, label: 'Prism Foil edge', sub: 'Rainbow foil with a light that runs round it', icon: 'color-palette-outline', cost: 1500, once: true },
  { id: 'stamp_seal', kind: 'digital', tier: 'new', slot: 'stamp', val: 'seal', looks: true, pro: true, label: 'Stamp: Emperor’s Seal', sub: 'A pressed gold-foil seal with a crown', icon: 'ribbon-outline', cost: 1500, once: true },
  { id: 'frame_storm', kind: 'digital', tier: 'new', slot: 'frame', val: 'storm', looks: true, pro: true, label: 'Storm Front', sub: 'Thunderhead slate, silver letters and live lightning', icon: 'thunderstorm-outline', cost: 2000, once: true },
  { id: 'frame_seaking', kind: 'digital', tier: 'new', slot: 'frame', val: 'seaking', looks: true, pro: true, label: 'Sea King', sub: 'Iridescent scales, pearls and polished silver', icon: 'fish-outline', cost: 2000, once: true },
  { id: 'fx_embers', kind: 'digital', tier: 'new', slot: 'fx', val: 'embers', looks: true, pro: true, label: 'Effect: Drifting Embers', sub: 'Glowing embers rise over your poster', icon: 'bonfire-outline', cost: 2500, once: true },
  { id: 'paper_black', kind: 'digital', tier: 'new', slot: 'paper', val: 'black', looks: true, pro: true, label: 'Black Notice', sub: 'Matt black board pressed with gold foil', icon: 'moon-outline', cost: 3000, once: true },
  // Haki (12 Dec 2026, supabase/2026-12-12e-haki-devil-fruits.sql): its own poster slot, round your card. For everyone.
  { id: 'haki_observe', kind: 'digital', tier: 'haki', slot: 'haki', val: 'observe', looks: 2, label: 'Observation Haki', sub: 'Rings of sense ripple out from your card, with a glimpse of what comes next', icon: 'eye-outline', cost: 2000, once: true },
  { id: 'haki_armament', kind: 'digital', tier: 'haki', slot: 'haki', val: 'armament', looks: 2, label: 'Armament Haki', sub: 'Your card hardens to polished black, and the black spreads round it', icon: 'shield-outline', cost: 2800, once: true },
  { id: 'haki_conqueror', kind: 'digital', tier: 'haki', slot: 'haki', val: 'conqueror', looks: 2, label: 'Conqueror’s Haki', sub: 'Black lightning tears out of your card and the frame flashes red', icon: 'flash-outline', cost: 3600, once: true },
  // Devil Fruits (same file): the Effect slot, round the poster's edge. Pro members; kept for good once unlocked.
  { id: 'fx_flame', kind: 'digital', tier: 'fruit', slot: 'fx', val: 'flame', looks: 2, pro: true, label: 'Devil Fruit: Flame', sub: 'Fire licks up every edge of your poster', icon: 'flame-outline', cost: 2500, once: true },
  { id: 'fx_ice', kind: 'digital', tier: 'fruit', slot: 'fx', val: 'ice', looks: 2, pro: true, label: 'Devil Fruit: Ice', sub: 'Frost creeps in from the edges while snow falls', icon: 'snow-outline', cost: 2500, once: true },
  { id: 'fx_thunder', kind: 'digital', tier: 'fruit', slot: 'fx', val: 'thunder', looks: 2, pro: true, label: 'Devil Fruit: Thunder', sub: 'Lightning crawls round the frame, with big strikes', icon: 'thunderstorm-outline', cost: 3000, once: true },
  { id: 'fx_quake', kind: 'digital', tier: 'fruit', slot: 'fx', val: 'quake', looks: 2, pro: true, label: 'Devil Fruit: Quake', sub: 'The air cracks at the corners and shakes with every hit', icon: 'pulse-outline', cost: 3000, once: true },
  { id: 'fx_magma', kind: 'digital', tier: 'fruit', slot: 'fx', val: 'magma', looks: 2, pro: true, label: 'Devil Fruit: Magma', sub: 'Molten cracks glow and lava drips down the sides', icon: 'bonfire-outline', cost: 3500, once: true },
  { id: 'fx_light', kind: 'digital', tier: 'fruit', slot: 'fx', val: 'light', looks: 2, pro: true, label: 'Devil Fruit: Light', sub: 'Golden beams sweep the edges and light races round', icon: 'sunny-outline', cost: 3500, once: true },
  { id: 'fx_dark', kind: 'digital', tier: 'fruit', slot: 'fx', val: 'dark', looks: 2, pro: true, label: 'Devil Fruit: Darkness', sub: 'Darkness swirls in from the corners and swallows the light', icon: 'moon-outline', cost: 4000, once: true },
  // handy unlocks
  { id: 'alerts5', kind: 'digital', label: '+5 price alerts', sub: 'Five more price alerts, for good', icon: 'notifications-outline', cost: 250, once: true },
  { id: 'pass7', kind: 'digital', label: '7 days of Pro', sub: 'Every Pro feature for a week. Once per account', icon: 'sparkles-outline', cost: 300, once: true },
  // 14 Dec 2026 (rank_v 1): a month of Pro, again whenever Pro has run out (never while you have it)
  { id: 'pass30', kind: 'digital', label: '30 days of Pro', sub: 'Every Pro feature for 30 days. Again once it runs out', icon: 'sparkles', cost: 3750, rankV: 1 },
  // 15 Dec 2026 (econ_v 1, supabase/2026-12-15-points-retention.sql): small things you can buy again and again
  { id: 'scans10', kind: 'digital', again: true, econV: 1, label: '+10 scans this month', sub: 'Ten more camera scans, until the month resets', icon: 'scan-outline', cost: 150 },
  { id: 'alert1', kind: 'digital', again: true, econV: 1, max: 5, label: '+1 price alert', sub: 'One more price alert, for good. Up to 5', icon: 'notifications-outline', cost: 150 },
  { id: 'pass1', kind: 'digital', again: true, econV: 1, label: '24 hours of Pro', sub: 'Every Pro feature for a day', icon: 'sparkles-outline', cost: 200 },
  { id: 'repair', kind: 'digital', again: true, econV: 1, label: 'Streak repair', sub: 'Fills in one day you missed, so your streak carries on', icon: 'bandage-outline', cost: 200 },
  // binder looks (bind_v 1): cover materials, hardware, stitching, page backing, sleeves and crests. For everyone.
  ...BINDER_LOOKS,
  // store rewards
  { id: 'c5', kind: 'credit', pro: true, label: 'A$5 off a store order', sub: 'On orders of A$40 or more', icon: 'pricetag-outline', cost: 3750, aud: 5, minOrder: 40 },
  { id: 'c10', kind: 'credit', pro: true, label: 'A$10 off a store order', sub: 'On orders of A$80 or more', icon: 'pricetag-outline', cost: 7500, aud: 10, minOrder: 80 },
  { id: 'pack', kind: 'physical', pro: true, label: 'OP-18 booster pack', sub: 'Added free to a store order over A$50', k: 't:712904', cost: 6750, aud: 9, withOrder: true, orderOver: 50, postAlone: false },
  { id: 'pack3', kind: 'physical', pro: true, label: '3 OP-18 booster packs', sub: 'With any store order, or posted for A$8.50', k: 't:712904', cost: 20250, aud: 27, withOrder: true, postAlone: true, postFee: 8.5 },
  { id: 'single20', kind: 'physical', pro: true, label: 'Any single up to A$20', sub: 'With any store order, or posted for A$8.50', icon: 'albums-outline', cost: 15000, aud: 20, withOrder: true, postAlone: true, postFee: 8.5 },
  { id: 'c25', kind: 'credit', pro: true, label: 'A$25 off a store order', sub: 'On orders of A$200 or more', icon: 'pricetag-outline', cost: 18750, aud: 25, minOrder: 200 },
  { id: 'single50', kind: 'physical', pro: true, label: 'Any single up to A$50', sub: 'With any store order, or posted for A$8.50', icon: 'albums-outline', cost: 37500, aud: 50, withOrder: true, postAlone: true, postFee: 8.5 },
  { id: 'box', kind: 'physical', pro: true, label: 'OP-18 booster box', sub: 'Sealed, posted free', k: 't:712901', cost: 210000, aud: 280, withOrder: true, postAlone: true, postFee: 0 },
];
// 3 Jan 2027: fewer, better looks. Designs are whole posters now, so the small bits that used to dress one up have left the
// shop. Anyone who owns one keeps it (Customise › Extras). People had until LAST_CHANCE to get them: the terms promise
// 30 days' notice. Set it to 30 days after the day this goes live. Tier bonuses don't ask for these any more
// (supabase/2027-01-03-poster-designs.sql has the same list).
export const RETIRED = new Set(['pin_wax', 'pin_dagger', 'stamp_doa', 'stamp_most', 'stamp_seal', 'paper_salt', 'fx_embers']);
export const LAST_CHANCE = '2027-02-03';
const ownedBy = (pts, id) => !!(pts && pts.unlocks && pts.unlocks.has && pts.unlocks.has(id));
export const lastChance = pts => (pts && pts.looks && dayKey() < LAST_CHANCE ? SHOP.filter(x => RETIRED.has(x.id) && !ownedBy(pts, x.id)) : []);
// what this account can see in the shop (new looks wait for their database update: looks true = 12d, 2 = 12e)
const lookLevel = v => (v === true ? 1 : Number(v) || 0);
export const shopShows = (x, pts) => (!RETIRED.has(x.id) || ownedBy(pts, x.id)) && (!x.looks || (!!pts && (pts.lookLv || (pts.looks ? 1 : 0)) >= lookLevel(x.looks)))
  && (!x.rankV || (!!pts && (pts.rankV || 0) >= x.rankV)) && (!x.econV || (!!pts && (pts.econV || 0) >= x.econV))
  && (!x.bindV || (!!pts && (pts.bindV || 0) >= x.bindV));
export const isPass = x => !!x && (x.id === 'pass7' || x.id === 'pass30' || x.id === 'pass1');
export const passDays = x => (x && x.id === 'pass30' ? '30 days' : x && x.id === 'pass1' ? '24 hours' : '7 days');
// The three tiers of poster looks. Own every look in a tier and its bonus unlocks free (it can't be bought).
export const TIERS = [
  { id: 'east', n: 'I', label: 'East Blue', color: '#c08a4e', blurb: 'Where every crew starts.',
    bonus: { id: 'bonus_east', label: 'Compass Rose pin', slot: 'pin', val: 'compass' } },
  { id: 'grand', n: 'II', label: 'Grand Line', color: '#8fb6e8', blurb: 'For collectors who keep showing up.',
    bonus: { id: 'bonus_grand', label: 'Gilded Lettering', slot: 'ink', val: 'gilt' } },
  { id: 'new', n: 'III', label: 'New World', color: '#e8b85c', pro: true, blurb: 'Silver, storm and black foil. Yours for good, even if Pro ends.',
    bonus: { id: 'bonus_new', label: 'Conqueror’s Aura', slot: 'fx', val: 'aura' } },
  // 12 Dec 2026 (supabase/2026-12-12e-haki-devil-fruits.sql): two collections beside the three seas
  { id: 'haki', n: '覇', label: 'Haki', things: 'Haki', color: '#e0566a', looks: 2, blurb: 'Willpower round your card. Goes with any design and any Devil Fruit.',
    bonus: { id: 'bonus_haki', label: 'All Three Haki', slot: 'haki', val: 'all' } },
  { id: 'fruit', n: '実', label: 'Devil Fruits', things: 'Devil Fruits', color: '#a978e8', pro: true, looks: 2, blurb: 'One power round the edge of your poster. Yours for good, even if Pro ends.',
    bonus: { id: 'bonus_fruit', label: 'Devil Fruit pin', slot: 'pin', val: 'fruit' } },
];
export const tierOf = id => TIERS.find(t => t.id === id) || null;
// what a tier's looks are called in a sentence ("New World looks", "Devil Fruits")
export const tierThings = t => (t ? t.things || `${t.label} looks` : 'These looks');
// does this account see this look yet? (a look from a newer database update stays hidden until it's run)
export function lookShows(pts, slot, val) {
  const x = SHOP.find(i => i.slot === slot && i.val === val);
  if (x) return shopShows(x, pts);
  const t = TIERS.find(t => t.bonus.slot === slot && t.bonus.val === val);
  return !t || shopShows({ looks: t.looks || true }, pts);
}
// which unlock gives a look (shop item or tier bonus); null = free (defaults and rank frames)
export function unlockFor(slot, val) {
  const x = SHOP.find(i => i.slot === slot && i.val === val);
  if (x) return { id: x.id, item: x, tier: x.tier };
  const t = TIERS.find(t => t.bonus.slot === slot && t.bonus.val === val);
  return t ? { id: t.bonus.id, bonus: true, tier: t.id } : null;
}
// The terms promise 30 days' notice on what the shop costs, so the new rules (Pro-only, minimum orders, postage on
// items posted alone) start on SHOP_RULES_FROM. Before that a swap follows the old rules. The database decides (pts.rules).
export const SHOP_RULES_FROM = '2027-01-11';
export const shopRulesLive = pts => (pts && typeof pts.rules === 'boolean' ? pts.rules : dayKey() >= SHOP_RULES_FROM);
// what a physical swap or store discount comes with, in words (same as the database's "terms")
export function shopTerms(x, opt, rules = true) {
  if (!rules && x.kind === 'credit') return `A$${x.aud} off anything in the store. From 11 Jan 2027: on orders of A$${x.minOrder} or more, Pro members only.`;
  if (!rules && x.kind === 'physical') return opt === 'post' ? 'Posted on its own, postage free (until 11 Jan 2027)' : 'Comes with your next store order';
  if (x.kind === 'credit') return `A$${x.aud} off a store order of A$${x.minOrder} or more (before postage). One points discount per order.`;
  if (x.kind !== 'physical') return x.sub;
  if (opt === 'post') return x.postFee ? `Posted on its own · A$${x.postFee.toFixed(2)} postage to pay` : 'Posted on its own, postage free';
  return `Comes with your next paid store order${x.orderOver ? ` over A$${x.orderOver}` : ''}`;
}
// extra price alerts bought with points
export const alertsBonus = (unlocks, extra = 0) => (unlocks && unlocks.has && unlocks.has('alerts5') ? 5 : 0) + (Number(extra) || 0);

// ---------- 15 Dec 2026 (econ_v 1): the monthly voyage, welcome back, treasure chests, streak repair ----------
// Monthly voyage: every day you check in and every weekly bounty you claim this month is one knot. Five stops, bounty
// only (no points). It starts again on the 1st. The database has the same stops (_voy_steps) and checks every claim.
export const VOYAGE = [
  { n: 1, knots: 3, amt: 25, label: 'Set sail' },
  { n: 2, knots: 7, amt: 50, label: 'Open water' },
  { n: 3, knots: 12, amt: 100, label: 'Halfway' },
  { n: 4, knots: 18, amt: 175, label: 'Last island' },
  { n: 5, knots: 25, amt: 300, label: 'Voyage complete' },
];
export const voyageReady = pts => (pts && pts.voyage ? VOYAGE.filter(v => pts.voyage.knots >= v.knots && !pts.voyage.got.has(v.n)) : []);
export const comebackReady = pts => !!(pts && pts.comeback && !pts.comeback.claimed && pts.comeback.days >= pts.comeback.need);
// Treasure chests: status for points spent so far (swaps undone don't count). Spending never lowers your bounty.
export const CHESTS = [
  { id: 'copper', label: 'Copper Chest', at: 500, color: '#c08a4e' },
  { id: 'silver', label: 'Silver Chest', at: 2000, color: '#c9ced6' },
  { id: 'gold', label: 'Gold Chest', at: 6000, color: '#e8b85c' },
  { id: 'royal', label: 'Royal Hoard', at: 15000, color: '#a978e8' },
];
export function chestOf(spent) {
  const v = Number(spent) || 0;
  let i = -1;
  while (i + 1 < CHESTS.length && v >= CHESTS[i + 1].at) i++;
  const cur = i >= 0 ? CHESTS[i] : null, next = CHESTS[i + 1] || null, from = cur ? cur.at : 0;
  return { cur, next, spent: v, toNext: next ? next.at - v : 0, frac: next ? (v - from) / (next.at - from) : 1 };
}
// Would a streak repair help? It fills the latest missed day from the last 2 days, and only counts when that joins
// today's run to an older one (the free monthly cover is used first). Same rule as the database (_buy_repair).
export function repairable(days) {
  const set = new Set(days || []);
  const d = [1, 2].map(n => dayKey(back(new Date(), n))).find(k => !set.has(k));
  if (!d) return null;
  const before = streakInfo(days).n, after = streakInfo([...(days || []), d]).n;
  return after > before + 1 ? { day: d, streak: after } : null;
}
export const PRICES_SET = 'December 2026';

// Swaps open once an account is 30 days old (earning starts straight away). The database checks this too;
// the app's owner is exempt there so swaps can be tested.
export const SWAP_WAIT_DAYS = 30;
export function swapOpens(session) {
  const t = session?.user?.created_at ? new Date(session.user.created_at).getTime() : null;
  if (!t) return null;
  const at = new Date(t + SWAP_WAIT_DAYS * 86400000);
  return at > new Date() ? at : null;
}
export const niceDay = t => t.toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });

// ---------- bounties (27 Nov 2026) ----------
// Your bounty is every point you've ever earned plus set-completion bounty. Spending never lowers it.
// Shown in berries: 1 point = ฿1,000,000.
export const BERRIES = 1000000;
export const RANKS = [
  { id: 'rookie', label: 'Rookie', at: 0, icon: 'boat-outline' },
  { id: 'supernova', label: 'Supernova', at: 500, icon: 'flash-outline', reward: 100 },
  { id: 'worstgen', label: 'Worst Generation', at: 1000, icon: 'skull-outline', reward: 250 },   // 12 Dec 2026: fills the gap before Warlord
  { id: 'warlord', label: 'Warlord', at: 2000, icon: 'shield-half-outline', reward: 500 },
  { id: 'emperor', label: 'Emperor', at: 5000, icon: 'diamond-outline', reward: 1000 },
  { id: 'king', label: 'Pirate King', at: 10000, icon: 'trophy-outline', reward: 2500 },
];
// Rank-up rewards (14 Dec 2026, supabase/2026-12-14-rank-rewards.sql): spendable points, once per rank, the same for
// every plan. They count only the bounty earned by activity (check-ins, streaks, milestones, weekly bounties), so set
// bounty can't buy them. They add no bounty themselves.
export const RANK_REWARDS = RANKS.filter(r => r.reward);
export const ranksReady = pts => (pts && pts.rankV >= 1 && pts.act != null ? RANK_REWARDS.filter(r => pts.act >= r.at && !pts.ranks.has(r.id)) : []);
export function rankOf(b) {
  let i = 0;
  while (i + 1 < RANKS.length && b >= RANKS[i + 1].at) i++;
  const r = RANKS[i], next = RANKS[i + 1] || null;
  return { ...r, i, next, toNext: next ? next.at - b : 0, frac: next ? (b - r.at) / (next.at - r.at) : 1 };
}
// ฿1,250,000,000 (full) or ฿1.25B (short)
export function berries(b, short) {
  const v = Math.max(0, Math.round(b || 0)) * BERRIES;
  if (!short) return '฿' + v.toLocaleString('en-AU');
  const f = (x, u) => '฿' + (x >= 100 ? Math.round(x) : x >= 10 ? x.toFixed(1).replace(/\.0$/, '') : x.toFixed(2).replace(/\.?0+$/, '')) + u;
  return v >= 1e9 ? f(v / 1e9, 'B') : v >= 1e6 ? f(v / 1e6, 'M') : '฿' + v.toLocaleString('en-AU');
}

// Weekly bounties: the database picks 3 a week (Monday, Melbourne time) and checks they're done.
export const QUEST_PTS = 20, QUEST_ALL = 40;
export const QUESTS = {
  movers: { icon: 'trending-up', go: '/movers', sub: 'Biggest moves up and down' },
  add3: { icon: 'add-circle-outline', go: '/search', sub: 'Cards, sealed, anything' },
  alert: { icon: 'notifications-outline', go: '/watchlist', sub: 'On any card you watch' },
  binder: { icon: 'book-outline', go: '/binders', sub: 'Make one or change one' },
  scan: { icon: 'scan-outline', go: '/scan', sub: 'Scan one and add it' },
  meta: { icon: 'shield-checkmark-outline', go: { pathname: '/market', params: { tab: 'meta' } }, sub: 'Bans and what’s winning' },
  promos: { icon: 'gift-outline', go: { pathname: '/market', params: { tab: 'promos' } }, sub: 'Events and promo cards' },
  checkin5: { icon: 'calendar-outline', go: '/rewards', sub: 'Your Morning Log, 5 days' },
  search3: { icon: 'search', go: '/search', sub: 'Any 3 cards' },
  sets: { icon: 'albums-outline', go: '/sets', sub: 'Any set' },
};
// Monday that starts this week (Melbourne)
export function weekEnds() {
  const t = new Date(new Date().toLocaleString('en-US', { timeZone: 'Australia/Melbourne' }));
  const left = (8 - (t.getDay() || 7)) % 7 || 7;      // days until next Monday
  return left === 1 ? 'Resets tonight at midnight' : `Resets in ${left} days (Monday)`;
}

// Set completion: bounty only (no spendable points), at steps of a set's card numbers.
// 13 Dec 2026 (set_v 2, supabase/2026-12-13-set-bounties.sql): booster and extra sets get a 10% step and bigger
// amounts; starter decks keep the old ones (one deck nearly completes one). Until that SQL has run, the old steps.
export const SET_STEPS_OLD = [[25, 25], [50, 50], [75, 100], [100, 250]];
export const SET_STEPS = [[10, 25], [25, 75], [50, 150], [75, 300], [100, 750]];
export const stepsFor = (x, v) => (v >= 2 && x.kind !== 'starter' ? SET_STEPS : SET_STEPS_OLD);
// every Leader (sets with 2+) and every Secret Rare in a set (set_v 2 only)
export const PARTS = [
  { id: 'lead', label: 'Every Leader', amt: 50, min: 2, key: 'leaders' },
  { id: 'sec', label: 'Every Secret Rare', amt: 100, min: 1, key: 'secs' },
];
// every main set (booster / extra / starter) with its card-number prefix and size, and how many numbers you own.
// The database has the same facts (set_info, from set_info.py) and checks every claim against them.
export function setProgress(d) {
  if (!d.cat) return [];
  const byPre = new Map();
  const kinds = new Set(['booster', 'extra', 'starter']);
  const groups = new Map();
  for (const x of d.cat.list) if (x.t === 'card' && x.num) (groups.get(x.g) || groups.set(x.g, []).get(x.g)).push(x);
  for (const s of d.cat.sets) {
    if (!kinds.has(s.kind)) continue;
    const cards = groups.get(s.id) || [];
    const count = new Map();
    for (const x of cards) { const p = x.num.split('-')[0].toUpperCase(); count.set(p, (count.get(p) || 0) + 1); }
    const pre = [...count.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    if (!pre || !/^[A-Z]{2,4}\d{2}$/.test(pre)) continue;
    const mine = cards.filter(x => x.num.toUpperCase().startsWith(pre + '-'));
    const size = new Set(mine.map(x => x.num.toUpperCase())).size;
    if (size < 10 || size > 400) continue;
    const had = byPre.get(pre);
    const nums = r => [...new Set(mine.filter(x => x.r === r).map(x => x.num.toUpperCase()))];
    if (!had || size > had.size) byPre.set(pre, { code: pre, size, kind: s.kind, name: s.name.replace(/^(ST-\d+|[A-Z]{2,4}-?\d{2}):\s*/, ''), set: s.id, leaders: nums('L'), secs: nums('SEC') });
  }
  const mine = new Map();
  for (const o of d.owned || []) {
    if (o.status === 'sold' || !o.num) continue;
    const n = String(o.num).toUpperCase(), p = n.split('-')[0];
    if (byPre.has(p)) (mine.get(p) || mine.set(p, new Set()).get(p)).add(n);
  }
  return [...byPre.values()].map(x => {
    const got = mine.get(x.code) || new Set();
    const parts = PARTS.filter(p => x[p.key].length >= p.min).map(p => ({ ...p, need: x[p.key].length, have: x[p.key].filter(n => got.has(n)).length }));
    return { ...x, have: got.size, pct: got.size / x.size, parts };
  });
}
export const stepsReady = (x, got, v = 1) => stepsFor(x, v).filter(([p]) => x.have >= Math.ceil((x.size * p) / 100) && !got.has(`set:${x.code}:${p}`));
export const partsReady = (x, got) => (x.parts || []).filter(p => p.have >= p.need && !got.has(`part:${x.code}:${p.id}`));

export const dayKey = (t = new Date()) => `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
const back = (t, n = 1) => { const x = new Date(t); x.setDate(x.getDate() - n); return x; };

// Days checked in a row, ending today (or yesterday if not checked in yet today). One missed day a calendar
// month is covered automatically (a "streak freeze") and doesn't add to the count. Same rule as the database.
export function streakInfo(days) {
  const set = new Set(days || []);
  let t = new Date();
  if (!set.has(dayKey(t))) t = back(t);
  let n = 0;
  const frozen = new Set();
  for (;;) {
    if (set.has(dayKey(t))) { n++; t = back(t); continue; }
    const month = dayKey(t).slice(0, 7);
    if (!frozen.has(month) && set.has(dayKey(back(t)))) { frozen.add(month); t = back(t); continue; }
    break;
  }
  return { n, freezeLeft: !frozen.has(dayKey().slice(0, 7)) };
}
export const bonusFor = n => (n === 30 ? MONTH_BONUS : n > 0 && n % 7 === 0 ? WEEK_BONUS : 0);
export function nextBonus(n) { let k = n + 1; while (!bonusFor(k)) k++; return { inDays: k - n, pts: bonusFor(k), day: k }; }

// friendlier words for the database's refusals
const nice = e => {
  const m = (e && (e.message || String(e))) || 'Something went wrong';
  if (/No crate waiting/.test(m)) return 'No crate waiting. The next one comes with your next 7-day streak bonus.';
  if (/Not one of today/.test(m)) return 'That quest isn’t on today’s list any more.';
  if (/already have everything/.test(m)) return 'You already have everything in this set.';
  if (/Not done yet/.test(m)) return 'Not done yet on your account. Do it once more, then claim.';
  if (/Not enough points/.test(m)) return 'Not enough points for that yet.';
  if (/Rank not reached/.test(m)) return 'Not there yet: rank-up rewards count the bounty you earn from activity, not set bounty.';
  if (/Not that far yet/.test(m)) return 'Not that far yet this month. Check in and claim weekly bounties to sail on.';
  if (/Not there yet/.test(m)) return 'Your account doesn’t have enough of that set yet. Check the card numbers on your items.';
  return m;
};
const missingFn = e => e && (e.code === 'PGRST202' || e.code === '42883' || /could not find the function|does not exist/i.test(e.message || ''));

// ---------- the account (database) copy, shared by every screen ----------
let cache = { uid: null, status: 'idle', data: null };
const subs = new Set();
const publish = next => { cache = { ...cache, ...next }; subs.forEach(f => f(cache)); };
async function load(uid) {
  if (!supabase || !uid) return;
  publish({ uid, status: cache.uid === uid && cache.data ? 'ok' : 'loading', data: cache.uid === uid ? cache.data : null });
  const r = await supabase.rpc('my_points');
  if (cache.uid !== uid) return;
  if (r.error) publish({ status: missingFn(r.error) ? 'missing' : 'error', error: r.error.message });
  else publish({ status: 'ok', data: r.data });
}
async function call(fn, args) {
  const r = await supabase.rpc(fn, args);
  if (r.error) throw new Error(nice(r.error));
  publish({ status: 'ok', data: r.data });
  return r.data;
}

// ---------- the device copy (only used until the SQL has been run) ----------
const EMPTY = { pts: 0, days: [], log: [], ms: {}, swaps: [] };
function useDevice() {
  const [p, set] = usePref('rewards', EMPTY);
  const v = { ...EMPTY, ...(p || {}) };
  const change = useCallback(fn => { let out; set(x => { const r = fn({ ...EMPTY, ...(x || {}) }); out = r.out; return r.state; }); return out; }, [set]);
  const entry = (delta, why) => ({ at: Date.now() + Math.random(), delta, why });
  return {
    v,
    checkIn: async () => change(o => {
      if (o.days.includes(dayKey())) return { state: o, out: { already: true } };
      const days = [...o.days, dayKey()].slice(-90), { n } = streakInfo(days), bonus = bonusFor(n);
      return { state: { ...o, days, pts: o.pts + CHECKIN + bonus, log: [...(bonus ? [entry(bonus, `${n} days in a row`)] : []), entry(CHECKIN, 'Daily check-in'), ...o.log].slice(0, 80) }, out: { streak: n, bonus } };
    }),
    claim: async m => change(o => (o.ms[m.id] ? { state: o, out: false }
      : { state: { ...o, ms: { ...o.ms, [m.id]: new Date().toISOString() }, pts: o.pts + m.pts, log: [entry(m.pts, m.label), ...o.log].slice(0, 80) }, out: true })),
    redeem: async it => {
      let short = false;
      const id = change(o => {
        if (o.pts < it.cost) { short = true; return { state: o, out: null }; }
        const sid = 'dev' + Date.now();
        return { state: { ...o, pts: o.pts - it.cost, swaps: [{ id: sid, label: it.label, cost: it.cost, status: 'requested', at: new Date().toISOString() }, ...o.swaps].slice(0, 10), log: [entry(-it.cost, `Swapped for ${it.label}`), ...o.log].slice(0, 80) }, out: sid };
      });
      if (short) throw new Error('Not enough points for that yet.');
      return { id, bonus: null };
    },
    cancel: async id => change(o => {
      const s = o.swaps.find(x => x.id === id && x.status === 'requested'); if (!s) return { state: o, out: false };
      return { state: { ...o, pts: o.pts + s.cost, swaps: o.swaps.map(x => (x.id === id ? { ...x, status: 'cancelled' } : x)), log: [entry(s.cost, `Swap undone: ${s.label}`), ...o.log].slice(0, 80) }, out: true };
    }),
  };
}

// mode: 'server' (saved to your account) | 'device' (SQL not run yet) | 'loading' | 'signedout'
export function usePoints() {
  const d = useData();
  const uid = d.session?.user?.id || null;
  const [c, setC] = useState(cache);
  useEffect(() => { subs.add(setC); setC(cache); return () => { subs.delete(setC); }; }, []);
  useEffect(() => { if (uid && (cache.uid !== uid || cache.status === 'idle')) load(uid); }, [uid]);
  const dev = useDevice();
  const reload = useCallback(() => uid && load(uid), [uid]);

  const mine = uid && c.uid === uid;
  const mode = !uid || !supabase ? 'signedout' : !mine || c.status === 'loading' || c.status === 'idle' ? 'loading' : c.status === 'missing' ? 'device' : 'server';
  if (mode === 'server' && c.data) {
    const s = c.data;
    const rate = s.rate || RATE100;
    return {
      mode, error: null, reload, rate, e: x => earnAt(x, rate.pct),
      pts: s.pts || 0, days: s.days || [], log: s.log || [], ms: s.ms || {}, swaps: s.swaps || [],
      checkedIn: !!s.checked_in, streak: s.streak || 0, freezeLeft: s.freeze_left !== false,
      checkIn: async () => { const r = await call('check_in'); return { already: !!r.already, bonus: r.bonus || 0, streak: r.streak }; },
      claim: async m => { const r = await call('claim_milestone', { mid: m.id }); return !!r.claimed; },
      redeem: async (it, opt) => { const r = await call('redeem', opt ? { item_id: it.id, opt } : { item_id: it.id }); return { id: r.redemption, bonus: r.bonus || null }; },
      cancel: async id => { await call('cancel_redemption', { rid: id }); return true; },
      // bounties: null until supabase/2026-11-27-bounty.sql has been run
      bounty: s.bounty != null ? s.bounty : null, quests: s.quests || null, week: s.week || null,
      sets: new Set(s.sets || []), remind: !!s.remind,
      claimQuest: async id => { const r = await call('claim_quest', { qid: id }); return !!r.claimed; },
      claimSet: async (x, pct) => { await call('claim_set', { code: x.code, size: x.size, pct }); return true; },
      // 13 Dec 2026 (supabase/2026-12-13-set-bounties.sql): set_v 2 = bigger set steps, Leader/SEC and release-week bounties
      setV: Number(s.set_v) || 1, parts: new Set(s.parts || []), events: s.events || [],
      claimPart: async (x, part) => { await call('claim_part', { code: x.code, part }); return true; },
      claimEvent: async code => { await call('claim_event', { code }); return true; },
      // 12 Dec 2026 (null/empty until supabase/2026-12-12-points-economy.sql has been run)
      ppa: s.ppa || POINTS_PER_AUD, unlocks: new Set(s.unlocks || []), poster: s.poster || null, month: s.month || null,
      earnedBounty: s.earned_bounty != null ? s.earned_bounty : null, rules: typeof s.rules === 'boolean' ? s.rules : undefined,
      setPoster: async (item, frame) => {
        const r = await supabase.rpc('set_poster', { item: item || null, frame: frame || null });
        if (r.error) throw new Error(nice(r.error));
        publish({ data: { ...cache.data, poster: r.data } }); return r.data;
      },
      // 12 Dec 2026 poster looks (supabase/2026-12-12d-poster-looks.sql): one slot at a time; null = the free default
      looks: !!s.looks, lookLv: Number(s.looks) || 0,
      setPosterLook: async (slot, val) => {
        const r = await supabase.rpc('set_poster_look', { slot, look: val || null });
        if (r.error) throw new Error(nice(r.error));
        publish({ data: { ...cache.data, poster: r.data } }); return r.data;
      },
      // 14 Dec 2026 (supabase/2026-12-14-rank-rewards.sql): rank-up rewards, activity bounty, cards scanned
      rankV: Number(s.rank_v) || 0, act: s.act != null ? s.act : null, scanned: Number(s.scanned) || 0, ranks: new Set(s.ranks || []),
      claimRank: async id => { const r = await call('claim_rank', { rid: id }); return !!r.claimed; },
      // 15 Dec 2026 (supabase/2026-12-15-points-retention.sql): repeat buys, monthly voyage, welcome back, points spent
      econV: Number(s.econ_v) || 0, spent: Number(s.spent) || 0, alertsExtra: Number(s.alerts_extra) || 0, repairs: Number(s.repairs) || 0,
      comeback: s.comeback || null,
      voyage: s.voyage ? { month: s.voyage.month, knots: Number(s.voyage.knots) || 0, got: new Set(s.voyage.got || []), done: Number(s.voyage.done) || 0 } : null,
      claimVoyage: async n => { await call('claim_voyage', { stop: n }); return true; },
      claimComeback: async () => { const r = await call('claim_comeback'); return { claimed: !!r.claimed, proDays: r.pro_days || 0 }; },
      // 15 Dec 2026 (supabase/2026-12-15d-looks-quests.sql): binder looks, bundles, daily quests, binder milestones, crates
      bindV: Number(s.bind_v) || 0,
      daily: s.daily ? { day: s.daily.day, all: !!s.daily.all, list: (s.daily.list || []).map(q => ({ ...q, have: Number(q.have) || 0, need: Number(q.need) || 1, claimed: !!q.claimed })) } : null,
      bms: s.bms || null,
      crate: s.crate ? { waiting: Number(s.crate.waiting) || 0, opened: Number(s.crate.opened) || 0 } : null,
      redeemMany: async ids => { const r = await call('redeem_many', { ids }); return { unlocked: r.unlocked || 0, price: r.price || 0 }; },
      redeemBundle: async b => { const r = await call('redeem_bundle', { bid: b.id }); return { price: r.price || 0, bonus: r.bonus || null, unlocked: r.unlocked || [] }; },
      claimDaily: async id => { const r = await call('claim_daily', { qid: id }); return { claimed: !!r.claimed, all: !!(r.daily && r.daily.all) }; },
      claimBinderMs: async id => { const r = await call('claim_binder_ms', { mid: id }); return !!r.claimed; },
      claimCrate: async () => { const r = await call('claim_crate'); return { item: r.crate_item || null, label: r.crate_label || null, bounty: r.crate_bounty || 0 }; },
      // every points and bounty movement, newest first, 50 at a time (before = the oldest date already shown)
      history: async before => { const r = await supabase.rpc('points_history', { before: before || null, lim: 50 }); if (r.error) throw new Error(nice(r.error)); return r.data || []; },
      setRemind: async on => { const r = await supabase.rpc('set_streak_reminder', { onoff: on }); if (r.error) throw new Error(nice(r.error)); publish({ data: { ...cache.data, remind: on } }); },
    };
  }
  const v = dev.v, st = streakInfo(v.days);
  return {
    mode: mode === 'server' ? (c.status === 'error' ? 'error' : 'loading') : mode, error: mine && c.status === 'error' ? c.error : null, reload,
    rate: RATE100, e: x => x,
    pts: v.pts, days: v.days, log: v.log, ms: v.ms, swaps: v.swaps,
    checkedIn: v.days.includes(dayKey()), streak: st.n, freezeLeft: st.freezeLeft,
    checkIn: dev.checkIn, claim: dev.claim, redeem: dev.redeem, cancel: dev.cancel,
    bounty: null, quests: null, week: null, sets: new Set(), remind: false,
    setV: 1, parts: new Set(), events: [],
    ppa: POINTS_PER_AUD, unlocks: new Set(), poster: null, month: null, earnedBounty: null, setPoster: async () => null,
    looks: false, lookLv: 0, setPosterLook: async () => null,
    rankV: 0, act: null, scanned: 0, ranks: new Set(), claimRank: async () => false,
    econV: 0, spent: 0, alertsExtra: 0, repairs: 0, comeback: null, voyage: null, claimVoyage: async () => false, claimComeback: async () => ({ claimed: false, proDays: 0 }),
    bindV: 0, daily: null, bms: null, crate: null, redeemMany: async () => ({ unlocked: 0, price: 0 }), redeemBundle: async () => ({ price: 0, bonus: null, unlocked: [] }),
    claimDaily: async () => ({ claimed: false, all: false }), claimBinderMs: async () => false, claimCrate: async () => ({ item: null, label: null, bounty: 0 }), history: async () => [],
  };
}

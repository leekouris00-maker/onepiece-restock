// Points economy, the parts with rules worth testing (15 Dec 2026, supabase/2026-12-15d-looks-quests.sql):
// binder looks in the shop, rarity, bundles, the weekly featured shelf, daily quests, binder milestones and the
// Day 7 crate. The database has the same lists and does the charging and the paying; this is what the app shows.
// No React or React Native in here, so the tests can load it as it is.

// ---------- binder looks (shop items; group 'binder'). slot = 'b_' + the part in src/binderstyle.js ----------
const L = (id, slot, val, label, cost, sub, icon) => ({ id, kind: 'digital', group: 'binder', slot, val, label, cost, sub, icon, once: true, bindV: 1 });
export const BINDER_LOOKS = [
  L('bm_canvas', 'b_material', 'canvas', 'Cover: Navy Canvas', 300, 'Woven navy canvas with pale stitching', 'book-outline'),
  L('bm_parchment', 'b_material', 'parchment', 'Cover: Wanted Parchment', 600, 'Aged notice paper, lettered in dark ink', 'book-outline'),
  L('bm_goldtrim', 'b_material', 'goldtrim', 'Cover: Matte Black, Gold Trim', 1200, 'Soft-touch black with a gold line inside the edge', 'book-outline'),
  L('bm_scale', 'b_material', 'scale', 'Cover: Sea King Scale', 2500, 'Deep-sea scales that catch the light', 'book-outline'),
  L('bh_gold', 'b_metal', 'gold', 'Hardware: Brushed Gold', 300, 'Gold rings, corners and name-plate foil', 'ellipse-outline'),
  L('bh_bronze', 'b_metal', 'bronze', 'Hardware: Antique Bronze', 300, 'Dark bronze rings, corners and foil', 'ellipse-outline'),
  L('bh_rose', 'b_metal', 'rose', 'Hardware: Rose Brass', 600, 'Warm rose rings, corners and foil', 'ellipse-outline'),
  L('bh_obsidian', 'b_metal', 'obsidian', 'Hardware: Obsidian', 900, 'Black rings and corners with smoked foil', 'ellipse-outline'),
  L('bs_gold', 'b_stitch', 'gold', 'Stitching: Contrast Gold', 200, 'Gold thread round the cover', 'remove-outline'),
  L('bs_crimson', 'b_stitch', 'crimson', 'Stitching: Crimson', 200, 'Red thread round the cover', 'remove-outline'),
  L('bp_cream', 'b_backing', 'cream', 'Pages: Archival Cream', 400, 'Cream page boards, like an archive album', 'square-outline'),
  L('bp_navy', 'b_backing', 'navy', 'Pages: Velvet Navy', 400, 'Deep navy velvet behind every pocket', 'square-outline'),
  L('bp_burgundy', 'b_backing', 'burgundy', 'Pages: Deep Burgundy', 400, 'Dark red page boards', 'square-outline'),
  L('bp_forest', 'b_backing', 'forest', 'Pages: Forest Microfibre', 400, 'Dark green microfibre page boards', 'square-outline'),
  L('bv_gold', 'b_sleeve', 'gold', 'Sleeves: Gold Filigree', 500, 'A gold edge and corner pieces on every pocket', 'albums-outline'),
  L('bv_holo', 'b_sleeve', 'holo', 'Sleeves: Holo Edge', 1000, 'A rainbow edge round every pocket', 'albums-outline'),
  L('bc_compass', 'b_crest', 'compass', 'Crest: Compass', 250, 'A foil compass stamped on the cover', 'compass-outline'),
  L('bc_ship', 'b_crest', 'ship', 'Crest: Ship', 250, 'A foil ship stamped on the cover', 'boat-outline'),
  L('bc_skull', 'b_crest', 'skull', 'Crest: Skull', 500, 'A foil skull stamped on the cover', 'skull-outline'),
  L('bc_crown', 'b_crest', 'crown', 'Crest: Diamond', 1500, 'A foil diamond stamped on the cover', 'diamond-outline'),
];
export const BINDER_SLOT_NAME = { b_material: 'Cover', b_metal: 'Hardware', b_stitch: 'Stitching', b_backing: 'Pages', b_sleeve: 'Sleeves', b_crest: 'Crest' };

// ---------- rarity: a label for how much a look costs (nothing is random; it only says how far away it is) ----------
export const RARITY = [
  { id: 'common', label: 'Common', short: 'C', upTo: 300, color: '#aba89f' },
  { id: 'rare', label: 'Rare', short: 'R', upTo: 1200, color: '#8fb6e8' },
  { id: 'super', label: 'Super Rare', short: 'SR', upTo: 3000, color: '#e8b85c' },
  { id: 'secret', label: 'Secret', short: 'SEC', upTo: Infinity, color: '#a978e8' },
];
export const rarityOf = x => RARITY.find(r => (Number(x && x.cost) || 0) <= r.upTo) || RARITY[0];

// ---------- bundles: a themed set of looks, 20% off whatever you don't own yet ----------
export const BUNDLE_PCT = 20;
export const BUNDLES = [
  { id: 'bundle_navy', label: 'Grand Line Navy set', sub: 'Poster and binder in navy', items: ['frame_navy', 'bm_canvas', 'bp_navy'] },
  { id: 'bundle_wanted', label: 'Wanted set', sub: 'Dead or Alive stamp, parchment cover, cream pages', items: ['stamp_doa', 'bm_parchment', 'bp_cream'] },
  { id: 'bundle_gilded', label: 'Gilded set', sub: 'Gold foil border, gold hardware, stitching and sleeves', items: ['border_gold', 'bh_gold', 'bs_gold', 'bv_gold'] },
];
// what a bundle costs this account: full = every look left at its own price, price = that less the discount (rounded
// down to a whole point, the same as the database), left = the looks still to unlock. owned: a Set of shop ids.
export function bundlePrice(bundle, shop, owned) {
  const byId = new Map(shop.map(x => [x.id, x]));
  const left = bundle.items.map(id => byId.get(id)).filter(x => x && !(owned && owned.has && owned.has(x.id)));
  const full = left.reduce((s, x) => s + x.cost, 0);
  const price = Math.floor((full * (100 - BUNDLE_PCT)) / 100);
  return { left, full, price, save: full - price, done: left.length === 0 };
}

// ---------- featured this week: four looks you don't own yet, in an order that changes each Monday ----------
// A highlight only: prices are the usual ones. week = the Monday's date as 'YYYY-MM-DD'.
function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
export function featured(week, shop, owned, n = 4) {
  return shop.filter(x => x.kind === 'digital' && x.slot && x.once && !x.pro)
    .filter(x => !(owned && owned.has && owned.has(x.id)))
    .map(x => ({ x, h: hash(week + ':' + x.id) })).sort((a, b) => a.h - b.h || (a.x.id < b.x.id ? -1 : 1))
    .map(o => o.x).slice(0, n);
}
// the Monday that starts the week of a date key 'YYYY-MM-DD'
export function mondayOf(key) {
  const [y, m, d] = key.split('-').map(Number), t = new Date(Date.UTC(y, m - 1, d));
  t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7));
  return t.toISOString().slice(0, 10);
}

// ---------- daily quests: three a day, bounty only (no spendable points). The database picks them and checks them ----------
export const DAILY_EACH = 3, DAILY_ALL = 6, DAILY_COUNT = 3;
export const DAILY_MAX = DAILY_EACH * DAILY_COUNT + DAILY_ALL;       // the most bounty a day's quests can pay
export const DAILY = {
  d_checkin: { icon: 'calendar-outline', go: '/rewards', label: 'Open today’s Morning Log' },
  d_add: { icon: 'add-circle-outline', go: '/search', label: 'Add 2 cards to your collection' },
  d_scan: { icon: 'scan-outline', go: '/scan', label: 'Scan 3 cards' },
  d_movers: { icon: 'trending-up', go: '/movers', label: 'Check today’s movers' },
  d_binder: { icon: 'book-outline', go: '/binders', label: 'Tidy a binder page' },
  d_share: { icon: 'share-outline', go: '/poster', label: 'Share your poster or a binder page' },
  d_search: { icon: 'search', go: '/search', label: 'Look up 3 cards' },
};
// what the day's quests have paid and can still pay. list: [{ id, have, need, claimed }], all = the all-three bonus claimed.
export function dailyState(list, all) {
  const done = q => q.have >= q.need;
  const claimed = list.filter(q => q.claimed).length;
  const paid = claimed * DAILY_EACH + (all ? DAILY_ALL : 0);
  return { claimed, ready: list.filter(q => !q.claimed && done(q)), paid, left: Math.max(0, Math.min(DAILY_MAX, list.length * DAILY_EACH + DAILY_ALL) - paid),
    bonusReady: !all && list.length > 0 && claimed === list.length };
}

// ---------- binder milestones: once per account, bounty only ----------
export const BINDER_MS = [
  { id: 'bm_first', label: 'Make your first binder', sub: 'Any binder', amt: 25, icon: 'book-outline', go: '/binders' },
  { id: 'bm_page', label: 'Fill a 9-pocket page', sub: 'Nine of your cards in one binder', amt: 50, icon: 'grid-outline', go: '/binders' },
  { id: 'bm_style', label: 'Give a binder its own look', sub: 'Change the cover, metal, pages or sleeves', amt: 25, icon: 'color-palette-outline', go: '/binders' },
];

// ---------- the Day 7 crate: a fixed, known reward for every 7-day streak bonus (and day 30) ----------
// Crates open in this order, skipping looks you already own; once you own them all a crate pays bounty instead.
export const CRATE_ORDER = ['bs_gold', 'bh_bronze', 'bc_compass', 'bs_crimson', 'bh_gold', 'bm_canvas', 'bc_ship'];
export const CRATE_BOUNTY = 50;
export function nextCrate(owned) {
  const id = CRATE_ORDER.find(x => !(owned && owned.has && owned.has(x)));
  return id ? { item: BINDER_LOOKS.find(x => x.id === id) } : { bounty: CRATE_BOUNTY };
}
// the seven days up to the next streak bonus: [{ day, pts, crate }] with base amounts (10 a day, +50 on the 7th)
export function ladder(streak, checkedIn, checkin = 10, weekBonus = 50) {
  const s = Math.max(0, streak || 0), pos = s % 7, start = s - (pos === 0 && checkedIn && s > 0 ? 7 : pos);
  return Array.from({ length: 7 }, (_, i) => {
    const day = start + i + 1;
    return { day, pts: checkin + (day % 7 === 0 ? weekBonus : 0), crate: day % 7 === 0, done: day <= s, today: checkedIn ? day === s : day === s + 1 };
  });
}

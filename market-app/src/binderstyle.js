// Binder looks (15 Dec 2026): a binder's look in layers, kept inside its `source` so no database column is needed.
//   source.style     { material, metal, stitch, backing, sleeve, crest }   every part optional
//   source.coverCard a pocket key ('o:…' / 'k:…') for the cover window, or 'none' for no window (an emblem cover)
//   source.sub       a short line under the name plate ("OP-13 Master", "Trade only")
// A binder with none of these looks exactly as it did: the material comes from `color` (the old theme id) and each
// part falls back to that theme's own metal, thread and the black page.
// Free parts are for everyone. The rest are unlocked in the points shop (supabase/2026-12-15d-looks-quests.sql); the
// database takes any part an account hasn't unlocked back off a binder when it is saved.
// No React or React Native in here, so the tests can load it as it is.

// metals for rings, corners and the ring plate: light edge, body, shadow edge. foil = name-plate lettering to match.
export const METALS = {
  brass: ['#f6e2a6', '#b98d3e', '#6b4a16'],
  silver: ['#f6f8fa', '#aab1b8', '#5a6066'],
  gunmetal: ['#a4aab0', '#53585e', '#26292c'],
  chrome: ['#ffffff', '#c3c8ce', '#4d5258'],
  gold: ['#fff0b8', '#d9a92f', '#7a560c'],
  bronze: ['#e0b48a', '#8c5a32', '#44260f'],
  rose: ['#ffd9cf', '#c98a7a', '#6e3d33'],
  obsidian: ['#6a6f78', '#1d1f23', '#050607'],
};
const FOIL = { brass: '#dcb76c', silver: '#d9dee6', gunmetal: '#c2c7cd', chrome: '#e8eaed', gold: '#f3cf6b', bronze: '#d29b68', rose: '#eab3a5', obsidian: '#9aa0aa' };

// id, label, leather colour, foil (name plate lettering), thread (stitching), metal, kind
export const THEMES = [
  { id: 'noir', label: 'Noir', base: '#1c1b1b', foil: '#d8b56a', thread: '#8d7a55', metal: 'gunmetal' },
  { id: 'oxblood', label: 'Oxblood', base: '#5c1d1f', foil: '#dcb76c', thread: '#caa56b', metal: 'brass' },
  { id: 'saddle', label: 'Saddle', base: '#8a5a2c', foil: '#f3dcab', thread: '#efdcbc', metal: 'brass' },
  { id: 'navy', label: 'Navy', base: '#1d2b46', foil: '#d9dee6', thread: '#c6ccd6', metal: 'silver' },
  { id: 'forest', label: 'Forest', base: '#1f3c2c', foil: '#dbb86c', thread: '#c8ad78', metal: 'brass' },
  { id: 'teal', label: 'Deep teal', base: '#154a47', foil: '#e5d19c', thread: '#bfd7ce', metal: 'brass' },
  { id: 'plum', label: 'Plum', base: '#3d2240', foil: '#e4ca90', thread: '#c9a8cb', metal: 'silver' },
  { id: 'ivory', label: 'Ivory', base: '#d9cebb', foil: '#6e5432', thread: '#927c5b', metal: 'brass', light: true },
  { id: 'carbon', label: 'Carbon', base: '#1a1c1e', foil: '#e8eaed', thread: '#5e646a', metal: 'chrome', kind: 'carbon' },
];
// colours from before themes (1 Dec 2026) land on the nearest leather
const LEGACY = { lime: 'forest', red: 'oxblood', blue: 'navy', gold: 'saddle', purple: 'plum', black: 'noir' };
export const themeOf = id => THEMES.find(t => t.id === (LEGACY[id] || id)) || THEMES[0];

// cover materials from the points shop (shop = the shop item that unlocks it)
export const SHOP_MATERIALS = [
  { id: 'canvas', label: 'Navy Canvas', base: '#22304c', foil: '#e6e9ee', thread: '#d5dae3', metal: 'silver', kind: 'canvas', shop: 'bm_canvas' },
  { id: 'parchment', label: 'Wanted Parchment', base: '#cdb98f', foil: '#4a341c', thread: '#7a6038', metal: 'bronze', kind: 'parchment', light: true, shop: 'bm_parchment' },
  { id: 'goldtrim', label: 'Matte Black, Gold Trim', base: '#141414', foil: '#f3cf6b', thread: '#d9a92f', metal: 'gold', kind: 'matte', trim: '#d9a92f', shop: 'bm_goldtrim' },
  { id: 'scale', label: 'Sea King Scale', base: '#103a4a', foil: '#bfeee6', thread: '#6fc7c0', metal: 'chrome', kind: 'scale', shop: 'bm_scale' },
];
export const MATERIALS = [...THEMES, ...SHOP_MATERIALS];

// each part: its choices, free first. shop = the shop item id that unlocks a choice (none = free).
// `match` (metal, stitch) = whatever the material comes with.
export const PARTS = {
  material: MATERIALS.map(m => ({ id: m.id, label: m.label, shop: m.shop })),
  metal: [
    { id: 'match', label: 'As the cover' },
    { id: 'brass', label: 'Brass' }, { id: 'silver', label: 'Silver' }, { id: 'gunmetal', label: 'Gunmetal' }, { id: 'chrome', label: 'Chrome' },
    { id: 'gold', label: 'Brushed Gold', shop: 'bh_gold' }, { id: 'bronze', label: 'Antique Bronze', shop: 'bh_bronze' },
    { id: 'rose', label: 'Rose Brass', shop: 'bh_rose' }, { id: 'obsidian', label: 'Obsidian', shop: 'bh_obsidian' },
  ],
  stitch: [
    { id: 'match', label: 'Tone on tone' }, { id: 'none', label: 'No stitching' },
    { id: 'gold', label: 'Contrast Gold', color: '#e2b23f', shop: 'bs_gold' }, { id: 'crimson', label: 'Crimson', color: '#c8323c', shop: 'bs_crimson' },
  ],
  backing: [
    { id: 'black', label: 'Matte Black', color: '#141514' }, { id: 'charcoal', label: 'Charcoal Microfibre', color: '#25272a' },
    { id: 'cream', label: 'Archival Cream', color: '#e4dac4', light: true, shop: 'bp_cream' }, { id: 'navy', label: 'Velvet Navy', color: '#141f38', shop: 'bp_navy' },
    { id: 'burgundy', label: 'Deep Burgundy', color: '#3a1218', shop: 'bp_burgundy' }, { id: 'forest', label: 'Forest Microfibre', color: '#142c1e', shop: 'bp_forest' },
  ],
  sleeve: [
    { id: 'clear', label: 'Crystal Clear' }, { id: 'matte', label: 'Matte Anti-Glare' },
    { id: 'gold', label: 'Gold Filigree', shop: 'bv_gold' }, { id: 'holo', label: 'Holo Edge', shop: 'bv_holo' },
  ],
  crest: [
    { id: 'none', label: 'No crest' },
    { id: 'compass', label: 'Compass', icon: 'compass-outline', shop: 'bc_compass' }, { id: 'ship', label: 'Ship', icon: 'boat-outline', shop: 'bc_ship' },
    { id: 'skull', label: 'Skull', icon: 'skull-outline', shop: 'bc_skull' }, { id: 'crown', label: 'Diamond', icon: 'diamond-outline', shop: 'bc_crown' },
  ],
};
export const PART_KEYS = Object.keys(PARTS);
export const PART_NAME = { material: 'Cover material', metal: 'Metal and foil', stitch: 'Stitching', backing: 'Page backing', sleeve: 'Sleeves', crest: 'Cover crest' };
// what a part's first choice is when nothing is saved
const DEFAULT = { metal: 'match', stitch: 'match', backing: 'black', sleeve: 'clear', crest: 'none' };
export const partChoice = (part, id) => (PARTS[part] || []).find(x => x.id === id) || null;

// a binder's saved style, cleaned: only known parts with known choices (anything else is dropped)
export function styleOf(b) {
  const s = b && b.source && typeof b.source.style === 'object' && b.source.style ? b.source.style : {};
  const out = {};
  for (const k of PART_KEYS) if (typeof s[k] === 'string' && partChoice(k, s[k])) out[k] = s[k];
  return out;
}
// the choice in force for one part (saved, else the default; the material's default is the binder's old theme)
export const partOf = (b, part, style = styleOf(b)) => style[part] || (part === 'material' ? themeOf(b && b.color).id : DEFAULT[part]);

// the shop items a style needs that this account doesn't have (unlocks: a Set of shop ids)
export function lockedIn(style, unlocks) {
  const out = [];
  for (const k of PART_KEYS) {
    const c = style && style[k] ? partChoice(k, style[k]) : null;
    if (c && c.shop && !(unlocks && unlocks.has && unlocks.has(c.shop))) out.push({ part: k, id: c.id, shop: c.shop, label: c.label });
  }
  return out;
}
// the same style with every part this account hasn't unlocked taken off (what the database would keep)
export function stripLocked(style, unlocks) {
  const drop = new Set(lockedIn(style, unlocks).map(x => x.part));
  return Object.fromEntries(Object.entries(style || {}).filter(([k]) => !drop.has(k)));
}
// a style with one part changed; a part set back to its default is left out, so the saved object stays small
export function withPart(b, style, part, id) {
  const next = { ...(style || {}) };
  const def = part === 'material' ? null : DEFAULT[part];
  if (id == null || id === def) delete next[part]; else next[part] = id;
  return next;
}

export const COVER_SUB_MAX = 24;
export const coverSub = b => (b && b.source && typeof b.source.sub === 'string' ? b.source.sub.trim().slice(0, COVER_SUB_MAX) : '');
// which pocket shows in the cover's window: the saved one if it's still in the binder, else the first card you have.
// null with none = true means the cover has no window.
export function coverPocket(b, pockets) {
  const want = b && b.source ? b.source.coverCard : null;
  if (want === 'none') return { none: true, pocket: null };
  const have = (pockets || []).filter(p => p && p.have);
  const hit = want ? have.find(p => p.key === want || p.copyOf === want || (p.keys || []).includes(want)) : null;
  return { none: false, pocket: hit || have[0] || null, picked: !!hit };
}

// Everything the drawing code needs, in one object. It has the old theme's fields (id, base, foil, thread, metal,
// kind, light) so code that took a theme still works, plus the new layers.
export function lookOf(b, style = styleOf(b)) {
  const m = MATERIALS.find(x => x.id === style.material) || themeOf(b && b.color);
  const metal = style.metal && style.metal !== 'match' && METALS[style.metal] ? style.metal : m.metal;
  const st = partChoice('stitch', style.stitch) || PARTS.stitch[0];
  const backing = partChoice('backing', style.backing) || PARTS.backing[0];
  const crest = partChoice('crest', style.crest);
  return {
    ...m, metal,
    foil: metal === m.metal ? m.foil : (m.light ? m.foil : FOIL[metal]),
    thread: st.id === 'none' ? null : st.color || m.thread,
    stitch: st.id,
    backing: { id: backing.id, color: backing.color, light: !!backing.light },
    sleeve: (partChoice('sleeve', style.sleeve) || PARTS.sleeve[0]).id,
    crest: crest && crest.id !== 'none' ? crest : null,
    sub: coverSub(b),
  };
}

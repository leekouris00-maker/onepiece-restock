// Which DON!! card is it? TCGplayer gives a set's own DON!! cards the same bare name in every set ("DON!! Card",
// "DON!! Card (Alternate Art)", "… (Gold)"): 26 different cards that all read alike (15 Dec 2026). The app adds the
// set, and who is on the card where that has been checked against the picture, so each one says which it is:
// "DON!! Card (OP18 · Luffy, “Say that you want to live!”) (Alternate Art) (Gold)".
// DON!! cards that already say (Rob Lucci, Gear 5, 2nd Anniversary Tournament…) are left as they are.

// set code | 'alt' or 'std' → who is on it. Only entries checked against the card's picture go here.
const ART = {
  'OP18|alt': 'Luffy, “Say that you want to live!”',
  'OP04|alt': 'Nefeltari Vivi',
  // 19 Dec 2026, from our own pictures of the two plain ones (the gold ones share them). ebay_comps.py keeps the
  // same list (DON_ART): it is how a sold "Gold Maid" is kept off the Nami & Nico Robin card.
  'EB05|std': 'Nami & Nico Robin',
  'EB05|alt': 'Maid café',
};
const SET_WORD = { 'OP-PR': 'Promo', 'OP-DD': 'Demo Deck' };
const BARE = /^DON!! Card((?: \((?:Alternate Art|Gold)\))*)$/;

// name as TCGplayer has it + the card's set → the name the app shows (unchanged unless it's one of the bare ones)
export function donName(n, set) {
  const m = BARE.exec(String(n || ''));
  if (!m || !set || !set.code) return n;
  const code = String(set.code).replace(/^(OP|EB|ST|PRB)-(\d)/, '$1$2');           // "ST-10" → "ST10", like card numbers
  const who = ART[code.split(' ')[0] + '|' + (/Alternate Art/.test(m[1]) ? 'alt' : 'std')];
  return `DON!! Card (${[SET_WORD[set.code] || code, who].filter(Boolean).join(' · ')})${m[1]}`;
}

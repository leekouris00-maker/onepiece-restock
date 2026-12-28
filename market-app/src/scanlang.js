// Which language the scanner reads (28 Dec 2026). English and Japanese copies carry the same card number, so the
// number alone can't say which one is in your hand: the scanner looks it up among the versions of ONE language, and
// everything after that (pictures, prices, the picture check, what is saved) follows from the card it finds there.
// Before this only English versions were ever looked up, so a Japanese card came up with the English picture.
export const LANGS = [['EN', 'English'], ['JP', 'Japanese']];
export const langName = l => (l === 'JP' ? 'Japanese' : 'English');
export const otherLang = l => (l === 'JP' ? 'EN' : 'JP');

// the language of a copy of this card: Japanese cards are their own cards ('j:…'), your own cards say theirs
export const langOf = x => (x && (x.jp || (x.mine && x.lang === 'JP')) ? 'JP' : 'EN');

// card number -> versions in that language. English: every TCGplayer card and all of your own cards, as before.
// Japanese: every Japanese card, and your own cards marked Japanese.
export function numbersIn(lang, byNum, jpByNum, custom = []) {
  if (lang !== 'JP') return byNum;
  const mine = custom.filter(x => langOf(x) === 'JP' && x.num);
  if (!mine.length) return jpByNum;
  const m = new Map(jpByNum);
  for (const x of mine) { const n = String(x.num).toUpperCase(); m.set(n, [...(m.get(n) || []), x]); }
  return m;
}

// The same card in the wanted language, when it is known for sure which one that is: the regular print and exact
// matches only (eg 0). A parallel paired up by price order (eg 2) could be a different picture, so it is not swapped.
export function inLang(x, lang, jpOf, card) {
  if (!x || x.mine || langOf(x) === lang) return x;
  const to = lang === 'JP' ? jpOf(x) : x.en && x.eg === 0 ? card(x.en) : null;
  return to || x;
}

// Names are printed in Japanese on Japanese cards and the reader reads Latin letters only, so whatever it makes of
// the name line is noise: only the numbers count there.
export const readsNames = lang => lang !== 'JP';

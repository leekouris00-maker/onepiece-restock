// Hand-added cards ('t:x-…', extra_cards.json): cards TCGplayer and Bandai's card list don't have yet (the Nike cards,
// a brand-new promo such as P-163). market_catalog.py gives their rows three fields after the price history: language,
// the official card that has since replaced them ('t:123' / 'j:P-163', '' while there is none) and their card number
// (the row's own number field stays empty, so the by-number jobs on the server leave them alone).
export const extraCard = (id, g, num, n, r, t, lang, now, xnum) => ({
  k: 't:' + id, g, num: xnum || num || '', n, r, t, m: null, l: null, h: [], x: true, lang: lang || 'EN', ...(now ? { gone: now } : {}),
});
// A retired one (gone) leaves every list (search, sets, promos, scanner): the official card is there instead. It stays
// findable by its key, so something saved under it keeps its name and picture.
export const listed = all => all.filter(x => !x.gone);
// …and is valued and opened as the official card. byKey: every card by key (cat.byKey).
export const current = (c, byKey) => (c && c.gone && byKey && byKey[c.gone]) || c;
// A Japanese hand-added copy is not "an English print": deck prices and meta movers pass over it.
export const jpHand = x => !!(x && x.x && x.lang === 'JP');

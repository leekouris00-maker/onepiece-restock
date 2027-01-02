// Deal Checker (16 Dec 2026): reads one listing and says Good buy / Fair / Overpriced / Can't tell. Pro only.
// No React in here. The rules are NOT written in this file: deal_check.json (deal_check_data.py) carries the deals
// feed's own patterns and numbers plus a table of every card's value, and this file applies them.
// tests/test_deal_check.py checks readTitle() against the Python on every title in the feed.

const cache = new WeakMap();
function compiled(rules) {
  let c = cache.get(rules);
  if (!c) {
    const rx = (p, extra = '') => new RegExp(p[0], (p[1] || '') + extra);
    const L = rules.lang;
    c = {
      num: rx(rules.num, 'g'),
      tags: rules.tags.map(([t, p]) => [t, new RegExp(p, 'g')]),
      printings: rules.printings.map(([t, p]) => [t, new RegExp(p, 'g')]),
      promo: rx(rules.promo), red: rx(rules.red), gradeNum: rx(rules.grade_num), bundle: rx(rules.bundle), cardOnly: rx(rules.card_only),
      chase: rx(rules.chase, 'g'), reprint: rx(rules.reprint),
      junk: rules.junk.map(p => rx(p)), half: rx(rules.half, 'g'),
      kana: rx(L.kana), kanji: rx(L.kanji), hangul: rx(L.hangul), ja: rx(L.ja), en: rx(L.en), other: rx(L.other), jaOnly: rx(L.ja_only), enAnniv: rx(L.en_anniv),
      asia: new Set(L.asia), implyAa: new Set(rules.imply_aa),
    };
    cache.set(rules, c);
  }
  return c;
}
// the three ways the Python flattens a title (deal_finder._plain, top_pick.plain, ebay_watch._norm)
const plainDf = s => ' ' + String(s || '').toLowerCase().replace(/-/g, ' ').replace(/[^a-z0-9/]+/g, ' ').trim() + ' ';
const plainTp = s => ' ' + String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() + ' ';
const norm = (s, c) => ' ' + String(s || '').toLowerCase().replace(c.half, '$1h5').replace(/[^a-z0-9]+/g, ' ').trim() + ' ';

export function cardNumbers(title, rules) {
  const c = compiled(rules), out = new Set();
  for (const m of String(title || '').matchAll(c.num)) {
    if (m[5]) out.add(`${m[5].toUpperCase()}${m[6]}-${m[7]}`);
    else if (m[3]) out.add(`P-${m[4]}`);
    else out.add(`${m[1].toUpperCase()}${m[2]}-${m[4]}`);
  }
  return [...out].sort();
}
function eat(text, list) {
  let t = text; const found = new Set();
  for (const [tag, rx] of list) {
    rx.lastIndex = 0;
    if (rx.test(t)) { found.add(tag); rx.lastIndex = 0; t = t.replace(rx, ' '); }
  }
  return [found, t];
}
export function tagsOf(text, rules) {
  const c = compiled(rules);
  const [found] = eat(plainDf(text), c.tags);
  if ([...found].some(t => c.implyAa.has(t))) found.delete('aa');
  return [...found].sort();
}
export function printingTags(title, num, rules) {
  const c = compiled(rules);
  const [found, t] = eat(plainDf(title), c.printings);
  const n = String(num || '').toUpperCase();
  if (n.startsWith('PRB')) found.delete('reprint');
  if (!found.size && c.promo.test(t) && !n.startsWith('P-')) found.add('promo');
  return [...found].sort();
}
export function language(title, country, aspects, rules) {
  const c = compiled(rules);
  let lang = null;
  for (const a of aspects || []) if (['language', 'card language'].includes(String(a.name || '').trim().toLowerCase())) lang = String(a.value || '').trim().toLowerCase();
  const t = plainDf(title), raw = String(title || '');
  const saidJa = !!(c.ja.test(t) || c.kana.test(raw) || c.jaOnly.test(t)) && !c.enAnniv.test(t);
  const saidEn = c.en.test(t) || c.enAnniv.test(t);
  const other = !!(c.other.test(t) || c.hangul.test(raw) || (c.kanji.test(raw) && !c.kana.test(raw)));
  const byTitle = other || (saidJa && saidEn) ? null : saidJa ? 'ja' : saidEn ? 'en' : null;
  if (lang) {
    const field = lang.includes('japan') ? 'ja' : lang.includes('english') ? 'en' : 'other';
    if (field === 'other' || (byTitle && byTitle !== field)) return [null, "language field disagrees or isn't English/Japanese"];
    return [field, 'ebay'];
  }
  if (other || (saidJa && saidEn)) return [null, 'other language or both'];
  if (byTitle) return [byTitle, 'title'];
  const cc = String(country || '').toUpperCase();
  if (cc === 'JP') return ['ja', 'seller'];
  if (c.asia.has(cc)) return [null, 'seller in Asia, language not stated'];
  return ['en', 'guess'];
}
// The first word in the title that means it isn't one clean, raw, real card (top_pick.red_flag), or null
export function redFlag(title, rules) {
  const c = compiled(rules), t = plainTp(title);
  const m = c.red.exec(t) || c.gradeNum.exec(t);
  if (m) return m[0].trim();
  const b = c.bundle.exec(t);
  if (b && !c.cardOnly.test(t)) return b[0].trim() + ' (comes with it)';
  return null;
}
export function isJunk(title, rules) {
  const c = compiled(rules), t = plainDf(title);
  if (c.junk.some(rx => rx.test(t))) return true;
  const n = norm(title, c);
  return rules.skip_all.some(w => { const p = norm(w, c); return p.length > 2 && n.includes(p); });
}
function chaseWords(s, c) {
  const out = new Set(); c.chase.lastIndex = 0;
  for (const m of plainTp(s).matchAll(c.chase)) out.add(m[1]);
  if (out.has('special')) { out.delete('special'); out.add('sp'); }
  return out;
}
export function chaseFlag(title, refName, rules) {
  const c = compiled(rules), have = chaseWords(refName, c), said = chaseWords(title, c);
  for (const w of [...said].sort()) if (!have.has(w)) return w;
  for (const w of [...have].sort()) if (!said.has(w)) return w;
  return null;
}
export function reprintFlag(title, refName, num, rules) {
  const c = compiled(rules), t = c.reprint.test(plainTp(title)), r = c.reprint.test(plainTp(refName));
  if (String(num || '').toUpperCase().startsWith('PRB')) return null;
  if (t && !r) return 'reprint (PRB / The Best) valued as the original';
  if (r && !t) return 'original printing valued as the PRB reprint';
  return null;
}
// One title, read the way the deals feed reads it (deal_check_data.read_title)
export function readTitle(title, rules, country = '', aspects = null, refName) {
  const nums = cardNumbers(title, rules), num = nums.length === 1 ? nums[0] : '';
  const [lang, by] = language(title, country, aspects, rules);
  const out = { nums, tags: tagsOf(title, rules), ptags: printingTags(title, num, rules), lang, by, red: redFlag(title, rules), junk: isJunk(title, rules) };
  if (refName !== undefined) { out.chase = chaseFlag(title, refName, rules); out.reprint = reprintFlag(title, refName, num, rules); }
  return out;
}

// ---------- what was pasted ----------
// { item: eBay item number } for an eBay link or a bare item number, else { text, price? } for anything else
export function parseInput(input) {
  const s = String(input || '').trim();
  if (!s) return null;
  const link = s.match(/ebay\.[a-z.]+\/(?:itm|p)\/(?:[^/?#\s]+\/)?(\d{9,14})\b/i) || s.match(/[?&](?:item|itm|iid)=(\d{9,14})\b/i);
  if (link) return { item: link[1] };
  if (/^\d{11,13}$/.test(s)) return { item: s };
  // the eBay app's Share button: a short link with no item number in it (ebay.io/m/…, ebay.us/m/…). The server follows it.
  const short = s.match(/https?:\/\/(?:www\.)?ebay\.(?:io|us)\/[^\s]+/i);
  if (short) return { link: short[0] };
  if (/\bebay\.[a-z.]+\//i.test(s) && !/\s/.test(s)) return { shortLink: true };
  const m = s.match(/(?:a\$|au\$|aud\s?\$?|\$)\s?(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)/i);
  return { text: s, price: m ? Number(m[1].replace(/,/g, '')) : null };
}
const r2 = v => Math.round(v * 100) / 100;
// Delivered to Australia: card + postage + the 10% GST eBay adds on anything posted from overseas (ebay_watch.cost)
export function landed(price, post, overseas, rules) {
  const p = Number(price) || 0, guess = post == null;
  const gst = overseas ? r2((p + (guess ? 0 : Number(post))) * rules.gst) : 0;
  return { price: p, post: guess ? null : Number(post), gst, postGuess: guess, total: r2(p + (guess ? rules.post_guess : Number(post)) + gst) };
}
// eBay's answer (the check-deal function sends it trimmed) -> a listing
export function fromEbay(e, rules) {
  const country = String(e.country || '').toUpperCase();
  return { src: 'ebay', id: String(e.id || ''), title: String(e.title || '').replace(/[[\]]/g, '').trim(), url: e.url || null, image: e.image || null,
    country, where: rules.countries[country] || country, aspects: e.aspects || [], offers: !!e.offers,
    seller: e.seller || null, sellerId: e.sellerId || null, ended: !!e.ended, auction: !!e.auction, group: !!e.group, currency: e.currency || 'AUD',
    ...landed(e.price, e.post, !!country && country !== 'AU', rules) };
}
export const fromText = (title, price, post, overseas, rules) => ({ src: 'text', title: String(title || '').trim(), country: '', aspects: [], seller: null, ...landed(price, post, overseas, rules) });

const trusted = (seller, rules) => !!seller && Number(seller[0] || 0) >= rules.trusted[0] && Number(seller[1] || 0) >= rules.trusted[1];
const median = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
// top_pick.going_price: what established sellers ask for the same card now
function goingPrice(others, total) {
  if (others.length >= 2) return median(others.slice(0, 3));
  if (others.length && others[0] < total) return others[0];
  return null;
}
export const keyOf = (lang, num, tags) => `${lang}|${String(num || '').toUpperCase()}|${[...tags].sort().join(',')}`;
export const VERSION_NAMES = { aa: 'Alt art / parallel', saa: 'Super alt art', red_saa: 'Red super alt art', manga: 'Manga', wanted: 'Wanted poster', treasure: 'Treasure rare', textured: 'Textured',
  full_art: 'Full art', sp: 'SP', winner: 'Winner', finalist: 'Finalist', serial: 'Serial numbered', anniversary: 'Anniversary', prerelease: 'Pre-release', box_topper: 'Box topper',
  pirate_foil: 'Pirate foil', festa: 'Jump Festa', jump: 'Jump promo', magazine: 'Magazine promo', storage_box: 'Storage box', seven_eleven: '7-Eleven', pcc: 'Premium Card Collection',
  event: 'Event pack', tournament: 'Tournament prize', judge: 'Judge', mini_case: 'Mini case', gift: 'Gift collection', illustration: 'Illustration box', film: 'Film promo', tin: 'Tin / double pack',
  reprint: 'PRB reprint', promo: 'Promo' };
export const versionWords = tags => (tags.length ? tags.map(t => VERSION_NAMES[t] || t.replace(/_/g, ' ')).join(' · ') : 'Regular');

// Which printing a row stands for (16 Dec 2026). Nearly half the rows are shared by several products with the same
// number and version words (the set printing, deck reprints, gift collections, reprints with new art). all[0] is the
// number's own set printing (deal_check_data.py). A listing that names another product ("Luffy Deck", "PRB01") gets
// that one; the member can also pick (opts.k). Returns { all: [[k, name, market, sold, set]], at, how }.
const GENERIC = new Set(['alternate', 'art', 'parallel', 'sp', 'manga', 'the', 'of', 'version', 'english', 'japanese', 'card', 'cards', 'set', 'and', 'vol']);
const words = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
export function pickVersion(title, row, k, num, how) {
  // 20 Dec 2026: a Japanese row whose words fit several printings has no card of its own (row[0] is null): the
  // printings in row[5] are the whole choice, each with only its own photo-proven sales (deal_check_data.py)
  const all = row[0] == null && row[5] && row[5].length ? row[5] : [[row[0], row[1], row[2], row[3], row[6] || ''], ...(row[5] || [])];
  if (all.length === 1) return { all, at: 0, how: 'only' };
  if (k) { const i = all.findIndex(a => a[0] === k); if (i >= 0) return { all, at: i, how: how || 'you' }; }
  const tw = new Set(words(title)), flat = words(title).join(''), home = String(num || '').split('-')[0].toLowerCase();
  const named = [];
  all.forEach((a, i) => {
    const inBrackets = (String(a[1]).match(/\(([^)]*)\)/g) || []).flatMap(words).filter(w => !GENERIC.has(w) && !/^\d+$/.test(w) && !/^[a-z]{1,3}\d{2}$/.test(w));
    const code = (String(a[4]).match(/^[A-Za-z]+-?\d+/) || [''])[0].replace(/-/g, '').toLowerCase();
    if ((inBrackets.length && inBrackets.every(w => tw.has(w))) || (code && code !== home && flat.includes(code))) named.push(i);
  });
  return named.length === 1 ? { all, at: named[0], how: 'title' } : { all, at: 0, how: 'home' };
}

// The verdict. listing: fromEbay() / fromText(). opts.lang: 'en' | 'ja' picked by the member (a pasted title often
// doesn't say). Returns { v: 'good' | 'fair' | 'over' | 'cant' | 'nocard', sure, ... } with every number it used.
export function verdict(listing, data, opts = {}) {
  const rules = data.rules;
  const read = readTitle(listing.title, rules, listing.country, listing.aspects);
  // 20 Dec 2026: postage the member typed for an eBay listing that doesn't show it (opts.post). The delivered price is
  // worked out again with it (GST included for an overseas seller) and the verdict says where the postage came from.
  if (opts.post != null && listing.postGuess && Number.isFinite(Number(opts.post)) && Number(opts.post) >= 0) {
    const overseas = !!listing.country && listing.country !== 'AU';
    listing = { ...listing, ...landed(listing.price, Number(opts.post), overseas, rules), postBy: 'you' };
  }
  const out = { v: 'cant', sure: false, read, total: listing.total, listing, flags: [], notes: [], card: null, sold: null, asking: null, market: null, worth: null, worthFrom: null, pct: null, diff: null, offer: null };
  if (read.nums.length !== 1) return { ...out, v: 'nocard', why: read.nums.length ? 'more than one card number' : 'no card number' };
  const num = read.nums[0];
  const [titleLanguage, titleSource] = language(listing.title, '', [], rules);
  // (20 Dec 2026: the member can settle it with one tap, opts.lang; the verdict then says the language was picked)
  if (!opts.lang && listing.src === 'ebay' && (!titleLanguage || !read.lang ||
      (titleSource === 'title' && titleLanguage !== read.lang))) {
    out.why = 'conflict';
    out.askLang = true;
    out.notes.push('The listing’s title and details don’t agree on the language, or don’t say it. Look at the card in the photos and pick English or Japanese.');
    return { ...out, num };
  }
  let lang = opts.lang || read.lang, by = opts.lang ? 'you' : read.by;
  if (!lang || by === 'guess' || by === 'seller') { out.why = 'language'; out.notes.push('The language isn’t clear from the listing: pick English or Japanese.'); return { ...out, num }; }
  const tags = [...new Set([...read.tags, ...read.ptags])].sort();
  const key = keyOf(lang, num, tags);
  let row = data.cards[key] || null, marketOnly = false;
  if (!row && lang === 'en' && read.ptags.length) {
    // printing words we have no row for ("PRB01", "promo"): a product of the plain row that the title names is that card
    const base = data.cards[keyOf('en', num, read.tags)] || null, v = base && pickVersion(listing.title, base, opts.k, num, opts.how);
    if (v && v.how !== 'home' && v.how !== 'only') row = base; else { row = base; marketOnly = !!row; }
  }
  if (row && !marketOnly) {
    const v = pickVersion(listing.title, row, opts.k, num, opts.how), a = v.all[v.at];
    out.versions = v.all.map(x => ({ k: x[0], name: x[1], market: x[2], set: x[4] }));
    out.picked = { k: a[0], how: v.how, set: a[4] };
    row = [a[0], a[1], a[2], a[3], v.all.length === 1 ? row[4] : null];
  }
  out.card = { num, lang, by, tags, key, k: row ? row[0] : null, name: row ? row[1] : '', known: !!row && !marketOnly };
  // not one clean, raw card: our prices are for raw single cards, so there is nothing to compare it with
  if (read.red || read.junk) {
    out.flags.push(read.red ? `The title says “${read.red}”` : 'The title reads like a lot, a graded card, a damaged card or not a real card');
    out.why = 'flag';
    out.notes.push('Our prices are for one raw, undamaged card, so this listing can’t be compared with them.');
    return out;
  }
  if (!Number.isFinite(listing.total) || listing.total <= 0 || listing.postGuess || listing.ended || listing.group ||
      listing.auction || (listing.src === 'ebay' && (!listing.country || listing.currency !== 'AUD'))) {
    out.why = 'delivery';
    // postage is the only thing missing: the member can type it (app/check.jsx), and nothing else is assumed
    out.needPost = !!listing.postGuess && Number.isFinite(listing.total) && listing.total > 0 && !listing.ended && !listing.group && !listing.auction
      && !(listing.src === 'ebay' && (!listing.country || listing.currency !== 'AUD'));
    out.notes.push(out.needPost ? 'This listing doesn’t show postage to Australia. Enter the postage from the listing to finish the check.'
      : 'Check that the listing is active and has one fixed price with known postage to Australia.');
    return out;
  }
  if (row && lang === 'en' && !marketOnly && out.picked?.how !== 'home') {
    // a printing chosen by its set ("PRB01") or by the member is already the reprint: only the automatic pick is checked
    const auto = !out.picked || out.picked.how === 'only';
    const cf = chaseFlag(listing.title, row[1], rules), rf = auto ? reprintFlag(listing.title, row[1], num, rules) : null;
    if (cf || rf) { out.card.known = false; out.why = 'version'; out.notes.push(cf ? `“${cf}” is in one of the title and ${row[1]} but not the other: this looks like a different version of the card.` : `Looks like a different printing (${rf}).`); return out; }
  }
  // 16 Dec 2026: picture matching (src/artmatch.js, run by the page). opts.photo = { ok: true, shared } when the
  // listing's photo shows this card; { other: 'name of the version it shows' } when it shows a different version
  // than the title says: then the price isn't judged at all, because it would be judged against the wrong card.
  if (opts.photo && opts.photo.ok) out.photo = { ok: true, shared: opts.photo.shared || 0 };
  if (opts.photo && opts.photo.other) {
    out.photo = { ok: false, other: opts.photo.other };
    out.card.known = !!row && !marketOnly; out.why = 'photo';
    out.flags.push(`The photo shows ${opts.photo.other}, not the card the title describes`);
    out.notes.push('The price can’t be judged until it’s clear which card this is. Open the listing and look at the photos.');
    return out;
  }
  if (row && !marketOnly && (out.picked?.how === 'home' || !out.card.k ||
      (opts.k && out.card.k !== opts.k) || (opts.photo?.uncertain && !opts.k))) {
    out.why = 'ambiguous';
    out.card.known = false;
    out.card.k = null;
    out.card.name = '';
    out.picked = { how: 'unresolved' };
    // one: the row's single printing, which the member can confirm (app/check.jsx). none: a row with no card of its
    // own (several printings share these words and their sales can't be told apart), so there is nothing to confirm.
    const one = out.versions?.length === 1 && out.versions[0].k ? out.versions[0].k : null;
    out.confirm = one;
    out.notes.push(out.versions?.length > 1 ? 'Choose the printing that matches your listing.'
      : one ? 'We could not confirm this printing from the photo. If our picture is the card in the listing, confirm it to see the price check.'
      : 'Several printings of this card share these words and their sales can’t be told apart yet, so no price comparison has been made.');
    return out;
  }
  if (row && !marketOnly && data.printingSchema !== 2 && (lang === 'ja' || out.versions?.length > 1)) {
    out.why = 'stale';
    out.notes.push('This price list predates printing checks. Refresh after the next price update.');
    return out;
  }
  if (!row) { out.why = 'unknown'; out.notes.push('We don’t have prices for this exact version yet.'); }
  // the seller (eBay only)
  if (listing.seller) {
    out.seller = { pct: Number(listing.seller[0] || 0), n: Number(listing.seller[1] || 0), ok: trusted(listing.seller, rules) };
    if (!out.seller.ok) out.flags.push(`Seller has ${out.seller.pct}% positive from ${out.seller.n.toLocaleString('en-AU')} ratings (we look for ${rules.trusted[0]}%+ from ${rules.trusted[1]}+)`);
  }
  if (listing.postGuess) out.flags.push(`Postage isn’t shown: A$${rules.post_guess} assumed`);
  if (listing.postBy === 'you') out.notes.push('Postage entered by you: check it against the listing.');
  if (by === 'guess') out.flags.push('The listing doesn’t say the language: English assumed');
  if (listing.ended) out.flags.push('This listing has ended');
  if (!row) return out;
  out.market = marketOnly || row[2] == null ? (marketOnly ? row[2] : null) : row[2];
  if (marketOnly) { out.why = 'printing'; out.notes.push(`We only have the regular printing’s price for this card, not this one (${versionWords(read.ptags)}).`); return out; }
  return judge(out, row, listing, rules, by, data.trust);
}
// The price step: the delivered price against what the item sells for. out: the result so far, row: [k, name, market,
// sold, asking]. Shared by verdict() (a listing read from its title) and verdictPicked() (an item picked from our
// catalogue), so both are judged by the same lines and the same numbers from deal_check.json.
// trust (2 Jan 2027, deal_check_data.shaky): cards whose sales can't carry a firm "good price". 2 = they contradict each
// other or every price guide: no verdict. 1 = low confidence: a good price is never a sure one, and it says why.
function judge(out, row, listing, rules, by, trust) {
  const what = out.card && out.card.sealed ? 'product' : 'card';
  const total = listing.total;
  const me = String(listing.sellerId || '').toLowerCase();
  const others = (row[4] || []).filter(o => o[2] !== listing.id && (!me || o[1] !== me)).map(o => o[0]).sort((a, b) => a - b);
  if (others.length) out.asking = { n: others.length, low: others[0], list: others.slice(0, 3) };
  const going = goingPrice(others, total);
  let sold = row[3] ? { median: row[3][0], n: row[3][1], p25: row[3][2], p75: row[3][3] } : null;
  if (sold && (!Number.isFinite(sold.median) || sold.median <= 0 || !(sold.n >= rules.min_sold))) sold = null;
  if (sold && sold.p25 && sold.p75 && sold.p75 > rules.spread * sold.p25) {
    out.notes.push(`Recent sales range from about A$${Math.round(sold.p25)} to A$${Math.round(sold.p75)}: too wide to be one version, so they aren’t used.`);
    out.soldMixed = sold; sold = null;
  }
  out.sold = sold;
  if (!sold) {
    // Asking prices alone cannot establish value.
    out.why = out.why || 'nosales';
    out.notes.push(`Fewer than ${rules.min_sold} recent eBay sales of this exact ${what}, so there’s no sold price to judge it on.`);
    // asking prices are shown for information only: what sellers hope for is not what the card sells for
    if (out.asking) { out.askingOnly = true; out.notes.push('The asking prices above are what other sellers want right now. They are not a market value and no saving is worked out from them.'); }
    return out;
  }
  // worth = the lower of what it sells for and what established sellers ask right now (top_pick.solid)
  out.worth = going != null && going < sold.median ? going : sold.median;
  out.worthFrom = out.worth === sold.median ? 'sold' : 'going';
  out.pct = r2((out.worth - total) / out.worth * 100);
  out.diff = r2(out.worth - total);
  if (out.pct >= rules.max_pct) {
    out.why = 'cheap';
    out.flags.push(what === 'product' ? `${Math.round(out.pct)}% under what it sells for: that far under is usually opened, resealed, another language or a different product`
      : `${Math.round(out.pct)}% under what it sells for: that far under is usually a fake, a proxy, a damaged card or another version`);
    return out;
  }
  if (others.length && others[0] < rules.much_less * total) out.notes.push(`An established seller has the same card for A$${others[0].toFixed(2)} delivered.`);
  if (out.pct <= -rules.over_pct) out.v = 'over';
  else if (out.pct >= rules.good_pct) { out.v = 'good'; out.sure = !out.flags.length && listing.src === 'ebay' && (by === 'ebay' || by === 'title') && listing.postBy !== 'you'; }
  else out.v = 'fair';
  const weak = out.v === 'good' && out.card && !out.card.sealed ? (trust || {})[row[0]] : 0;
  if (weak === 2) {
    out.v = 'cant'; out.sure = false; out.why = 'shaky';
    out.notes.push('It’s under what recent sales say, but those sales are too far apart, or too far from every price guide, to call this a good price.');
    return out;
  }
  if (weak) { out.sure = false; out.notes.push('Low confidence: this card has few recent sales, or they vary a lot, so what it’s worth is a rough figure.'); }
  // an offer that would make it a good buy (only where the listing takes offers and it isn't one already)
  if (listing.offers && out.v !== 'good') {
    const target = out.worth * (1 - rules.offer_pct / 100);
    const overseas = !!listing.country && listing.country !== 'AU';
    const card = r2(target / (overseas ? 1 + rules.gst : 1) - (listing.post || 0));
    if (card > 0 && card < listing.price) { out.offer = Math.floor(card); out.offerPct = rules.offer_pct; }
  }
  return out;
}

// ---------- an item picked from our catalogue (1 Jan 2027) ----------
// Lee: "you can just fill out what the item is, then the price you found it at and our database tells you whether
// it's a reasonable price ... It should also include boxes. Any sealed products". No title to read: the member picks
// the exact card (English or Japanese) or sealed product, so there is no language or printing to guess.
const byKey = new WeakMap();
// app key -> [k, name, market, sold, asking, tableKey]. A card can sit under several title keys (a Japanese parallel
// is also the row for the bare word "parallel"): the row with a sold price wins. A printing that only rides along on
// another row (row[5]) has its own sold price but no asking prices (those belong to the words, not to one printing).
function indexOf(data) {
  let ix = byKey.get(data);
  if (!ix) {
    ix = new Map();
    const put = (k, row) => { if (k && (!ix.has(k) || (!ix.get(k)[3] && row[3]))) ix.set(k, row); };
    for (const [key, row] of Object.entries(data.cards || {})) {
      const shared = !!(row[5] && row[5].length);
      if (row[0]) put(row[0], [row[0], row[1], row[2], row[3], shared ? null : row[4], key]);
      for (const a of row[5] || []) put(a[0], [a[0], a[1], a[2], a[3], null, key]);
    }
    byKey.set(data, ix);
  }
  return ix;
}
export const SEALED_KINDS = { box: 'Booster box', pack: 'Booster pack', sleeved: 'Sleeved pack', double: 'Double pack', deck: 'Starter deck', display: 'Display', case: 'Case', other: 'Sealed product' };
// the listing for a picked item: what you would pay, delivered
export const fromPick = (pick, price, post, overseas, rules) => ({ src: 'pick', title: String(pick?.name || '').trim(), country: '', aspects: [], seller: null, ...landed(price, post, overseas, rules) });
// pick: { k: app key ('t:123' / 'j:OP05-119_p1'), name, num, lang: 'en' | 'ja', sealed: bool, sub: version / set line,
//         market: the app's own price for it in A$ (shown when the table has none; never used for the verdict) }
export function verdictPicked(pick, listing, data) {
  const rules = data.rules, sealed = !!pick.sealed;
  const out = { v: 'cant', sure: false, read: null, total: listing.total, listing, flags: [], notes: [], card: null, sold: null, asking: null, market: null, worth: null, worthFrom: null, pct: null, diff: null, offer: null };
  const srow = sealed ? (data.sealed || {})[pick.k] || null : null;
  const crow = sealed ? null : indexOf(data).get(pick.k) || null;
  const row = srow ? [srow[0], srow[1], srow[2], srow[3], null] : crow ? crow.slice(0, 5) : null;
  out.card = { picked: true, sealed, kind: srow ? srow[4] : null, num: pick.num || '', lang: pick.lang || 'en', by: 'you', tags: [], sub: pick.sub || '',
    key: sealed ? `sealed|${String(pick.name || '').replace(/\|/g, ' ')}|` : crow ? crow[5] : `${pick.lang || 'en'}|${String(pick.num || '').toUpperCase()}|`,
    k: pick.k, name: (row && row[1]) || pick.name || '', known: true };
  out.picked = { k: pick.k, how: 'you', set: sealed && srow ? srow[5] : '' };
  if (!Number.isFinite(listing.total) || listing.total <= 0) { out.why = 'delivery'; out.notes.push('Add the price you’d pay.'); return out; }
  if (sealed) out.notes.push('Judged as one factory-sealed English copy. Opened, damaged or Japanese product sells for different money.');
  else out.notes.push('Judged as one raw, undamaged copy of the card you picked. A graded or damaged copy sells for different money.');
  if (!row) {
    out.why = 'unknown';
    out.market = Number.isFinite(pick.market) && pick.market > 0 ? pick.market : null;
    out.notes.push(sealed && !data.sealed ? 'The price list doesn’t cover sealed products yet. It will after the next price update.' : `We don’t have checked sales for this exact ${sealed ? 'product' : 'card'} yet.`);
    return out;
  }
  out.market = row[2] != null ? row[2] : Number.isFinite(pick.market) && pick.market > 0 ? pick.market : null;
  return judge(out, row, listing, rules, 'you', data.trust);
}

export const VERDICTS = {
  good: ['Good buy', 'Good price'], fair: ['Fair', 'Fair'], over: ['Overpriced', 'Overpriced'], cant: ['Can’t tell', 'Can’t tell'], nocard: ['Which card?', 'Which card?'],
};
export const verdictWord = r => VERDICTS[r.v][r.sure ? 0 : 1];

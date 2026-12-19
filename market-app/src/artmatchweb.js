// Picture matching in the browser (16 Dec 2026; 17 Dec: full-size pictures, up to 24 candidates): gets the pictures as pixels and runs src/artmatch.js on them.
// Used by the Deal Checker (the listing's photo against every printing of its number) and the scanner (the camera
// frame against every version of the number just read). Website only: the iPhone app has no canvas to read pixels with.
import { ownImage, tcgImage, jpImage } from './data';
import { MATCH, matchNumber, matchPhoto, photoSide, prepareRef, preparePhoto, refSide, tellApart } from './artmatch';

export const canMatch = () => typeof document !== 'undefined' && typeof document.createElement === 'function' && typeof Image !== 'undefined';
// candidates compared at once. 17 Dec 2026: was 10, which left the cheapest printings (the list is dearest first)
// out of the comparison for a number with many versions: Nami OP01-016 has 12 English ones alone
export const MAX_CARDS = 24;

// through the picture resizer the app already uses for Japanese pictures: it sends the headers a canvas needs
const resized = (url, w) => `https://wsrv.nl/?url=${encodeURIComponent(String(url).replace(/^https?:\/\//, ''))}&w=${w}&output=jpg&q=85`;
// where a card's own picture can be read from, best first
export const cardPictures = k => (!k ? [] : [ownImage(k, true), k.startsWith('t:') ? resized(`tcgplayer-cdn.tcgplayer.com/product/${k.slice(2)}_400w.jpg`, 400) : null,
  k.startsWith('j:') ? jpImage(k, 400) : null, k.startsWith('j:') ? jpImage(k, 400, true) : null, tcgImage(k, 400)].filter(Boolean));
export const listingPictures = url => (url ? [resized(String(url).replace(/s-l\d+\./, 's-l1600.'), photoSide), resized(url, photoSide), url] : []);

const breathe = () => new Promise(r => setTimeout(r, 0));          // let the page draw between the heavy steps
function pixelsOf(source, side) {
  const sw = source.naturalWidth || source.videoWidth || source.width, sh = source.naturalHeight || source.videoHeight || source.height;
  if (!sw || !sh) throw new Error('empty picture');
  const s = Math.min(1, side / Math.max(sw, sh)), w = Math.max(48, Math.round(sw * s)), h = Math.max(48, Math.round(sh * s));
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high'; ctx.drawImage(source, 0, 0, w, h);
  return { w, h, rgba: ctx.getImageData(0, 0, w, h).data };      // throws when the picture's host forbids reading it
}
const loadImage = url => new Promise((resolve, reject) => {
  const im = new Image(); im.crossOrigin = 'anonymous'; im.decoding = 'async';
  const t = setTimeout(() => reject(new Error('timed out')), 12000);
  im.onload = () => { clearTimeout(t); resolve(im); }; im.onerror = () => { clearTimeout(t); reject(new Error('no picture')); };
  im.src = url;
});
async function firstReadable(urls, side) {
  for (const u of urls) { try { return pixelsOf(await loadImage(u), side); } catch { /* next address */ } }
  return null;
}

// Pictures are kept at full size (about 1 MB each as pixels), so only the latest few numbers' worth are held;
// the browser still has the files themselves, so an older one comes back without a download
const refCache = new Map(), apartCache = new Map(), KEEP = 36;
async function refOf(k) {
  if (refCache.has(k)) { const hit = refCache.get(k); refCache.delete(k); refCache.set(k, hit); return hit; }
  refCache.set(k, (async () => { const p = await firstReadable(cardPictures(k), refSide); return p ? prepareRef(k, p.rgba, p.w, p.h) : null; })());
  while (refCache.size > KEEP) refCache.delete(refCache.keys().next().value);
  const pending = refCache.get(k);
  try {
    const ref = await pending;
    if (!ref && refCache.get(k) === pending) refCache.delete(k);
    return ref;
  } catch (error) {
    if (refCache.get(k) === pending) refCache.delete(k);
    throw error;
  }
}
const keysOf = cards => [...new Set((cards || []).map(c => (typeof c === 'string' ? c : c && c.k)).filter(k => k && /^[tj]:/.test(k)))].slice(0, MAX_CARDS);
async function shotOf(photo) {
  const px = photo.url ? await firstReadable(listingPictures(photo.url), photoSide) : pixelsOf(photo.canvas || photo.image, photoSide);
  if (!px) return null;
  await breathe();
  return preparePhoto(px.rgba, px.w, px.h);
}
// the candidates' pictures, eight at a time (they come from our own picture store and are kept for the visit),
// and what tells them apart (kept too)
async function refsFor(keys, rules) {
  const refs = [];
  for (let i = 0; i < keys.length; i += 8) { for (const r of await Promise.all(keys.slice(i, i + 8).map(refOf))) if (r) refs.push(r); await breathe(); }
  if (!refs.length) return null;
  const id = refs.map(r => r.k).join('|');
  if (!apartCache.has(id)) { apartCache.set(id, tellApart(refs, rules)); if (apartCache.size > 6) apartCache.delete(apartCache.keys().next().value); await breathe(); }
  return { refs, apart: apartCache.get(id) };
}
const say = out => { if (typeof console !== 'undefined') console.debug('[picture match]', out.status, out.other ? `read ${out.read}, picture is ${out.other}` : '', out.group, out.why, out.by || '', out.sure == null ? '' : 'sure ' + out.sure.toFixed(1), out.results.map(r => `${r.k} in${r.inliers} art${(r.art || 0).toFixed(2)} col${r.colour == null ? '-' : r.colour.toFixed(2)}`), out.ms + ' ms'); return out; };

// photo: { url } (a listing) or { canvas } / { image } (a camera frame). cards: [{ k }] or [k].
// -> { status: 'match' | 'unsure' | 'none' | 'off', k, group, results, compared, ms, by, sure }
//    off = it couldn't be tried (no picture could be read, or not on the website)
export async function matchCard(photo, cards, rules = MATCH) {
  const t0 = Date.now(), off = why => ({ status: 'off', k: null, group: [], results: [], compared: 0, why });
  if (!canMatch()) return off('not available here');
  const keys = keysOf(cards);
  if (!keys.length) return off('no pictures to compare with');
  try {
    const shot = await shotOf(photo);
    if (!shot) return off('the photo couldn’t be read');
    const r = await refsFor(keys, rules);
    if (!r) return off('our pictures couldn’t be read');
    return say({ ...matchPhoto(r.refs, shot, r.apart, rules), compared: r.refs.length, ms: Date.now() - t0 });
  } catch (e) { return off(String((e && e.message) || e)); }
}

// The scanner's check (17 Dec 2026): the camera's view against the versions of the number that was read and, when
// the picture is plainly not that card, against the numbers it is most often misread for.
//   cards: the versions of the number read; others: [[number, [cards…]], …], likeliest first
// -> matchCard's answer, plus other: the number the picture really shows (then k / group are that number's)
export async function checkCard(photo, number, cards, others = [], rules = MATCH) {
  const t0 = Date.now(), off = why => ({ status: 'off', k: null, group: [], results: [], compared: 0, why, other: null });
  if (!canMatch()) return off('not available here');
  const lists = new Map([[number, keysOf(cards)], ...others.map(([n, l]) => [n, keysOf(l)])]);
  if (!lists.get(number).length) return off('no pictures to compare with');
  try {
    const shot = await shotOf(photo);
    if (!shot) return off('the photo couldn’t be read');
    // compared = the pictures that were really read for that number, as in matchCard: a version whose picture didn't
    // load was never looked at, so it can't be ruled out (src/printingSafety.js uniquePicture asks for all of them)
    const read = new Map();
    const refsOf = async n => { const r = await refsFor(lists.get(n), rules); read.set(n, r ? r.refs.length : 0); return r; };
    const m = await matchNumber(shot, number, others.map(([n]) => n).filter(n => lists.get(n).length), refsOf, rules);
    if (m.status === 'off') return off(m.why);
    return say({ ...m, compared: read.get(m.other || number) || 0, ms: Date.now() - t0 });
  } catch (e) { return off(String((e && e.message) || e)); }
}

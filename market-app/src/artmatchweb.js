// Picture matching in the browser (16 Dec 2026): gets the pictures as pixels and runs src/artmatch.js on them.
// Used by the Deal Checker (the listing's photo against every printing of its number) and the scanner (the camera
// frame against every version of the number just read). Website only: the iPhone app has no canvas to read pixels with.
import { ownImage, tcgImage, jpImage } from './data';
import { MATCH, SIDE_PHOTO, SIDE_REF, matchPhoto, prepare, tellApart } from './artmatch';

export const canMatch = () => typeof document !== 'undefined' && typeof document.createElement === 'function' && typeof Image !== 'undefined';
export const MAX_CARDS = 10;        // candidates compared at once (each pair of candidates is also compared with each other)

// through the picture resizer the app already uses for Japanese pictures: it sends the headers a canvas needs
const resized = (url, w) => `https://wsrv.nl/?url=${encodeURIComponent(String(url).replace(/^https?:\/\//, ''))}&w=${w}&output=jpg&q=85`;
// where a card's own picture can be read from, best first
export const cardPictures = k => (!k ? [] : [ownImage(k, true), k.startsWith('t:') ? resized(`tcgplayer-cdn.tcgplayer.com/product/${k.slice(2)}_400w.jpg`, 400) : null,
  k.startsWith('j:') ? jpImage(k, 400) : null, k.startsWith('j:') ? jpImage(k, 400, true) : null, tcgImage(k, 400)].filter(Boolean));
export const listingPictures = url => (url ? [resized(String(url).replace(/s-l\d+\./, 's-l1600.'), SIDE_PHOTO), resized(url, SIDE_PHOTO), url] : []);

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

const refCache = new Map(), apartCache = new Map();
async function refOf(k) {
  if (!refCache.has(k)) refCache.set(k, (async () => { const p = await firstReadable(cardPictures(k), SIDE_REF); await breathe(); return p ? { k, ...prepare(p.rgba, p.w, p.h, 500) } : null; })());
  return refCache.get(k);
}
// photo: { url } (a listing) or { canvas } / { image } (a camera frame). cards: [{ k }] or [k].
// -> { status: 'match' | 'unsure' | 'none' | 'off', k, group, results, compared, ms }
//    off = it couldn't be tried (no picture could be read, or not on the website)
export async function matchCard(photo, cards, rules = MATCH) {
  const t0 = Date.now(), off = why => ({ status: 'off', k: null, group: [], results: [], compared: 0, why });
  if (!canMatch()) return off('not available here');
  const keys = [...new Set((cards || []).map(c => (typeof c === 'string' ? c : c && c.k)).filter(k => k && /^[tj]:/.test(k)))].slice(0, MAX_CARDS);
  if (!keys.length) return off('no pictures to compare with');
  try {
    const px = photo.url ? await firstReadable(listingPictures(photo.url), SIDE_PHOTO) : pixelsOf(photo.canvas || photo.image, SIDE_PHOTO);
    if (!px) return off('the photo couldn’t be read');
    await breathe();
    const shot = prepare(px.rgba, px.w, px.h, 800);
    const refs = [];
    for (const k of keys) { const r = await refOf(k); if (r) refs.push(r); }
    if (!refs.length) return off('our pictures couldn’t be read');
    const id = refs.map(r => r.k).join('|');
    if (!apartCache.has(id)) { await breathe(); apartCache.set(id, tellApart(refs, rules)); if (apartCache.size > 40) apartCache.delete(apartCache.keys().next().value); }
    await breathe();
    const m = matchPhoto(refs, shot, apartCache.get(id), rules);
    const out = { ...m, compared: refs.length, ms: Date.now() - t0 };
    if (typeof console !== 'undefined') console.debug('[picture match]', out.status, out.group, out.why, out.results.map(r => `${r.k} in${r.inliers} art${(r.art || 0).toFixed(2)} col${r.colour == null ? '-' : r.colour.toFixed(2)}`), out.ms + ' ms');
    return out;
  } catch (e) { return off(String((e && e.message) || e)); }
}

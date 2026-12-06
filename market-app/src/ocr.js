// Card scanner text reader. tesseract.js runs on the phone (no server, no cost); its files are shipped
// with the site under /ocr/ by build-web.sh. The first scan downloads ~7 MB, which the browser then keeps.

let readerP = null;
let progress = () => {};

// The site's base address, e.g. https://onemate.au/
export function siteBase() {
  if (typeof document === 'undefined') return '/';
  const s = [...document.scripts].map(x => x.src).find(x => x.includes('/_expo/static/js/'));
  return s ? s.slice(0, s.indexOf('_expo/')) : location.origin + '/';
}

function loadScript(src) {
  return new Promise((resolve, reject) => {
    if (window.Tesseract) return resolve();
    const el = document.createElement('script');
    el.src = src;
    el.async = true;
    el.onload = () => resolve();
    el.onerror = () => reject(new Error('The card reader could not load. Check your connection and try again.'));
    document.head.appendChild(el);
  });
}

// One shared reader for the whole visit. onProgress gets 0..1 while it loads.
export function getReader(onProgress) {
  if (onProgress) progress = onProgress;
  if (!readerP) {
    readerP = (async () => {
      const base = siteBase() + 'ocr/';
      await loadScript(base + 'tesseract.min.js');
      const w = await window.Tesseract.createWorker('eng', 1, {
        workerPath: base + 'worker.min.js', corePath: base, langPath: base,
        logger: m => { if (m && typeof m.progress === 'number' && /load|initializ/i.test(m.status || '')) progress(m.progress); },
      });
      // Card numbers only use capitals, digits and "-" (Riftbound adds "/" and "*"); "11" = find scattered bits of text anywhere
      await w.setParameters({ tessedit_char_whitelist: NUM_CHARS, tessedit_pageseg_mode: '11' });
      return w;
    })().catch(e => { readerP = null; throw e; });
  }
  return readerP;
}

// the characters a card number can have: One Piece "OP13-120", Riftbound "OGN 076a/298", "SFD 227*/221"
export const NUM_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-/*';

// Letters the reader often mistakes for digits inside the number part
const AS_DIGIT = { O: '0', Q: '0', D: '0', U: '0', I: '1', L: '1', T: '1', J: '1', Z: '2', S: '5', G: '6', B: '8' };
const digits = s => s.replace(/[OQDUILTJZSGB]/g, ch => AS_DIGIT[ch]);
const D2 = '[0-9OQDUILTJZSGB]{2}', D3 = '[0-9OQDUILTJZSGB]{3}';
// Numbers always have exactly 3 digits after the dash; whatever follows (the rarity, the block mark) is ignored
const SET_CODE = new RegExp(`([O0Q]P|E[B8]|[S5]T|PR[B8])\\s?(${D2})\\s?-?\\s?(${D3})`, 'g');
const PROMO = new RegExp(`(?:^|[^A-Z0-9])P\\s?-\\s?(${D3})`, 'g');
const PREFIX = { '0P': 'OP', QP: 'OP', E8: 'EB', '5T': 'ST', PR8: 'PRB' };

// The number with its letters half-lost ("P01-016", "801-023"): rebuilt only when exactly one real card fits
const PART = new RegExp(`([A-Z0-9]?)(${D2})\\s?-\\s?(${D3})`, 'g');
const GUESS = { P: ['OP'], B: ['EB', 'PRB'], 8: ['EB', 'PRB'], T: ['ST'], 5: ['ST'] };

// Riftbound (7 Dec 2026): set code then number, printed bottom left: "OGN • 076a/298". The code's letters with the
// reader's usual slips (0 for O, 6 for G, 5 for S, M for N…), each mapped back to the real code.
const RB_SETS = [['OGN', '[O0QD][G6C][NMH]'], ['OGS', '[O0QD][G6C][S5]'], ['SFD', '[S5][FE][D0O]'], ['UNL', '[UV][NM][L1I]'],
  ['VEN', '[VU][EF][NM]'], ['RAD', '[R][A4][D0O]'], ['LGC', '[L1I][G6C][CG]'], ['SGN', '[S5][G6C][NM]']];
const RB_CODE = new RegExp(`(?:^|[^A-Z0-9])(${RB_SETS.map(([, rx]) => rx).join('|')})[\\s.·•*-]{0,3}(${D3})([A-Z*]?)(?=\\s?/|[^0-9]|$)`, 'g');
const RB_TOTAL = new RegExp(`(?:^|[^0-9])(${D3})([A-Z*]?)\\s?/\\s?(${D3})(?![0-9])`, 'g');
const rbSet = s => (RB_SETS.find(([, rx]) => new RegExp(`^${rx}$`).test(s)) || [])[0];
// Riftbound version mark after the number: alternate art "a" (often read as A or 4), signature "*"
const rbMark = m => (m === '*' ? '*' : m === 'A' || m === '4' ? 'A' : '');

// Every card number in a piece of read text: "0P13-12O" -> "OP13-120", "P-1O5" -> "P-105".
// Pass the set of real card numbers as known to also rebuild numbers whose first letters were lost.
// sizes (Riftbound): printed set size -> set code, so "076/298" alone can still be read as OGN-076.
export function findCodes(text, known, sizes) {
  const t = ' ' + String(text || '').toUpperCase().replace(/[–—_=~]/g, '-') + ' ';
  const out = [];
  const rbPush = (code, num, mark) => {
    const base = `${code}-${digits(num)}`, k = base + rbMark(mark);
    // the mark is easy to misread: keep the number as read when it's a real card, else the other versions
    if (!known || known.has(k)) out.push(k);
    else if (known.has(base)) out.push(base);
  };
  for (const m of t.matchAll(RB_CODE)) { const code = rbSet(m[1]); if (code) rbPush(code, m[2], m[3]); }
  if (sizes) for (const m of t.matchAll(RB_TOTAL)) { const code = sizes.get(Number(digits(m[3]))); if (code) rbPush(code, m[1], m[2]); }
  for (const m of t.matchAll(SET_CODE)) out.push(`${PREFIX[m[1]] || m[1]}${digits(m[2])}-${digits(m[3])}`);
  for (const m of t.matchAll(PROMO)) out.push(`P-${digits(m[1])}`);
  if (known) {
    for (const m of t.matchAll(PART)) {
      const tail = `${digits(m[2])}-${digits(m[3])}`;
      const fits = (GUESS[m[1]] || ['OP', 'EB', 'ST', 'PRB']).map(p => p + tail).filter(k => known.has(k));
      if (fits.length === 1) out.push(fits[0]);
    }
  }
  return [...new Set(out)].filter(k => !known || known.has(k));
}

// Copy part of an image/video into a canvas for the reader: scaled so the text is big enough,
// grey, sharpened (unsharp mask) and with the contrast stretched
export function grab(src, sx, sy, sw, sh, outH, sharpen = true) {
  const maxW = (src.videoWidth || src.naturalWidth || src.width), maxH = (src.videoHeight || src.naturalHeight || src.height);
  sx = Math.max(0, sx); sy = Math.max(0, sy);
  sw = Math.max(1, Math.min(sw, maxW - sx)); sh = Math.max(1, Math.min(sh, maxH - sy));
  const scale = Math.min(3, Math.max(0.25, outH / sh));
  const c = document.createElement('canvas');
  const w = c.width = Math.max(1, Math.round(sw * scale)), h = c.height = Math.max(1, Math.round(sh * scale));
  const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, sx, sy, sw, sh, 0, 0, w, h);
  const img = g.getImageData(0, 0, w, h), p = img.data, n = w * h;
  let y = new Float32Array(n);
  for (let i = 0; i < n; i++) y[i] = (p[i * 4] * 299 + p[i * 4 + 1] * 587 + p[i * 4 + 2] * 114) / 1000;
  if (sharpen) {
    const b = boxBlur(boxBlur(y, w, h, 3), w, h, 3);
    for (let i = 0; i < n; i++) y[i] = y[i] + 1.6 * (y[i] - b[i]);
  }
  const hist = new Uint32Array(256);
  for (let i = 0; i < n; i++) hist[Math.max(0, Math.min(255, y[i] | 0))]++;
  let lo = 0, hi = 255, acc = 0;
  for (; lo < 255 && (acc += hist[lo]) < n * 0.02; lo++);
  acc = 0;
  for (; hi > 0 && (acc += hist[hi]) < n * 0.02; hi--);
  const k = hi > lo ? 255 / (hi - lo) : 1;
  for (let i = 0; i < n; i++) { const v = Math.max(0, Math.min(255, (y[i] - lo) * k)); p[i * 4] = p[i * 4 + 1] = p[i * 4 + 2] = v; p[i * 4 + 3] = 255; }
  g.putImageData(img, 0, 0);
  return c;
}

// Separable box blur (two passes ~ a Gaussian), used by the sharpening above
function boxBlur(src, w, h, r) {
  const tmp = new Float32Array(src.length), out = new Float32Array(src.length), d = 2 * r + 1;
  for (let yy = 0; yy < h; yy++) {
    let s = 0; const o = yy * w;
    for (let x = -r; x <= r; x++) s += src[o + Math.min(w - 1, Math.max(0, x))];
    for (let x = 0; x < w; x++) { tmp[o + x] = s / d; s += src[o + Math.min(w - 1, x + r + 1)] - src[o + Math.max(0, x - r)]; }
  }
  for (let x = 0; x < w; x++) {
    let s = 0;
    for (let yy = -r; yy <= r; yy++) s += tmp[Math.min(h - 1, Math.max(0, yy)) * w + x];
    for (let yy = 0; yy < h; yy++) { out[yy * w + x] = s / d; s += tmp[Math.min(h - 1, yy + r + 1) * w + x] - tmp[Math.max(0, yy - r) * w + x]; }
  }
  return out;
}

// ---- picking the right card when digits are shaky: check the card's NAME (big, easy-to-read text) ----

const words = s => String(s || '').toUpperCase().replace(/[^A-Z]+/g, ' ').trim().split(' ').filter(w => w.length >= 3);
const baseName = n => String(n || '').replace(/\s*\([^)]*\)/g, ' ');

function lev1(a, b) {                      // true if a and b differ by at most one edit
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++edits > 1) return false;
    if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

// Does the read text contain this card name? Every word of 3+ letters must be there (one slip allowed in 5+ letter words)
export function nameIn(textWords, name) {
  const nw = words(baseName(name));
  return nw.length > 0 && nw.every(w => textWords.some(t => t === w || (w.length >= 5 && lev1(t, w))));
}

// Real card numbers at most one digit away from a read number (OP18-080 -> OP18-089, OP13-066 -> OP13-065 …)
export function neighbours(code, known) {
  const out = [code];
  for (let i = 0; i < code.length; i++) {
    if (!/[0-9]/.test(code[i])) continue;
    for (let dgt = 0; dgt <= 9; dgt++) {
      const k = code.slice(0, i) + dgt + code.slice(i + 1);
      if (k !== code && known.has(k)) out.push(k);
    }
  }
  return out;
}

// Name lookup for every card: [{ k: number, w: name words }], built once per price list
export function nameIndex(known) {
  const out = [], seen = new Set();
  for (const [k, items] of known) for (const x of items) {
    const w = words(baseName(x.n));
    const key = k + '|' + w.join(' ');
    if (w.length && w.join('').length >= 4 && !seen.has(key)) { seen.add(key); out.push({ k, w }); }
  }
  return out;
}
export const numsNamedIn = (text, index) => { const tw = words(text); return new Set(index.filter(e => nameIn(tw, e.w.join(' '))).map(e => e.k)); };

// Decide from the last few reads. recent: numbers read (''=nothing), texts: the last two plain-text reads
// (name line / lower half), known: Map number -> catalog items, index: nameIndex(known).
// Returns { hits: [numbers], title, also } or null to keep looking.
export function decide(recent, texts, known, index) {
  const read = [...new Set(recent.filter(Boolean))];
  const count = k => recent.filter(r => r === k).length;
  const tw = words(texts.join(' '));
  // 1) a number read (or one digit away from it) whose card name is also on the card: settled
  const cands = [...new Set(read.flatMap(k => neighbours(k, known)))];
  const named = tw.length ? cands.filter(k => (known.get(k) || []).some(x => nameIn(tw, x.n))) : [];
  const also = k => [...new Set([...read, ...named])].filter(x => x !== k);
  if (named.length === 1) return { hits: named, also: also(named[0]) };
  // 2) the same card name read in both recent texts, and the numbers don't point to it: the name wins
  //    (big print beats the tiny number); several cards with that name are all shown to pick from
  if (index && texts.length >= 2) {
    const [a, b] = texts.map(t => numsNamedIn(t, index));
    const both = [...a].filter(k => b.has(k));
    if (both.length && both.length <= 12) {
      const title = (known.get(both[0]) || [])[0];
      return { hits: both, title: both.length > 1 && title ? baseName(title.n).trim() : null, also: read.filter(k => !both.includes(k)) };
    }
  }
  if (!read.length) return null;
  // 3) numbers only (e.g. Japanese cards): 2 agreeing reads if nothing else was read, else a clear lead
  const pool = named.length > 1 ? named : read;
  const ranked = pool.map(k => [k, count(k)]).sort((x, y) => y[1] - x[1]);
  const [top, n1] = ranked[0], n2 = ranked[1] ? ranked[1][1] : 0;
  if (n1 >= 2 && (n2 === 0 || n1 - n2 >= 2)) return { hits: [top], also: also(top) };
  return null;
}

// Card scanner text reader. tesseract.js runs on the phone (no server, no cost); its files are shipped
// with the site under /ocr/ by build-web.sh. The first scan downloads ~7 MB, which the browser then keeps.

let readerP = null;
let progress = () => {};

// The site's base address, e.g. https://onemate.au/
export function siteBase() {
  if (typeof document === 'undefined') return 'https://onemate.au/';   // the iPhone / Android app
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
      // Card numbers only use capitals, digits and "-"; "11" = find scattered bits of text anywhere
      await w.setParameters({ tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-', tessedit_pageseg_mode: '11' });
      return w;
    })().catch(e => { readerP = null; throw e; });
  }
  return readerP;
}

// Letters the reader often mistakes for digits inside the number part
const AS_DIGIT = { O: '0', Q: '0', D: '0', U: '0', I: '1', L: '1', T: '1', J: '1', Z: '2', A: '4', S: '5', G: '6', B: '8' };
const digits = s => s.replace(/[OQDUILTJZASGB]/g, ch => AS_DIGIT[ch]);
const realDigits = s => (s.match(/[0-9]/g) || []).length;
const D2 = '[0-9OQDUILTJZASGB]{2}', D3 = '[0-9OQDUILTJZASGB]{3}';
// the dash is tiny and often comes out as ".", ":" or nothing at all
const SEP = '\\s?[-.:]?\\s?';
// Numbers always have exactly 3 digits after the dash; whatever follows (the rarity, the block mark) is ignored
const SET_CODE = new RegExp(`([O0QD]P|E[B83]|[S5][T7]|PR[B86])\\s?(${D2})${SEP}(${D3})`, 'g');
const PROMO = new RegExp(`(?:^|[^A-Z0-9])P\\s?[-.:]\\s?(${D3})`, 'g');
const PROMO_BARE = /(?:^|[^A-Z0-9])P([0-9]{3})(?![0-9A-Z])/g;     // "P041": dash lost, so real digits only
const PREFIX = { '0P': 'OP', QP: 'OP', DP: 'OP', E8: 'EB', E3: 'EB', '5T': 'ST', S7: 'ST', '57': 'ST', PR8: 'PRB', PR6: 'PRB' };

// The number with its letters half-lost ("P01-016", "801-023", "RB02-014"): rebuilt only when exactly one real
// card fits, and only when most of the five digits really are digits (else random letters turn into numbers)
const PART = new RegExp(`([A-Z0-9]{0,2})(${D2})\\s?[-.:]\\s?(${D3})`, 'g');
const GUESS = { P: ['OP'], B: ['EB', 'PRB'], 8: ['EB', 'PRB'], T: ['ST'], 7: ['ST'], 5: ['ST'] };
const GUESS2 = { RB: ['PRB'], R8: ['PRB'], R6: ['PRB'] };

// Every card number in a piece of read text: "0P13-12O" -> "OP13-120", "P-1O5" -> "P-105".
// Pass the set of real card numbers as known to also rebuild numbers whose first letters were lost.
export function findCodes(text, known) {
  const t = ' ' + String(text || '').toUpperCase().replace(/[–—_=~]/g, '-') + ' ';
  const out = [];
  for (const m of t.matchAll(SET_CODE)) out.push(`${PREFIX[m[1]] || m[1]}${digits(m[2])}-${digits(m[3])}`);
  for (const m of t.matchAll(PROMO)) if (realDigits(m[1]) >= 2) out.push(`P-${digits(m[1])}`);
  for (const m of t.matchAll(PROMO_BARE)) out.push(`P-${m[1]}`);
  if (known) {
    for (const m of t.matchAll(PART)) {
      if (realDigits(m[2] + m[3]) < 3) continue;
      const tail = `${digits(m[2])}-${digits(m[3])}`;
      const fits = (GUESS2[m[1]] || GUESS[m[1].slice(-1)] || ['OP', 'EB', 'ST', 'PRB']).map(p => p + tail).filter(k => known.has(k));
      if (fits.length === 1) out.push(fits[0]);
    }
  }
  return [...new Set(out)].filter(k => !known || known.has(k));
}

// Copy part of an image/video into a canvas for the reader: scaled so the text is big enough,
// grey, sharpened (unsharp mask), contrast stretched and, when the text is light on a dark background,
// flipped to dark on light (the reader's usual case: same accuracy, ~10% faster than letting it retry).
// The sharpening strength was checked on 576 test strips (14 Dec 2026): lighter lost blurry reads.
export function grab(src, sx, sy, sw, sh, outH, sharpen = true, invert = 'auto') {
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
  let lo = 0, hi = 255, med = 128, acc = 0;
  for (; lo < 255 && (acc += hist[lo]) < n * 0.02; lo++);
  acc = 0;
  for (let i = 0; i < 256; i++) if ((acc += hist[i]) >= n * 0.5) { med = i; break; }
  acc = 0;
  for (; hi > 0 && (acc += hist[hi]) < n * 0.02; hi--);
  const k = hi > lo ? 255 / (hi - lo) : 1;
  // mostly dark (the background) with some light (the text): white-on-dark print, flip it
  const flip = invert === 'auto' ? hi > lo && (med - lo) / (hi - lo) < 0.45 : !!invert;
  for (let i = 0; i < n; i++) {
    let v = Math.max(0, Math.min(255, (y[i] - lo) * k));
    if (flip) v = 255 - v;
    p[i * 4] = p[i * 4 + 1] = p[i * 4 + 2] = v; p[i * 4 + 3] = 255;
  }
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
// What was read on the card, minus effect-text references: effects name other cards in [brackets] and types in
// {braces} ("[Sabo]", "{Straw Hat Crew}"), and a card's own name is never written that way
const cardWords = s => words(String(s || '').replace(/\[[^\]\n]{1,40}\]|\{[^}\n]{1,40}\}/g, ' '));
// Common card-text words: they only count as a name word when read exactly, never as a one-letter slip
// ("POWER" is not "Poker", "COUNTER" is not "Counted")
const GAME_WORDS = new Set('POWER COUNTER TRIGGER BLOCKER CHARACTER CHARACTERS LEADER STAGE EVENT ATTACK ATTACKS RESTED ACTIVE OPPONENT CARDS TRASH LIFE HAND DECK COST PLAY RUSH BANISH DOUBLE GAINS GIVE DRAW TURN YOUR THIS THAT WITH FROM UNTIL DURING'.split(' '));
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
  return nw.length > 0 && nw.every(w => textWords.some(t => t === w || (w.length >= 5 && !GAME_WORDS.has(t) && lev1(t, w))));
}

// Digits the reader mixes up in tiny print, likeliest first (seen on real card pictures, 17 Dec 2026: 4 read as 1,
// 9 as 3 or 0, 8 as 5 or 3, 6 as 5, 3 as 2)
const MIXED = { 0: '8963', 1: '47', 2: '73', 3: '8952', 4: '19', 5: '683', 6: '580', 7: '12', 8: '03659', 9: '0384' };
// The numbers a read number is most likely a misreading of: one digit changed, the usual mix-ups first.
// (For checking a number against the card's picture: see matchNumber in src/artmatch.js.)
export function mixups(code, known, max = 12) {
  const likely = [], rest = [];
  for (let i = code.length - 1; i >= 0; i--) {
    if (!/[0-9]/.test(code[i])) continue;
    const here = [];
    for (let dgt = 0; dgt <= 9; dgt++) {
      const k = code.slice(0, i) + dgt + code.slice(i + 1);
      if (k === code || !known.has(k)) continue;
      // the digit on the card would be dgt, read as code[i]: how usual is that slip for dgt
      const at = (MIXED[dgt] || '').indexOf(code[i]);
      if (at >= 0) here.push([at, k]); else rest.push(k);
    }
    likely.push(here.sort((a, b) => a[0] - b[0]).map(x => x[1]));
  }
  // a turn for each digit's place (the set number is misread as often as the card number), then whatever is left
  const out = [];
  for (let r = 0; likely.some(l => l.length > r); r++) for (const l of likely) if (l.length > r) out.push(l[r]);
  return [...out, ...rest].slice(0, max);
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
export const numsNamedIn = (text, index) => { const tw = cardWords(text); return new Set(index.filter(e => nameIn(tw, e.w.join(' '))).map(e => e.k)); };

// Decide from the last few reads. recent: numbers read (''=nothing), texts: the last two plain-text reads
// (name line / lower half), known: Map number -> catalog items, index: nameIndex(known).
// Returns { hits: [numbers], title, also } or null to keep looking.
export function decide(recent, texts, known, index) {
  texts = texts.slice(-2);
  const read = [...new Set(recent.filter(Boolean))];
  const count = k => recent.filter(r => r === k).length;
  const tw = cardWords(texts.join('\n'));
  const named = k => tw.length > 0 && (known.get(k) || []).some(x => nameIn(tw, x.n));
  // 1) a number read exactly whose card name is also on the card: settled
  const exact = read.filter(named);
  if (exact.length === 1) return { hits: exact, also: read.filter(x => x !== exact[0]) };
  // 2) one digit away from a read number (a misread), with that card's name on the card. Card-number
  //    neighbours (OP18-080 -> OP18-089) first; a different set (OP05 -> OP03) only once a 2nd read agrees
  const near = [], far = [];
  if (!exact.length) for (const k of read) for (const n of neighbours(k, known).slice(1)) (n.slice(0, n.lastIndexOf('-')) === k.slice(0, k.lastIndexOf('-')) ? near : far).push(n);
  const nearNamed = [...new Set(near)].filter(named);
  if (nearNamed.length === 1) return { hits: nearNamed, also: read };
  const farNamed = nearNamed.length ? [] : [...new Set(far)].filter(named);
  if (farNamed.length === 1 && recent.filter(Boolean).length >= 2) return { hits: farNamed, also: read };
  // 3) the same card name read in both recent texts, and the numbers don't point to it: the name wins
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
  // 4) numbers only (e.g. Japanese cards): 2 agreeing reads if nothing else was read, else a clear lead
  const pool = exact.length > 1 ? exact : nearNamed.length > 1 ? nearNamed : read;
  const ranked = pool.map(k => [k, count(k)]).sort((x, y) => y[1] - x[1]);
  const [top, n1] = ranked[0], n2 = ranked[1] ? ranked[1][1] : 0;
  if (n1 >= 2 && (n2 === 0 || n1 - n2 >= 2)) return { hits: [top], also: read.filter(x => x !== top) };
  return null;
}

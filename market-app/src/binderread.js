// Binder page reader (Dec 2026): one photo of a binder page → the card in each pocket.
// The pockets are found in the photo from the dark gaps between them (src/bindergrid.js); if they can't be
// seen, the page is split evenly. Each pocket is read like the single-card scanner: the number corner first
// (zoomed in so the small print is big enough to read), then the lower half, and the name line to check the
// number. A pocket is only "sure" (green) when the name on the card agrees with the number; a number with no
// name to back it (Japanese cards, glare on the name) is shown to check (yellow). When the name can be read
// and belongs to a different card than the number, the name wins: big print beats the tiny number.
// Runs on the phone with the same tesseract reader as the scanner.
import { findCodes, grab, neighbours } from './ocr';
import { findGrid, gridPockets } from './bindergrid';

const CARD_W = 63, CARD_H = 88;   // mm, a standard card
const WL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-';

// Where the page is in the photo when the pockets can't be found. A photo close to the page's shape is used
// whole; otherwise the biggest page-shaped area in the middle (a landscape photo of a portrait page, say).
export function pageRect(iw, ih, cols, rows) {
  const want = (cols * CARD_W) / (rows * CARD_H), have = iw / ih;
  if (Math.abs(Math.log(have / want)) < 0.15) return { x: 0, y: 0, w: iw, h: ih };
  if (have > want) { const w = ih * want; return { x: (iw - w) / 2, y: 0, w, h: ih }; }
  const h = iw / want;
  return { x: 0, y: (ih - h) / 2, w: iw, h };
}

// The pockets, left to right, top to bottom: [{ i, x, y, w, h }]
export function pockets(rect, cols, rows) {
  const out = [], cw = rect.w / cols, ch = rect.h / rows;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) out.push({ i: r * cols + c, x: rect.x + c * cw, y: rect.y + r * ch, w: cw, h: ch });
  return out;
}

// The pockets in a photo: found from the gaps, else an even grid. → { cells, found }
export function locatePockets(img, cols, rows) {
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
  try {
    const s = Math.max(1, Math.max(iw, ih) / 420);
    const w = Math.max(1, Math.round(iw / s)), h = Math.max(1, Math.round(ih / s));
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const g = cv.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, w, h);
    const p = g.getImageData(0, 0, w, h).data, lum = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) lum[i] = (p[i * 4] * 299 + p[i * 4 + 1] * 587 + p[i * 4 + 2] * 114) / 1000;
    const grid = findGrid(lum, w, h, cols, rows);
    if (grid) return { cells: gridPockets(grid, cols, iw / w), found: true };
  } catch { /* fall back to the even grid */ }
  return { cells: pockets(pageRect(iw, ih, cols, rows), cols, rows), found: false };
}

// ---- names: forgiving, because sleeves and glare blur the big print a little ----
const words = s => String(s || '').toUpperCase().replace(/[^A-Z]+/g, ' ').trim().split(' ').filter(w => w.length >= 3);
const baseName = n => String(n || '').replace(/\s*\([^)]*\)/g, ' ');

function dist(a, b, max) {                // edit distance, or max + 1 once it's clearly more
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let low = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      low = Math.min(low, cur[j]);
    }
    if (low > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}
const near = (t, w) => t === w || (w.length >= 5 && dist(t, w, w.length >= 8 ? 2 : 1) <= (w.length >= 8 ? 2 : 1));

// Is this card's name in the read words? Every long word (5+ letters) must be there (a slip or two allowed);
// short words ("THE", "ARE") may be missed as long as most of the name was read.
export function nameSeen(textWords, name) {
  const nw = words(baseName(name));
  if (!nw.length || !textWords.length) return false;
  const long = nw.filter(w => w.length >= 5);
  const hit = w => textWords.some(t => near(t, w));
  if (!long.length) return nw.every(hit);
  if (!long.every(hit)) return false;
  return nw.filter(hit).length >= Math.ceil(nw.length / 2);
}

const setOf = k => String(k).slice(0, String(k).lastIndexOf('-'));

// Decide one pocket from what was read.
// numA: numbers from the number corner, numB: from the lower half, text: the name line (plain), known: Map number → cards,
// index: [{ k, w }] (nameIndex). → { nums: [card numbers], sure, byName? } or null (empty pocket / nothing readable)
export function decidePocket(numA, numB, text, known, index) {
  const read = [...new Set([...numA, ...numB])];
  const tw = words(text);
  if (read.length && tw.length) {
    // 1) a number read (or one digit away from it) whose name is also on the card: settled
    const cands = [...new Set(read.flatMap(k => neighbours(k, known)))];
    const fit = k => Math.max(0, ...(known.get(k) || []).filter(x => nameSeen(tw, x.n)).map(x => words(baseName(x.n)).length));
    const scored = cands.map(k => [k, fit(k)]).filter(([, f]) => f > 0);
    const most = Math.max(0, ...scored.map(([, f]) => f));
    const named = scored.filter(([, f]) => f === most).map(([k]) => k);
    // green only when the name agrees with the number exactly as read; a number one digit away (a guess at a
    // misread) is shown to check, with the named card picked
    if (named.length === 1) return { nums: named, sure: read.includes(named[0]) };
    if (named.length > 1) {
      const inRead = named.filter(k => read.includes(k));
      return inRead.length === 1 ? { nums: inRead, sure: true } : { nums: named, sure: false };
    }
  }
  // 2) the name is readable but belongs to another card: the name wins (one from the same set as the number first)
  if (tw.length && index) {
    // the fullest name wins ("Buddha" Sengoku over plain Sengoku when both words were read)
    let hits = index.filter(e => nameSeen(tw, e.w.join(' ')));
    const top = Math.max(0, ...hits.map(e => e.w.length));
    hits = hits.filter(e => e.w.length === top);
    const byName = [...new Set(hits.map(e => e.k))];
    const same = byName.filter(k => read.some(r => setOf(r) === setOf(k)));
    // a short name ("Nami") turning up in a garbled read doesn't overrule a number from another set
    const strong = hits.some(e => e.w.some(w => w.length >= 5));
    if (byName.length && byName.length <= 12 && (!read.length || same.length || strong)) {
      const pool = same.length ? same : byName;
      return { nums: pool, sure: pool.length === 1 && same.length === 1, byName: true, read };
    }
  }
  // 3) only a number (Japanese cards, glare on the name): the number corner first, to check
  if (read.length) return { nums: [numA[0] || read[0]], sure: false };
  return null;
}

// Read one page. img: a loaded <img>, reader: the tesseract worker, known: Map number → cards, index: nameIndex(known).
// onCells(cells, found) once the pockets are found; onPocket(i, result) as each pocket is done.
// Returns [{ i, nums, sure } | { i, none: true } | { i, none: true, unseen: true }]
export async function readPage(img, cols, rows, reader, known, index, onPocket = () => {}, onCells = () => {}) {
  const ih = img.naturalHeight || img.height;
  const { cells, found } = locatePockets(img, cols, rows);
  onCells(cells, found);
  // numbers: capitals and digits only, scattered text (mode 11, the scanner's own); names: any text, read
  // both scattered and as a block of lines (mode 3), which catches names that mode 11 misses
  let mode = null;
  const setMode = async m => {
    if (m === mode) return;
    await reader.setParameters(m === 'num' ? { tessedit_char_whitelist: WL, tessedit_pageseg_mode: '11' }
      : { tessedit_char_whitelist: '', tessedit_pageseg_mode: m === 'block' ? '3' : '11' });
    mode = m;
  };
  const numsIn = async (x, y, w, h, outH) => {
    const r = await reader.recognize(grab(img, x, y, w, h, outH));
    return findCodes(r.data.text, known);
  };
  const out = [];
  try {
    for (let i = 0; i < cols * rows; i++) {
      const p = cells.find(c => c.i === i);
      if (!p) { const r = { i, none: true, unseen: true }; out.push(r); onPocket(i, r); continue; }
      // the number's print is about 1.4% of the card's height: zoom so it comes out ~30 px tall
      const zoom = Math.min(3, Math.max(1, 2100 / p.h));
      const hasNumber = p.y + p.h <= ih + p.h * 0.03;     // a row cut off at the bottom has no number corner
      await setMode('num');
      let numA = [], numB = [];
      if (hasNumber) {
        numA = await numsIn(p.x + p.w * 0.45, p.y + p.h * 0.86, p.w * 0.58, p.h * 0.15, p.h * 0.15 * zoom);
        if (!numA.length) numA = await numsIn(p.x + p.w * 0.30, p.y + p.h * 0.78, p.w * 0.74, p.h * 0.24, p.h * 0.24 * zoom * 0.8);
      }
      if (!numA.length) numB = await numsIn(p.x - p.w * 0.02, p.y + p.h * 0.48, p.w * 1.04, p.h * 0.54, 700);
      // no name index (Japanese cards: the name can't be read here), so the number decides on its own, to be checked
      if (!index.length) {
        const only = decidePocket(numA, numB, '', known, index), r = only ? { i, ...only } : { i, none: true };
        out.push(r); onPocket(i, r); continue;
      }
      const line = grab(img, p.x + p.w * 0.04, p.y + p.h * 0.76, p.w * 0.92, p.h * 0.2, 300);
      await setMode('text');
      const t1 = await reader.recognize(line);
      let got = decidePocket(numA, numB, t1.data.text, known, index);
      // the second name read (as a block of lines) only when the first didn't settle it: saves a pass per pocket
      if (!got?.sure) {
        await setMode('block');
        const t2 = await reader.recognize(line);
        got = decidePocket(numA, numB, t1.data.text + '\n' + t2.data.text, known, index);
      }
      const r = got ? { i, ...got } : { i, none: true };
      out.push(r);
      onPocket(i, r);
    }
  } finally {
    await reader.setParameters({ tessedit_char_whitelist: WL, tessedit_pageseg_mode: '11' }).catch(() => {});
  }
  return out;
}

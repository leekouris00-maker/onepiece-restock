// Binder page reader (Dec 2026): one photo of a binder page → the card in each pocket.
// The page is split into its pockets (4, 9 or 12), and each pocket is read like the single-card scanner:
// the number corner first, then the lower half, and the name line to check the number (or to find the card
// when the number can't be read). Runs on the phone with the same tesseract reader as the scanner.
import { NUM_CHARS, findCodes, grab, nameIn, neighbours, numsNamedIn } from './ocr';

const CARD_W = 63, CARD_H = 88;   // mm, a standard card

// Where the page is in the photo. A photo close to the page's shape is used whole; otherwise the
// biggest page-shaped area in the middle (a landscape photo of a portrait page, say).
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

// Decide one pocket from what was read.
// numA: numbers from the number corner, numB: from the lower half, text: the name line (plain), known: Map number → cards.
// → { nums: [card numbers], sure } or null (empty pocket / nothing readable)
export function decidePocket(numA, numB, text, known, index) {
  const read = [...new Set([...numA, ...numB])];
  if (read.length) {
    const cands = [...new Set(read.flatMap(k => neighbours(k, known)))];
    const words = String(text || '').toUpperCase().replace(/[^A-Z]+/g, ' ').trim().split(' ').filter(w => w.length >= 3);
    const named = words.length ? cands.filter(k => (known.get(k) || []).some(x => nameIn(words, x.n))) : [];
    if (named.length === 1) return { nums: named, sure: true };
    if (named.length > 1) { const inA = named.filter(k => numA.includes(k) || numB.includes(k)); return inA.length === 1 ? { nums: inA, sure: true } : { nums: named, sure: false }; }
    // no name to check against (Japanese cards, a glare on the name): the number corner wins
    return { nums: [numA[0] || read[0]], sure: numA.length === 1 && !numB.some(k => k !== numA[0]) };
  }
  if (text && index) {
    const byName = [...numsNamedIn(text, index)];
    if (byName.length && byName.length <= 12) return { nums: byName, sure: false, byName: true };
  }
  return null;
}

// Read one page. img: a loaded <img>, reader: the tesseract worker, known: Map number → cards, index: nameIndex(known).
// onPocket(i, result) is called as each pocket is done. Returns [{ i, nums, sure } | { i, none: true }]
// rb (Riftbound): { sizes } — the number is bottom left and the name across the middle of the card.
export async function readPage(img, cols, rows, reader, known, index, onPocket = () => {}, rb = null) {
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
  const cells = pockets(pageRect(iw, ih, cols, rows), cols, rows);
  let wl = true;
  const setWl = async on => {
    if (on === wl) return;
    await reader.setParameters({ tessedit_char_whitelist: on ? NUM_CHARS : '' });
    wl = on;
  };
  const out = [];
  try {
    await reader.setParameters({ tessedit_char_whitelist: NUM_CHARS });
    for (const p of cells) {
      // a pocket's card sits a little inside the sleeve; the crops are generous so a slightly off photo still works
      await setWl(true);
      const a = await reader.recognize(rb ? grab(img, p.x - p.w * 0.02, p.y + p.h * 0.82, p.w * 0.64, p.h * 0.19, 280)
        : grab(img, p.x + p.w * 0.38, p.y + p.h * 0.80, p.w * 0.64, p.h * 0.21, 280));
      const sizes = rb ? rb.sizes : undefined;
      const numA = findCodes(a.data.text, known, sizes);
      let numB = [];
      if (!numA.length) {
        const b = await reader.recognize(grab(img, p.x - p.w * 0.02, p.y + p.h * 0.48, p.w * 1.04, p.h * 0.54, 650));
        numB = findCodes(b.data.text, known, sizes);
      }
      await setWl(false);
      const t = await reader.recognize(rb ? grab(img, p.x + p.w * 0.04, p.y + p.h * 0.48, p.w * 0.92, p.h * 0.2, 260)
        : grab(img, p.x + p.w * 0.04, p.y + p.h * 0.74, p.w * 0.92, p.h * 0.22, 260));
      const got = decidePocket(numA, numB, t.data.text, known, index);
      const r = got ? { i: p.i, ...got } : { i: p.i, none: true };
      out.push(r);
      onPocket(p.i, r);
    }
  } finally {
    await reader.setParameters({ tessedit_char_whitelist: NUM_CHARS }).catch(() => {});
  }
  return out;
}

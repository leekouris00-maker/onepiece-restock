// The scanner's number and name reader (30 Dec 2026): the parts that need no browser, so the tests can run them.
// PP-OCRv6 "small" (PaddleOCR, Apache 2.0) recognises one line of text at a time. Its own line finder is another
// 10 MB, so lines are found here instead: a card's print sits in straight rows, and rows with print have far more
// left-to-right contrast than the gaps between them.
// Checked on 558 simulated photos of 186 real cards (tilted up to 5 degrees, off centre, blurred), one look each:
// number right 91-99% against 16-83% for Tesseract on the same photos; wrong 0-2.5% against 2.5-9.4%.

// what the model's answers stand for: 0 = nothing, then ! to ~ in order, then a space (scanner/make-model.py)
export const CHARS = [''];
for (let c = 33; c < 127; c++) CHARS.push(String.fromCharCode(c));
CHARS.push(' ');

const pct = (a, p) => { const s = Float32Array.from(a).sort(), i = (s.length - 1) * p, l = Math.floor(i); return s[l] + (s[Math.min(s.length - 1, l + 1)] - s[l]) * (i - l); };

// Rows with print in a picture (RGBA). -> { rows: [[top, bottom]] at the picture's middle, top first, slope }
// A card held a little crooked has crooked rows, and two rows then run into each other. So the picture is measured in
// STRIPS upright strips, and the tilt (up to 7 degrees) at which the strips' busy rows line up best is the card's own.
const STRIPS = 24, TILTS = [];
for (let d = -7; d <= 7; d += 0.5) TILTS.push(Math.tan((d * Math.PI) / 180));
export function findLines(rgba, w, h, rowH) {
  const part = new Float32Array(STRIPS * h), wide = w / STRIPS;
  for (let y = 0; y < h; y++) {
    let o = y * w * 4, last = (rgba[o] * 77 + rgba[o + 1] * 150 + rgba[o + 2] * 29) >> 8;
    for (let x = 1; x < w; x++) {
      o += 4;
      const v = (rgba[o] * 77 + rgba[o + 1] * 150 + rgba[o + 2] * 29) >> 8;
      part[((x / wide) | 0) * h + y] += Math.min(60, Math.abs(v - last)); last = v;
    }
  }
  const profile = t => {
    const e = new Float32Array(h);
    for (let k = 0; k < STRIPS; k++) {
      const off = Math.round(t * ((k + 0.5) * wide - w / 2));
      for (let y = 0; y < h; y++) { const yy = y + off; if (yy >= 0 && yy < h) e[y] += part[k * h + yy]; }
    }
    for (let y = 0; y < h; y++) e[y] /= w - 1;
    return e;
  };
  // sharpest = the biggest jumps between neighbouring rows; level wins unless a tilt is clearly better
  // (judged on the lowest rows only: higher up is artwork, whose lines run any way they like)
  const from = Math.max(2, Math.round(h - 7 * rowH));
  const sharp = e => { let s = 0; for (let y = from; y < h; y++) s += (e[y] - e[y - 2]) ** 2; return s; };
  let slope = 0, e = profile(0), best = sharp(e) * 1.08;
  for (const t of TILTS) { const q = profile(t), s = sharp(q); if (s > best) { best = s; e = q; slope = t; } }
  const r = Math.max(1, Math.round(rowH * 0.06)), sm = new Float32Array(h);
  for (let y = 0; y < h; y++) { let s = 0; for (let k = -r; k <= r; k++) s += e[Math.max(0, Math.min(h - 1, y + k))]; sm[y] = s / (2 * r + 1); }
  const lo = pct(sm, 0.15), t = lo + 0.35 * (pct(sm, 0.95) - lo);
  const out = [];
  for (let y = 0, s = -1; y <= h; y++) {
    const on = y < h && sm[y] > t;
    if (on && s < 0) s = y;
    if (!on && s >= 0) {
      if (y - s >= rowH * 0.25) {
        const n = Math.max(1, Math.floor((y - s) / rowH + 0.1)), step = (y - s) / n;     // two rows run together: cut apart
        for (let i = 0; i < n; i++) out.push([Math.max(0, Math.floor(s + i * step - 0.3 * step)), Math.min(h, Math.ceil(s + (i + 1) * step + 0.3 * step))]);
      }
      s = -1;
    }
  }
  return { rows: out, slope };
}

// One row, 48 high, as the model wants it: blue-green-red planes from -1 to 1
export const ROW = 48;
export function rowTensor(rgba, w, h, y0, y1, slope = 0, maxW = 1280) {
  const sh = y1 - y0, W = Math.max(32, Math.min(maxW, Math.round((w * ROW) / sh))), out = new Float32Array(3 * ROW * W);
  const fx = w / W, fy = sh / ROW;
  for (let x = 0; x < W; x++) {
    const sx = Math.max(0, Math.min(w - 1, (x + 0.5) * fx - 0.5)), xa = Math.floor(sx), xb = Math.min(w - 1, xa + 1), wx = sx - xa;
    const off = y0 + slope * (sx - w / 2);                                   // follows the row across a tilted card
    for (let y = 0; y < ROW; y++) {
      const sy = Math.max(0, Math.min(h - 1, off + (y + 0.5) * fy - 0.5)), ya = Math.floor(sy), yb = Math.min(h - 1, ya + 1), wy = sy - ya;
      const a = (ya * w + xa) * 4, b = (ya * w + xb) * 4, c = (yb * w + xa) * 4, d = (yb * w + xb) * 4;
      for (let k = 0; k < 3; k++) {
        const v = (rgba[a + k] * (1 - wx) + rgba[b + k] * wx) * (1 - wy) + (rgba[c + k] * (1 - wx) + rgba[d + k] * wx) * wy;
        out[(2 - k) * ROW * W + y * W + x] = v / 127.5 - 1;
      }
    }
  }
  return { data: out, dims: [1, 3, ROW, W] };
}

// The model's answer (steps x characters) as text: the likeliest at each step, repeats and blanks dropped
export function toText(p, steps, n = CHARS.length) {
  let s = '', last = 0;
  for (let t = 0; t < steps; t++) {
    let best = 0, v = -Infinity;
    for (let i = 0; i < n; i++) { const q = p[t * n + i]; if (q > v) { v = q; best = i; } }
    if (best && best !== last) s += CHARS[best];
    last = best;
  }
  return s.trim();
}

// Read a picture. run(tensor) -> { data, dims }. rowH: how high one row of small print is, in pixels.
// most: rows read at most, from the bottom up (the number is the lowest print on the card)
export async function readPicture(run, rgba, w, h, rowH, most = 6) {
  const { rows, slope } = findLines(rgba, w, h, rowH), out = [];
  for (const [a, b] of rows.slice(-most)) {
    if (b - a < 8) continue;
    const r = await run(rowTensor(rgba, w, h, a, b, slope));
    const s = toText(r.data, r.dims[1], r.dims[2]);
    if (s) out.push(s);
  }
  return out.join(' \n');
}

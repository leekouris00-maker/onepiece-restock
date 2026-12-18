// Picture matching (16 Dec 2026). Lee: "add the matching image scanner… make this image match extremely advanced".
// Tells which printing of a card a photo shows by its ARTWORK, where the text can't: six English products are
// "Nami OP01-016", and a listing photo's card number is a few pixels high.
//
// No React and no browser in here: plain numbers in typed arrays, so it runs the same in the app and in the tests.
// The method is the one the deals feed's photo check uses (pick_photo.py, OpenCV's ORB), written out in JavaScript:
//   1. features(): corners that stand out (FAST-9) on an 8-step scale pyramid, each with a direction (which way its
//      patch is "heavier") and a 256-bit description of the patch turned to that direction. So the same spot on the
//      card is found and described the same whether the photo is bigger, smaller, turned or tilted.
//   2. match(): every feature's nearest and second-nearest look-alike in the other picture (Hamming distance); kept
//      only when clearly better than the runner-up and when the choice is mutual.
//   3. A homography by RANSAC: the one flat-surface mapping (turn, tilt, scale, shift) most matched points agree on.
//      Points that agree are "inliers". Random look-alikes never agree on one mapping, so inliers are the evidence.
//   4. A guided second pass: with the mapping known, every feature is looked for again just where it should be.
//   5. tellApart(): versions of one card share the frame, the name, the text box and the number, so on those parts
//      every candidate "matches". Official pictures are all the whole card, so the candidates are read on one
//      shared grid and compared with each other: which are one DRAWING (a reprint, a stamped prize version, the
//      Japanese printing, a gold or silver recolour), where the drawings differ, and where the pictures of one
//      drawing differ (the stamp, the language of the text, the recoloured parts).
//   6. matchPhoto(): the photo is pulled flat onto the card's grid. First the drawing: detail (each cell against
//      its neighbourhood) and colour, on the cells where the drawings differ. Then, inside that drawing, every pair
//      of its pictures is put to the photo on just the cells where the two differ. The answer is the candidate
//      that fits, every printing that can't be told from it, or "not sure" / "none of these".
//   7. matchNumber(): the same check turned on the card NUMBER: a photo that fits no version of the number read is
//      tried against the numbers it is usually misread for.
// The see-through "SAMPLE" printed across many official pictures (and never on a card) is found and left out.
//
// 16 Dec 2026, on test-drawn cards: 114 photos, 109 right, none wrong.
// 17 Dec 2026, on REAL card pictures (ours, img.onemate.au): 1,986 simulated camera photos of 916 printings of 183
// numbers, every English and Japanese version of the number as candidates:
//                              named exactly   + same-picture twins   wider group   wrong   not sure / none
//   before (16 Dec's version)      44.8%              3.4%               35.2%       2.2%       14.5%
//   now                            75.4%              5.9%               16.5%       0.3%        2.0%
// (the photos are made from the same pictures they are compared with, so real photos will do worse than this;
// what is left in "wider group" is mostly foil finishes and reprints whose pictures differ by a line of small print).
// tests-web/unit/artmatch.test.mjs runs it on tilted, turned, re-lit photos of test-drawn cards.

const LEVELS = 8, SCALE = 1.2, EDGE = 19, PATCH = 15, FAST_T = 18;
export const SIDE_REF = 320, SIDE_PHOTO = 640;      // longest side a picture's corners are looked for at

// ---------- pictures ----------
export function toGray(rgba, w, h) {
  const g = new Uint8Array(w * h);
  for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = (rgba[j] * 77 + rgba[j + 1] * 150 + rgba[j + 2] * 29) >> 8;
  return g;
}
// smaller copy by averaging the area each new pixel covers (no shimmer from skipped rows)
export function shrinkGray(src, sw, sh, dw, dh) {
  const out = new Uint8Array(dw * dh), fx = sw / dw, fy = sh / dh;
  for (let y = 0; y < dh; y++) {
    const y0 = y * fy, y1 = Math.min(sh, (y + 1) * fy), ya = Math.floor(y0), yb = Math.min(sh - 1, Math.ceil(y1) - 1);
    for (let x = 0; x < dw; x++) {
      const x0 = x * fx, x1 = Math.min(sw, (x + 1) * fx), xa = Math.floor(x0), xb = Math.min(sw - 1, Math.ceil(x1) - 1);
      let sum = 0, area = 0;
      for (let yy = ya; yy <= yb; yy++) {
        const wy = Math.min(y1, yy + 1) - Math.max(y0, yy), row = yy * sw;
        for (let xx = xa; xx <= xb; xx++) { const wgt = wy * (Math.min(x1, xx + 1) - Math.max(x0, xx)); sum += src[row + xx] * wgt; area += wgt; }
      }
      out[y * dw + x] = area ? sum / area + 0.5 : 0;
    }
  }
  return out;
}
const K7 = [1, 6, 15, 20, 15, 6, 1];
function blur(src, w, h) {
  const tmp = new Uint16Array(w * h), out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0;
    for (let k = -3; k <= 3; k++) { const xx = x + k < 0 ? 0 : x + k >= w ? w - 1 : x + k; s += src[y * w + xx] * K7[k + 3]; }
    tmp[y * w + x] = s;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0;
    for (let k = -3; k <= 3; k++) { const yy = y + k < 0 ? 0 : y + k >= h ? h - 1 : y + k; s += tmp[yy * w + x] * K7[k + 3]; }
    out[y * w + x] = (s + 2048) >> 12;
  }
  return out;
}

// ---------- corners ----------
const CX = [0, 1, 2, 3, 3, 3, 2, 1, 0, -1, -2, -3, -3, -3, -2, -1], CY = [-3, -3, -2, -1, 0, 1, 2, 3, 3, 3, 2, 1, 0, -1, -2, -3];
// FAST-9: a corner is a pixel with 9 neighbours in a row, on a ring of 16, all brighter or all darker than it
function fast(img, w, h, t, score) {
  const off = CX.map((dx, i) => CY[i] * w + dx), found = [];
  for (let y = EDGE; y < h - EDGE; y++) for (let x = EDGE; x < w - EDGE; x++) {
    const p = y * w + x, v = img[p], hi = v + t, lo = v - t;
    const a = img[p + off[0]], b = img[p + off[8]];
    if (!((a > hi || a < lo) || (b > hi || b < lo))) continue;
    const c4 = img[p + off[4]], c12 = img[p + off[12]];
    let nb = (a > hi) + (b > hi) + (c4 > hi) + (c12 > hi), nd = (a < lo) + (b < lo) + (c4 < lo) + (c12 < lo);
    if (nb < 2 && nd < 2) continue;
    let run = 0, best = 0, kind = 0, s = 0;
    for (let i = 0; i < 25; i++) {
      const q = img[p + off[i & 15]], k = q > hi ? 1 : q < lo ? 2 : 0;
      if (k && k === kind) run++; else { kind = k; run = k ? 1 : 0; }
      if (run > best) best = run;
      if (i < 16) s += q > v ? q - v : v - q;
    }
    if (best >= 9) { score[p] = s; found.push(p); }
  }
  return found;
}
// which way the patch leans: the direction from its centre to its centre of brightness
const UMAX = (() => { const u = []; for (let v = 0; v <= PATCH; v++) u.push(Math.floor(Math.sqrt(PATCH * PATCH - v * v))); return u; })();
function angleAt(img, w, x, y) {
  let m10 = 0, m01 = 0;
  for (let v = -PATCH; v <= PATCH; v++) {
    const d = UMAX[v < 0 ? -v : v], row = (y + v) * w + x;
    for (let u = -d; u <= d; u++) { const q = img[row + u]; m10 += u * q; m01 += v * q; }
  }
  return Math.atan2(m01, m10);
}
// the 256 pairs of spots compared inside a patch: fixed for ever (a seeded generator), clustered near the centre
const PAIRS = (() => {
  let s = 0x2545f491;
  const rnd = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  const gauss = () => { let v; do { v = Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(6.283185307 * rnd()) * 5.2; } while (v < -12 || v > 12); return v; };
  const p = new Float32Array(256 * 4);
  for (let i = 0; i < p.length; i++) p[i] = gauss();
  return p;
})();
function describe(sm, w, x, y, ang, out, at) {
  const c = Math.cos(ang), s = Math.sin(ang);
  for (let word = 0; word < 8; word++) {
    let bits = 0;
    for (let b = 0; b < 32; b++) {
      const i = (word * 32 + b) * 4;
      const ax = PAIRS[i], ay = PAIRS[i + 1], bx = PAIRS[i + 2], by = PAIRS[i + 3];
      const pa = sm[(y + Math.round(ax * s + ay * c)) * w + x + Math.round(ax * c - ay * s)];
      const pb = sm[(y + Math.round(bx * s + by * c)) * w + x + Math.round(bx * c - by * s)];
      if (pa < pb) bits |= 1 << b;
    }
    out[at + word] = bits >>> 0;
  }
}
// Every feature of a grey picture: { n, x, y (in this picture's pixels), size, desc (8 words each), w, h }
export function features(gray, w, h, max = 600) {
  const xs = [], ys = [], sz = [], words = [];
  let lw = w, lh = h, img = gray, scale = 1;
  const total = (1 - 1 / (SCALE * SCALE)) / (1 - Math.pow(1 / (SCALE * SCALE), LEVELS));
  for (let level = 0; level < LEVELS && lw > 2 * EDGE + 8 && lh > 2 * EDGE + 8; level++) {
    const want = Math.max(12, Math.round(max * total * Math.pow(1 / (SCALE * SCALE), level)));
    const score = new Float32Array(lw * lh);
    let pts = fast(img, lw, lh, FAST_T, score);
    if (pts.length < want) pts = fast(img, lw, lh, 7, score);          // a flat, dim picture: take fainter corners
    // keep the strongest in each neighbourhood, then spread what's kept over the picture (a grid), strongest first
    const keep = pts.filter(p => { const s = score[p]; return s >= score[p - 1] && s > score[p + 1] && s >= score[p - lw] && s > score[p + lw] && s >= score[p - lw - 1] && s > score[p + lw + 1] && s >= score[p - lw + 1] && s > score[p + lw - 1]; });
    const cell = Math.max(8, Math.round(Math.sqrt(lw * lh / want) * 0.9)), cols = Math.ceil(lw / cell), buckets = new Map();
    for (const p of keep) { const k = Math.floor(Math.floor(p / lw) / cell) * cols + Math.floor((p % lw) / cell); (buckets.get(k) || buckets.set(k, []).get(k)).push(p); }
    const picked = [];
    for (const b of buckets.values()) { b.sort((p, q) => score[q] - score[p]); picked.push(b[0]); if (b.length > 1) picked.push(b[1]); }
    picked.sort((p, q) => score[q] - score[p]);
    const sm = blur(img, lw, lh), desc = new Uint32Array(8);
    for (const p of picked.slice(0, want)) {
      const x = p % lw, y = Math.floor(p / lw);
      describe(sm, lw, x, y, angleAt(img, lw, x, y), desc, 0);
      xs.push((x + 0.5) * scale - 0.5); ys.push((y + 0.5) * scale - 0.5); sz.push(scale);
      for (let i = 0; i < 8; i++) words.push(desc[i]);
    }
    const nw = Math.round(w / Math.pow(SCALE, level + 1)), nh = Math.round(h / Math.pow(SCALE, level + 1));
    if (nw < 2 * EDGE + 8 || nh < 2 * EDGE + 8) break;
    img = shrinkGray(gray, w, h, nw, nh); lw = nw; lh = nh; scale = w / nw;
  }
  return { n: xs.length, x: Float32Array.from(xs), y: Float32Array.from(ys), size: Float32Array.from(sz), desc: Uint32Array.from(words), w, h };
}

// ---------- look-alikes ----------
const pop = v => { v -= (v >>> 1) & 0x55555555; v = (v & 0x33333333) + ((v >>> 2) & 0x33333333); return (((v + (v >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24; };
const RATIO = 0.88, MAX_DIST = 80;
// pairs [index in a, index in b]: each other's nearest, and clearly nearer than the runner-up
export function lookAlikes(a, b) {
  const bestA = new Int32Array(a.n).fill(-1), dA = new Uint16Array(a.n).fill(999), d2A = new Uint16Array(a.n).fill(999);
  const bestB = new Int32Array(b.n).fill(-1), dB = new Uint16Array(b.n).fill(999);
  const A = a.desc, B = b.desc;
  for (let i = 0; i < a.n; i++) {
    const o = i * 8, a0 = A[o], a1 = A[o + 1], a2 = A[o + 2], a3 = A[o + 3], a4 = A[o + 4], a5 = A[o + 5], a6 = A[o + 6], a7 = A[o + 7];
    for (let j = 0; j < b.n; j++) {
      const p = j * 8;
      let d = pop(a0 ^ B[p]) + pop(a1 ^ B[p + 1]) + pop(a2 ^ B[p + 2]) + pop(a3 ^ B[p + 3]);
      if (d > 110) continue;
      d += pop(a4 ^ B[p + 4]) + pop(a5 ^ B[p + 5]) + pop(a6 ^ B[p + 6]) + pop(a7 ^ B[p + 7]);
      if (d < dA[i]) { d2A[i] = dA[i]; dA[i] = d; bestA[i] = j; } else if (d < d2A[i]) d2A[i] = d;
      if (d < dB[j]) { dB[j] = d; bestB[j] = i; }
    }
  }
  const out = [];
  for (let i = 0; i < a.n; i++) { const j = bestA[i]; if (j >= 0 && bestB[j] === i && dA[i] <= MAX_DIST && dA[i] < RATIO * d2A[i]) out.push([i, j]); }
  return out;
}

// ---------- one flat mapping ----------
// solve an n x n system in place (Gaussian elimination with pivoting); null when it has no single answer
function solve(M, n) {
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
    if (Math.abs(M[piv][c]) < 1e-10) return null;
    [M[c], M[piv]] = [M[piv], M[c]];
    for (let r = c + 1; r < n; r++) { const f = M[r][c] / M[c][c]; if (f) for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  const x = new Array(n);
  for (let r = n - 1; r >= 0; r--) { let s = M[r][n]; for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k]; x[r] = s / M[r][r]; }
  return x;
}
// the mapping taking points src[i] = [x, y] to dst[i] (least squares over all of them; exact for four)
export function homography(src, dst) {
  const n = src.length;
  if (n < 4) return null;
  // work in tidy coordinates (centred, average distance about 1.4): keeps the sums well behaved
  const norm = pts => { let mx = 0, my = 0; for (const p of pts) { mx += p[0]; my += p[1]; } mx /= n; my /= n; let d = 0; for (const p of pts) d += Math.hypot(p[0] - mx, p[1] - my); const s = d > 1e-9 ? Math.SQRT2 * n / d : 1; return [mx, my, s]; };
  const [ax, ay, as] = norm(src), [bx, by, bs] = norm(dst);
  const N = Array.from({ length: 8 }, () => new Array(9).fill(0));
  for (let i = 0; i < n; i++) {
    const x = (src[i][0] - ax) * as, y = (src[i][1] - ay) * as, u = (dst[i][0] - bx) * bs, v = (dst[i][1] - by) * bs;
    const r1 = [x, y, 1, 0, 0, 0, -u * x, -u * y, u], r2 = [0, 0, 0, x, y, 1, -v * x, -v * y, v];
    for (const r of [r1, r2]) for (let p = 0; p < 8; p++) { if (!r[p]) continue; for (let q = 0; q < 8; q++) N[p][q] += r[p] * r[q]; N[p][8] += r[p] * r[8]; }
  }
  const h = solve(N, 8);
  if (!h) return null;
  const Hn = [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
  // undo the tidying: H = Tb^-1 * Hn * Ta
  const Ta = [as, 0, -ax * as, 0, as, -ay * as, 0, 0, 1], Tbi = [1 / bs, 0, bx, 0, 1 / bs, by, 0, 0, 1];
  const mul = (A, B) => { const C = new Array(9); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) C[r * 3 + c] = A[r * 3] * B[c] + A[r * 3 + 1] * B[3 + c] + A[r * 3 + 2] * B[6 + c]; return C; };
  const H = mul(Tbi, mul(Hn, Ta));
  return Math.abs(H[8]) < 1e-12 ? null : H.map(v => v / H[8]);
}
export const mapPoint = (H, x, y) => { const z = H[6] * x + H[7] * y + H[8]; return [(H[0] * x + H[1] * y + H[2]) / z, (H[3] * x + H[4] * y + H[5]) / z]; };
// a mapping a real photo of a flat card can have: the card's outline stays a sensible four-sided shape, the right way round
function sane(H, w, h, pw, ph) {
  const q = [[0, 0], [w, 0], [w, h], [0, h]].map(([x, y]) => { const z = H[6] * x + H[7] * y + H[8]; return z <= 1e-6 ? null : mapPoint(H, x, y); });
  if (q.some(p => !p)) return false;
  let area = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i], b = q[(i + 1) % 4], c = q[(i + 2) % 4];
    const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (cross <= 0) return false;                       // a dent or a flip
    area += a[0] * b[1] - b[0] * a[1];
  }
  area = Math.abs(area) / 2;
  if (area < pw * ph * 0.004 || area > pw * ph * 6) return false;
  const sides = q.map((p, i) => Math.hypot(q[(i + 1) % 4][0] - p[0], q[(i + 1) % 4][1] - p[1]));
  const ratio = (sides[0] + sides[2]) / (sides[1] + sides[3]), real = w / h;
  return ratio > real / 3 && ratio < real * 3 && Math.min(...sides) > Math.max(...sides) * 0.2;
}
// RANSAC: try mappings made from 4 random pairs, keep the one most pairs agree with, then fit it to all of those
export function fit(a, b, pairs, seed = 7) {
  const none = { inliers: 0, pairs: pairs.length, H: null, idx: [] };
  if (pairs.length < 8) return none;
  const src = pairs.map(([i]) => [a.x[i], a.y[i]]), dst = pairs.map(([, j]) => [b.x[j], b.y[j]]);
  const tol = Math.max(3, Math.max(b.w, b.h) / 160), tol2 = tol * tol, n = pairs.length;
  let s = seed >>> 0 || 1;
  const rnd = k => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s % k; };
  const count = H => { const idx = []; for (let i = 0; i < n; i++) { const z = H[6] * src[i][0] + H[7] * src[i][1] + H[8]; if (z <= 1e-6) continue; const [u, v] = mapPoint(H, src[i][0], src[i][1]); const dx = u - dst[i][0], dy = v - dst[i][1]; if (dx * dx + dy * dy <= tol2) idx.push(i); } return idx; };
  let best = [], bestH = null, tries = 4000;
  for (let t = 0; t < tries; t++) {
    const pick = new Set();
    while (pick.size < 4) pick.add(rnd(n));
    const k = [...pick], H = homography(k.map(i => src[i]), k.map(i => dst[i]));
    if (!H || !sane(H, a.w, a.h, b.w, b.h)) continue;
    const idx = count(H);
    if (idx.length > best.length) {
      best = idx; bestH = H;
      const w4 = Math.pow(idx.length / n, 4);
      tries = Math.min(tries, Math.max(60, Math.ceil(Math.log(0.001) / Math.log(1 - Math.min(0.999, w4) + 1e-12)) + t));
    }
  }
  if (!bestH || best.length < 6) return none;
  for (let round = 0; round < 3; round++) {
    const H = homography(best.map(i => src[i]), best.map(i => dst[i]));
    if (!H || !sane(H, a.w, a.h, b.w, b.h)) break;
    const idx = count(H);
    if (idx.length < best.length) break;
    const same = idx.length === best.length; best = idx; bestH = H;
    if (same) break;
  }
  // inliers bunched into one corner are a logo or a stamp, not the card: they must cover some of it
  const xs = best.map(i => src[i][0]), ys = best.map(i => src[i][1]);
  const spread = (Math.max(...xs) - Math.min(...xs)) / a.w * (Math.max(...ys) - Math.min(...ys)) / a.h;
  return { inliers: best.length, pairs: n, H: bestH, idx: best, spread };
}

// Once a mapping is known, look again with it: for each feature of the card, the nearest look-alike among the photo's
// features that sit where the mapping says it should be. Finds the many true pairs the first, blind pass threw away.
export function guided(a, b, H, radius) {
  const r = radius || Math.max(5, Math.max(b.w, b.h) / 90), r2 = r * r, cell = Math.ceil(r), cols = Math.ceil(b.w / cell) + 1, grid = new Map();
  for (let j = 0; j < b.n; j++) { const k = Math.floor(b.y[j] / cell) * cols + Math.floor(b.x[j] / cell); (grid.get(k) || grid.set(k, []).get(k)).push(j); }
  const out = [], taken = new Map();
  for (let i = 0; i < a.n; i++) {
    const z = H[6] * a.x[i] + H[7] * a.y[i] + H[8];
    if (z <= 1e-6) continue;
    const [u, v] = mapPoint(H, a.x[i], a.y[i]);
    if (u < 0 || v < 0 || u >= b.w || v >= b.h) continue;
    const gx = Math.floor(u / cell), gy = Math.floor(v / cell), o = i * 8;
    let bj = -1, bd = 90;
    for (let yy = gy - 1; yy <= gy + 1; yy++) for (let xx = gx - 1; xx <= gx + 1; xx++) for (const j of grid.get(yy * cols + xx) || []) {
      const dx = b.x[j] - u, dy = b.y[j] - v;
      if (dx * dx + dy * dy > r2) continue;
      let d = 0; const p = j * 8;
      for (let w = 0; w < 8; w++) d += pop(a.desc[o + w] ^ b.desc[p + w]);
      if (d < bd) { bd = d; bj = j; }
    }
    if (bj >= 0 && (!taken.has(bj) || taken.get(bj)[1] > bd)) taken.set(bj, [i, bd]);
  }
  for (const [j, [i]] of taken) out.push([i, j]);
  return out;
}
// the best mapping from card picture a to photo b: a blind pass, then guided passes until nothing more joins
export function align(a, b) {
  let m = fit(a, b, lookAlikes(a, b));
  if (!m.H) return m;
  for (let round = 0; round < 2; round++) {
    const pairs = guided(a, b, m.H), m2 = fit(a, b, pairs, 11 + round);
    if (!m2.H || m2.inliers <= m.inliers) break;
    m = m2;
  }
  m.at = m.idx.map(i => i);       // (kept for callers that want the agreeing pairs)
  return m;
}

const mulH = (A, B) => { const C = new Array(9); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) C[r * 3 + c] = A[r * 3] * B[c] + A[r * 3 + 1] * B[3 + c] + A[r * 3 + 2] * B[6 + c]; return C; };

// ---------- the card's own frame ----------
// Official pictures are all the whole card, edge to edge, so every candidate is read on one shared grid over the
// card (0…1 across, 0…1 down) with no fitting between them. Two grids: fine (120 x 168, a cell is ~3 px of a
// 400-wide picture: enough for a "WINNER" stamp or a line of text) and coarse (60 x 84, each cell 2 x 2 fine ones).
const FW = 120, FH = 168, GW = 60, GH = 84;
// each cell minus the average of its neighbourhood: the broad light and shade taken out. Two different drawings often
// share "bright sky above, dark ground below"; what they never share is where the lines are.
function detail(g, ok, W, H, L) {
  const d = new Float32Array(W * H), sum = new Float64Array((W + 1) * (H + 1)), cnt = new Int32Array((W + 1) * (H + 1));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, a = (y + 1) * (W + 1) + x + 1;
    sum[a] = (ok[i] ? g[i] : 0) + sum[a - 1] + sum[a - W - 1] - sum[a - W - 2];
    cnt[a] = ok[i] + cnt[a - 1] + cnt[a - W - 1] - cnt[a - W - 2];
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (!ok[i]) continue;
    const x0 = Math.max(0, x - L), x1 = Math.min(W, x + L + 1), y0 = Math.max(0, y - L), y1 = Math.min(H, y + L + 1);
    const A = y1 * (W + 1) + x1, B = y0 * (W + 1) + x1, C = y1 * (W + 1) + x0, D = y0 * (W + 1) + x0, n = cnt[A] - cnt[B] - cnt[C] + cnt[D];
    d[i] = n ? g[i] - (sum[A] - sum[B] - sum[C] + sum[D]) / n : 0;
  }
  return d;
}
// A picture read on the card's grids. Hn takes a spot on the card (0…1, 0…1) to the picture's pixels; null = the
// picture IS the card. glare: leave out blown-out cells (a camera's reflection says nothing about the card).
// -> { fine: { g, rgb, ok, d }, coarse: { g, rgb, ok, d } }
function gridsOf(pic, Hn, glare) {
  const { w, h, rgba } = pic, n = FW * FH, g = new Float32Array(n), rgb = new Float32Array(n * 3), ok = new Uint8Array(n);
  for (let gy = 0; gy < FH; gy++) for (let gx = 0; gx < FW; gx++) {
    const u = (gx + 0.5) / FW, v = (gy + 0.5) / FH;
    let px = u * w - 0.5, py = v * h - 0.5;
    if (Hn) { const z = Hn[6] * u + Hn[7] * v + Hn[8]; if (z <= 1e-9) continue; px = (Hn[0] * u + Hn[1] * v + Hn[2]) / z; py = (Hn[3] * u + Hn[4] * v + Hn[5]) / z; }
    const xi = Math.round(px), yi = Math.round(py);
    if (xi < 1 || yi < 1 || xi >= w - 1 || yi >= h - 1) continue;
    // a small average: two pictures of one card are never sharp in the same way
    let r = 0, gg = 0, b = 0;
    for (let dy = -1; dy <= 1; dy++) { let p = ((yi + dy) * w + xi - 1) * 4; for (let dx = 0; dx < 3; dx++, p += 4) { r += rgba[p]; gg += rgba[p + 1]; b += rgba[p + 2]; } }
    const i = gy * FW + gx;
    r /= 9; gg /= 9; b /= 9;
    if (glare && r > 247 && gg > 247 && b > 247) continue;
    rgb[i * 3] = r; rgb[i * 3 + 1] = gg; rgb[i * 3 + 2] = b; g[i] = (r * 77 + gg * 150 + b * 29) / 256; ok[i] = 1;
  }
  const cn = GW * GH, cg = new Float32Array(cn), crgb = new Float32Array(cn * 3), cok = new Uint8Array(cn);
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
    let k = 0, s = 0, r = 0, gg = 0, b = 0;
    for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) { const i = (y * 2 + dy) * FW + x * 2 + dx; if (ok[i]) { k++; s += g[i]; r += rgb[i * 3]; gg += rgb[i * 3 + 1]; b += rgb[i * 3 + 2]; } }
    if (k < 3) continue;
    const c = y * GW + x; cg[c] = s / k; crgb[c * 3] = r / k; crgb[c * 3 + 1] = gg / k; crgb[c * 3 + 2] = b / k; cok[c] = 1;
  }
  return { fine: { g, rgb, ok, d: detail(g, ok, FW, FH, 5) }, coarse: { g: cg, rgb: crgb, ok: cok, d: detail(cg, cok, GW, GH, 5) } };
}
// how alike two coarse grids are over the cells in use: shape = zero-mean correlation of the detail (-1…1),
// colour = 1 - the average difference in each cell's share of red / green / blue, with the light evened out
const CW = 6, CH = 8;
function alike(A, B, use) {
  const N = GW * GH;
  let n = 0, ma = 0, mb = 0;
  for (let i = 0; i < N; i++) if (use[i] && A.ok[i] && B.ok[i]) { n++; ma += A.d[i]; mb += B.d[i]; }
  if (n < 40) return { shape: 0, colour: null, cells: n };
  ma /= n; mb /= n;
  let sab = 0, saa = 0, sbb = 0;
  for (let i = 0; i < N; i++) if (use[i] && A.ok[i] && B.ok[i]) { const x = A.d[i] - ma, y = B.d[i] - mb; sab += x * y; saa += x * x; sbb += y * y; }
  const shape = saa > 1e-6 && sbb > 1e-6 ? sab / Math.sqrt(saa * sbb) : 0;
  const sa = [0, 0, 0], sb = [0, 0, 0], ca = new Float32Array(CW * CH * 3), cb = new Float32Array(CW * CH * 3), cnt = new Uint16Array(CW * CH);
  for (let gy = 0; gy < GH; gy++) for (let gx = 0; gx < GW; gx++) {
    const i = gy * GW + gx;
    if (!(use[i] && A.ok[i] && B.ok[i])) continue;
    const c = Math.floor(gy * CH / GH) * CW + Math.floor(gx * CW / GW);
    for (let ch = 0; ch < 3; ch++) { ca[c * 3 + ch] += A.rgb[i * 3 + ch]; cb[c * 3 + ch] += B.rgb[i * 3 + ch]; }
    cnt[c]++;
  }
  // even out the light over ALL the cells both can see, not only the ones in use (else a recolour hides itself)
  for (let i = 0; i < N; i++) if (A.ok[i] && B.ok[i]) for (let ch = 0; ch < 3; ch++) { sa[ch] += A.rgb[i * 3 + ch]; sb[ch] += B.rgb[i * 3 + ch]; }
  let dist = 0, cells = 0;
  for (let c = 0; c < CW * CH; c++) {
    if (cnt[c] < 6) continue;
    const va = [0, 1, 2].map(ch => ca[c * 3 + ch] / cnt[c]), vb = [0, 1, 2].map(ch => cb[c * 3 + ch] / cnt[c] * (sb[ch] > 0 ? sa[ch] / sb[ch] : 1));
    const ta = va[0] + va[1] + va[2] + 1, tb = vb[0] + vb[1] + vb[2] + 1;
    dist += Math.abs(va[0] / ta - vb[0] / tb) + Math.abs(va[1] / ta - vb[1] / tb) + Math.abs(va[2] / ta - vb[2] / tb); cells++;
  }
  return { shape, colour: cells ? 1 - Math.min(1, dist / cells * 5) : null, cells: n };
}

// ---------- "SAMPLE" ----------
// Many official pictures carry a big see-through white "SAMPLE" across the middle that the real card doesn't have,
// in two typefaces, several sizes and places. It is found without knowing its shape: where picture A looks like
// picture B washed towards white, in a band as wide and as tall as that word. B is another picture of the same
// drawing, or the photo itself. A stamp ("WINNER", "Pre-Release") is far too small to be taken for it.
// gain: B's red / green / blue brought to A's light first. -> Uint8Array over the fine grid, or null when there is none
function washed(A, B, gain) {
  const N = FW * FH, m = new Uint8Array(N);
  let any = 0;
  for (let i = 0; i < N; i++) {
    if (!A.ok[i] || !B.ok[i]) continue;
    const wa = Math.min(A.rgb[i * 3], A.rgb[i * 3 + 1], A.rgb[i * 3 + 2]);
    if (wa < 105) continue;
    const wb = gain ? Math.min(B.rgb[i * 3] * gain[0], B.rgb[i * 3 + 1] * gain[1], B.rgb[i * 3 + 2] * gain[2]) : Math.min(B.rgb[i * 3], B.rgb[i * 3 + 1], B.rgb[i * 3 + 2]);
    if (wa - wb >= 30) { m[i] = 1; any++; }
  }
  if (any < N * 0.003) return null;
  // The word's letters are tall and all one height: upright strokes (the stems of M, P, L, E) at least 8 cells
  // high that start and end on the same rows, three or more of them side by side. Lines of text, a stamp or a
  // logo have nothing like it (their letters are 3 or 4 cells high). A thin typeface's stroke can straddle two
  // columns and break for a cell, so strokes are followed a column either side and over a one-cell gap.
  const at = (x, y) => m[y * FW + x] || (x > 0 && m[y * FW + x - 1]) || (x < FW - 1 && m[y * FW + x + 1]);
  const runs = [];
  for (let x = 0; x < FW; x++) for (let y = 0; y < FH; y++) {
    if (!m[y * FW + x]) continue;
    let e = y;
    for (;;) { if (e + 1 < FH && at(x, e + 1)) e++; else if (e + 2 < FH && at(x, e + 2)) e += 2; else break; }
    if (e - y + 1 >= 8 && e - y + 1 <= FH * 0.2 && y > FH * 0.12 && e < FH * 0.9) runs.push([x, y, e]);
    y = e;
  }
  if (runs.length < 3) return null;
  let band = null;
  for (const [, y0, y1] of runs) {
    const mates = runs.filter(r => Math.abs(r[1] - y0) <= 2 && Math.abs(r[2] - y1) <= 2), xs = [...new Set(mates.map(r => r[0]))].sort((p, q) => p - q);
    let stems = 0, last = -9; for (const x of xs) { if (x - last > 3) stems++; last = x; }
    if (stems >= 3 && xs[xs.length - 1] - xs[0] >= FW * 0.14 && (!band || stems > band.stems)) band = { y0: Math.min(...mates.map(r => r[1])), y1: Math.max(...mates.map(r => r[2])), stems, x0: xs[0], x1: xs[xs.length - 1] };
  }
  if (!band) return null;
  // the letters: washed-out patches about as tall as the band, on its rows, as far sideways as the word can reach
  // (it sits about the middle of the card). Small patches on the same rows are left alone: they can be a stamp.
  const tall = band.y1 - band.y0 + 1, reach = Math.max(FW / 2 - band.x0, band.x1 - FW / 2) + tall * 1.3 + 3;
  const xa = Math.max(0, Math.floor(FW / 2 - reach)), xb = Math.min(FW - 1, Math.ceil(FW / 2 + reach)), ya = Math.max(0, band.y0 - 4), yb = Math.min(FH - 1, band.y1 + 4);
  const out = new Uint8Array(N), seen = new Uint8Array(N), stack = [];
  let found = 0;
  for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) {
    const s0 = y * FW + x;
    if (!m[s0] || seen[s0]) continue;
    const cells = []; let top = FH, bot = 0;
    stack.push(s0); seen[s0] = 1;
    while (stack.length) {
      const c = stack.pop(), cx = c % FW, cy = (c - cx) / FW;
      cells.push(c); if (cy < top) top = cy; if (cy > bot) bot = cy;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = cx + dx, yy = cy + dy; if (xx < xa || yy < ya || xx > xb || yy > yb) continue; const q = yy * FW + xx; if (m[q] && !seen[q]) { seen[q] = 1; stack.push(q); } }
    }
    if (bot - top + 1 < tall * 0.55) continue;
    for (const c of cells) { const cx = c % FW, cy = (c - cx) / FW; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = cx + dx, yy = cy + dy; if (xx >= 0 && yy >= 0 && xx < FW && yy < FH) out[yy * FW + xx] = 1; } found++; }
  }
  return found ? out : null;
}
const coarseOf = fineMask => { const c = new Uint8Array(GW * GH); if (fineMask) for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) if (fineMask[y * FW + x]) c[(y >> 1) * GW + (x >> 1)] = 1; return c; };
// red / green / blue of B brought to A's light, over the cells both can see
function lightOf(A, B, N, skip) {
  const sa = [0, 0, 0], sb = [0, 0, 0];
  for (let i = 0; i < N; i++) if (A.ok[i] && B.ok[i] && !(skip && skip[i])) for (let ch = 0; ch < 3; ch++) { sa[ch] += A.rgb[i * 3 + ch]; sb[ch] += B.rgb[i * 3 + ch]; }
  return [0, 1, 2].map(ch => (sb[ch] > 0 ? sa[ch] / sb[ch] : 1));
}

// ---------- the answer ----------
// a picture ready to compare. side: the longest side its corners are looked for at (the pixels themselves are kept
// whole: the grids above read them at full size, which is what makes a small stamp readable)
export function prepare(rgba, w, h, max, side) {
  const gray = toGray(rgba, w, h), s = side ? Math.min(1, side / Math.max(w, h)) : 1;
  if (s >= 0.999) return { w, h, gray, rgba, f: features(gray, w, h, max) };
  const sw = Math.max(48, Math.round(w * s)), sh = Math.max(48, Math.round(h * s)), f = features(shrinkGray(gray, w, h, sw, sh), sw, sh, max);
  const kx = w / sw, ky = h / sh;
  for (let i = 0; i < f.n; i++) { f.x[i] = (f.x[i] + 0.5) * kx - 0.5; f.y[i] = (f.y[i] + 0.5) * ky - 0.5; f.size[i] *= kx; }
  f.w = w; f.h = h;
  return { w, h, gray, rgba, f };
}
export const MATCH = {
  min_inliers: 12, differ: 22, min_art: 0.4, min_whole: 0.35, min_colour: 0.3, same_art: 0.12, colour_far: 0.3, clear: 0.15,
  same_drawing: 0.3,      // two pictures are one drawing when fewer than this share of their cells differ,
  same_lines: 0.65,       // or when their lines follow each other this closely whatever the colours (checked on 2,756 real pairs)
  part_cells: 45,         // fine cells two pictures of one drawing must differ in before the photo is asked which it shows
  part_shape: 0.25, part_colour: 0.15, part_min: 0.4, part_veto: 0.3, part_small: 200,
};

// Which pictures are one drawing, and what tells the pictures of one drawing apart.
// Versions of one card share the frame, the name, the text box and the number, so on those parts every candidate
// "matches" every photo. Two steps:
//   drawings  candidates whose pictures are the same drawing are put in one set (a reprint, a stamped prize version,
//             the Japanese printing, a gold or red recolour). The photo is first matched to a drawing, on the cells
//             where the drawings differ.
//   parts     inside a set, every pair of pictures is laid over each other on the fine grid: the cells where they
//             differ are the stamp, the text's language, the recoloured parts. The photo is then asked, pair by
//             pair, which of the two it shows there.
// -> { grids, sets: [[index…]], setOf: [set index per candidate], parts: [{ mask, cells, whole, twins, sample }], pairs }
export function tellApart(refs, rules = MATCH) {
  const n = refs.length, grids = refs.map(r => gridsOf(r, null, false)), CN = GW * GH, FN = FW * FH;
  const sample = refs.map(() => null), far = new Map(), same = refs.map(() => []);
  const key = (i, j) => (i < j ? i * n + j : j * n + i);
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const A = grids[i], B = grids[j];
    let wi = washed(A.fine, B.fine), wj = washed(B.fine, A.fine);
    const skip = coarseOf(wi);
    if (wj) { const c = coarseOf(wj); for (let k = 0; k < CN; k++) if (c[k]) skip[k] = 1; }
    // the word covers a few per cent of the card. More than that "washed out" is two different drawings, one of
    // them light where the other is dark, not a watermark: nothing is set aside then
    if (skip.reduce((a, b) => a + b, 0) > CN * 0.16) { skip.fill(0); wi = wj = null; }
    // a coarse cell tells them apart when its brightness or its colour differs, and its neighbours' do too: a lone
    // cell along a shared edge (the text box, the border) only means the two pictures sit a hair apart
    let s = 0, t = 0, both = 0;
    for (let c = 0; c < CN; c++) if (A.coarse.ok[c] && B.coarse.ok[c] && !skip[c]) { s += A.coarse.g[c]; t += B.coarse.g[c]; both++; }
    const gain = t > 0 ? s / t : 1, raw = new Uint8Array(CN), d = new Uint8Array(CN);
    for (let c = 0; c < CN; c++) {
      if (!A.coarse.ok[c] || !B.coarse.ok[c] || skip[c]) continue;
      let f = Math.abs(A.coarse.g[c] - B.coarse.g[c] * gain) > rules.differ;
      if (!f) {
        const a = A.coarse.rgb, b = B.coarse.rgb, ta = a[c * 3] + a[c * 3 + 1] + a[c * 3 + 2] + 1, tb = b[c * 3] + b[c * 3 + 1] + b[c * 3 + 2] + 1;
        f = Math.abs(a[c * 3] / ta - b[c * 3] / tb) + Math.abs(a[c * 3 + 1] / ta - b[c * 3 + 1] / tb) + Math.abs(a[c * 3 + 2] / ta - b[c * 3 + 2] / tb) > 0.09;
      }
      raw[c] = f ? 1 : 0;
    }
    let differ = 0;
    for (let y = 1; y < GH - 1; y++) for (let x = 1; x < GW - 1; x++) {
      const c = y * GW + x;
      if (!raw[c]) continue;
      let nb = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) nb += raw[c + dy * GW + dx];
      if (nb >= 7) { d[c] = 1; differ++; }
    }
    const shape = alike(A.coarse, B.coarse, skip.map(v => 1 - v)).shape, share = both ? differ / both : 1;
    // the same lines in the drawing itself: the upper part of the card, away from the text box, the name and the
    // frame that every version shares (those alone make two different drawings look 0.7 alike)
    const top = new Uint8Array(CN);
    for (let y = Math.round(GH * 0.07); y < GH * 0.58; y++) for (let x = Math.round(GW * 0.09); x < GW * 0.91; x++) if (!skip[y * GW + x]) top[y * GW + x] = 1;
    const lines = alike(A.coarse, B.coarse, top).shape;
    far.set(key(i, j), { d, share, shape, lines, wi, wj });
    // one drawing: little differs, or the lines are the same and only the colours or the finish differ (a gold
    // or silver version, a prize card's foil)
    // (few differing cells alone isn't enough: two light drawings on one frame differ in under 30% of their cells)
    if (lines >= rules.same_lines || (share < rules.same_drawing && shape > 0.3 && lines >= 0.4)) {
      same[i].push(j); same[j].push(i);
      if (wi) { sample[i] = sample[i] || new Uint8Array(FN); for (let k = 0; k < FN; k++) if (wi[k]) sample[i][k] = 1; }
      if (wj) { sample[j] = sample[j] || new Uint8Array(FN); for (let k = 0; k < FN; k++) if (wj[k]) sample[j][k] = 1; }
    }
  }
  // a picture's detail is each cell against its neighbourhood, so a big white word drags the cells around it too:
  // worked out again with the word's own cells left out of every neighbourhood
  for (let i = 0; i < n; i++) {
    if (!sample[i]) continue;
    const F = grids[i].fine, C = grids[i].coarse, own = coarseOf(sample[i]);
    F.d = detail(F.g, F.ok.map((v, k) => (v && !sample[i][k] ? 1 : 0)), FW, FH, 5);
    C.d = detail(C.g, C.ok.map((v, k) => (v && !own[k] ? 1 : 0)), GW, GH, 5);
  }
  // sets of one drawing (linked through any member)
  const setOf = new Int32Array(n).fill(-1), sets = [];
  for (let i = 0; i < n; i++) {
    if (setOf[i] >= 0) continue;
    const set = [], todo = [i]; setOf[i] = sets.length;
    while (todo.length) { const a = todo.pop(); set.push(a); for (const b of same[a]) if (setOf[b] < 0) { setOf[b] = sets.length; todo.push(b); } }
    sets.push(set.sort((a, b) => a - b));
  }
  // what tells each candidate's drawing from the other drawings (coarse cells)
  const parts = refs.map((r, i) => {
    const mask = new Uint8Array(CN);
    let others = 0;
    for (let j = 0; j < n; j++) { if (setOf[j] === setOf[i]) continue; others++; const f = far.get(key(i, j)); for (let c = 0; c < CN; c++) if (f.d[c]) mask[c] = 1; }
    const own = coarseOf(sample[i]);
    let cells = 0;
    for (let c = 0; c < CN; c++) { if (own[c]) mask[c] = 0; cells += mask[c]; }
    const whole = !others || cells < CN * 0.08;
    if (whole) for (let c = 0; c < CN; c++) mask[c] = own[c] ? 0 : 1;
    return { mask, cells, whole, twins: [], sample: sample[i], seen: own.reduce((a, b) => a + b, 0) };
  });
  // what tells two pictures of one drawing apart (fine cells): { cells: Int32Array, hue: how much of it is colour }
  const pairs = new Map();
  for (const set of sets) for (let x = 0; x < set.length; x++) for (let y = x + 1; y < set.length; y++) {
    const i = set[x], j = set[y], A = grids[i].fine, B = grids[j].fine, f = far.get(key(i, j));
    const skip = new Uint8Array(FN);
    for (const w of [f.wi, f.wj, sample[i], sample[j]]) if (w) for (let k = 0; k < FN; k++) if (w[k]) skip[k] = 1;
    const gain = lightOf(A, B, FN, skip), raw = new Uint8Array(FN);
    // a cell's detail is measured against its neighbourhood: near a "SAMPLE" that neighbourhood isn't the same in
    // the two pictures, so there only the colours themselves are compared
    const near = new Uint8Array(FN);
    for (let k = 0; k < FN; k++) if (skip[k]) { const x = k % FW, y = (k - x) / FW; for (let yy = Math.max(0, y - 5); yy <= Math.min(FH - 1, y + 5); yy++) for (let xx = Math.max(0, x - 5); xx <= Math.min(FW - 1, x + 5); xx++) near[yy * FW + xx] = 1; }
    for (let k = 0; k < FN; k++) {
      if (!A.ok[k] || !B.ok[k] || skip[k]) continue;
      const a0 = A.rgb[k * 3], a1 = A.rgb[k * 3 + 1], a2 = A.rgb[k * 3 + 2], b0 = B.rgb[k * 3] * gain[0], b1 = B.rgb[k * 3 + 1] * gain[1], b2 = B.rgb[k * 3 + 2] * gain[2];
      if (Math.abs(a0 - b0) + Math.abs(a1 - b1) + Math.abs(a2 - b2) > 84 || (!near[k] && Math.abs(A.d[k] - B.d[k]) > 20)) raw[k] = 1;
    }
    const cells = [];
    for (let yy = 1; yy < FH - 1; yy++) for (let xx = 1; xx < FW - 1; xx++) {
      const k = yy * FW + xx;
      if (!raw[k]) continue;
      let nb = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) nb += raw[k + dy * FW + dx];
      if (nb >= 4) cells.push(k);
    }
    if (cells.length < rules.part_cells) { parts[i].twins.push(j); parts[j].twins.push(i); continue; }
    pairs.set(key(i, j), { cells: Int32Array.from(cells), gain });
  }
  return { grids, sets, setOf, parts, pairs, n };
}

// Which of two pictures of one drawing the photo shows, on the cells where the two differ. The photo's grid P was
// read through the drawing's mapping, which can sit a cell or two off: every small shift is tried and the best kept.
// PdA, PdB: the photo's detail worked out the way each picture's was (a "SAMPLE" on our picture left out of the
// neighbourhoods). lightA, lightB: the photo's red / green / blue brought to each picture's own light (so a gold version isn't
// "corrected" into the silver one before the two are compared).
// -> fa, fb: how well the photo's lines follow A's and B's there (-1…1); colour: whose colours it has, -1 (B) … 1 (A)
// Checked on 3,465 real pairs (17 Dec 2026): colour at 0.15 was right 88% and wrong 0.14%; "least left unexplained"
// was tried for the lines and dropped (a slightly slipped stamp fits worse than no stamp at all: 1% wrong).
function whichOf(P, A, B, pair, lightA, lightB, PdA, PdB) {
  const cells = pair.cells, m = cells.length, N = FW * FH;
  let fa = -1, fb = -1, n0 = 0;
  for (let sy = -2; sy <= 2; sy++) for (let sx = -2; sx <= 2; sx++) {
    const sh = sy * FW + sx;
    let n = 0, pp = 0, qq = 0, pa = 0, pb = 0, aa = 0, bb = 0;
    for (let q = 0; q < m; q++) {
      const c = cells[q], p = c + sh, x = (c % FW) + sx;
      if (x < 0 || x >= FW || p < 0 || p >= N || !P.ok[p]) continue;
      const pa1 = PdA[p], pb1 = PdB[p], ad = A.d[c], bd = B.d[c];
      pp += pa1 * pa1; qq += pb1 * pb1; pa += pa1 * ad; pb += pb1 * bd; aa += ad * ad; bb += bd * bd; n++;
    }
    if (n < m * 0.6) continue;
    const za = pa / Math.sqrt(pp * aa + 1e-6), zb = pb / Math.sqrt(qq * bb + 1e-6);
    if (za > fa) fa = za;
    if (zb > fb) fb = zb;
    if (!sx && !sy) n0 = n;
  }
  let n = 0, ca = 0, cb = 0;
  for (let q = 0; q < m; q++) {
    const c = cells[q];
    if (!P.ok[c]) continue;
    const p0 = P.rgb[c * 3], p1 = P.rgb[c * 3 + 1], p2 = P.rgb[c * 3 + 2];
    const r = p0 * lightA[0], g = p1 * lightA[1], b = p2 * lightA[2], t = r + g + b + 1, r2 = p0 * lightB[0], g2 = p1 * lightB[1], b2 = p2 * lightB[2], t2 = r2 + g2 + b2 + 1;
    const a0 = A.rgb[c * 3], a1 = A.rgb[c * 3 + 1], a2 = A.rgb[c * 3 + 2], ta = a0 + a1 + a2 + 1;
    const b0 = B.rgb[c * 3], b1 = B.rgb[c * 3 + 1], b2b = B.rgb[c * 3 + 2], tb = b0 + b1 + b2b + 1;
    ca += Math.abs(r / t - a0 / ta) + Math.abs(g / t - a1 / ta) + Math.abs(b / t - a2 / ta);
    cb += Math.abs(r2 / t2 - b0 / tb) + Math.abs(g2 / t2 - b1 / tb) + Math.abs(b2 / t2 - b2b / tb); n++;
  }
  if (!n || fa === -1) return { fa: 0, fb: 0, colour: 0, n: 0 };
  // a floor under both: two near-perfect fits are a tie, not a win for the one a hair nearer
  return { fa, fb, colour: (cb - ca) / (ca + cb + 0.03 * n), n: n0 };
}

// A candidate's picture, kept at full size; its corners are only looked for if it turns out to lead a drawing
export const refSide = 560, photoSide = 1100;      // longest side the pixels are kept at (corners: SIDE_REF / SIDE_PHOTO)
export const prepareRef = (k, rgba, w, h) => ({ k, w, h, rgba, gray: null, f: null });
export const preparePhoto = (rgba, w, h) => prepare(rgba, w, h, 800, SIDE_PHOTO);
const lazyF = r => r.f || (r.f = prepare(r.rgba, r.w, r.h, 500, SIDE_REF).f);
// refs: [prepareRef()…], photo: preparePhoto(). apart: tellApart(refs), reusable for the same refs.
// (dbg: an array to collect each pair's figures in, for the bench.)
// -> { status: 'match' | 'unsure' | 'none', k, group: [k…], results: [{ k, inliers, art, whole, colour, part }], why }
//   match   the photo shows this picture (group lists the printings that can't be told from it, when there are any)
//   unsure  a card of this kind is in the photo, but which picture isn't clear
//   none    the photo doesn't show any of these
export function matchPhoto(refs, photo, apart, rules = MATCH, dbg = null) {
  // miss: the photo doesn't show any of these pictures (as far as can be told), rather than "can't choose"
  const none = why => ({ status: 'none', k: null, group: [], results: [], why, miss: true });
  if (!refs.length) return none('no pictures to compare with');
  const ap = apart && apart.sets ? apart : tellApart(refs, rules), CN = GW * GH, all = new Uint8Array(CN).fill(1);
  // one mapping per drawing: the photo against the set's cleanest picture (no "SAMPLE" over it, if there is one)
  const lead = ap.sets.map(set => set.reduce((a, b) => (ap.parts[b].seen < ap.parts[a].seen ? b : a), set[0]));
  const fits = lead.map(i => align(lazyF(refs[i]), photo.f));
  let top = 0;
  fits.forEach((m, s) => { if (m.inliers > fits[top].inliers) top = s; });
  const blank = refs.map((r, i) => ({ k: r.k, inliers: fits[ap.setOf[i]].inliers, art: 0, whole: 0, colour: null, part: null }));
  if (!fits[top].H || fits[top].inliers < rules.min_inliers) return { ...none('the card wasn’t found in the photo'), results: blank };
  // card (0…1) -> photo, per drawing. Every official picture is the whole card, so a drawing with a weak mapping of
  // its own (little in common with the photo) borrows the best one
  const toCard = i => [refs[i].w, 0, 0, 0, refs[i].h, 0, 0, 0, 1];
  const Hn = fits.map((m, s) => { const own = m.H && m.inliers >= Math.max(rules.min_inliers, fits[top].inliers * 0.5); const src = own ? s : top; return mulH(fits[src].H, toCard(lead[src])); });
  const seen = Hn.map(H => gridsOf(photo, H, true));
  // Every picture of a drawing is set against the photo through that drawing's mapping, on the cells where it
  // differs from the other drawings; the drawing scores as its best-fitting picture (its pictures can differ a
  // good deal among themselves: a prize version redrawn on one side, a gold one, one with "SAMPLE" over it).
  const each = refs.map((r, i) => {
    const s = ap.setOf[i], G = ap.grids[i], P = seen[s], part = ap.parts[i];
    // the picture's own "SAMPLE", and anything of the kind the photo shows it to have
    const mask = Uint8Array.from(part.mask), every = Uint8Array.from(all), w = coarseOf(washed(G.fine, P.fine, lightOf(G.fine, P.fine, FW * FH)));
    const own = coarseOf(part.sample);
    for (let c = 0; c < CN; c++) if (w[c] || own[c]) { mask[c] = 0; every[c] = 0; }
    const whole = alike(G.coarse, P.coarse, every), art = part.whole ? whole : alike(G.coarse, P.coarse, mask);
    return { art: art.shape, whole: whole.shape, colour: art.colour, cells: art.cells };
  });
  const score = ap.sets.map(set => { const i = set.reduce((a, c) => (each[c].art > each[a].art ? c : a), set[0]); return { ...each[i], colour: set.reduce((m, c) => (each[c].colour != null && (m == null || each[c].colour > m) ? each[c].colour : m), null) }; });
  const results = refs.map((r, i) => ({ k: r.k, inliers: fits[ap.setOf[i]].inliers, art: each[i].art, whole: each[i].whole, colour: each[i].colour, cells: each[i].cells, part: null }));
  const order = score.map((x, s) => s).sort((a, b) => score[b].art - score[a].art), b = order[0], best = score[b];
  if (best.art < rules.min_art || best.whole < rules.min_whole || (best.colour != null && best.colour < rules.min_colour)) return { status: fits[top].inliers >= rules.min_inliers * 2 ? 'unsure' : 'none', k: null, group: [], results, miss: true, why: 'a card is there, but its picture isn’t one of these' };
  // a rival is another drawing that fits nearly as well in shape AND isn't plainly the wrong colours
  const tied = order.filter(s => s === b || score[s].art >= best.art - rules.same_art);
  const next = order.find(s => !tied.includes(s) && !(best.colour != null && score[s].colour != null && best.colour - score[s].colour >= rules.colour_far));
  if (next != null && score[next].art > best.art - rules.clear) return { status: 'unsure', k: null, group: tied.flatMap(s => ap.sets[s]).map(i => refs[i].k), results, why: 'two different pictures both fit' };
  // inside the drawing: every pair of its pictures that differ somewhere is put to the photo
  let group = tied.flatMap(s => ap.sets[s]), sure = null;
  const P = seen[b].fine, out = new Set(), won = new Map();
  if (tied.length === 1 && group.length > 1) {
    const lights = new Map(), L = i => lights.get(i) || lights.set(i, lightOf(ap.grids[i].fine, P, FW * FH)).get(i), least = new Map();
    const details = new Map(), D = i => { const w = ap.parts[i].sample; return !w ? P.d : details.get(i) || details.set(i, detail(P.g, P.ok.map((v, k) => (v && !w[k] ? 1 : 0)), FW, FH, 5)).get(i); };
    for (let x = 0; x < group.length; x++) for (let y = x + 1; y < group.length; y++) {
      const i = group[x], j = group[y], pair = ap.pairs.get(i < j ? i * ap.n + j : j * ap.n + i);
      if (!pair) continue;
      const w = whichOf(P, ap.grids[i].fine, ap.grids[j].fine, pair, L(i), L(j), D(i), D(j)), z = w.fa - w.fb;
      // Colour first (a gold stamp on red, a recoloured frame: it survives blur and a cell of slip), then the
      // lines (which picture's the photo follows there). The two must not disagree.
      // A small difference (a stamp is 60 to 300 cells) has to be twice as clear: on 550 such real pairs the plain
      // lines were wrong 5 times, the doubled ones never (and still decided 85% of them).
      const need = pair.cells.length < rules.part_small ? 2 : 1, tc = rules.part_colour * need, ts = rules.part_shape * need;
      const c = w.colour >= tc ? 1 : w.colour <= -tc ? -1 : 0;
      const d = z >= ts && w.fa >= rules.part_min ? 1 : z <= -ts && w.fb >= rules.part_min ? -1 : 0;
      const say = !w.n || (c && d && c !== d) ? 0 : c ? (z * c > -rules.part_veto ? c : 0) : d ? (w.colour * d > -0.05 ? d : 0) : 0;
      if (dbg) dbg.push({ a: refs[i].k, b: refs[j].k, cells: pair.cells.length, colour: +w.colour.toFixed(3), fa: +w.fa.toFixed(3), fb: +w.fb.toFixed(3), say });
      if (!say) continue;
      const win = say > 0 ? i : j, how = Math.max(Math.abs(w.colour) / tc, Math.abs(z) / ts);
      out.add(say > 0 ? j : i);
      won.set(win, (won.get(win) || 0) + Math.abs(z) + Math.abs(w.colour));
      least.set(win, Math.min(least.get(win) ?? 9, how));
    }
    const left = group.filter(i => !out.has(i));
    if (left.length) { group = left.sort((x, y) => (won.get(y) || 0) - (won.get(x) || 0)); sure = least.get(group[0]) ?? null; }
  }
  for (const i of group) results[i].part = won.get(i) || 0;
  // by: what settled it ('drawing' = the artwork itself, 'part' = a stamp, the text or the colours of one drawing).
  // sure: for 'part', how far past the line the weakest deciding pair was (1 = just over; null = no pair decided)
  // drawing: every candidate with this artwork, whatever the stamp, text or colours
  return { status: 'match', k: refs[group[0]].k, group: group.map(i => refs[i].k), drawing: tied.flatMap(t => ap.sets[t]).map(i => refs[i].k), results, by: sure == null ? 'drawing' : 'part', sure,
    why: group.length > 1 ? 'the same artwork is on several printings' : sure == null ? 'one clear match' : 'told apart by a stamp, the text or the colours' };
}

// The photo against the number that was read and, when its picture is plainly not that card, against the numbers
// it is most often misread for (one digit off). Tiny digits get misread the same way twice (4 as 1, 9 as 3 or 0),
// so two agreeing reads are no proof; the picture is. Measured 17 Dec 2026: a photo set against a different card's
// pictures was never called a match (0 of 150).
//   refsOf(number) -> { refs, apart } (or a promise of it); alts: other numbers to try, likeliest first
// -> matchPhoto's answer for the number read, plus: other = the number the picture really is (when one of alts
//    matches), tried = how many others were looked at
export async function matchNumber(shot, number, alts, refsOf, rules = MATCH) {
  const mine = await refsOf(number);
  const m = mine && mine.refs.length ? matchPhoto(mine.refs, shot, mine.apart, rules) : { status: 'off', k: null, group: [], results: [], why: 'no pictures to compare with' };
  if (!m.miss) return { ...m, number, other: null, tried: 0 };
  let hit = null, tried = 0;
  for (const alt of alts || []) {
    const r = await refsOf(alt);
    if (!r || !r.refs.length) continue;
    tried++;
    const a = matchPhoto(r.refs, shot, r.apart, rules);
    if (a.status === 'match') { hit = { ...a, number: alt }; break; }     // (two numbers never both fit one photo)
  }
  return hit ? { ...hit, other: hit.number, read: number, tried } : { ...m, number, other: null, tried };
}

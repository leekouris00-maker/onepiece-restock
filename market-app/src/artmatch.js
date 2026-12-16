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
//      every candidate "matches". The candidates' own pictures are laid over each other to find the cells where
//      they differ (the drawing), and which candidates are the very same picture (reprints).
//   6. matchPhoto(): the photo is pulled flat onto each candidate and compared on those cells only: fine detail
//      (correlation of each cell against its neighbourhood, 60 x 84 cells) and colour (a 6 x 8 grid, with the
//      light evened out). Colour is what separates a red or gold version of the same drawing. The answer is the
//      candidate that fits, every printing that shares its artwork, or "not sure" / "none of these".
// tests-web/unit/artmatch.test.mjs runs it on tilted, turned, re-lit photos of test-drawn cards. When written it was
// also run beside OpenCV's own ORB on 114 harder photos: it found the card in 111 (OpenCV 112) and named the right
// printing in 109 with none named wrongly.

const LEVELS = 8, SCALE = 1.2, EDGE = 19, PATCH = 15, FAST_T = 18;
export const SIDE_REF = 320, SIDE_PHOTO = 640;      // longest side a picture is worked on at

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

// ---------- the photo pulled flat and compared ----------
const GW = 60, GH = 84, CW = 6, CH = 8, LOCAL = 5;
const mulH = (A, B) => { const C = new Array(9); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) C[r * 3 + c] = A[r * 3] * B[c] + A[r * 3 + 1] * B[3 + c] + A[r * 3 + 2] * B[6 + c]; return C.map(v => v / (C[8] || 1)); };
// the picture with its broad light and shade taken out: each cell minus the average of its neighbourhood. Two different
// drawings often share "bright sky above, dark ground below"; what they never share is where the lines are.
function detail(g, ok) {
  const d = new Float32Array(GW * GH), sum = new Float64Array((GW + 1) * (GH + 1)), cnt = new Int32Array((GW + 1) * (GH + 1));
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
    const i = y * GW + x, a = (y + 1) * (GW + 1) + x + 1;
    sum[a] = (ok[i] ? g[i] : 0) + sum[a - 1] + sum[a - GW - 1] - sum[a - GW - 2];
    cnt[a] = ok[i] + cnt[a - 1] + cnt[a - GW - 1] - cnt[a - GW - 2];
  }
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
    const i = y * GW + x;
    if (!ok[i]) continue;
    const x0 = Math.max(0, x - LOCAL), x1 = Math.min(GW, x + LOCAL + 1), y0 = Math.max(0, y - LOCAL), y1 = Math.min(GH, y + LOCAL + 1);
    const A = y1 * (GW + 1) + x1, B = y0 * (GW + 1) + x1, C = y1 * (GW + 1) + x0, D = y0 * (GW + 1) + x0, n = cnt[A] - cnt[B] - cnt[C] + cnt[D];
    d[i] = n ? g[i] - (sum[A] - sum[B] - sum[C] + sum[D]) / n : 0;
  }
  return d;
}
// a picture read on the card's own grid through mapping H (null = the picture itself): brightness and colour per cell
function gridOf(pic, H, w, h) {
  const g = new Float32Array(GW * GH), ok = new Uint8Array(GW * GH), rgb = pic.rgba ? new Float32Array(GW * GH * 3) : null;
  for (let gy = 0; gy < GH; gy++) for (let gx = 0; gx < GW; gx++) {
    const rx = (gx + 0.5) / GW * w, ry = (gy + 0.5) / GH * h;
    let px = rx, py = ry;
    if (H) { const z = H[6] * rx + H[7] * ry + H[8]; if (z <= 1e-6) continue; [px, py] = mapPoint(H, rx, ry); }
    const xi = Math.round(px), yi = Math.round(py), i = gy * GW + gx;
    if (xi < 1 || yi < 1 || xi >= pic.w - 1 || yi >= pic.h - 1) continue;
    const p = xi + yi * pic.w;
    // a small average: two pictures of one card are never sharp in the same way
    g[i] = (pic.gray[p] * 4 + pic.gray[p - 1] + pic.gray[p + 1] + pic.gray[p - pic.w] + pic.gray[p + pic.w]) / 8;
    if (rgb) for (let ch = 0; ch < 3; ch++) rgb[i * 3 + ch] = (pic.rgba[p * 4 + ch] * 2 + pic.rgba[(p - 1) * 4 + ch] + pic.rgba[(p + 1) * 4 + ch]) / 4;
    ok[i] = 1;
  }
  return { g, ok, rgb, d: detail(g, ok) };
}
// how alike two grids are over the cells in use: shape = zero-mean correlation of brightness (-1…1),
// colour = 1 - the average difference in each cell's share of red / green / blue, with the light evened out
function alike(A, B, use) {
  let n = 0, ma = 0, mb = 0;
  for (let i = 0; i < GW * GH; i++) if (use[i] && A.ok[i] && B.ok[i]) { n++; ma += A.d[i]; mb += B.d[i]; }
  if (n < 40) return { shape: 0, colour: null, cells: n };
  ma /= n; mb /= n;
  let sab = 0, saa = 0, sbb = 0;
  for (let i = 0; i < GW * GH; i++) if (use[i] && A.ok[i] && B.ok[i]) { const x = A.d[i] - ma, y = B.d[i] - mb; sab += x * y; saa += x * x; sbb += y * y; }
  const shape = saa > 1e-6 && sbb > 1e-6 ? sab / Math.sqrt(saa * sbb) : 0;
  let colour = null;
  if (A.rgb && B.rgb) {
    const sa = [0, 0, 0], sb = [0, 0, 0], ca = new Float32Array(CW * CH * 3), cb = new Float32Array(CW * CH * 3), cnt = new Uint16Array(CW * CH);
    for (let gy = 0; gy < GH; gy++) for (let gx = 0; gx < GW; gx++) {
      const i = gy * GW + gx;
      if (!(use[i] && A.ok[i] && B.ok[i])) continue;
      const c = Math.floor(gy * CH / GH) * CW + Math.floor(gx * CW / GW);
      for (let ch = 0; ch < 3; ch++) { ca[c * 3 + ch] += A.rgb[i * 3 + ch]; cb[c * 3 + ch] += B.rgb[i * 3 + ch]; }
      cnt[c]++;
    }
    // even out the light over ALL the cells both can see, not only the ones in use (else a recolour hides itself)
    for (let i = 0; i < GW * GH; i++) if (A.ok[i] && B.ok[i]) for (let ch = 0; ch < 3; ch++) { sa[ch] += A.rgb[i * 3 + ch]; sb[ch] += B.rgb[i * 3 + ch]; }
    let dist = 0, cells = 0;
    for (let c = 0; c < CW * CH; c++) {
      if (cnt[c] < 6) continue;
      const va = [0, 1, 2].map(ch => ca[c * 3 + ch] / cnt[c]), vb = [0, 1, 2].map(ch => cb[c * 3 + ch] / cnt[c] * (sb[ch] > 0 ? sa[ch] / sb[ch] : 1));
      const ta = va[0] + va[1] + va[2] + 1, tb = vb[0] + vb[1] + vb[2] + 1;
      dist += Math.abs(va[0] / ta - vb[0] / tb) + Math.abs(va[1] / ta - vb[1] / tb) + Math.abs(va[2] / ta - vb[2] / tb); cells++;
    }
    colour = cells ? 1 - Math.min(1, dist / cells * 5) : null;
  }
  return { shape, colour, cells: n };
}

// ---------- the answer ----------
export const prepare = (rgba, w, h, max) => { const gray = toGray(rgba, w, h); return { w, h, gray, rgba, f: features(gray, w, h, max) }; };
export const MATCH = { min_inliers: 12, differ: 22, min_cells: 0.08, min_art: 0.4, min_whole: 0.35, min_colour: 0.3, same_art: 0.12, colour_gap: 0.08, colour_far: 0.3, clear: 0.15 };

// Versions of one card share the frame, the name, the text box and the number: on those parts every candidate
// "matches" every photo of any of them. What tells them apart is the drawing. So each candidate is compared on the
// cells where it DIFFERS from the other candidates (found by laying the candidates' pictures over each other).
// -> per candidate: Uint8Array mask over the grid (1 = this cell tells it apart from at least one other), and
//    twins: the candidates it can't be told from at all (the same picture printed twice).
export function tellApart(refs, rules = MATCH) {
  const grids = refs.map(r => gridOf(r, null, r.w, r.h));
  const out = refs.map(() => ({ mask: new Uint8Array(GW * GH), twins: [], cells: 0, colourOnly: [] }));
  for (let i = 0; i < refs.length; i++) for (let j = 0; j < refs.length; j++) {
    if (i === j) continue;
    // candidate j read on candidate i's grid (their pictures may be cropped a little differently)
    const m = align(refs[i].f, refs[j].f);
    const other = m.H && m.inliers >= rules.min_inliers ? gridOf(refs[j], m.H, refs[i].w, refs[i].h) : null;
    if (!other) { out[i].mask.fill(1); continue; }                    // nothing in common: everything tells them apart
    // brightness evened out between the two before comparing
    let n = 0, sa = 0, sb = 0;
    for (let c = 0; c < GW * GH; c++) if (other.ok[c]) { n++; sa += grids[i].g[c]; sb += other.g[c]; }
    const gain = sb > 0 ? sa / sb : 1;
    // a cell tells them apart when its brightness or its colour differs, and its neighbours' do too: a lone cell
    // along a shared edge (the text box, the border) only means the two pictures sit a hair apart
    const A = grids[i], far = new Uint8Array(GW * GH);
    for (let c = 0; c < GW * GH; c++) {
      if (!other.ok[c]) continue;
      let f = Math.abs(A.g[c] - other.g[c] * gain) > rules.differ;
      if (!f && A.rgb && other.rgb) {
        const ta = A.rgb[c * 3] + A.rgb[c * 3 + 1] + A.rgb[c * 3 + 2] + 1, tb = other.rgb[c * 3] + other.rgb[c * 3 + 1] + other.rgb[c * 3 + 2] + 1;
        f = Math.abs(A.rgb[c * 3] / ta - other.rgb[c * 3] / tb) + Math.abs(A.rgb[c * 3 + 1] / ta - other.rgb[c * 3 + 1] / tb) + Math.abs(A.rgb[c * 3 + 2] / ta - other.rgb[c * 3 + 2] / tb) > 0.09;
      }
      far[c] = f ? 1 : 0;
    }
    let differ = 0;
    for (let y = 1; y < GH - 1; y++) for (let x = 1; x < GW - 1; x++) {
      const c = y * GW + x;
      if (!far[c]) continue;
      let nb = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) nb += far[c + dy * GW + dx];
      if (nb >= 7) { out[i].mask[c] = 1; differ++; }
    }
    if (differ < GW * GH * 0.03) {
      // the same drawing. Same colours too? then they are twins; else only colour separates them
      const c = alike(grids[i], other, new Uint8Array(GW * GH).fill(1)).colour;
      if (c == null || c > 0.86) out[i].twins.push(j); else out[i].colourOnly.push(j);
    }
  }
  for (const o of out) { o.cells = o.mask.reduce((a, b) => a + b, 0); if (o.cells < GW * GH * rules.min_cells) { o.mask.fill(1); o.whole = true; } }
  return { grids, parts: out };
}

// refs: [{ k, w, h, gray, rgba, f }] (prepare()), photo: the same. apart: tellApart(refs), reusable for the same refs.
// -> { status: 'match' | 'unsure' | 'none', k, group: [k…], results: [{ k, inliers, art, whole, colour }], why }
//   match   the photo shows this picture (group lists the printings that share it, when several do)
//   unsure  a card of this kind is in the photo, but which picture isn't clear
//   none    the photo doesn't show any of these
export function matchPhoto(refs, photo, apart, rules = MATCH) {
  const none = why => ({ status: 'none', k: null, group: [], results: [], why });
  if (!refs.length) return none('no pictures to compare with');
  const ap = apart || tellApart(refs, rules);
  const fits = refs.map(r => align(r.f, photo.f));
  // the frame is shared, so one good mapping serves every candidate: borrow the best one through the candidates' own
  // overlap when a candidate's own mapping is weak
  let lead = 0;
  fits.forEach((m, i) => { if (m.inliers > fits[lead].inliers) lead = i; });
  if (!fits[lead].H || fits[lead].inliers < rules.min_inliers) return { ...none('the card wasn’t found in the photo'), results: refs.map((r, i) => ({ k: r.k, inliers: fits[i].inliers, art: 0, whole: 0, colour: null })) };
  const pg = new Map();
  const results = refs.map((r, i) => {
    let H = fits[i].H && fits[i].inliers >= Math.max(rules.min_inliers, fits[lead].inliers * 0.5) ? fits[i].H : null, lent = false;
    if (!H && i !== lead) { const m = align(r.f, refs[lead].f); if (m.H && m.inliers >= rules.min_inliers) { H = mulH(fits[lead].H, m.H); lent = true; } }
    if (!H) return { k: r.k, inliers: fits[i].inliers, art: 0, whole: 0, colour: null, cells: 0 };
    const P = gridOf(photo, H, r.w, r.h);
    const part = ap.parts[i], whole = alike(ap.grids[i], P, new Uint8Array(GW * GH).fill(1)), art = part.whole ? whole : alike(ap.grids[i], P, part.mask);
    pg.set(i, P);
    return { k: r.k, inliers: fits[i].inliers, lent, art: art.shape, whole: whole.shape, colour: art.colour, cells: art.cells, seen: P.ok.reduce((a, b) => a + b, 0) / (GW * GH) };
  });
  const order = results.map((r, i) => i).sort((a, b) => results[b].art - results[a].art), b = order[0], best = results[b];
  if (best.art < rules.min_art || best.whole < rules.min_whole || (best.colour != null && best.colour < rules.min_colour)) return { status: fits[lead].inliers >= rules.min_inliers * 2 ? 'unsure' : 'none', k: null, group: [], results, why: 'a card is there, but its picture isn’t one of these' };
  // the same drawing printed more than once: twins of the best (and anything that fits just as well) are one group
  const ruledOut = new Set();
  let group = order.filter(i => i === b || ap.parts[b].twins.includes(i) || results[i].art >= best.art - rules.same_art);
  // same drawing, other colours (a red or gold version): keep the one whose colours fit, when one clearly does
  if (group.length > 1) {
    const withColour = group.filter(i => results[i].colour != null).sort((x, y) => results[y].colour - results[x].colour);
    if (withColour.length === group.length) {
      const top = results[withColour[0]].colour;
      const keep = withColour.filter(i => top - results[i].colour < rules.colour_gap);
      if (keep.length < group.length) { for (const i of group) if (!keep.includes(i)) ruledOut.add(i); group = keep; }
    }
  }
  // a rival is another picture that fits nearly as well in shape AND isn't plainly the wrong colours
  const next = order.find(i => !group.includes(i) && !ruledOut.has(i) && !(best.colour != null && results[i].colour != null && best.colour - results[i].colour >= rules.colour_far));
  if (next != null && results[next].art > best.art - rules.clear && !ap.parts[b].colourOnly.includes(next)) return { status: 'unsure', k: null, group: group.map(i => refs[i].k), results, why: 'two different pictures both fit' };
  return { status: 'match', k: refs[group[0]].k, group: group.map(i => refs[i].k), results, why: group.length > 1 ? 'the same artwork is on several printings' : 'one clear match' };
}

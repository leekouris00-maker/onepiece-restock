// The sums behind a chart line on its way from one shape to another (src/linemorph.js). No screen code here.
export const POINTS = 72;

// heights of a smooth line (GlowChart's: each step an S-curve between two days) at POINTS places. ys: one height per day.
export function smoothHeights(ys, n = POINTS) {
  const last = ys.length - 1, out = [];
  for (let i = 0; i < n; i++) {
    const at = (i / (n - 1)) * last, k = Math.min(last - 1, Math.floor(at)), u = at - k;
    // the curve's own x is 1.5t(1-t)+t³ of the way across: find the t that lands on u
    let lo = 0, hi = 1;
    for (let j = 0; j < 12; j++) { const t = (lo + hi) / 2; if (1.5 * t * (1 - t) + t * t * t < u) lo = t; else hi = t; }
    const t = (lo + hi) / 2, s = 3 * (1 - t) * t * t + t * t * t;
    out.push(ys[k] + (ys[k + 1] - ys[k]) * s);
  }
  return out;
}
// heights of a stepped line: pts [[place 0..1, height]…], each height holding until the next
export function stepHeights(pts, n = POINTS) {
  const out = []; let j = 0;
  for (let i = 0; i < n; i++) { const u = i / (n - 1); while (j < pts.length - 1 && pts[j + 1][0] <= u + 1e-9) j++; out.push(pts[j][1]); }
  return out;
}
export const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
export const mixColor = (a, b, k) => (/^#[0-9a-f]{6}$/i.test(a) && /^#[0-9a-f]{6}$/i.test(b) ? `rgb(${rgb(a).map((v, i) => Math.round(v + (rgb(b)[i] - v) * k)).join(',')})` : b);
export const pathOf = (hs, x0, x1) => hs.map((y, i) => `${i ? 'L' : 'M'}${(x0 + ((x1 - x0) * i) / (hs.length - 1)).toFixed(1)},${y.toFixed(1)}`).join('');

// Finding the pockets in a binder page photo (Dec 2026). The photo is rarely framed exactly on the page
// (a row cut off at the top, the binder's edge showing, the phone tilted so the far rows look shorter), so
// instead of cutting the photo into an even grid, look for the dark gaps between the pockets: binder pages
// are black between the sleeves and the cards are light. Columns first (their width says roughly how tall a
// row is: cards are 63 × 88 mm), then the rows, each row found on its own so a tilted photo still works.
// Pure functions on a brightness array, so they can be tested without a browser.

const CARD = 88 / 63;

// Share of dark pixels in each column (dir 'x') or row (dir 'y'), lightly smoothed
function profile(lum, w, h, dir, T, from = 0, to = dir === 'x' ? h : w) {
  const n = dir === 'x' ? w : h, raw = new Float32Array(n);
  if (dir === 'x') { for (let y = 0; y < h; y++) for (let x = from; x < to; x++) if (lum[y * w + x] < T) raw[x]++; }
  else { for (let y = 0; y < h; y++) for (let x = from; x < to; x++) if (lum[y * w + x] < T) raw[y]++; }
  const len = dir === 'x' ? h : Math.max(1, to - from);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) { let s = 0, c = 0; for (let j = i - 1; j <= i + 1; j++) if (j >= 0 && j < n) { s += raw[j]; c++; } out[i] = s / c / len; }
  return out;
}

// Light stretches between the dark gaps: [{ a, b, startOpen, endOpen }] (open = runs off that edge of the
// photo, no gap seen there), plus dark stretches at least emptyLen long as { a, b, empty: true }: an empty
// pocket row or column is dark all the way, and must still take its place in the grid.
// A gap is dark across most of the photo: the threshold follows the darkest gaps, so one empty pocket
// in a column (dark for a third of it) doesn't count as a gap.
function stretches(pr, minLen, emptyLen) {
  const n = pr.length, sorted = [...pr].sort((x, y) => x - y);
  const thr = Math.max(0.32, 0.68 * sorted[Math.floor(n * 0.97)]);   // 0.32: gaps half washed out by glare still count
  const out = [];
  let a = 0, dark = pr[0] >= thr;
  for (let i = 1; i <= n; i++) {
    const d = i < n && pr[i] >= thr;
    if (i === n || d !== dark) {
      if (!dark && i - a >= minLen) out.push({ a, b: i, startOpen: a === 0, endOpen: i === n });
      if (dark && i - a >= emptyLen && a > 0 && i < n) out.push({ a, b: i, empty: true });
      a = i; dark = d;
    }
  }
  return out;
}

// How even a run of stretches is (1 = all the same length): pockets are all the same size, so an even run
// is more likely the real grid than one pulled off-centre by the binder's edge or a noisy strip
function evenness(lens) {
  if (lens.length < 2) return 1;
  const mean = lens.reduce((a, b) => a + b, 0) / lens.length;
  if (mean <= 0) return 0;
  const sd = Math.sqrt(lens.reduce((a, b) => a + (b - mean) ** 2, 0) / lens.length);
  return Math.max(0, 1 - Math.min(1, sd / mean));
}

function percentile(lum, q) {
  const hist = new Uint32Array(256);
  for (let i = 0; i < lum.length; i++) hist[Math.max(0, Math.min(255, lum[i] | 0))]++;
  let acc = 0;
  for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= lum.length * q) return v; }
  return 255;
}

// Columns: the light stretches across the photo. Returns [{ a, b }] (cols of them) or null.
function findCols(px, w, cols) {
  const want = w / cols;
  let s = stretches(px, want * 0.12, want * 0.55);
  // a dark stripe inside a card (a black name bar, say) splits it: join neighbours that only make sense together
  s = joinShort(s, want * 0.55, want * 1.1);
  const full = s.filter(x => x.b - x.a >= want * 0.5);
  if (!full.length) return null;
  let run = full;
  if (full.length > cols) {
    let best = null;
    for (let i = 0; i + cols <= full.length; i++) {
      const r = full.slice(i, i + cols);
      const v = r.reduce((t, x) => t + (x.empty ? 0 : x.b - x.a), 0) * (0.65 + 0.35 * evenness(r.map(x => x.b - x.a)));
      if (!best || v > best.v) best = { r, v };
    }
    run = best.r;
  }
  if (run.length === cols) return run.map(({ a, b }) => ({ a, b }));
  // a gap wasn't seen: share the span out evenly
  const a = run[0].a, b = run[run.length - 1].b, step = (b - a) / cols;
  if (b - a < w * 0.55) return null;
  return Array.from({ length: cols }, (_, i) => ({ a: a + i * step, b: a + (i + 1) * step }));
}

// Join stretches that are each too short to be a card but fit together (a dark band inside a card)
function joinShort(s, short, long) {
  const out = [];
  for (const x of s) {
    const prev = out[out.length - 1];
    if (prev && !prev.empty && !x.empty && prev.b - prev.a < short && x.b - x.a < short && x.b - prev.a <= long) {
      out[out.length - 1] = { a: prev.a, b: x.b, startOpen: prev.startOpen, endOpen: x.endOpen };
    } else out.push({ ...x });
  }
  return out;
}

// Rows: the light stretches down the photo between the columns. q = expected row height.
// Returns [{ top, bottom, vis }] top to bottom (top may be above the photo for a cut-off row).
function findRows(py, h, q) {
  let s = stretches(py, q * 0.12, q * 0.7);
  s = joinShort(s, q * 0.7, q * 1.35);
  const out = [];
  for (const x of s) {
    const len = x.b - x.a;
    if (x.empty) {
      // a row of empty pockets (or more than one)
      const k = Math.max(1, Math.round(len / q)), step = len / k;
      for (let i = 0; i < k; i++) out.push({ top: x.a + i * step, bottom: x.a + (i + 1) * step, vis: 0.3 });
    } else if (len >= q * 0.7 && len <= q * 1.4) out.push({ top: x.a, bottom: x.b, vis: 1 });
    else if (len > q * 1.4 && len <= q * 2.7) {
      // two rows with the gap between them not seen
      const m = (x.a + x.b) / 2;
      out.push({ top: x.a, bottom: m, vis: 1 }, { top: m, bottom: x.b, vis: 1 });
    } else if (len > q * 2.7) {
      const k = Math.round(len / q), step = len / k;
      for (let i = 0; i < k; i++) out.push({ top: x.a + i * step, bottom: x.a + (i + 1) * step, vis: 1 });
    } else if (x.startOpen && !x.endOpen && len >= q * 0.32) {
      // a row cut off at the top of the photo: its lower part, with the number, is in view
      out.push({ top: x.b - q, bottom: x.b, vis: len / q });
    } else if (x.endOpen && !x.startOpen && len >= q * 0.6) {
      out.push({ top: x.a, bottom: x.a + q, vis: len / q });
    }
  }
  return out;
}

// lum: brightness 0..255 per pixel (w × h). Returns { cols: [{a, b}], rows: [{top, bottom, vis}] } with at most
// `rows` rows, or null when the gaps can't be seen clearly (then the caller falls back to an even grid).
export function findGrid(lum, w, h, cols, rows) {
  const T = Math.max(28, Math.min(85, percentile(lum, 0.18) + 12));
  const cs = findCols(profile(lum, w, h, 'x', T), w, cols);
  if (!cs) return null;
  const pw = cs.reduce((t, c) => t + (c.b - c.a), 0) / cs.length;
  // only look between the outer columns for the row gaps (the binder's edge is dark all the way down)
  const py = profile(lum, w, h, 'y', T, Math.max(0, Math.round(cs[0].a)), Math.min(w, Math.round(cs[cs.length - 1].b)));
  let rs = findRows(py, h, pw * CARD);
  if (!rs.length) return null;
  if (rs.length > rows) {
    let best = null;
    for (let i = 0; i + rows <= rs.length; i++) {
      const r = rs.slice(i, i + rows);
      const v = r.reduce((t, x) => t + x.vis, 0) * (0.65 + 0.35 * evenness(r.map(x => x.bottom - x.top)));
      if (!best || v > best.v + 1e-6) best = { r, v };
    }
    rs = best.r;
  }
  return { cols: cs, rows: rs };
}

// The pockets from a found grid, in photo pixels (s = photo px per brightness px), left to right and top
// to bottom: [{ i, x, y, w, h }]. A little room is added round each card, like a pocket.
export function gridPockets(g, cols, s = 1) {
  const out = [];
  g.rows.forEach((r, ri) => {
    const rh = r.bottom - r.top, padY = rh * 0.03;
    g.cols.forEach((c, ci) => {
      const cw = c.b - c.a, padX = cw * 0.03;
      out.push({ i: ri * cols + ci, x: (c.a - padX) * s, y: (r.top - padY) * s, w: (cw + 2 * padX) * s, h: (rh + 2 * padY) * s });
    });
  });
  return out;
}

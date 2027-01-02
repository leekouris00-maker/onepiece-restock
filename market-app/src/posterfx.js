// Haki and Devil Fruit effects for the wanted poster (12 Dec 2026). All our own drawing (fire, frost, lightning,
// magma, smoke, cracked air, light; ripples, a black coating, black lightning); nothing traced or copied.
//
// Where they go, so the poster itself always reads:
//   Devil Fruits (the Effect slot) live round the edge: the frame band and the paper's margin, fading out before any
//   writing, with gaps left over the "Collectors' Register" line and onemate.au.
//   Haki (its own slot) lives in the portrait window round your card and never covers the card.
// So a poster can wear one fruit and one Haki at once.
//
// Every effect is drawn from the time alone, so the picture you share is one moment of it (STILL_T) and the screen
// plays it. Each is drawn on a scratch layer, cut to its area with a soft mask, then laid on the poster.
import { boltPath, rng, roundRect, strokeBolt } from './posterkit';

export const STILL_T = 1850;            // the moment the shared picture shows
const TAU = Math.PI * 2;
const fract = v => v - Math.floor(v);
const hasDoc = () => typeof document !== 'undefined';

// ---------- poster geometry ----------
// G: { W, H, M (frame band), sc (canvas pixels per unit), P [x,y,w,h] portrait window, C [x,y,w,h,rr] card, holes,
//      dark (the paper is black), fruit (a Devil Fruit is worn too, so Haki keeps off the frame) }
const PW_ = 1080, PH_ = 1560;
const HOLES = [[PW_ / 2 - 300, 80, 600, 42], [PW_ / 2 - 112, 1466, 224, 32], [PW_ / 2 - 34, 26, 68, 80]];   // the header line, onemate.au and the pin
const PLATE_HOLES = [[240, 1425, 600, 60]];      // the small print on the whole-poster designs
const DEFAULT_P = [140, 400, 800, 556];
export function posterGeo(sc, geo) {
  return { W: PW_, H: PH_, M: 34, sc, P: (geo && geo.P) || DEFAULT_P, C: (geo && geo.C) || null, holes: geo && geo.plate ? PLATE_HOLES : HOLES, dark: !!(geo && geo.dark), fruit: !!(geo && geo.fruit) };
}
// where the card is (or would be, when the poster has no card yet)
function cardOf(G) {
  if (G.C) return G.C;
  const [x, y, w, h] = G.P, ch = h - 56, cw = ch * 0.716;
  return [x + w / 2 - cw / 2, y + 28, cw, ch, 14];
}

// ---------- scratch canvases, masks, sprites ----------
const pool = new Map();
function scratch(key, w, h) {
  let c = pool.get(key);
  if (!c) { c = document.createElement('canvas'); pool.set(key, c); }
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  return c;
}
// masks and baked (unchanging) parts of an effect, kept until they're the least recently used of the last few
const masks = new Map(), bakes = new Map();
function cached(key, w, h, build, store = masks, cap = 16) {
  let m = store.get(key);
  if (m) { store.delete(key); store.set(key, m); return m; }
  m = document.createElement('canvas'); m.width = w; m.height = h;
  build(m.getContext('2d'));
  if (store.size >= cap) store.delete(store.keys().next().value);
  store.set(key, m);
  return m;
}
// a part of an effect that never changes, drawn once at this canvas size
function baked(lg, G, key, draw) {
  const w = lg.canvas.width, h = lg.canvas.height;
  return cached(`${key}|${w}|${h}|${G.W}|${G.H}`, w, h, m => { m.setTransform(G.sc, 0, 0, G.sc, 0, 0); draw(m); }, bakes, 8);
}
function stamp(lg, cv, alpha = 1, op = 'source-over') {
  lg.save(); lg.setTransform(1, 0, 0, 1, 0, 0); lg.globalAlpha = alpha; lg.globalCompositeOperation = op; lg.drawImage(cv, 0, 0); lg.restore();
}
// light running through a baked picture: only the part under a moving band (x1,y1 → x2,y2, centre at q in 0..1) shows
function sweep(lg, G, cv, x1, y1, x2, y2, q, width, alpha = 1) {
  const w = lg.canvas.width, h = lg.canvas.height, S = scratch(`sweep|${w}x${h}`, w, h), sg = S.getContext('2d');
  sg.setTransform(1, 0, 0, 1, 0, 0); sg.globalCompositeOperation = 'source-over'; sg.clearRect(0, 0, w, h); sg.drawImage(cv, 0, 0);
  sg.setTransform(G.sc, 0, 0, G.sc, 0, 0); sg.globalCompositeOperation = 'destination-in';
  const at = v => Math.min(1, Math.max(0, v)), gr = sg.createLinearGradient(x1, y1, x2, y2);
  gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(at(q - width), 'rgba(0,0,0,0)'); gr.addColorStop(at(q), `rgba(0,0,0,${alpha})`); gr.addColorStop(at(q + width), 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  sg.fillStyle = gr; sg.fillRect(0, 0, G.W, G.H);
  stamp(lg, S, 1, 'lighter');
}
const memos = new Map();
const memo = (key, make) => { let v = memos.get(key); if (!v) { v = make(); memos.set(key, v); } return v; };

// draw on a scratch layer, keep only what's inside the mask, lay it on g
function layer(g, G, mask, blend, draw) {
  const w = g.canvas.width, h = g.canvas.height;
  const L = scratch(`layer|${w}x${h}`, w, h), lg = L.getContext('2d');
  lg.setTransform(1, 0, 0, 1, 0, 0); lg.globalCompositeOperation = 'source-over'; lg.globalAlpha = 1; lg.clearRect(0, 0, w, h);
  lg.setTransform(G.sc, 0, 0, G.sc, 0, 0);
  lg.save(); draw(lg); lg.restore();
  lg.setTransform(1, 0, 0, 1, 0, 0); lg.globalCompositeOperation = 'destination-in'; lg.drawImage(mask, 0, 0); lg.globalCompositeOperation = 'source-over';
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = blend; g.drawImage(L, 0, 0); g.restore();
}

// strongest at the very edge, gone by `dep` units in (top, bottom, left, right), with gaps over the poster's writing.
// Worked out per pixel (once per size): how far in each point is, as a share of that side's depth, blended with a soft
// minimum so the corners round off instead of doubling up into a square box; each fruit's inner edge wanders a little
// (its own seed), so the effect eats into the paper rather than sitting in a neat frame.
function edgeMask(g, G, dep, id = '') {
  const w = g.canvas.width, h = g.canvas.height;
  return cached(`e|${w}|${h}|${G.W}|${G.H}|${G.M}|${dep}|${id}|${G.holes ? G.holes.join(';') : ''}`, w, h, m => {
    const { W, H, M, sc } = G, r = rng(`edge|${id}`), ph = [0, 1, 2, 3, 4, 5].map(() => r() * TAU);
    const wob = s => 1 + 0.14 * (0.55 * Math.sin(s * 0.011 + ph[0]) + 0.3 * Math.sin(s * 0.029 + ph[1]) + 0.15 * Math.sin(s * 0.071 + ph[2]));
    const [dt, db, dl, dr] = dep, K = 7;
    // depth along each edge, per pixel column/row (cheap to look up)
    const topD = new Float32Array(w), botD = new Float32Array(w), lefD = new Float32Array(h), rigD = new Float32Array(h);
    for (let x = 0; x < w; x++) { const u = x / sc; topD[x] = dt * wob(u) - M; botD[x] = db * wob(u + 977) - M; }
    for (let y = 0; y < h; y++) { const v = y / sc; lefD[y] = dl * wob(v + 431) - M; rigD[y] = dr * wob(v + 1553) - M; }
    const img = m.createImageData(w, h), px = img.data;
    for (let y = 0; y < h; y++) {
      const uy = y / sc, nt0 = uy - M, nb0 = H - uy - M;
      for (let x = 0; x < w; x++) {
        const ux = x / sc;
        const a = Math.max(0, nt0) / topD[x], b = Math.max(0, nb0) / botD[x], c = Math.max(0, ux - M) / lefD[y], d = Math.max(0, W - ux - M) / rigD[y];
        if (a > 1.6 && b > 1.6 && c > 1.6 && d > 1.6) continue;
        const n = -Math.log(Math.exp(-K * a) + Math.exp(-K * b) + Math.exp(-K * c) + Math.exp(-K * d)) / K;
        if (n >= 1) continue;
        const v = n <= 0 ? 1 : Math.pow(1 - n, 1.6), i = (y * w + x) * 4;
        px[i] = px[i + 1] = px[i + 2] = 255; px[i + 3] = Math.round(v * 255);
      }
    }
    m.putImageData(img, 0, 0);
    m.setTransform(sc, 0, 0, sc, 0, 0);
    m.globalCompositeOperation = 'destination-out';
    // soft oval gaps over the writing
    for (const [x, y, ww, hh] of G.holes || []) {
      const rx = ww / 2 + 46, ry = hh / 2 + 34;
      m.save(); m.translate(x + ww / 2, y + hh / 2); m.scale(rx, ry);
      const gr = m.createRadialGradient(0, 0, 0, 0, 0, 1);
      gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.62, 'rgba(0,0,0,0.92)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      m.fillStyle = gr; m.fillRect(-1, -1, 2, 2); m.restore();
    }
  });
}
// the portrait window, strongest close to the card, with the card itself cut out
function hakiMask(g, G) {
  const w = g.canvas.width, h = g.canvas.height, C = cardOf(G);
  return cached(`h|${w}|${h}|${G.P}|${C}`, w, h, m => {
    m.setTransform(G.sc, 0, 0, G.sc, 0, 0);
    const [px, py, pw, ph] = G.P, mx = C[0] + C[2] / 2, my = C[1] + C[3] / 2;
    const gr = m.createRadialGradient(mx, my, Math.min(C[2], C[3]) * 0.45, mx, my, Math.hypot(pw, ph) * 0.55);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.55, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0.45)');
    m.fillStyle = gr; m.fillRect(px, py, pw, ph);
    m.globalCompositeOperation = 'destination-out'; m.fillStyle = '#000';
    roundRect(m, C[0] + 3, C[1] + 3, C[2] - 6, C[3] - 6, Math.max(2, C[4] - 3)); m.fill();
  });
}
// the frame band only (outside the paper)
function bandClip(g, G) { const { W, H, M } = G; g.beginPath(); g.rect(0, 0, W, H); g.rect(M, M + 6, W - 2 * M, H - 2 * M - 6); g.clip('evenodd'); }

// a soft round glow, drawn once and stamped (much cheaper than a gradient per particle)
const sprites = new Map();
function glow(rgb, core = true) {
  const key = rgb + core;
  let c = sprites.get(key);
  if (c) return c;
  c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  if (core) { gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.22, `rgba(${rgb},0.9)`); }
  else { gr.addColorStop(0, `rgba(${rgb},0.85)`); gr.addColorStop(0.45, `rgba(${rgb},0.45)`); }
  gr.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  sprites.set(key, c);
  return c;
}
function dot(g, spr, x, y, r, a = 1) {
  if (a <= 0.01 || r <= 0) return;
  g.globalAlpha = Math.min(1, a); g.drawImage(spr, x - r, y - r, r * 2, r * 2); g.globalAlpha = 1;
}
// a point on the rectangle `ins` in from the edge, going round clockwise; [x, y, inward nx, ny]
function perim(G, u, ins) {
  const w = G.W - 2 * ins, h = G.H - 2 * ins;
  let d = fract(u) * 2 * (w + h);
  if (d < w) return [ins + d, ins, 0, 1];
  d -= w; if (d < h) return [G.W - ins, ins + d, -1, 0];
  d -= h; if (d < w) return [G.W - ins - d, G.H - ins, 0, -1];
  d -= w; return [ins, G.H - ins - d, 1, 0];
}
// a four-point twinkle, added to the current path
function starPath(g, x, y, s) {
  g.moveTo(x, y - s); g.quadraticCurveTo(x, y, x + s, y); g.quadraticCurveTo(x, y, x, y + s); g.quadraticCurveTo(x, y, x - s, y); g.quadraticCurveTo(x, y, x, y - s);
}
// the point where a ray from the card's centre at angle a leaves the card, pushed out by d
function fromCard(C, a, d) {
  const mx = C[0] + C[2] / 2, my = C[1] + C[3] / 2, c = Math.cos(a), s = Math.sin(a);
  const k = Math.min(Math.abs(c) > 1e-6 ? C[2] / 2 / Math.abs(c) : 1e9, Math.abs(s) > 1e-6 ? C[3] / 2 / Math.abs(s) : 1e9);
  return [mx + c * (k + d), my + s * (k + d)];
}

// =====================================================================================================================
// Devil Fruits: round the edge
// =====================================================================================================================

// ---------- particle kit (Flame and Light, 13 Dec 2026) ----------
// A repeatable 0..1 from two whole numbers: a particle's look for one trip of its life.
const hash = (a, b) => fract(Math.sin(a * 127.1 + b * 311.7) * 43758.5453);
// a soft round sprite with a smooth, near-Gaussian falloff (no hard rim, so many of them blend into one body)
function soft(rgb, size = 64) {
  const key = `soft|${rgb}|${size}`;
  let c = sprites.get(key);
  if (c) return c;
  c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'), h = size / 2, gr = g.createRadialGradient(h, h, 0, h, h, h);
  [[0, 1], [0.16, 0.84], [0.34, 0.52], [0.54, 0.24], [0.74, 0.07], [1, 0]].forEach(([o, a]) => gr.addColorStop(o, `rgba(${rgb},${a})`));
  g.fillStyle = gr; g.fillRect(0, 0, size, size);
  sprites.set(key, c);
  return c;
}
// a spark with a motion streak: hot head on the right, cooling tail to the left
function streak() {
  let c = sprites.get('streak');
  if (c) return c;
  c = document.createElement('canvas'); c.width = 96; c.height = 24;
  const g = c.getContext('2d');
  const tail = g.createLinearGradient(0, 0, 84, 0);
  tail.addColorStop(0, 'rgba(255,90,20,0)'); tail.addColorStop(0.7, 'rgba(255,150,50,0.55)'); tail.addColorStop(1, 'rgba(255,235,180,1)');
  g.fillStyle = tail; g.beginPath(); g.moveTo(0, 12); g.quadraticCurveTo(60, 8, 84, 8.5); g.arc(84, 12, 3.5, -Math.PI / 2, Math.PI / 2); g.quadraticCurveTo(60, 16, 0, 12); g.fill();
  const head = g.createRadialGradient(84, 12, 0, 84, 12, 12);
  head.addColorStop(0, 'rgba(255,255,240,1)'); head.addColorStop(0.3, 'rgba(255,200,110,0.7)'); head.addColorStop(1, 'rgba(255,120,30,0)');
  g.fillStyle = head; g.fillRect(60, 0, 36, 24);
  sprites.set('streak', c);
  return c;
}
// a lens sparkle: bright core, long thin horizontal and vertical rays, short diagonals
function flareSprite() {
  let c = sprites.get('flare');
  if (c) return c;
  const S = 192, h = S / 2;
  c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  const ray = (ang, len, wd, a) => {
    const cs = Math.cos(ang), sn = Math.sin(ang), gr = g.createRadialGradient(h, h, 0, h, h, len);
    gr.addColorStop(0, `rgba(255,252,236,${a})`); gr.addColorStop(0.25, `rgba(255,228,160,${a * 0.55})`); gr.addColorStop(1, 'rgba(255,210,120,0)');
    g.fillStyle = gr; g.beginPath();
    g.moveTo(h + cs * len, h + sn * len); g.lineTo(h - sn * wd, h + cs * wd); g.lineTo(h - cs * len, h - sn * len); g.lineTo(h + sn * wd, h - cs * wd); g.closePath(); g.fill();
  };
  g.globalCompositeOperation = 'lighter';
  ray(0, h, 2.6, 1); ray(Math.PI / 2, h * 0.78, 2.4, 0.95); ray(Math.PI / 4, h * 0.36, 1.6, 0.6); ray(-Math.PI / 4, h * 0.36, 1.6, 0.6);
  const halo = g.createRadialGradient(h, h, 0, h, h, h * 0.42);
  [[0, 'rgba(255,255,250,1)'], [0.12, 'rgba(255,246,210,0.95)'], [0.3, 'rgba(255,214,120,0.38)'], [0.6, 'rgba(255,190,90,0.1)'], [1, 'rgba(255,180,80,0)']].forEach(([o, col]) => halo.addColorStop(o, col));
  g.fillStyle = halo; g.fillRect(0, 0, S, S);
  sprites.set('flare', c);
  return c;
}
// an out-of-focus disc of light: faint inside, a little brighter at the rim
function bokeh() {
  let c = sprites.get('bokeh');
  if (c) return c;
  c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  [[0, 'rgba(255,226,150,0.35)'], [0.7, 'rgba(255,226,150,0.45)'], [0.86, 'rgba(255,236,180,0.7)'], [0.94, 'rgba(255,226,150,0.25)'], [1, 'rgba(255,226,150,0)']].forEach(([o, col]) => gr.addColorStop(o, col));
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  sprites.set('bokeh', c);
  return c;
}

// ---------- Flame ----------
// Fire made of a few hundred soft particles. Each is born white-gold at the edge, rises, slows, shrinks and cools through
// orange to deep red; neighbours sway together, so they gather into tongues. Added on top of each other, the dense
// parts burn to white. Under it the edge is scorched dark (so the fire glows), the paper's own edge smoulders, and
// sparks with motion streaks lift off and curl away.
const FIRE_RAMP = ['255,250,232', '255,230,150', '255,192,80', '255,146,36', '248,100,18', '214,58,10', '150,30,6', '80,14,4'];
function flame(g, t, G) {
  const { W, H, M } = G, T = t / 1000;
  const set = memo(`fire|${W}|${H}`, () => {
    const r = rng('fire2'), out = [];
    const add = (bx, by, h, r0, k, dx) => out.push([bx, by, h, r0, k, dx, 0.6 + r() * 0.5, r(), r() * TAU]);
    const nb = Math.round(W / 4);                     // along the bottom: the main body
    for (let i = 0; i < nb; i++) add(-24 + r() * (W + 48), H + 4 - r() * 16, 170 + r() * 210, 32 + r() * 28, 1, 0);
    const ns = Math.round(H / 7.5);                     // up both sides, smaller towards the top
    for (const side of [0, 1]) for (let i = 0; i < ns; i++) {
      const y = r() * (H + 30), k = 0.3 + 0.7 * Math.pow(Math.min(1, y / H), 1.5);
      add(side ? W - 2 - r() * 22 : 2 + r() * 22, y, (90 + r() * 110) * (0.5 + 0.5 * k), (28 + r() * 22) * (0.55 + 0.45 * k), k, side ? -1 : 1);
    }
    const nt = Math.round(W / 15);                      // a low flicker along the top
    for (let i = 0; i < nt; i++) add(r() * W, 12 + r() * 14, 30 + r() * 30, 13 + r() * 8, 0.35, 0);
    return out;
  });
  const embers = memo(`emb|${W}|${H}`, () => {
    const r = rng('emb2'), out = [];
    for (let i = 0; i < 64; i++) {
      const side = r(), bottom = side < 0.6;
      out.push([bottom ? r() * W : (side < 0.8 ? 10 : W - 10), bottom ? H - 6 : H * (0.35 + r() * 0.65), 170 + r() * 220, 1.5 + r() * 2.2, r(), r() * TAU, 1.2 + r() * 1.6, bottom ? 0 : (side < 0.8 ? 1 : -1)]);
    }
    return out;
  });
  const flick = 0.86 + 0.09 * Math.sin(T * 7.3) + 0.05 * Math.sin(T * 17.9 + 1.3);

  // scorch: the edge darkened to soot, deepest at the bottom, so the fire has something to glow against
  const soot = g.createLinearGradient(0, H, 0, 0);
  soot.addColorStop(0, 'rgba(16,4,2,0.92)'); soot.addColorStop(0.3, 'rgba(26,8,3,0.62)'); soot.addColorStop(0.75, 'rgba(30,10,4,0.55)'); soot.addColorStop(1, 'rgba(36,12,5,0.45)');
  g.fillStyle = soot; g.fillRect(0, 0, W, H);

  g.globalCompositeOperation = 'lighter';
  // heat rising off the bottom
  const heat = g.createLinearGradient(0, H, 0, H - 260);
  heat.addColorStop(0, `rgba(255,110,24,${0.85 * flick})`); heat.addColorStop(0.35, `rgba(230,60,10,${0.42 * flick})`); heat.addColorStop(1, 'rgba(160,30,6,0)');
  g.fillStyle = heat; g.fillRect(0, H - 260, W, 260);

  // the paper's edge smoulders: a ragged ember line, breathing, with hot spots that travel round
  const rim = baked(g, G, 'fireRim', m => {
    const rr = rng('fireRim'), x0 = M + 2, y0 = M + 8, x1 = W - M - 2, y1 = H - M - 4;
    const pts = [];
    const side = (ax, ay, bx, by) => { const n = Math.ceil(Math.hypot(bx - ax, by - ay) / 5); for (let i = 0; i < n; i++) pts.push([ax + (bx - ax) * i / n, ay + (by - ay) * i / n, ay === by]); };
    side(x0, y0, x1, y0); side(x1, y0, x1, y1); side(x1, y1, x0, y1); side(x0, y1, x0, y0);
    const ph = [rr() * TAU, rr() * TAU, rr() * TAU];
    m.lineCap = 'round'; m.lineJoin = 'round';
    for (const [lw, blur, a0] of [[5, 14, 0.35], [1.6, 3, 0.95]]) {
      m.shadowColor = 'rgba(255,80,8,1)'; m.shadowBlur = blur * G.sc; m.lineWidth = lw;
      for (let i = 0; i < pts.length; i++) {
        const [x, y, hz] = pts[i], [x2, y2] = pts[(i + 1) % pts.length];
        // brightness wanders smoothly along the edge: long glowing runs, some nearly out
        const b = Math.max(0, 0.55 + 0.3 * Math.sin(i * 0.05 + ph[0]) + 0.25 * Math.sin(i * 0.13 + ph[1]) + 0.15 * Math.sin(i * 0.37 + ph[2]));
        const j = Math.sin(i * 0.9 + ph[2]) * 1.4;
        m.strokeStyle = `rgba(255,${110 + Math.round(Math.min(1, b) * 120)},${30 + Math.round(Math.min(1, b) * 70)},${Math.min(1, a0 * b)})`;
        m.beginPath(); m.moveTo(x + (hz ? 0 : j), y + (hz ? j : 0)); m.lineTo(x2 + (hz ? 0 : j), y2 + (hz ? j : 0)); m.stroke();
      }
    }
  });
  stamp(g, rim, 0.38 + 0.3 * flick, 'lighter');
  const q = fract(T / 5.5);
  sweep(g, G, rim, 0, 0, W, H, q * 1.4 - 0.2, 0.12, 1);
  sweep(g, G, rim, W, 0, 0, H, fract(q + 0.5) * 1.4 - 0.2, 0.1, 0.8);

  // the fire, drawn at a third of the size and scaled up smoothly: the particles melt into one flowing body
  const cw = g.canvas.width, chh = g.canvas.height, F = scratch(`fire|${cw}x${chh}`, Math.ceil(cw / 3), Math.ceil(chh / 3)), fg = F.getContext('2d');
  fg.setTransform(1, 0, 0, 1, 0, 0); fg.globalAlpha = 1; fg.globalCompositeOperation = 'source-over'; fg.clearRect(0, 0, F.width, F.height);
  fg.setTransform(G.sc / 3, 0, 0, G.sc / 3, 0, 0); fg.globalCompositeOperation = 'lighter';
  const spr = FIRE_RAMP.map(c => soft(c, 32));
  for (let i = 0; i < set.length; i++) {
    const [bx, by, h, r0, k, dx, d, s, ph] = set[i], u = T / d + s, a = fract(u), n = Math.floor(u);
    const y = by - h * (a + 0.4 * a * a) / 1.4;
    const wob = Math.sin(T * 2.4 + bx * 0.017 + y * 0.011) * 12 + Math.sin(T * 5.9 + ph + y * 0.028) * 5;
    const x = bx + (hash(i, n) - 0.5) * 14 + wob * Math.min(1, a * 1.8) + dx * a * 34;
    const fin = a < 0.1 ? a / 0.1 : 1, rad = r0 * (1 - a * 0.7) * (0.75 + 0.25 * fin);
    const ci = Math.min(7, Math.floor(a * a * 6 + a * 3.2 + (1 - k) * 1.4));
    fg.globalAlpha = Math.min(1, Math.pow(1 - a, 1.1) * fin * 0.9 * flick * (0.65 + 0.35 * k));
    fg.drawImage(spr[ci], x - rad * 0.7, y - rad * 1.25, rad * 1.4, rad * 2.5);
  }
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  g.drawImage(F, 0, 0, F.width * 3, F.height * 3); g.restore();
  // white-hot base where the flames are born
  const core = g.createLinearGradient(0, H, 0, H - 46);
  core.addColorStop(0, `rgba(255,236,170,${0.8 * flick})`); core.addColorStop(1, 'rgba(255,170,60,0)');
  g.globalAlpha = 1; g.fillStyle = core; g.fillRect(0, H - 46, W, 46);

  // sparks: lift off, curl, flicker, cool and go out
  const sk = streak();
  for (let i = 0; i < embers.length; i++) {
    const [bx, by, h, sz, s, ph, d, dir] = embers[i], u = T / d + s, a = fract(u), n = Math.floor(u);
    const pos = aa => {
      const y = by - h * aa - (dir ? 30 * aa : 0);
      return [bx + (hash(i, n) - 0.5) * 60 + dir * 70 * aa + Math.sin(T * 1.4 + ph + aa * 5) * 26 * aa, y];
    };
    const [x, y] = pos(a), [px, py] = pos(Math.max(0, a - 0.03)), ang = Math.atan2(y - py, x - px);
    const tw = 0.6 + 0.4 * Math.pow(Math.sin(T * 21 + i * 1.7), 2), al = (a < 0.06 ? a / 0.06 : 1) * Math.pow(1 - a, 1.1) * tw * 1.3;
    if (al < 0.02) continue;
    const L = (9 + 10 * (1 - a)) * sz / 2.5;
    g.save(); g.translate(x, y); g.rotate(ang); g.globalAlpha = Math.min(1, al);
    g.drawImage(sk, -L * 0.88, -sz * 1.6, L, sz * 3.2); g.restore();
  }
  g.globalAlpha = 1;
}

// frost crystals: a branch that splits into smaller branches
function branch(p, x, y, a, len, depth, r) {
  const x2 = x + Math.cos(a) * len, y2 = y + Math.sin(a) * len;
  p.moveTo(x, y); p.lineTo(x2, y2);
  if (depth <= 0) return;
  for (const f of [0.32, 0.62, 0.86]) {
    const bx = x + (x2 - x) * f, by = y + (y2 - y) * f, bl = len * (0.46 - f * 0.28) * (0.8 + r() * 0.4);
    branch(p, bx, by, a + 1.05, bl, depth - 1, r); branch(p, bx, by, a - 1.05, bl, depth - 1, r);
  }
}
function ice(g, t, G) {
  const { W, H, M } = G, T = t / 1000;
  const P = memo(`ice|${W}|${H}`, () => {
    const r = rng('ice'), p = new Path2D(), n = Math.round(2 * (W + H) / 78), tips = [];
    for (let i = 0; i < n; i++) {
      const [x, y, nx, ny] = perim(G, (i + r() * 0.6) / n, M * 0.25), big = r() < 0.35;
      const a = Math.atan2(ny, nx) + (r() - 0.5) * 1.0, len = (big ? 105 : 62) + r() * 45;
      branch(p, x, y, a, len, big ? 2 : 1, r);
      tips.push([x + Math.cos(a) * len, y + Math.sin(a) * len]);
    }
    for (const [cx, cy, a0] of [[0, 0, Math.PI / 4], [W, 0, Math.PI * 3 / 4], [W, H, -Math.PI * 3 / 4], [0, H, -Math.PI / 4]]) {
      for (const da of [-0.32, 0, 0.32]) { const len = 150 + r() * 70; branch(p, cx, cy, a0 + da, len, 2, r); tips.push([cx + Math.cos(a0 + da) * len, cy + Math.sin(a0 + da) * len]); }
    }
    return { p, tips };
  });
  // the edge freezes over
  const fr = g.createLinearGradient(0, 0, W, H);
  fr.addColorStop(0, 'rgba(200,236,255,0.82)'); fr.addColorStop(0.5, 'rgba(150,205,245,0.75)'); fr.addColorStop(1, 'rgba(205,240,255,0.82)');
  g.fillStyle = fr; g.fillRect(0, 0, W, H);
  // cold mist rolling along the edges
  const mist = glow('235,248,255', false);
  for (let i = 0; i < 18; i++) {
    const u = fract(i / 18 + T * 0.012 * (i % 2 ? 1 : -1)), [x, y] = perim(G, u, M * 0.6);
    dot(g, mist, x, y, 70 + 20 * Math.sin(T + i), 0.55);
  }
  // crystals: a blue body with a white edge (drawn once), and a glint running across them
  const body = baked(g, G, 'ice-body', m => {
    m.lineCap = 'round'; m.lineJoin = 'round';
    m.strokeStyle = 'rgba(40,120,200,0.55)'; m.lineWidth = 5.5; m.stroke(P.p);
    m.strokeStyle = 'rgba(250,254,255,0.98)'; m.lineWidth = 2; m.stroke(P.p);
  });
  const shine = baked(g, G, 'ice-shine', m => { m.lineCap = 'round'; m.strokeStyle = '#ffffff'; m.lineWidth = 4; m.stroke(P.p); });
  stamp(g, body);
  sweep(g, G, shine, 0, 0, W, H, fract(T / 3.4) * 1.6 - 0.3, 0.07);
  g.globalCompositeOperation = 'lighter';
  // twinkles on the crystal tips
  g.fillStyle = '#ffffff'; g.beginPath();
  P.tips.forEach(([x, y], i) => { const s = Math.pow(Math.max(0, Math.sin(T * 1.9 + i * 2.3)), 6) * 16; if (s > 1) starPath(g, x, y, s); });
  g.fill();
  // snow drifting down past the edges
  const flake = glow('230,245,255'), r = rng('snow');
  for (let i = 0; i < 70; i++) {
    const side = i % 4, sp = 0.05 + r() * 0.07, ph = r();
    const x = side === 0 ? r() * 90 : side === 1 ? W - r() * 90 : r() * W, y0 = side < 2 ? 0 : side === 2 ? 0 : H - 110;
    const range = side < 2 ? H : 110, y = y0 + fract(T * sp * (side < 2 ? 1 : 3) + ph) * range;
    dot(g, flake, x + Math.sin(T * 1.3 + i) * 10, y, 2.5 + r() * 3, 0.9);
  }
}

function thunder(g, t, G) {
  const { W, H, M } = G, T = t / 1000, tick = Math.floor(t / 70);
  g.globalCompositeOperation = 'lighter';
  g.fillStyle = `rgba(255,190,50,${(0.3 + 0.08 * Math.sin(T * 11)) * (G.dark ? 1 : 0.55)})`; g.fillRect(0, 0, W, H);
  // arcs crawling round the edge, each with a fork that jumps inwards
  const arcs = [], forks = [], N = 10;
  for (let i = 0; i < N; i++) {
    const r = rng(`th${i}|${tick}`);
    if (r() < 0.2) continue;
    const u0 = fract(i / N + T * 0.04 * (i % 2 ? 1 : -1.3)), span = 0.04 + r() * 0.05, pts = [];
    for (let k = 0; k <= 14; k++) {
      const [x, y, nx, ny] = perim(G, u0 + span * k / 14, M * 0.5), j = k === 0 || k === 14 ? 0 : (r() - 0.5) * 34;
      pts.push([x + nx * j, y + ny * j, nx, ny]);
    }
    arcs.push(pts);
    if (r() < 0.65) {
      const [x, y, nx, ny] = pts[3 + Math.floor(r() * 8)], len = 45 + r() * 70, f = [[x, y]];
      for (let k = 1; k <= 5; k++) f.push([x + nx * len * k / 5 + (r() - 0.5) * 22, y + ny * len * k / 5 + (r() - 0.5) * 22]);
      forks.push(f);
    }
  }
  const trace = () => { g.beginPath(); for (const a of [...arcs, ...forks]) { g.moveTo(a[0][0], a[0][1]); for (const p of a) g.lineTo(p[0], p[1]); } };
  g.lineJoin = 'round'; g.lineCap = 'round';
  trace();
  g.strokeStyle = 'rgba(255,170,30,0.3)'; g.lineWidth = 16; g.stroke();
  g.strokeStyle = 'rgba(255,220,90,0.9)'; g.lineWidth = 5; g.stroke();
  g.strokeStyle = 'rgba(255,255,245,1)'; g.lineWidth = 1.8; g.stroke();
  // charge gathering in the corners
  const orb = glow('255,200,60');
  [[M * 0.5, M * 0.5], [W - M * 0.5, M * 0.5], [W - M * 0.5, H - M * 0.5], [M * 0.5, H - M * 0.5]].forEach(([x, y], i) => dot(g, orb, x, y, 40 + 10 * Math.sin(T * 5 + i * 1.7), 0.95));
  // every so often, a big strike along one side
  const per = 2600, n = Math.floor(t / per), age = t - n * per;
  if (age < 420) {
    const a = age < 60 ? 1 : age < 120 ? 0.35 : age < 200 ? 0.9 : 1 - (age - 200) / 220;
    g.fillStyle = `rgba(255,235,150,${0.3 * a * (G.dark ? 1 : 0.6)})`; g.fillRect(0, 0, W, H);
    const c = n % 4, from = [[M * 0.5, M * 0.5], [W - M * 0.5, M * 0.5], [W - M * 0.5, H - M * 0.5], [M * 0.5, H - M * 0.5]][c];
    const to = [[W * 0.55, M * 0.5], [W - M * 0.5, H * 0.45], [W * 0.45, H - M * 0.5], [M * 0.5, H * 0.55]][c];
    const b = boltPath(from[0], from[1], to[0], to[1], rng(`big${n}`), 40, 3);
    for (const [w, col] of [[20, `rgba(255,170,30,${0.4 * a})`], [7, `rgba(255,230,120,${a})`], [2.4, `rgba(255,255,255,${a})`]]) { g.strokeStyle = col; g.lineWidth = w; strokeBolt(g, b); }
  }
}

function magma(g, t, G) {
  const { W, H, M } = G, T = t / 1000;
  const cr = memo(`magma|${W}|${H}`, () => {
    const r = rng('magma'), p = new Path2D(), n = Math.round(2 * (W + H) / 30);
    for (let i = 0; i < n; i++) {
      let [x, y, nx, ny] = perim(G, r(), M * (0.05 + r() * 2.4)), a = Math.atan2(ny, nx) + (r() - 0.5) * 2.6;
      p.moveTo(x, y);
      const steps = 3 + Math.floor(r() * 4);
      for (let k = 0; k < steps; k++) { a += (r() - 0.5) * 1.2; const l = 14 + r() * 24; x += Math.cos(a) * l; y += Math.sin(a) * l; p.lineTo(x, y); }
    }
    return p;
  });
  // cooled rock over the edge
  g.fillStyle = 'rgba(34,13,6,0.93)'; g.fillRect(0, 0, W, H);
  const crust = glow('70,28,12', false), r0 = rng('crust');
  for (let i = 0; i < 40; i++) { const [x, y] = perim(G, r0(), M * r0() * 2); dot(g, crust, x, y, 30 + r0() * 40, 0.7); }
  // glowing cracks that breathe
  const pulse = 0.72 + 0.28 * Math.sin(T * 2.1);
  const hotCracks = baked(g, G, 'magma-glow', m => {
    m.lineJoin = 'round'; m.lineCap = 'round'; m.globalCompositeOperation = 'lighter';
    m.strokeStyle = 'rgba(255,60,0,0.42)'; m.lineWidth = 11; m.stroke(cr);
    m.strokeStyle = 'rgba(255,120,20,0.9)'; m.lineWidth = 3.6; m.stroke(cr);
    m.strokeStyle = 'rgba(255,210,90,0.35)'; m.lineWidth = 1.5; m.stroke(cr);
  });
  const core = baked(g, G, 'magma-core', m => { m.lineJoin = 'round'; m.lineCap = 'round'; m.strokeStyle = 'rgba(255,250,200,1)'; m.lineWidth = 2; m.stroke(cr); });
  stamp(g, hotCracks, pulse, 'lighter');
  // fresh lava running down through them
  sweep(g, G, core, 0, 0, 0, H, fract(T / 2.6) * 1.3 - 0.15, 0.1);
  g.globalCompositeOperation = 'lighter';
  // drips down the sides
  const hot = glow('255,130,20'), r = rng('drips');
  g.lineCap = 'round';
  for (let i = 0; i < 14; i++) {
    const left = i % 2 === 0, x = left ? M * 0.5 + r() * 26 : W - M * 0.5 - r() * 26, y0 = r() * H * 0.4, len = H * (0.35 + r() * 0.3);
    const life = fract(T * (0.07 + r() * 0.05) + r()), y = y0 + life * len, fade = life > 0.85 ? (1 - life) / 0.15 : 1;
    const tr = g.createLinearGradient(x, y - 90, x, y);
    tr.addColorStop(0, 'rgba(255,90,10,0)'); tr.addColorStop(1, `rgba(255,150,30,${0.9 * fade})`);
    g.strokeStyle = tr; g.lineWidth = 7; g.beginPath(); g.moveTo(x, y - 90); g.lineTo(x, y); g.stroke();
    dot(g, hot, x, y + 4, 14, fade);
  }
  // bubbles popping along the bottom
  for (let i = 0; i < 16; i++) {
    const x = (i + 0.5) / 16 * W + Math.sin(i * 7) * 20, a = fract(T * (0.5 + (i % 5) * 0.08) + i * 0.37), rad = 5 + a * 16;
    g.strokeStyle = `rgba(255,170,60,${(1 - a) * 0.95})`; g.lineWidth = 2.5; g.beginPath(); g.arc(x, H - M * 0.55 - a * 8, rad, 0, TAU); g.stroke();
    if (a > 0.88) dot(g, hot, x, H - M * 0.55 - 8, 26, (1 - a) * 6);
  }
}

function dark(g, t, G) {
  const { W, H, M } = G, T = t / 1000;
  const lit = G.dark ? 1.7 : 1;   // on black paper the dark needs more violet to show its shape
  g.fillStyle = G.dark ? 'rgba(20,6,38,0.78)' : 'rgba(8,2,16,0.8)'; g.fillRect(0, 0, W, H);
  const smoke = glow(G.dark ? '26,8,48' : '10,3,20', false), vio = glow(G.dark ? '120,40,200' : '80,24,130', false);
  // a whirlpool of dark in every corner
  [[0, 0, 1], [W, 0, -1], [W, H, 1], [0, H, -1]].forEach(([cx, cy, dir], c) => {
    for (let k = 0; k < 16; k++) {
      const a = k * 0.62 + T * 0.6 * dir + c, rad = 24 + k * 15;
      dot(g, k % 3 ? smoke : vio, cx + Math.cos(a) * rad, cy + Math.sin(a) * rad, 44 + k * 3.5, 0.85);
    }
  });
  // smoke creeping along the edges
  for (let i = 0; i < 44; i++) {
    const u = fract(i / 44 + T * 0.013 * (i % 2 ? 1 : -1)), [x, y, nx, ny] = perim(G, u, M * 0.5), d = 22 + 26 * Math.sin(T * 0.9 + i * 1.3);
    dot(g, i % 4 ? smoke : vio, x + nx * d, y + ny * d, 62 + 24 * Math.sin(T * 1.2 + i * 2), 0.75);
  }
  // a violet rim where the dark meets the light
  g.globalCompositeOperation = 'lighter';
  // the rim wanders in and out with the smoke instead of running straight
  const rim = (0.45 + 0.2 * Math.sin(T * 2.4)) * lit, edge = new Path2D(), N = Math.round(2 * (W + H) / 10);
  for (let i = 0; i <= N; i++) {
    const u = i / N, [x, y, nx, ny] = perim(G, u, M * 0.9);
    const d = 14 * Math.sin(u * TAU * 7 + T * 0.9) + 9 * Math.sin(u * TAU * 17 - T * 1.4) + 6 * Math.sin(u * TAU * 41 + T * 2.1) + 10;
    i ? edge.lineTo(x + nx * d, y + ny * d) : edge.moveTo(x + nx * d, y + ny * d);
  }
  edge.closePath(); g.lineJoin = 'round';
  g.strokeStyle = `rgba(150,70,230,${0.18 * rim})`; g.lineWidth = 16; g.stroke(edge);
  g.strokeStyle = `rgba(190,120,255,${Math.min(1, 0.6 * rim)})`; g.lineWidth = 2.5; g.stroke(edge);
  // light being pulled into the dark
  const speck = glow('200,160,255'), r = rng('pull');
  for (let i = 0; i < 40; i++) {
    const c = i % 4, cx = c === 1 || c === 2 ? W : 0, cy = c >= 2 ? H : 0, dir = c % 2 ? -1 : 1;
    const life = fract(T * (0.25 + r() * 0.2) + r()), ph = r() * TAU, rad = 320 * (1 - life), a = ph + life * 6 * dir;
    dot(g, speck, cx + Math.cos(a) * rad, cy + Math.sin(a) * rad, (2.5 + 3 * (1 - life)) * (G.dark ? 1.3 : 1), life < 0.12 ? life / 0.12 : 1 - life * 0.7);
  }
}

function quake(g, t, G) {
  const { W, H, M } = G, per = 2400, n = Math.floor(t / per), age = (t - n * per) / 1000, hit = Math.exp(-age * 4.5);
  const cr = memo(`quake|${W}|${H}`, () => {
    const r = rng('quake'), p = new Path2D();
    const centres = [[W - M * 0.7, M * 1.1], [M * 0.7, H - M * 1.1], [W - M * 0.5, H * 0.56], [M * 0.5, H * 0.3]];
    for (const [cx, cy] of centres) {
      const rays = 9 + Math.floor(r() * 3), ends = [];
      for (let k = 0; k < rays; k++) {
        const a = k / rays * TAU + r() * 0.35, len = 120 + r() * 190, seg = [[cx, cy]];
        p.moveTo(cx, cy);
        for (let s = 1; s <= 7; s++) { const d = len * s / 7, x = cx + Math.cos(a) * d + (r() - 0.5) * 12, y = cy + Math.sin(a) * d + (r() - 0.5) * 12; p.lineTo(x, y); seg.push([x, y]); }
        ends.push(seg);
      }
      for (const ring of [1, 3, 5]) for (let k = 0; k < rays; k++) {
        if (r() < 0.25) continue;
        const A = ends[k][ring], B = ends[(k + 1) % rays][ring];
        p.moveTo(A[0], A[1]); p.lineTo((A[0] + B[0]) / 2 + (r() - 0.5) * 14, (A[1] + B[1]) / 2 + (r() - 0.5) * 14); p.lineTo(B[0], B[1]);
      }
    }
    return { p, centres };
  });
  const shake = Math.sin(age * 70) * 8 * Math.exp(-age * 6);
  // the air turns pale where it's cracked, brighter at each hit
  g.fillStyle = `rgba(215,230,250,${0.32 + 0.3 * hit})`; g.fillRect(-20, -20, W + 40, H + 40);
  // cracks: a dark split with light inside (drawn once), and their blue glow (drawn once), laid on with the shake
  const split = baked(g, G, 'quake-split', m => {
    m.lineJoin = 'round'; m.lineCap = 'round';
    m.strokeStyle = 'rgba(18,24,34,0.85)'; m.lineWidth = 4.5; m.stroke(cr.p);
    m.strokeStyle = '#ffffff'; m.lineWidth = 1.8; m.stroke(cr.p);
  });
  const blue = baked(g, G, 'quake-glow', m => { m.lineJoin = 'round'; m.lineCap = 'round'; m.strokeStyle = 'rgb(150,215,255)'; m.lineWidth = 11; m.stroke(cr.p); });
  const put = (cv, al, op) => { g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = al; g.globalCompositeOperation = op; g.drawImage(cv, shake * G.sc, shake * 0.6 * G.sc); g.restore(); };
  put(split, 1, 'source-over'); put(blue, 0.15 + 0.55 * hit, 'lighter');
  g.translate(shake, shake * 0.6);
  g.globalCompositeOperation = 'lighter';
  // the shock goes out from where it struck
  const [cx, cy] = cr.centres[n % 4];
  for (const lag of [0, 0.13, 0.26]) {
    const a = age - lag;
    if (a <= 0 || a > 0.9) continue;
    g.strokeStyle = `rgba(225,240,255,${(1 - a / 0.9) * 0.95})`; g.lineWidth = 9 * (1 - a / 0.9) + 1.5;
    g.beginPath(); g.arc(cx, cy, a * 950, 0, TAU); g.stroke();
  }
  // chips of shattered air, shaken loose
  const r = rng('chips'); g.fillStyle = 'rgba(240,248,255,0.85)'; g.beginPath();
  for (let i = 0; i < 30; i++) {
    const [ccx, ccy] = cr.centres[i % 4], a = r() * TAU, d = 30 + r() * 150, s = 4 + r() * 7, jx = Math.sin(age * 90 + i) * 4 * hit;
    const x = ccx + Math.cos(a) * d + jx, y = ccy + Math.sin(a) * d;
    g.moveTo(x, y - s); g.lineTo(x + s * 0.8, y + s * 0.5); g.lineTo(x - s * 0.6, y + s * 0.7); g.closePath();
  }
  g.fill();
}

function observeRings(g, T, C, k) {
  const [cx, cy, cw, ch] = C, mx = cx + cw / 2, my = cy + ch / 2, R0 = Math.hypot(cw, ch) / 2 + 40;
  g.lineWidth = 1.6;
  for (let i = 0; i < 6; i++) {
    const a = fract(T / 3.4 + i / 6), R = R0 + a * 280, al = Math.pow(1 - a, 1.2) * Math.min(1, a * 8) * k;
    g.strokeStyle = i % 2 ? `rgba(255,214,120,${0.75 * al})` : `rgba(140,240,255,${0.85 * al})`;
    g.beginPath(); g.arc(mx, my, R, 0, TAU); g.stroke();
  }
  // a fine radar sweep, outside the black coating
  const sw = T * 1.4;
  for (let j = 0; j < 10; j++) {
    const a = sw - j * 0.045;
    g.strokeStyle = `rgba(160,240,255,${(0.3 - j * 0.028) * k})`; g.lineWidth = 1.4;
    g.beginPath(); g.moveTo(mx + Math.cos(a) * R0, my + Math.sin(a) * R0); g.lineTo(mx + Math.cos(a) * 640, my + Math.sin(a) * 640); g.stroke();
  }
  const mote = glow('170,240,255'), gold = glow('255,214,120');
  for (let i = 0; i < 18; i++) {
    const a = i * 0.97 + T * 0.55 * (i % 2 ? 1 : -1), rad = Math.max(cw, ch) * 0.5 + 70 + (i % 5) * 22;
    dot(g, i % 3 ? mote : gold, mx + Math.cos(a) * rad * 0.95, my + Math.sin(a) * rad * 0.78, 3 + (i % 3), 0.85 * k);
  }
}

// ---------- Light ----------
// Gilded light, kept clean: a fine gold line inlaid in the frame that two comets of light race round (opposite ways,
// with long fading tails), soft beams fanning slowly out of the top corners, lens sparkles that flare and fade, and
// motes of light drifting in the margin. No flat wash, so the paper stays paper.
function rayFan() {
  let c = sprites.get('rayfan');
  if (c) return c;
  const S = 512;
  c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d'), r = rng('rayfan');
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 16; i++) {
    const a = 0.05 + r() * 1.47, w = 0.006 + Math.pow(r(), 2) * 0.05, al = Math.min(1, (0.18 + r() * 0.42) * 1.6), L = S * (0.65 + r() * 0.35);
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, L);
    gr.addColorStop(0, `rgba(255,246,214,${al})`); gr.addColorStop(0.35, `rgba(255,222,140,${al * 0.5})`); gr.addColorStop(1, 'rgba(255,210,120,0)');
    g.fillStyle = gr; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a - w) * L, Math.sin(a - w) * L); g.lineTo(Math.cos(a + w) * L, Math.sin(a + w) * L); g.closePath(); g.fill();
  }
  sprites.set('rayfan', c);
  return c;
}
function light(g, t, G) {
  const { W, H, M } = G, T = t / 1000, ins = M * 0.5;
  g.globalCompositeOperation = 'lighter';
  const breathe = 0.5 + 0.5 * Math.sin(T * 1.6);

  // a warm glow held tight to the frame, and the gold line inlaid in it
  const inlay = baked(g, G, 'lightInlay', m => {
    m.shadowColor = 'rgba(255,196,96,1)';
    m.globalCompositeOperation = 'lighter';   // each laid on twice: a richer glow, drawn once
    for (let k = 0; k < 2; k++) {
      m.shadowBlur = 50 * G.sc; m.lineWidth = M * 0.8; m.strokeStyle = 'rgba(255,206,120,0.5)'; m.strokeRect(ins, ins, W - 2 * ins, H - 2 * ins);
      m.shadowBlur = 10 * G.sc; m.lineWidth = 3.2; m.strokeStyle = 'rgba(255,232,170,0.8)'; m.strokeRect(ins, ins, W - 2 * ins, H - 2 * ins);
    }
    m.shadowBlur = 0; m.lineWidth = 1.2; m.strokeStyle = 'rgba(255,252,236,0.9)'; m.strokeRect(ins, ins, W - 2 * ins, H - 2 * ins);
  });
  stamp(g, inlay, 0.78 + 0.22 * breathe, 'lighter');
  sweep(g, G, inlay, 0, 0, W, H, fract(T / 3.8) * 1.5 - 0.25, 0.09, 1);
  sweep(g, G, inlay, 0, 0, W, H, fract(T / 3.8) * 1.5 - 0.25, 0.04, 1);   // a sheen gliding along the gold

  // beams fanning slowly out of the top corners (and fainter from the bottom ones)
  const fan = rayFan(), L = Math.max(W, H) * 0.62;
  [[0, 0, 0, 1], [W, 0, Math.PI / 2, 1], [W, H, Math.PI, 0.55], [0, H, Math.PI * 1.5, 0.55]].forEach(([cx, cy, a0, k], i) => {
    g.save(); g.translate(cx, cy); g.rotate(a0 + Math.sin(T * 0.45 + i * 1.7) * 0.16);
    g.globalAlpha = Math.min(1, k * (0.85 + 0.15 * Math.sin(T * 0.9 + i * 2.3))); g.drawImage(fan, 0, 0, L, L); g.restore();
  });
  g.globalAlpha = 1;

  // drifting motes and a few soft out-of-focus discs
  const motes = memo(`motes|${W}|${H}`, () => { const r = rng('motes'); return Array.from({ length: 70 }, () => [r(), r(), r(), r() * TAU, r()]); });
  const dotS = soft('255,214,120'), hotS = soft('255,252,240', 32), bk = bokeh();
  for (let i = 0; i < motes.length; i++) {
    const [u, d, s, ph, z] = motes[i];
    const [x, y, nx, ny] = perim(G, u + T * (0.004 + s * 0.006) * (i % 2 ? 1 : -1), ins);
    const off = 8 + d * 95 + Math.sin(T * 0.8 + ph) * 12, tw = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(T * (1.5 + s * 2.5) + ph), 3);
    if (z > 0.8) dot(g, bk, x + nx * off, y + ny * off, 12 + s * 18, 0.8 * tw * (1 - d * 0.4));
    else { dot(g, dotS, x + nx * off, y + ny * off, 5 + s * 7, 0.9 * tw * (1 - d * 0.5)); dot(g, hotS, x + nx * off, y + ny * off, 1.8 + s * 1.8, tw); }
  }

  // two comets racing round the gold line, opposite ways
  const head = flareSprite(), tail = soft('255,206,110', 32), hot = soft('255,250,232', 32), bloom = soft('255,220,140');
  for (const [u0, dir] of [[0.08, 1], [0.58, -1]]) {
    const u = u0 + dir * T / 5.2;
    for (let k = 60; k >= 0; k--) {
      const f = k / 60, [x, y] = perim(G, u - dir * f * 0.15, ins);
      dot(g, tail, x, y, 18 * Math.pow(1 - f, 1.3) + 2, 0.8 * Math.pow(1 - f, 1.5));
      if (k < 20) dot(g, hot, x, y, 5 * (1 - k / 20) + 1.2, 0.95 * (1 - k / 20));
    }
    const [x, y] = perim(G, u, ins), s = 96 + 10 * Math.sin(T * 9 + u0 * 10);
    dot(g, bloom, x, y, 58, 1); dot(g, bloom, x, y, 30, 0.8);
    g.globalAlpha = 1; g.drawImage(head, x - s, y - s, s * 2, s * 2);
  }

  // sparkles: flare up, turn a little, fade
  const fl = flareSprite(), gl = memo(`glints|${W}|${H}`, () => {
    const r = rng('glints2');
    return Array.from({ length: 20 }, () => { const [x, y, nx, ny] = perim(G, r(), ins), d = Math.pow(r(), 1.6) * 80; return [x + nx * d, y + ny * d, 2.2 + r() * 2.2, r(), 34 + r() * 40, r() * TAU]; });
  });
  for (const [x, y, P, s, sz, ph] of gl) {
    const l = fract(T / P + s);
    if (l > 0.32) continue;
    const e = Math.pow(Math.sin(Math.PI * l / 0.32), 2), R = sz * (0.45 + 0.55 * e);
    g.save(); g.translate(x, y); g.rotate(ph + l * 0.9); g.globalAlpha = e; g.drawImage(fl, -R, -R, R * 2, R * 2); g.restore();
  }
  g.globalAlpha = 1;
}

// the edge effects: how far in each reaches (top, bottom, left, right) and how it's laid on
export const FRUIT_FX = {
  flame: { depth: [100, 190, 130, 130], blend: 'source-over', draw: flame },
  ice: { depth: [110, 120, 125, 125], blend: 'source-over', draw: ice, still: 1700 },          // the glint mid-sweep
  thunder: { depth: [105, 115, 120, 120], blend: 'lighter', draw: thunder, still: 2600 + 150, under: 'rgba(22,22,64,0.32)' },
  magma: { depth: [100, 125, 120, 120], blend: 'source-over', draw: magma, still: 3850 },     // lava through the middle, cracks at full glow
  dark: { depth: [120, 130, 130, 130], blend: 'source-over', draw: dark },
  quake: { depth: [125, 135, 140, 140], blend: 'source-over', draw: quake, still: 2400 + 170 },
  light: { depth: [105, 115, 120, 120], blend: 'lighter', draw: light, under: 'rgba(70,40,6,0.2)' },
};
export function drawFruit(g, id, G, t) {
  const f = FRUIT_FX[id];
  if (!f || !hasDoc()) return;
  const tt = t === STILL_T && f.still != null ? f.still : t;   // some show best at a particular moment
  const mask = edgeMask(g, G, f.depth, id);
  // added light washes out on pale paper: lay a faint darker glow underneath first, so beams and bolts keep their shape
  if (f.under && !G.dark) {
    const w = g.canvas.width, h = g.canvas.height;
    const u = cached(`u|${id}|${w}|${h}|${f.depth}|${G.holes ? G.holes.join(';') : ''}`, w, h, m => { m.drawImage(mask, 0, 0); m.globalCompositeOperation = 'source-in'; m.fillStyle = f.under; m.fillRect(0, 0, w, h); });
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.drawImage(u, 0, 0); g.restore();
  }
  layer(g, G, mask, f.blend, lg => f.draw(lg, tt, G));
}

// =====================================================================================================================
// Haki: round the card
// =====================================================================================================================

// o.rings: just thin radar rings, a fine sweep and motes (used in All Three Haki, so it doesn't cloud the black coating)
function observe(g, t, G, k = 1, o = {}) {
  const C = cardOf(G), [cx, cy, cw, ch, rr] = C, mx = cx + cw / 2, my = cy + ch / 2, T = t / 1000, [px, py, pw, ph] = G.P;
  g.globalCompositeOperation = 'lighter';
  if (o.rings) { observeRings(g, T, C, k); return; }
  const gl = g.createRadialGradient(mx, my, Math.min(cw, ch) * 0.4, mx, my, Math.max(pw, ph) * 0.62);
  gl.addColorStop(0, `rgba(40,190,230,${(0.42 + 0.1 * Math.sin(T * 2)) * k})`); gl.addColorStop(1, 'rgba(40,190,230,0)');
  g.fillStyle = gl; g.fillRect(px, py, pw, ph);
  // ripples going out from the card: it senses everything around it
  const R0 = Math.hypot(cw, ch) / 2 - 20;
  for (let i = 0; i < 5; i++) {
    const a = fract(T / 3 + i / 5), R = R0 + a * 300, al = Math.pow(1 - a, 1.1) * Math.min(1, a * 6) * k;
    g.beginPath(); g.arc(mx, my, R, 0, TAU);
    g.strokeStyle = `rgba(90,225,255,${0.3 * al})`; g.lineWidth = 22; g.stroke();
    g.strokeStyle = `rgba(230,253,255,${al})`; g.lineWidth = 3; g.stroke();
  }
  // a sweep going round, like something listening
  const sw = T * 1.4;
  for (let j = 0; j < 14; j++) {
    const a = sw - j * 0.05;
    g.strokeStyle = `rgba(140,240,255,${(0.32 - j * 0.022) * k})`; g.lineWidth = 3;
    g.beginPath(); g.moveTo(...fromCard(C, a, 4)); g.lineTo(mx + Math.cos(a) * 600, my + Math.sin(a) * 600); g.stroke();
  }
  // a glimpse of what's next: faint copies of the card a step either side
  for (const s of [-1, 1]) {
    const o = s * (30 + 24 * Math.sin(T * 1.9 + s)), al = (0.45 + 0.25 * Math.sin(T * 3.7 + s * 2)) * k;
    roundRect(g, cx + o, cy - Math.abs(o) * 0.12, cw, ch, rr);
    g.strokeStyle = `rgba(150,240,255,${al})`; g.lineWidth = 2.5; g.stroke();
    g.fillStyle = `rgba(80,200,240,${al * 0.18})`; g.fill();
  }
  // motes circling the card
  const mote = glow('140,240,255');
  for (let i = 0; i < 22; i++) {
    const a = i * 0.97 + T * 0.55 * (i % 2 ? 1 : -1), rad = Math.max(cw, ch) * 0.5 + 36 + (i % 5) * 20;
    dot(g, mote, mx + Math.cos(a) * rad * 0.95, my + Math.sin(a) * rad * 0.78, 4 + (i % 3), 0.9 * k);
  }
}

// o.tight: a close coating hugging the card (All Three Haki)
function armament(g, t, G, k = 1, o = {}) {
  const C = cardOf(G), [cx, cy, cw, ch, rr] = C, mx = cx + cw / 2, my = cy + ch / 2, T = t / 1000;
  // the black spreads out from the card, its edge rippling like something alive
  const halo = new Path2D(), N = 220, reach = o.tight ? 52 : 120 * k;
  for (let i = 0; i <= N; i++) {
    const u = i / N, a = u * TAU;
    const d = reach * (0.5 + 0.16 * Math.sin(u * TAU * 5 + T * 2.4) + 0.1 * Math.sin(u * TAU * 11 - T * 3.3) + 0.34 * Math.pow(Math.abs(Math.sin(u * TAU * 9 + T * 1.7 + Math.sin(u * 40) * 0.6)), 6));
    const [x, y] = fromCard(C, a, d);
    i ? halo.lineTo(x, y) : halo.moveTo(x, y);
  }
  halo.closePath();
  g.fillStyle = 'rgba(6,5,10,0.96)'; g.fill(halo);
  // hardened like polished metal: a faint cool sheen near the card, darkest at the rippling edge
  const met = g.createRadialGradient(mx, my, Math.min(cw, ch) * 0.5, mx, my, Math.max(cw, ch) * 0.5 + reach);
  met.addColorStop(0, 'rgba(98,86,140,0.62)'); met.addColorStop(1, 'rgba(0,0,0,0)');
  g.save(); g.clip(halo); g.fillStyle = met; g.fillRect(mx - cw, my - ch, cw * 2, ch * 2); g.restore();
  // gloss: violet sheen and a hard white highlight that slides round it
  const a = T * 0.9, R = Math.max(cw, ch);
  g.save(); g.clip(halo);
  const sh = g.createLinearGradient(mx - Math.cos(a) * R, my - Math.sin(a) * R, mx + Math.cos(a) * R, my + Math.sin(a) * R);
  sh.addColorStop(0, 'rgba(110,40,170,0)'); sh.addColorStop(0.44, 'rgba(120,50,190,0)'); sh.addColorStop(0.48, 'rgba(160,90,240,0.36)'); sh.addColorStop(0.5, 'rgba(255,255,255,0.85)');
  sh.addColorStop(0.52, 'rgba(160,90,240,0.36)'); sh.addColorStop(0.56, 'rgba(120,50,190,0)'); sh.addColorStop(1, 'rgba(110,40,170,0)');
  g.globalCompositeOperation = 'lighter'; g.fillStyle = sh; g.fillRect(mx - R, my - R, R * 2, R * 2);
  g.restore();
  // a violet rim so the black's shape reads against the dark window
  g.strokeStyle = 'rgba(150,70,240,0.28)'; g.lineWidth = 12; g.stroke(halo);
  g.strokeStyle = 'rgba(190,120,255,0.92)'; g.lineWidth = 3; g.stroke(halo);
  // the card's own edge hardens to polished black, with light running round it
  g.globalCompositeOperation = 'source-over';
  roundRect(g, cx - 3, cy - 3, cw + 6, ch + 6, rr + 2);
  g.strokeStyle = '#08070c'; g.lineWidth = 13; g.stroke();
  const p = fract(T / 2.2), hx = mx + Math.cos(p * TAU) * R, hy = my + Math.sin(p * TAU) * R;
  const hl = g.createRadialGradient(hx, hy, 0, hx, hy, R * 0.55);
  hl.addColorStop(0, 'rgba(255,255,255,0.95)'); hl.addColorStop(0.35, 'rgba(200,160,255,0.5)'); hl.addColorStop(1, 'rgba(200,160,255,0)');
  g.globalCompositeOperation = 'lighter'; g.strokeStyle = hl; g.lineWidth = 4; g.stroke();
  // little black sparks flick off it
  g.globalCompositeOperation = 'source-over';
  const tick = Math.floor(t / 110);
  for (let i = 0; i < (o.tight ? 0 : 5); i++) {
    const r = rng(`ar${i}|${tick}`), ang = r() * TAU, [x1, y1] = fromCard(C, ang, reach * 0.6), [x2, y2] = fromCard(C, ang + (r() - 0.5) * 0.2, reach + 30 + r() * 50);
    const b = boltPath(x1, y1, x2, y2, rng(`ar${i}|${tick}`), 14, 0);
    for (const [w, col] of [[6, 'rgba(160,80,255,0.4)'], [2.2, '#050308']]) { g.strokeStyle = col; g.lineWidth = w; strokeBolt(g, b); }
  }
}

// o.inner: start the bolts and the red this far out from the card (All Three Haki keeps the black coating clear)
function conqueror(g, t, G, k = 1, o = {}) {
  const C = cardOf(G), [cx, cy, cw, ch] = C, mx = cx + cw / 2, my = cy + ch / 2, T = t / 1000, [px, py, pw, ph] = G.P;
  const per = 3200, age = t % per, burst = age < 650 ? 1 - age / 650 : 0;
  // the air round the card turns heavy and red
  const pr = g.createRadialGradient(mx, my, Math.min(cw, ch) * 0.35 + (o.inner || 0), mx, my, Math.max(pw, ph) * 0.65);
  pr.addColorStop(0, `rgba(150,0,18,${(0.55 + 0.12 * Math.sin(T * 3) + 0.3 * burst) * k})`); pr.addColorStop(1, 'rgba(40,0,6,0)');
  g.fillStyle = pr; g.fillRect(px, py, pw, ph);
  // black lightning out of the card
  const tick = Math.floor(t / 85), n = Math.round((7 + 10 * burst) * k);
  g.lineJoin = 'round'; g.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const seed = `cq${i}|${tick}`, r = rng(seed), a = r() * TAU, [x1, y1] = fromCard(C, a, 2 + (o.inner || 0));
    const len = 170 + r() * 220 + burst * 160;
    let x2 = x1 + Math.cos(a + (r() - 0.5) * 0.6) * len, y2 = y1 + Math.sin(a + (r() - 0.5) * 0.6) * len;
    x2 = Math.max(px + 6, Math.min(px + pw - 6, x2)); y2 = Math.max(py + 6, Math.min(py + ph - 6, y2));
    const b = boltPath(x1, y1, x2, y2, rng(seed + 'b'), 44, 2);
    for (const [w, col] of [[24, 'rgba(255,10,40,0.3)'], [11, 'rgba(255,40,60,0.95)'], [5.5, '#040001']]) { g.strokeStyle = col; g.lineWidth = w; strokeBolt(g, b); }
  }
}

// the frame flashes red when Conqueror's Haki bursts out (outside the paper only). Each bolt runs a short way along the
// frame from where it starts. With a Devil Fruit worn too, the frame isn't flooded red (the fruit keeps its colours):
// just the bolts and a thin red line.
function conquerorBand(g, t, G) {
  const age = t % 3200, burst = age < 650 ? 1 - age / 650 : 0;
  if (burst <= 0) return;
  const { W, H, M } = G;
  g.save(); g.setTransform(G.sc, 0, 0, G.sc, 0, 0); bandClip(g, G);
  if (!G.fruit) { g.fillStyle = `rgba(120,0,16,${0.75 * burst})`; g.fillRect(0, 0, W, H); }
  else {
    g.globalCompositeOperation = 'lighter'; g.strokeStyle = `rgba(255,40,60,${0.55 * burst})`; g.lineWidth = 2.5;
    g.strokeRect(M * 0.5, M * 0.5, W - M, H - M); g.globalCompositeOperation = 'source-over';
  }
  const tick = Math.floor(t / 85);
  g.lineJoin = 'round'; g.lineCap = 'round';
  for (let i = 0; i < 8; i++) {
    const r = rng(`cqb${i}|${tick}`), u = (i + r()) / 8, [x, y] = perim(G, u, M * 0.5);
    const [ex, ey] = perim(G, u + 0.04 + r() * 0.06, M * 0.5);
    const b = boltPath(x, y, ex, ey, rng(`cqb${i}|${tick}b`), 18, 1);
    for (const [w, col] of [[10, `rgba(255,30,50,${0.5 * burst})`], [3, `rgba(10,0,2,${burst})`]]) { g.strokeStyle = col; g.lineWidth = w; strokeBolt(g, b); }
  }
  g.restore();
}

export const HAKI_FX = {
  observe: { parts: [['observe', 1]] },
  armament: { parts: [['armament', 1]], still: 21780 },   // gloss across the card, highlight at its top right
  conqueror: { parts: [['conqueror', 1]], band: true, still: 3200 + 380 },
  // each in its own ring: Conqueror's red and lightning out in the window, a tight black coating on the card, and
  // Observation's thin rings and motes over both
  all: { parts: [['conqueror', 0.8, { inner: 60 }], ['armament', 1, { tight: true }], ['observe', 0.85, { rings: true }]], band: true, still: 3200 + 380 },
};
const HAKI_DRAW = { observe: [observe, 'lighter'], armament: [armament, 'source-over'], conqueror: [conqueror, 'source-over'] };
export function drawHaki(g, id, G, t) {
  const h = HAKI_FX[id];
  if (!h || !hasDoc()) return;
  const mask = hakiMask(g, G), tt = t === STILL_T && h.still != null ? h.still : t;
  for (const [part, k, o] of h.parts) { const [fn, blend] = HAKI_DRAW[part]; layer(g, G, mask, blend, lg => fn(lg, tt, G, k, o)); }
  if (h.band) conquerorBand(g, tt, G);
}

// Whole-poster designs (3 Jan 2027). Every rank, and every design in the points shop, is a complete poster rendered as real
// relief (scripts/posterart): paper on a jetty, bolted iron, steel, lacquer and gold. This file lays the live parts on top:
// the card, the name, the bounty, the medal and plate, the small print. Metal lettering is lit here, in the same light as
// the picture, so a name looks struck from the same piece. Used by src/posterart.js; runs in the iPhone app's web view too.
import { roundRect, rng } from './posterkit';

const HEAD = '"PosterHead", "Playfair Display", Georgia, serif', SC = '"PosterSC", "IM FELL English SC", Georgia, serif', NUM = '"PosterNum", "Bodoni Moda", Georgia, serif';
export const WIN = [150, 350, 780, 616];      // the opening the card sits in (the same numbers as scripts/posterart/engine.py)

// how each design letters a name: struck metal, printed ink, or cut in. small = the small print. band = how deep its frame is.
export const DESIGNS = {
  rookie: { label: 'Weathered Notice', kind: 'ink', ink: '#2c1a0c', small: '#3d2712', band: 44 },
  supernova: { label: 'Bolted Iron', kind: 'metal', mat: 'brass', small: '#dcbc85', band: 60, dark: true },
  worstgen: { label: 'Brushed Steel', kind: 'cut', ink: '#060c15', small: '#070d16', band: 56 },
  warlord: { label: 'Navy & Gold', kind: 'metal', mat: 'gold', small: '#e6c987', band: 58, dark: true },
  emperor: { label: 'Crimson & Gold', kind: 'metal', mat: 'gold', small: '#eccb8d', band: 62, dark: true },
  king: { label: 'Crown & Jewels', kind: 'metal', mat: 'gold', small: '#ead09a', band: 60, dark: true },
  sail: { label: 'Sailcloth', kind: 'ink', ink: '#1d2c40', small: '#2a3a50', band: 52 },
  navy: { label: 'Navy Bond', kind: 'ink', ink: '#10305f', small: '#1b3f78', band: 34, feet: [1426, 1451] },
  drift: { label: 'Driftwood', kind: 'cut', ink: '#1f110a', small: '#f6ead0', light: true, band: 30 },
  map: { label: 'Treasure Map', kind: 'ink', ink: '#3c200c', small: '#4b2d11', band: 36 },
  seaking: { label: 'Sea King', kind: 'metal', mat: 'silver', small: '#cfeee9', band: 56, dark: true },
  storm: { label: 'Storm Front', kind: 'metal', mat: 'silver', small: '#cfe0f5', band: 54, dark: true, glow: 'rgba(70,140,255,0.85)' },
  black: { label: 'Black Notice', kind: 'foil', mat: 'gold', small: '#d9b767', band: 40, dark: true },
  scorch: { label: 'Scorched', kind: 'ink', ink: '#1f0f06', small: '#2a1508', low: '#f3d3a4', band: 60 },
};
// which design a poster wears. The black and scorched papers became designs of their own, so they win over the frame.
const BY_FRAME = { parchment: 'rookie', stone: 'supernova', steel: 'worstgen', gold: 'warlord', crimson: 'emperor', holo: 'king' };
export const designOf = d => (d.paper === 'black' ? 'black' : d.paper === 'scorch' ? 'scorch' : BY_FRAME[d.frame || 'parchment'] || (DESIGNS[d.frame] ? d.frame : 'rookie'));

// ---------- metal lettering ----------
const METAL = {
  gold: [[1, 0.69, 0.26], [0.2, 0.085, 0.015]], brass: [[0.95, 0.66, 0.32], [0.18, 0.085, 0.02]], silver: [[0.95, 0.97, 1], [0.16, 0.18, 0.22]], steel: [[0.86, 0.9, 0.96], [0.09, 0.115, 0.15]],
};
const ss = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
// how far every point inside the letters is from their edge (squared distances, one line at a time: Felzenszwalb)
function inside(alpha, w, h) {
  const INF = 1e9, f = new Float32Array(w * h), n = Math.max(w, h), v = new Int32Array(n), z = new Float32Array(n + 1), q = new Float32Array(n), o = new Float32Array(n);
  for (let i = 0; i < f.length; i++) { const a = alpha[i * 4 + 3] / 255; f[i] = a >= 0.999 ? INF : a <= 0.001 ? 0 : a * a; }
  const line = len => {
    let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
    for (let i = 1; i < len; i++) {
      let s = (q[i] + i * i - (q[v[k]] + v[k] * v[k])) / (2 * i - 2 * v[k]);
      while (s <= z[k]) { k--; s = (q[i] + i * i - (q[v[k]] + v[k] * v[k])) / (2 * i - 2 * v[k]); }
      k++; v[k] = i; z[k] = s; z[k + 1] = INF;
    }
    k = 0; for (let i = 0; i < len; i++) { while (z[k + 1] < i) k++; const e = i - v[k]; o[i] = e * e + q[v[k]]; }
  };
  for (let x = 0; x < w; x++) { for (let y = 0; y < h; y++) q[y] = f[y * w + x]; line(h); for (let y = 0; y < h; y++) f[y * w + x] = o[y]; }
  for (let y = 0; y < h; y++) { for (let x = 0; x < w; x++) q[x] = f[y * w + x]; line(w); for (let x = 0; x < w; x++) f[y * w + x] = Math.sqrt(o[x]); }
  return f;
}
// draw(k) paints the letters in black on a clear canvas the size of the box; what comes back is those letters in relief.
// foil = pressed flat (gold leaf on board) instead of standing up.
export function struck(w, h, draw, mat, { bevel = 14, foil = false, seed = 1, top = 0 } = {}) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const k = cv.getContext('2d', { willReadFrequently: true }); k.fillStyle = '#000'; draw(k);
  const im = k.getImageData(0, 0, w, h), px = im.data, d = inside(px, w, h), ht = new Float32Array(w * h), [F, P] = METAL[mat] || METAL.gold;
  // a slow unevenness, so broad faces of metal aren't flat colour
  const r = rng(`struck|${seed}`), wv = Array.from({ length: 5 }, () => [0.01 + r() * 0.05, 0.01 + r() * 0.06, r() * 6.28, 0.25 + r() * 0.5]);
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    if (!d[i]) continue;
    const t = Math.min(1, d[i] / (foil ? 1.6 : bevel)); let n = 0;
    for (const q of wv) n += Math.sin(x * q[0] + y * q[1] + q[2]) * q[3];
    ht[i] = (foil ? 1.2 * t + n * 1.5 : bevel * 1.02 * t * (1.42 - 0.42 * t) + n * 0.35) + (r() - 0.5) * 0.05;
  }
  // a little smoothing takes the steps out of the ridge line
  const sm = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) for (let x = 1, i = y * w + 1; x < w - 1; x++, i++) if (d[i]) sm[i] = (ht[i] * 4 + (ht[i - 1] + ht[i + 1] + ht[i - w] + ht[i + w]) * 2 + ht[i - w - 1] + ht[i - w + 1] + ht[i + w - 1] + ht[i + w + 1]) / 16;
  for (let y = 1; y < h - 1; y++) for (let x = 1, i = y * w + 1; x < w - 1; x++, i++) {
    if (!d[i]) continue;
    const u = x / w * 2 - 1, v = (y + top) / 780 - 1;
    let nx = -(sm[i + 1] - sm[i - 1]) / 2 + u * 0.1, ny = -(sm[i + w] - sm[i - w]) / 2 + v * 0.13; const l = 1 / Math.sqrt(nx * nx + ny * ny + 1); nx *= l; ny *= l;
    const rx = 2 * l * nx, ry = 2 * l * ny, rz = 2 * l * l - 1, up = -(ry * 0.82 + rx * 0.57);
    let env = 0.19 + 0.52 * ss(-0.45, 0.5, up) + 0.95 * ss(0.42, 0.9, up) * (1 - 0.45 * ss(0.92, 1, up)) + 0.34 * ss(0.38, 0.95, -up) + 0.1 * ss(0.2, 0.7, rx - ry * 0.2) - 0.11 * Math.exp(-(((up + 0.2) / 0.12) ** 2));
    env *= 1 + 0.26 * Math.exp(-(((x / w * 840 * 0.78 + (y + top) * 0.62 - 900) / 300) ** 2));
    const sp = Math.pow(Math.min(1, Math.max(0, rx * -0.45 + ry * -0.62 + rz * 0.64)), 44) * 0.85, pat = foil ? 0 : Math.max(0, 1 - d[i] / 2.4) * 0.35, j = i * 4;
    for (let c = 0; c < 3; c++) { let q = F[c] * env * 1.22 * (1 - pat) + P[c] * (0.45 + env * 0.5) * pat + sp * (F[c] * 0.45 + 0.55); q *= 1.1; q = q * (1 + q * 0.1) / (1 + q * 0.34); px[j + c] = Math.pow(Math.min(1, q * 1.2), 1 / 1.1) * 255; }
  }
  k.putImageData(im, 0, 0); return cv;
}

// ---------- the live parts ----------
function fit(g, text, font, size, maxW, gap = 0, min = 18) { let s = size; for (;;) { g.font = font(s); if (g.measureText(text).width + gap * s * ([...text].length - 1) <= maxW || s <= min) return s; s -= 2; } }
function spaced(g, text, x, y, gap) {
  const ch = [...text], ws = ch.map(c => g.measureText(c).width); let cx = x - (ws.reduce((a, b) => a + b, 0) + gap * (ch.length - 1)) / 2;
  const al = g.textAlign; g.textAlign = 'left'; ch.forEach((c, i) => { g.fillText(c, cx, y); cx += ws[i] + gap; }); g.textAlign = al;
}
// the app's "฿" as a B with two strokes, to match the figures
function berry(g, text, cx, y, size) {
  const sym = text.startsWith('฿'), num = sym ? text.slice(1) : text; g.font = `900 ${size}px ${NUM}`;
  const bw = sym ? g.measureText('B').width : 0, gap = sym ? size * 0.12 : 0, nw = g.measureText(num).width; let x = cx - (bw + gap + nw) / 2;
  const al = g.textAlign; g.textAlign = 'left';
  if (sym) { g.fillText('B', x, y); const sw = Math.max(5, size * 0.055); g.fillRect(x + bw * 0.3, y - size * 0.86, sw, size); g.fillRect(x + bw * 0.52, y - size * 0.86, sw, size); }
  g.fillText(num, x + bw + gap, y); g.textAlign = al;
}
// one line of lettering in the design's own way. draw(k) writes it in a box x, y, w, h (the box's own corner is 0,0)
function lettering(g, D, [x, y, w, h], draw, bevel, seed, gilt) {
  const kind = gilt && D.kind !== 'metal' ? 'metal' : D.kind, mat = gilt && !D.mat ? 'gold' : D.mat;
  if (kind === 'metal' || kind === 'foil') {
    const im = struck(w, h, draw, mat, { bevel, foil: kind === 'foil', seed, top: y });
    if (D.glow) { g.save(); g.shadowColor = D.glow; g.shadowBlur = 26; g.drawImage(im, x, y); g.restore(); }
    if (kind === 'metal') { g.save(); g.shadowColor = 'rgba(0,0,0,0.85)'; g.shadowBlur = 3; g.drawImage(im, x, y); g.shadowColor = gilt && !D.dark ? 'rgba(40,20,0,0.6)' : 'rgba(0,0,0,0.7)'; g.shadowBlur = 9; g.shadowOffsetX = 5; g.shadowOffsetY = 8; g.drawImage(im, x, y); g.restore(); }
    g.drawImage(im, x, y); return;
  }
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const k = cv.getContext('2d'); k.fillStyle = D.ink; draw(k);
  if (kind === 'ink') {      // where the press didn't quite reach
    const r = rng(`ink|${seed}`); k.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < w * h / 190; i++) { k.globalAlpha = 0.25 + r() * 0.6; k.beginPath(); k.arc(r() * w, r() * h, 0.4 + r() * 1.5, 0, 7); k.fill(); }
    g.save(); g.globalAlpha = 0.93; g.drawImage(cv, x, y); g.restore(); return;
  }
  // cut in: light catches the lower lip, the far wall is in shade
  const lip = document.createElement('canvas'); lip.width = w; lip.height = h; const q = lip.getContext('2d'); q.drawImage(cv, 0, 0); q.globalCompositeOperation = 'source-in'; q.fillStyle = '#fff'; q.fillRect(0, 0, w, h);
  g.save(); g.globalAlpha = D.label === 'Driftwood' ? 0.26 : 0.6; g.drawImage(lip, x + 1.4, y + 2); g.globalAlpha = 0.97; g.drawImage(cv, x, y); g.restore();
  k.globalCompositeOperation = 'source-atop'; const gr = k.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(0,0,0,0.5)'); gr.addColorStop(1, 'rgba(110,140,180,0.06)'); k.fillStyle = gr; k.fillRect(0, 0, w, h);
  g.drawImage(cv, x, y);
}

// Paints a poster on its plate. d is paintPoster's data; art = { medal, plate } for the rank. Returns where the card is.
export function paintOnPlate(cv, d, plate, art, border) {
  const W = 1080, H = 1560, D = DESIGNS[designOf(d)], gilt = d.ink === 'gilt';
  cv.width = W; cv.height = H; const g = cv.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(plate, 0, 0, W, H);
  const [ix, iy, iw, ih] = WIN, seed = `${d.name}|${d.bounty}`;
  // the card, standing a little off the back of its case
  const ch = ih - 40, cw = ch * (d.pic ? (d.pic.width / d.pic.height || 0.716) : 0.716), cx = ix + iw / 2 - cw / 2, cy = iy + 20, rr = 17;
  let card = null, picRect = null;
  if (d.pic || d.preview) {
    g.save(); g.shadowColor = 'rgba(0,0,0,0.75)'; g.shadowBlur = 34; g.shadowOffsetX = 8; g.shadowOffsetY = 16; roundRect(g, cx, cy, cw, ch, rr); g.fillStyle = '#000'; g.fill(); g.restore();
    g.save(); g.shadowColor = 'rgba(0,0,0,0.9)'; g.shadowBlur = 8; roundRect(g, cx, cy, cw, ch, rr); g.fillStyle = '#000'; g.fill(); g.shadowColor = 'transparent'; g.clip();
    if (d.pic) g.drawImage(d.pic, cx, cy, cw, ch);
    else { const b = g.createLinearGradient(cx, cy, cx + cw, cy + ch); b.addColorStop(0, '#2c2620'); b.addColorStop(1, '#100d0a'); g.fillStyle = b; g.fillRect(cx, cy, cw, ch); }
    const sh = g.createLinearGradient(cx, cy, cx + cw, cy + ch); sh.addColorStop(0, 'rgba(255,255,255,0.13)'); sh.addColorStop(0.36, 'rgba(255,255,255,0)'); sh.addColorStop(1, 'rgba(0,0,0,0.14)'); g.fillStyle = sh; g.fillRect(cx, cy, cw, ch); g.restore();
    g.save(); roundRect(g, cx + 0.8, cy + 0.8, cw - 1.6, ch - 1.6, rr); g.lineWidth = 1.6; g.strokeStyle = 'rgba(255,255,255,0.22)'; g.stroke(); g.restore();
    card = [cx - 6, cy - 6, cw + 12, ch + 12, rr + 4]; picRect = [cx, cy, cw, ch, rr];
  }
  if (!d.pic) {
    g.save(); g.fillStyle = 'rgba(255,236,200,0.5)'; g.textAlign = 'center'; g.font = `900 240px ${HEAD}`; g.fillText('?', ix + iw / 2, iy + ih / 2 + 84);
    if (!d.hasCard && !d.preview) { g.font = `30px ${SC}`; g.fillText('Add a card to fill this frame', ix + iw / 2, iy + ih - 46); } g.restore();
  }
  if (card && border) border(g, card);
  // what the card is, the name, the bounty
  const LX = 112, CW = W - 2 * LX;
  g.textAlign = 'center'; g.fillStyle = D.small;
  const [statY, footY] = D.feet || [1439, 1466];
  const line = (t, y, size, maxW, sp, a = 1, low) => { const s = fit(g, t, v => `${v}px ${SC}`, size, maxW, sp / size, 16); g.save(); g.font = `${s}px ${SC}`; g.globalAlpha = a; if (low && D.low) g.fillStyle = D.low; if (D.dark || D.light || (low && D.low)) { g.shadowColor = 'rgba(0,0,0,0.9)'; g.shadowOffsetY = 2; g.shadowBlur = 3; } else if (D.kind === 'cut') { g.shadowColor = 'rgba(255,255,255,0.45)'; g.shadowOffsetY = 1.5; g.shadowBlur = 1; } spaced(g, t, W / 2, y, sp * s / size); g.shadowColor = 'transparent'; g.globalAlpha = a * 0.55; spaced(g, t, W / 2 + 0.6, y, sp * s / size); g.restore(); };
  if (d.cardName) line(d.cardValue ? `${d.cardName}  ·  ${d.cardValue}` : d.cardName, 1034, 36, CW - 100, 0.6);
  // struck and cut names use the title's own face; printed ones keep the old press type
  const inked = D.kind === 'ink' && !gilt, nf = inked ? v => `${v}px ${SC}` : v => `900 ${v}px ${HEAD}`, top = inked ? 104 : 86;
  const name = (d.name || 'Collector').toUpperCase(), ns = fit(g, name, nf, top, CW - 20, 0.03, 36);
  lettering(g, D, [LX - 20, 1040, CW + 40, 108], k => { k.textAlign = 'center'; k.font = nf(ns); spaced(k, name, CW / 2 + 20, 84 - (top - ns) * 0.2, ns * 0.03); }, 12, seed, gilt);
  let bs = 128; for (; bs > 40; bs -= 2) { g.font = `900 ${bs}px ${NUM}`; if (g.measureText(d.bounty.replace('฿', 'B')).width + bs * 0.12 <= CW - 10) break; }
  lettering(g, D, [LX - 20, 1142, CW + 40, 132], k => berry(k, d.bounty, CW / 2 + 20, 102 - (128 - bs) * 0.3, bs), 15, seed + 'b', gilt);
  if (art) {
    const lay = (im, x, y, w, h) => { g.save(); g.shadowColor = 'rgba(8,4,0,0.72)'; g.shadowBlur = 18; g.shadowOffsetX = 4; g.shadowOffsetY = 9; g.drawImage(im, x, y, w, h); g.restore(); };
    lay(art.plate, 150, 1276, 780, 122); lay(art.medal, 176, 1239, 176, 176);
  } else line(`—  ${d.rank}  —`, 1352, 54, CW, 5);
  if (d.stats) line(d.stats, statY, 33, 730, 0.6, 1, true);
  line(`onemate.au${d.date ? `  ·  ${d.date}` : ''}`, footY, 21, 440, 3, 0.9, true);
  return { card, geo: { P: [ix, iy, iw, ih], C: picRect, dark: !!D.dark, band: D.band, plate: true } };
}

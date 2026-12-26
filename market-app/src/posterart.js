// The bounty poster as a picture (8 Dec 2026 redesign). Drawn on a canvas, so what you see on screen is exactly the
// picture you share. Our own design: aged parchment with grain, foxing, folds and a burnt edge, wood-type
// "WANTED", your most valuable card as the portrait, a brass tack and a OneMate stamp. No One Piece artwork,
// emblems or wording (the bounty figure uses the app's own points name).
// Fonts (public/fonts, SIL Open Font License): Playfair Display Black, IM FELL English SC and Italic, Bodoni Moda Black.
//
// 12 Dec 2026 (points shop tiers): the poster has slots, each with its own looks: frame, paper, pin, stamp, card
// border, lettering and effect. Rank frames come with your bounty; the rest are unlocked in the points shop or as a
// tier's completion bonus. Every look is our own drawing (sea, ships, maps, wax and foil), nothing copied.
import { siteBase } from './ocr';
import { frameArtUrl } from './posterassets';
import { rankArtUrls } from './rankassets';
import { bolt, rng, roundRect } from './posterkit';
import { FRUIT_FX, HAKI_FX, STILL_T, drawFruit, drawHaki, posterGeo } from './posterfx';

export const POSTER_W = 1080, POSTER_H = 1560;
const INK = '#2a1b0c', RED = '#8a2a18';
const HEAD = '"PosterHead", "Playfair Display", Georgia, serif';
const SC = '"PosterSC", "IM FELL English SC", Georgia, serif';
const IT = '"PosterItalic", "IM FELL English", Georgia, serif';
const NUM = '"PosterNum", "Bodoni Moda", Georgia, serif';   // full-height (lining) figures for the bounty

// ---------- assets ----------
let fontsP = null;
// srcs (12 Dec 2026, the iPhone/Android app): { 'poster-head.woff2': 'data:font/woff2;base64,…', … } used in place
// of the site's /fonts/ files, so the poster draws offline inside the app's web view
export function loadPosterFonts(srcs) {
  if (fontsP) return fontsP;
  if (typeof document === 'undefined' || typeof FontFace === 'undefined') return (fontsP = Promise.resolve());
  const base = srcs ? '' : siteBase() + 'fonts/';
  const faces = [['PosterHead', 'poster-head.woff2', { weight: '900' }], ['PosterSC', 'poster-sc.woff2', {}], ['PosterItalic', 'poster-italic.woff2', { style: 'italic' }], ['PosterNum', 'poster-num.woff2', { weight: '900' }]];
  fontsP = Promise.all(faces.map(([name, file, desc]) => {
    const f = new FontFace(name, `url(${srcs ? srcs[file] : base + file})`, desc);
    return f.load().then(x => { document.fonts.add(x); }).catch(() => {});
  })).then(() => {});
  return fontsP;
}

// the card picture: the first address that loads with CORS (so the poster can still be shared), else one for the screen only
export function loadCardPicture(urls) {
  const list = (urls || []).filter(Boolean);
  const one = (src, cors) => new Promise(res => {
    const i = new Image();
    if (cors) i.crossOrigin = 'anonymous';
    let done = false; const end = v => { if (!done) { done = true; res(v); } };
    i.onload = () => end(i); i.onerror = () => end(null); i.src = src; setTimeout(() => end(null), 7000);
  });
  return (async () => {
    for (const u of list) { const i = await one(u, true); if (i) return { img: i, clean: true }; }
    for (const u of list) { const i = await one(u, false); if (i) return { img: i, clean: false }; }
    return { img: null, clean: true };
  })();
}

// ---------- helpers ----------
const fitFont = (g, text, family, size, maxW, extra = '', min = 18) => {
  let s = size;
  for (;;) { g.font = `${extra}${s}px ${family}`; if (g.measureText(text).width <= maxW || s <= min) return s; s -= 2; }
};
// text with letter spacing (canvas letterSpacing isn't everywhere yet)
function spaced(g, text, x, y, gap) {
  const chars = [...text], widths = chars.map(ch => g.measureText(ch).width);
  const total = widths.reduce((a, b) => a + b, 0) + gap * (chars.length - 1);
  let cx = x - total / 2;
  const align = g.textAlign; g.textAlign = 'left';
  chars.forEach((ch, i) => { g.fillText(ch, cx, y); cx += widths[i] + gap; });
  g.textAlign = align;
  return total;
}
function ragged(g, x, y, w, h, r, amp) {
  g.beginPath();
  const step = 14;
  g.moveTo(x, y);
  for (let i = 0; i <= w; i += step) g.lineTo(x + i, y + (r() - 0.5) * amp);
  for (let i = 0; i <= h; i += step) g.lineTo(x + w + (r() - 0.5) * amp, y + i);
  for (let i = w; i >= 0; i -= step) g.lineTo(x + i, y + h + (r() - 0.5) * amp);
  for (let i = h; i >= 0; i -= step) g.lineTo(x + (r() - 0.5) * amp, y + i);
  g.closePath();
}
function rule(g, x1, x2, y, diamond, behind = '#e6cf9b') {
  g.fillRect(x1, y - 3, x2 - x1, 2.5); g.fillRect(x1, y + 3, x2 - x1, 1.2);
  if (diamond) {
    const cx = (x1 + x2) / 2;
    g.save(); g.fillStyle = behind; g.fillRect(cx - 34, y - 8, 68, 16); g.restore();
    g.beginPath(); g.moveTo(cx, y - 9); g.lineTo(cx + 9, y); g.lineTo(cx, y + 9); g.lineTo(cx - 9, y); g.closePath(); g.fill();
    g.beginPath(); g.arc(cx - 22, y, 3.2, 0, 7); g.arc(cx + 22, y, 3.2, 0, 7); g.fill();
  }
}
const goldGrad = (g, x1, y1, x2, y2) => {
  const gr = g.createLinearGradient(x1, y1, x2, y2);
  [[0, '#7a5214'], [0.18, '#e9c46a'], [0.34, '#a8782a'], [0.5, '#fff0b0'], [0.66, '#b5862e'], [0.84, '#f0d27c'], [1, '#7a5214']].forEach(([o, c]) => gr.addColorStop(o, c));
  return gr;
};
const TAU_ = Math.PI * 2;
const RAINBOW = ['#ff6ec7', '#ffd36e', '#7cff9b', '#6ecbff', '#b48cff', '#ff6ec7'];
// twisted rope along a path of straight runs: [[x1,y1,x2,y2], ...]
function rope(g, runs, thick) {
  for (const [x1, y1, x2, y2] of runs) {
    const len = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / len, uy = (y2 - y1) / len, nx = -uy, ny = ux;
    g.save(); g.lineCap = 'round';
    g.strokeStyle = '#3d2a12'; g.lineWidth = thick + 3; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
    const step = thick * 0.82;
    for (let s = 0; s <= len; s += step) {
      const cx = x1 + ux * s, cy = y1 + uy * s, h = thick / 2;
      const ax = cx + nx * h - ux * h * 0.7, ay = cy + ny * h - uy * h * 0.7, bx = cx - nx * h + ux * h * 0.7, by = cy - ny * h + uy * h * 0.7;
      const gr = g.createLinearGradient(ax, ay, bx, by);
      gr.addColorStop(0, '#f0d9a6'); gr.addColorStop(0.45, '#c79b5a'); gr.addColorStop(1, '#6e4b1f');
      g.strokeStyle = gr; g.lineWidth = step * 0.78;
      g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke();
    }
    g.restore();
  }
}

// the bounty figure: the app's "฿" drawn as a B with two strokes, so it matches the heading face
function drawBounty(g, text, cx, y, maxW) {
  const sym = text.startsWith('฿'), num = sym ? text.slice(1) : text;
  const size = fitFont(g, (sym ? 'B ' : '') + num, NUM, 124, maxW, '900 ');
  g.font = `900 ${size}px ${NUM}`;
  const bw = sym ? g.measureText('B').width : 0, gap = sym ? size * 0.12 : 0, nw = g.measureText(num).width;
  let x = cx - (bw + gap + nw) / 2;
  g.textAlign = 'left';
  if (sym) {
    g.fillText('B', x, y);
    const sw = Math.max(5, size * 0.055);
    g.fillRect(x + bw * 0.30, y - size * 0.86, sw, size * 1.0);
    g.fillRect(x + bw * 0.52, y - size * 0.86, sw, size * 1.0);
  }
  g.fillText(num, x + bw + gap, y);
  g.textAlign = 'center';
}

// ---------- the rank on the poster (27 Dec 2026) ----------
// Each rank has its own colour behind the card, and a medal on an engraved name plate under the bounty (rendered
// pictures, src/rankassets.js). Until they have loaded, the rank is written in words as before.
const RANK_BACK = {
  rookie: { bg: ['#4a3520', '#2e2115', '#1d140b'], ray: '232,190,140' },
  supernova: { bg: ['#22405c', '#13243a', '#080f1a'], ray: '255,190,110' },
  worstgen: { bg: ['#3b4a59', '#1d2731', '#0c1218'], ray: '190,212,232' },
  warlord: { bg: ['#2c4a70', '#152740', '#081220'], ray: '240,200,110' },
  emperor: { bg: ['#7a1a20', '#3c0b10', '#180406'], ray: '255,150,110' },
  king: { bg: ['#4a3890', '#221a52', '#0c0a26'], ray: '225,200,255' },
};
const rankArt = {};
const rankPics = {};
// loads a rank's medal and plate (once); resolves to { medal, plate } or null. srcs: { medal, plate } addresses to use
// instead of the website's (the phone app passes data: addresses, so its canvas can still be saved)
export function loadRankArt(id, srcs) {
  if (!id || typeof Image === 'undefined') return Promise.resolve(null);
  if (rankArt[id]) return rankArt[id];
  const urls = srcs || rankArtUrls(id);
  if (!urls) return Promise.resolve(null);
  const one = src => new Promise(res => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = src; });
  rankArt[id] = Promise.all([one(urls.medal), one(urls.plate)]).then(([medal, plate]) => {
    if (!medal || !plate) { delete rankArt[id]; return null; }      // no signal: try again next time
    return (rankPics[id] = { medal, plate });
  });
  return rankArt[id];
}

// ---------- the looks ----------
// Frames: each rank has its own frame around the paper; the rest are unlocked with points (or a tier bonus).
// `moving` frames animate on screen (app/poster.jsx); the shared picture is a still of them.
export const FRAMES = {
  parchment: { label: 'Weathered Parchment', rank: 'rookie' },
  stone: { label: 'Cracked Stone & Iron', rank: 'supernova', trim: '#3c3f44', hi: '#8c9096' },
  steel: { label: 'Brushed Steel', rank: 'worstgen', trim: '#6f757c', hi: '#e6ebef' },
  gold: { label: 'Gold Leaf', rank: 'warlord', trim: '#8a6420', hi: '#ffe7a3' },
  crimson: { label: 'Crimson & Charcoal Foil', rank: 'emperor', trim: '#5a1414', hi: '#ff8a7a' },
  holo: { label: 'Holographic Gold', rank: 'king', trim: '#a07a28', hi: '#fff6c8', moving: 'shimmer' },
  sail: { label: 'Sailcloth', unlock: 'frame_sail', trim: '#6b5434', hi: '#f2e6cc' },
  navy: { label: 'Navy Notice', unlock: 'frame_navy', trim: '#2b3a4e', hi: '#b9c7d8' },
  drift: { label: 'Driftwood & Rope', unlock: 'frame_drift', trim: '#4a3c2e', hi: '#d9c6a4' },
  map: { label: 'Treasure Map', unlock: 'frame_map', trim: '#6e4f26', hi: '#f1dcaa' },
  seaking: { label: 'Sea King Scales', unlock: 'frame_seaking', trim: '#0f4a4f', hi: '#9ff5e6', moving: 'scales' },
  storm: { label: 'Storm Front', unlock: 'frame_storm', trim: '#1c2633', hi: '#c9e4ff', moving: 'storm' },
};
export const RANK_FRAME = { rookie: 'parchment', supernova: 'stone', worstgen: 'steel', warlord: 'gold', emperor: 'crimson', king: 'holo' };
export const PAPERS = {
  parchment: { label: 'Aged Parchment' },
  salt: { label: 'Salt-Stained', unlock: 'paper_salt' },
  scorch: { label: 'Scorched', unlock: 'paper_scorch' },
  black: { label: 'Black Notice', unlock: 'paper_black' },
};
export const PINS = {
  tack: { label: 'Brass Tack' },
  wax: { label: 'Wax Seal', unlock: 'pin_wax' },
  dagger: { label: 'Dagger', unlock: 'pin_dagger' },
  compass: { label: 'Compass Rose', unlock: 'bonus_east' },
  fruit: { label: 'Devil Fruit', unlock: 'bonus_fruit' },
};
export const STAMPS = {
  verified: { label: 'Verified Collector' },
  doa: { label: 'Dead or Alive', unlock: 'stamp_doa' },
  most: { label: 'Most Wanted', unlock: 'stamp_most' },
  seal: { label: 'Emperor’s Seal', unlock: 'stamp_seal' },
};
export const BORDERS = {
  none: { label: 'Plain' },
  holo: { label: 'Holographic', unlock: 'holo' },
  gold: { label: 'Gold Foil', unlock: 'border_gold' },
  prism: { label: 'Prism Foil', unlock: 'border_prism', moving: 'prism' },
};
export const INKS = {
  ink: { label: 'Printer’s Ink' },
  gilt: { label: 'Gilded Lettering', unlock: 'bonus_grand' },
};
export const EFFECTS = {
  none: { label: 'None' },
  embers: { label: 'Drifting Embers', unlock: 'fx_embers', moving: 'embers' },
  aura: { label: 'Conqueror’s Aura', unlock: 'bonus_new', moving: 'aura' },
  // 12 Dec 2026: Devil Fruits (src/posterfx.js), round the poster's edge
  flame: { label: 'Flame Fruit', unlock: 'fx_flame', moving: 'fruit' },
  ice: { label: 'Ice Fruit', unlock: 'fx_ice', moving: 'fruit' },
  thunder: { label: 'Thunder Fruit', unlock: 'fx_thunder', moving: 'fruit' },
  quake: { label: 'Quake Fruit', unlock: 'fx_quake', moving: 'fruit' },
  magma: { label: 'Magma Fruit', unlock: 'fx_magma', moving: 'fruit' },
  light: { label: 'Light Fruit', unlock: 'fx_light', moving: 'fruit' },
  dark: { label: 'Darkness Fruit', unlock: 'fx_dark', moving: 'fruit' },
};
// 12 Dec 2026: Haki (src/posterfx.js), round the card; a slot of its own, so it can go with any effect
export const HAKIS = {
  none: { label: 'None' },
  observe: { label: 'Observation Haki', unlock: 'haki_observe', moving: 'haki' },
  armament: { label: 'Armament Haki', unlock: 'haki_armament', moving: 'haki' },
  conqueror: { label: 'Conqueror’s Haki', unlock: 'haki_conqueror', moving: 'haki' },
  all: { label: 'All Three Haki', unlock: 'bonus_haki', moving: 'haki' },
};
// every slot, in the order the poster page shows them; the first look in each is the free default (frames: your rank)
export const SLOTS = [
  { id: 'frame', label: 'Frame', looks: FRAMES },
  { id: 'paper', label: 'Paper', looks: PAPERS },
  { id: 'pin', label: 'Pin', looks: PINS },
  { id: 'stamp', label: 'Stamp', looks: STAMPS },
  { id: 'border', label: 'Card border', looks: BORDERS },
  { id: 'ink', label: 'Lettering', looks: INKS },
  { id: 'fx', label: 'Effect', looks: EFFECTS },
  { id: 'haki', label: 'Haki', looks: HAKIS },
];
export const slotLooks = id => (SLOTS.find(s => s.id === id) || {}).looks || {};
// the default look of a slot (frames: by rank)
export const DEFAULTS = { paper: 'parchment', pin: 'tack', stamp: 'verified', border: 'none', ink: 'ink', fx: 'none', haki: 'none' };

// how each paper is printed
const LOOK = {
  parchment: { base: '#e4cb94', stops: ['#f1dfb2', '#e8d09c', '#d4b27a'], fiber: ['#7a5426', '#fff5dc'], fox: '122,74,24', foxA: 0.12, edge: '110,64,20', edgeDark: '70,36,8', ink: INK, red: RED, behind: '#e6cf9b', grain: 0.22, amp: 9 },
  salt: { base: '#d8d1bb', stops: ['#efeadb', '#ddd4b9', '#c2b490'], fiber: ['#6f6450', '#ffffff'], fox: '92,86,70', foxA: 0.08, edge: '84,78,62', edgeDark: '44,42,36', ink: '#211e19', red: '#7d2a1c', behind: '#e4dcc4', grain: 0.2, amp: 9 },
  scorch: { base: '#d6b071', stops: ['#e8cd95', '#d4ad6c', '#b0803f'], fiber: ['#5e3b14', '#ffe9c0'], fox: '110,60,15', foxA: 0.16, edge: '80,40,8', edgeDark: '22,10,3', ink: '#22140a', red: '#7a1f10', behind: '#dbbb80', grain: 0.24, amp: 18 },
  black: { base: '#1d1b19', stops: ['#2e2a26', '#201e1b', '#131211'], fiber: ['#c9a65a', '#000000'], fox: '201,166,90', foxA: 0.035, edge: '0,0,0', edgeDark: '0,0,0', ink: '#d9b664', red: '#c4402f', behind: '#252220', grain: 0.1, amp: 9, dark: true },
};

// 16 Dec 2026: rendered frame pictures (src/posterassets.js). loadFrameArt(id) fetches one (once); paintFrame uses
// it when it's there. The picture is the whole poster's frame at 1080 × 1560, its band 42 px wide.
const frameArt = {};
export function loadFrameArt(id, src) {
  if (!id || typeof Image === 'undefined') return Promise.resolve(null);
  if (frameArt[id] !== undefined) return Promise.resolve(frameArt[id] && frameArt[id].then ? frameArt[id] : frameArt[id]);
  const url = src || frameArtUrl(id);
  if (!url) { frameArt[id] = null; return Promise.resolve(null); }
  const p = new Promise(res => { const im = new Image(); im.onload = () => { frameArt[id] = im; res(im); }; im.onerror = () => { frameArt[id] = null; res(null); }; im.src = url; });
  frameArt[id] = p; return p;
}
// lay the frame picture round a W × H area whose band is M wide: corners as they are, edges cut (not stretched) to fit
function drawFrameArt(g, im, W, H, M) {
  const k = M / 34, SW = im.naturalWidth || im.width, SH = im.naturalHeight || im.height;
  if (Math.abs(k - 1) < 0.01 && Math.abs(W - SW) < 2 && Math.abs(H - SH) < 2) { g.drawImage(im, 0, 0, W, H); return; }
  // a smaller area (the shop's swatches): the frame's bottom-right corner at the band's own scale, mirrored into the other
  // three quarters, so the light runs evenly round it
  const hw = W / 2, hh = H / 2, sw = Math.min(SW / 2, hw / k), sh = Math.min(SH / 2, hh / k);
  for (const [fx, fy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { g.save(); g.translate(hw, hh); g.scale(fx, fy); g.drawImage(im, SW - sw, SH - sh, sw, sh, -0.5, -0.5, hw + 0.5, hh + 0.5); g.restore(); }
}

// the band around the paper (inside the canvas edge, M px wide) in the frame's material
function paintFrame(g, id, W, H, M, r) {
  const f = FRAMES[id];
  if (!f || id === 'parchment') return;
  const art = frameArt[id];
  if (art && !art.then) {
    g.save(); g.fillStyle = f.trim; g.beginPath(); g.rect(0, 0, W, H); g.rect(M, M, W - 2 * M, H - 2 * M); g.fill('evenodd');
    drawFrameArt(g, art, W, H, M); g.restore(); return;
  }
  const s = M / 34;
  g.save();
  g.beginPath(); g.rect(0, 0, W, H); g.rect(M - 4 * s, M + 2 * s, W - 2 * M + 8 * s, H - 2 * M - 4 * s); g.clip('evenodd');
  const lin = (stops, x2 = W, y2 = H) => { const gr = g.createLinearGradient(0, 0, x2, y2); stops.forEach(([o, col]) => gr.addColorStop(o, col)); return gr; };
  const area = W * H / (1080 * 1560);
  if (id === 'stone') {
    g.fillStyle = lin([[0, '#55585d'], [0.5, '#3b3e43'], [1, '#2a2c30']]); g.fillRect(0, 0, W, H);
    for (let i = 0; i < 2600 * area; i++) { g.fillStyle = r() < 0.5 ? 'rgba(0,0,0,0.25)' : 'rgba(255,255,255,0.08)'; g.fillRect(r() * W, r() * H, (1 + r() * 3) * s, (1 + r() * 3) * s); }
    g.strokeStyle = 'rgba(10,10,12,0.75)'; g.lineWidth = 1.6 * s;
    for (let i = 0; i < 16; i++) {   // cracks
      let x = r() < 0.5 ? r() * W : (r() < 0.5 ? r() * M : W - r() * M), y = r() * H;
      g.beginPath(); g.moveTo(x, y);
      for (let j = 0; j < 5; j++) { x += (r() - 0.5) * 40 * s; y += (r() - 0.5) * 60 * s; g.lineTo(x, y); }
      g.stroke();
    }
  } else if (id === 'steel') {
    g.fillStyle = lin([[0, '#9aa1a8'], [0.3, '#d9dee2'], [0.55, '#868d94'], [0.8, '#c8ced3'], [1, '#7b8289']], W, 0); g.fillRect(0, 0, W, H);
    g.globalAlpha = 0.18; for (let y = 0; y < H; y += 2) { g.fillStyle = r() < 0.5 ? '#ffffff' : '#3a3f44'; g.fillRect(0, y, W, 1); } g.globalAlpha = 1;
  } else if (id === 'gold' || id === 'holo') {
    g.fillStyle = lin([[0, '#7a5414'], [0.2, '#e9c46a'], [0.4, '#a87a24'], [0.6, '#f7dc8c'], [0.8, '#9a6c1c'], [1, '#e2b85a']]); g.fillRect(0, 0, W, H);
    for (let i = 0; i < 700 * area; i++) { g.fillStyle = `rgba(255,${230 + r() * 25},${150 + r() * 80},${0.15 + r() * 0.35})`; g.fillRect(r() * W, r() * H, (2 + r() * 6) * s, (1 + r() * 4) * s); }
    if (id === 'holo') {
      const hg = g.createLinearGradient(0, 0, W, H);
      RAINBOW.forEach((col, i, a) => hg.addColorStop(i / (a.length - 1), col));
      g.globalCompositeOperation = 'overlay'; g.globalAlpha = 0.55; g.fillStyle = hg; g.fillRect(0, 0, W, H);
      g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    }
  } else if (id === 'crimson') {
    g.fillStyle = lin([[0, '#2a2a2e'], [0.35, '#6d1717'], [0.5, '#b0302a'], [0.65, '#5a1212'], [1, '#1f1f23']]); g.fillRect(0, 0, W, H);
    const sh = lin([[0, 'rgba(255,255,255,0)'], [0.48, 'rgba(255,200,190,0.28)'], [0.52, 'rgba(255,200,190,0.28)'], [1, 'rgba(255,255,255,0)']]);
    g.fillStyle = sh; g.fillRect(0, 0, W, H);
  } else if (id === 'sail') {
    g.fillStyle = '#d8c7a2'; g.fillRect(0, 0, W, H);
    g.globalAlpha = 0.25; for (let i = 0; i < W; i += 3) { g.fillStyle = '#8a7350'; g.fillRect(i, 0, 1, H); } for (let j = 0; j < H; j += 3) { g.fillStyle = '#f6ecd6'; g.fillRect(0, j, W, 1); } g.globalAlpha = 1;
    // rope just outside the paper
    g.strokeStyle = '#7a5a2c'; g.lineWidth = 9 * s; g.setLineDash([14 * s, 6 * s]); g.strokeRect(M / 2, M / 2, W - M, H - M); g.setLineDash([]);
    g.strokeStyle = 'rgba(255,240,200,0.5)'; g.lineWidth = 2 * s; g.setLineDash([6 * s, 14 * s]); g.strokeRect(M / 2, M / 2, W - M, H - M); g.setLineDash([]);
  } else if (id === 'navy') {
    g.fillStyle = lin([[0, '#3d5068'], [1, '#1e2a3a']]); g.fillRect(0, 0, W, H);
    for (let i = 0; i < 1600 * area; i++) { g.fillStyle = 'rgba(200,215,235,0.06)'; g.fillRect(r() * W, r() * H, 2 * s, 2 * s); }
  } else if (id === 'drift') {
    // sun-bleached planks: long ones top and bottom, standing ones at the sides
    g.fillStyle = '#6f604f'; g.fillRect(0, 0, W, H);
    const plank = (x, y, w, h, across) => {
      const gr = across ? g.createLinearGradient(0, y, 0, y + h) : g.createLinearGradient(x, 0, x + w, 0);
      const t = 0.85 + r() * 0.3;
      gr.addColorStop(0, `rgb(${150 * t | 0},${136 * t | 0},${116 * t | 0})`); gr.addColorStop(0.5, `rgb(${122 * t | 0},${108 * t | 0},${90 * t | 0})`); gr.addColorStop(1, `rgb(${84 * t | 0},${72 * t | 0},${58 * t | 0})`);
      g.fillStyle = gr; g.fillRect(x, y, w, h);
      g.strokeStyle = 'rgba(40,30,20,0.35)'; g.lineWidth = 0.9 * s;
      const n = 5, L = across ? w : h;
      for (let i = 0; i < n; i++) {
        const o = (across ? h : w) * (0.15 + r() * 0.7);
        g.beginPath();
        for (let k = 0; k <= L; k += 18 * s) { const wob = Math.sin(k / (60 * s) + i * 2) * 2.2 * s + (r() - 0.5) * s; across ? (k ? g.lineTo(x + k, y + o + wob) : g.moveTo(x + k, y + o + wob)) : (k ? g.lineTo(x + o + wob, y + k) : g.moveTo(x + o + wob, y + k)); }
        g.stroke();
      }
      for (let i = 0; i < 2; i++) {   // knots
        const kx = across ? x + r() * w : x + w * (0.3 + r() * 0.4), ky = across ? y + h * (0.3 + r() * 0.4) : y + r() * h;
        g.fillStyle = 'rgba(52,38,24,0.55)'; g.beginPath(); g.ellipse(kx, ky, (across ? 7 : 3) * s, (across ? 3 : 7) * s, 0, 0, 7); g.fill();
      }
      g.strokeStyle = 'rgba(20,14,8,0.7)'; g.lineWidth = 1.5 * s; g.strokeRect(x, y, w, h);
    };
    plank(0, 0, W * 0.55, M, true); plank(W * 0.55, 0, W * 0.45, M, true);
    plank(0, H - M, W * 0.4, M, true); plank(W * 0.4, H - M, W * 0.6, M, true);
    plank(0, M, M, H * 0.5 - M, false); plank(0, H * 0.5, M, H * 0.5 - M, false);
    plank(W - M, M, M, H * 0.45 - M, false); plank(W - M, H * 0.45, M, H * 0.55 - M, false);
    // salt bloom on the old wood
    for (let i = 0; i < 900 * area; i++) { g.fillStyle = 'rgba(235,230,215,0.10)'; g.fillRect(r() * W, r() * H, (1 + r() * 3) * s, s); }
  } else if (id === 'map') {
    g.fillStyle = lin([[0, '#c7a468'], [0.5, '#b38d52'], [1, '#8f6c38']]); g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(80,52,20,0.28)'; g.lineWidth = 1 * s;   // lines of latitude and longitude
    for (let x = 0; x < W; x += 54 * s) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
    for (let y = 0; y < H; y += 54 * s) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
    // coastlines with hatched shallows
    g.strokeStyle = 'rgba(70,44,16,0.75)'; g.lineWidth = 1.6 * s;
    for (let i = 0; i < 9; i++) {
      const side = i % 4, t = r();
      let x = side === 0 ? t * W : side === 1 ? W - M * 0.2 : side === 2 ? t * W : M * 0.2, y = side === 0 ? M * 0.2 : side === 1 ? t * H : side === 2 ? H - M * 0.2 : t * H;
      g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 10; k++) { x += (side % 2 ? (r() - 0.5) * 10 : 14 + r() * 10) * s; y += (side % 2 ? 14 + r() * 10 : (r() - 0.5) * 10) * s; g.lineTo(x, y); }
      g.stroke();
    }
    // a dotted route round the whole poster, with an X
    g.strokeStyle = '#8a2a18'; g.lineWidth = 2.4 * s; g.setLineDash([8 * s, 7 * s]);
    g.beginPath(); g.moveTo(M * 0.5, H * 0.2);
    for (let y = H * 0.2; y < H - M; y += 60 * s) g.lineTo(M * (0.35 + 0.3 * Math.sin(y / (90 * s))), y);
    for (let x = M; x < W - M; x += 60 * s) g.lineTo(x, H - M * (0.35 + 0.3 * Math.sin(x / (90 * s))));
    g.stroke(); g.setLineDash([]);
    g.lineWidth = 3.2 * s; const xx = W - M * 1.4, xy = H - M * 0.5, xs = 7 * s;
    g.beginPath(); g.moveTo(xx - xs, xy - xs); g.lineTo(xx + xs, xy + xs); g.moveTo(xx + xs, xy - xs); g.lineTo(xx - xs, xy + xs); g.stroke();
    // age: darker towards the corners
    const vg = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.4, W / 2, H / 2, Math.max(W, H) * 0.65);
    vg.addColorStop(0, 'rgba(60,36,10,0)'); vg.addColorStop(1, 'rgba(60,36,10,0.45)'); g.fillStyle = vg; g.fillRect(0, 0, W, H);
  } else if (id === 'seaking') {
    // overlapping scales that shift from deep teal to violet, each with a lit rim
    g.fillStyle = lin([[0, '#082a30'], [0.5, '#0f3f45'], [1, '#1e1838']]); g.fillRect(0, 0, W, H);
    const sw = 22 * s, sh = 13 * s;
    for (let row = 0, y = -sh; y < H + sh; row++, y += sh) {
      for (let x = (row % 2) * sw / 2 - sw; x < W + sw; x += sw) {
        const hue = 172 + 70 * Math.sin((x / W) * 3.1 + (y / H) * 4.2), light = 26 + 10 * Math.sin(x * 0.05 + y * 0.03);
        const gr = g.createRadialGradient(x + sw / 2, y - sh * 0.1, 1, x + sw / 2, y + sh * 0.5, sw * 0.75);
        gr.addColorStop(0, `hsl(${hue},70%,${light + 26}%)`); gr.addColorStop(0.55, `hsl(${hue + 12},60%,${light}%)`); gr.addColorStop(1, `hsl(${hue + 30},55%,${light - 14}%)`);
        g.fillStyle = gr; g.beginPath(); g.arc(x + sw / 2, y, sw / 2, 0, Math.PI); g.closePath(); g.fill();
        g.strokeStyle = `hsla(${hue - 10},90%,80%,0.35)`; g.lineWidth = 1 * s; g.beginPath(); g.arc(x + sw / 2, y, sw / 2 - 0.5 * s, 0.15, Math.PI - 0.15); g.stroke();
      }
    }
    const sh2 = lin([[0, 'rgba(255,255,255,0)'], [0.45, 'rgba(190,255,240,0.20)'], [0.55, 'rgba(220,180,255,0.20)'], [1, 'rgba(255,255,255,0)']]);
    g.fillStyle = sh2; g.fillRect(0, 0, W, H);
  } else if (id === 'storm') {
    g.fillStyle = lin([[0, '#26313f'], [0.5, '#161d27'], [1, '#0d1117']]); g.fillRect(0, 0, W, H);
    for (let i = 0; i < 140 * Math.max(0.15, area); i++) {   // rolling cloud
      const x = r() * W, y = r() < 0.5 ? r() * H : (r() < 0.5 ? r() * M * 2 : H - r() * M * 2), rad = (18 + r() * 46) * s;
      const cg = g.createRadialGradient(x, y, 0, x, y, rad);
      cg.addColorStop(0, `rgba(${120 + r() * 40},${132 + r() * 40},${150 + r() * 40},0.22)`); cg.addColorStop(1, 'rgba(120,135,150,0)');
      g.fillStyle = cg; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    g.strokeStyle = 'rgba(180,200,220,0.16)'; g.lineWidth = 1 * s;   // rain
    for (let i = 0; i < 900 * area; i++) { const x = r() * W, y = r() * H; g.beginPath(); g.moveTo(x, y); g.lineTo(x - 5 * s, y + 16 * s); g.stroke(); }
    g.shadowColor = 'rgba(170,210,255,0.9)'; g.shadowBlur = 12 * s; g.strokeStyle = '#e4f1ff'; g.lineWidth = 2.2 * s;   // still bolts
    bolt(g, W * 0.18, 0, W * 0.3, M * 0.95, r, 10 * s); bolt(g, W - M * 0.2, H * 0.32, W - M * 0.9, H * 0.42, r, 8 * s); bolt(g, W * 0.72, H, W * 0.62, H - M * 0.9, r, 10 * s);
    g.shadowBlur = 0;
  }
  // bevel: dark outside, light inside
  g.lineWidth = 3 * s; g.strokeStyle = 'rgba(0,0,0,0.55)'; g.strokeRect(1.5 * s, 1.5 * s, W - 3 * s, H - 3 * s);
  g.strokeStyle = f.hi; g.globalAlpha = 0.65; g.strokeRect(M - 8 * s, M - 2 * s, W - 2 * M + 16 * s, H - 2 * M + 4 * s); g.globalAlpha = 1;
  // rivets / corner pieces
  if (id !== 'drift' && id !== 'map') [[M / 2, M / 2], [W - M / 2, M / 2], [M / 2, H - M / 2], [W - M / 2, H - M / 2]].forEach(([x, y]) => {
    const rv = g.createRadialGradient(x - 3 * s, y - 3 * s, 1, x, y, 11 * s); rv.addColorStop(0, f.hi); rv.addColorStop(1, f.trim);
    g.fillStyle = rv; g.beginPath(); g.arc(x, y, 10 * s, 0, 7); g.fill();
  });
  g.restore();
}

// pieces of a frame that sit over the paper's corners (drawn after the paper)
function frameTop(g, id, W, H, M) {
  const s = M / 34;
  if (id === 'drift') {
    // rope lashed round each corner
    const L = 74 * s, t = 13 * s;
    rope(g, [[M * 0.5, M * 0.5 + L, M * 0.5 + L, M * 0.5], [W - M * 0.5 - L, M * 0.5, W - M * 0.5, M * 0.5 + L],
      [M * 0.5, H - M * 0.5 - L, M * 0.5 + L, H - M * 0.5], [W - M * 0.5 - L, H - M * 0.5, W - M * 0.5, H - M * 0.5 - L]], t);
  } else if (id === 'map') {
    compassRose(g, M * 1.35, M * 1.45, 50 * s, true);
  }
}

// an eight-point compass rose (used by the Treasure Map frame and the Compass Rose pin)
function compassRose(g, x, y, R, onPaper) {
  g.save(); g.translate(x, y);
  if (onPaper) { g.strokeStyle = 'rgba(60,36,10,0.7)'; g.lineWidth = R * 0.03; g.beginPath(); g.arc(0, 0, R * 0.92, 0, 7); g.stroke(); g.beginPath(); g.arc(0, 0, R * 0.82, 0, 7); g.stroke(); }
  for (let i = 0; i < 8; i++) {
    const long = i % 2 === 0, a = i * Math.PI / 4 - Math.PI / 2, len = long ? R : R * 0.55, wd = R * (long ? 0.16 : 0.12);
    const tip = [Math.cos(a) * len, Math.sin(a) * len], l = [Math.cos(a - Math.PI / 2) * wd, Math.sin(a - Math.PI / 2) * wd], rr = [-l[0], -l[1]];
    g.fillStyle = onPaper ? (long ? '#3b2410' : '#7a5a30') : (long ? '#5a3a0e' : '#8a6420');
    g.beginPath(); g.moveTo(0, 0); g.lineTo(l[0], l[1]); g.lineTo(tip[0], tip[1]); g.closePath(); g.fill();
    g.fillStyle = onPaper ? (long ? '#a8202a' : '#d8bf8a') : (long ? '#fff0b0' : '#e9c46a');
    g.beginPath(); g.moveTo(0, 0); g.lineTo(rr[0], rr[1]); g.lineTo(tip[0], tip[1]); g.closePath(); g.fill();
  }
  g.fillStyle = onPaper ? '#3b2410' : '#5a3a0e'; g.beginPath(); g.arc(0, 0, R * 0.08, 0, 7); g.fill();
  g.font = `${Math.round(R * 0.3)}px ${SC}`; g.textAlign = 'center'; g.fillStyle = onPaper ? '#3b2410' : '#4a2f0a';
  if (onPaper) g.fillText('N', 0, -R * 1.02);
  g.restore();
}

// the paper itself (inside its ragged edge), in one of the papers' looks
function paintPaper(g, L, PX, PY, PW, PH, shape, r, W, H) {
  g.save();
  ragged(g, PX, PY, PW, PH, shape(), L.amp);
  g.shadowColor = 'rgba(0,0,0,0.65)'; g.shadowBlur = 38 * PW / 1012; g.shadowOffsetY = 14 * PW / 1012;
  g.fillStyle = L.base; g.fill();
  g.restore();
  g.save();
  ragged(g, PX, PY, PW, PH, shape(), L.amp);
  g.clip();
  const sc = PW / 1012;
  const pg = g.createLinearGradient(PX, PY, PX + PW, PY + PH);
  pg.addColorStop(0, L.stops[0]); pg.addColorStop(0.45, L.stops[1]); pg.addColorStop(1, L.stops[2]);
  g.fillStyle = pg; g.fillRect(0, 0, W, H);
  // fibres
  g.globalAlpha = L.dark ? 0.06 : 0.07;
  for (let i = 0; i < 520 * sc * sc + 40; i++) {
    g.strokeStyle = r() < 0.5 ? L.fiber[0] : L.fiber[1]; g.lineWidth = (0.6 + r()) * Math.max(0.5, sc);
    const x = PX + r() * PW, y = PY + r() * PH, l = (20 + r() * 90) * sc, a = (r() - 0.5) * 0.5;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  g.globalAlpha = 1;
  // foxing (age spots)
  for (let i = 0; i < 26; i++) {
    const x = PX + r() * PW, y = PY + r() * PH, rad = (12 + r() * 70) * sc;
    const f = g.createRadialGradient(x, y, 0, x, y, rad);
    f.addColorStop(0, `rgba(${L.fox},${0.04 + r() * L.foxA})`); f.addColorStop(1, `rgba(${L.fox},0)`);
    g.fillStyle = f; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  // folds: one down the middle, one across
  const fold = (x1, y1, x2, y2, vert) => {
    const w = 40 * sc;
    const sh = vert ? g.createLinearGradient(x1 - w, 0, x1 + w, 0) : g.createLinearGradient(0, y1 - w, 0, y1 + w);
    sh.addColorStop(0, 'rgba(90,60,20,0)'); sh.addColorStop(0.48, L.dark ? 'rgba(0,0,0,0.35)' : 'rgba(90,60,20,0.10)'); sh.addColorStop(0.5, L.dark ? 'rgba(255,240,210,0.07)' : 'rgba(255,250,230,0.22)'); sh.addColorStop(1, 'rgba(90,60,20,0)');
    g.fillStyle = sh; vert ? g.fillRect(x1 - w, PY, w * 2, PH) : g.fillRect(PX, y1 - w, PW, w * 2);
    g.strokeStyle = L.dark ? 'rgba(255,230,180,0.06)' : 'rgba(80,50,15,0.16)'; g.lineWidth = 1.2 * sc; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
  };
  fold(PX + PW / 2, PY, PX + PW / 2, PY + PH, true);
  fold(PX, PY + PH * 0.47, PX + PW, PY + PH * 0.47, false);
  // salt: tide lines where sea water dried, a bleached wick from the bottom edge, salt crystals
  if (L === LOOK.salt) {
    const wick = g.createLinearGradient(0, PY + PH, 0, PY + PH * 0.72);
    wick.addColorStop(0, 'rgba(150,170,175,0.35)'); wick.addColorStop(1, 'rgba(150,170,175,0)');
    g.fillStyle = wick; g.fillRect(PX, PY + PH * 0.72, PW, PH * 0.3);
    for (let i = 0; i < 7; i++) {
      const cx = PX + r() * PW, cy = PY + (r() < 0.5 ? r() * 0.25 : 0.7 + r() * 0.3) * PH, rad = (40 + r() * 120) * sc;
      g.strokeStyle = `rgba(110,96,70,${0.18 + r() * 0.15})`; g.lineWidth = (1.5 + r() * 2) * sc;
      g.beginPath();
      for (let a = 0; a <= 6.3; a += 0.2) { const rr = rad * (0.85 + 0.25 * Math.sin(a * 3 + i) + (r() - 0.5) * 0.08); a ? g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr) : g.moveTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); }
      g.closePath(); g.stroke();
    }
    // the water line across the bottom
    g.strokeStyle = 'rgba(90,96,90,0.35)'; g.lineWidth = 2.5 * sc; g.beginPath();
    for (let x = PX; x <= PX + PW; x += 12 * sc) { const y = PY + PH * 0.74 + Math.sin(x / (70 * sc)) * 10 * sc + (r() - 0.5) * 6 * sc; x === PX ? g.moveTo(x, y) : g.lineTo(x, y); }
    g.stroke();
    for (let i = 0; i < 1400 * sc * sc + 60; i++) { g.fillStyle = `rgba(255,255,255,${0.25 + r() * 0.5})`; g.fillRect(PX + r() * PW, PY + (0.66 + r() * 0.34) * PH, (1 + r() * 2) * sc, (1 + r() * 2) * sc); }
  }
  // burnt, darker edges
  const vg = g.createRadialGradient(PX + PW / 2, PY + PH / 2, Math.min(PW, PH) * 0.38, PX + PW / 2, PY + PH / 2, Math.max(PW, PH) * 0.66);
  const burn = L === LOOK.scorch;
  vg.addColorStop(0, `rgba(${L.edge},0)`); vg.addColorStop(burn ? 0.7 : 0.8, `rgba(${L.edge},${burn ? 0.35 : 0.22})`); vg.addColorStop(1, `rgba(${L.edgeDark},${burn ? 0.92 : L.dark ? 0.5 : 0.6})`);
  g.fillStyle = vg; g.fillRect(0, 0, W, H);
  if (burn) {   // charred margin just inside the edge
    g.save(); ragged(g, PX, PY, PW, PH, shape(), L.amp); g.lineWidth = 26 * sc; g.strokeStyle = 'rgba(30,14,4,0.55)'; g.shadowColor = 'rgba(0,0,0,0.8)'; g.shadowBlur = 20 * sc; g.stroke(); g.restore();
  }
  g.restore();
}

// burn holes through the paper (scorched paper), in the margins so nothing on the poster is lost
function burnHoles(g, PX, PY, PW, PH, r) {
  const sc = PW / 1012;
  const spots = [[0.045, 0.32], [0.955, 0.43], [0.06, 0.955]];
  for (const [fx, fy] of spots) {
    const cx = PX + PW * fx + (r() - 0.5) * 10 * sc, cy = PY + PH * fy + (r() - 0.5) * 40 * sc, rad = (14 + r() * 14) * sc;
    const pts = []; for (let a = 0; a < 6.28; a += 0.4) pts.push([cx + Math.cos(a) * rad * (0.7 + r() * 0.5), cy + Math.sin(a) * rad * (0.7 + r() * 0.5)]);
    const path = k => { g.beginPath(); pts.forEach(([x, y], i) => { const X = cx + (x - cx) * k, Y = cy + (y - cy) * k; i ? g.lineTo(X, Y) : g.moveTo(X, Y); }); g.closePath(); };
    const ring = g.createRadialGradient(cx, cy, rad * 0.6, cx, cy, rad * 2.4);
    ring.addColorStop(0, 'rgba(20,8,2,0.95)'); ring.addColorStop(0.35, 'rgba(70,30,6,0.7)'); ring.addColorStop(0.6, 'rgba(160,80,20,0.25)'); ring.addColorStop(1, 'rgba(160,80,20,0)');
    g.fillStyle = ring; g.beginPath(); g.arc(cx, cy, rad * 2.4, 0, 7); g.fill();
    path(1.25); g.fillStyle = 'rgba(255,140,40,0.55)'; g.fill();   // a last glow at the rim
    path(1); g.fillStyle = '#0b0908'; g.fill();
  }
}

// ---------- card borders ----------
function holoBorder(g, x, y, w, h, rr) {
  const hg = g.createLinearGradient(x, y, x + w, y + h);
  RAINBOW.forEach((col, i, a) => hg.addColorStop(i / (a.length - 1), col));
  g.save(); g.lineWidth = 10; g.strokeStyle = hg; g.shadowColor = 'rgba(255,255,255,0.6)'; g.shadowBlur = 16;
  roundRect(g, x, y, w, h, rr); g.stroke();
  g.restore();
}
function goldBorder(g, x, y, w, h, rr) {
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.6)'; g.shadowBlur = 10; g.shadowOffsetY = 3;
  g.lineWidth = 14; g.strokeStyle = goldGrad(g, x, y, x + w, y + h); roundRect(g, x, y, w, h, rr); g.stroke();
  g.shadowColor = 'transparent';
  g.lineWidth = 1.5; g.strokeStyle = 'rgba(70,44,8,0.85)'; roundRect(g, x + 5, y + 5, w - 10, h - 10, rr - 4); g.stroke();
  g.strokeStyle = 'rgba(255,246,200,0.8)'; roundRect(g, x - 5, y - 5, w + 10, h + 10, rr + 4); g.stroke();
  // corner pieces: a little gold diamond with a bead either side
  [[x, y], [x + w, y], [x, y + h], [x + w, y + h]].forEach(([cx, cy]) => {
    g.fillStyle = goldGrad(g, cx - 14, cy - 14, cx + 14, cy + 14);
    g.beginPath(); g.moveTo(cx, cy - 17); g.lineTo(cx + 17, cy); g.lineTo(cx, cy + 17); g.lineTo(cx - 17, cy); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(70,44,8,0.8)'; g.lineWidth = 1.5; g.stroke();
    g.fillStyle = '#fff4c4'; g.beginPath(); g.arc(cx - 3, cy - 3, 3, 0, 7); g.fill();
  });
  g.restore();
}
function prismBorder(g, x, y, w, h, rr, r) {
  g.save();
  const hg = g.createLinearGradient(x, y + h, x + w, y);
  ['#ff4fd8', '#ffe066', '#5dffb0', '#4fc3ff', '#a06bff', '#ff4fd8', '#ffe066'].forEach((col, i, a) => hg.addColorStop(i / (a.length - 1), col));
  g.shadowColor = 'rgba(200,180,255,0.9)'; g.shadowBlur = 24; g.lineWidth = 12; g.strokeStyle = hg; roundRect(g, x, y, w, h, rr); g.stroke();
  g.shadowBlur = 0; g.lineWidth = 2; g.strokeStyle = 'rgba(255,255,255,0.85)'; roundRect(g, x + 6, y + 6, w - 12, h - 12, rr - 4); g.stroke();
  // sparkles along the edge
  for (let i = 0; i < 9; i++) {
    const t = r(), side = Math.floor(r() * 4);
    const px = side === 0 ? x + t * w : side === 1 ? x + w : side === 2 ? x + t * w : x, py = side === 0 ? y : side === 1 ? y + t * h : side === 2 ? y + h : y + t * h;
    sparkle(g, px, py, 8 + r() * 10);
  }
  g.restore();
}
function sparkle(g, x, y, s) {
  g.save(); g.fillStyle = '#ffffff'; g.shadowColor = 'rgba(255,255,255,0.95)'; g.shadowBlur = s;
  g.beginPath(); g.moveTo(x, y - s); g.quadraticCurveTo(x, y, x + s, y); g.quadraticCurveTo(x, y, x, y + s); g.quadraticCurveTo(x, y, x - s, y); g.quadraticCurveTo(x, y, x, y - s); g.fill();
  g.restore();
}
function paintBorder(g, id, x, y, w, h, rr, r) {
  if (id === 'holo') holoBorder(g, x, y, w, h, rr);
  else if (id === 'gold') goldBorder(g, x, y, w, h, rr);
  else if (id === 'prism') prismBorder(g, x, y, w, h, rr, r);
}

// ---------- pins ----------
function paintPin(g, id, tx, ty, W, PX, PY, r) {
  g.save();
  if (id === 'wax') {
    const R = 40;
    g.shadowColor = 'rgba(0,0,0,0.5)'; g.shadowBlur = 12; g.shadowOffsetY = 5;
    const blob = () => {
      g.beginPath();
      for (let a = 0, i = 0; a <= 6.3; a += 0.26, i++) { const rr = R * (1 + 0.09 * Math.sin(a * 7 + 1) + 0.05 * Math.sin(a * 13)); a ? g.lineTo(tx + Math.cos(a) * rr, ty + Math.sin(a) * rr) : g.moveTo(tx + Math.cos(a) * rr, ty + Math.sin(a) * rr); }
      g.closePath();
    };
    const wg = g.createRadialGradient(tx - 12, ty - 14, 4, tx, ty, R * 1.15);
    wg.addColorStop(0, '#e4584a'); wg.addColorStop(0.45, '#a8231b'); wg.addColorStop(1, '#5a0d09');
    g.fillStyle = wg; blob(); g.fill();
    // a drip running down
    g.beginPath(); g.moveTo(tx + 18, ty + 30); g.quadraticCurveTo(tx + 26, ty + 58, tx + 20, ty + 66); g.quadraticCurveTo(tx + 12, ty + 60, tx + 12, ty + 34); g.closePath(); g.fill();
    g.shadowColor = 'transparent';
    // the pressed ring and an anchor in relief
    g.lineWidth = 3; g.strokeStyle = 'rgba(60,6,4,0.55)'; g.beginPath(); g.arc(tx + 1, ty + 1, R * 0.7, 0, 7); g.stroke();
    g.strokeStyle = 'rgba(255,170,150,0.35)'; g.beginPath(); g.arc(tx - 1, ty - 1, R * 0.7, 0, 7); g.stroke();
    const anchor = (dx, dy, col) => {
      g.strokeStyle = col; g.lineWidth = 3.6; g.lineCap = 'round';
      g.beginPath(); g.arc(tx + dx, ty - 17 + dy, 4.5, 0, 7); g.stroke();
      g.beginPath(); g.moveTo(tx + dx, ty - 12 + dy); g.lineTo(tx + dx, ty + 18 + dy); g.stroke();
      g.beginPath(); g.moveTo(tx - 10 + dx, ty - 6 + dy); g.lineTo(tx + 10 + dx, ty - 6 + dy); g.stroke();
      g.beginPath(); g.arc(tx + dx, ty + 4 + dy, 15, 0.35, Math.PI - 0.35); g.stroke();
      g.beginPath(); g.moveTo(tx + 14 + dx, ty + 5 + dy); g.lineTo(tx + 17 + dx, ty + 12 + dy); g.lineTo(tx + 10 + dx, ty + 11 + dy); g.moveTo(tx - 14 + dx, ty + 5 + dy); g.lineTo(tx - 17 + dx, ty + 12 + dy); g.lineTo(tx - 10 + dx, ty + 11 + dy); g.stroke();
    };
    anchor(1.5, 1.5, 'rgba(50,4,2,0.6)'); anchor(-1, -1, 'rgba(255,180,160,0.45)'); anchor(0, 0, '#8c1a13');
    // gloss
    g.fillStyle = 'rgba(255,255,255,0.22)'; g.beginPath(); g.ellipse(tx - 14, ty - 18, 12, 6, -0.6, 0, 7); g.fill();
  } else if (id === 'dagger') {
    // a dagger driven through the top-left corner
    const x0 = PX - 22, y0 = PY - 30, a = 0.72, dx = Math.sin(a), dy = Math.cos(a), len = 225;
    g.translate(x0, y0); g.rotate(-a);
    // shadow on the paper
    g.save(); g.translate(10, 9); g.fillStyle = 'rgba(0,0,0,0.38)'; g.filter = 'blur(5px)';
    g.beginPath(); g.moveTo(-12, 82); g.lineTo(12, 82); g.lineTo(3, len); g.lineTo(-3, len); g.closePath(); g.fill(); g.restore();
    // blade
    const bg = g.createLinearGradient(-13, 0, 13, 0);
    bg.addColorStop(0, '#6b7178'); bg.addColorStop(0.45, '#f2f5f7'); bg.addColorStop(0.55, '#9aa2aa'); bg.addColorStop(1, '#4a4f55');
    g.fillStyle = bg; g.beginPath(); g.moveTo(-12, 84); g.lineTo(12, 84); g.lineTo(2, len); g.lineTo(-2, len); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(40,44,48,0.6)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(0, 88); g.lineTo(0, len - 8); g.stroke();   // fuller
    // the slit where it goes through
    g.fillStyle = 'rgba(20,10,4,0.8)'; g.fillRect(-4, len - 4, 8, 4);
    // guard
    const gg = g.createLinearGradient(0, 70, 0, 86);
    gg.addColorStop(0, '#f7dc8c'); gg.addColorStop(0.5, '#a87a24'); gg.addColorStop(1, '#5a3a0e');
    g.fillStyle = gg; roundRect(g, -36, 72, 72, 13, 6); g.fill();
    g.beginPath(); g.arc(-36, 78.5, 8, 0, 7); g.arc(36, 78.5, 8, 0, 7); g.fill();
    // grip, wrapped in leather
    g.fillStyle = '#3a2414'; roundRect(g, -9, 14, 18, 58, 6); g.fill();
    g.strokeStyle = '#1e120a'; g.lineWidth = 2.2; for (let k = 18; k < 70; k += 7) { g.beginPath(); g.moveTo(-9, k); g.lineTo(9, k + 5); g.stroke(); }
    // pommel
    const pg = g.createRadialGradient(-4, 2, 1, 0, 6, 15);
    pg.addColorStop(0, '#fff0b0'); pg.addColorStop(0.5, '#b8862e'); pg.addColorStop(1, '#5a3a0e');
    g.fillStyle = pg; g.beginPath(); g.arc(0, 6, 13, 0, 7); g.fill();
    void dx; void dy;
  } else if (id === 'fruit') {
    // a devil fruit (our own drawing): a round fruit covered in swirls, with a curled stem and a leaf
    const R = 34;
    g.shadowColor = 'rgba(0,0,0,0.55)'; g.shadowBlur = 12; g.shadowOffsetY = 5;
    const body = () => { g.beginPath(); g.moveTo(tx, ty - R * 0.78); g.bezierCurveTo(tx + R * 1.15, ty - R * 1.05, tx + R * 1.2, ty + R * 0.95, tx, ty + R); g.bezierCurveTo(tx - R * 1.2, ty + R * 0.95, tx - R * 1.15, ty - R * 1.05, tx, ty - R * 0.78); g.closePath(); };
    const fg = g.createRadialGradient(tx - 12, ty - 12, 3, tx, ty, R * 1.2);
    fg.addColorStop(0, '#c48af0'); fg.addColorStop(0.5, '#7b3cc0'); fg.addColorStop(1, '#3a1466');
    body(); g.fillStyle = fg; g.fill();
    g.shadowColor = 'transparent';
    g.save(); body(); g.clip();
    g.strokeStyle = 'rgba(230,200,255,0.75)'; g.lineWidth = 2.4; g.lineCap = 'round';
    const curl = (cx, cy, s, turn) => { g.beginPath(); for (let a = 0; a <= TAU_ * 1.6; a += 0.25) { const rr = s * a / (TAU_ * 1.6); const x = cx + Math.cos(a * turn) * rr, y = cy + Math.sin(a * turn) * rr; a ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); };
    [[-14, -12, 9, 1], [10, -14, 8, -1], [-18, 8, 8, -1], [2, 4, 10, 1], [18, 10, 8, 1], [-4, 22, 8, -1], [-26, -2, 6, 1], [24, -4, 6, -1]].forEach(([x, y, s, k]) => curl(tx + x, ty + y, s, k));
    g.fillStyle = 'rgba(255,255,255,0.25)'; g.beginPath(); g.ellipse(tx - 13, ty - 14, 10, 5, -0.6, 0, 7); g.fill();
    g.restore();
    g.strokeStyle = '#4a3a12'; g.lineWidth = 4.5; g.lineCap = 'round';
    g.beginPath(); g.moveTo(tx, ty - R * 0.78); g.quadraticCurveTo(tx - 2, ty - R * 1.25, tx + 9, ty - R * 1.35); g.quadraticCurveTo(tx + 16, ty - R * 1.38, tx + 13, ty - R * 1.2); g.stroke();
    const lg = g.createLinearGradient(tx + 2, ty - R * 1.1, tx - 26, ty - R * 1.4); lg.addColorStop(0, '#5f9a2e'); lg.addColorStop(1, '#2f5a14');
    g.fillStyle = lg; g.beginPath(); g.moveTo(tx + 1, ty - R * 0.95); g.quadraticCurveTo(tx - 14, ty - R * 1.6, tx - 30, ty - R * 1.25); g.quadraticCurveTo(tx - 14, ty - R * 0.85, tx + 1, ty - R * 0.95); g.fill();
    g.strokeStyle = 'rgba(20,40,8,0.6)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(tx, ty - R * 0.97); g.quadraticCurveTo(tx - 14, ty - R * 1.2, tx - 27, ty - R * 1.25); g.stroke();
  } else if (id === 'compass') {
    g.shadowColor = 'rgba(0,0,0,0.55)'; g.shadowBlur = 12; g.shadowOffsetY = 5;
    const R = 34, bg2 = g.createRadialGradient(tx - 10, ty - 12, 2, tx, ty, R);
    bg2.addColorStop(0, '#fff3c4'); bg2.addColorStop(0.35, '#d1a245'); bg2.addColorStop(1, '#6a4612');
    g.fillStyle = bg2; g.beginPath(); g.arc(tx, ty, R, 0, 7); g.fill();
    g.shadowColor = 'transparent';
    g.strokeStyle = 'rgba(80,50,10,0.7)'; g.lineWidth = 2; g.beginPath(); g.arc(tx, ty, R - 5, 0, 7); g.stroke();
    compassRose(g, tx, ty, R - 7, false);
  } else {
    g.shadowColor = 'rgba(0,0,0,0.55)'; g.shadowBlur = 10; g.shadowOffsetY = 5;
    const tk = g.createRadialGradient(tx - 6, ty - 7, 2, tx, ty, 18);
    tk.addColorStop(0, '#fff3c4'); tk.addColorStop(0.35, '#c99a3a'); tk.addColorStop(1, '#6a4612');
    g.fillStyle = tk; g.beginPath(); g.arc(tx, ty, 17, 0, 7); g.fill();
  }
  g.restore();
}

// ---------- stamps ----------
// each stamp is drawn on its own small canvas (so the ink can be worn), then laid on the poster
function stampArt(id, L, date, r) {
  const st = document.createElement('canvas');
  if (id === 'seal') {
    // gold foil: pressed, not inked, so no wear
    st.width = 260; st.height = 260;
    const s = st.getContext('2d'); s.translate(130, 130);
    s.shadowColor = 'rgba(0,0,0,0.5)'; s.shadowBlur = 10; s.shadowOffsetY = 4;
    s.fillStyle = goldGrad(s, -110, -110, 110, 110);
    s.beginPath(); for (let i = 0; i <= 48; i++) { const a = i / 48 * Math.PI * 2, rr = i % 2 ? 104 : 114; i ? s.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : s.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); } s.closePath(); s.fill();
    s.shadowColor = 'transparent';
    s.strokeStyle = 'rgba(90,58,10,0.85)'; s.lineWidth = 3; s.beginPath(); s.arc(0, 0, 90, 0, 7); s.stroke();
    s.strokeStyle = 'rgba(255,246,200,0.7)'; s.lineWidth = 1.5; s.beginPath(); s.arc(0, 0, 84, 0, 7); s.stroke();
    // a crown in relief
    const crown = (dx, dy, col) => {
      s.fillStyle = col; s.beginPath(); s.moveTo(-46 + dx, 14 + dy); s.lineTo(-52 + dx, -30 + dy); s.lineTo(-24 + dx, -6 + dy); s.lineTo(0 + dx, -42 + dy); s.lineTo(24 + dx, -6 + dy); s.lineTo(52 + dx, -30 + dy); s.lineTo(46 + dx, 14 + dy); s.closePath(); s.fill();
      s.fillRect(-46 + dx, 18 + dy, 92, 10);
      [[-52, -34], [0, -47], [52, -34]].forEach(([x, y]) => { s.beginPath(); s.arc(x + dx, y + dy, 6, 0, 7); s.fill(); });
    };
    crown(2, 2, 'rgba(70,40,6,0.75)'); crown(-1.5, -1.5, 'rgba(255,248,210,0.8)'); crown(0, 0, goldGrad(s, -50, -50, 50, 30));
    s.fillStyle = 'rgba(70,40,6,0.9)'; s.textAlign = 'center'; s.font = `25px ${SC}`; s.fillText('EMPEROR', 0, 62);
    s.font = `15px ${SC}`; s.fillText('★  OF THE FOUR SEAS  ★', 0, -58);
    return { cv: st, w: 260, h: 260, dx: -64, dy: -4, rot: -0.12, scale: 0.86, alpha: 1 };
  }
  const col = L.red;
  let w = 260, h = 260;
  if (id === 'doa') { w = 440; h = 170; } else if (id === 'most') { w = 360; h = 240; }
  st.width = w; st.height = h;
  const s = st.getContext('2d'); s.translate(w / 2, h / 2);
  s.strokeStyle = col; s.fillStyle = col; s.textAlign = 'center';
  if (id === 'doa') {
    s.lineWidth = 7; s.strokeRect(-w / 2 + 8, -h / 2 + 8, w - 16, h - 16);
    s.lineWidth = 2.5; s.strokeRect(-w / 2 + 20, -h / 2 + 20, w - 40, h - 40);
    const fs = fitFont(s, 'DEAD OR ALIVE', SC, 62, w - 90, '', 30); s.font = `${fs}px ${SC}`; spaced(s, 'DEAD OR ALIVE', 0, 14, 2);
    s.fillRect(-150, 30, 300, 2);
    s.font = `20px ${SC}`; spaced(s, '★  CLAIM AT ANY PORT  ★', 0, 56, 2);
  } else if (id === 'most') {
    s.lineWidth = 7; s.beginPath(); s.ellipse(0, 0, w / 2 - 10, h / 2 - 10, 0, 0, 7); s.stroke();
    s.lineWidth = 2.5; s.beginPath(); s.ellipse(0, 0, w / 2 - 24, h / 2 - 24, 0, 0, 7); s.stroke();
    s.font = `74px ${SC}`; s.fillText('MOST', 0, -6);
    s.font = `52px ${SC}`; spaced(s, 'WANTED', 0, 46, 4);
    s.font = `17px ${SC}`; s.fillText('★   ★   ★', 0, -66);
  } else {
    s.lineWidth = 7; s.beginPath(); s.arc(0, 0, 112, 0, 7); s.stroke();
    s.lineWidth = 2.5; s.beginPath(); s.arc(0, 0, 98, 0, 7); s.stroke();
    s.font = `27px ${SC}`; s.fillText('VERIFIED', 0, -8);
    s.font = `23px ${SC}`; s.fillText('COLLECTOR', 0, 22);
    s.fillRect(-58, 34, 116, 2);
    s.font = `19px ${SC}`; s.fillText(date || '', 0, 60);
    s.font = `17px ${SC}`; s.fillText('★  ONEMATE  ★', 0, -50);
  }
  s.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < (w * h) / (id === 'verified' ? 48 : 95); i++) { s.globalAlpha = 0.3 + r() * 0.7; s.beginPath(); s.arc((r() - 0.5) * w, (r() - 0.5) * h, 0.6 + r() * 2.2, 0, 7); s.fill(); }
  if (id === 'doa') return { cv: st, w, h, dx: -150, dy: -44, rot: -0.09, scale: 0.8, alpha: L.dark ? 0.92 : 0.82 };
  if (id === 'most') return { cv: st, w, h, dx: -110, dy: -34, rot: -0.16, scale: 0.8, alpha: L.dark ? 0.92 : 0.82 };
  return { cv: st, w, h, dx: -124, dy: -126, rot: -0.21, scale: 0.8, alpha: L.dark ? 0.88 : 0.72, inside: true };   // wholly on the picture
}

// ---------- effects (the shared picture's still; the screen adds movement, see makeFx) ----------
function embersStill(g, W, H, r) {
  const glow = g.createLinearGradient(0, H, 0, H * 0.55);
  glow.addColorStop(0, 'rgba(255,110,20,0.28)'); glow.addColorStop(1, 'rgba(255,110,20,0)');
  g.save(); g.globalCompositeOperation = 'screen'; g.fillStyle = glow; g.fillRect(0, H * 0.55, W, H * 0.45);
  for (let i = 0; i < 46; i++) {
    const y = H * (0.35 + Math.pow(r(), 0.6) * 0.65), x = r() * W, s = 2 + r() * 4.5;
    ember(g, x, y, s, 0.55 + r() * 0.45);
  }
  g.restore();
}
function ember(g, x, y, s, a) {
  const e = g.createRadialGradient(x, y, 0, x, y, s * 4);
  e.addColorStop(0, `rgba(255,240,190,${a})`); e.addColorStop(0.25, `rgba(255,150,40,${a * 0.85})`); e.addColorStop(1, 'rgba(255,80,0,0)');
  g.fillStyle = e; g.fillRect(x - s * 4, y - s * 4, s * 8, s * 8);
}
function auraStill(g, W, H, M, r, strength = 1) {
  const k = M / 34;
  g.save();
  // the band goes dark, lit red from inside
  g.save(); g.beginPath(); g.rect(0, 0, W, H); g.rect(M, M + 6 * k, W - 2 * M, H - 2 * M - 6 * k); g.clip('evenodd');
  g.fillStyle = `rgba(16,0,4,${0.72 * Math.min(1, strength)})`; g.fillRect(0, 0, W, H); g.restore();
  g.globalCompositeOperation = 'lighter';
  const e = 80 * k;
  [[0, 0, W, e, 0, 0, 0, e], [0, H - e, W, e, 0, H, 0, H - e], [0, 0, e, H, 0, 0, e, 0], [W - e, 0, e, H, W, 0, W - e, 0]].forEach(([x, y, w, h, x1, y1, x2, y2]) => {
    const gr = g.createLinearGradient(x1, y1, x2, y2);
    gr.addColorStop(0, `rgba(210,10,34,${0.5 * strength})`); gr.addColorStop(1, 'rgba(210,10,34,0)');
    g.fillStyle = gr; g.fillRect(x, y, w, h);
  });
  g.shadowColor = 'rgba(255,30,60,1)'; g.shadowBlur = 18 * k;
  const n = Math.round(18 * Math.min(1.2, strength));
  for (let i = 0; i < n; i++) {
    const side = i % 4, t = r();
    let x1, y1, x2, y2;
    if (side === 0) { x1 = t * W; y1 = 0; x2 = x1 + (r() - 0.5) * 80 * k; y2 = M * (1 + r() * 2.2); }
    else if (side === 1) { x1 = W; y1 = t * H; x2 = W - M * (1 + r() * 2.2); y2 = y1 + (r() - 0.5) * 80 * k; }
    else if (side === 2) { x1 = t * W; y1 = H; x2 = x1 + (r() - 0.5) * 80 * k; y2 = H - M * (1 + r() * 2.2); }
    else { x1 = 0; y1 = t * H; x2 = M * (1 + r() * 2.2); y2 = y1 + (r() - 0.5) * 80 * k; }
    g.strokeStyle = r() < 0.3 ? 'rgba(255,225,230,0.95)' : 'rgba(255,36,64,0.92)'; g.lineWidth = (1.5 + r() * 2.5) * k;
    bolt(g, x1, y1, x2, y2, r, 22 * k, 1);
  }
  g.restore();
}

// ---------- the poster ----------
// d: { name, bounty, rank, stats, cardName, cardValue, pic (Image|null), date, frame, paper, pin, stamp, border, ink, fx,
//      holo (old: true = holographic border), still (false = leave out what the screen animates) }
export function paintPoster(cv, d) {
  const W = POSTER_W, H = POSTER_H;
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  const r = rng(`${d.name}|${d.bounty}`);
  const M = 34, PX = M, PY = M + 6, PW = W - 2 * M, PH = H - 2 * M - 6;
  const L = LOOK[d.paper] || LOOK.parchment;
  const border = d.border || (d.holo ? 'holo' : 'none');
  const shape = () => rng(`${d.name}|${d.bounty}`);

  // backdrop: a dark wall, so the ragged paper reads well anywhere it's shared
  const bg = g.createRadialGradient(W / 2, H * 0.42, 200, W / 2, H / 2, H * 0.8);
  bg.addColorStop(0, '#1c1712'); bg.addColorStop(1, '#0b0908');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  paintFrame(g, d.frame || 'parchment', W, H, M, rng(`frame|${d.frame}`));
  paintPaper(g, L, PX, PY, PW, PH, shape, r, W, H);

  // ---------- ink (drawn on its own layer, then worn and laid on the paper) ----------
  const ink = document.createElement('canvas'); ink.width = W; ink.height = H;
  const k = ink.getContext('2d');
  k.fillStyle = L.ink; k.strokeStyle = L.ink; k.textAlign = 'center'; k.textBaseline = 'alphabetic';
  const LX = 118, R = W - 118, CW = R - LX;
  const gilt = d.ink === 'gilt' || L.dark;
  // gold leaf: bright on black paper, a deeper old gold on light paper so it still reads
  const giltFill = (y1, y2) => {
    if (d.ink !== 'gilt') return L.ink;
    if (L.dark) return goldGrad(k, 0, y1, 0, y2);
    const gr = k.createLinearGradient(0, y1, 0, y2);
    [[0, '#5e3c08'], [0.3, '#b8862a'], [0.48, '#f2d47a'], [0.56, '#a8761c'], [0.8, '#7a5210'], [1, '#4a2e06']].forEach(([o, c]) => gr.addColorStop(o, c));
    return gr;
  };

  k.font = `30px ${SC}`; spaced(k, 'OneMate  ·  Collectors’ Register', W / 2, 116, 3.2);
  rule(k, LX, R, 140, false, L.behind);
  const wsize = fitFont(k, 'WANTED', HEAD, 240, CW + 30, '900 ');
  k.font = `900 ${wsize}px ${HEAD}`;
  if (d.ink === 'gilt') { k.save(); k.fillStyle = L.dark ? 'rgba(0,0,0,0.8)' : 'rgba(60,34,6,0.55)'; spaced(k, 'WANTED', W / 2 + 3, 140 + wsize * 0.86 + 4, wsize * 0.04); k.restore(); }
  k.save(); k.fillStyle = giltFill(140, 140 + wsize * 0.9); spaced(k, 'WANTED', W / 2, 140 + wsize * 0.86, wsize * 0.04); k.restore();
  const ry = 140 + wsize * 0.86 + 34;
  rule(k, LX, R, ry, true, L.behind);

  // portrait frame
  const fx = LX, fy = ry + 26, fw = CW, fh = 600;
  k.lineWidth = 7; k.strokeRect(fx, fy, fw, fh);
  k.lineWidth = 2; k.strokeRect(fx + 14, fy + 14, fw - 28, fh - 28);
  [[fx + 14, fy + 14], [fx + fw - 14, fy + 14], [fx + 14, fy + fh - 14], [fx + fw - 14, fy + fh - 14]].forEach(([x, y]) => {
    k.beginPath(); k.arc(x, y, 7, 0, 7); k.fill();
  });

  // below the portrait, fixed lines so nothing runs off the paper
  const capY = fy + fh + 50, nameY = capY + 96, bountyY = nameY + 128, plateY = bountyY + 40, statsY = plateY + 186;
  const art = rankPics[d.rankId] || null;
  if (d.cardName) {
    const cap = d.cardValue ? `${d.cardName}  —  ${d.cardValue}` : d.cardName;
    const s = fitFont(k, cap, IT, 34, CW - 140, 'italic ', 20);
    k.font = `italic ${s}px ${IT}`; k.globalAlpha = 0.9; k.fillText(cap, W / 2, capY); k.globalAlpha = 1;
  }
  const name = (d.name || 'Collector').toUpperCase();
  const ns = fitFont(k, name, SC, 104, CW, '', 40);
  k.font = `${ns}px ${SC}`; spaced(k, name, W / 2, nameY, ns * 0.03);
  if (d.ink === 'gilt') { k.save(); k.fillStyle = L.dark ? 'rgba(0,0,0,0.8)' : 'rgba(60,34,6,0.55)'; drawBounty(k, d.bounty, W / 2 + 3, bountyY + 4, CW); k.restore(); }
  k.save(); k.fillStyle = giltFill(bountyY - 110, bountyY + 6); drawBounty(k, d.bounty, W / 2, bountyY, CW); k.restore();
  if (!art) { rule(k, LX + 60, R - 60, plateY, true, L.behind); k.font = `54px ${SC}`; spaced(k, `—  ${d.rank}  —`, W / 2, plateY + 86, 5); }
  if (d.stats) { const s = fitFont(k, d.stats, SC, 30, CW, '', 18); k.font = `${s}px ${SC}`; k.globalAlpha = 0.82; k.fillText(d.stats, W / 2, statsY); k.globalAlpha = 1; }
  k.font = `24px ${SC}`; k.globalAlpha = 0.7; spaced(k, 'onemate.au', W / 2, PY + PH - 24, 2.5); k.globalAlpha = 1;

  // wear the ink: tiny gaps where the press didn't reach
  k.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 9000; i++) {
    k.globalAlpha = 0.25 + r() * 0.6;
    k.beginPath(); k.arc(r() * W, r() * H, 0.4 + r() * 1.6, 0, 7); k.fill();
  }
  k.globalCompositeOperation = 'source-over'; k.globalAlpha = 1;
  g.save(); g.globalAlpha = 0.93;
  if (gilt && L.dark) { g.shadowColor = 'rgba(0,0,0,0.9)'; g.shadowOffsetY = 2; g.shadowBlur = 2; }
  g.drawImage(ink, 0, 0); g.restore();

  // ---------- the portrait ----------
  const ix = fx + 22, iy = fy + 22, iw = fw - 44, ih = fh - 44;
  const ph = g.createLinearGradient(ix, iy, ix + iw, iy + ih);
  const back = RANK_BACK[d.rankId] || RANK_BACK.rookie;
  back.bg.forEach((c, i) => ph.addColorStop(i / 2, c));
  g.fillStyle = ph; g.fillRect(ix, iy, iw, ih);
  const glow = g.createRadialGradient(ix + iw / 2, iy + ih * 0.42, 20, ix + iw / 2, iy + ih / 2, iw * 0.62);
  glow.addColorStop(0, 'rgba(255,220,160,0.20)'); glow.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = glow; g.fillRect(ix, iy, iw, ih);
  // engraved rays and rings behind the card, in the rank's colour
  g.save(); g.beginPath(); g.rect(ix, iy, iw, ih); g.clip(); g.translate(ix + iw / 2, iy + ih / 2);
  for (let i = 0; i < 72; i++) { g.rotate(Math.PI / 36); g.fillStyle = `rgba(${back.ray},${i % 2 ? 0.1 : 0.035})`; g.beginPath(); g.moveTo(0, 0); g.lineTo(700, -14); g.lineTo(700, 14); g.closePath(); g.fill(); }
  g.strokeStyle = `rgba(${back.ray},0.16)`; g.lineWidth = 1.5;
  for (let q = 250; q < 480; q += 14) { g.beginPath(); g.arc(0, 0, q, 0, 7); g.stroke(); }
  g.restore();
  let card = null, picRect = null;
  if (d.pic) {
    const ch = ih - 56, cw = ch * (d.pic.width / d.pic.height || 0.716), cx = ix + iw / 2 - cw / 2, cyy = iy + 28;
    g.save();
    g.shadowColor = 'rgba(0,0,0,0.7)'; g.shadowBlur = 30; g.shadowOffsetY = 12;
    const rr = 14;
    roundRect(g, cx, cyy, cw, ch, rr);
    g.fillStyle = '#000'; g.fill();
    g.shadowColor = 'transparent'; g.clip();
    g.drawImage(d.pic, cx, cyy, cw, ch);
    // printed, not pasted: a warm wash and a soft sheen
    g.globalCompositeOperation = 'multiply'; g.fillStyle = 'rgba(232,200,150,0.18)'; g.fillRect(cx, cyy, cw, ch);
    g.globalCompositeOperation = 'source-over';
    const sh = g.createLinearGradient(cx, cyy, cx + cw, cyy + ch);
    sh.addColorStop(0, 'rgba(255,255,255,0.10)'); sh.addColorStop(0.4, 'rgba(255,255,255,0)'); sh.addColorStop(1, 'rgba(0,0,0,0.12)');
    g.fillStyle = sh; g.fillRect(cx, cyy, cw, ch);
    g.restore();
    card = [cx - 6, cyy - 6, cw + 12, ch + 12, rr + 4]; picRect = [cx, cyy, cw, ch, rr];
  } else if (d.preview) {
    // shop previews without a card: a plain card shape so borders still show
    const ch = ih - 56, cw = ch * 0.716, cx = ix + iw / 2 - cw / 2, cyy = iy + 28;
    const cg = g.createLinearGradient(cx, cyy, cx + cw, cyy + ch); cg.addColorStop(0, '#3a2c1e'); cg.addColorStop(1, '#17110b');
    g.save(); roundRect(g, cx, cyy, cw, ch, 14); g.fillStyle = cg; g.fill(); g.restore();
    g.fillStyle = 'rgba(232,206,150,0.5)'; g.textAlign = 'center'; g.font = `900 200px ${HEAD}`; g.fillText('?', ix + iw / 2, iy + ih / 2 + 70);
    card = [cx - 6, cyy - 6, cw + 12, ch + 12, 18]; picRect = [cx, cyy, cw, ch, 14];
  } else {
    g.fillStyle = 'rgba(232,206,150,0.55)'; g.textAlign = 'center';
    g.font = `900 260px ${HEAD}`; g.fillText('?', ix + iw / 2, iy + ih / 2 + 90);
    if (!d.hasCard) { g.font = `30px ${SC}`; g.fillText('Add a card to fill this frame', ix + iw / 2, iy + ih - 50); }
  }
  if (card) paintBorder(g, border, card[0], card[1], card[2], card[3], card[4], rng(`border|${d.name}`));
  // the frame's metal round the portrait, so the rank shows on the paper too
  const ft = FRAMES[d.frame || 'parchment'];
  if (ft && ft.trim) { g.save(); g.lineWidth = 4; g.strokeStyle = ft.hi; g.globalAlpha = 0.8; g.strokeRect(ix - 2, iy - 2, iw + 4, ih + 4); g.restore(); }
  // grain over everything on the paper, so ink, photo and paper feel like one print
  const n = document.createElement('canvas'); n.width = 360; n.height = 520;
  const nk = n.getContext('2d'), id = nk.createImageData(360, 520);
  for (let i = 0; i < id.data.length; i += 4) { const v = 120 + r() * 135; id.data[i] = v; id.data[i + 1] = v * 0.92; id.data[i + 2] = v * 0.8; id.data[i + 3] = 255; }
  nk.putImageData(id, 0, 0);
  g.save(); ragged(g, PX, PY, PW, PH, shape(), L.amp); g.clip();
  g.globalCompositeOperation = L.dark ? 'soft-light' : 'multiply'; g.globalAlpha = L.grain; g.imageSmoothingEnabled = true;
  g.drawImage(n, 0, 0, W, H);
  g.restore();
  if (d.paper === 'scorch') burnHoles(g, PX, PY, PW, PH, rng(`holes|${d.name}`));

  // the stamp
  const sa = stampArt(d.stamp || 'verified', L, d.date, r);
  const press = (im, a) => { g.translate(fx + fw + sa.dx, fy + fh + sa.dy); g.rotate(sa.rot); g.scale(sa.scale, sa.scale); g.globalAlpha = a; g.drawImage(im, -sa.w / 2, -sa.h / 2); };
  if (!sa.inside) { g.save(); press(sa.cv, sa.alpha); g.restore(); }
  if (d.stamp !== 'seal') {      // dark red ink can't be read on the dark picture: the part lying over it is printed light
    const lt = document.createElement('canvas'); lt.width = sa.w; lt.height = sa.h;
    const q = lt.getContext('2d'); q.drawImage(sa.cv, 0, 0); q.globalCompositeOperation = 'source-in'; q.fillStyle = '#ffa88c'; q.fillRect(0, 0, sa.w, sa.h);
    g.save(); g.beginPath(); g.rect(ix, iy, iw, ih); g.clip(); press(lt, 1); g.restore();
  }
  if (art) {
    const lay = (im, x, y, w, h) => { g.save(); g.shadowColor = 'rgba(28,12,0,0.62)'; g.shadowBlur = 16; g.shadowOffsetY = 7; g.imageSmoothingQuality = 'high'; g.drawImage(im, x, y, w, h); g.restore(); };
    lay(art.plate, LX, plateY, CW, 132);
    lay(art.medal, LX + 30, plateY - 37, 186, 186);
  }

  // the frame's pieces over the paper, then the pin
  frameTop(g, d.frame, W, H, M);
  paintPin(g, d.pin || 'tack', W / 2, PY + 16, W, PX, PY, r);

  // effects: on the shared picture they're a still; on screen the moving version is drawn over (d.still === false)
  if (d.still !== false) {
    if (d.fx === 'embers') embersStill(g, W, H, rng(`embers|${d.name}`));
    if (d.fx === 'aura') auraStill(g, W, H, M, rng(`aura|${d.name}`));
  } else if (d.fx === 'aura') auraStill(g, W, H, M, rng(`aura|${d.name}`), 0.35);   // a quiet base the moving aura crackles over
  // Devil Fruits round the edge, Haki round the card (src/posterfx.js); on screen they move, so only the shared picture draws them here
  const geo = { P: [ix, iy, iw, ih], C: picRect, dark: !!L.dark, fruit: !!FRUIT_FX[d.fx] };
  if (d.still !== false) {
    if (FRUIT_FX[d.fx]) drawFruit(g, d.fx, posterGeo(1, geo), STILL_T);
    if (HAKI_FX[d.haki]) drawHaki(g, d.haki, posterGeo(1, geo), STILL_T);
    // the shared picture too: the border goes back on top of the Haki
    if (HAKI_FX[d.haki] && card && border !== 'none') paintBorder(g, border, card[0], card[1], card[2], card[3], card[4], rng(`border|${d.name}`));
  }
  cv.__omCard = card; cv.__omGeo = geo;
  return cv;
}

// ---------- the moving parts (screen only) ----------
// A small overlay canvas over the poster. Returns null if nothing moves. d: the poster's data, card: [x,y,w,h,rr].
// geo: { P, C } from the poster (cv.__omGeo), for the Devil Fruit and Haki effects.
export function makeFx(d, card, geo) {
  const parts = [];
  const W = POSTER_W, H = POSTER_H, M = 34;
  const band = g => { g.beginPath(); g.rect(0, 0, W, H); g.rect(M, M + 6, W - 2 * M, H - 2 * M - 6); g.clip('evenodd'); };
  if (d.frame === 'seaking') parts.push((g, t) => {
    g.save(); band(g);
    const p = ((t / 4200) % 1) * 2.4 - 0.7, gr = g.createLinearGradient(0, 0, W, H), at = q => Math.min(1, Math.max(0, q));
    gr.addColorStop(at(p - 0.12), 'rgba(0,0,0,0)'); gr.addColorStop(at(p), 'rgba(150,255,230,0.55)');
    gr.addColorStop(at(p + 0.05), 'rgba(210,160,255,0.5)'); gr.addColorStop(at(p + 0.16), 'rgba(0,0,0,0)');
    g.globalCompositeOperation = 'lighter'; g.fillStyle = gr; g.fillRect(0, 0, W, H); g.restore();
  });
  if (d.frame === 'storm') {
    let next = 1200, start = -1, seed = 1;
    parts.push((g, t) => {
      if (start < 0 && t > next) { start = t; seed++; }
      if (start < 0) return;
      const age = t - start, life = 420;
      if (age > life) { start = -1; next = t + 2200 + ((seed * 7919) % 3800); return; }
      const a = age < 70 ? 1 : age < 140 ? 0.35 : age < 210 ? 0.85 : Math.max(0, 1 - (age - 210) / (life - 210));
      const r = rng(`storm${seed}`);
      g.save(); band(g);
      g.fillStyle = `rgba(210,230,255,${0.4 * a})`; g.fillRect(0, 0, W, H);
      g.globalCompositeOperation = 'lighter'; g.shadowColor = 'rgba(170,210,255,1)'; g.shadowBlur = 24; g.strokeStyle = `rgba(240,248,255,${a})`; g.lineWidth = 4;
      const side = Math.floor(r() * 4), tt = 0.1 + r() * 0.8;
      if (side === 0) bolt(g, W * tt, 0, W * tt + 60, M, r, 22, 2);
      else if (side === 1) bolt(g, W, H * tt, W - M, H * tt + 70, r, 18, 2);
      else if (side === 2) bolt(g, W * tt, H, W * tt - 60, H - M, r, 22, 2);
      else bolt(g, 0, H * tt, M, H * tt + 70, r, 18, 2);
      g.restore();
      // the paper catches the light too
      g.save(); g.fillStyle = `rgba(200,225,255,${0.08 * a})`; g.fillRect(0, 0, W, H); g.restore();
    });
  }
  const prismRun = (g, t) => {
    const [x, y, w, h, rr] = card, p = (t / 2600) % 1;
    g.save(); g.globalCompositeOperation = 'lighter';
    const gr = g.createLinearGradient(x, y, x + w, y + h);
    const at = q => Math.min(1, Math.max(0, q));
    gr.addColorStop(at(p - 0.25), 'rgba(255,255,255,0)'); gr.addColorStop(at(p - 0.05), 'rgba(255,140,240,0.7)'); gr.addColorStop(at(p), 'rgba(255,255,255,0.95)');
    gr.addColorStop(at(p + 0.05), 'rgba(120,220,255,0.7)'); gr.addColorStop(at(p + 0.25), 'rgba(255,255,255,0)');
    g.lineWidth = 16; g.strokeStyle = gr; g.shadowColor = 'rgba(255,255,255,0.8)'; g.shadowBlur = 20; roundRect(g, x, y, w, h, rr); g.stroke();
    g.restore();
  };
  if (d.border === 'prism' && card) parts.push(prismRun);
  if (d.fx === 'embers') {
    const r = rng(`emb${d.name}`), N = 54;
    const ps = Array.from({ length: N }, () => ({ x: r() * W, y: H * (0.3 + r() * 0.7), v: 30 + r() * 70, s: 2 + r() * 4.5, ph: r() * 6.28, life: 0.5 + r() * 0.5 }));
    let last = 0;
    parts.push((g, t) => {
      const dt = Math.min(0.05, last ? (t - last) / 1000 : 0); last = t;
      const glow = g.createLinearGradient(0, H, 0, H * 0.55);
      glow.addColorStop(0, `rgba(255,110,20,${0.2 + 0.06 * Math.sin(t / 300)})`); glow.addColorStop(1, 'rgba(255,110,20,0)');
      g.save(); g.globalCompositeOperation = 'screen'; g.fillStyle = glow; g.fillRect(0, H * 0.55, W, H * 0.45);
      for (const p of ps) {
        p.y -= p.v * dt; p.x += Math.sin(t / 700 + p.ph) * 18 * dt;
        if (p.y < H * 0.15) { p.y = H + 10; p.x = r() * W; }
        const fade = Math.min(1, (p.y - H * 0.15) / (H * 0.25)) * p.life * (0.75 + 0.25 * Math.sin(t / 120 + p.ph * 3));
        ember(g, p.x, p.y, p.s, fade);
      }
      g.restore();
    });
  }
  if (d.fx === 'aura') {
    let seed = 0, at = 0;
    parts.push((g, t) => {
      if (t - at > 95) { at = t; seed++; }
      const pulse = 0.7 + 0.3 * Math.sin(t / 380);
      auraStill(g, W, H, M, rng(`aura-live${seed % 23}`), 0.45 + 0.35 * pulse);
    });
  }
  if (FRUIT_FX[d.fx]) parts.push((g, t) => drawFruit(g, d.fx, posterGeo(g.canvas.width / W, geo), t));
  if (HAKI_FX[d.haki]) parts.push((g, t) => drawHaki(g, d.haki, posterGeo(g.canvas.width / W, geo), t));
  // A card border worn with Haki (15 Dec 2026): Armament coats the card's edge in black and All Three does the same,
  // which painted straight over the border, so a Gold Foil or Prism border never showed. The border is drawn again on
  // top of the Haki (once, onto its own canvas, then copied each frame).
  const worn = d.border || (d.holo ? 'holo' : 'none');
  if (HAKI_FX[d.haki] && card && worn !== 'none') {
    let off = null;
    parts.push(g => {
      if (!off) { off = document.createElement('canvas'); off.width = W; off.height = H; paintBorder(off.getContext('2d'), worn, card[0], card[1], card[2], card[3], card[4], rng(`border|${d.name}`)); }
      g.drawImage(off, 0, 0, W, H);
    });
    if (worn === 'prism') parts.push(prismRun);
  }
  if (!parts.length) return null;
  return (g, t) => { for (const p of parts) p(g, t); };
}

// ---------- shop thumbnails ----------
// A small picture of one look, for the points shop and the poster's pickers. cv: any canvas (e.g. 240×170).
export function paintSwatch(cv, slot, id) {
  const W = cv.width, H = cv.height, g = cv.getContext('2d');
  g.clearRect(0, 0, W, H);
  const bg = g.createRadialGradient(W / 2, H * 0.4, 10, W / 2, H / 2, W * 0.8);
  bg.addColorStop(0, '#221b15'); bg.addColorStop(1, '#0d0b09'); g.fillStyle = bg; g.fillRect(0, 0, W, H);
  const r = rng(`sw|${slot}|${id}`);
  const paperBox = (L, x, y, w, h) => {
    paintPaper(g, L, x, y, w, h, () => rng(`swp|${id}`), rng(`swpr|${id}`), W, H);
    if (slot === 'paper' && id === 'scorch') burnHoles(g, x, y, w, h, rng('swh'));
  };
  const miniWanted = (L, x, y, w, gilt) => {
    const s = Math.round(w * 0.19);
    g.save(); g.textAlign = 'center'; g.font = `900 ${s}px ${HEAD}`;
    if (gilt) { g.fillStyle = 'rgba(60,34,6,0.5)'; g.fillText('WANTED', x + w / 2 + 1.5, y + 2); g.fillStyle = goldGrad(g, 0, y - s, 0, y); }
    else g.fillStyle = L.ink;
    g.fillText('WANTED', x + w / 2, y); g.restore();
  };
  if (slot === 'frame') {
    const M = Math.round(W * 0.075);
    paintFrame(g, id, W, H, M, r);
    paperBox(LOOK.parchment, M, M + 2, W - 2 * M, H - 2 * M - 2);
    frameTop(g, id, W, H, M);
    miniWanted(LOOK.parchment, M, H * 0.47, W - 2 * M);
    if (FRAMES[id] && FRAMES[id].moving === 'storm') { g.save(); g.globalCompositeOperation = 'lighter'; g.shadowColor = 'rgba(170,210,255,1)'; g.shadowBlur = 10; g.strokeStyle = '#eef6ff'; g.lineWidth = 2; bolt(g, W * 0.82, 0, W * 0.9, M * 1.6, r, 8, 1); g.restore(); }
  } else if (slot === 'paper' || slot === 'ink') {
    const L = slot === 'paper' ? (LOOK[id] || LOOK.parchment) : LOOK.parchment;
    const px = W * 0.12, py = H * 0.1, pw = W * 0.76, ph = H * 0.8;
    paperBox(L, px, py, pw, ph);
    miniWanted(L, px, py + ph * 0.42, pw, slot === 'ink' && id === 'gilt');
    g.save(); g.fillStyle = L.ink; g.globalAlpha = 0.8; g.fillRect(px + pw * 0.2, py + ph * 0.52, pw * 0.6, 1.5);
    g.font = `${Math.round(pw * 0.1)}px ${NUM}`; g.textAlign = 'center';
    if (slot === 'ink' && id === 'gilt') g.fillStyle = goldGrad(g, 0, py + ph * 0.6, 0, py + ph * 0.75);
    g.globalAlpha = 1; g.fillText('฿1,500,000', px + pw / 2, py + ph * 0.74); g.restore();
  } else if (slot === 'pin') {
    const L = LOOK.parchment, px = W * 0.16, py = H * 0.24, pw = W * 0.68, ph = H * 0.9;
    paperBox(L, px, py, pw, ph);
    miniWanted(L, px, py + ph * 0.6, pw);
    g.save();
    if (id === 'dagger') { g.translate(px + 4, py + 2); g.scale(0.42, 0.42); paintPin(g, id, 0, 0, W, 0, 0, r); }
    else { g.translate(W / 2, py + H * 0.02); g.scale(0.95, 0.95); paintPin(g, id, 0, 0, W, 0, 0, r); }
    g.restore();
  } else if (slot === 'stamp') {
    const L = LOOK.parchment;
    paperBox(L, W * 0.06, H * 0.08, W * 0.88, H * 0.84);
    const sa = stampArt(id, L, 'DEC 2026', r), s = Math.min((W * 0.78) / sa.w, (H * 0.72) / sa.h);
    g.save(); g.translate(W / 2, H / 2); g.rotate(sa.rot); g.scale(s, s); g.globalAlpha = sa.alpha; g.drawImage(sa.cv, -sa.w / 2, -sa.h / 2); g.restore();
  } else if (slot === 'border') {
    const ch = H * 0.72, cw = ch * 0.716, x = W / 2 - cw / 2, y = H * 0.14;
    const cg = g.createLinearGradient(x, y, x + cw, y + ch); cg.addColorStop(0, '#5b4a7a'); cg.addColorStop(0.5, '#2a3d5c'); cg.addColorStop(1, '#1a2230');
    g.save(); roundRect(g, x, y, cw, ch, 6); g.fillStyle = cg; g.fill();
    g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(x + cw * 0.1, y + ch * 0.62, cw * 0.8, ch * 0.28); g.restore();
    g.save(); const k = ch / 500; g.translate(x, y); g.scale(k, k);
    paintBorder(g, id === 'none' ? '' : id, -6, -6, cw / k + 12, ch / k + 12, 14, r); g.restore();
  } else if (slot === 'fx') {
    const M = Math.round(W * 0.06);
    paperBox(LOOK.parchment, M, M, W - 2 * M, H - 2 * M);
    miniWanted(LOOK.parchment, M, H * 0.5, W - 2 * M);
    if (id === 'embers') {
      g.save(); const gl = g.createLinearGradient(0, H, 0, H * 0.45); gl.addColorStop(0, 'rgba(255,110,20,0.4)'); gl.addColorStop(1, 'rgba(255,110,20,0)');
      g.globalCompositeOperation = 'screen'; g.fillStyle = gl; g.fillRect(0, H * 0.45, W, H * 0.55);
      for (let i = 0; i < 26; i++) ember(g, r() * W, H * (0.25 + Math.pow(r(), 0.6) * 0.75), 1 + r() * 2, 0.6 + r() * 0.4);
      g.restore();
    }
    if (id === 'aura') auraStill(g, W, H, M, r, 1.1);
    // Devil Fruits: drawn at about the size they are on a phone's poster
    if (FRUIT_FX[id]) { const sc = 0.42; drawFruit(g, id, { W: W / sc, H: H / sc, M: M / sc, sc, P: [0, 0, 1, 1], C: null, holes: [] }, STILL_T); }
  } else if (slot === 'haki') {
    const M = Math.round(W * 0.06);
    paperBox(LOOK.parchment, M, M, W - 2 * M, H - 2 * M);
    // a portrait window with a card in it, at about the size they are on a phone's poster
    const sc = 0.4, VW = W / sc, VH = H / sc, P = [VW * 0.16, VH * 0.11, VW * 0.68, VH * 0.78];
    const ch = P[3] - 44, cw = ch * 0.716, C = [VW / 2 - cw / 2, P[1] + 22, cw, ch, 12];
    g.save(); g.scale(sc, sc);
    const ph = g.createLinearGradient(P[0], P[1], P[0] + P[2], P[1] + P[3]); ph.addColorStop(0, '#4a3520'); ph.addColorStop(1, '#1d140b');
    g.fillStyle = ph; g.fillRect(P[0], P[1], P[2], P[3]);
    g.strokeStyle = INK; g.lineWidth = 6; g.strokeRect(P[0] - 8, P[1] - 8, P[2] + 16, P[3] + 16);
    const cg = g.createLinearGradient(C[0], C[1], C[0] + C[2], C[1] + C[3]); cg.addColorStop(0, '#5b4a7a'); cg.addColorStop(0.5, '#2a3d5c'); cg.addColorStop(1, '#1a2230');
    roundRect(g, C[0], C[1], C[2], C[3], C[4]); g.fillStyle = cg; g.fill();
    g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(C[0] + C[2] * 0.1, C[1] + C[3] * 0.62, C[2] * 0.8, C[3] * 0.28);
    g.restore();
    if (HAKI_FX[id]) drawHaki(g, id, { W: VW, H: VH, M: M / sc, sc, P, C, holes: [] }, STILL_T);
  }
}

// the finished picture as a PNG; null if the browser won't allow it (a card picture without CORS)
export function posterBlob(cv) {
  return new Promise(res => { try { cv.toBlob(b => res(b), 'image/png'); } catch { res(null); } });
}

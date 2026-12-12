// The bounty poster as a picture (8 Dec 2026 redesign). Drawn on a canvas, so what you see on screen is exactly the
// picture you share. Our own design: aged parchment with grain, foxing, folds and a burnt edge, wood-type
// "WANTED", your most valuable card as the portrait, a brass tack and a OneMate stamp. No One Piece artwork,
// emblems or wording (the bounty figure uses the app's own points name).
// Fonts (public/fonts, SIL Open Font License): Playfair Display Black, IM FELL English SC and Italic, Bodoni Moda Black.
import { siteBase } from './ocr';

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
function rng(seedText) {
  let h = 1779033703 ^ seedText.length;
  for (let i = 0; i < seedText.length; i++) { h = Math.imul(h ^ seedText.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  return () => { h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
}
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
function rule(g, x1, x2, y, diamond) {
  g.fillRect(x1, y - 3, x2 - x1, 2.5); g.fillRect(x1, y + 3, x2 - x1, 1.2);
  if (diamond) {
    const cx = (x1 + x2) / 2;
    g.save(); g.fillStyle = '#e6cf9b'; g.fillRect(cx - 34, y - 8, 68, 16); g.restore();
    g.beginPath(); g.moveTo(cx, y - 9); g.lineTo(cx + 9, y); g.lineTo(cx, y + 9); g.lineTo(cx - 9, y); g.closePath(); g.fill();
    g.beginPath(); g.arc(cx - 22, y, 3.2, 0, 7); g.arc(cx + 22, y, 3.2, 0, 7); g.fill();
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

// ---------- frames (12 Dec 2026) ----------
// Each rank has its own frame around the paper; two more can be unlocked with points. Pirate King's gold shimmers
// on screen (src: app/poster.jsx adds a moving sheen over the frame); the shared picture is a still of it.
export const FRAMES = {
  parchment: { label: 'Weathered Parchment', rank: 'rookie' },
  stone: { label: 'Cracked Stone & Iron', rank: 'supernova', trim: '#3c3f44', hi: '#8c9096' },
  steel: { label: 'Brushed Steel', rank: 'worstgen', trim: '#6f757c', hi: '#e6ebef' },
  gold: { label: 'Gold Leaf', rank: 'warlord', trim: '#8a6420', hi: '#ffe7a3' },
  crimson: { label: 'Crimson & Charcoal Foil', rank: 'emperor', trim: '#5a1414', hi: '#ff8a7a' },
  holo: { label: 'Holographic Gold', rank: 'king', trim: '#a07a28', hi: '#fff6c8', moving: true },
  sail: { label: 'Sailcloth', unlock: 'frame_sail', trim: '#6b5434', hi: '#f2e6cc' },
  navy: { label: 'Navy Notice', unlock: 'frame_navy', trim: '#2b3a4e', hi: '#b9c7d8' },
};
export const RANK_FRAME = { rookie: 'parchment', supernova: 'stone', worstgen: 'steel', warlord: 'gold', emperor: 'crimson', king: 'holo' };

// the band around the paper (inside the canvas edge, M px wide) in the frame's material
function paintFrame(g, id, W, H, M, r) {
  const f = FRAMES[id];
  if (!f || id === 'parchment') return;
  g.save();
  g.beginPath(); g.rect(0, 0, W, H); g.rect(M - 4, M + 2, W - 2 * M + 8, H - 2 * M - 4); g.clip('evenodd');
  const lin = (stops, x2 = W, y2 = H) => { const gr = g.createLinearGradient(0, 0, x2, y2); stops.forEach(([o, col]) => gr.addColorStop(o, col)); return gr; };
  if (id === 'stone') {
    g.fillStyle = lin([[0, '#55585d'], [0.5, '#3b3e43'], [1, '#2a2c30']]); g.fillRect(0, 0, W, H);
    for (let i = 0; i < 2600; i++) { g.fillStyle = r() < 0.5 ? 'rgba(0,0,0,0.25)' : 'rgba(255,255,255,0.08)'; g.fillRect(r() * W, r() * H, 1 + r() * 3, 1 + r() * 3); }
    g.strokeStyle = 'rgba(10,10,12,0.75)'; g.lineWidth = 1.6;
    for (let i = 0; i < 16; i++) {   // cracks
      let x = r() < 0.5 ? r() * W : (r() < 0.5 ? r() * M : W - r() * M), y = r() * H;
      g.beginPath(); g.moveTo(x, y);
      for (let j = 0; j < 5; j++) { x += (r() - 0.5) * 40; y += (r() - 0.5) * 60; g.lineTo(x, y); }
      g.stroke();
    }
  } else if (id === 'steel') {
    g.fillStyle = lin([[0, '#9aa1a8'], [0.3, '#d9dee2'], [0.55, '#868d94'], [0.8, '#c8ced3'], [1, '#7b8289']], W, 0); g.fillRect(0, 0, W, H);
    g.globalAlpha = 0.18; for (let y = 0; y < H; y += 2) { g.fillStyle = r() < 0.5 ? '#ffffff' : '#3a3f44'; g.fillRect(0, y, W, 1); } g.globalAlpha = 1;
  } else if (id === 'gold' || id === 'holo') {
    g.fillStyle = lin([[0, '#7a5414'], [0.2, '#e9c46a'], [0.4, '#a87a24'], [0.6, '#f7dc8c'], [0.8, '#9a6c1c'], [1, '#e2b85a']]); g.fillRect(0, 0, W, H);
    for (let i = 0; i < 700; i++) { g.fillStyle = `rgba(255,${230 + r() * 25},${150 + r() * 80},${0.15 + r() * 0.35})`; g.fillRect(r() * W, r() * H, 2 + r() * 6, 1 + r() * 4); }
    if (id === 'holo') {
      const hg = g.createLinearGradient(0, 0, W, H);
      ['#ff6ec7', '#ffd36e', '#7cff9b', '#6ecbff', '#b48cff', '#ff6ec7'].forEach((col, i, a) => hg.addColorStop(i / (a.length - 1), col));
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
    g.strokeStyle = '#7a5a2c'; g.lineWidth = 9; g.setLineDash([14, 6]); g.strokeRect(M / 2, M / 2, W - M, H - M); g.setLineDash([]);
    g.strokeStyle = 'rgba(255,240,200,0.5)'; g.lineWidth = 2; g.setLineDash([6, 14]); g.strokeRect(M / 2, M / 2, W - M, H - M); g.setLineDash([]);
  } else if (id === 'navy') {
    g.fillStyle = lin([[0, '#3d5068'], [1, '#1e2a3a']]); g.fillRect(0, 0, W, H);
    for (let i = 0; i < 1600; i++) { g.fillStyle = 'rgba(200,215,235,0.06)'; g.fillRect(r() * W, r() * H, 2, 2); }
  }
  // bevel: dark outside, light inside
  g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,0.55)'; g.strokeRect(1.5, 1.5, W - 3, H - 3);
  g.strokeStyle = f.hi; g.globalAlpha = 0.65; g.strokeRect(M - 8, M - 2, W - 2 * M + 16, H - 2 * M + 4); g.globalAlpha = 1;
  // rivets / corner pieces
  [[M / 2, M / 2], [W - M / 2, M / 2], [M / 2, H - M / 2], [W - M / 2, H - M / 2]].forEach(([x, y]) => {
    const rv = g.createRadialGradient(x - 3, y - 3, 1, x, y, 11); rv.addColorStop(0, f.hi); rv.addColorStop(1, f.trim);
    g.fillStyle = rv; g.beginPath(); g.arc(x, y, 10, 0, 7); g.fill();
  });
  g.restore();
}

// a shimmering rainbow border round the card picture (points shop: Holographic card border)
function holoBorder(g, x, y, w, h, rr) {
  const hg = g.createLinearGradient(x, y, x + w, y + h);
  ['#ff6ec7', '#ffd36e', '#7cff9b', '#6ecbff', '#b48cff', '#ff6ec7'].forEach((col, i, a) => hg.addColorStop(i / (a.length - 1), col));
  g.save(); g.lineWidth = 10; g.strokeStyle = hg; g.shadowColor = 'rgba(255,255,255,0.6)'; g.shadowBlur = 16;
  g.beginPath(); g.moveTo(x + rr, y); g.arcTo(x + w, y, x + w, y + h, rr); g.arcTo(x + w, y + h, x, y + h, rr); g.arcTo(x, y + h, x, y, rr); g.arcTo(x, y, x + w, y, rr); g.closePath(); g.stroke();
  g.restore();
}

// ---------- the poster ----------
// d: { name, bounty, rank, stats, cardName, cardValue, pic (Image|null), date, frame (FRAMES id), holo (bool) }
export function paintPoster(cv, d) {
  const W = POSTER_W, H = POSTER_H;
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  const r = rng(`${d.name}|${d.bounty}`);
  const M = 34, PX = M, PY = M + 6, PW = W - 2 * M, PH = H - 2 * M - 6;

  // backdrop: a dark wall, so the ragged paper reads well anywhere it's shared
  const bg = g.createRadialGradient(W / 2, H * 0.42, 200, W / 2, H / 2, H * 0.8);
  bg.addColorStop(0, '#1c1712'); bg.addColorStop(1, '#0b0908');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  paintFrame(g, d.frame || 'parchment', W, H, M, rng(`frame|${d.frame}`));

  // the paper
  g.save();
  ragged(g, PX, PY, PW, PH, r, 9);
  g.shadowColor = 'rgba(0,0,0,0.65)'; g.shadowBlur = 38; g.shadowOffsetY = 14;
  g.fillStyle = '#e4cb94'; g.fill();
  g.restore();
  g.save();
  ragged(g, PX, PY, PW, PH, rng(`${d.name}|${d.bounty}`), 9);
  g.clip();
  const pg = g.createLinearGradient(PX, PY, PX + PW, PY + PH);
  pg.addColorStop(0, '#f1dfb2'); pg.addColorStop(0.45, '#e8d09c'); pg.addColorStop(1, '#d4b27a');
  g.fillStyle = pg; g.fillRect(0, 0, W, H);
  // fibres
  g.globalAlpha = 0.07;
  for (let i = 0; i < 520; i++) {
    g.strokeStyle = r() < 0.5 ? '#7a5426' : '#fff5dc'; g.lineWidth = 0.6 + r();
    const x = PX + r() * PW, y = PY + r() * PH, l = 20 + r() * 90, a = (r() - 0.5) * 0.5;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  g.globalAlpha = 1;
  // foxing (age spots)
  for (let i = 0; i < 26; i++) {
    const x = PX + r() * PW, y = PY + r() * PH, rad = 12 + r() * 70;
    const f = g.createRadialGradient(x, y, 0, x, y, rad);
    f.addColorStop(0, `rgba(122,74,24,${0.05 + r() * 0.12})`); f.addColorStop(1, 'rgba(122,74,24,0)');
    g.fillStyle = f; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  // folds: one down the middle, one across
  const fold = (x1, y1, x2, y2, vert) => {
    const sh = vert ? g.createLinearGradient(x1 - 40, 0, x1 + 40, 0) : g.createLinearGradient(0, y1 - 40, 0, y1 + 40);
    sh.addColorStop(0, 'rgba(90,60,20,0)'); sh.addColorStop(0.48, 'rgba(90,60,20,0.10)'); sh.addColorStop(0.5, 'rgba(255,250,230,0.22)'); sh.addColorStop(1, 'rgba(90,60,20,0)');
    g.fillStyle = sh; vert ? g.fillRect(x1 - 40, PY, 80, PH) : g.fillRect(PX, y1 - 40, PW, 80);
    g.strokeStyle = 'rgba(80,50,15,0.16)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
  };
  fold(W / 2, PY, W / 2, PY + PH, true);
  fold(PX, PY + PH * 0.47, PX + PW, PY + PH * 0.47, false);
  // burnt, darker edges
  const vg = g.createRadialGradient(W / 2, H / 2, Math.min(PW, PH) * 0.38, W / 2, H / 2, Math.max(PW, PH) * 0.66);
  vg.addColorStop(0, 'rgba(110,64,20,0)'); vg.addColorStop(0.8, 'rgba(110,64,20,0.22)'); vg.addColorStop(1, 'rgba(70,36,8,0.6)');
  g.fillStyle = vg; g.fillRect(0, 0, W, H);
  g.restore();

  // ---------- ink (drawn on its own layer, then worn and laid on the paper) ----------
  const ink = document.createElement('canvas'); ink.width = W; ink.height = H;
  const k = ink.getContext('2d');
  k.fillStyle = INK; k.strokeStyle = INK; k.textAlign = 'center'; k.textBaseline = 'alphabetic';
  const L = 118, R = W - 118, CW = R - L;

  k.font = `30px ${SC}`; spaced(k, 'OneMate  ·  Collectors’ Register', W / 2, 112, 3.2);
  rule(k, L, R, 140, false);
  const wsize = fitFont(k, 'WANTED', HEAD, 240, CW + 30, '900 ');
  k.font = `900 ${wsize}px ${HEAD}`; spaced(k, 'WANTED', W / 2, 140 + wsize * 0.86, wsize * 0.04);
  const ry = 140 + wsize * 0.86 + 34;
  rule(k, L, R, ry, true);

  // portrait frame
  const fx = L, fy = ry + 26, fw = CW, fh = 600;
  k.lineWidth = 7; k.strokeRect(fx, fy, fw, fh);
  k.lineWidth = 2; k.strokeRect(fx + 14, fy + 14, fw - 28, fh - 28);
  [[fx + 14, fy + 14], [fx + fw - 14, fy + 14], [fx + 14, fy + fh - 14], [fx + fw - 14, fy + fh - 14]].forEach(([x, y]) => {
    k.beginPath(); k.arc(x, y, 7, 0, 7); k.fill();
  });

  // below the portrait, fixed lines so nothing runs off the paper
  const capY = fy + fh + 50, nameY = capY + 104, bountyY = nameY + 138, ruleY = bountyY + 40, rankY = ruleY + 60, statsY = rankY + 48;
  if (d.cardName) {
    const cap = d.cardValue ? `${d.cardName}  —  ${d.cardValue}` : d.cardName;
    const s = fitFont(k, cap, IT, 34, CW - 140, 'italic ', 20);
    k.font = `italic ${s}px ${IT}`; k.globalAlpha = 0.9; k.fillText(cap, W / 2, capY); k.globalAlpha = 1;
  }
  const name = (d.name || 'Collector').toUpperCase();
  const ns = fitFont(k, name, SC, 104, CW, '', 40);
  k.font = `${ns}px ${SC}`; spaced(k, name, W / 2, nameY, ns * 0.03);
  drawBounty(k, d.bounty, W / 2, bountyY, CW);
  rule(k, L + 60, R - 60, ruleY, true);
  k.font = `42px ${SC}`; spaced(k, `—  ${d.rank}  —`, W / 2, rankY, 5);
  if (d.stats) { const s = fitFont(k, d.stats, SC, 30, CW, '', 18); k.font = `${s}px ${SC}`; k.globalAlpha = 0.82; k.fillText(d.stats, W / 2, statsY); k.globalAlpha = 1; }
  k.font = `24px ${SC}`; k.globalAlpha = 0.7; spaced(k, 'onemate.au', W / 2, PY + PH - 30, 2.5); k.globalAlpha = 1;

  // wear the ink: tiny gaps where the press didn't reach
  k.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 9000; i++) {
    k.globalAlpha = 0.25 + r() * 0.6;
    k.beginPath(); k.arc(r() * W, r() * H, 0.4 + r() * 1.6, 0, 7); k.fill();
  }
  k.globalCompositeOperation = 'source-over'; k.globalAlpha = 1;
  g.save(); g.globalAlpha = 0.93; g.drawImage(ink, 0, 0); g.restore();

  // ---------- the portrait ----------
  const ix = fx + 22, iy = fy + 22, iw = fw - 44, ih = fh - 44;
  const ph = g.createLinearGradient(ix, iy, ix + iw, iy + ih);
  ph.addColorStop(0, '#4a3520'); ph.addColorStop(0.55, '#2e2115'); ph.addColorStop(1, '#1d140b');
  g.fillStyle = ph; g.fillRect(ix, iy, iw, ih);
  const glow = g.createRadialGradient(ix + iw / 2, iy + ih * 0.42, 20, ix + iw / 2, iy + ih / 2, iw * 0.62);
  glow.addColorStop(0, 'rgba(255,220,160,0.20)'); glow.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = glow; g.fillRect(ix, iy, iw, ih);
  if (d.pic) {
    const ch = ih - 56, cw = ch * (d.pic.width / d.pic.height || 0.716), cx = ix + iw / 2 - cw / 2, cyy = iy + 28;
    g.save();
    g.shadowColor = 'rgba(0,0,0,0.7)'; g.shadowBlur = 30; g.shadowOffsetY = 12;
    const rr = 14;
    g.beginPath(); g.moveTo(cx + rr, cyy); g.arcTo(cx + cw, cyy, cx + cw, cyy + ch, rr); g.arcTo(cx + cw, cyy + ch, cx, cyy + ch, rr); g.arcTo(cx, cyy + ch, cx, cyy, rr); g.arcTo(cx, cyy, cx + cw, cyy, rr); g.closePath();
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
    if (d.holo) holoBorder(g, cx - 6, cyy - 6, cw + 12, ch + 12, rr + 4);
  } else {
    g.fillStyle = 'rgba(232,206,150,0.55)'; g.textAlign = 'center';
    g.font = `900 260px ${HEAD}`; g.fillText('?', ix + iw / 2, iy + ih / 2 + 90);
    if (!d.hasCard) { g.font = `30px ${SC}`; g.fillText('Add a card to fill this frame', ix + iw / 2, iy + ih - 50); }
  }
  // the frame's metal round the portrait, so the rank shows on the paper too
  const ft = FRAMES[d.frame || 'parchment'];
  if (ft && ft.trim) { g.save(); g.lineWidth = 4; g.strokeStyle = ft.hi; g.globalAlpha = 0.8; g.strokeRect(ix - 2, iy - 2, iw + 4, ih + 4); g.restore(); }
  // grain over everything on the paper, so ink, photo and paper feel like one print
  const n = document.createElement('canvas'); n.width = 360; n.height = 520;
  const nk = n.getContext('2d'), id = nk.createImageData(360, 520);
  for (let i = 0; i < id.data.length; i += 4) { const v = 120 + r() * 135; id.data[i] = v; id.data[i + 1] = v * 0.92; id.data[i + 2] = v * 0.8; id.data[i + 3] = 255; }
  nk.putImageData(id, 0, 0);
  g.save(); ragged(g, PX, PY, PW, PH, rng(`${d.name}|${d.bounty}`), 9); g.clip();
  g.globalCompositeOperation = 'multiply'; g.globalAlpha = 0.22; g.imageSmoothingEnabled = true;
  g.drawImage(n, 0, 0, W, H);
  g.restore();

  // the stamp
  g.save();
  g.translate(fx + fw - 64, fy + fh - 4); g.rotate(-0.21); g.scale(0.82, 0.82);
  const st = document.createElement('canvas'); st.width = 260; st.height = 260;
  const s = st.getContext('2d'); s.translate(130, 130);
  s.strokeStyle = RED; s.fillStyle = RED;
  s.lineWidth = 7; s.beginPath(); s.arc(0, 0, 112, 0, 7); s.stroke();
  s.lineWidth = 2.5; s.beginPath(); s.arc(0, 0, 98, 0, 7); s.stroke();
  s.textAlign = 'center';
  s.font = `27px ${SC}`; s.fillText('VERIFIED', 0, -8);
  s.font = `23px ${SC}`; s.fillText('COLLECTOR', 0, 22);
  s.fillRect(-58, 34, 116, 2);
  s.font = `19px ${SC}`; s.fillText(d.date || '', 0, 60);
  s.font = `17px ${SC}`; s.fillText('★  ONEMATE  ★', 0, -50);
  s.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 1400; i++) { s.globalAlpha = 0.3 + r() * 0.7; s.beginPath(); s.arc((r() - 0.5) * 260, (r() - 0.5) * 260, 0.6 + r() * 2.2, 0, 7); s.fill(); }
  g.globalAlpha = 0.72; g.drawImage(st, -130, -130);
  g.restore();

  // the brass tack
  const tx = W / 2, ty = PY + 30;
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.55)'; g.shadowBlur = 10; g.shadowOffsetY = 5;
  const tk = g.createRadialGradient(tx - 6, ty - 7, 2, tx, ty, 18);
  tk.addColorStop(0, '#fff3c4'); tk.addColorStop(0.35, '#c99a3a'); tk.addColorStop(1, '#6a4612');
  g.fillStyle = tk; g.beginPath(); g.arc(tx, ty, 17, 0, 7); g.fill();
  g.restore();
  return cv;
}

// the finished picture as a PNG; null if the browser won't allow it (a card picture without CORS)
export function posterBlob(cv) {
  return new Promise(res => { try { cv.toBlob(b => res(b), 'image/png'); } catch { res(null); } });
}

// Binder materials (8 Dec 2026): grained leather in several colours and carbon fibre, drawn once per theme on a
// canvas and used as a repeating background (web). Elsewhere (native) the flat colour is used.
import { Platform } from 'react-native';

// 15 Dec 2026: the lists (metals, themes, shop materials) live in src/binderstyle.js, which has no React Native in it.
import { METALS, THEMES, themeOf } from './binderstyle';
export { METALS, THEMES, themeOf };

// darker or lighter version of a hex colour: f < 1 darker, f > 1 lighter
export function tone(hex, f) {
  const n = parseInt(String(hex).replace('#', ''), 16);
  const ch = s => Math.max(0, Math.min(255, Math.round(f <= 1 ? ((n >> s) & 255) * f : ((n >> s) & 255) + (255 - ((n >> s) & 255)) * (f - 1))));
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}

const cache = {};
let tileUri = null;
export const setTileUri = f => { tileUri = f; };
function rnd(seed) { let s = seed; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }

// a seamless 256px tile of the theme's material, as a data URL (null off the web)
export function materialTile(t) {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return null;
  if (tileUri) { const u = tileUri(t.id); if (u) return u; }      // 16 Dec 2026: the rendered material (src/binderart.jsx sets this)
  if (cache[t.id]) return cache[t.id];
  const S = t.kind === 'carbon' ? 32 : 256, cv = document.createElement('canvas');
  cv.width = S; cv.height = S;
  const g = cv.getContext('2d');
  g.fillStyle = t.base; g.fillRect(0, 0, S, S);
  if (t.kind === 'carbon') {
    // a 2×2 twill weave: each cell a strip of fibre lit from one side
    const h = S / 2;
    [[0, 0, true], [h, 0, false], [0, h, false], [h, h, true]].forEach(([x, y, across]) => {
      const gr = across ? g.createLinearGradient(x, y, x, y + h) : g.createLinearGradient(x, y, x + h, y);
      gr.addColorStop(0, '#2b2f33'); gr.addColorStop(0.5, '#15171a'); gr.addColorStop(1, '#0c0d0f');
      g.fillStyle = gr; g.fillRect(x + 0.5, y + 0.5, h - 1, h - 1);
    });
  } else if (t.kind === 'canvas' || t.kind === 'matte') {
    // woven canvas: fine warp and weft lines; matte: only the faintest tooth
    const a = t.kind === 'canvas' ? 0.09 : 0.025;
    for (let i = 0; i < S; i += 4) {
      g.fillStyle = `rgba(255,255,255,${a})`; g.fillRect(i, 0, 1, S); g.fillRect(0, i, S, 1);
      g.fillStyle = `rgba(0,0,0,${a * 1.6})`; g.fillRect(i + 1, 0, 1, S); g.fillRect(0, i + 1, S, 1);
    }
  } else if (t.kind === 'scale') {
    // overlapping scales, each with a lit rim
    const w = S / 8, h = S / 8;
    for (let row = -1; row < 9; row++) for (let col = -1; col < 9; col++) {
      const x = col * w + (row % 2 ? w / 2 : 0), y = row * h;
      const gr = g.createRadialGradient(x + w / 2, y, 2, x + w / 2, y + h * 0.3, w * 0.8);
      gr.addColorStop(0, 'rgba(120,230,220,0.22)'); gr.addColorStop(0.7, 'rgba(10,40,60,0.05)'); gr.addColorStop(1, 'rgba(0,0,0,0.38)');
      g.fillStyle = gr; g.beginPath(); g.arc(x + w / 2, y, w * 0.56, 0, Math.PI); g.fill();
      g.strokeStyle = 'rgba(190,255,245,0.16)'; g.lineWidth = 1; g.beginPath(); g.arc(x + w / 2, y, w * 0.56, 0.15, Math.PI - 0.15); g.stroke();
    }
  } else {
    const r = rnd(t.id.split('').reduce((a, c) => a * 31 + c.charCodeAt(0), 7) % 2147483646 + 1);
    const dot = (x, y, fn) => { for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) fn(x + dx, y + dy); };
    // pebbled grain: soft raised pebbles, each with a lit top and a shadowed crease beneath
    for (let i = 0; i < 2200; i++) {
      const x = r() * S, y = r() * S, rx = 1.6 + r() * 3.4, ry = rx * (0.6 + r() * 0.5), a = r() * Math.PI;
      dot(x, y, (px, py) => {
        g.save(); g.translate(px, py); g.rotate(a);
        g.fillStyle = t.light ? 'rgba(255,255,255,0.10)' : 'rgba(255,255,255,0.045)';
        g.beginPath(); g.ellipse(0, -0.6, rx, ry, 0, 0, 7); g.fill();
        g.strokeStyle = t.light ? 'rgba(70,50,20,0.10)' : 'rgba(0,0,0,0.20)'; g.lineWidth = 0.8;
        g.beginPath(); g.ellipse(0, 0.6, rx, ry, 0, 0.2, Math.PI - 0.2); g.stroke();
        g.restore();
      });
    }
    // fine pore noise
    const id = g.getImageData(0, 0, S, S);
    for (let i = 0; i < id.data.length; i += 4) { const v = (r() - 0.5) * (t.light ? 10 : 14); id.data[i] += v; id.data[i + 1] += v; id.data[i + 2] += v; }
    g.putImageData(id, 0, 0);
    if (t.kind === 'parchment') {
      // old paper: a few soft stains (kept away from the tile's edge, so it still repeats cleanly)
      for (let i = 0; i < 9; i++) {
        const x = 40 + r() * (S - 80), y = 40 + r() * (S - 80), rad = 14 + r() * 24;
        const gr = g.createRadialGradient(x, y, 1, x, y, rad);
        gr.addColorStop(0, 'rgba(110,70,20,0.10)'); gr.addColorStop(1, 'rgba(110,70,20,0)');
        g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
      }
    }
  }
  cache[t.id] = cv.toDataURL('image/png');
  return cache[t.id];
}

// light falling on the cover from the top left, darker towards the edges: stretched over the whole cover
export function sheenImage() {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return null;
  if (cache.sheen) return cache.sheen;
  const W = 400, H = 500, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  const hi = g.createRadialGradient(W * 0.3, H * 0.18, 10, W * 0.3, H * 0.18, W * 0.85);
  hi.addColorStop(0, 'rgba(255,255,255,0.16)'); hi.addColorStop(0.5, 'rgba(255,255,255,0.04)'); hi.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = hi; g.fillRect(0, 0, W, H);
  const vg = g.createRadialGradient(W / 2, H / 2, W * 0.35, W / 2, H / 2, W * 0.8);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.38)');
  g.fillStyle = vg; g.fillRect(0, 0, W, H);
  cache.sheen = cv.toDataURL('image/png');
  return cache.sheen;
}

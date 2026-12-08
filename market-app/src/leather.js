// Binder materials (8 Dec 2026): grained leather in several colours and carbon fibre, drawn once per theme on a
// canvas and used as a repeating background (web). Elsewhere (native) the flat colour is used.
import { Platform } from 'react-native';

// metals for rings, corners and the ring plate: light edge, body, shadow edge
export const METALS = {
  brass: ['#f6e2a6', '#b98d3e', '#6b4a16'],
  silver: ['#f6f8fa', '#aab1b8', '#5a6066'],
  gunmetal: ['#a4aab0', '#53585e', '#26292c'],
  chrome: ['#ffffff', '#c3c8ce', '#4d5258'],
};

// id, label, leather colour, foil (name plate lettering), thread (stitching), metal, kind
export const THEMES = [
  { id: 'noir', label: 'Noir', base: '#1c1b1b', foil: '#d8b56a', thread: '#8d7a55', metal: 'gunmetal' },
  { id: 'oxblood', label: 'Oxblood', base: '#5c1d1f', foil: '#dcb76c', thread: '#caa56b', metal: 'brass' },
  { id: 'saddle', label: 'Saddle', base: '#8a5a2c', foil: '#f3dcab', thread: '#efdcbc', metal: 'brass' },
  { id: 'navy', label: 'Navy', base: '#1d2b46', foil: '#d9dee6', thread: '#c6ccd6', metal: 'silver' },
  { id: 'forest', label: 'Forest', base: '#1f3c2c', foil: '#dbb86c', thread: '#c8ad78', metal: 'brass' },
  { id: 'teal', label: 'Deep teal', base: '#154a47', foil: '#e5d19c', thread: '#bfd7ce', metal: 'brass' },
  { id: 'plum', label: 'Plum', base: '#3d2240', foil: '#e4ca90', thread: '#c9a8cb', metal: 'silver' },
  { id: 'ivory', label: 'Ivory', base: '#d9cebb', foil: '#6e5432', thread: '#927c5b', metal: 'brass', light: true },
  { id: 'carbon', label: 'Carbon', base: '#1a1c1e', foil: '#e8eaed', thread: '#5e646a', metal: 'chrome', kind: 'carbon' },
];
// colours from before themes (1 Dec 2026) land on the nearest leather
const LEGACY = { lime: 'forest', red: 'oxblood', blue: 'navy', gold: 'saddle', purple: 'plum', black: 'noir' };
export const themeOf = id => THEMES.find(t => t.id === (LEGACY[id] || id)) || THEMES[0];

// darker or lighter version of a hex colour: f < 1 darker, f > 1 lighter
export function tone(hex, f) {
  const n = parseInt(String(hex).replace('#', ''), 16);
  const ch = s => Math.max(0, Math.min(255, Math.round(f <= 1 ? ((n >> s) & 255) * f : ((n >> s) & 255) + (255 - ((n >> s) & 255)) * (f - 1))));
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}

const cache = {};
function rnd(seed) { let s = seed; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }

// a seamless 256px tile of the theme's material, as a data URL (null off the web)
export function materialTile(t) {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return null;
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

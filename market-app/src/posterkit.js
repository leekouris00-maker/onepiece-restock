// Small drawing helpers shared by the poster (src/posterart.js) and its effects (src/posterfx.js).

// a repeatable random number generator from a piece of text
export function rng(seedText) {
  let h = 1779033703 ^ seedText.length;
  for (let i = 0; i < seedText.length; i++) { h = Math.imul(h ^ seedText.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  return () => { h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
}

export const roundRect = (g, x, y, w, h, rr) => {
  g.beginPath(); g.moveTo(x + rr, y); g.arcTo(x + w, y, x + w, y + h, rr); g.arcTo(x + w, y + h, x, y + h, rr); g.arcTo(x, y + h, x, y, rr); g.arcTo(x, y, x + w, y, rr); g.closePath();
};

// a jagged lightning bolt from (x1,y1) towards (x2,y2), built once as two paths (the main stroke and its forks), so a
// glow, a body and a core can be stroked from the same shape without working it out again
export function boltPath(x1, y1, x2, y2, r, jag, forks = 1) {
  const n = 9, pts = [[x1, y1]], main = new Path2D(), side = new Path2D();
  for (let i = 1; i < n; i++) { const t = i / n; pts.push([x1 + (x2 - x1) * t + (r() - 0.5) * jag, y1 + (y2 - y1) * t + (r() - 0.5) * jag]); }
  pts.push([x2, y2]);
  main.moveTo(pts[0][0], pts[0][1]); pts.forEach(p => main.lineTo(p[0], p[1]));
  for (let f = 0; f < forks; f++) {
    const p = pts[2 + Math.floor(r() * (n - 4))], a = Math.atan2(y2 - y1, x2 - x1) + (r() < 0.5 ? -0.7 : 0.7), l = Math.hypot(x2 - x1, y2 - y1) * 0.3;
    side.moveTo(p[0], p[1]);
    let x = p[0], y = p[1];
    for (let i = 0; i < 4; i++) { x += Math.cos(a) * l / 4 + (r() - 0.5) * jag * 0.6; y += Math.sin(a) * l / 4 + (r() - 0.5) * jag * 0.6; side.lineTo(x, y); }
  }
  return { main, side, forks };
}
// stroke a bolt path at the current width (forks at 55% of it)
export function strokeBolt(g, b) {
  g.stroke(b.main);
  if (b.forks) { const w = g.lineWidth; g.lineWidth = w * 0.55; g.stroke(b.side); g.lineWidth = w; }
}
export function bolt(g, x1, y1, x2, y2, r, jag, forks = 1) { strokeBolt(g, boltPath(x1, y1, x2, y2, r, jag, forks)); }

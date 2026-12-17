// Picture matching (src/artmatch.js): which printing a photo shows, by its artwork. Cards here are drawn by the test:
// four "printings" of one number share the frame, the text box and the name, as real ones do.
//   A  the set printing            D  the same picture again (a deck reprint)
//   B  a reprint with new art      C  A's drawing in other colours (a red / gold version)
//   S  A with a small stamp on it (a prize version)      W  A's picture with a see-through "SAMPLE" across it
// Photos are those cards on a cluttered desk: turned, tilted, smaller, re-lit, noisy. X is another card altogether.
// 17 Dec 2026: the stamp, the watermark and the number check. The figures in the notes come from real card
// pictures (bench: 1,986 photos of 916 printings), which can't live in this repository.
import test from 'node:test';
import assert from 'node:assert/strict';
import { homography, mapPoint, matchNumber, matchPhoto, prepare, tellApart } from '../../src/artmatch.js';

const W = 300, H = 418;
const rng = seed => { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; };
function art(seed, hue = 0) {
  const r = rng(seed), px = new Uint8Array(W * H * 4), c1 = [r() * 200 + 40, r() * 200 + 40, r() * 200 + 40], c2 = [r() * 200 + 40, r() * 200 + 40, r() * 200 + 40];
  const rot = c => (hue ? [c[2], c[0], c[1]] : c);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const t = y / H, i = (y * W + x) * 4; for (let ch = 0; ch < 3; ch++) px[i + ch] = c1[ch] * (1 - t) + c2[ch] * t; px[i + 3] = 255; }
  for (let n = 0; n < 34; n++) {
    const cx = r() * W, cy = r() * H * 0.62 + 20, rx = r() * 46 + 6, ry = r() * 40 + 6, col = [r() * 255, r() * 255, r() * 255], box = r() < 0.4;
    for (let y = Math.max(0, cy - ry | 0); y < Math.min(H, cy + ry); y++) for (let x = Math.max(0, cx - rx | 0); x < Math.min(W, cx + rx); x++) {
      if (!box && ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 > 1) continue;
      const i = (y * W + x) * 4; px[i] = col[0]; px[i + 1] = col[1]; px[i + 2] = col[2];
    }
  }
  if (hue) for (let i = 0; i < px.length; i += 4) { const c = rot([px[i], px[i + 1], px[i + 2]]); px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2]; }
  return px;
}
// the part every printing shares: border, cost circle, text box with "text", name bar
function frame(px, bar = [200, 40, 40]) {
  const out = Uint8Array.from(px), r = rng(4242);
  const rect = (x0, y0, x1, y1, c) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * W + x) * 4; out[i] = c[0]; out[i + 1] = c[1]; out[i + 2] = c[2]; } };
  rect(0, 0, W, 8, [235, 235, 235]); rect(0, H - 8, W, H, [235, 235, 235]); rect(0, 0, 8, H, [235, 235, 235]); rect(W - 8, 0, W, H, [235, 235, 235]);
  rect(10, H * 0.66 | 0, W - 10, H - 10, bar); rect(18, H * 0.68 | 0, W - 18, H * 0.84 | 0, [232, 236, 226]);
  for (let line = 0; line < 4; line++) for (let x = 24; x < W - 30;) { const w = 3 + (r() * 9 | 0); rect(x, (H * 0.695 | 0) + line * 14, x + w, (H * 0.695 | 0) + line * 14 + 7, [25, 25, 25]); x += w + 3; }
  for (let x = 100; x < 200;) { const w = 6 + (r() * 10 | 0); rect(x, H * 0.89 | 0, x + w, (H * 0.89 | 0) + 16, [250, 250, 250]); x += w + 4; }
  for (let y = 14; y < 56; y++) for (let x = 14; x < 56; x++) if ((x - 35) ** 2 + (y - 35) ** 2 < 420) { const i = (y * W + x) * 4; out[i] = bar[0]; out[i + 1] = bar[1]; out[i + 2] = bar[2]; }
  return out;
}
// a photo of a card: laid on a desk through a random tilt, then re-lit and made noisy
function photo(card, seed, { fill = 0.7, turn = 8 } = {}) {
  const r = rng(seed), PW = 480, PH = 640, px = new Uint8Array(PW * PH * 4), bg = [r() * 150 + 60, r() * 150 + 60, r() * 150 + 60];
  for (let i = 0; i < px.length; i += 4) { px[i] = bg[0] + r() * 24; px[i + 1] = bg[1] + r() * 24; px[i + 2] = bg[2] + r() * 24; px[i + 3] = 255; }
  for (let n = 0; n < 5; n++) { const x0 = r() * PW | 0, y0 = r() * PH | 0, c = [r() * 255, r() * 255, r() * 255]; for (let y = y0; y < Math.min(PH, y0 + 90); y++) for (let x = x0; x < Math.min(PW, x0 + 120); x++) { const i = (y * PW + x) * 4; px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2]; } }
  const ch = PH * fill, cw = ch * W / H, a = (r() * 2 - 1) * turn * Math.PI / 180, j = cw * 0.07, cx = PW / 2 + (r() - 0.5) * 40, cy = PH / 2 + (r() - 0.5) * 50;
  const quad = [[-cw / 2, -ch / 2], [cw / 2, -ch / 2], [cw / 2, ch / 2], [-cw / 2, ch / 2]].map(([x, y]) => [cx + x * Math.cos(a) - y * Math.sin(a) + (r() * 2 - 1) * j, cy + x * Math.sin(a) + y * Math.cos(a) + (r() * 2 - 1) * j]);
  const back = homography(quad, [[0, 0], [W, 0], [W, H], [0, H]]);      // photo -> card
  const gain = 0.75 + r() * 0.45, cast = [0.93 + r() * 0.14, 0.93 + r() * 0.14, 0.93 + r() * 0.14], gx = (r() - 0.5) * 0.4;
  for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) {
    const [u, v] = mapPoint(back, x, y), i = (y * PW + x) * 4;
    if (u >= 0 && v >= 0 && u < W - 1 && v < H - 1) {
      const x0 = u | 0, y0 = v | 0, fx = u - x0, fy = v - y0, p = (y0 * W + x0) * 4;
      for (let c = 0; c < 3; c++) px[i + c] = card[p + c] * (1 - fx) * (1 - fy) + card[p + 4 + c] * fx * (1 - fy) + card[p + W * 4 + c] * (1 - fx) * fy + card[p + W * 4 + 4 + c] * fx * fy;
    }
    const light = gain * (1 + gx * (x / PW - 0.5));
    for (let c = 0; c < 3; c++) px[i + c] = Math.max(0, Math.min(255, px[i + c] * light * cast[c] + (r() - 0.5) * 14));
  }
  return prepare(px, PW, PH, 800);
}
// a small stamp: a few bars of gold "lettering" just above the text box
function stamp(px) {
  const out = Uint8Array.from(px), r = rng(31);
  for (let line = 0; line < 2; line++) for (let x = 30; x < 150;) { const w = 4 + (r() * 8 | 0); for (let y = (H * 0.565 | 0) + line * 11; y < (H * 0.565 | 0) + line * 11 + 7; y++) for (let xx = x; xx < x + w; xx++) { const i = (y * W + xx) * 4; out[i] = 232; out[i + 1] = 190; out[i + 2] = 40; } x += w + 3; }
  return out;
}
// a see-through white word across the middle: six tall block letters
function sample(px) {
  const out = Uint8Array.from(px), y0 = H * 0.44 | 0, y1 = H * 0.56 | 0;
  for (let l = 0; l < 6; l++) { const x0 = 40 + l * 38; for (let y = y0; y < y1; y++) for (let x = x0; x < x0 + 26; x++) { if (x > x0 + 8 && y > y0 + 8 && y < y1 - 8 && l % 2) continue; const i = (y * W + x) * 4; for (let c = 0; c < 3; c++) out[i + c] = out[i + c] * 0.22 + 255 * 0.78; } }
  return out;
}
const A = frame(art(7)), B = frame(art(99)), C = frame(art(7, 1), [40, 150, 220]), D = frame(art(7)), X = frame(art(555)), S = stamp(A), Wm = sample(A);
const ref = (k, px) => ({ k, ...prepare(px, W, H, 500) });
const refs = [['A', A], ['B', B], ['C', C], ['D', D]].map(([k, px]) => ref(k, px));
const apart = tellApart(refs);

test('the same picture printed twice is seen as twins; a recolour is the same drawing; a new drawing is not', () => {
  assert.deepEqual(apart.parts[0].twins, [3]); assert.deepEqual(apart.parts[3].twins, [0]);
  assert.equal(apart.setOf[0], apart.setOf[3]); assert.equal(apart.setOf[0], apart.setOf[2]); assert.notEqual(apart.setOf[0], apart.setOf[1]);
  assert.deepEqual(apart.parts[1].twins, []); assert.deepEqual(apart.parts[2].twins, []);
});
test('a photo of the set printing matches it and its same-picture reprint, never the other art', () => {
  for (const seed of [1, 2, 3]) {
    const m = matchPhoto(refs, photo(A, seed), apart);
    assert.equal(m.status, 'match', `seed ${seed}: ${m.why}`); assert.deepEqual([...m.group].sort(), ['A', 'D']);
  }
});
test('a photo of the new-art reprint matches only that one', () => {
  for (const seed of [4, 5]) { const m = matchPhoto(refs, photo(B, seed), apart); assert.equal(m.status, 'match', m.why); assert.deepEqual(m.group, ['B']); assert.equal(m.by, 'drawing'); }
});
test('the same drawing in other colours is told apart by colour', () => {
  for (const seed of [6, 7]) { const m = matchPhoto(refs, photo(C, seed), apart); assert.equal(m.status, 'match', m.why); assert.deepEqual(m.group, ['C']); assert.equal(m.by, 'part'); }
});
test('a small, turned card in a bigger photo is still found', () => {
  const m = matchPhoto(refs, photo(B, 8, { fill: 0.45, turn: 22 }), apart);
  assert.equal(m.status, 'match', m.why); assert.equal(m.k, 'B');
});
test('another card with the same frame is not called one of these', () => {
  for (const seed of [9, 10]) { const m = matchPhoto(refs, photo(X, seed), apart); assert.notEqual(m.status, 'match', JSON.stringify(m.results)); }
});
test('a photo with no card in it matches nothing', () => {
  const r = rng(77), px = new Uint8Array(480 * 640 * 4); for (let i = 0; i < px.length; i++) px[i] = i % 4 === 3 ? 255 : r() * 255;
  assert.equal(matchPhoto(refs, prepare(px, 480, 640, 800), apart).status, 'none');
});
test('one candidate alone: its own photo matches, another card’s doesn’t', () => {
  const one = [refs[1]];
  assert.equal(matchPhoto(one, photo(B, 11)).status, 'match');
  assert.notEqual(matchPhoto(one, photo(X, 12)).status, 'match');
});

// ---- 17 Dec 2026 ----
test('a stamped prize version and the plain one are one drawing, told apart by the stamp', () => {
  const two = [ref('plain', A), ref('stamped', S), ref('other', B)], ap = tellApart(two);
  assert.equal(ap.setOf[0], ap.setOf[1]); assert.notEqual(ap.setOf[0], ap.setOf[2]);
  assert.deepEqual(ap.parts[0].twins, []);                                   // the stamp is enough to tell them apart
  for (const seed of [21, 22, 23]) {
    const m = matchPhoto(two, photo(S, seed, { fill: 0.86, turn: 4 }), ap);
    assert.equal(m.status, 'match', m.why); assert.deepEqual(m.group, ['stamped'], `seed ${seed}`); assert.equal(m.by, 'part');
    const p = matchPhoto(two, photo(A, seed + 10, { fill: 0.86, turn: 4 }), ap);
    assert.equal(p.status, 'match', p.why); assert.deepEqual(p.group, ['plain'], `seed ${seed + 10}`);
  }
});
test('a "SAMPLE" across our picture is not taken for a difference: the real card has none', () => {
  const two = [ref('marked', Wm), ref('twin', A), ref('other', B)], ap = tellApart(two);
  assert.equal(ap.setOf[0], ap.setOf[1]);
  assert.ok(ap.parts[0].sample, 'the watermark is found');
  assert.deepEqual(ap.parts[0].twins, [1]);                                  // nothing but the watermark differs
  const m = matchPhoto(two, photo(A, 41), ap);                               // the real card: no watermark
  assert.equal(m.status, 'match', m.why); assert.deepEqual([...m.group].sort(), ['marked', 'twin']);
});
test('a watermark and a stamp together: the stamp still decides', () => {
  const two = [ref('plain', Wm), ref('stamped', S)], ap = tellApart(two);
  for (const seed of [51, 52]) {
    assert.deepEqual(matchPhoto(two, photo(S, seed, { fill: 0.86, turn: 4 }), ap).group, ['stamped']);
    assert.deepEqual(matchPhoto(two, photo(A, seed + 5, { fill: 0.86, turn: 4 }), ap).group, ['plain']);
  }
});
test('the number check: the picture corrects a misread number, and leaves a right one alone', async () => {
  const cards = { 'OP01-016': [ref('a', A), ref('s', S)], 'OP04-016': [ref('b', B)], 'OP01-018': [ref('x', X)] };
  const refsOf = n => (cards[n] ? { refs: cards[n], apart: tellApart(cards[n]) } : null);
  const right = await matchNumber(photo(A, 61), 'OP01-016', ['OP04-016', 'OP01-018'], refsOf);
  assert.equal(right.status, 'match'); assert.equal(right.other, null); assert.equal(right.tried, 0);
  const fixed = await matchNumber(photo(B, 62), 'OP01-016', ['OP01-018', 'OP04-016', 'OP09-999'], refsOf);   // read as OP01, really OP04
  assert.equal(fixed.status, 'match'); assert.equal(fixed.other, 'OP04-016'); assert.equal(fixed.read, 'OP01-016'); assert.equal(fixed.k, 'b');
  const lost = await matchNumber(photo(X, 63), 'OP01-016', ['OP04-016'], refsOf);                             // none of them
  assert.notEqual(lost.status, 'match'); assert.ok(lost.miss); assert.equal(lost.other, null);
});

// The scanner's new reader (scanner/pp-core.mjs): finding rows of print, following a tilted card, the answer as text.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CHARS, ROW, findLines, readPicture, rowTensor, toText } from '../../scanner/pp-core.mjs';

// a picture with rows of "print" (upright bars) at the given heights, optionally tilted
function picture(w, h, rows, slope = 0) {
  const p = new Uint8ClampedArray(w * h * 4).fill(255);
  for (const [top, bottom] of rows) for (let x = 20; x < w - 20; x++) {
    if ((x >> 2) % 2) continue;
    const off = Math.round(slope * (x - w / 2));
    for (let y = top + off; y < bottom + off; y++) if (y >= 0 && y < h) { const o = (y * w + x) * 4; p[o] = p[o + 1] = p[o + 2] = 10; }
  }
  return p;
}
const mid = ([a, b]) => (a + b) / 2;

test('two rows of print are found where they are', () => {
  const { rows, slope } = findLines(picture(600, 200, [[40, 70], [130, 160]]), 600, 200, 39);
  assert.equal(slope, 0);
  assert.equal(rows.length, 2);
  assert.ok(Math.abs(mid(rows[0]) - 55) < 4 && Math.abs(mid(rows[1]) - 145) < 4, JSON.stringify(rows));
});
test('a tilted card: the tilt is found and the rows stay two', () => {
  const t = Math.tan((4 * Math.PI) / 180);
  const { rows, slope } = findLines(picture(600, 220, [[50, 80], [130, 160]], t), 600, 220, 39);
  assert.ok(Math.abs(slope - t) < 0.02, String(slope));
  assert.equal(rows.length, 2);
});
test('an empty picture has no rows, and the model is never asked', async () => {
  let asked = 0;
  const text = await readPicture(async () => { asked++; return { data: new Float32Array(96), dims: [1, 1, 96] }; }, new Uint8ClampedArray(200 * 80 * 4).fill(120), 200, 80, 20);
  assert.equal(text, ''); assert.equal(asked, 0);
});
test('a row becomes a 48-high picture in the model’s colours (blue first, -1 to 1)', () => {
  const p = new Uint8ClampedArray(100 * 50 * 4); for (let i = 0; i < p.length; i += 4) { p[i] = 255; p[i + 1] = 0; p[i + 2] = 0; }
  const { data, dims } = rowTensor(p, 100, 50, 10, 34);
  assert.deepEqual(dims, [1, 3, ROW, 200]);
  assert.equal(data[0], -1); assert.equal(data[2 * ROW * 200], 1);      // blue plane empty, red plane full
});
test('the answer as text: repeats and blanks are dropped, a real double letter stays', () => {
  const say = ids => { const a = new Float32Array(ids.length * CHARS.length); ids.forEach((c, t) => { a[t * CHARS.length + c] = 1; }); return a; };
  const at = c => CHARS.indexOf(c), ids = [0, at('O'), at('O'), at('P'), 0, at('0'), at('1'), 0, at('1'), at('-'), 0];
  assert.equal(toText(say(ids), ids.length), 'OP011-');
  assert.equal(CHARS.length, 96);
});

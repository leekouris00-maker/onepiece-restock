// The website scanner's reader (30 Dec 2026). PP-OCRv6 reads a card's tiny number far better than Tesseract did
// (scanner/pp-core.mjs has the figures), so it goes first. Tesseract (src/ocr.js) stays as the stand-in: a browser too
// old for the new one, a download that fails, a phone that turns out too slow, or a picture the new one finds nothing in.
// Both answer the same call:  read(source, [x, y, w, h], { numbers, outH, card, most }) -> text
//   card = how high the whole card is in the source's pixels (the new reader needs to know how big small print is)
import { getReader, grab, siteBase } from './ocr';

const SMALL_PRINT = 0.026;         // a row of small print, as a share of the card's height
const CARD_H = 1500;               // the card is brought to about this height: small print is then ~39 px high
const SLOW_MS = 1800;              // a look slower than this on this phone: Tesseract's quicker, rougher looks are better

const forced = () => { try { return localStorage.getItem('scanReader'); } catch { return null; } };   // 'old' / 'new': for tests
export const canPP = () => typeof Worker !== 'undefined' && typeof DecompressionStream !== 'undefined' && typeof WebAssembly !== 'undefined' && forced() !== 'old';

let ppP = null;
export function getPP(onProgress = () => {}) {
  if (!ppP) {
    ppP = new Promise((resolve, reject) => {
      const w = new Worker(siteBase() + 'ocr/pp1/pp-worker.mjs', { type: 'module' });
      const waiting = new Map();
      let id = 0;
      const ask = (m, move) => new Promise((ok, no) => { const n = ++id; waiting.set(n, { ok, no }); w.postMessage({ ...m, id: n }, move || []); });
      const fail = e => { for (const x of waiting.values()) x.no(e); waiting.clear(); };
      w.onerror = e => { fail(new Error(e.message || 'The card reader stopped')); reject(new Error('The card reader could not start')); };
      w.onmessage = ({ data }) => {
        if (data.progress != null) { onProgress(data.progress); return; }
        const x = waiting.get(data.id); if (!x) return;
        waiting.delete(data.id);
        if (data.error) x.no(new Error(data.error)); else x.ok(data);
      };
      ask({ load: true }).then(() => resolve({ ask }), e => { w.terminate(); reject(e); });
    }).catch(e => { ppP = null; throw e; });
  }
  return ppP;
}

// part of a picture or video as plain pixels, scaled so the card is CARD_H high
function pixels(src, [x, y, w, h], card) {
  const W = src.videoWidth || src.naturalWidth || src.width, H = src.videoHeight || src.naturalHeight || src.height;
  const x0 = Math.max(0, x), y0 = Math.max(0, y), sw = Math.max(1, Math.min(w - (x0 - x), W - x0)), sh = Math.max(1, Math.min(h - (y0 - y), H - y0));
  const s = Math.min(3, CARD_H / card), c = document.createElement('canvas');
  c.width = Math.max(1, Math.min(2200, Math.round(sw * s))); c.height = Math.max(1, Math.min(2600, Math.round(sh * s)));
  const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high'; g.drawImage(src, x0, y0, sw, sh, 0, 0, c.width, c.height);
  return { rgba: g.getImageData(0, 0, c.width, c.height).data, w: c.width, h: c.height, rowH: card * (c.height / sh) * SMALL_PRINT };
}

function ppReader(pp) {
  const took = [];
  return {
    kind: 'new',
    get slow() { return took.length >= 3 && [...took].sort((a, b) => a - b)[took.length >> 1] > SLOW_MS && forced() !== 'new'; },
    async read(src, part, { card, most = 4 }) {
      const p = pixels(src, part, card), t = Date.now();
      const r = await pp.ask({ rgba: p.rgba.buffer, w: p.w, h: p.h, rowH: p.rowH, most }, [p.rgba.buffer]);
      if (most <= 4) { took.push(Date.now() - t); while (took.length > 5) took.shift(); }
      return r.text;
    },
  };
}

// Tesseract behind the same call. One read at a time: the setting (numbers only / any text) and the read go together.
let oldP = null;
export function getOld(onProgress) {
  if (!oldP) {
    oldP = getReader(onProgress).then(w => {
      let numbersOn = true, lane = Promise.resolve();
      return {
        kind: 'old', slow: false,
        read(src, [x, y, wd, h], { numbers, outH }) {
          const canvas = grab(src, x, y, wd, h, outH);
          const job = lane.then(async () => {
            if (numbers !== numbersOn) { await w.setParameters({ tessedit_char_whitelist: numbers ? 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-' : '' }); numbersOn = numbers; }
            return (await w.recognize(canvas)).data.text;
          });
          lane = job.catch(() => {});
          return job;
        },
      };
    }).catch(e => { oldP = null; throw e; });
  }
  return oldP;
}

const quick = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('slow download')), ms))]);
export async function getScanReader(onProgress) {
  if (canPP()) {
    try { return ppReader(await quick(getPP(onProgress), 45000)); }
    catch (e) { console.info('[scanner] using the older reader:', e.message || e); }
  }
  return getOld(onProgress);
}

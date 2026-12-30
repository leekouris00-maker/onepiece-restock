// Runs the scanner's reader away from the page, so the camera picture never stutters while it reads.
// messages in:  { id, load: true } | { id, rgba, w, h, rowH, most }     out: { id, ok, text, ms } | { id, error } | { progress }
import * as ort from './ort.wasm.bundle.min.mjs';
import { readPicture } from './pp-core.mjs';

let ready = null;
const unzip = r => new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
const get = async name => { const r = await fetch(new URL(name, import.meta.url)); if (!r.ok) throw new Error(name + ' ' + r.status); return r; };
async function load() {
  let done = 0;
  const step = p => { done += p; self.postMessage({ progress: done }); };
  // the engine is shipped gzipped (15 MB -> 4 MB): not every web host compresses .wasm files by itself
  const [wasm, model] = await Promise.all([get('ort.wasm.gz').then(unzip).then(b => { step(0.5); return b; }),
    get('rec-ascii-1.onnx').then(r => r.arrayBuffer()).then(b => { step(0.3); return b; })]);
  ort.env.wasm.wasmBinary = wasm;
  ort.env.wasm.numThreads = 1;                // threads need headers GitHub Pages can't send
  ort.env.logLevel = 'error';
  const s = await ort.InferenceSession.create(new Uint8Array(model), { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
  const run = async t => { const o = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', t.data, t.dims) }); return o[s.outputNames[0]]; };
  await run({ data: new Float32Array(3 * 48 * 320), dims: [1, 3, 48, 320] });       // the first run is slow: get it over with
  step(0.2);
  return run;
}
self.onmessage = async e => {
  const m = e.data;
  try {
    if (!ready) ready = load();
    const run = await ready;
    if (m.load) { self.postMessage({ id: m.id, ok: true }); return; }
    const t = performance.now();
    const text = await readPicture(run, new Uint8ClampedArray(m.rgba), m.w, m.h, m.rowH, m.most);
    self.postMessage({ id: m.id, ok: true, text, ms: performance.now() - t });
  } catch (err) { self.postMessage({ id: m.id, error: String((err && err.message) || err) }); }
};

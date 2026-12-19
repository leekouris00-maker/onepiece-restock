// The scanner's picture matcher (market-app/src/artmatch.js) run from the deals feed (19 Dec 2026).
// Lee: "Are we able to utilise the card image recognition technology for the deals board? The upgrade we made to
// the scanner". art_match.py downloads the pictures, writes them out as plain pixels and starts this:
//   node art_match_node.mjs job.json
//   job: { refs: [{ k, file, w, h }], photos: [{ file, w, h }] }      (files: RGBA bytes, w x h x 4)
// It prints one line of JSON: { results: [matchPhoto()'s answer for each photo], compared, ms }.
// The engine is the app's own file, so the board and the scanner can't drift apart.
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
// artmatch.js is written as a module but the app's package isn't marked as one (the bundler doesn't need it), and
// an older Node then refuses to import it. A copy named .mjs loads on every Node.
async function engine() {
  const dir = mkdtempSync(join(tmpdir(), 'artmatch-'));
  try {
    const copy = join(dir, 'artmatch.mjs');
    writeFileSync(copy, readFileSync(join(here, 'market-app', 'src', 'artmatch.js')));
    return await import(pathToFileURL(copy).href);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
const pixels = p => { const b = readFileSync(p.file); if (b.length !== p.w * p.h * 4) throw new Error('picture file is the wrong size'); return new Uint8Array(b.buffer, b.byteOffset, b.length); };
const round = v => (v == null ? null : Math.round(v * 1000) / 1000);

const t0 = Date.now();
try {
  const job = JSON.parse(readFileSync(process.argv[2], 'utf8'));
  const { MATCH, matchPhoto, prepareRef, preparePhoto, tellApart } = await engine();
  const refs = job.refs.map(r => prepareRef(r.k, pixels(r), r.w, r.h));
  const apart = refs.length ? tellApart(refs, MATCH) : null;
  const results = job.photos.map(p => {
    const m = matchPhoto(refs, preparePhoto(pixels(p), p.w, p.h), apart, MATCH);
    return { status: m.status, k: m.k, group: m.group || [], drawing: m.drawing || [], by: m.by || null, sure: round(m.sure), why: m.why || null, miss: !!m.miss,
      results: (m.results || []).map(r => ({ k: r.k, inliers: r.inliers, art: round(r.art), colour: round(r.colour) })) };
  });
  process.stdout.write(JSON.stringify({ results, compared: refs.length, ms: Date.now() - t0 }) + '\n');
} catch (e) {
  process.stdout.write(JSON.stringify({ error: String((e && e.message) || e) }) + '\n');
  process.exitCode = 1;
}

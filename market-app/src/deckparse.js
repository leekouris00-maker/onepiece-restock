// Decklist text → [{ num, n }]: "4xOP01-016", "4 OP01-016 Nami", "OP01-016 x4" (used by Deck price and the Ban & Meta page)
// Riftbound (7 Dec 2026): "3 OGN-030", "OGN-030 x3", and lines with only a name, "3 Jinx, Demolitionist" or
// "3 Jinx - Demolitionist", when a name lookup is passed (deckNames below). Section headers ("Legend:", "Runes")
// and blank lines are skipped.
const NUM = '((?:OP|EB|ST|PRB)\\d{2}-\\d{3}|(?:OGN|OGS|SFD|UNL|VEN|RAD|LGC|SGN|OPP|JDG|PR)-[A-Z]?\\d{2,3}[A-Z*]?|P-\\d{3})';
export const normName = s => String(s || '').toLowerCase().replace(/\s*\([^)]*\)/g, ' ').replace(/\s+[-–—]\s+/g, ', ').replace(/[^a-z0-9,' ]+/g, ' ').replace(/\s+/g, ' ').trim();

export function parseDeck(text, names) {
  const out = new Map();
  // commas split "4xOP01-016,4xOP01-017" but not names ("Jinx, Demolitionist")
  const lines = String(text || '').split(/\r?\n|;/).flatMap(l => ((l.toUpperCase().match(new RegExp(NUM, 'g')) || []).length > 1 ? l.split(',') : [l]));
  for (const raw of lines) {
    const line = raw.trim().toUpperCase();
    if (!line) continue;
    let m = new RegExp(`^(\\d{1,2})\\s*[X×]?\\s*${NUM}`).exec(line), n, num;
    if (m) { n = Number(m[1]); num = m[2]; }
    else if ((m = new RegExp(`${NUM}\\s*[X×]\\s*(\\d{1,2})`).exec(line))) { num = m[1]; n = Number(m[2]); }
    else if ((m = new RegExp(NUM).exec(line))) { num = m[1]; n = 1; }
    else if (names && (m = /^(\d{1,2})\s*[X×]?\s+(.+)$/.exec(raw.trim()))) {
      num = names.get(normName(m[2])); n = Number(m[1]);
      if (!num) continue;
    } else continue;
    num = num.toUpperCase();
    out.set(num, (out.get(num) || 0) + n);
  }
  return [...out.entries()].map(([num, n]) => ({ num, n }));
}

// name → card number for a price list (the regular printing: no alternate-art letter or signature star)
const namesMemo = new WeakMap();
export function deckNames(cat) {
  if (!cat) return null;
  let m = namesMemo.get(cat);
  if (m) return m;
  m = new Map();
  const list = [...(cat.list || [])].filter(x => x.t === 'card' && x.num)
    .sort((a, b) => (/[a-z*]$/.test(a.num) - /[a-z*]$/.test(b.num)) || a.num.length - b.num.length);
  for (const x of list) { const k = normName(x.n); if (k && !m.has(k)) m.set(k, x.num.toUpperCase()); }
  namesMemo.set(cat, m);
  return m;
}

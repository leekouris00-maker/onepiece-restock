// A positive match requires all candidate pictures and a single plausible version.
export function uniquePicture(result, candidates) {
  if (result?.status !== 'match') return null;
  const ids = new Set(candidates.map(c => typeof c === 'string' ? c : c?.k));
  if (!ids.size || result.compared !== ids.size) return null;
  const strongDetail = result.by === 'part' && result.sure >= 1.5;
  const keys = strongDetail ? result.group : result.drawing?.length ? result.drawing : result.group;
  return keys?.length === 1 && ids.has(keys[0]) && keys[0] === result.k ? keys[0] : null;
}

export function displayableSale(card, entry) {
  if (!card || !entry || !(entry.v >= 2)) return null;
  if (card.t === 'don' && (entry.v < 3 || entry.dc)) return null;
  if (card.x && !entry.none && entry.exactPrinting !== card.k) return null;
  return entry;
}

export function selectSale(card, main, loaded) {
  const a = displayableSale(card, main);
  const b = loaded?.key === card?.k ? displayableSale(card, loaded?.entry) : null;
  if (a?.sales?.length && !a.none) return a;
  if (b?.sales?.length && !b.none) return b;
  return a?.median != null ? a : b || a;
}

export function saleSummary(entry) {
  return !!(entry?.check && entry.source_key && !entry.none && entry.v >= 3 &&
    entry.count >= 5 && Number.isFinite(entry.median) && entry.median > 0 && !entry.sales?.length);
}

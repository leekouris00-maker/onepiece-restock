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
  // Cards outside TCGplayer (ids "x-…", the Nike DON!! cards). 20 Dec 2026: ebay_comps.py now checks their titles
  // (extra_sale_why) and marks those lookups v 3, the way DON!! lookups are marked; "dc" is an older entry cleaned
  // once and still due for a new lookup. Entries from before that check stay hidden.
  if (card.x && !entry.none && entry.exactPrinting !== card.k && (entry.v < 3 || entry.dc)) return null;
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

// The historical sales list remains visible. Only a supported estimate may enter collection totals.
export function collectionEvidence(e) {
  if (!e || e.none || e.held || !(e.count >= 3) || !Number.isFinite(e.median) || e.median <= 0) return false;
  // Compact Japanese feeds carry only the provider count. Detailed rows get additional checks.
  if (!Array.isArray(e.sales)) return true;
  // 30 Dec 2026: an accepted offer is left out, it doesn't throw the card out. Nearly every card has one among its
  // sales, so 24 of the 27 owned English cards with 3+ sales were still valued at the US price. Three different ordinary
  // sales are still needed (Top Pick has worked this way since 25 Dec); "firm" counts those over all 90 days.
  if (e.sales.some(row => !row || !(row.price > 0))) return false;
  if (e.firm && e.firm.n >= 3) return true;
  const ids = new Set();
  for (const row of e.sales) {
    if (row.offer || row.best_offer) continue;
    const id = row.id || row.url?.match(/\/itm\/(?:[^/?]+\/)?(\d{9,})/)?.[1];
    if (id) ids.add(String(id));
  }
  return ids.size >= 3;
}

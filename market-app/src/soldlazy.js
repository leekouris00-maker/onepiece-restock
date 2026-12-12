// eBay sold prices for sweep cards (8 Dec 2026): ebay_comps.py keeps them in ebay_sold/<set>.json (English sets by
// TCGplayer set id, Japanese as jp-<set>), so the main file stays small. A card or item page loads its set's file
// the first time it's needed; tracked and owned cards are already in ebay_comps.json in full.
import { useEffect, useState } from 'react';
import { RAW_BASE, checkedComps } from './data';

const files = {};
const bucketOf = card => (card && card.g != null && !card.mine && !card.x ? (card.jp ? 'jp-' : '') + String(card.g).replace(/[^A-Za-z0-9_-]/g, '_') : null);
function loadBucket(b) {
  if (!files[b]) files[b] = fetch(RAW_BASE + `ebay_sold/${b}.json?h=` + Math.floor(Date.now() / 36e5)).then(r => (r.ok ? r.json() : {})).then(j => checkedComps(j.items || {}), () => ({}));
  return files[b];
}
// the card's eBay sold entry: the main file's when it has sales, else its set file's (null while loading or none)
export function useSold(card, main) {
  const full = main && !main.none && main.sales && main.sales.length;
  const b = full ? null : bucketOf(card);
  const [extra, setExtra] = useState(null);
  useEffect(() => {
    let alive = true; setExtra(null);
    if (b) loadBucket(b).then(items => { if (alive) setExtra(items[card.k] || null); });
    return () => { alive = false; };
  }, [b, card?.k]);
  return full ? main : extra || main || null;
}

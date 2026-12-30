import { displayableSale, selectSale } from './printingSafety';
// eBay sold prices for sweep cards (8 Dec 2026): ebay_comps.py keeps them in ebay_sold/<set>.json (English sets by
// TCGplayer set id, Japanese as jp-<set>), so the main file stays small. A card or item page loads its set's file
// the first time it's needed; tracked and owned cards are already in ebay_comps.json in full.
import { useEffect, useState } from 'react';
import { checkedComps, heldMarkers } from './data';
import { getFile } from './files';

const files = {}, markers = {};
// a sweep card's on-hold marker, once its set's file has loaded (the main file's are in useData().held)
export const bucketMarker = k => markers[k] || null;
const bucketOf = card => (card && card.g != null && !card.mine && !card.x ? (card.jp ? 'jp-' : '') + String(card.g).replace(/[^A-Za-z0-9_-]/g, '_') : null);
function loadBucket(b, hour) {
  if (files[b]?.hour === hour) return files[b].pending;
  const pending = getFile('ebay_sold/' + b + '.json?h=' + hour)
    .then(async response => {
      if (!response.ok) throw new Error('Sales unavailable');
      const data = await response.json();
      if (!data?.items) throw new Error('Missing sales');
      Object.assign(markers, heldMarkers(data.items));      // sold prices on hold in this set's file (20 Dec 2026)
      return checkedComps(data.items);
    }).catch(() => {
      if (files[b]?.pending === pending) delete files[b];
      return {};
    });
  files[b] = { hour, pending };
  return pending;
}
// the card's eBay sold entry: the main file's when it has sales, else its set file's (null while loading or none)
export function useSold(card, main) {
  main = displayableSale(card, main);
  const hour = Math.floor(Date.now() / 36e5);
  const full = main && !main.none && main.sales && main.sales.length;
  const b = full ? null : bucketOf(card);
  const [extra, setExtra] = useState(null);
  useEffect(() => {
    let alive = true; setExtra(null);
    if (b) loadBucket(b, hour).then(items => { if (alive) setExtra({ key: card.k, entry: items[card.k] }); });
    return () => { alive = false; };
  }, [b, card?.k, hour]);
  return selectSale(card, main, extra);
}

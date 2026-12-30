// Why a card has (or hasn't) an eBay sold price, in words (20 Dec 2026). No React in here, so the unit tests read it.
//
// Lee: "Replace misleading missing-price messages with specific explanations … Only show a refresh button when
// refreshing could genuinely resolve the problem." Before, every card without sales said either "No eBay sales
// matched in the last 90 days" or "No eBay sold prices fetched for this card yet", whatever the real reason, and
// always offered "Refresh eBay sold prices", which for most of them could change nothing.
//
// The reasons come from the entries themselves (ebay_comps.py and printing_identity.py write them):
//   held    'twins' | 'shared' | 'words'   a price was taken down (its sales may be another printing's); the card is
//                                          first in the queue for a lookup that checks each sale's photo  -> pending
//           'same-art'                     another printing has the same words AND the same artwork       -> multiple
//           'unproven'                     sales matched the title, none of their photos proved the art    -> artwork
//   none + raw > 0                         the search found sales, none passed the checks                  -> nomatch
//   none                                   nothing sold                                                    -> nosales
//   1-2 sales                              shown, but not a price                                          -> few
export const MIN_PRICE_SALES = 3;      // printing_identity.MIN_PRICE_SALES / top_pick.LOOSE_MIN_SOLD
export const REFRESH_DAYS = 3;         // ebay_comps.REFRESH_DAYS: a tracked card is looked up again this often anyway
const PENDING = new Set(['twins', 'shared', 'words']);
const daysSince = (at, now) => { const t = at ? new Date(at).getTime() : NaN; return Number.isFinite(t) ? (now - t) / 864e5 : Infinity; };
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const day = at => { const [y, m, d] = String(at || '').slice(0, 10).split('-').map(Number); return d && MON[m - 1] ? `${d} ${MON[m - 1]} ${y}` : ''; };      // "12 Dec 2026", never 2026-12-12

// cp: the card's sold entry as the app may show it (or null). marker: its on-hold marker (or null), see comps.heldMarkers.
// Returns { code, title, body, refresh } or null when the card has a sold price to show (3+ sales).
// refresh: would asking for a new lookup now change anything?
export function soldStatus(cp, marker, opts = {}) {
  const now = opts.now || Date.now();
  if (marker && PENDING.has(marker.held)) {
    const n = marker.n || 0;
    return { code: 'pending', title: 'Price update pending', refresh: false,
      body: marker.held === 'shared' ? 'One of the sales saved for this card was also saved for a different card, so its price is on hold. It’s first in line for a new lookup.'
        : marker.held === 'words' ? 'This card’s sales were found before we read its promo details, so some may be the ordinary card. Its price is on hold and it’s first in line for a new lookup.'
        : `${n ? `The ${n} sale${n === 1 ? '' : 's'} we had` : 'The sales we had'} couldn’t be told apart from another printing of this card number, so the price is on hold. It’s first in line for a lookup that checks each sale’s photo against this artwork.` };
  }
  if (cp && cp.held === 'same-art') return { code: 'multiple', title: 'Multiple printings detected', refresh: false,
    body: 'Another printing of this card has the same artwork and is described the same way in listings, so a sale can’t be tied to one of them. We don’t show a shared price.' };
  if (cp && cp.held === 'unproven') {
    const n = cp.found || 0, old = daysSince(cp.at, now) >= REFRESH_DAYS;
    return { code: 'artwork', title: 'Exact artwork could not be confirmed', refresh: old,
      body: `${n ? `${n} recent sale${n === 1 ? '' : 's'} matched this card’s number and description, but` : 'Recent sales matched this card’s description, but'} the photos couldn’t be matched to this artwork and not another printing’s. Checked ${day(cp.at)}.` };
  }
  if (cp && cp.none) {
    const old = daysSince(cp.at, now) >= REFRESH_DAYS;
    return cp.raw > 0
      ? { code: 'nomatch', title: 'No matching sales found', refresh: old, body: `eBay had ${cp.raw} sold listing${cp.raw === 1 ? '' : 's'} for this search in the last 90 days, but none was one raw copy of this exact card. Checked ${day(cp.at)}.` }
      : { code: 'nosales', title: 'No recent verified sales', refresh: old, body: `No sales of this exact card in the last 90 days. Checked ${day(cp.at)}.` };
  }
  if (cp && cp.median != null && (cp.count || 0) < MIN_PRICE_SALES) {
    const n = cp.count || 0;
    return { code: 'few', title: 'Not enough sales to estimate a reliable price', refresh: daysSince(cp.at, now) >= REFRESH_DAYS,
      body: `${n} verified sale${n === 1 ? '' : 's'} in the last 90 days. We show ${n === 1 ? 'it' : 'them'} below, but it takes ${MIN_PRICE_SALES} to call it a price.` };
  }
  if (cp && cp.median != null) return null;
  // never looked up: asking for it is exactly what would help
  return { code: 'none', title: 'No eBay sold prices fetched yet', refresh: true, body: 'This card hasn’t been looked up on eBay yet.' };
}

// "5 of 7 cards successfully valued. 2 cards awaiting verified pricing." rows: [{ a (A$ or null), qty, held }]
// held: the card's sold price is on hold (a pending marker), so the gap is ours to close, not a card worth nothing.
export function coverage(rows) {
  let total = 0, valued = 0, awaiting = 0;
  for (const r of rows || []) {
    total += 1;
    if (r.a != null && Number.isFinite(Number(r.a))) valued += 1;
    else if (r.held) awaiting += 1;
  }
  return { total, valued, awaiting, unpriced: total - valued - awaiting };
}
export function coverageLines(cov) {
  if (!cov || !cov.total || cov.valued === cov.total) return [];
  const s = n => (n === 1 ? '' : 's');
  const out = [`${cov.valued} of ${cov.total} card${s(cov.total)} successfully valued.`];
  if (cov.awaiting) out.push(`${cov.awaiting} card${s(cov.awaiting)} awaiting verified pricing.`);
  if (cov.unpriced) out.push(`${cov.unpriced} card${s(cov.unpriced)} with no price yet.`);
  return out;
}

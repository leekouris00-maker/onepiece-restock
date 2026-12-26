// All prices below are AUD. Budget comparisons use integer cents.
const cents = n => Number.isFinite(n) && n >= 0 && n <= 1e6 ? Math.round(n * 100) : null;
const fresh = (ts, now, hours) => Number.isFinite(ts) && ts > 0 && now >= ts * 1000 && now - ts * 1000 <= hours * 36e5;
const ebay = /^https:\/\/(?:www\.)?ebay\.com(?:\.au)?\/itm\/(?:[\w-]+\/)?(\d{9,15})(?:[/?#]|$)/i;
// Evidence records pick_evidence.py has written: 1 = every sale names a different seller; 2 (20 Dec 2026) = a sale
// with no seller named still counts; 3 (22 Dec) = accepted offers left out; 4 (27 Dec) = value capped at the next
// cheapest copy. All need 3+ photo-matched sales of the same printing. Anything else: no badge.
const EVIDENCE = [1, 2, 3, 4];
const key = text => String(text || '').normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');

export function watchOffers(feed, watched, jpList, now = Date.now()) {
  if (!fresh(feed?.updated, now, 3)) return { stale: true, rows: [] };
  const byId = new Map(watched.map(w => [w.card.k, w]));
  // Only use a Japanese artwork label as a lead if the entire catalogue has one match.
  const jp = new Map();
  for (const c of jpList || []) {
    const label = c.num + '|' + key(c.ver ? c.n + ' (' + c.ver + ')' : c.n);
    jp.set(label, jp.has(label) ? null : c.k);
  }
  const best = new Map();
  const pick = feed.pick;
  for (const x of [...(pick ? [pick] : []), ...(feed.items || [])]) {
    const item = ebay.exec(x.url || '')?.[1];
    if (!item || ![item, 'v1|' + item + '|0'].includes(x.id) || x.gone || x.post_guess) continue;
    const verified = x === pick && EVIDENCE.includes(x.evidence_version) && x.photo === 'match' &&
      Array.isArray(x.sale_ids) && new Set(x.sale_ids).size >= 3 && fresh(x.checked, now, 3);
    if (x === pick && !verified) continue;
    if (!verified && (x.pcheck?.v !== 'match' || !['A','B'].includes(x.tr?.g) ||
        (x.tr.w || []).some(w => w !== 'nosales') || !fresh(x.seen, now, 6))) continue;
    if (!['title','ebay','photo'].includes(x.lang_by)) continue;
    const k = verified ? x.printing_key : x.lang === 'ja' ? jp.get(x.num + '|' + key(x.pcheck.name)) : x.card;
    const w = byId.get(k);
    if (!w || !k || w.card.num !== x.num || (w.card.jp ? 'ja' : 'en') !== x.lang ||
        !k.startsWith(x.lang === 'ja' ? 'j:' : 't:') || w.card.x) continue;
    if (!verified && x.lang === 'en' && (!x.pcheck.name || key(w.card.n) !== key(x.pcheck.name))) continue;
    const cost = cents(x.total), parts = [x.price, x.post, x.gst].map(cents);
    if (!cost || !parts[0] || parts.includes(null) || Math.abs(parts.reduce((a,b)=>a+b,0) - cost) > 1) continue;
    const goal = cents(Number(w.f.deal_below)) || null;
    const result = { ...w, x, verified, cost, goal, within: goal != null && cost <= goal };
    const old = best.get(k);
    if (!old || (verified && !old.verified) || (verified === old.verified && cost < old.cost)) best.set(k, result);
  }
  const rows = [...best.values()].sort((a,b) => Number(b.within)-Number(a.within) ||
    Number(b.verified)-Number(a.verified) || a.cost-b.cost);
  return { stale: false, rows };
}

export function shippingCents(value) {
  const s = String(value ?? '').trim();
  return /^\d{1,4}(?:\.\d{1,2})?$/.test(s) ? cents(Number(s)) : null;
}

// Compare one store with every pair. One postage charge per used store.
// A card number goes to a single shop because the feed has no quantity counts.
export function baskets(plan, postage = {}) {
  const shops = plan.filter(s => !s.stale && s.lines.length);
  const all = new Set(shops.flatMap(s => s.lines.map(l => l.num)));
  const choices = [];
  function evaluate(pair) {
    const lines = new Map();
    for (const shop of pair) for (const l of shop.lines) {
      const old = lines.get(l.num);
      if (!old || old.line.cost > l.cost) lines.set(l.num, { shop, line: l });
    }
    if (lines.size !== all.size) return;
    const groups = pair.map(shop => {
      const bought = [...lines.values()].filter(r => r.shop === shop).map(r => r.line);
      return { shop, bought, shipping: shippingCents(postage[shop.base]), subtotal: bought.reduce((n,l) => n + cents(l.cost), 0) };
    });
    if (groups.some(g => !g.bought.length)) return;
    const subtotal = groups.reduce((n,g) => n+g.subtotal, 0);
    const total = groups.every(g => g.shipping != null) ? groups.reduce((n,g) => n+g.shipping, subtotal) : null;
    choices.push({ groups, subtotal, total });
  }
  shops.forEach((s,i) => {
    evaluate([s]);
    for (const other of shops.slice(i+1)) evaluate([s,other]);
  });
  const delivered = choices.length > 0 && choices.every(q => q.total != null);
  const field = delivered ? 'total' : 'subtotal';
  choices.sort((a,b) => a[field]-b[field] || a.groups.length-b.groups.length);
  const single = choices.find(q => q.groups.length === 1);
  const winner = choices[0];
  return { shops, covered: all.size, winner, delivered,
    saving: delivered && single ? single.total - winner.total : null };
}

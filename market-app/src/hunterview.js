// Deal Hunter (upgrade 7): what the panel does that isn't drawing. No React, no network, so tests can run it.
// The matching itself is NOT here: deal_hunter.py works the results out on the server from the shared feed and
// saves them to the person's account (hunt_recommendations). This file turns the form into the saved filters,
// and the saved rows into what each tab shows.

export const TEMPLATES = [
  ['collector', 'Collector', { scope: 'watch', owned: true }],
  ['bargain', 'Bargains', { scope: 'all', discount: '20', saving: '15', conf: 'moderate' }],
  ['master_set', 'Missing cards', { scope: 'missing', owned: true }],
  ['character', 'Character', { scope: 'character' }],
  ['reseller', 'Resale', { scope: 'all', profit: '15', conf: 'moderate', owned: false }],
  ['high_end', 'Premium', { scope: 'all', min: '200', conf: 'high' }],
];
export const SCOPES = [['watch', 'Watchlist'], ['character', 'Character'], ['set', 'Set'], ['missing', 'Missing from a set'], ['number', 'Card number'], ['all', 'All singles']];
export const SCOPE_HINT = { character: 'Character name (e.g. Law, Luffy, Nami)', set: 'Set code (e.g. OP05)', missing: 'Set code (e.g. OP05)', number: 'Card number (e.g. OP05-069)' };
export const CONFS = [['', 'Any'], ['limited', 'Limited+'], ['moderate', 'Moderate+'], ['high', 'High+']];

export const BLANK = { name: 'My watchlist', template: null, scope: 'watch', query: '', lang: 'both', max: '', min: '', nm: false, au: false, owned: true,
  multi: false, discount: '', saving: '', profit: '', conf: '', post: '', sellerPct: '', sellerCount: '' };

// '12', '12.5', '12,50' -> number; '' -> null; anything else -> NaN
export function amount(v) {
  const s = String(v ?? '').trim().replace(',', '.');
  if (s === '') return null;
  return /^\d{1,7}(?:\.\d{1,2})?$/.test(s) ? Number(s) : NaN;
}

// what's wrong with the form, or null
export function problem(f) {
  if (!String(f.name || '').trim()) return 'Give this hunt a name.';
  if (!SCOPES.some(([k]) => k === f.scope)) return 'Choose what to look for.';
  if (SCOPE_HINT[f.scope] && !String(f.query || '').trim()) return `Enter a ${f.scope === 'character' ? 'character' : f.scope === 'number' ? 'card number' : 'set code'}.`;
  if (f.scope === 'number' && !/^[A-Za-z]{1,4}\d{0,2}-\d{3}$/.test(String(f.query).trim())) return 'A card number looks like OP05-069.';
  for (const [k, label] of [['max', 'Maximum price'], ['min', 'Minimum price'], ['discount', 'Minimum discount'], ['saving', 'Minimum saving'],
    ['profit', 'Minimum resale profit'], ['post', 'Maximum postage'], ['sellerPct', 'Seller feedback'], ['sellerCount', 'Seller ratings']]) {
    if (Number.isNaN(amount(f[k]))) return `${label}: use a number with up to two decimals.`;
  }
  const max = amount(f.max), min = amount(f.min);
  if (max != null && max <= 0) return 'Maximum price must be above zero.';
  if (max != null && min != null && min > max) return 'Minimum price is above the maximum.';
  if (amount(f.discount) > 95) return 'Minimum discount can be 95% at most.';
  if (amount(f.sellerPct) > 100) return 'Seller feedback can be 100% at most.';
  if (amount(f.sellerCount) != null && !Number.isInteger(amount(f.sellerCount))) return 'Seller ratings must be a whole number.';
  return null;
}

// the form -> the row saved to hunting_profiles ({ name, template, filters }); the shape deal_hunter.py reads
export function toRow(f) {
  const q = String(f.query || '').trim();
  const targets = {};
  if (f.scope === 'watch') targets.watchlist = true;
  if (f.scope === 'character') targets.characters = [q];
  if (f.scope === 'set') targets.sets = [q.toUpperCase()];
  if (f.scope === 'missing') targets.missing_sets = [q.toUpperCase()];
  if (f.scope === 'number') targets.numbers = [q.toUpperCase()];
  const filters = { targets, lang: f.lang, owned: f.owned ? 'exclude' : 'include', ui: { scope: f.scope, query: q } };
  const put = (obj, key, v) => { if (v != null && !Number.isNaN(v)) (filters[obj] = filters[obj] || {})[key] = v; };
  put('budget', 'max', amount(f.max)); put('budget', 'min', amount(f.min));
  put('deal', 'min_pct', amount(f.discount)); put('deal', 'min_save', amount(f.saving)); put('deal', 'min_profit', amount(f.profit));
  if (f.conf) put('deal', 'min_conf', f.conf);
  put('listing', 'max_post', amount(f.post));
  put('seller', 'min_pct', amount(f.sellerPct)); put('seller', 'min_count', amount(f.sellerCount));
  if (f.au) put('seller', 'au_only', true);
  if (f.nm) filters.condition = { nm_stated: true };
  if (f.multi && f.scope === 'character') filters.include_multi = true;
  return { name: String(f.name).trim().slice(0, 60), template: f.template || null, filters };
}

// a saved row -> the form (for editing)
export function toForm(row) {
  if (!row) return { ...BLANK };
  const x = row?.filters || {}, t = x.targets || {}, s = v => (v == null ? '' : String(v));
  const scope = x.ui?.scope || (t.watchlist ? 'watch' : t.characters?.length ? 'character' : t.missing_sets?.length ? 'missing' : t.sets?.length ? 'set' : t.numbers?.length ? 'number' : 'all');
  const query = x.ui?.query ?? (t.characters || t.missing_sets || t.sets || t.numbers || [''])[0] ?? '';
  return { ...BLANK, name: row?.name || BLANK.name, template: row?.template || null, scope, query, lang: ['en', 'ja'].includes(x.lang) ? x.lang : 'both',
    max: s(x.budget?.max), min: s(x.budget?.min), nm: !!x.condition?.nm_stated, au: !!x.seller?.au_only, owned: x.owned !== 'include', multi: !!x.include_multi,
    discount: s(x.deal?.min_pct), saving: s(x.deal?.min_save), profit: s(x.deal?.min_profit), conf: x.deal?.min_conf || '',
    post: s(x.listing?.max_post), sellerPct: s(x.seller?.min_pct), sellerCount: s(x.seller?.min_count) };
}

// one line under a hunt's name
export function summary(row) {
  const f = toForm(row);
  const what = { watch: 'Watchlist', all: 'All singles', character: f.query, set: f.query.toUpperCase(), missing: `Missing from ${f.query.toUpperCase()}`, number: f.query.toUpperCase() }[f.scope];
  return [what, f.lang === 'en' ? 'English' : f.lang === 'ja' ? 'Japanese' : null, f.max ? `up to A$${f.max}` : null, f.discount ? `${f.discount}% under market` : null,
    f.saving ? `A$${f.saving}+ saving` : null, f.profit ? `A$${f.profit}+ profit` : null, f.nm ? 'NM stated' : null, f.au ? 'AU sellers' : null,
    f.owned ? 'not owned' : null].filter(Boolean).join(' · ');
}

export const aud = n => (n == null || !Number.isFinite(Number(n)) ? '' : `${n < 0 ? '−' : ''}A$${Math.abs(Number(n)).toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);

export const TABS = [['top', 'For you'], ['matches', 'Matches'], ['watch', 'Watchlist'], ['missing', 'Missing'], ['saved', 'Saved'], ['bought', 'Purchased'], ['hidden', 'Dismissed']];
export const SORTS = [['rank', 'Best match'], ['pct', 'Highest % saving'], ['save', 'Highest A$ saving'], ['cost', 'Lowest delivered'], ['new', 'Newest listing'], ['conf', 'Highest confidence']];
const HIDES = new Set(['not_interested', 'own', 'too_expensive', 'wrong_printing', 'wrong_language', 'fewer']);

// Saved rows -> one entry per listing (a listing two hunts both found is shown once, with both hunts named).
// recs: hunt_recommendations rows (live). fb: hunt_feedback rows. ctx: { watch: Set(keys), owns: key => qty, profiles: [{id,name}] }.
export function inbox(recs, fb, saved, bought, ctx, tab = 'top', sort = 'rank', now = Date.now()) {
  const hidden = new Set(), sellers = new Set();
  for (const f of fb || []) {
    if (f.expires_at && Date.parse(f.expires_at) < now) continue;
    if (f.action === 'hide_seller' && f.seller_id) sellers.add(String(f.seller_id).toLowerCase());
    else if (HIDES.has(f.action)) hidden.add(f.listing_id);
  }
  const savedIds = new Set((saved || []).map(s => s.listing_id)), boughtIds = new Set((bought || []).map(b => b.listing_id));
  const names = new Map((ctx.profiles || []).map(p => [p.id, p.name]));
  const by = new Map();
  for (const r of recs || []) {
    const s = r.snapshot || {};
    if (!s.money || !s.card || !s.listing) continue;
    const old = by.get(r.listing_id);
    const hunt = names.get(r.profile_id) || 'Hunt';
    if (old) { if (!old.hunts.includes(hunt)) old.hunts.push(hunt); if (r.score > old.score) Object.assign(old, { score: Number(r.score), s }); continue; }
    by.set(r.listing_id, { id: r.listing_id, key: r.printing_key, kind: r.kind, score: Number(r.score), s, hunts: [hunt], checked: r.last_checked,
      watched: !!ctx.watch?.has(r.printing_key), have: ctx.owns ? ctx.owns(r.printing_key) : 0,
      saved: savedIds.has(r.listing_id), bought: boughtIds.has(r.listing_id),
      hidden: hidden.has(r.listing_id) || sellers.has(String(s.listing.seller_id || '').toLowerCase()) });
  }
  let rows = [...by.values()].filter(r => {
    if (tab === 'hidden') return r.hidden && !r.bought;
    if (tab === 'bought') return r.bought;
    if (r.hidden || r.bought) return false;
    if (tab === 'saved') return r.saved;
    if (tab === 'watch') return r.watched;
    if (tab === 'missing') return !r.have;
    if (tab === 'matches') return r.kind !== 'deal';
    return r.kind === 'deal';
  });
  const m = r => r.s.money;
  const cmp = { rank: (a, b) => Number(b.kind === 'deal') - Number(a.kind === 'deal') || b.score - a.score || m(a).total - m(b).total,
    pct: (a, b) => (m(b).pct ?? -1) - (m(a).pct ?? -1), save: (a, b) => (m(b).save ?? -1) - (m(a).save ?? -1), cost: (a, b) => m(a).total - m(b).total,
    new: (a, b) => (b.s.listing.listed || 0) - (a.s.listing.listed || 0), conf: (a, b) => (m(b).conf ?? -1) - (m(a).conf ?? -1) }[sort] || (() => 0);
  rows.sort((a, b) => cmp(a, b) || a.id.localeCompare(b.id));
  if (tab === 'top') {                       // Top Picks for You: verified deals only, one per printing, five at most, never padded
    const seen = new Set();
    rows = rows.filter(r => !seen.has(r.key) && seen.add(r.key)).slice(0, 5);
  }
  return rows;
}

// saved or purchased listings that are no longer in the live results (ended, or the hunt changed)
export const gone = (list, rows) => (list || []).filter(x => !rows.some(r => r.id === x.listing_id));

// the purchases tab's totals: recorded spend, and savings only where a market value was on file at purchase
export function receipt(bought) {
  const rows = bought || [];
  const paid = rows.reduce((n, b) => n + Number(b.amount || 0) + Number(b.postage || 0) + Number(b.other_costs || 0), 0);
  const valued = rows.filter(b => b.market_value != null);
  const saved = valued.reduce((n, b) => n + Number(b.market_value) * Number(b.qty || 1) - (Number(b.amount || 0) + Number(b.postage || 0) + Number(b.other_costs || 0)), 0);
  return { n: rows.length, paid: Math.round(paid * 100) / 100, valued: valued.length, saved: Math.round(saved * 100) / 100 };
}

// the coverage line for one hunt (hunt_coverage row or undefined)
export function coverageLine(cov) {
  if (!cov) return 'Not searched yet. Results appear after the next check.';
  return cov.counts?.note || (cov.ok ? 'Searched.' : 'The latest search did not finish.');
}

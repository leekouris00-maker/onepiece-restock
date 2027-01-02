// Which catalogue product a shop's listing is (2 Jan 2027), so the Restocks board can show its picture, its plain name
// and how its price compares. English products only, by their code ("OP-17", "ST-37", "DP-13", "IB-09"), and only when
// exactly one product fits: anything unsure is shown as the shop wrote it, with no comparison.
const CODE = /\b(OP|EB|PRB|ST|DP|IB)[\s-]?0*(\d{1,2})(?!\d)/gi;
const FOREIGN = /japan|\bjp\b|\bjpn\b|chinese|korean|\bcn\b|\bkr\b/i;

export function restockProduct(title, sealed, codeOf) {
  const t = String(title || '');
  if (FOREIGN.test(t)) return null;
  const codes = [...new Set([...t.matchAll(CODE)].map(m => `${m[1].toUpperCase()}-${Number(m[2])}`))];
  if (codes.length !== 1) return null;
  const [pre, n] = codes[0].split('-');
  const isCase = /\bcase\b/i.test(t), disp = /display/i.test(t), pack = /\bpacks?\b/i.test(t), sleeved = /sleeved/i.test(t);
  if (/bonus|bundle|set of|lot of|\bx ?\d+\b|\d+ ?x\b/i.test(t)) return null;
  const dbl = new RegExp(`^Double Pack Set Vol(?:ume|\\.) ${n}$`, 'i'), ib = new RegExp(`^One Piece Card Game Illustration Box Vol\\. ${n}$`, 'i');
  const want = name => {
    const caseN = / Case$/i.test(name), dispN = / Display( Case)?$/i.test(name);
    if (caseN !== isCase) return false;
    const base = name.replace(/ Case$/i, '').replace(/ Display$/i, '');
    if (pre === 'DP') return dbl.test(base) && dispN === disp;
    if (pre === 'IB') return ib.test(base);
    if (/\[set of|bonus|bundle|double pack|don!!/i.test(name)) return false;
    if (pre === 'ST') return /^(starter|ultra) deck/i.test(base) && dispN === disp;
    if (/double pack/i.test(t)) return false;
    if (pack && !/\bbox\b|display/i.test(t)) return sleeved ? /sleeved booster pack$/i.test(base) : /booster pack$/i.test(base) && !/sleeved/i.test(base);
    return /\bbox\b|display/i.test(t) && /\bbox(?: \(wave.*\))?$/i.test(base);
  };
  const own = x => {
    if (pre === 'DP' || pre === 'IB') return true;
    const m = String(codeOf(x) || '').match(/^([A-Z]+)-?0*(\d+)(?!.*\b(?:PRE|RE)\b)/i);
    return !!m && m[1].toUpperCase() === pre && Number(m[2]) === Number(n);
  };
  const hits = (sealed || []).filter(x => own(x) && want(String(x.n || '')));
  return hits.length === 1 ? hits[0] : null;
}

// % over (+) or under (-) the market price, or null when it's too small to mention or too far off to believe
// (a shop that calls one deck a "display", a deposit, a wrong match).
export function againstMarket(price, market) {
  if (!(price > 0) || !(market > 0) || !believable(price, market)) return null;
  const pct = Math.round((price / market - 1) * 100);
  return Math.abs(pct) < 3 ? null : pct;
}
// A price under half or over three times the product's own says it's probably another product: don't name it either.
export const believable = (price, market) => !(price > 0) || !(market > 0) || (price >= market / 2 && price <= market * 3);

// "Checked 6 min ago" for the bot's posts, from the database's checked_at (2027-01-02b-restock-sync.sql)
export function checkedWords(at, now = Date.now(), pre = false) {
  const m = at ? Math.max(0, Math.round((now - new Date(at).getTime()) / 60000)) : NaN;
  const what = pre ? 'Open to pre-order' : 'In stock';
  return !Number.isFinite(m) ? (pre ? 'Was open to pre-order when found' : 'Was in stock when found') : m < 2 ? `${what}, checked just now` : m < 60 ? `${what} ${m} min ago` : `${what} ${Math.round(m / 60)} h ago`;
}

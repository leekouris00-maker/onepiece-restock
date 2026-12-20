// every live listing in the saved feed through the Deal Checker's verdict(), as an eBay link would be read
import fs from 'node:fs';
const [,, modPath, dataPath, feedPath] = process.argv;
const m = await import(modPath);
const data = JSON.parse(fs.readFileSync(dataPath, 'utf8'));
const feed = JSON.parse(fs.readFileSync(feedPath, 'utf8'));
const count = {}, why = {}, rec = { pick: 0, lang: 0, post: 0, ask: 0 };
let n = 0;
for (const x of feed.items) {
  if (x.gone) continue; n++;
  const country = { Japan: 'JP', USA: 'US', Australia: 'AU', 'Hong Kong': 'HK', Korea: 'KR', China: 'CN', Canada: 'CA', UK: 'GB' }[x.where] || (x.where ? 'XX' : 'AU');
  const aspects = x.lang_by === 'ebay' ? [{ name: 'Language', value: x.lang === 'ja' ? 'Japanese' : 'English' }] : [];
  const l = m.fromEbay({ id: String(x.id).split('|')[1], title: x.title, price: x.price, currency: 'AUD', post: x.post_guess ? null : x.post, country, aspects,
    seller: x.seller, sellerId: x.seller_id, offers: x.offers }, data.rules);
  let r;
  try { r = m.verdict(l, data, {}); } catch (e) { r = { v: 'error', why: String(e.message).slice(0, 40) }; }
  const judged = ['good', 'fair', 'over'].includes(r.v);
  count[judged ? 'verdict' : 'none'] = (count[judged ? 'verdict' : 'none'] || 0) + 1;
  if (!judged) { const k = r.v === 'nocard' ? 'nocard' : (r.why || 'other'); why[k] = (why[k] || 0) + 1;
    if (r.why === 'ambiguous' && (r.versions || []).length > 1) rec.pick++;
    if (r.askLang || r.why === 'language') rec.lang++;
    if (r.needPost) rec.post++;
    if (r.askingOnly) rec.ask++; }
}
console.log(JSON.stringify({ listings: n, ...count, why, recoverable_in_one_step: rec }));

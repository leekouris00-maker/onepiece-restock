// onemate.au on Cloudflare Workers (30 Dec 2026). The website's files are served as they are; this only adds what a
// plain file host can't do:
//   * every address the app knows answers 200, not "404 not found" (GitHub Pages can't), so Google keeps card pages;
//   * a shared link to a card or a set says which one: name, version and price, in Messages, Discord, Instagram…
//   * /sitemap.xml lists the sets and cards for Google.
// No card pictures in the previews: the art is Bandai's. The app itself, and what people see, is the same.
const DATA = 'https://img.onemate.au/data/';
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const shard = k => { let n = 0; for (const c of String(k)) n = (n * 31 + c.charCodeAt(0)) % 100; return String(n).padStart(2, '0'); };   // same sum in data_publish.py
const price = v => (v == null ? null : 'A$' + (v >= 1000 ? Math.round(v).toLocaleString('en-AU') : v.toFixed(2)));

async function names(k, get, ctx) {
  const r = await get(`${DATA}names/${shard(k)}.json`, { cf: { cacheTtl: 1800, cacheEverything: true } });
  return r.ok ? r.json() : {};
}
// what a link to this page should say, or null for "the same as the page's own file"
export async function about(path, get) {
  const m = /^\/(card|set)\/([^/]{1,60})\/?$/.exec(path);
  if (!m) return null;
  let id; try { id = decodeURIComponent(m[2]); } catch { return null; }
  const key = m[1] === 'set' ? 's:' + id.toUpperCase() : id, x = (await names(key, get))[key];
  if (!x) return null;
  if (m[1] === 'set') return { title: `${x[0]} · One Piece card prices`, text: `Every card in ${x[0]} with its price in A$${x[2] ? ` (${x[2]} cards)` : ''}. English and Japanese, updated daily.` };
  const [name, num, set, aud] = x, p = price(aud);
  return { title: `${name}${num ? ' ' + num : ''}${p ? ' · ' + p : ''}`, text: `${name}${num ? ' (' + num + ')' : ''}${set ? ' from ' + set : ''}. ${p ? 'Worth about ' + p + ' today. ' : ''}Price history, eBay sold prices and every version, in A$.` };
}
export function rewrite(html, url, a) {
  const t = esc(a.title.includes('OneMate') ? a.title : a.title + ' · OneMate'), d = esc(a.text), u = esc(url);
  const put = (h, re, to) => h.replace(re, () => to);                     // a function: "$" in a price is not a pattern
  let h = put(html, /<title>[^<]*<\/title>/, `<title>${t}</title>`);
  h = put(h, /<meta name="description" content="[^"]*">/, `<meta name="description" content="${d}">`);
  h = put(h, /<meta property="og:title" content="[^"]*">/, `<meta property="og:title" content="${t}">`);
  h = put(h, /<meta property="og:description" content="[^"]*">/, `<meta property="og:description" content="${d}">`);
  return put(h, /<meta property="og:url" content="[^"]*">/, `<meta property="og:url" content="${u}"><link rel="canonical" href="${u}">`);
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.hostname === 'www.onemate.au') return Response.redirect('https://onemate.au' + url.pathname + url.search, 301);
    if (url.pathname === '/sitemap.xml') {
      const r = await fetch(DATA + 'sitemap.xml', { cf: { cacheTtl: 21600, cacheEverything: true } });
      return new Response(r.body, { status: r.status, headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=21600' } });
    }
    // Cloudflare would send /privacy.html on to /privacy, which the app's offline helper takes for one of its own pages
    if (/^\/(privacy|terms)\.html$/.test(url.pathname)) return env.ASSETS.fetch(new Request(new URL(url.pathname.slice(0, -5), url), req));
    const page = await env.ASSETS.fetch(req);
    if (req.method !== 'GET' || !(page.headers.get('content-type') || '').includes('text/html')) return page;
    const a = await about(url.pathname, fetch).catch(() => null);
    if (!a) return page;
    const h = new Headers(page.headers); h.delete('content-length'); h.delete('etag');
    return new Response(rewrite(await page.text(), 'https://onemate.au' + url.pathname, a), { status: 200, headers: h });
  },
};

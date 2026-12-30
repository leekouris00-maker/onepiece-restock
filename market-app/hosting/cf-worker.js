// OneMate on Cloudflare (30 Dec 2026). The built site is the same one GitHub Pages serves. Cloudflare answers every file by
// itself, free; this runs only for an address with no file of that name, which is every page of the app:
//   /pro, /market …     that page's own file (its name and description for search and shared links)
//   /card/…, /set/…, /t/…   the app, answered as found (GitHub Pages says "404 not found" to Google for these)
//   a missing file      a plain 404, so an old code file is never answered with a page
const FILE = /\.[a-z0-9]{2,8}$/i;
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.hostname === 'www.onemate.au') { url.hostname = 'onemate.au'; return Response.redirect(url.href, 301); }
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Not allowed', { status: 405 });
    const file = p => env.ASSETS.fetch(new Request(new URL(p, url.origin), { method: request.method, headers: request.headers }));
    const path = url.pathname.replace(/\/+$/, '');
    if (path === '') return file('/index.html');
    if (FILE.test(path)) return new Response('Not found', { status: 404 });
    const own = await file(path + '.html');
    return own.status === 404 ? file('/index.html') : own;
  },
};

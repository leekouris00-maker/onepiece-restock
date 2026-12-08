// OneMate: lets the home-screen app open without signal.
// Pages: the saved copy straight away (no waiting on the network to open), with a fresh copy saved behind it for next time;
// network first only for the reload onto a new version (?v=…, from src/update.js) or when nothing is saved yet.
// Built files (names change every build): saved copy first.
// Prices, your collection and TCGplayer card pictures come from other sites and are not touched here (your own photos are, below).
const CACHE = 'opm-v1';   // change to clear every phone's saved copy
const PHOTOS = 'opm-photos-v1';
// Every screen's code file of this build (filled in by build-web.sh). Saved as soon as this version installs, so the
// first tap on any screen opens it straight away instead of downloading its code first.
const PRECACHE = ["_expo/static/js/web/[id]-05499a813d971f1da2d555aca438ebf2.js", "_expo/static/js/web/[id]-0eaac96b5afc4e79bac24d37b1c52923.js", "_expo/static/js/web/[id]-229cd4cc3e3d3586f8d8d66d56bb3a77.js", "_expo/static/js/web/[id]-347c9b52669c70d740cbdefd0efddba5.js", "_expo/static/js/web/[id]-7e80ee98288760a7adcbba700be2ce00.js", "_expo/static/js/web/[id]-c2a4184341fd5d4d0b523b883be7b028.js", "_expo/static/js/web/[id]-d4d2ffd5bce8da22903e1bc6b9bd2e29.js", "_expo/static/js/web/[id]-f4683182400c6085817c869c1db96131.js", "_expo/static/js/web/[k]-786c8b869f4be34cf8a1b16e6713bc89.js", "_expo/static/js/web/[row]-703992cc174ddce45c9f45fed64ee51c.js", "_expo/static/js/web/__common-9b18b9c9cdb9ba384f84520fd4b6673b.js", "_expo/static/js/web/__expo-metro-runtime-8c088df87a31e4e6accd81c554ec290d.js", "_expo/static/js/web/_layout-010013189f30f1996948b1db152075a6.js", "_expo/static/js/web/_layout-9a2196b32084f4c2e56a8b51f0395a98.js", "_expo/static/js/web/about-9080e05bbe26d80ae1f48e822f097ca8.js", "_expo/static/js/web/account-77cb6db4c96d245eca520af0af956667.js", "_expo/static/js/web/addcard-1117f83b8afe2bb32165c85519fb023d.js", "_expo/static/js/web/binders-c05649d779aa8b5cc8084127db7cfc10.js", "_expo/static/js/web/binderscan-a3b4d0b11bda61af1c6ac05144c94a8d.js", "_expo/static/js/web/deals-d53e8a47bc4e3d1df035bb9e93ba3c3f.js", "_expo/static/js/web/deck-1c281f820ff9fa71edabd086d61d9fb8.js", "_expo/static/js/web/decks-26c40e23ce8bfe62cb3c89d3def346d4.js", "_expo/static/js/web/earn-914fbdf8a78aee865a4bce981e0f5dfd.js", "_expo/static/js/web/entry-fa5aa33dbdccf312efbe7db8429fc245.js", "_expo/static/js/web/help-9bbd551e218df2e80a9f92ffc2ee4e5d.js", "_expo/static/js/web/import-b3957bcb2b83d628c26d30e481c7c62b.js", "_expo/static/js/web/index-cb6b6a877425ea09d380e4eb7956a018.js", "_expo/static/js/web/market-4a9a5ceec782b8bea0de1eef5fa85ab5.js", "_expo/static/js/web/meta-a7413ffb71c9901dc5667cef5b23c042.js", "_expo/static/js/web/movers-ba05e8a3f2aee94088cb4ea89e7f5636.js", "_expo/static/js/web/mydecks-82c7d6f1a468b88dd2dc40dc15b06590.js", "_expo/static/js/web/pick-20720ab8471f1952877e09beef478149.js", "_expo/static/js/web/pnl-d9b20e811f5a03194d953b2a7331ad21.js", "_expo/static/js/web/portfolio-a55ecb2fd5c27f0a87b44cbe661fb5a7.js", "_expo/static/js/web/poster-7d580e3016cf0e47932fc1b4bd186496.js", "_expo/static/js/web/pro-289bcbf499696a2fc5e54f71addc3ed9.js", "_expo/static/js/web/promos-233775d256f8b41f4bd069f1c9a87954.js", "_expo/static/js/web/reset-4159da734c8cb66382ac31cebc75b674.js", "_expo/static/js/web/rewards-5e2072c1f7d67f835595bca18f36401b.js", "_expo/static/js/web/sales-26f685cd304f95d6b14ef14b91305e94.js", "_expo/static/js/web/scan-2e6d1092c1ce4f30acad0e9bcb9d80bb.js", "_expo/static/js/web/search-61d15724630655220e038b65843d96a1.js", "_expo/static/js/web/sell-6fc71d91179815e4b12625997fe26069.js", "_expo/static/js/web/selling-ab23c8d01d38d99b5d87d900b2f8b4a9.js", "_expo/static/js/web/sets-033fcf89ac2342cf0e4add1b6a45f434.js", "_expo/static/js/web/settings-d4ed9761dec206068fba2494bb75f230.js", "_expo/static/js/web/shop-df953c66da65a87436c03064274abd5a.js", "_expo/static/js/web/signup-b2adb15ad437e23e141b37e2f6117429.js", "_expo/static/js/web/spin-6012fd0dbc200a178c86d71fe4762fbe.js", "_expo/static/js/web/stats-68e26114282799c84917d833ae75e998.js", "_expo/static/js/web/store-6ba61a8ad84d299257e2841729bf9bf9.js", "_expo/static/js/web/tools-f9f5a1ef9a69953bf5417c11bb515c83.js", "_expo/static/js/web/trade-b74f2d53f7dc83bcb31b6088a8563366.js", "_expo/static/js/web/tradeqr-9d02c84fa617b26ac42de437280673b1.js", "_expo/static/js/web/traders-d4b8cc9d605c81fba3ba12554a4f1ec0.js", "_expo/static/js/web/trades-5798330d3c8db3c06aa203480290d8cc.js", "_expo/static/js/web/watchlist-7f9a725cf5100c85ee2ad3a153989293.js"];
const BUILT = '/_expo/static/js/web/';
self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil((async () => {
    const c = await caches.open(CACHE), base = self.registration.scope;
    await Promise.all(PRECACHE.map(async p => {
      const url = new URL(p, base).href;
      if (await c.match(url)) return;
      try { const res = await fetch(url); if (res.ok) await c.put(url, res); } catch {}   // missed: fetched when first needed, as before
    }));
  })());
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE && k !== PHOTOS) await caches.delete(k);
    await self.clients.claim();
    // code files of older builds are never asked for again: drop them so the saved copy doesn't grow with every update
    if (PRECACHE.length) {
      const c = await caches.open(CACHE), base = self.registration.scope, keep = new Set(PRECACHE.map(p => new URL(p, base).href));
      for (const r of await c.keys()) if (new URL(r.url).pathname.includes(BUILT) && !keep.has(r.url)) await c.delete(r);
    }
  })());
});
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  // Your own photos (database storage, opened with a signed link): each file name is new per photo and never changes,
  // so keep the first download and reuse it, whatever the link's token is. Works offline too.
  if (r.method === 'GET' && u.hostname.endsWith('.supabase.co') && u.pathname.includes('/storage/v1/object/sign/photos/')) {
    e.respondWith((async () => {
      const c = await caches.open(PHOTOS), key = u.origin + u.pathname;
      const hit = await c.match(key);
      if (hit) return hit;
      const res = await fetch(r.url, { mode: 'cors', credentials: 'omit' }).catch(() => null);
      if (res && res.ok) { c.put(key, res.clone()); return res; }
      return res || fetch(r);
    })());
    return;
  }
  if (r.method !== 'GET' || u.origin !== self.location.origin || !u.pathname.startsWith(new URL(self.registration.scope).pathname)) return;
  if (u.searchParams.has('check')) return;                       // the app's own "is there a newer version?" check
  const isPage = r.mode === 'navigate' || r.destination === 'document';
  if (isPage) {
    const key = new URL(self.registration.scope).href;
    const fresh = fetch(r).then(async res => {
      if (res.ok) { const c = await caches.open(CACHE); await c.put(key, res.clone()); }
      return res;
    });
    e.respondWith((async () => {
      const saved = u.searchParams.has('v') ? null : await (await caches.open(CACHE)).match(key);
      if (saved) { e.waitUntil(fresh.catch(() => {})); return saved; }
      try { return await fresh; } catch { return (await (await caches.open(CACHE)).match(key)) || Response.error(); }
    })());
    return;
  }
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const hit = await c.match(r);
    if (hit) return hit;
    const res = await fetch(r);
    if (res.ok && (u.pathname.includes('/_expo/') || u.pathname.includes('/assets/') || u.pathname.includes('/ocr/') || /\.(png|json|ttf|woff2?)$/.test(u.pathname))) c.put(r, res.clone());
    return res;
  })());
});

// Price-alert notifications (sent by push_alerts.py on GitHub each morning)
self.addEventListener('push', e => {
  let m = {};
  try { m = e.data ? e.data.json() : {}; } catch { m = { title: 'OneMate', body: e.data ? e.data.text() : '' }; }
  const base = new URL(self.registration.scope).href;
  e.waitUntil(self.registration.showNotification(m.title || 'OneMate', {
    body: m.body || '', icon: base + 'apple-touch-icon.png', badge: base + 'apple-touch-icon.png', tag: m.tag, data: { url: m.url || base },
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || self.registration.scope;
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) if ('focus' in c) { await c.focus(); if ('navigate' in c) return c.navigate(url); return; }
    return self.clients.openWindow(url);
  })());
});

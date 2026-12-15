// OneMate: lets the home-screen app open without signal.
// Pages: the saved copy straight away (no waiting on the network to open), with a fresh copy saved behind it for next time;
// network first only for the reload onto a new version (?v=…, from src/update.js) or when nothing is saved yet.
// Built files (names change every build): saved copy first.
// Prices, your collection and TCGplayer card pictures come from other sites and are not touched here (your own photos are, below).
const CACHE = 'opm-v1';   // change to clear every phone's saved copy
const PHOTOS = 'opm-photos-v1';
// Every screen's code file of this build (filled in by build-web.sh). Saved as soon as this version installs, so the
// first tap on any screen opens it straight away instead of downloading its code first.
const PRECACHE = ["_expo/static/js/web/[id]-08c10945dd24963b57e925364abd8b6b.js", "_expo/static/js/web/[id]-27c7d9f5d97e20e6b2a4c00ba4cd34b5.js", "_expo/static/js/web/[id]-8340060a8b91a64822f206bf729e46ac.js", "_expo/static/js/web/[id]-8965bcad95c7c037c09773a055d724d5.js", "_expo/static/js/web/[id]-8d47be0c558a63a77e3e762cac89661a.js", "_expo/static/js/web/[id]-9a1e9d34088cedf383a49693972dac8f.js", "_expo/static/js/web/[id]-aedf1d7a8a1eb6e5a791ec3b66cdbb05.js", "_expo/static/js/web/[id]-f95b604e0508e1bbb7118d562fb1ba8b.js", "_expo/static/js/web/[k]-c0018c7f514f222293c0b49e871b6139.js", "_expo/static/js/web/[row]-30e2e31163164dc7bfe8181cabc8002b.js", "_expo/static/js/web/__common-4c07c0dd5e0518a7279a6564436033f1.js", "_expo/static/js/web/__expo-metro-runtime-8c088df87a31e4e6accd81c554ec290d.js", "_expo/static/js/web/_layout-1654f2e34dfa86d31cc2808a572377df.js", "_expo/static/js/web/_layout-ee49f2a19305b2048c92607de61ac455.js", "_expo/static/js/web/about-c8abbe69b87ead5724a949315f91d315.js", "_expo/static/js/web/account-1c53c86e2a580831b11ceebfa43a5176.js", "_expo/static/js/web/addcard-57f8653552c3f0edac11f8ce5a0efa9f.js", "_expo/static/js/web/binders-9f9063d31e7d5fc2b13f0a72a2697f1a.js", "_expo/static/js/web/binderscan-1bd23935c755124e3b3751b43f4cd721.js", "_expo/static/js/web/deals-b56a1b4b9baefe5da9f4e1e3ac8bcbc7.js", "_expo/static/js/web/deck-b1f079d4b401b3443ff4c4a10924cc04.js", "_expo/static/js/web/decks-7226e7aa910e58d750f5eddd8828e2da.js", "_expo/static/js/web/earn-05595376666a918837396bfe8eed360a.js", "_expo/static/js/web/entry-68b182f3dd99ff166188034f7551c6d4.js", "_expo/static/js/web/help-472ce96fed5c9630306f1e02eec88ade.js", "_expo/static/js/web/import-1d8709443f2123d7c24f71980c69a168.js", "_expo/static/js/web/index-ee8f6fe40931bb2e73826f112e9358e9.js", "_expo/static/js/web/market-623b697d0749be2986156d57670635ff.js", "_expo/static/js/web/meta-cd48161ee283bda4f2fb8b837adf0a31.js", "_expo/static/js/web/movers-81b9d3166913ef6211e5c92d99d1cbb7.js", "_expo/static/js/web/mydecks-3df8019322c03bbe775855a465a7c9f3.js", "_expo/static/js/web/pick-39a790e755b2f3866cc362f85eb0a58f.js", "_expo/static/js/web/pnl-f371208d3bb0a8fcd20ac92e29ef4147.js", "_expo/static/js/web/portfolio-dfbad21e479f7f4636dd4f0d49be6887.js", "_expo/static/js/web/poster-8bff81177f8b7dee77538cde615a678c.js", "_expo/static/js/web/pro-2221891e667a9724c8e28c4d13085330.js", "_expo/static/js/web/promos-85dded7e9dfc01fa90fc887a3795e570.js", "_expo/static/js/web/report-3324e8c0dc277192250a97d5dd3fb85c.js", "_expo/static/js/web/reset-2667db3a4ae5290ce7c47658ec5a56f3.js", "_expo/static/js/web/rewards-bdeb2e22ec75d4f1931bdc74359e5bbe.js", "_expo/static/js/web/sales-c8a1c9acc9db2b69409c9674636367c4.js", "_expo/static/js/web/scan-30aaf251d124b85677e960ad8a612ab0.js", "_expo/static/js/web/search-4104f76dba22b67555903aa1c66563f4.js", "_expo/static/js/web/sell-1702ca0b3fc4dde23622d2119d80ddf8.js", "_expo/static/js/web/selling-958041be6d667b6915f2e4009e92bbfa.js", "_expo/static/js/web/sets-a7bf8156abaa417090ed6253e2697285.js", "_expo/static/js/web/settings-9070ac1cc76fdb787c7716760e66d58a.js", "_expo/static/js/web/shop-b2891b19a02d453c7bb5d15cfc650fa8.js", "_expo/static/js/web/signup-360222ffbfca65feff5331d8c847f06f.js", "_expo/static/js/web/spin-4ca1799d463ac21f82ce17a56bed2d96.js", "_expo/static/js/web/sponsors-2afe8d9ec7e7156f8009ad0781c6fd11.js", "_expo/static/js/web/stats-6738fdbbd2fb20e7828c43412872ec3c.js", "_expo/static/js/web/store-7bf336f94f9f9ccbc574d23403b7892d.js", "_expo/static/js/web/tools-4724939974480c9f1db52e0ca3491134.js", "_expo/static/js/web/trade-3115defcf0875746411365e99cbe173e.js", "_expo/static/js/web/tradeqr-463fbff7bf8f564ae2ac89fb0ffd5a52.js", "_expo/static/js/web/traders-fc37d5ad7fb028935332f89f916bb978.js", "_expo/static/js/web/trades-8e0bfe42191f4eb805b774b8a17cfd8c.js", "_expo/static/js/web/watchlist-4270229abb1c0dde441d54d586b8dcd1.js"];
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

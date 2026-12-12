// OneMate: lets the home-screen app open without signal.
// Pages: the saved copy straight away (no waiting on the network to open), with a fresh copy saved behind it for next time;
// network first only for the reload onto a new version (?v=…, from src/update.js) or when nothing is saved yet.
// Built files (names change every build): saved copy first.
// Prices, your collection and TCGplayer card pictures come from other sites and are not touched here (your own photos are, below).
const CACHE = 'opm-v1';   // change to clear every phone's saved copy
const PHOTOS = 'opm-photos-v1';
// Every screen's code file of this build (filled in by build-web.sh). Saved as soon as this version installs, so the
// first tap on any screen opens it straight away instead of downloading its code first.
const PRECACHE = ["_expo/static/js/web/[id]-0330afd342e9386b0d710facde1b397d.js", "_expo/static/js/web/[id]-09cffcde5205327def870045fff778b0.js", "_expo/static/js/web/[id]-131eefbd6ca87ddb78c11bb43ad69d3e.js", "_expo/static/js/web/[id]-67df656c488aaf6462d6f1df36a843d2.js", "_expo/static/js/web/[id]-a5ab435cf50ee00e78299c65b5cd0e18.js", "_expo/static/js/web/[id]-aef426f8f1bb88b1944a3addfe9d786e.js", "_expo/static/js/web/[id]-bee8474c46000d9e4cd65167f1533fa3.js", "_expo/static/js/web/[id]-ead4757db9b2dc43e7f3ae559a364bd2.js", "_expo/static/js/web/[k]-cd6bc71e35b63597cf2fa4dcbb765705.js", "_expo/static/js/web/[row]-a8872047da1c8e724e61171695b5a7d1.js", "_expo/static/js/web/__common-2fd9ad296dfc7709108e4f2680dd900a.js", "_expo/static/js/web/__expo-metro-runtime-8c088df87a31e4e6accd81c554ec290d.js", "_expo/static/js/web/_layout-2b8dc8df9caef2830c7d0acc899031cb.js", "_expo/static/js/web/_layout-ee49f2a19305b2048c92607de61ac455.js", "_expo/static/js/web/about-03ece21c3f1d05017f2d15ef87572345.js", "_expo/static/js/web/account-1c53c86e2a580831b11ceebfa43a5176.js", "_expo/static/js/web/addcard-57f8653552c3f0edac11f8ce5a0efa9f.js", "_expo/static/js/web/binders-96f68b96c8722ac1c9db81347ab2582f.js", "_expo/static/js/web/binderscan-9b8e3dced18384f6ebbdd17886c12eee.js", "_expo/static/js/web/deals-b56a1b4b9baefe5da9f4e1e3ac8bcbc7.js", "_expo/static/js/web/deck-f168d83381accc75716b006d9ebec8c2.js", "_expo/static/js/web/decks-7226e7aa910e58d750f5eddd8828e2da.js", "_expo/static/js/web/earn-ba75842ef8559b2abf0f73691054c9cf.js", "_expo/static/js/web/entry-9590951a7939601126713dfcf9103366.js", "_expo/static/js/web/help-30ce9bc0f8f165983523cd70a523e964.js", "_expo/static/js/web/import-8b5452dcf38dab09a466ad53578920f1.js", "_expo/static/js/web/index-4341f9f51e5107cc27313be7538f19f7.js", "_expo/static/js/web/market-ede83f74db17b690980f98d756ea15ae.js", "_expo/static/js/web/meta-cd48161ee283bda4f2fb8b837adf0a31.js", "_expo/static/js/web/movers-826a34ba5d2f8d31bed88020c04813ca.js", "_expo/static/js/web/mydecks-28bf7902ed6d672edda36147b42955e5.js", "_expo/static/js/web/pick-bb4bd07ecdd1743a1f329c3f0967c43d.js", "_expo/static/js/web/pnl-f371208d3bb0a8fcd20ac92e29ef4147.js", "_expo/static/js/web/portfolio-a348a000438c49bce9cfe1666aab2821.js", "_expo/static/js/web/poster-f0f79217d3602feea9a2713d10a6966a.js", "_expo/static/js/web/pro-63d25686acf8353d5174247117855959.js", "_expo/static/js/web/promos-85dded7e9dfc01fa90fc887a3795e570.js", "_expo/static/js/web/report-3324e8c0dc277192250a97d5dd3fb85c.js", "_expo/static/js/web/reset-77ae845512574c4334e89bc40ee579bb.js", "_expo/static/js/web/rewards-0c3d33878c67de0853b265a91b9f3a06.js", "_expo/static/js/web/sales-9210c6710ea37df1dcc8d00a9e77313c.js", "_expo/static/js/web/scan-45d6e732442b1195b4db5db46fc12f14.js", "_expo/static/js/web/search-ac4a8ac11371e19a996091a5ec8068aa.js", "_expo/static/js/web/sell-caa557205ae799730ec4c97a15936480.js", "_expo/static/js/web/selling-958041be6d667b6915f2e4009e92bbfa.js", "_expo/static/js/web/sets-955a761518abdf5a66cd29ceaa1b59e6.js", "_expo/static/js/web/settings-7ff0b27afc0ad391582ccaeb798f1490.js", "_expo/static/js/web/shop-47545de25ffeb54725720b7329593082.js", "_expo/static/js/web/signup-7afbfda351a352f9d4d8708447d3b54c.js", "_expo/static/js/web/spin-4ca1799d463ac21f82ce17a56bed2d96.js", "_expo/static/js/web/sponsors-ec8078f1348f5b52e6f917a644253845.js", "_expo/static/js/web/stats-6738fdbbd2fb20e7828c43412872ec3c.js", "_expo/static/js/web/store-7bf336f94f9f9ccbc574d23403b7892d.js", "_expo/static/js/web/tools-4724939974480c9f1db52e0ca3491134.js", "_expo/static/js/web/trade-b8ae1c016cec56004545505c0dbfbc8e.js", "_expo/static/js/web/tradeqr-cf93906ed6db9375b3cafffd4a16c123.js", "_expo/static/js/web/traders-61fa1145274257482896303fc6ccf1e6.js", "_expo/static/js/web/trades-a2b83ac747a5cb97ad2bb77da88b2c53.js", "_expo/static/js/web/watchlist-9f65e4c1361ea2f963f0e68cd9ef197b.js"];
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

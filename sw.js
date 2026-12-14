// OneMate: lets the home-screen app open without signal.
// Pages: the saved copy straight away (no waiting on the network to open), with a fresh copy saved behind it for next time;
// network first only for the reload onto a new version (?v=…, from src/update.js) or when nothing is saved yet.
// Built files (names change every build): saved copy first.
// Prices, your collection and TCGplayer card pictures come from other sites and are not touched here (your own photos are, below).
const CACHE = 'opm-v1';   // change to clear every phone's saved copy
const PHOTOS = 'opm-photos-v1';
// Every screen's code file of this build (filled in by build-web.sh). Saved as soon as this version installs, so the
// first tap on any screen opens it straight away instead of downloading its code first.
const PRECACHE = ["_expo/static/js/web/[id]-0f89eb7fd09c76ba97e6d0488c7501a4.js", "_expo/static/js/web/[id]-27c7d9f5d97e20e6b2a4c00ba4cd34b5.js", "_expo/static/js/web/[id]-4388401c91f18051bb2438d9a089e84c.js", "_expo/static/js/web/[id]-459f50215336d420e67927fa94161583.js", "_expo/static/js/web/[id]-543d679f76067199ea65e06231e46fd9.js", "_expo/static/js/web/[id]-8340060a8b91a64822f206bf729e46ac.js", "_expo/static/js/web/[id]-f0363465db4d25fce197bdfd08f2b6ea.js", "_expo/static/js/web/[id]-f0d2fcd2be52279954410bdf15b51947.js", "_expo/static/js/web/[k]-1bb1053aa7cab6b78077a390b7192c0c.js", "_expo/static/js/web/[row]-30e2e31163164dc7bfe8181cabc8002b.js", "_expo/static/js/web/__common-667675af0c5866d89b043d2d0ceb9bcb.js", "_expo/static/js/web/__expo-metro-runtime-8c088df87a31e4e6accd81c554ec290d.js", "_expo/static/js/web/_layout-84948af65a3c64fc6a1fa8bf63c01fa8.js", "_expo/static/js/web/_layout-ee49f2a19305b2048c92607de61ac455.js", "_expo/static/js/web/about-251395161591dae11cbeb8e62533574d.js", "_expo/static/js/web/account-1c53c86e2a580831b11ceebfa43a5176.js", "_expo/static/js/web/addcard-57f8653552c3f0edac11f8ce5a0efa9f.js", "_expo/static/js/web/binders-80d70bc280b5e9cd311940723fd165b3.js", "_expo/static/js/web/binderscan-588587255c69fe8a4f82f7b7694b39b1.js", "_expo/static/js/web/deals-b56a1b4b9baefe5da9f4e1e3ac8bcbc7.js", "_expo/static/js/web/deck-0d488f63fd7f20ccb82fd4fb39d0f848.js", "_expo/static/js/web/decks-7226e7aa910e58d750f5eddd8828e2da.js", "_expo/static/js/web/earn-e05138c108292b2d59795a3045be9b06.js", "_expo/static/js/web/entry-84a6d21d3bae21e2daddd8696ce0b0ed.js", "_expo/static/js/web/help-39a44c2ebade2270d568f37c5a79bf60.js", "_expo/static/js/web/import-1d8709443f2123d7c24f71980c69a168.js", "_expo/static/js/web/index-e0ab6f5b60210897270fa5ae31eb7b10.js", "_expo/static/js/web/market-0acd6e6b7acb26f433477db34569cf51.js", "_expo/static/js/web/meta-cd48161ee283bda4f2fb8b837adf0a31.js", "_expo/static/js/web/movers-81b9d3166913ef6211e5c92d99d1cbb7.js", "_expo/static/js/web/mydecks-a8f6d0331728714808e3339a621f5f47.js", "_expo/static/js/web/pick-489a135d0d47f634d5858876dfaf271a.js", "_expo/static/js/web/pnl-f371208d3bb0a8fcd20ac92e29ef4147.js", "_expo/static/js/web/portfolio-129b3df9b640e6e534e14ebeabb9e97d.js", "_expo/static/js/web/poster-51ee3a0374e52ea1b1c454bf513f57bf.js", "_expo/static/js/web/pro-5f627c4bf49505d63198707738c011fa.js", "_expo/static/js/web/promos-85dded7e9dfc01fa90fc887a3795e570.js", "_expo/static/js/web/report-3324e8c0dc277192250a97d5dd3fb85c.js", "_expo/static/js/web/reset-fb95cc130c58872739bfbe777aef5eb2.js", "_expo/static/js/web/rewards-2374155eb35893a2b86596eb840ec5a5.js", "_expo/static/js/web/sales-c8a1c9acc9db2b69409c9674636367c4.js", "_expo/static/js/web/scan-3fa3affaf7c8d2073e93fddee2a3dc23.js", "_expo/static/js/web/search-4104f76dba22b67555903aa1c66563f4.js", "_expo/static/js/web/sell-1702ca0b3fc4dde23622d2119d80ddf8.js", "_expo/static/js/web/selling-958041be6d667b6915f2e4009e92bbfa.js", "_expo/static/js/web/sets-8e4bc80bf34df5132cd67714e14a006e.js", "_expo/static/js/web/settings-0e5670ab061ee18255192482abbac4f9.js", "_expo/static/js/web/shop-1c0c60c31c709ac349c1b3067cbc05b3.js", "_expo/static/js/web/signup-641773b23b7a429e16f1e5b9bf495440.js", "_expo/static/js/web/spin-4ca1799d463ac21f82ce17a56bed2d96.js", "_expo/static/js/web/sponsors-fd160f76e276b48d35aaa9cf2677e000.js", "_expo/static/js/web/stats-6738fdbbd2fb20e7828c43412872ec3c.js", "_expo/static/js/web/store-7bf336f94f9f9ccbc574d23403b7892d.js", "_expo/static/js/web/tools-4724939974480c9f1db52e0ca3491134.js", "_expo/static/js/web/trade-77433c96e9aa8c468879d97de2e3fa19.js", "_expo/static/js/web/tradeqr-9aed5f15e1fc387af49d1bef3a7c0aea.js", "_expo/static/js/web/traders-fc37d5ad7fb028935332f89f916bb978.js", "_expo/static/js/web/trades-8e0bfe42191f4eb805b774b8a17cfd8c.js", "_expo/static/js/web/watchlist-4270229abb1c0dde441d54d586b8dcd1.js"];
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

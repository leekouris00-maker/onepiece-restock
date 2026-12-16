// OneMate: lets the home-screen app open without signal.
// Pages: the saved copy straight away (no waiting on the network to open), with a fresh copy saved behind it for next time;
// network first only for the reload onto a new version (?v=…, from src/update.js) or when nothing is saved yet.
// Built files (names change every build): saved copy first.
// Prices, your collection and TCGplayer card pictures come from other sites and are not touched here (your own photos are, below).
const CACHE = 'opm-v1';   // change to clear every phone's saved copy
const PHOTOS = 'opm-photos-v1';
// Every screen's code file of this build (filled in by build-web.sh). Saved as soon as this version installs, so the
// first tap on any screen opens it straight away instead of downloading its code first.
const PRECACHE = ["_expo/static/js/web/[id]-672bb35d598256b8ec3d6db2be875cfa.js", "_expo/static/js/web/[id]-6c8740e28f58f8326b1b5f8480e8af31.js", "_expo/static/js/web/[id]-6cd6dcf798483fa2010004a08d84cd9d.js", "_expo/static/js/web/[id]-7beedbc72314f2865951cb9027e775c5.js", "_expo/static/js/web/[id]-c3b45aa0f5ec9565be606c9d1419877d.js", "_expo/static/js/web/[id]-d1ff7ecbf1676937a49857dd44e63bef.js", "_expo/static/js/web/[id]-db71805d4a958e384c7cb3a7607f38ee.js", "_expo/static/js/web/[id]-eddc473afb7e8efc91ff13b4569e4af6.js", "_expo/static/js/web/[k]-5ed2d88c5a80d3b7fb9c24a245bd35f4.js", "_expo/static/js/web/[row]-b40598a808e495422ba1fc7f982736e2.js", "_expo/static/js/web/__common-6dc0571355a93e9caed5d4c4607dde77.js", "_expo/static/js/web/__expo-metro-runtime-8c088df87a31e4e6accd81c554ec290d.js", "_expo/static/js/web/_layout-e414b4ae76fd2316c16fe521bfeaac0d.js", "_expo/static/js/web/_layout-f9935d68e6f4eb45b82e3c50eb63a79c.js", "_expo/static/js/web/about-89bcd44362d01700e1f774870402301c.js", "_expo/static/js/web/account-b1aa81634e66313e8a586ada1dc1b74a.js", "_expo/static/js/web/addcard-ba600478240ab791a8e14bc56158ccbd.js", "_expo/static/js/web/binders-5f3efa5aa618962e163a2bedd60424e8.js", "_expo/static/js/web/binderscan-d02af4be42f1fd278ff0cd47f799dad4.js", "_expo/static/js/web/check-4b1ac3e3239eb3a13fb0b9d6d33a2464.js", "_expo/static/js/web/deals-4279f03fa944070a67baf88fd6e396fd.js", "_expo/static/js/web/deck-97c736ed947b8abaf20f889f08ef578d.js", "_expo/static/js/web/decks-d524fece783896a62c11970312139d11.js", "_expo/static/js/web/earn-9e76259ed5d195a16ed8394083926f8b.js", "_expo/static/js/web/entry-6defc6dd1d57c17a773608312aaafb8f.js", "_expo/static/js/web/fx-8b4afe7d963bb4c533ef3da0ba3914a5.js", "_expo/static/js/web/help-35628621d8b8da39b85f97e1096657bd.js", "_expo/static/js/web/history-bf05d8ec3947e423767a48ab2279c2b4.js", "_expo/static/js/web/import-7f6ca3502a9861100416e1f409800d2d.js", "_expo/static/js/web/index-136e536e4b7fe72d4f815df9528be728.js", "_expo/static/js/web/market-8941491edfe2713997f670314e043779.js", "_expo/static/js/web/meta-9d614ed690e29bd922472881a48adc76.js", "_expo/static/js/web/movers-c85df43378719e765da36a51078183b7.js", "_expo/static/js/web/mydecks-bb1a76003ce0a6e16e5b8c1bca25bf59.js", "_expo/static/js/web/pick-1cd51b15c29b9d0d4936eb77342b4215.js", "_expo/static/js/web/pnl-42599559830d4bb628f55986b4fa7aef.js", "_expo/static/js/web/portfolio-de46e2e6be1edb095bd4714d1743b233.js", "_expo/static/js/web/poster-b3756500d6e0745b28cf55a1a7c8574e.js", "_expo/static/js/web/pro-1925d63b591dbb97754f31008c737b35.js", "_expo/static/js/web/promos-24a209083c4a75d7830f4719c2e12522.js", "_expo/static/js/web/report-6b2046522eb942e982dd515b44cb8407.js", "_expo/static/js/web/reset-78540c960bdaf0acea3408f2d02d8a13.js", "_expo/static/js/web/rewards-4a89cf24fad5a7b04b70d310d3545e0a.js", "_expo/static/js/web/sales-a8c990cdf64d4b514059532f536ae504.js", "_expo/static/js/web/scan-3e8ce145ad54876a1b68476a02c1b07f.js", "_expo/static/js/web/search-95f4e8925f0c57ec837e1a2a2d5c527c.js", "_expo/static/js/web/sell-9053fa2d5e69ceb24f8ff7e452436c4e.js", "_expo/static/js/web/selling-961082045a50113d5142157aed08c5a8.js", "_expo/static/js/web/sets-232a3679852d1fc6d6ee441263ed2d57.js", "_expo/static/js/web/settings-57cfec0b314242bf92536c4178da1ec5.js", "_expo/static/js/web/shop-3d481647c7da82329db5fa993c2217bf.js", "_expo/static/js/web/signup-1c4499655840d711d7aeda699a160094.js", "_expo/static/js/web/spin-6ab4a1ffdcefa7f76451e2ed141690ed.js", "_expo/static/js/web/sponsors-003b66110860d574f938094e17485c63.js", "_expo/static/js/web/stats-e610745932d613e933f9e4f2c3d3aae8.js", "_expo/static/js/web/store-eaa63315fca3b7d2f6d21bc4899bdf47.js", "_expo/static/js/web/tools-ad91816b1c2b2c6c54253c800e07c078.js", "_expo/static/js/web/trade-73e063ef3ac6b5537a6fa2268d306bbe.js", "_expo/static/js/web/tradeqr-1c237cdbb9cd6537b5ba7cda9e3bcb01.js", "_expo/static/js/web/traders-088e54198b0dc510315fa56e45736b28.js", "_expo/static/js/web/trades-1ca6231b2b958ba29b061cdcf2339162.js", "_expo/static/js/web/watchlist-cc1ef942446c3919a5ec154da17b474b.js"];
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

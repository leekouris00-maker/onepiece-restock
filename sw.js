// OneMate: lets the home-screen app open without signal.
// Pages: the saved copy straight away (no waiting on the network to open), with a fresh copy saved behind it for next time;
// network first only for the reload onto a new version (?v=…, from src/update.js) or when nothing is saved yet.
// Built files (names change every build): saved copy first.
// Prices, your collection and TCGplayer card pictures come from other sites and are not touched here (your own photos are, below).
const CACHE = 'opm-v1';   // change to clear every phone's saved copy
const PHOTOS = 'opm-photos-v1';
// Every screen's code file of this build (filled in by build-web.sh). Saved as soon as this version installs, so the
// first tap on any screen opens it straight away instead of downloading its code first.
const PRECACHE = ["_expo/static/js/web/[id]-4b457cefaf3b7f9dca89279bb51d255a.js", "_expo/static/js/web/[id]-6c8740e28f58f8326b1b5f8480e8af31.js", "_expo/static/js/web/[id]-8dcbabac8f9aad1af201c1c6d01b7ef8.js", "_expo/static/js/web/[id]-cbc5d36fdc327613ab75d676695dfe40.js", "_expo/static/js/web/[id]-d688397af7e00deed0e222f2da2ec3a2.js", "_expo/static/js/web/[id]-db71805d4a958e384c7cb3a7607f38ee.js", "_expo/static/js/web/[id]-e4d6392eb9541c06a2db0728ab7fe7d8.js", "_expo/static/js/web/[id]-eddc473afb7e8efc91ff13b4569e4af6.js", "_expo/static/js/web/[k]-7c357035731fd9b17d56238a71d27694.js", "_expo/static/js/web/[row]-b40598a808e495422ba1fc7f982736e2.js", "_expo/static/js/web/__common-99af0e02be25f95e5f14b164808af55d.js", "_expo/static/js/web/__expo-metro-runtime-8c088df87a31e4e6accd81c554ec290d.js", "_expo/static/js/web/_layout-1b912707b0757be94cc046af6dd1501d.js", "_expo/static/js/web/_layout-e414b4ae76fd2316c16fe521bfeaac0d.js", "_expo/static/js/web/about-89bcd44362d01700e1f774870402301c.js", "_expo/static/js/web/account-b1aa81634e66313e8a586ada1dc1b74a.js", "_expo/static/js/web/addcard-ba600478240ab791a8e14bc56158ccbd.js", "_expo/static/js/web/binders-e806d96f9f4e315139479b5b56555c3f.js", "_expo/static/js/web/binderscan-d02af4be42f1fd278ff0cd47f799dad4.js", "_expo/static/js/web/check-fce65eb5292878530d5400f5448ed203.js", "_expo/static/js/web/deals-4279f03fa944070a67baf88fd6e396fd.js", "_expo/static/js/web/deck-66705d9c25067930e19faa0ea5f0a45d.js", "_expo/static/js/web/decks-d524fece783896a62c11970312139d11.js", "_expo/static/js/web/earn-9e76259ed5d195a16ed8394083926f8b.js", "_expo/static/js/web/entry-22bfaf7dd07216ded661f4194b5a778d.js", "_expo/static/js/web/fx-8b4afe7d963bb4c533ef3da0ba3914a5.js", "_expo/static/js/web/help-35628621d8b8da39b85f97e1096657bd.js", "_expo/static/js/web/history-bf05d8ec3947e423767a48ab2279c2b4.js", "_expo/static/js/web/import-7f6ca3502a9861100416e1f409800d2d.js", "_expo/static/js/web/index-136e536e4b7fe72d4f815df9528be728.js", "_expo/static/js/web/market-325bb10f2958ddb4a1d02a47a34bec7f.js", "_expo/static/js/web/meta-9d614ed690e29bd922472881a48adc76.js", "_expo/static/js/web/movers-c85df43378719e765da36a51078183b7.js", "_expo/static/js/web/mydecks-75f9c40f46b25748ec45af454aa3ce16.js", "_expo/static/js/web/pick-1cd51b15c29b9d0d4936eb77342b4215.js", "_expo/static/js/web/pnl-42599559830d4bb628f55986b4fa7aef.js", "_expo/static/js/web/portfolio-de46e2e6be1edb095bd4714d1743b233.js", "_expo/static/js/web/poster-cd4afdec6f2b5b4f0e12a15183e09310.js", "_expo/static/js/web/pro-1925d63b591dbb97754f31008c737b35.js", "_expo/static/js/web/promos-24a209083c4a75d7830f4719c2e12522.js", "_expo/static/js/web/report-6b2046522eb942e982dd515b44cb8407.js", "_expo/static/js/web/reset-78540c960bdaf0acea3408f2d02d8a13.js", "_expo/static/js/web/rewards-4a89cf24fad5a7b04b70d310d3545e0a.js", "_expo/static/js/web/sales-a8c990cdf64d4b514059532f536ae504.js", "_expo/static/js/web/scan-36245580defdf2bed9be3ddf56734ba2.js", "_expo/static/js/web/search-95f4e8925f0c57ec837e1a2a2d5c527c.js", "_expo/static/js/web/sell-9053fa2d5e69ceb24f8ff7e452436c4e.js", "_expo/static/js/web/selling-961082045a50113d5142157aed08c5a8.js", "_expo/static/js/web/sets-232a3679852d1fc6d6ee441263ed2d57.js", "_expo/static/js/web/settings-82aa115c6415df78651fdcb93d8b73f1.js", "_expo/static/js/web/shop-74100ab45f800104c036e6fac94c7cff.js", "_expo/static/js/web/signup-1c4499655840d711d7aeda699a160094.js", "_expo/static/js/web/spin-6ab4a1ffdcefa7f76451e2ed141690ed.js", "_expo/static/js/web/sponsors-272ef8a285b8c72ed683be908de810f9.js", "_expo/static/js/web/stats-e610745932d613e933f9e4f2c3d3aae8.js", "_expo/static/js/web/store-eaa63315fca3b7d2f6d21bc4899bdf47.js", "_expo/static/js/web/tools-ad91816b1c2b2c6c54253c800e07c078.js", "_expo/static/js/web/trade-30aee4244afe58e2c8814bbf6e40c7dd.js", "_expo/static/js/web/tradeqr-2cb2e82bbbea60e0656dc78ddd68863e.js", "_expo/static/js/web/traders-088e54198b0dc510315fa56e45736b28.js", "_expo/static/js/web/trades-fa59aa7d2cbb43887baa4ef9dc4d261f.js", "_expo/static/js/web/watchlist-cc1ef942446c3919a5ec154da17b474b.js"];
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

// OneMate: lets the home-screen app open without signal.
// Pages: the saved copy straight away (no waiting on the network to open), with a fresh copy saved behind it for next time;
// network first only for the reload onto a new version (?v=…, from src/update.js) or when nothing is saved yet.
// Built files (names change every build): saved copy first.
// Prices, your collection and TCGplayer card pictures come from other sites and are not touched here (your own photos are, below).
const CACHE = 'opm-v1';   // change to clear every phone's saved copy
const PHOTOS = 'opm-photos-v1';
// Every screen's code file of this build (filled in by build-web.sh). Saved as soon as this version installs, so the
// first tap on any screen opens it straight away instead of downloading its code first.
const PRECACHE = ["_expo/static/js/web/[id]-38d15aec106b117d39c300d8b4904f7a.js", "_expo/static/js/web/[id]-770de0c78295ecb8bb0ffc2f2b054a80.js", "_expo/static/js/web/[id]-80990f1880bbecd047c383a18b458344.js", "_expo/static/js/web/[id]-97e030c17a1bc3e8785dc042a4741a50.js", "_expo/static/js/web/[id]-98d4ffcf18a63b156ca7d6253127ea98.js", "_expo/static/js/web/[id]-a1a3eef3c743e5034ca3bf4acccbf14c.js", "_expo/static/js/web/[id]-b2e8e4fa3e6c41f4ebf3d2d163ebcea1.js", "_expo/static/js/web/[id]-e52d1ec60110bb7a0ed70b3f9d0d9eef.js", "_expo/static/js/web/[k]-375acf0a232a45b4c9f1ced778270d02.js", "_expo/static/js/web/[row]-92b2b64a40d9f150a143e590f3754e0b.js", "_expo/static/js/web/__common-8ab6db94f08c8ae8b4d9bb6ba02d580a.js", "_expo/static/js/web/__expo-metro-runtime-8c088df87a31e4e6accd81c554ec290d.js", "_expo/static/js/web/_layout-42f186c3bd186cfe932d7042fbb47c59.js", "_expo/static/js/web/_layout-bf8b37a1e8a837c793b1e1524cd43712.js", "_expo/static/js/web/about-5a2225dfcdb86a9de514b6af1214221c.js", "_expo/static/js/web/account-f3f90b28c44a4b062a488a7987eb60bc.js", "_expo/static/js/web/addcard-ee8fb61d9bd18f9567d4891607bc15cb.js", "_expo/static/js/web/binders-5ad7224c207e926e8fbef8218b1907c2.js", "_expo/static/js/web/binderscan-5830e462dbdba0a1f376ce052472165c.js", "_expo/static/js/web/deals-e81efdac9315278529ea719f6306de7a.js", "_expo/static/js/web/deck-f2e4f9cbe48c0ae89473701c4510caea.js", "_expo/static/js/web/decks-e666444e98fc7100e92e9f1e803ef4bf.js", "_expo/static/js/web/earn-46675eaedf6b6b1a1d76fd749c7f3399.js", "_expo/static/js/web/entry-cff4ad3773c724a4811abc3d22cb02d5.js", "_expo/static/js/web/help-791d4d48382a7d0cca2b29f5a7743550.js", "_expo/static/js/web/import-92193984dc788d07ce1d8c36a6c7095e.js", "_expo/static/js/web/index-49dec68e0d7589750a69a043c156e281.js", "_expo/static/js/web/market-784b0097cd7526b4c0bbac5e989333c6.js", "_expo/static/js/web/meta-61759ac02ee8c5a44c3bad5730ede484.js", "_expo/static/js/web/movers-bb4c353a5b596622c65f9a3de215bde8.js", "_expo/static/js/web/mydecks-f7f2efcbbccae9e62e196ef2d5a6d9b6.js", "_expo/static/js/web/pick-ff5cb69ab1d448cd0d994b0c618e9454.js", "_expo/static/js/web/pnl-372132a4da7c9e44d7e74a536d65b8b3.js", "_expo/static/js/web/portfolio-0bc022007becb75cfb49dbfae3c6ce73.js", "_expo/static/js/web/poster-9477ce94ebfaeb4816c4430fcc57deb1.js", "_expo/static/js/web/pro-cda22234676415e17f8031c20bea00d4.js", "_expo/static/js/web/promos-1b025339417e3d7bf0376f594ee60087.js", "_expo/static/js/web/reset-93214b9e3924741f9a682d224e2a3fed.js", "_expo/static/js/web/rewards-62833a6c665ea9e2fa4bbe0fb8be3be2.js", "_expo/static/js/web/sales-d848101192040441c2aab974bb7a3f93.js", "_expo/static/js/web/scan-ff7c1698f78988669738ac4d1d9af378.js", "_expo/static/js/web/search-8cb07342e8a3bdd32672a1ce141db36c.js", "_expo/static/js/web/sell-b82c2d9ec561b503421addb20f3235ac.js", "_expo/static/js/web/selling-02e04945177532a3397064f5e7166931.js", "_expo/static/js/web/sets-5b74fd7a2b314ef5c668f27354d9f0c7.js", "_expo/static/js/web/settings-0b4458f6ebbd4f460a339d97c8c80e9b.js", "_expo/static/js/web/shop-385854848ad2ec40601a40818f644b5b.js", "_expo/static/js/web/spin-defb03f8d6f9184626ba8a9465b027d8.js", "_expo/static/js/web/stats-a6a7ca958fe5d0316d0e1816b781af41.js", "_expo/static/js/web/store-83704c1fb05302c24d7576e76d164eaf.js", "_expo/static/js/web/tools-73e7b029dcbd66b4900d21419a1ad542.js", "_expo/static/js/web/trade-552b3e38d649e6a424b05a7d17f14b4b.js", "_expo/static/js/web/tradeqr-b695ab4b70f506c7870f5ff11542113d.js", "_expo/static/js/web/traders-88b6e2e27c8896f0e9d80b13e871984a.js", "_expo/static/js/web/trades-e9914a5239190b7d417504b04bde7929.js", "_expo/static/js/web/watchlist-c81b2694a1d8a741e19c6f18bddca29a.js"];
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

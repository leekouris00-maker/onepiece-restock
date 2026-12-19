// OneMate: lets the home-screen app open without signal.
// Pages: the saved copy straight away (no waiting on the network to open), with a fresh copy saved behind it for next time;
// network first only for the reload onto a new version (?v=…, from src/update.js) or when nothing is saved yet.
// Built files (names change every build): saved copy first.
// Prices, your collection and TCGplayer card pictures come from other sites and are not touched here (your own photos are, below).
const CACHE = 'opm-v1';   // change to clear every phone's saved copy
const PHOTOS = 'opm-photos-v1';
// Every screen's code file of this build (filled in by build-web.sh). Saved as soon as this version installs, so the
// first tap on any screen opens it straight away instead of downloading its code first.
const PRECACHE = ["_expo/static/js/web/[id]-134ca94e95eda4ae7d8086bb6ecdda85.js", "_expo/static/js/web/[id]-2936d3d7bfe75b9af38b5154ff729058.js", "_expo/static/js/web/[id]-398fe23e69e3098eaa916e26aae0795c.js", "_expo/static/js/web/[id]-bb1aed1dcbc19d2ce9bac55939578d84.js", "_expo/static/js/web/[id]-c9ee26811a28255ea08e9353772d2227.js", "_expo/static/js/web/[id]-cce8237d5eaae88efc65689991689956.js", "_expo/static/js/web/[id]-e7e1b2f58c1e196b9c71777b994669d2.js", "_expo/static/js/web/[id]-ec4b50138e8fc2c196b18677298e4a93.js", "_expo/static/js/web/[k]-7e1b103cfd3b93c34da64a8926a65b7b.js", "_expo/static/js/web/[row]-a80f0135fdaf6877002908d9d0204d9b.js", "_expo/static/js/web/__common-90ec8ad83794652d31acccecc918b19c.js", "_expo/static/js/web/__expo-metro-runtime-8c088df87a31e4e6accd81c554ec290d.js", "_expo/static/js/web/_layout-4531cb1a54dfc109ecf8b65e69d8b5b1.js", "_expo/static/js/web/_layout-9f4d9cc44ae177ed09e278a3241a87e5.js", "_expo/static/js/web/about-ca6ffb83a97c492854973d2c3126f807.js", "_expo/static/js/web/account-9c95a01637eebb92d5ecda9d5b7773fc.js", "_expo/static/js/web/addcard-2ad70b45a745c085d5329fa16abee381.js", "_expo/static/js/web/binders-d8695263704f0df6deee185bd3a9eac9.js", "_expo/static/js/web/binderscan-63685ba6e2f2aad378dae0b04dbe2ee0.js", "_expo/static/js/web/check-c4897b444e10a43308ef79a5fc9d2e2b.js", "_expo/static/js/web/consign-e9e031422bf1511791e10fae1eb21966.js", "_expo/static/js/web/deals-2cd5d02a835c752cc8f49e2f6672eb4d.js", "_expo/static/js/web/deck-9b04a88f9efc940a4d131ec248c9fea6.js", "_expo/static/js/web/decks-5e092a5dc5f4411b8fb3fe96720f212e.js", "_expo/static/js/web/desk-bc175de3396c8d7b070307221f285b91.js", "_expo/static/js/web/earn-7310ff368d912047854b72247267df5d.js", "_expo/static/js/web/entry-44af7eb6c6a94971562a4a49b6003bd9.js", "_expo/static/js/web/fx-d297fa3b3fdbfe671f3989960ee749bd.js", "_expo/static/js/web/help-d76d049a26988f1ec69cb283c5cd5e50.js", "_expo/static/js/web/history-7a0e1b5431c0474c152281c7561b8f6b.js", "_expo/static/js/web/import-8909900597a9bdf1159b60d05772a9c4.js", "_expo/static/js/web/index-f58664276ee7abd8b75ccb3afd2ab7c6.js", "_expo/static/js/web/market-e2efee61c92e4b980d04449b2757c702.js", "_expo/static/js/web/meta-8f3891906f608bcf23444ff13ebcc48c.js", "_expo/static/js/web/movers-ffd29e2320a1ba3f799d28cb5e75aec3.js", "_expo/static/js/web/mydecks-d0f5d81430c33a1a6e64f353a674e854.js", "_expo/static/js/web/pick-05856735e073641c33cec6a0ece70e48.js", "_expo/static/js/web/pnl-f1ec0fd2280224d9f4086e7dccf2a011.js", "_expo/static/js/web/portfolio-80974454f02fb624544e7ba67c3c9250.js", "_expo/static/js/web/poster-cca54bcc7bf4321a34d48311e43e90be.js", "_expo/static/js/web/pro-6e4fbc7dc9e4d980d86c0dae8a5436ae.js", "_expo/static/js/web/promos-5113edec0ade530e51034ba831092ebf.js", "_expo/static/js/web/report-c7411dcff55b2f86a53315d5202ba55a.js", "_expo/static/js/web/reset-a6f65f45abb3a83126773b38ab78960f.js", "_expo/static/js/web/rewards-7a18061e9a1d43ac280a1d252fe90b2e.js", "_expo/static/js/web/sales-9584b874489e30f9535fe88105c17d1f.js", "_expo/static/js/web/scan-cbdd90e30a6593643f69bee201f06e4a.js", "_expo/static/js/web/search-95ca8cefd98399b27516879cd1e24568.js", "_expo/static/js/web/sell-4e2d95aa17ace418e504968f705cef5e.js", "_expo/static/js/web/selling-f39988cdc4316f13cdceba9ccadbc35b.js", "_expo/static/js/web/sets-407991276a5b08ab78b188ee96edc021.js", "_expo/static/js/web/settings-055b2d907b1d711aa1f4b6a69a6581e9.js", "_expo/static/js/web/shop-b2637afa05320cdeef4e887960fa60c0.js", "_expo/static/js/web/signup-9572e1a782a8e862acf9c1d5bef58ead.js", "_expo/static/js/web/spin-912772d8e93bf3da7fe40c13060ee179.js", "_expo/static/js/web/sponsors-4c95dffc08ce9d78a44a44f4283de794.js", "_expo/static/js/web/stats-0c8eb21055084f03bf618e3fc99d075b.js", "_expo/static/js/web/store-17cd3d44a6193e5d4e4f3d679a02e223.js", "_expo/static/js/web/tools-9d0e45e1da60abf76a6b8794199a4f2a.js", "_expo/static/js/web/trade-58296b74459f2a766cb0769339bf00d7.js", "_expo/static/js/web/tradeqr-e0135f9fbe15884230a9227fbeea4e01.js", "_expo/static/js/web/traders-f6086bb13de757cf6847f9419a1f46aa.js", "_expo/static/js/web/trades-5573573140485fac7b082ee7647ae241.js", "_expo/static/js/web/verified-5ad7e7d07d621729cef0d870ffbc4aa7.js", "_expo/static/js/web/watchlist-400dad892509ddcaf81e70b694717537.js"];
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

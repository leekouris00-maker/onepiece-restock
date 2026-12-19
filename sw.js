// OneMate: lets the home-screen app open without signal.
// Pages: the saved copy straight away (no waiting on the network to open), with a fresh copy saved behind it for next time;
// network first only for the reload onto a new version (?v=…, from src/update.js) or when nothing is saved yet.
// Built files (names change every build): saved copy first.
// Prices, your collection and TCGplayer card pictures come from other sites and are not touched here (your own photos are, below).
const CACHE = 'opm-v1';   // change to clear every phone's saved copy
const PHOTOS = 'opm-photos-v1';
// Every screen's code file of this build (filled in by build-web.sh). Saved as soon as this version installs, so the
// first tap on any screen opens it straight away instead of downloading its code first.
const PRECACHE = ["_expo/static/js/web/[id]-0df0f16d81988d093ee1593159e60538.js", "_expo/static/js/web/[id]-134ca94e95eda4ae7d8086bb6ecdda85.js", "_expo/static/js/web/[id]-3a34191b8018d463438a7cd8bdecb58b.js", "_expo/static/js/web/[id]-41f0ec11730f31726b7742c6b78820c5.js", "_expo/static/js/web/[id]-91e1876023b17785136fd21221b7fdcc.js", "_expo/static/js/web/[id]-dc840335d717fc4bd51f3c53f52de8c7.js", "_expo/static/js/web/[id]-e3ee75734a53462da66a408d934e1019.js", "_expo/static/js/web/[id]-ec4b50138e8fc2c196b18677298e4a93.js", "_expo/static/js/web/[k]-2516b1bb29bac3b9ac6d27bef86bc396.js", "_expo/static/js/web/[row]-a80f0135fdaf6877002908d9d0204d9b.js", "_expo/static/js/web/__common-197f9a539a5dfe87e29a3bc5d14493e4.js", "_expo/static/js/web/__expo-metro-runtime-8c088df87a31e4e6accd81c554ec290d.js", "_expo/static/js/web/_layout-4531cb1a54dfc109ecf8b65e69d8b5b1.js", "_expo/static/js/web/_layout-d03f87187ef9c092484d06c0b706e414.js", "_expo/static/js/web/about-8b1125fe01639c33d5edc67d329b1350.js", "_expo/static/js/web/account-9c95a01637eebb92d5ecda9d5b7773fc.js", "_expo/static/js/web/addcard-2ad70b45a745c085d5329fa16abee381.js", "_expo/static/js/web/binders-da16e247db2021df6be1ce64677f82c0.js", "_expo/static/js/web/binderscan-4a2db4e583b389ca5396a43793872944.js", "_expo/static/js/web/check-fcd872b481c86c56a1f3a68236fbca3e.js", "_expo/static/js/web/consign-cda929176a2bbded33d530e7c46acce8.js", "_expo/static/js/web/deals-2cd5d02a835c752cc8f49e2f6672eb4d.js", "_expo/static/js/web/deck-f8000c81e08c3ded7343b070cc511079.js", "_expo/static/js/web/decks-5e092a5dc5f4411b8fb3fe96720f212e.js", "_expo/static/js/web/desk-38c5a5d61536567fcbe8ccc7d3faa608.js", "_expo/static/js/web/earn-3dc1131d5c5faf238c7d1c1042f209b8.js", "_expo/static/js/web/entry-8df7c04e2521d08182938b7fa92f9c83.js", "_expo/static/js/web/fx-ec72adee537c45ab7ec7356950373a1a.js", "_expo/static/js/web/help-abe97ce061af8e3df4d15e71e738c4db.js", "_expo/static/js/web/history-7a0e1b5431c0474c152281c7561b8f6b.js", "_expo/static/js/web/import-8909900597a9bdf1159b60d05772a9c4.js", "_expo/static/js/web/index-f58664276ee7abd8b75ccb3afd2ab7c6.js", "_expo/static/js/web/market-e2efee61c92e4b980d04449b2757c702.js", "_expo/static/js/web/meta-8f3891906f608bcf23444ff13ebcc48c.js", "_expo/static/js/web/movers-ffd29e2320a1ba3f799d28cb5e75aec3.js", "_expo/static/js/web/mydecks-cbd855cc18c11751c288740815cf041f.js", "_expo/static/js/web/pick-05856735e073641c33cec6a0ece70e48.js", "_expo/static/js/web/pnl-f1ec0fd2280224d9f4086e7dccf2a011.js", "_expo/static/js/web/portfolio-80974454f02fb624544e7ba67c3c9250.js", "_expo/static/js/web/poster-7afa04602890c80e21190c8650a0c063.js", "_expo/static/js/web/pro-e6ee1b6f8276ed3ccf5dc13e1f6aa11e.js", "_expo/static/js/web/promos-5113edec0ade530e51034ba831092ebf.js", "_expo/static/js/web/report-c7411dcff55b2f86a53315d5202ba55a.js", "_expo/static/js/web/reset-3204fb6c9741a1281f1a0e7171a16b2f.js", "_expo/static/js/web/rewards-0242b7c0dd3287adb572103e5f4e2b79.js", "_expo/static/js/web/sales-9584b874489e30f9535fe88105c17d1f.js", "_expo/static/js/web/scan-304acefa2ddea4e9cdb3dee37d128fc8.js", "_expo/static/js/web/search-95ca8cefd98399b27516879cd1e24568.js", "_expo/static/js/web/sell-4e2d95aa17ace418e504968f705cef5e.js", "_expo/static/js/web/selling-f39988cdc4316f13cdceba9ccadbc35b.js", "_expo/static/js/web/sets-9cea03e6fa9681225a265861e6ab0fe3.js", "_expo/static/js/web/settings-8b3deb2d243a5dfb4fc3f9d8536dacc4.js", "_expo/static/js/web/shop-f4dc3b549ad7b220d501ad3a2a816390.js", "_expo/static/js/web/signup-b28cbe72639c3ca3ab22d663aee363e2.js", "_expo/static/js/web/spin-912772d8e93bf3da7fe40c13060ee179.js", "_expo/static/js/web/sponsors-e6569c181147e6753c53ca18aea9acd8.js", "_expo/static/js/web/stats-0c8eb21055084f03bf618e3fc99d075b.js", "_expo/static/js/web/store-17cd3d44a6193e5d4e4f3d679a02e223.js", "_expo/static/js/web/tools-9d0e45e1da60abf76a6b8794199a4f2a.js", "_expo/static/js/web/trade-c4350a658914872adda6976eb04b8744.js", "_expo/static/js/web/tradeqr-21e0c1aa02445ef2db4ebb36cc664077.js", "_expo/static/js/web/traders-f6086bb13de757cf6847f9419a1f46aa.js", "_expo/static/js/web/trades-e73dec822273409c2b4a5cc7d1ee3a50.js", "_expo/static/js/web/verified-4861f0337d30d1ea2d3ce156ef4844c4.js", "_expo/static/js/web/watchlist-400dad892509ddcaf81e70b694717537.js"];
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

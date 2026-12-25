// OneMate: lets the home-screen app open without signal.
// Pages: the saved copy straight away (no waiting on the network to open), with a fresh copy saved behind it for next time;
// network first only for the reload onto a new version (?v=…, from src/update.js) or when nothing is saved yet.
// Built files (names change every build): saved copy first.
// Prices, your collection and TCGplayer card pictures come from other sites and are not touched here (your own photos are, below).
const CACHE = 'opm-v1';   // change to clear every phone's saved copy
const PHOTOS = 'opm-photos-v1';
// Every screen's code file of this build (filled in by build-web.sh). Saved as soon as this version installs, so the
// first tap on any screen opens it straight away instead of downloading its code first.
const PRECACHE = ["_expo/static/js/web/[id]-0199ee982a6b3420d8e2a66d718334ae.js", "_expo/static/js/web/[id]-12d6c0b947e64b76d61c2d1347efd7d8.js", "_expo/static/js/web/[id]-4ce727b2b40747bead7980e486ad9b62.js", "_expo/static/js/web/[id]-5448f7f0f07fe6dc50b0ce5776a3df72.js", "_expo/static/js/web/[id]-62cd13c2573612a536a085fc48ca4051.js", "_expo/static/js/web/[id]-8230c29dc511a015ecd5a1d92d43d709.js", "_expo/static/js/web/[id]-b88bdee7fc7236b2783a9fb7bcac6262.js", "_expo/static/js/web/[id]-ddd41cd81da1f552c579a6bec87f7429.js", "_expo/static/js/web/[k]-2f3ea159d72f1eb03fb148cbaaa042d9.js", "_expo/static/js/web/[row]-9644cdb12fc8f6c3d6fec1b3964d3244.js", "_expo/static/js/web/__common-71867769897cad78c562a76048b83971.js", "_expo/static/js/web/__expo-metro-runtime-8c088df87a31e4e6accd81c554ec290d.js", "_expo/static/js/web/_layout-849766d0cdcf980fb84044a015fda0de.js", "_expo/static/js/web/_layout-a36c569b70b8b6535938cf519f3b8926.js", "_expo/static/js/web/about-d1f968a98d01f86d1020c8192d13411a.js", "_expo/static/js/web/account-20d2d55dbf7aacf130397bd7c8e7637b.js", "_expo/static/js/web/addcard-e4cace907d47492efc5d68582278a16c.js", "_expo/static/js/web/binders-a89ac63aee7b5864a49760f543e6f1cb.js", "_expo/static/js/web/binderscan-8ce7a42405d7b5e772984a1fa4ea6994.js", "_expo/static/js/web/check-d4ec109a3b08535ec6b0e83051f9fb3f.js", "_expo/static/js/web/consign-d89e7e927bac15ef69d993c6f51f36a8.js", "_expo/static/js/web/deals-f49d4dc73e17ff65577e70a2db220190.js", "_expo/static/js/web/deck-d5cb4d4f82bb62fbf697b6ffce2dfd7a.js", "_expo/static/js/web/decks-ad1236347aa707ca1b4afcf3735497e4.js", "_expo/static/js/web/desk-e2103c777ef28ef07879e36a1a0cfdb2.js", "_expo/static/js/web/earn-a862333e28a41cb3869013b15042d368.js", "_expo/static/js/web/entry-e63ffd3d4cb18d397261c379245722b4.js", "_expo/static/js/web/fx-56b12f9c55921ab23c47f64e0136536f.js", "_expo/static/js/web/help-666e9d2d5fc0d4ba1d442c990834072b.js", "_expo/static/js/web/history-a2f83a28ee138464c9d4862defe1d318.js", "_expo/static/js/web/import-904485a63590803250904fd099e9f64c.js", "_expo/static/js/web/index-fe82ac75488d504722389d9c95bde189.js", "_expo/static/js/web/market-952f33ad463c5e931f1045456d1f6341.js", "_expo/static/js/web/meta-bb0dfa79688711eda1a49fad2b630744.js", "_expo/static/js/web/movers-499a4883530cc90863e0bed5ce7805a9.js", "_expo/static/js/web/mydecks-8d5f06e8f6451450674019865298c521.js", "_expo/static/js/web/owner-742f606f69ed3cc5f2d2d38859bb3a5f.js", "_expo/static/js/web/pick-614a0caf3dc4b4c7b282f7bb16950403.js", "_expo/static/js/web/picks-4fb21bb1287c18702b51f8fbeb01f44e.js", "_expo/static/js/web/pnl-d830af1304ebe2ee8b87ddf4a6cbb8a7.js", "_expo/static/js/web/portfolio-9552ed87e4a28bde4c81a7488d14fa84.js", "_expo/static/js/web/poster-46498d3013ab09f51666c2158f6126b8.js", "_expo/static/js/web/pro-480937db43a0dac1e52d7cb481a0f3da.js", "_expo/static/js/web/promos-0d7c952877783269b1e0392b9d87be04.js", "_expo/static/js/web/report-aea1c98d30e40fdfdd701350290a9870.js", "_expo/static/js/web/reset-5e8dea42fb3dbc51b1cdbeba52896b15.js", "_expo/static/js/web/rewards-3d7b0ed996bed8fb795e7626550f7667.js", "_expo/static/js/web/sales-ecc46674515696ecdba9a2aecf47b32f.js", "_expo/static/js/web/scan-ff1e490a20e73dfc1b795947b5644fc9.js", "_expo/static/js/web/search-c0c4476a3c839ad4171ad79db3aa98fa.js", "_expo/static/js/web/sell-7181528b96ef87ea934787b16f9c294e.js", "_expo/static/js/web/selling-a6e61aa19dce4c2a1e4deb0b531eb9de.js", "_expo/static/js/web/sets-adc63d2b0252e9fc7e283c513ae14cb4.js", "_expo/static/js/web/settings-7a0cb5965d96865bc540386f72af6a34.js", "_expo/static/js/web/shop-fae97a155352bc8b7b763937186af868.js", "_expo/static/js/web/signup-9eacb3f4028cd0d0881e6845a18f477d.js", "_expo/static/js/web/spin-72b4cfad11c20d56cd5e673eeeb81822.js", "_expo/static/js/web/sponsors-8c377b9b0b17e8027b6bb7b4561ba04b.js", "_expo/static/js/web/stats-0eb58fe314483554ea95ed4ef049ca07.js", "_expo/static/js/web/store-c1f7c7ffd7299413529659b70054af76.js", "_expo/static/js/web/tools-5fd5e62fb0cc223f4989fe5dc1114cd1.js", "_expo/static/js/web/trade-2d1a4a6fff66c3507e13ba3abb333a3b.js", "_expo/static/js/web/tradeqr-bbbe85d5b974edb1b96b73723e1d60e9.js", "_expo/static/js/web/traders-a67cd4aba00a56a00a0d244095220f2a.js", "_expo/static/js/web/trades-11168362c800c50a170cc24a1fd10627.js", "_expo/static/js/web/verified-f7342a118fb02968d33e96f6bb8ffe1e.js", "_expo/static/js/web/watchlist-17975af273382ab2210d333d6f1dc885.js"];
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

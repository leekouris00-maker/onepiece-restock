// OneMate: lets the home-screen app open without signal.
// Pages: the saved copy straight away (no waiting on the network to open), with a fresh copy saved behind it for next time;
// network first only for the reload onto a new version (?v=…, from src/update.js) or when nothing is saved yet.
// Built files (names change every build): saved copy first.
// Prices, your collection and TCGplayer card pictures come from other sites and are not touched here (your own photos are, below).
const CACHE = 'opm-v1';   // change to clear every phone's saved copy
const PHOTOS = 'opm-photos-v1';
// Every screen's code file of this build (filled in by build-web.sh). Saved as soon as this version installs, so the
// first tap on any screen opens it straight away instead of downloading its code first.
const PRECACHE = ["_expo/static/js/web/[id]-0574a3e01aa2d620310b0623237f84d7.js", "_expo/static/js/web/[id]-17c54da4fc6778d2730a758f3ed02916.js", "_expo/static/js/web/[id]-4ea54e9b910d6080b6c0927a1a27246e.js", "_expo/static/js/web/[id]-86d2923a7b543b57c1bc1afde51fd882.js", "_expo/static/js/web/[id]-93caa8131bc90372fbcd84a5cab86cfa.js", "_expo/static/js/web/[id]-a399ba917771308b0d495b76bcf3693d.js", "_expo/static/js/web/[id]-b0f1b2e4cf4b953fed90ecd1e19e0545.js", "_expo/static/js/web/[id]-c0a1198019efebaf5a27ccf7d9cf53c6.js", "_expo/static/js/web/[k]-4640a6f264e8dd8f6feb5cce1a5d09bc.js", "_expo/static/js/web/[row]-85069a2a793d061d2dfff6e8c7262022.js", "_expo/static/js/web/__common-84a1faa39907ea0686edc8ed606f40a2.js", "_expo/static/js/web/__expo-metro-runtime-8c088df87a31e4e6accd81c554ec290d.js", "_expo/static/js/web/_layout-324f1f846e161c727b1d33ae5ed633c2.js", "_expo/static/js/web/_layout-a488450714c95855ce7b6adb8c088fbc.js", "_expo/static/js/web/about-377ca17858a1892d31c43cd5b47ccdda.js", "_expo/static/js/web/account-71818c6a57621d3bf5386e5b16e02108.js", "_expo/static/js/web/addcard-627cceff27a71b7698af5ab0052d860b.js", "_expo/static/js/web/binders-30742d56b2f48e6c204630ffe75061e3.js", "_expo/static/js/web/binderscan-2f69a693ff25d386613758fd08a03d53.js", "_expo/static/js/web/deals-c6d7fb19437160945dbbf0fe8bd07f20.js", "_expo/static/js/web/deck-07794384f9ab9b6100fa83268ce0c5c3.js", "_expo/static/js/web/decks-100277dc802102fde5e740135dc793ce.js", "_expo/static/js/web/earn-82ccb9737aae0b1ea286a197d847fce2.js", "_expo/static/js/web/entry-81ced40aeaf3edf469c1ab98ae6b23a7.js", "_expo/static/js/web/fx-ac82b596ddd05b263ae72fbff9eef0d8.js", "_expo/static/js/web/help-c88b38e06b8a23f515bc35016db214ff.js", "_expo/static/js/web/history-17d0aaee79e2456865fd6092cb3026d5.js", "_expo/static/js/web/import-815acdce26d7424746c242ec58f7c1fc.js", "_expo/static/js/web/index-6f562e889197f811e81c511738936334.js", "_expo/static/js/web/market-a1ed4b33288d3dd3816f9ac50295338c.js", "_expo/static/js/web/meta-1631ed99192c84d213521e75361ea9c3.js", "_expo/static/js/web/movers-e0ebcac657af73a295c649b5495ac434.js", "_expo/static/js/web/mydecks-215b1131f698e6cfd96e4bb19d7e9014.js", "_expo/static/js/web/pick-6a559e4d2b1171055174a9187393779d.js", "_expo/static/js/web/pnl-7115588709b36e5484c5f59abb1a324a.js", "_expo/static/js/web/portfolio-68bf9cbdc9f4920c7db8f7eff8c9cf94.js", "_expo/static/js/web/poster-950755fa2ae1004f6df1ec407e54d384.js", "_expo/static/js/web/pro-ba334e143868d63eaf5efeae27993fd9.js", "_expo/static/js/web/promos-35a23d430178242cd71c86b172d5fdb3.js", "_expo/static/js/web/report-69e4acdb879b65b5960e74eb37b943c0.js", "_expo/static/js/web/reset-02ed0e5bac0e60377acdd58b7e421811.js", "_expo/static/js/web/rewards-9b4e505c3d3a2f8de4ee825f3c54e1b7.js", "_expo/static/js/web/sales-44c3a2e08f8eb00378a1f88de347133b.js", "_expo/static/js/web/scan-03de3f3b2ed1ded3c57e4b58edcec24b.js", "_expo/static/js/web/search-c7b3d3caa3d8a038890a2794279a0d02.js", "_expo/static/js/web/sell-c621e79c72d24fc967e59061029c2156.js", "_expo/static/js/web/selling-f675fbe21ad72f2acbbe091adae6e580.js", "_expo/static/js/web/sets-81822695bc03cf3555d9537532424f60.js", "_expo/static/js/web/settings-33f58eb4699acb8715d7504f4f9d5ff3.js", "_expo/static/js/web/shop-e9a6e469acd0b53efeb007ad39c5c422.js", "_expo/static/js/web/signup-6fcc69f4e0636376fd00ecb336384888.js", "_expo/static/js/web/spin-047decbcee34137c5d3a391795eae393.js", "_expo/static/js/web/sponsors-0afdc5662cce7e0c7eabd0fcda05a88c.js", "_expo/static/js/web/stats-0e17e9407cc6e60d9b79048e91035023.js", "_expo/static/js/web/store-38c7095ed915e5c2b2054aaeba81097d.js", "_expo/static/js/web/tools-6c35fede18057880b38e850aaae7e35b.js", "_expo/static/js/web/trade-609d53f05e848312f6081cc9dce4ee6f.js", "_expo/static/js/web/tradeqr-e94ff6d4cc837c29d3dd8190eaa40fb5.js", "_expo/static/js/web/traders-c0318d6e83f6c0bba1ebb94748a64897.js", "_expo/static/js/web/trades-7620835625146cca9717f11fb0128cf2.js", "_expo/static/js/web/watchlist-721d111deee727bc09755fc0e08212e9.js"];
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

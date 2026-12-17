// OneMate: lets the home-screen app open without signal.
// Pages: the saved copy straight away (no waiting on the network to open), with a fresh copy saved behind it for next time;
// network first only for the reload onto a new version (?v=…, from src/update.js) or when nothing is saved yet.
// Built files (names change every build): saved copy first.
// Prices, your collection and TCGplayer card pictures come from other sites and are not touched here (your own photos are, below).
const CACHE = 'opm-v1';   // change to clear every phone's saved copy
const PHOTOS = 'opm-photos-v1';
// Every screen's code file of this build (filled in by build-web.sh). Saved as soon as this version installs, so the
// first tap on any screen opens it straight away instead of downloading its code first.
const PRECACHE = ["_expo/static/js/web/[id]-1464031d9bc6c21a17dd2447667bbc2b.js", "_expo/static/js/web/[id]-152c25041ca2937dd177451df6ff1f65.js", "_expo/static/js/web/[id]-259f77316dbf7f60fce8121a767293dc.js", "_expo/static/js/web/[id]-503851bf90c6fedc9d1f3e83d16338c1.js", "_expo/static/js/web/[id]-559f3dfb86f4cf05d4f0b117f04fa6d4.js", "_expo/static/js/web/[id]-8b421c1db293babf51897b797b5d2462.js", "_expo/static/js/web/[id]-a683cf465becfce672f207cb1e404073.js", "_expo/static/js/web/[id]-d60f23db2da0fb572bc6dee83175ed26.js", "_expo/static/js/web/[k]-8fcb749cc2bb5c56489f3fd6ab08f47d.js", "_expo/static/js/web/[row]-53079a68910a80749e1297f36d8b1bea.js", "_expo/static/js/web/__common-305dabbdfe573652b30413632ab4956e.js", "_expo/static/js/web/__expo-metro-runtime-6e3724ee93cf01d4fc4eda69f1d718fc.js", "_expo/static/js/web/_layout-cdb12c54c0f24ef9867f50f7c88a475b.js", "_expo/static/js/web/_layout-e5b025e8ff0cc2427912d3c80284ed8c.js", "_expo/static/js/web/about-fe5a9228cf45764ed9f54cd10dd5a0cb.js", "_expo/static/js/web/account-5080de7e5bfc162290f20e8e5902def1.js", "_expo/static/js/web/addcard-ec13f75d6f33160bba3c4141788e6731.js", "_expo/static/js/web/binders-033c765316c653a788ade23505bbc227.js", "_expo/static/js/web/binderscan-9be73a0074a76d068c1d91ddd2984b1b.js", "_expo/static/js/web/check-b4e61193cffb0644ac28c33855313be6.js", "_expo/static/js/web/deals-a136873b739e45100c02e1b82d5b5668.js", "_expo/static/js/web/deck-a632edecf6095cd7d804a113999f4c13.js", "_expo/static/js/web/decks-0035cac7475a0feca8f664b40cc783f4.js", "_expo/static/js/web/earn-9ad6420c873f0bcc64c2949a856b40a4.js", "_expo/static/js/web/entry-f401cb5d9271b3f41656530b5a197da0.js", "_expo/static/js/web/fx-7aa71cdc4f9f7cc0689d0db861a42794.js", "_expo/static/js/web/help-4d90e17c8b2e13f2b411ea09efe93808.js", "_expo/static/js/web/history-64ab22d2c3dda743376b30df7ae03a4a.js", "_expo/static/js/web/import-e277cdaa7acc9f5afc6e89436b9a4682.js", "_expo/static/js/web/index-52a7b7f0618bb6547a1fb037fd6a62b5.js", "_expo/static/js/web/market-be945ff36cd517fd36c1775291778c5a.js", "_expo/static/js/web/meta-e05dce8276e59597411224df365a2ed0.js", "_expo/static/js/web/movers-8c782efcf7296085bda99d053d6ed19b.js", "_expo/static/js/web/mydecks-8d61698ebf01b8aa0e2f752ac952c7b9.js", "_expo/static/js/web/pick-5a931ccdfea8fdaeb1d3e198d01d148f.js", "_expo/static/js/web/pnl-5feeac64db3f0f36d16a59506c5a050c.js", "_expo/static/js/web/portfolio-760e4f004e4e28609ffb03632d95f320.js", "_expo/static/js/web/poster-9ded1f62364c7c62d7db8f7da9fc663f.js", "_expo/static/js/web/pro-61b2c1a158b74659bf8ddd238a5168d1.js", "_expo/static/js/web/promos-d90bf60c6e694f57b11cda0efb004236.js", "_expo/static/js/web/report-44566e5382a165a70fc28259d11a2e43.js", "_expo/static/js/web/reset-543dc1c5ce6b277e7c69739bcede754b.js", "_expo/static/js/web/rewards-a18002f0804b2b72b3d3e2879373f154.js", "_expo/static/js/web/sales-e0fbe8552236332e0fb93ec95b582c33.js", "_expo/static/js/web/scan-992f42b87567bb4cb8cffbf2d9abfbf4.js", "_expo/static/js/web/search-a1a83cbe1ec6968ac19f1823e3702cbf.js", "_expo/static/js/web/sell-c1c7798e920f27a86325275328773378.js", "_expo/static/js/web/selling-c5b11523b911fa86229532b7ad8482c5.js", "_expo/static/js/web/sets-42a792d0e7ccb73a5877c9d7cad2a84d.js", "_expo/static/js/web/settings-a8eeea6cff9fc735dcdfad6996abe015.js", "_expo/static/js/web/shop-499d9caec219e3ae0652baf19348df1a.js", "_expo/static/js/web/signup-b04ce7625f10faaa42a434a8c6fdc455.js", "_expo/static/js/web/spin-a169a2b1da2ef007890e596771eb1872.js", "_expo/static/js/web/sponsors-8ae462d532bb1410998cda5654069eba.js", "_expo/static/js/web/stats-f0584d40c368a4edf65cae3115772963.js", "_expo/static/js/web/store-734826ff1a392008443914610b5a5562.js", "_expo/static/js/web/tools-fddb307acb9f9129600ee41f52244183.js", "_expo/static/js/web/trade-3a603244ea7681d4b0143e311c4c8a45.js", "_expo/static/js/web/tradeqr-daf0676a42fe7d2cbd7af538adeb83dd.js", "_expo/static/js/web/traders-7ba133498c4996a287fdd6f42a44cb69.js", "_expo/static/js/web/trades-60739685a51c4969a2dd92af07329710.js", "_expo/static/js/web/watchlist-8b54337223076d6550fadeae75da36f7.js"];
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

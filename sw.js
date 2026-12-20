// OneMate: lets the home-screen app open without signal.
// Pages: the saved copy straight away (no waiting on the network to open), with a fresh copy saved behind it for next time;
// network first only for the reload onto a new version (?v=…, from src/update.js) or when nothing is saved yet.
// Built files (names change every build): saved copy first.
// Prices, your collection and TCGplayer card pictures come from other sites and are not touched here (your own photos are, below).
const CACHE = 'opm-v1';   // change to clear every phone's saved copy
const PHOTOS = 'opm-photos-v1';
// Every screen's code file of this build (filled in by build-web.sh). Saved as soon as this version installs, so the
// first tap on any screen opens it straight away instead of downloading its code first.
const PRECACHE = ["_expo/static/js/web/[id]-17e713d2ba780d0c6f1dc708e40d99fc.js", "_expo/static/js/web/[id]-1807b2a76d6544b06d5508a3be4542f6.js", "_expo/static/js/web/[id]-20f4ec42958b772078bbfe6d592680b3.js", "_expo/static/js/web/[id]-617eee3c0c1274bcc11970eff1fe8836.js", "_expo/static/js/web/[id]-a0e0d6d025f2893092e976bd72b7c234.js", "_expo/static/js/web/[id]-c45f2ca043866600713667c4303c8cfc.js", "_expo/static/js/web/[id]-c49628bb384d559c408130058dd0a09a.js", "_expo/static/js/web/[id]-fa28c088bc23bb4dad35f232835c67a8.js", "_expo/static/js/web/[k]-121021e21a7a767629b94373652121a7.js", "_expo/static/js/web/[row]-aba641d6844c27d9d23ad70858c0a26e.js", "_expo/static/js/web/__common-2ac1e31a858b1115e79072c5997a69ed.js", "_expo/static/js/web/__expo-metro-runtime-8c088df87a31e4e6accd81c554ec290d.js", "_expo/static/js/web/_layout-94efec353fe8c38eaf4acf4e0a799716.js", "_expo/static/js/web/_layout-a36c569b70b8b6535938cf519f3b8926.js", "_expo/static/js/web/about-206a1132d059b896e2c3c8bc617a2962.js", "_expo/static/js/web/account-20d2d55dbf7aacf130397bd7c8e7637b.js", "_expo/static/js/web/addcard-e4cace907d47492efc5d68582278a16c.js", "_expo/static/js/web/binders-9717513c86c372e901216e032923313c.js", "_expo/static/js/web/binderscan-9b1350126d126549cf3f8fb709667bc6.js", "_expo/static/js/web/check-bbb04834b2525da172009d5a420638b2.js", "_expo/static/js/web/consign-18b823c57db39415e3049c063a061578.js", "_expo/static/js/web/deals-02c19f55407f57e676651cf14a146dd5.js", "_expo/static/js/web/deck-85780a186b90731899c06116b702b6a9.js", "_expo/static/js/web/decks-ad1236347aa707ca1b4afcf3735497e4.js", "_expo/static/js/web/desk-6bda1e8348055ff63c8177ff4fb614e7.js", "_expo/static/js/web/earn-f3f0287a96a7b13bcea01697e5e3207e.js", "_expo/static/js/web/entry-9ad319c5015c3e31348045f6c784f7f5.js", "_expo/static/js/web/fx-14f5cecc1d47cb2ded82d694a8d16467.js", "_expo/static/js/web/help-7decdfd409b998affe485816496521d0.js", "_expo/static/js/web/history-a2f83a28ee138464c9d4862defe1d318.js", "_expo/static/js/web/import-0207992f217dba0e98261e8896bbbbd3.js", "_expo/static/js/web/index-cf552ee994e658b681629d6b03e32ce8.js", "_expo/static/js/web/market-c76786b65fb476fe60810a7f6cce0425.js", "_expo/static/js/web/meta-bb0dfa79688711eda1a49fad2b630744.js", "_expo/static/js/web/movers-559b6865358f3caf95c0929d0e1f72a2.js", "_expo/static/js/web/mydecks-62ba9ba4ef2c9ccb9a264bf0944a66ed.js", "_expo/static/js/web/owner-8bd90ebf2db48c7ebf9cec506b18f5bf.js", "_expo/static/js/web/pick-7fe88e82758a4cdbaafb60196308c66d.js", "_expo/static/js/web/picks-946ed45e6cb9b79fd18e02545405a99c.js", "_expo/static/js/web/pnl-34f83c4f393eee41e5ee7fa9d14f47f6.js", "_expo/static/js/web/portfolio-8e4c259346a4c60825348317f6677db6.js", "_expo/static/js/web/poster-59bbe83af19922bda82d865ce2fb0667.js", "_expo/static/js/web/pro-1ebb55545f64663df1742434eb9cbe48.js", "_expo/static/js/web/promos-0d7c952877783269b1e0392b9d87be04.js", "_expo/static/js/web/report-38d376a3dab08ccc1652899b97c336c4.js", "_expo/static/js/web/reset-02943a4c45ab9fec8071021089e17090.js", "_expo/static/js/web/rewards-9c8c09df89ad7880e8c357b630bc1320.js", "_expo/static/js/web/sales-9330099b97fe6cff5888e4aed6d9e706.js", "_expo/static/js/web/scan-de8a80820277596c8608a166d99d135d.js", "_expo/static/js/web/search-5f82b2b53fd2408c7aba88def4eade04.js", "_expo/static/js/web/sell-715c61b3b893cb44584f3ae2edcac8f2.js", "_expo/static/js/web/selling-1d965a44de7ecab8ad0edef09d995544.js", "_expo/static/js/web/sets-df845d0a3eabc514c22ad849534392ea.js", "_expo/static/js/web/settings-052bec8c97a768427bb4f1f4f3775b37.js", "_expo/static/js/web/shop-9bc5c8bb682de72947257dd019d951b6.js", "_expo/static/js/web/signup-3d63613cfdee1ff67b63a67e76a6b319.js", "_expo/static/js/web/spin-72b4cfad11c20d56cd5e673eeeb81822.js", "_expo/static/js/web/sponsors-f52350c5dbfb208332a661481fdd96ac.js", "_expo/static/js/web/stats-ec002ab23f8dd9f053aa7ef1dff0e2b5.js", "_expo/static/js/web/store-9d67f3622bbb5e9f0bfdc77bb42023ac.js", "_expo/static/js/web/tools-5fd5e62fb0cc223f4989fe5dc1114cd1.js", "_expo/static/js/web/trade-f663504087abb10eab8e8fbd6d2fde59.js", "_expo/static/js/web/tradeqr-6b01eed93cb57be0d6824c508cea8cf4.js", "_expo/static/js/web/traders-a0bf47818fadae1981f0f94fab624a57.js", "_expo/static/js/web/trades-7efbc46631165db18ef4ace57c68ec6d.js", "_expo/static/js/web/verified-2f0eb2df4618ed0b1a5b782a598a5ed9.js", "_expo/static/js/web/watchlist-4ab616b651096e6c555a61a7b82faa9f.js"];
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

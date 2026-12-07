// OneMate: lets the home-screen app open without signal.
// Pages: the saved copy straight away (no waiting on the network to open), with a fresh copy saved behind it for next time;
// network first only for the reload onto a new version (?v=…, from src/update.js) or when nothing is saved yet.
// Built files (names change every build): saved copy first.
// Prices, your collection and TCGplayer card pictures come from other sites and are not touched here (your own photos are, below).
const CACHE = 'opm-v1';   // change to clear every phone's saved copy
const PHOTOS = 'opm-photos-v1';
// Every screen's code file of this build (filled in by build-web.sh). Saved as soon as this version installs, so the
// first tap on any screen opens it straight away instead of downloading its code first.
const PRECACHE = ["_expo/static/js/web/[id]-3029dc5eb56b94898e2368083c81b49f.js", "_expo/static/js/web/[id]-306d938327eccd5f7badb03411927f1d.js", "_expo/static/js/web/[id]-3cfe3a5d9df4a9e451652e16de15a018.js", "_expo/static/js/web/[id]-94e1bfa710d77f682455a650230321eb.js", "_expo/static/js/web/[id]-b791eb151fc14778072fea4f8e2ba460.js", "_expo/static/js/web/[id]-dead50d8b9b8982e309da22676aecd48.js", "_expo/static/js/web/[id]-e5a3f82ed5b3d0cede173c6691fb5b29.js", "_expo/static/js/web/[id]-f5062919bbba49457681e3556c704075.js", "_expo/static/js/web/[k]-f97b6643e52907d364ae6d96773608f7.js", "_expo/static/js/web/[row]-399f63227e878d54c33c9acf566512c5.js", "_expo/static/js/web/__common-92b46230f3ebfee1e6f70ab709f88f70.js", "_expo/static/js/web/__expo-metro-runtime-8c088df87a31e4e6accd81c554ec290d.js", "_expo/static/js/web/_layout-42f186c3bd186cfe932d7042fbb47c59.js", "_expo/static/js/web/_layout-ad6a26d486c0b1f7a184a14f7c73df0d.js", "_expo/static/js/web/about-67a2c643f7f210b02cc44ba1eedb5b23.js", "_expo/static/js/web/account-f3f90b28c44a4b062a488a7987eb60bc.js", "_expo/static/js/web/addcard-ee8fb61d9bd18f9567d4891607bc15cb.js", "_expo/static/js/web/binders-7ad032645f9c33735678c0b362fa2588.js", "_expo/static/js/web/binderscan-c23f07675a16097fc7d597bfa702995a.js", "_expo/static/js/web/deals-e81efdac9315278529ea719f6306de7a.js", "_expo/static/js/web/deck-4eefe9051e0ce0c38fe41cf3bb3df319.js", "_expo/static/js/web/decks-e666444e98fc7100e92e9f1e803ef4bf.js", "_expo/static/js/web/earn-79ef0121b75bf05aafd2fee8e26e4558.js", "_expo/static/js/web/entry-f1fa7529c016d4f142fe19dd9f635664.js", "_expo/static/js/web/help-6868e1b763825ee302089d05fdac29bf.js", "_expo/static/js/web/import-91ae8605235891ddc0bfdbb7131f9ccd.js", "_expo/static/js/web/index-9855885e43860294a7ebcd850a447e73.js", "_expo/static/js/web/market-bbb792412b4ca0ca3bb4666776e97043.js", "_expo/static/js/web/meta-61759ac02ee8c5a44c3bad5730ede484.js", "_expo/static/js/web/movers-bb4c353a5b596622c65f9a3de215bde8.js", "_expo/static/js/web/mydecks-eef6c55ba135689a35145cbbc4130352.js", "_expo/static/js/web/pick-ff5cb69ab1d448cd0d994b0c618e9454.js", "_expo/static/js/web/pnl-372132a4da7c9e44d7e74a536d65b8b3.js", "_expo/static/js/web/portfolio-8ebcba9ead8b5fb8255e10f9041ac4aa.js", "_expo/static/js/web/poster-9477ce94ebfaeb4816c4430fcc57deb1.js", "_expo/static/js/web/pro-b3a16b01640b3af4c2a965ecf0c931cf.js", "_expo/static/js/web/promos-1b025339417e3d7bf0376f594ee60087.js", "_expo/static/js/web/reset-f1ad64890afdf54e1268e5cda7dcadca.js", "_expo/static/js/web/rewards-c9a4efb5acfff3b6aa73bd8142c60067.js", "_expo/static/js/web/sales-3d20ba9447946d546478a3c4d1e07ed4.js", "_expo/static/js/web/scan-c6cac9ba55b424a0cf8d272f835058ce.js", "_expo/static/js/web/search-47002005b21770abb4fa2b1be1adda82.js", "_expo/static/js/web/sell-bc2fcff77880b20fa15df152fd94f4b9.js", "_expo/static/js/web/selling-02e04945177532a3397064f5e7166931.js", "_expo/static/js/web/sets-1c3b7a6ad0bc85e89e3184246c918b1b.js", "_expo/static/js/web/settings-563a97c49d8b1da92bfa5d0f29bd7001.js", "_expo/static/js/web/shop-385854848ad2ec40601a40818f644b5b.js", "_expo/static/js/web/spin-defb03f8d6f9184626ba8a9465b027d8.js", "_expo/static/js/web/stats-a6a7ca958fe5d0316d0e1816b781af41.js", "_expo/static/js/web/store-83704c1fb05302c24d7576e76d164eaf.js", "_expo/static/js/web/tools-73e7b029dcbd66b4900d21419a1ad542.js", "_expo/static/js/web/trade-3874d85041d71cf4cd2b63d0d3350aef.js", "_expo/static/js/web/tradeqr-0c819f677b75a37facb87b30494bd82f.js", "_expo/static/js/web/traders-db6273ca050fae155abd1049fd7f6ced.js", "_expo/static/js/web/trades-92d2bcfbd2a552eb85bcfdbd45702639.js", "_expo/static/js/web/watchlist-ffad70c8439e879e6725a60ebc7a3763.js"];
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

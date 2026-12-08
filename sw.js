// OneMate: lets the home-screen app open without signal.
// Pages: the saved copy straight away (no waiting on the network to open), with a fresh copy saved behind it for next time;
// network first only for the reload onto a new version (?v=…, from src/update.js) or when nothing is saved yet.
// Built files (names change every build): saved copy first.
// Prices, your collection and TCGplayer card pictures come from other sites and are not touched here (your own photos are, below).
const CACHE = 'opm-v1';   // change to clear every phone's saved copy
const PHOTOS = 'opm-photos-v1';
// Every screen's code file of this build (filled in by build-web.sh). Saved as soon as this version installs, so the
// first tap on any screen opens it straight away instead of downloading its code first.
const PRECACHE = ["_expo/static/js/web/[id]-167d0094cfb053b7fedf338204409673.js", "_expo/static/js/web/[id]-87b490baf6840ab6fabda1032dfc0003.js", "_expo/static/js/web/[id]-9ebf692160427cfcb957ea53ffecbc8d.js", "_expo/static/js/web/[id]-bc3b837f268e19c1009f2a81793f99de.js", "_expo/static/js/web/[id]-bd506f4228ee40fae7ae07f9f7ed5fa9.js", "_expo/static/js/web/[id]-ce40880f2d2cca766dd0d4f1c0792480.js", "_expo/static/js/web/[id]-d73780ddb4f028abc63a16cbd441b9e9.js", "_expo/static/js/web/[id]-dcd84291d06a83ae86f463d1eaacf566.js", "_expo/static/js/web/[k]-9e74375f9e0702c484198ae4aac87ead.js", "_expo/static/js/web/[row]-6d6be9da3b1e76f302c90857bfb15b48.js", "_expo/static/js/web/__common-ccd69dc8050da349aaac004d8a7a0fcc.js", "_expo/static/js/web/__expo-metro-runtime-8c088df87a31e4e6accd81c554ec290d.js", "_expo/static/js/web/_layout-02eb89fb315fe5a4b119b55f1a34f231.js", "_expo/static/js/web/_layout-f63ff9d19fbc8110de5605b0b936a6c5.js", "_expo/static/js/web/about-7df9c78d7e1d1dfa558ab838d7df75df.js", "_expo/static/js/web/account-dba77a4a2db24cd11bac68f0d21c3d33.js", "_expo/static/js/web/addcard-b940f3c63ad7c340b4a0e3bda177d4cb.js", "_expo/static/js/web/binders-0a31bf894fdee3a288fe6e64bebacd76.js", "_expo/static/js/web/binderscan-8cb3fdf65d4a5ef973b470b670593c59.js", "_expo/static/js/web/deals-cafe81056373f78590ab2d5456405ff0.js", "_expo/static/js/web/deck-48420d539e4ca3c068deb6529c0c1005.js", "_expo/static/js/web/decks-57ab98758caa24989001bdfb848f5db9.js", "_expo/static/js/web/earn-279f74ee14e01c5ca303c5164d34dd72.js", "_expo/static/js/web/entry-7a4977fd19db56b30c3fe5827328ee90.js", "_expo/static/js/web/help-7a035670285e4a1299f54aa7ae962357.js", "_expo/static/js/web/import-b75dceecba7bb246dcf5e9f3eee3ee0a.js", "_expo/static/js/web/index-74027aa4c882d6839f6f64b591e704a4.js", "_expo/static/js/web/market-9e8aa55e7bcf1c02d642a8038aaaec9f.js", "_expo/static/js/web/meta-c6a44637c49d5f5e35c25158ae0af8c2.js", "_expo/static/js/web/movers-c29c8f5b71df72c85e93fd1884f3f184.js", "_expo/static/js/web/mydecks-89900f161ef1feaee674ffe1d8851a3d.js", "_expo/static/js/web/pick-0fb7ea97e352f209b01071e04281416f.js", "_expo/static/js/web/pnl-7f39184d6203ad8d6c6d81dc3028d703.js", "_expo/static/js/web/portfolio-711856b850f18fdd10b0eb9f47f25126.js", "_expo/static/js/web/poster-3b3623f100da0ba6b4f4068e44fbde91.js", "_expo/static/js/web/pro-6783b194c6dd5d39a8289c8edb29dd16.js", "_expo/static/js/web/promos-4a8281458fbdcdb7e52aa057fdcc48fa.js", "_expo/static/js/web/report-acd0dfcf26bd734d253a8a289ac2bc34.js", "_expo/static/js/web/reset-d73e4761561e1d64068c075978b72208.js", "_expo/static/js/web/rewards-1c033e0f3f9c636c112d44b387a3f596.js", "_expo/static/js/web/sales-1022015b0a4d223cac605dc61af51ba4.js", "_expo/static/js/web/scan-faa91435f27290b67c42dca7ae9091f9.js", "_expo/static/js/web/search-b330886be9736ea095e12985f0b7ca09.js", "_expo/static/js/web/sell-b5c0414eea2d39e7848077d659a1d055.js", "_expo/static/js/web/selling-d792f9e3ceda53c47003f7666d2a6e07.js", "_expo/static/js/web/sets-c8ad4e85d4cc0ffa0a5ff3fc0135440c.js", "_expo/static/js/web/settings-ba535a8f6150d3e5e71ebd6a1429f7cb.js", "_expo/static/js/web/shop-a23652977d2096d328b0467fe4b6be81.js", "_expo/static/js/web/signup-79c6534e73652d1ec994bc57920149ea.js", "_expo/static/js/web/spin-d5d461da76fdf2370963ca1b07343b26.js", "_expo/static/js/web/stats-54d4cbc3b3bf7ab34dec72ff4d49ba6c.js", "_expo/static/js/web/store-401acc047485a33912715186806b98e8.js", "_expo/static/js/web/tools-be6895e63a33817bbe14cb4ee30b1edf.js", "_expo/static/js/web/trade-5d0a298fb377e246a4f463f944cab255.js", "_expo/static/js/web/tradeqr-60f688da0741b055d4847cf01e5369d6.js", "_expo/static/js/web/traders-c760d89b7a8cab86f5bef6a730a29ee2.js", "_expo/static/js/web/trades-6ab7d07b622f52a87026261ef72841d0.js", "_expo/static/js/web/watchlist-7d5a686cba94c3a323c8974a3a1d77b4.js"];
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

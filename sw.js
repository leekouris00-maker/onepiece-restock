// OneMate: lets the home-screen app open without signal.
// Pages: the saved copy straight away (no waiting on the network to open), with a fresh copy saved behind it for next time;
// network first only for the reload onto a new version (?v=…, from src/update.js) or when nothing is saved yet.
// Built files (names change every build): saved copy first.
// Prices, your collection and TCGplayer card pictures come from other sites and are not touched here (your own photos are, below).
const CACHE = 'opm-v1';   // change to clear every phone's saved copy
const PHOTOS = 'opm-photos-v1';
// Every screen's code file of this build (filled in by build-web.sh). Saved as soon as this version installs, so the
// first tap on any screen opens it straight away instead of downloading its code first.
const PRECACHE = ["_expo/static/js/web/[id]-12e8c4c7f011b2bcc8ddc68228eedb35.js", "_expo/static/js/web/[id]-199007b6381430d09d05bec1cbccbd73.js", "_expo/static/js/web/[id]-29b338ab62abdc8a06c7dfba7cea3295.js", "_expo/static/js/web/[id]-3ab165ac44be115938dc68b2cb52742d.js", "_expo/static/js/web/[id]-42cd301d150ec156bbf92e28594696c7.js", "_expo/static/js/web/[id]-6dbcef89076e387fc0fa775cf80b15a6.js", "_expo/static/js/web/[id]-8329ca66b91cba7b2d63a2fe44fcff94.js", "_expo/static/js/web/[id]-d254bcf4e82960dbf259493a7d80f2b4.js", "_expo/static/js/web/[k]-f4ba4dfd4a43054cce1533e9e5bd2397.js", "_expo/static/js/web/__common-c1466da87ce00ab14f11f65f4a3816ed.js", "_expo/static/js/web/__expo-metro-runtime-8c088df87a31e4e6accd81c554ec290d.js", "_expo/static/js/web/_layout-306f2644951fa755841492c23f7a9b78.js", "_expo/static/js/web/_layout-44fe5e871f7cf28b43e435c235c1de58.js", "_expo/static/js/web/about-024e6e5a6ed1c6f27d65c49157b5ae23.js", "_expo/static/js/web/account-611bda0177b5f3903235d9adc5e501d7.js", "_expo/static/js/web/addcard-279248aa1fe53e3855d585537ee8aa03.js", "_expo/static/js/web/binders-80655a22f473fa3c0de67849d983af5f.js", "_expo/static/js/web/binderscan-374d277ff5fd2854db1f59d5779b8582.js", "_expo/static/js/web/deals-1daae89d0f436cb4fc01e6a37e7fdb78.js", "_expo/static/js/web/deck-c4669ebf83e2e8cc9e2f25e41df2414b.js", "_expo/static/js/web/decks-b96d38e28de81a8cb5ca09aece507b89.js", "_expo/static/js/web/earn-39d17d8151a05b61513a715ae7e43cfb.js", "_expo/static/js/web/entry-188e0b0a36a645319153008ab86df47c.js", "_expo/static/js/web/help-cf898d7d79176cfb8f46112890253f41.js", "_expo/static/js/web/import-d1a8a312360ab7b873572efcbe8eec96.js", "_expo/static/js/web/index-2866c5ffe658ef423e6e5005b88fad7b.js", "_expo/static/js/web/market-643e05607f9ec74c5f5ce6b5a07ed5b6.js", "_expo/static/js/web/meta-8fa26e15c8aa95f6ec45bbaa5d5a8dea.js", "_expo/static/js/web/movers-797e800fbcfecd1ceddc279318cdb829.js", "_expo/static/js/web/mydecks-bdbd667838343f8e07ce0112ad3189c1.js", "_expo/static/js/web/pick-1f8b84d746c1e8f27f010614a7c38ecc.js", "_expo/static/js/web/pnl-ac8c4be8a7fd7d874f7ea7cb5877830d.js", "_expo/static/js/web/portfolio-824b5ec341f9693cde189948f8271de7.js", "_expo/static/js/web/poster-dfc7e171f51df8213850ccd96171565f.js", "_expo/static/js/web/pro-7f7a6c0a23ddded7177deeaaa16a80a6.js", "_expo/static/js/web/promos-85785069dfda1725349569c28ac833f5.js", "_expo/static/js/web/rewards-ed750049e64866ce7607b89edb8ed5ef.js", "_expo/static/js/web/sales-651f269fbfef2c5ec458ee3b36990a5a.js", "_expo/static/js/web/scan-88c461d07666b228be8660d2232fd7f7.js", "_expo/static/js/web/search-55cd354bc5f876093d98fc828b45a6fe.js", "_expo/static/js/web/sell-53fd251e98074f04cfa8cad4eee57271.js", "_expo/static/js/web/selling-2dd994b7bae66d6de40f9fc4b6d11c57.js", "_expo/static/js/web/sets-77b9d3a4475766a4e3074a8de3b80840.js", "_expo/static/js/web/settings-f9a7d2402459c01e47b23c8625025461.js", "_expo/static/js/web/shop-e5acc101652d2c34abecfd937d3a05ba.js", "_expo/static/js/web/spin-5715fc7d2686e23d15544d1ef7cea9a0.js", "_expo/static/js/web/stats-144214deab0081fdf536e4a9f5dfd24e.js", "_expo/static/js/web/store-5374f51d62697e1c4751c425ab71ce37.js", "_expo/static/js/web/tools-5bb751ef9b40b4dcbe9293a3d774ee7a.js", "_expo/static/js/web/trade-2758c32140d211f736d4b80b6ee0a9f7.js", "_expo/static/js/web/tradeqr-df6dc89b8b8afce48b9cabc3363d20f3.js", "_expo/static/js/web/traders-7eb422be7ad5b677105e4f3f6fec308b.js", "_expo/static/js/web/trades-70873bc2798bd221d5d3986e7e081dd6.js", "_expo/static/js/web/watchlist-39955d2f4379626f338408a068fd22ff.js"];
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

// OneMate: lets the home-screen app open without signal.
// Pages: the saved copy straight away (no waiting on the network to open), with a fresh copy saved behind it for next time;
// network first only for the reload onto a new version (?v=…, from src/update.js) or when nothing is saved yet.
// Built files (names change every build): saved copy first.
// Prices, your collection and TCGplayer card pictures come from other sites and are not touched here (your own photos are, below).
const CACHE = 'opm-v1';   // change to clear every phone's saved copy
const PHOTOS = 'opm-photos-v1';
// Every screen's code file of this build (filled in by build-web.sh). Saved as soon as this version installs, so the
// first tap on any screen opens it straight away instead of downloading its code first.
const PRECACHE = ["_expo/static/js/web/[id]-042ffdbace72de863f764e3171ee42e8.js", "_expo/static/js/web/[id]-2f1d7166cfb38e080e7ffbbdd0fefaeb.js", "_expo/static/js/web/[id]-50f5bbfe4dd7d5c84260e620afd15cfe.js", "_expo/static/js/web/[id]-62ec77ece22bde4593ad2c33244ecfa9.js", "_expo/static/js/web/[id]-7359896fcaf0d57510452f05038e76aa.js", "_expo/static/js/web/[id]-d21e82ea57095d1feb5b5ee178f4b060.js", "_expo/static/js/web/[id]-d8858390b6b288a119aefcd015638903.js", "_expo/static/js/web/[id]-db99263d4053546a6bc0d642da1a75ab.js", "_expo/static/js/web/[k]-6cdcc6072c816015de657a9198063324.js", "_expo/static/js/web/__common-0157bcfda9a859789076095059ad63d5.js", "_expo/static/js/web/__expo-metro-runtime-8c088df87a31e4e6accd81c554ec290d.js", "_expo/static/js/web/_layout-44fe5e871f7cf28b43e435c235c1de58.js", "_expo/static/js/web/_layout-eaffe5a7a5b74b9c607b11eb3a036a7f.js", "_expo/static/js/web/about-3dd3aa8ff659d649b0f0632e1c4dca49.js", "_expo/static/js/web/account-a3f0ed0ee5f8025dff8a99ab3a623018.js", "_expo/static/js/web/addcard-279248aa1fe53e3855d585537ee8aa03.js", "_expo/static/js/web/binders-0e305a1f117da18fa1284286cf38be6a.js", "_expo/static/js/web/binderscan-74acdac08be6df620f1a9770daa358ae.js", "_expo/static/js/web/deals-7690d127d5c6f03f19b3152f61716f4b.js", "_expo/static/js/web/deck-192cbaa7e1b3828f011f9883663d1ded.js", "_expo/static/js/web/decks-b96d38e28de81a8cb5ca09aece507b89.js", "_expo/static/js/web/earn-0489264755bddb2cca6d5c832b739fa4.js", "_expo/static/js/web/entry-881ffaf37bc3f9535e16e8b20754d9b4.js", "_expo/static/js/web/help-1cd12f4e7e664f39d8941eeeb3af574b.js", "_expo/static/js/web/import-063625c3bdeacb66732562eab85480bb.js", "_expo/static/js/web/index-ca83648ce1c186a3ba26a5af1d6bd4f0.js", "_expo/static/js/web/market-ef5f01f394ffd56a90ec8ad85d3e0b67.js", "_expo/static/js/web/meta-8fa26e15c8aa95f6ec45bbaa5d5a8dea.js", "_expo/static/js/web/movers-b8b153789ae7dcbf37eeac84ff022bf0.js", "_expo/static/js/web/mydecks-c5d3ccbd998ba21c7a736c11c889fa0c.js", "_expo/static/js/web/pick-a993ce64ec167ee29aba1ae0d7a6a87b.js", "_expo/static/js/web/pnl-ac8c4be8a7fd7d874f7ea7cb5877830d.js", "_expo/static/js/web/portfolio-477b1148ebf7548a9e81abf679a0b4a2.js", "_expo/static/js/web/poster-faba69e2b49d9dcdebeff6d09f59dc4d.js", "_expo/static/js/web/pro-0ce93235c0f67d958e1c61ae483e08e9.js", "_expo/static/js/web/promos-85785069dfda1725349569c28ac833f5.js", "_expo/static/js/web/rewards-355b34b366081e043426dfa1ac59524c.js", "_expo/static/js/web/sales-d3c57bc1826803eb780240b55010478d.js", "_expo/static/js/web/scan-6a1b0e7d4c554a3242dce716fa893c21.js", "_expo/static/js/web/search-f2172cb05522909c5aa053bb4a2e5ff4.js", "_expo/static/js/web/sell-bcf8872c972984377c410bb049268752.js", "_expo/static/js/web/selling-f617364bb00d52f6e1d158c36d347f07.js", "_expo/static/js/web/sets-cb01cb8f4576dcd3cc943fe76c05ca0f.js", "_expo/static/js/web/settings-59a649579021a05b8f09b35f8ae53e55.js", "_expo/static/js/web/shop-11b4e7d9a0cb6d8fe590b957546edc04.js", "_expo/static/js/web/spin-5715fc7d2686e23d15544d1ef7cea9a0.js", "_expo/static/js/web/stats-144214deab0081fdf536e4a9f5dfd24e.js", "_expo/static/js/web/store-6a04185b54db30f31f2e2d1aed5d2645.js", "_expo/static/js/web/tools-5bb751ef9b40b4dcbe9293a3d774ee7a.js", "_expo/static/js/web/trade-ad50d7261e383c181df4ea7cc4fcd6dc.js", "_expo/static/js/web/tradeqr-a931fc9b1fd123e06bba509404c85cdd.js", "_expo/static/js/web/traders-73ab2be061d96def2f51471851dfdb34.js", "_expo/static/js/web/trades-5a26784539922ae0d04d4e5341ff03e3.js", "_expo/static/js/web/watchlist-4f5dc95df974cd97fc2919a4be1b2afb.js"];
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

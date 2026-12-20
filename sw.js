// OneMate: lets the home-screen app open without signal.
// Pages: the saved copy straight away (no waiting on the network to open), with a fresh copy saved behind it for next time;
// network first only for the reload onto a new version (?v=…, from src/update.js) or when nothing is saved yet.
// Built files (names change every build): saved copy first.
// Prices, your collection and TCGplayer card pictures come from other sites and are not touched here (your own photos are, below).
const CACHE = 'opm-v1';   // change to clear every phone's saved copy
const PHOTOS = 'opm-photos-v1';
// Every screen's code file of this build (filled in by build-web.sh). Saved as soon as this version installs, so the
// first tap on any screen opens it straight away instead of downloading its code first.
const PRECACHE = ["_expo/static/js/web/[id]-08c7e8184f2b5d2cc56cd7150f4dc16b.js", "_expo/static/js/web/[id]-146439afec53ff1d60591a2b010e9613.js", "_expo/static/js/web/[id]-4d09c3b48901f201de0a31107fdec556.js", "_expo/static/js/web/[id]-53ab77d1a87a9d6a32fb1b430ab44322.js", "_expo/static/js/web/[id]-bd84a07605ad752d2283618459ec79ea.js", "_expo/static/js/web/[id]-c7d081d9dacb4c9a984ccf6eefcd5059.js", "_expo/static/js/web/[id]-da6a80eac62d4181f9feffb5d5647cc3.js", "_expo/static/js/web/[id]-e70cf28bf09f39501907b7826d4795a6.js", "_expo/static/js/web/[k]-8e68a23ac4951a9c0598f10d6b0c1488.js", "_expo/static/js/web/[row]-a1481f3dcc3e8bdd193a2395fc15f94f.js", "_expo/static/js/web/__common-e8130e25c94c70a98f0bbe02204641c7.js", "_expo/static/js/web/__expo-metro-runtime-8c088df87a31e4e6accd81c554ec290d.js", "_expo/static/js/web/_layout-d4b179c368d4211d453188253a6f1c94.js", "_expo/static/js/web/_layout-fe0e30a72d6f11801af0498f9315a44e.js", "_expo/static/js/web/about-f6d326c6e7712124a4563233dcf4d0f0.js", "_expo/static/js/web/account-8fd8bebb70bf52a1aa40ed817543370d.js", "_expo/static/js/web/addcard-4730d00f2a7571675bdd4861f27fc91e.js", "_expo/static/js/web/binders-8cab37466beb277579f6e0c0e8ec65b6.js", "_expo/static/js/web/binderscan-feb9a0cf197475610fd45c9affbbbf4d.js", "_expo/static/js/web/check-35e8fe17a3cd265baea203d156d5fe43.js", "_expo/static/js/web/consign-a0747a437d4eb77cb61b402630ec2eb7.js", "_expo/static/js/web/deals-f784defa556eedc65de6c118bca79f34.js", "_expo/static/js/web/deck-0f7df61c7951198c9683465abacee940.js", "_expo/static/js/web/decks-a6b178fdd7f7a2eabc8ad3869529bcd2.js", "_expo/static/js/web/desk-61b9966d144821b3862a315712bda001.js", "_expo/static/js/web/earn-9ed22022a1ec7d46649df8377e28ea81.js", "_expo/static/js/web/entry-18e0e1ae224d0e7e16b7b4da3b0220b5.js", "_expo/static/js/web/fx-f9bb49a88cd847b91b6778b77259f134.js", "_expo/static/js/web/help-8d8ec41db57af1aad4799bc822c3f072.js", "_expo/static/js/web/history-df54dc5e130d4c7518da25fed68ac978.js", "_expo/static/js/web/import-f2c9f124e8418605d756ea4c7d001932.js", "_expo/static/js/web/index-aa2357b09b8370ec4ca061596749b18a.js", "_expo/static/js/web/market-2c611d85f92149d7c1ba027a205b428c.js", "_expo/static/js/web/meta-4f86cd484e88960c030a194eb5705b68.js", "_expo/static/js/web/movers-44beab2f76aa70c364432b7d9b58dcef.js", "_expo/static/js/web/mydecks-390344ae39508fec9fccb17dd6774ee5.js", "_expo/static/js/web/pick-ed003a4fbfdeacbae9b9c25bf9d9851c.js", "_expo/static/js/web/picks-9c191ba6310efb48fade9b1d43dcd4b6.js", "_expo/static/js/web/pnl-194bb02774c135677eb8ac48c21b7459.js", "_expo/static/js/web/portfolio-4376d2258d01e1f276692bd0ca7f89df.js", "_expo/static/js/web/poster-b85cacfaf1d774dea12376c48164161d.js", "_expo/static/js/web/pro-123470985b5c05fa454db52731dbfeeb.js", "_expo/static/js/web/promos-13bccfe5089e4b244743e28881ec570b.js", "_expo/static/js/web/report-7e5d0648c5a4f4323925779f1e41cd12.js", "_expo/static/js/web/reset-d6429aff52f7ca050df1e79823590f08.js", "_expo/static/js/web/rewards-ddb13b41c438a58fa215be94f7994363.js", "_expo/static/js/web/sales-bbf7abaa4054c010bb81aeaa4f7bf245.js", "_expo/static/js/web/scan-b6f128e1caa2c15d62012a7a92a61eb4.js", "_expo/static/js/web/search-8c559db42779470d6f1c5500b36b83cf.js", "_expo/static/js/web/sell-18751580a45292d94caa9db08fbbd7bf.js", "_expo/static/js/web/selling-ac3267015b0538fdf3253a9acf25fc73.js", "_expo/static/js/web/sets-1eeb7dc5724b945eb7893189b7fd4d36.js", "_expo/static/js/web/settings-7d730f02ef3b73b7514fb61aff9b8c04.js", "_expo/static/js/web/shop-d09c5823b0f8b2e15266ca4250f90bba.js", "_expo/static/js/web/signup-429cc6e55eea57dc68a91aeb491f6ea5.js", "_expo/static/js/web/spin-05ef425c3553b01efd59cabae116e805.js", "_expo/static/js/web/sponsors-4625a0237c3c4ceb497977e22b4607c6.js", "_expo/static/js/web/stats-f6a93f63024cd49c84271ff9a829c78f.js", "_expo/static/js/web/store-10874937dda7eb6903d1499b5b9120ea.js", "_expo/static/js/web/tools-c71c8a4a3da3ce2fc80bdff73d3b5f0f.js", "_expo/static/js/web/trade-b84d95e0c4aff766c1eafefb16025c72.js", "_expo/static/js/web/tradeqr-888d9ad47fdf3778a8dac0dcc2da4831.js", "_expo/static/js/web/traders-32f1f5ddc24fc10e6e7315639b91ddf3.js", "_expo/static/js/web/trades-d052715a633e6cd315ffe4bb539c954b.js", "_expo/static/js/web/verified-9a389c3f6ed5c529cf563388494b7a5f.js", "_expo/static/js/web/watchlist-d044ee2b02e2ef19d7f1d97a4dcc1579.js"];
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

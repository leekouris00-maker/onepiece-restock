// OneMate: lets the home-screen app open without signal.
// Pages: the saved copy straight away (no waiting on the network to open), with a fresh copy saved behind it for next time;
// network first only for the reload onto a new version (?v=…, from src/update.js) or when nothing is saved yet.
// Built files (names change every build): saved copy first.
// Prices, your collection and TCGplayer card pictures come from other sites and are not touched here (your own photos are, below).
const CACHE = 'opm-v1';   // change to clear every phone's saved copy
const PHOTOS = 'opm-photos-v1';
// Every screen's code file of this build (filled in by build-web.sh). Saved as soon as this version installs, so the
// first tap on any screen opens it straight away instead of downloading its code first.
const PRECACHE = ["_expo/static/js/web/[id]-1a9edf1b958f72b57432ee2d86ed6a58.js", "_expo/static/js/web/[id]-4790f047be35b6a45bcb6ce3d677ae8a.js", "_expo/static/js/web/[id]-6636ca1f28e5900e309718894b8f0b43.js", "_expo/static/js/web/[id]-9807d95e55f12f247cd5186e4bfcc306.js", "_expo/static/js/web/[id]-b19cfe9b6babe177cc550a42519ebd33.js", "_expo/static/js/web/[id]-ead4757db9b2dc43e7f3ae559a364bd2.js", "_expo/static/js/web/[id]-f068e4a456ab138c5e94763de8b4d51e.js", "_expo/static/js/web/[id]-f2e762d3df88a5c78a50082cf96bd857.js", "_expo/static/js/web/[k]-f918758ca2159e899ee089292c9b1921.js", "_expo/static/js/web/[row]-a8872047da1c8e724e61171695b5a7d1.js", "_expo/static/js/web/__common-88ed9a2022f55085c7096dd1f8af5a0e.js", "_expo/static/js/web/__expo-metro-runtime-8c088df87a31e4e6accd81c554ec290d.js", "_expo/static/js/web/_layout-424dab6dbf3d3d9587fe2ab06bcf95a2.js", "_expo/static/js/web/_layout-ee49f2a19305b2048c92607de61ac455.js", "_expo/static/js/web/about-c279ff8569036192c5f9f6567057172a.js", "_expo/static/js/web/account-1c53c86e2a580831b11ceebfa43a5176.js", "_expo/static/js/web/addcard-57f8653552c3f0edac11f8ce5a0efa9f.js", "_expo/static/js/web/binders-9d366439b534808d2f8cc458d1c08a0f.js", "_expo/static/js/web/binderscan-7b6320a1736efe45a9a760c126c77843.js", "_expo/static/js/web/deals-b56a1b4b9baefe5da9f4e1e3ac8bcbc7.js", "_expo/static/js/web/deck-7274cef2e95b51a869f0c1d603019364.js", "_expo/static/js/web/decks-7226e7aa910e58d750f5eddd8828e2da.js", "_expo/static/js/web/earn-2575180f8411e076c12239c6183fdcce.js", "_expo/static/js/web/entry-b1fdd78ab7530b4ad558fd2c6de370b8.js", "_expo/static/js/web/help-f9ffd00986856b201759d6c378a1426d.js", "_expo/static/js/web/import-e5227ffdb1fa8f91f0fac23575c79ac9.js", "_expo/static/js/web/index-94b0a2209a038b2104fbc14277808b9a.js", "_expo/static/js/web/market-01bc3d72d616b571ad571c9423cc1644.js", "_expo/static/js/web/meta-cd48161ee283bda4f2fb8b837adf0a31.js", "_expo/static/js/web/movers-d33d701769d59c84fe4aeab394052e4f.js", "_expo/static/js/web/mydecks-6129a1fc8e6bbccca66e1d75febaf524.js", "_expo/static/js/web/pick-2f161181632e0e0f5c7e99a666008db1.js", "_expo/static/js/web/pnl-f371208d3bb0a8fcd20ac92e29ef4147.js", "_expo/static/js/web/portfolio-b1a81cc2cba73c51548960b6c4b56786.js", "_expo/static/js/web/poster-734c7733241821d09b1ccde210789583.js", "_expo/static/js/web/pro-0ab18a01a7ce3bb156fa0432cc3dfe13.js", "_expo/static/js/web/promos-85dded7e9dfc01fa90fc887a3795e570.js", "_expo/static/js/web/report-3324e8c0dc277192250a97d5dd3fb85c.js", "_expo/static/js/web/reset-687d9b0a49e801b15160ca2debc9ff05.js", "_expo/static/js/web/rewards-a9352770b7265ac300e9a55a70b1360e.js", "_expo/static/js/web/sales-bfe3414c81edd27f5ca0f2ba63c641b8.js", "_expo/static/js/web/scan-f661c14336290bb548d895b49adeb6b2.js", "_expo/static/js/web/search-62c62f042b16ac80f9f6d95f2b05d7c3.js", "_expo/static/js/web/sell-caa557205ae799730ec4c97a15936480.js", "_expo/static/js/web/selling-958041be6d667b6915f2e4009e92bbfa.js", "_expo/static/js/web/sets-8ff4565f2f9adfa048120f3a21817c67.js", "_expo/static/js/web/settings-1eb5f6858372e0a8f1543e6951494e6a.js", "_expo/static/js/web/shop-f6be1c41002224d8795d03f076868bd3.js", "_expo/static/js/web/signup-337ee4cb0b6627d9785bfcabe1f79a9e.js", "_expo/static/js/web/spin-4ca1799d463ac21f82ce17a56bed2d96.js", "_expo/static/js/web/sponsors-1bea28032386e51a188405d943b7c510.js", "_expo/static/js/web/stats-8fe18078666837b6f851cffd0713be46.js", "_expo/static/js/web/store-7bf336f94f9f9ccbc574d23403b7892d.js", "_expo/static/js/web/tools-4724939974480c9f1db52e0ca3491134.js", "_expo/static/js/web/trade-91ba4cf5f27880c2611859b4438af17a.js", "_expo/static/js/web/tradeqr-66d6a2e4f243a57d50f0940bb8b286a7.js", "_expo/static/js/web/traders-4444e441492fdd47958f4501a5ada993.js", "_expo/static/js/web/trades-0e9379232258fe3d933ae0f792590a2c.js", "_expo/static/js/web/watchlist-bc3dde7577f2627c2c3bad3602f96187.js"];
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

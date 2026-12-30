// OneMate: lets the home-screen app open without signal.
// Pages: the saved copy straight away (no waiting on the network to open), with a fresh copy saved behind it for next time;
// network first only for the reload onto a new version (?v=…, from src/update.js) or when nothing is saved yet.
// Built files (names change every build): saved copy first.
// Prices, your collection and TCGplayer card pictures come from other sites and are not touched here (your own photos are, below).
const CACHE = 'opm-v1';   // change to clear every phone's saved copy
const PHOTOS = 'opm-photos-v1';
// Every screen's code file of this build (filled in by build-web.sh). Saved as soon as this version installs, so the
// first tap on any screen opens it straight away instead of downloading its code first.
const PRECACHE = ["_expo/static/js/web/+not-found-fa49a4c30fa3931df04330bc56033313.js", "_expo/static/js/web/[id]-41fc9f8a82412e88363c5be997fcfd7e.js", "_expo/static/js/web/[id]-424d55cdecf7a5f63a231c32d58e187f.js", "_expo/static/js/web/[id]-50ea84fff34bec244f98c7bb467413e2.js", "_expo/static/js/web/[id]-73465f2b1676f574eb8efab7cc0fc766.js", "_expo/static/js/web/[id]-82a51ee4907d6c5f0097d4a6534d20d0.js", "_expo/static/js/web/[id]-cda00c69d92e507dfdc45ef7d1f18599.js", "_expo/static/js/web/[id]-d68051ff8d2b819d2cf4dbc6046d0c80.js", "_expo/static/js/web/[id]-e3c98e485d2553b446c4c36bac2279db.js", "_expo/static/js/web/[id]-e8a9a519d0840c0db8f1d6533bef12df.js", "_expo/static/js/web/[k]-875f74a3f1c8547ae4df1632b691b158.js", "_expo/static/js/web/[row]-048669b5d4c2dd30dd41c508f92c8587.js", "_expo/static/js/web/__common-d3c44c013a46795c0132b89b540e1614.js", "_expo/static/js/web/__expo-metro-runtime-8c088df87a31e4e6accd81c554ec290d.js", "_expo/static/js/web/_layout-6ad5e3aa08bb15d728453b6031d71b82.js", "_expo/static/js/web/_layout-ddf07172b52ff3fb2e2067a5d6e8d296.js", "_expo/static/js/web/about-58196c6072a81c3895b451af831c9901.js", "_expo/static/js/web/account-a5496671fb5db5819b8662c749d843e4.js", "_expo/static/js/web/addcard-d5d093ae0417032cc28ff130d73177b4.js", "_expo/static/js/web/binders-f88fa9076ea88529c74ece547ca56998.js", "_expo/static/js/web/binderscan-d117f6165dd87c23b435706bfe07578f.js", "_expo/static/js/web/check-9d5113e6dd11cb7a2352995f071947c9.js", "_expo/static/js/web/consign-1f4a1cabd3e0f01fab0dfc90364cd9c9.js", "_expo/static/js/web/deals-d021f9f3cc65548a0a700e59427b7530.js", "_expo/static/js/web/deck-811799a746c365d5df843bb8e49efb94.js", "_expo/static/js/web/decks-c49c6dce65ab64af1900ab5d2cc4ed95.js", "_expo/static/js/web/desk-4bb1236cc9073f691a650ead09d4934d.js", "_expo/static/js/web/earn-8337708f2f6956605f263625dbbb88a8.js", "_expo/static/js/web/entry-7ebe24c45b43cb03402cc3047142e839.js", "_expo/static/js/web/fakes-d8cd7eaa2246a34c167b6fd133ddefb5.js", "_expo/static/js/web/fx-99e38d0f75a078d58df73113780e0ee4.js", "_expo/static/js/web/help-afc85dcce6fd47b1757c64581aa73741.js", "_expo/static/js/web/history-f9642fecb95794634a47664a1b4c10a8.js", "_expo/static/js/web/import-55ba5eb08b1c88270b5ddd10c053d31d.js", "_expo/static/js/web/index-658b7d644e00a126dd7e343084dce735.js", "_expo/static/js/web/jsQR-fd303b1f41362d3653c97b940657e370.js", "_expo/static/js/web/market-7122dc47e57a4d32697f78c3c3e84767.js", "_expo/static/js/web/meta-65553bed19399bd44b40ab2cf8332db9.js", "_expo/static/js/web/movers-818e27fe21f4a75c0d7ee8f56dc045e5.js", "_expo/static/js/web/mydecks-87ce50b83ddebd5330e2e67e7ad7814e.js", "_expo/static/js/web/owner-60f56a66027ad871feb8c18aee4aa7ed.js", "_expo/static/js/web/pick-87a86d83165b13a2c09734d3f1b8a5c8.js", "_expo/static/js/web/picks-e6d2ac79f99c14f1fc986a46c70a8793.js", "_expo/static/js/web/pnl-119017a9bcae68f9c3a3e1cef0711ccd.js", "_expo/static/js/web/portfolio-7198fbe0d7eb995ef7b1e32150b39097.js", "_expo/static/js/web/poster-bb6be8155b63b5eef59bebf5ffd4ba23.js", "_expo/static/js/web/pro-aa6a020a4ef4fecee0779652d0ccb8e4.js", "_expo/static/js/web/promos-bd55bdb1d772abe421acda103af278f7.js", "_expo/static/js/web/reset-cbd27dce8ad9794e684c33da6a9aafd1.js", "_expo/static/js/web/rewards-073386fcc57ee96569fbc97686aea7c2.js", "_expo/static/js/web/sales-2125859a56d8b20a772463227bc118cd.js", "_expo/static/js/web/scan-f4aec9547c7f24a590983fb5b93c0e1a.js", "_expo/static/js/web/search-8fca5ac5108b2ba9d36cd1b4039a7a23.js", "_expo/static/js/web/sell-4e59045d6ad2307bb37a4668c74a7c38.js", "_expo/static/js/web/selling-c6cf017632f6e5c068e253a8f6635b22.js", "_expo/static/js/web/sets-1da3d334805597ba6a56c43f1b630d37.js", "_expo/static/js/web/settings-9073a9378e4324910a43e2c60cb3e0cd.js", "_expo/static/js/web/shop-13b17290af8c1735626ae57605c1c26e.js", "_expo/static/js/web/signup-bd575d6eae4d8014351fa7149c4f7bc8.js", "_expo/static/js/web/spin-687c0ebae539579bd8dc1be7c198f536.js", "_expo/static/js/web/sponsors-887804c96d3a80a1897c2ad76a7812af.js", "_expo/static/js/web/stats-628b6771f6b88688674e3aa22e1a9be7.js", "_expo/static/js/web/store-a55eac0d0e2b57aae8b52cdcbd356c2a.js", "_expo/static/js/web/tools-549689dbbf8243bac51053aea08f5201.js", "_expo/static/js/web/trade-87dd9cd19fb10e39b7341b3f12e30f73.js", "_expo/static/js/web/tradeqr-8a07762ceddbc4b2d1850874e93d0d36.js", "_expo/static/js/web/traders-ac58c91f5960fdfb692f93c921ab171a.js", "_expo/static/js/web/trades-952ae6e9db74225360594f03b9a9b8af.js", "_expo/static/js/web/verified-67f3f8efee33c2f90766b4c7350322e7.js", "_expo/static/js/web/watchlist-c6eed8394655f4b93f55195c404ecf80.js"];
const BUILT = '/_expo/static/js/web/';
// Is this page OneMate itself? Only that may be kept as the saved copy of the app: the privacy policy and terms are
// pages of their own, and saving one of those here made the whole app open as the privacy policy (fixed 25 Dec 2026).
const isApp = async res => (await res.clone().text()).includes(BUILT);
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
    // a phone that already saved the privacy policy or terms as the app: drop that copy, so the app opens again
    const home = await (await caches.open(CACHE)).match(self.registration.scope);
    if (home && !(await isApp(home))) await (await caches.open(CACHE)).delete(self.registration.scope);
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
  if (isPage && /\.html?$/i.test(u.pathname)) {                    // privacy.html, terms.html: the page asked for, never the app
    e.respondWith((async () => {
      const c = await caches.open(CACHE);
      try { const res = await fetch(r); if (res.ok) await c.put(r.url, res.clone()); return res; }
      catch { return (await c.match(r.url)) || Response.error(); }
    })());
    return;
  }
  if (isPage) {
    const key = new URL(self.registration.scope).href;
    const fresh = fetch(r).then(async res => {
      if (res.ok && await isApp(res)) { const c = await caches.open(CACHE); await c.put(key, res.clone()); }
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

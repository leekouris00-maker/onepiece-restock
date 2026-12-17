// OneMate: lets the home-screen app open without signal.
// Pages: the saved copy straight away (no waiting on the network to open), with a fresh copy saved behind it for next time;
// network first only for the reload onto a new version (?v=…, from src/update.js) or when nothing is saved yet.
// Built files (names change every build): saved copy first.
// Prices, your collection and TCGplayer card pictures come from other sites and are not touched here (your own photos are, below).
const CACHE = 'opm-v1';   // change to clear every phone's saved copy
const PHOTOS = 'opm-photos-v1';
// Every screen's code file of this build (filled in by build-web.sh). Saved as soon as this version installs, so the
// first tap on any screen opens it straight away instead of downloading its code first.
const PRECACHE = ["_expo/static/js/web/[id]-094472e9d1edf76b4b29f78eeaf3581b.js", "_expo/static/js/web/[id]-09edc7d4d7b005133b256f1b7870b592.js", "_expo/static/js/web/[id]-213b670dd9530ee57f7ee2cd134623d4.js", "_expo/static/js/web/[id]-2efc05548f05c4f438a48e9804ce0872.js", "_expo/static/js/web/[id]-321b9b2ad9a0bc418ac09519b76f1c3f.js", "_expo/static/js/web/[id]-bc89ebe5246a240ca17a7a33aa28dfe7.js", "_expo/static/js/web/[id]-ceb351eab49e16ff2a43386357c82851.js", "_expo/static/js/web/[id]-d42260236dd80f94e90d7e11927f5f76.js", "_expo/static/js/web/[k]-08418ddcd600cbc7be5b0301808fe5cd.js", "_expo/static/js/web/[row]-6289a6e9012f7a0d80df0d1b37527550.js", "_expo/static/js/web/__common-4234ce56fe2cc6ff30574f9862bc23c4.js", "_expo/static/js/web/__expo-metro-runtime-8c088df87a31e4e6accd81c554ec290d.js", "_expo/static/js/web/_layout-d1a67fdbfd47d61380f4fdff7aadfcd8.js", "_expo/static/js/web/_layout-e414b4ae76fd2316c16fe521bfeaac0d.js", "_expo/static/js/web/about-1e5ca77dd070d9b45d05e3e69d10c307.js", "_expo/static/js/web/account-b1aa81634e66313e8a586ada1dc1b74a.js", "_expo/static/js/web/addcard-ba600478240ab791a8e14bc56158ccbd.js", "_expo/static/js/web/binders-40a42d30878c709fd6077dfb1bb340f9.js", "_expo/static/js/web/binderscan-76ffd2955c4042ef25df071aacec0872.js", "_expo/static/js/web/check-e63e2deddca58d29144f8f41e3980d12.js", "_expo/static/js/web/deals-4279f03fa944070a67baf88fd6e396fd.js", "_expo/static/js/web/deck-c44a7383c3e658f3f46220708ac7ec01.js", "_expo/static/js/web/decks-d524fece783896a62c11970312139d11.js", "_expo/static/js/web/earn-11102e76247d7b7a4d408483afca9d17.js", "_expo/static/js/web/entry-4c447c94ee0539caa5b43e563b285be4.js", "_expo/static/js/web/fx-3df01c980acbe8085df299cc8dc5da6a.js", "_expo/static/js/web/help-120bb11e2d04ac81eb145954a275e01c.js", "_expo/static/js/web/history-bf05d8ec3947e423767a48ab2279c2b4.js", "_expo/static/js/web/import-638686ec7382e30666d9bbc4721b96d8.js", "_expo/static/js/web/index-93db36ef76313c08204686ca888afc7d.js", "_expo/static/js/web/market-6d6b7b5e993a7fb5be068372939a6398.js", "_expo/static/js/web/meta-9d614ed690e29bd922472881a48adc76.js", "_expo/static/js/web/movers-9a5bab5ab41468e336ea156ae7e2d42e.js", "_expo/static/js/web/mydecks-40e06440b2f4705e04b270b75dcb4a2c.js", "_expo/static/js/web/pick-1386e94d35f89fa02339b92852018aa3.js", "_expo/static/js/web/pnl-42599559830d4bb628f55986b4fa7aef.js", "_expo/static/js/web/portfolio-f52d5ee90522503df328dd8fca2acaa3.js", "_expo/static/js/web/poster-dcb62122d85ff23189732e29559bbf3d.js", "_expo/static/js/web/pro-4f90754be5620b98d1a4b11cdfa08c42.js", "_expo/static/js/web/promos-24a209083c4a75d7830f4719c2e12522.js", "_expo/static/js/web/report-6b2046522eb942e982dd515b44cb8407.js", "_expo/static/js/web/reset-26deccf807c8f4c8acd2dd397a0a23d4.js", "_expo/static/js/web/rewards-b146bf85f6ff29700774090496e45b4f.js", "_expo/static/js/web/sales-56b2896a8026b9583019c0fdc516e266.js", "_expo/static/js/web/scan-3aadae77d02c00d5a037f876cdb0a6f6.js", "_expo/static/js/web/search-bed79488d6c45eb0bc8d0e63bf06bd52.js", "_expo/static/js/web/sell-0751cfbcabaeb2d41e63f038cd0333f9.js", "_expo/static/js/web/selling-961082045a50113d5142157aed08c5a8.js", "_expo/static/js/web/sets-343497272c43bcd767c177d7c3928963.js", "_expo/static/js/web/settings-1126152c51ed77d87e5720423e4be9c2.js", "_expo/static/js/web/shop-ac51ac7a954a96ae1a16a02e9394a73a.js", "_expo/static/js/web/signup-007eb5bc67d7faa30b982da2e7db8f03.js", "_expo/static/js/web/spin-6ab4a1ffdcefa7f76451e2ed141690ed.js", "_expo/static/js/web/sponsors-b7207c96db83f12993e08d5c58be5f1c.js", "_expo/static/js/web/stats-d42a350cc975cae26053209378c0af24.js", "_expo/static/js/web/store-eaa63315fca3b7d2f6d21bc4899bdf47.js", "_expo/static/js/web/tools-ad91816b1c2b2c6c54253c800e07c078.js", "_expo/static/js/web/trade-d169737a6d2c5332b65bd59a4233030d.js", "_expo/static/js/web/tradeqr-ee631d55d2948dac9ab442cb50be4532.js", "_expo/static/js/web/traders-5eaac2e674e54cd54a20afd979cf1be4.js", "_expo/static/js/web/trades-2ff3ebb2d68da133a013dfcd88c4b4ee.js", "_expo/static/js/web/watchlist-aad0f261d214e6b94f36803aec7699ef.js"];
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

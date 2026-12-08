// OneMate: lets the home-screen app open without signal.
// Pages: the saved copy straight away (no waiting on the network to open), with a fresh copy saved behind it for next time;
// network first only for the reload onto a new version (?v=…, from src/update.js) or when nothing is saved yet.
// Built files (names change every build): saved copy first.
// Prices, your collection and TCGplayer card pictures come from other sites and are not touched here (your own photos are, below).
const CACHE = 'opm-v1';   // change to clear every phone's saved copy
const PHOTOS = 'opm-photos-v1';
// Every screen's code file of this build (filled in by build-web.sh). Saved as soon as this version installs, so the
// first tap on any screen opens it straight away instead of downloading its code first.
const PRECACHE = ["_expo/static/js/web/[id]-40a38909623456b63cfc03328a10a693.js", "_expo/static/js/web/[id]-71f6bf5dc95e8fc4595ed958eff1c51b.js", "_expo/static/js/web/[id]-870de392c3cbeeb3338cf65128fac441.js", "_expo/static/js/web/[id]-9ebf692160427cfcb957ea53ffecbc8d.js", "_expo/static/js/web/[id]-a818d86bb94d3db8278da3eae4afe6ec.js", "_expo/static/js/web/[id]-bd506f4228ee40fae7ae07f9f7ed5fa9.js", "_expo/static/js/web/[id]-cb62dcf540f30f70529ccfe04d015a1a.js", "_expo/static/js/web/[id]-fe3e1c54400d69ebf5fed84a189b81a5.js", "_expo/static/js/web/[k]-3ef00b2a5cb544d050284a26c004bf34.js", "_expo/static/js/web/[row]-6d6be9da3b1e76f302c90857bfb15b48.js", "_expo/static/js/web/__common-65194526ac823b23737ae1854501e64c.js", "_expo/static/js/web/__expo-metro-runtime-8c088df87a31e4e6accd81c554ec290d.js", "_expo/static/js/web/_layout-9cbd0aef827f54f4d7f765f4be562c53.js", "_expo/static/js/web/_layout-f63ff9d19fbc8110de5605b0b936a6c5.js", "_expo/static/js/web/about-7df9c78d7e1d1dfa558ab838d7df75df.js", "_expo/static/js/web/account-dd67053f6029bbc084cf4fefe681570f.js", "_expo/static/js/web/addcard-b940f3c63ad7c340b4a0e3bda177d4cb.js", "_expo/static/js/web/binders-867b7af2c3d4a8aa4af7c399ad8ca616.js", "_expo/static/js/web/binderscan-05133b22fe5e025e2a38059c154f3da1.js", "_expo/static/js/web/deals-cafe81056373f78590ab2d5456405ff0.js", "_expo/static/js/web/deck-519bec7ea1fadfae4a0900ceb6a45b39.js", "_expo/static/js/web/decks-57ab98758caa24989001bdfb848f5db9.js", "_expo/static/js/web/earn-2d7443fe5a5a16ca0277025ca2814b99.js", "_expo/static/js/web/entry-c8e29ead4ddb00bcb9187ec49e61d84b.js", "_expo/static/js/web/help-7a035670285e4a1299f54aa7ae962357.js", "_expo/static/js/web/import-b75dceecba7bb246dcf5e9f3eee3ee0a.js", "_expo/static/js/web/index-a62cd9f81ccb985c7fe818dd2816409b.js", "_expo/static/js/web/market-9e8aa55e7bcf1c02d642a8038aaaec9f.js", "_expo/static/js/web/meta-c6a44637c49d5f5e35c25158ae0af8c2.js", "_expo/static/js/web/movers-c29c8f5b71df72c85e93fd1884f3f184.js", "_expo/static/js/web/mydecks-e312afdd00bf1a4e0fa100307ccad856.js", "_expo/static/js/web/pick-0fb7ea97e352f209b01071e04281416f.js", "_expo/static/js/web/pnl-7f39184d6203ad8d6c6d81dc3028d703.js", "_expo/static/js/web/portfolio-7fba2bf5af6a74ddd27d0c985046eff4.js", "_expo/static/js/web/poster-b9ee10cc4069ee9ed324ed49a2e00055.js", "_expo/static/js/web/pro-1c2248e3757e7907988b033c7c63ea34.js", "_expo/static/js/web/promos-4a8281458fbdcdb7e52aa057fdcc48fa.js", "_expo/static/js/web/report-741bd73a352c839f71fc11c4fc3bf39a.js", "_expo/static/js/web/reset-d73e4761561e1d64068c075978b72208.js", "_expo/static/js/web/rewards-1c033e0f3f9c636c112d44b387a3f596.js", "_expo/static/js/web/sales-1022015b0a4d223cac605dc61af51ba4.js", "_expo/static/js/web/scan-dbfaeb3979b51346091419a6901d2764.js", "_expo/static/js/web/search-b330886be9736ea095e12985f0b7ca09.js", "_expo/static/js/web/sell-b5c0414eea2d39e7848077d659a1d055.js", "_expo/static/js/web/selling-d792f9e3ceda53c47003f7666d2a6e07.js", "_expo/static/js/web/sets-a63027279fce3610d1633b00e07beb32.js", "_expo/static/js/web/settings-1d2bfd534b54be34351de375bffe6d1a.js", "_expo/static/js/web/shop-a23652977d2096d328b0467fe4b6be81.js", "_expo/static/js/web/signup-81e8081378d19c03af7674819603eaa8.js", "_expo/static/js/web/spin-d5d461da76fdf2370963ca1b07343b26.js", "_expo/static/js/web/stats-54d4cbc3b3bf7ab34dec72ff4d49ba6c.js", "_expo/static/js/web/store-401acc047485a33912715186806b98e8.js", "_expo/static/js/web/tools-be6895e63a33817bbe14cb4ee30b1edf.js", "_expo/static/js/web/trade-118782d92a33f594c83ae15832425df2.js", "_expo/static/js/web/tradeqr-f262ae26d4a396a46dcc0b9eba0378b3.js", "_expo/static/js/web/traders-c760d89b7a8cab86f5bef6a730a29ee2.js", "_expo/static/js/web/trades-6ab7d07b622f52a87026261ef72841d0.js", "_expo/static/js/web/watchlist-7d5a686cba94c3a323c8974a3a1d77b4.js"];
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

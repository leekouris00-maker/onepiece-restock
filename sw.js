// OneMate: lets the home-screen app open without signal.
// Pages: the saved copy straight away (no waiting on the network to open), with a fresh copy saved behind it for next time;
// network first only for the reload onto a new version (?v=…, from src/update.js) or when nothing is saved yet.
// Built files (names change every build): saved copy first.
// Prices, your collection and TCGplayer card pictures come from other sites and are not touched here (your own photos are, below).
const CACHE = 'opm-v1';   // change to clear every phone's saved copy
const PHOTOS = 'opm-photos-v1';
// Every screen's code file of this build (filled in by build-web.sh). Saved as soon as this version installs, so the
// first tap on any screen opens it straight away instead of downloading its code first.
const PRECACHE = ["_expo/static/js/web/[id]-308164681ce630efa71dd6c62590e506.js", "_expo/static/js/web/[id]-489bca12905fbad0d6535d9b337f6ca3.js", "_expo/static/js/web/[id]-4936e5bb67568317b8eba5f728d3c900.js", "_expo/static/js/web/[id]-50d5752b04bfe1effcbcac25f7a33e1d.js", "_expo/static/js/web/[id]-676f0b7e169fa3f30f78e219f319c2ab.js", "_expo/static/js/web/[id]-6f88ad7dd4578c5dc08853e1a516aa1d.js", "_expo/static/js/web/[id]-7ea7e7d01fe740cf4f54955c03c4e67c.js", "_expo/static/js/web/[id]-eddc473afb7e8efc91ff13b4569e4af6.js", "_expo/static/js/web/[k]-ab3459bfd35e34abad625b8c74803654.js", "_expo/static/js/web/[row]-b40598a808e495422ba1fc7f982736e2.js", "_expo/static/js/web/__common-554037413c03ad23fe5314ba00ffe5c1.js", "_expo/static/js/web/__expo-metro-runtime-8c088df87a31e4e6accd81c554ec290d.js", "_expo/static/js/web/_layout-77f8d2eea2e07d51feaa25268fce08fb.js", "_expo/static/js/web/_layout-e414b4ae76fd2316c16fe521bfeaac0d.js", "_expo/static/js/web/about-8b5da82f83deac3af646e67d31b83fb4.js", "_expo/static/js/web/account-b1aa81634e66313e8a586ada1dc1b74a.js", "_expo/static/js/web/addcard-ba600478240ab791a8e14bc56158ccbd.js", "_expo/static/js/web/binders-b497a500b4b6f42015d963ff2050e415.js", "_expo/static/js/web/binderscan-2bc25bf0343e6e1d27af5e93d8ab2576.js", "_expo/static/js/web/check-3834e971f7aabf865e451ddbfd7e042c.js", "_expo/static/js/web/deals-4279f03fa944070a67baf88fd6e396fd.js", "_expo/static/js/web/deck-ece793eb199186c8c78117f941f44d20.js", "_expo/static/js/web/decks-d524fece783896a62c11970312139d11.js", "_expo/static/js/web/earn-ada788e9de7013e1362553ca973a9009.js", "_expo/static/js/web/entry-fad53f5929e8d9c87ffa6ae47c3d1260.js", "_expo/static/js/web/fx-49d72bdc6eec28a28430dcf696293c9b.js", "_expo/static/js/web/help-6eee24b986a99bdb241ba15cff3091f5.js", "_expo/static/js/web/history-bf05d8ec3947e423767a48ab2279c2b4.js", "_expo/static/js/web/import-993054f3625d3efae51bf823038f55c5.js", "_expo/static/js/web/index-14894d904c1ce9815b772eab8278a87b.js", "_expo/static/js/web/market-fa7fd4eef34a9a588b8cbda268374728.js", "_expo/static/js/web/meta-9d614ed690e29bd922472881a48adc76.js", "_expo/static/js/web/movers-c85df43378719e765da36a51078183b7.js", "_expo/static/js/web/mydecks-1e1da49c7a09e8d4b762f09fc68e1d24.js", "_expo/static/js/web/pick-1cd51b15c29b9d0d4936eb77342b4215.js", "_expo/static/js/web/pnl-42599559830d4bb628f55986b4fa7aef.js", "_expo/static/js/web/portfolio-357994f202b68ddb4909052c78b0013e.js", "_expo/static/js/web/poster-3ec49127d68510f3684161f555b96929.js", "_expo/static/js/web/pro-225f51ab68eddb044ee36b36dfde4cd1.js", "_expo/static/js/web/promos-24a209083c4a75d7830f4719c2e12522.js", "_expo/static/js/web/report-6b2046522eb942e982dd515b44cb8407.js", "_expo/static/js/web/reset-1da57401a4ad2db4dc4146657ca88c4c.js", "_expo/static/js/web/rewards-74148a3d7c481ea276d43e92bcdea5a1.js", "_expo/static/js/web/sales-b6599db447f426443b7794c4e57af254.js", "_expo/static/js/web/scan-1b7a74449d8323f5271d3ef70f53b3fc.js", "_expo/static/js/web/search-48b74f0861cdb4bbd3cf9ab0ccaabd26.js", "_expo/static/js/web/sell-9053fa2d5e69ceb24f8ff7e452436c4e.js", "_expo/static/js/web/selling-961082045a50113d5142157aed08c5a8.js", "_expo/static/js/web/sets-84e32eed4ec412186090fc05e0a617d3.js", "_expo/static/js/web/settings-5de34347790ee572b0d5e2664d39a371.js", "_expo/static/js/web/shop-18d4faece2f36891f4bee1afa2f186dc.js", "_expo/static/js/web/signup-dee6caf87a8d416e5682203c7e60d57e.js", "_expo/static/js/web/spin-6ab4a1ffdcefa7f76451e2ed141690ed.js", "_expo/static/js/web/sponsors-1996fbf8a7878cc0c9023c3c3dd5d462.js", "_expo/static/js/web/stats-e610745932d613e933f9e4f2c3d3aae8.js", "_expo/static/js/web/store-eaa63315fca3b7d2f6d21bc4899bdf47.js", "_expo/static/js/web/tools-ad91816b1c2b2c6c54253c800e07c078.js", "_expo/static/js/web/trade-95583747d393a3acb213f0ab1e74d153.js", "_expo/static/js/web/tradeqr-14d15e4d0063220e1e2388e3ca31fa9c.js", "_expo/static/js/web/traders-a9ec2d5969d25baa3f2ca8aac2dfa2de.js", "_expo/static/js/web/trades-cfdfea9073f6acfbd6f49041a0c5fd68.js", "_expo/static/js/web/watchlist-78f396123f9128ff96c649c1563da4e7.js"];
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

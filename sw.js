// OneMate: lets the home-screen app open without signal.
// Pages: the saved copy straight away (no waiting on the network to open), with a fresh copy saved behind it for next time;
// network first only for the reload onto a new version (?v=…, from src/update.js) or when nothing is saved yet.
// Built files (names change every build): saved copy first.
// Prices, your collection and TCGplayer card pictures come from other sites and are not touched here (your own photos are, below).
const CACHE = 'opm-v1';   // change to clear every phone's saved copy
const PHOTOS = 'opm-photos-v1';
// Every screen's code file of this build (filled in by build-web.sh). Saved as soon as this version installs, so the
// first tap on any screen opens it straight away instead of downloading its code first.
const PRECACHE = ["_expo/static/js/web/[id]-157c0668062a6c37da9b6e4bd374df36.js", "_expo/static/js/web/[id]-1658c277a7dc1ed3687859ff21226be9.js", "_expo/static/js/web/[id]-2649261ec048cf9c5bc43b9daf68a9aa.js", "_expo/static/js/web/[id]-b24716a47e9c355937ef0a32919f8564.js", "_expo/static/js/web/[id]-b5bee325ce7612b9f897fa6940880357.js", "_expo/static/js/web/[id]-b88df7ec74637008bdbdc0e5cddd5874.js", "_expo/static/js/web/[id]-dbcd9345553d19e92b30866bdb498909.js", "_expo/static/js/web/[id]-e94715940279e6ea5f2bafd791b4d1d6.js", "_expo/static/js/web/[k]-f68bc8e572314b90cb6bf330b0cad696.js", "_expo/static/js/web/[row]-eb3be9c70f9c4f15dfa7b78637dedde0.js", "_expo/static/js/web/__common-f5c981fae0512a886d0ffaa77155f336.js", "_expo/static/js/web/__expo-metro-runtime-8c088df87a31e4e6accd81c554ec290d.js", "_expo/static/js/web/_layout-4531cb1a54dfc109ecf8b65e69d8b5b1.js", "_expo/static/js/web/_layout-ff45a934dd93222dc71be54d1b1fb6ba.js", "_expo/static/js/web/about-7c1c1c8c49b03d90f44c4cc08378e15f.js", "_expo/static/js/web/account-9c95a01637eebb92d5ecda9d5b7773fc.js", "_expo/static/js/web/addcard-2ad70b45a745c085d5329fa16abee381.js", "_expo/static/js/web/binders-18647f65865417f336b39a4e8b32d416.js", "_expo/static/js/web/binderscan-56f1221f9bdc3bbc5d13aa5e2aff977e.js", "_expo/static/js/web/check-3889a828755b2513a3823baea004aa6b.js", "_expo/static/js/web/consign-e0c58c0a09d024ac66b8028a78b511fc.js", "_expo/static/js/web/deals-2cd5d02a835c752cc8f49e2f6672eb4d.js", "_expo/static/js/web/deck-cab418c544dc545711f1bc48e89578e3.js", "_expo/static/js/web/decks-5e092a5dc5f4411b8fb3fe96720f212e.js", "_expo/static/js/web/desk-c15997c6da04dc1f1ae1566be6cb314f.js", "_expo/static/js/web/earn-de3daf0495593e8f2e73e25c806ebced.js", "_expo/static/js/web/entry-9584bfed56bf190519f9ace51a37bd04.js", "_expo/static/js/web/fx-bb0a8126cf607530cd0a0653dde07e3f.js", "_expo/static/js/web/help-952b7a9dab1502f301f9306fc23d5b36.js", "_expo/static/js/web/history-7a0e1b5431c0474c152281c7561b8f6b.js", "_expo/static/js/web/import-edb9f0c0be69f379b4faf5ee2540fefe.js", "_expo/static/js/web/index-f58664276ee7abd8b75ccb3afd2ab7c6.js", "_expo/static/js/web/market-04b5193480e7ecb54ea141af2cdb442d.js", "_expo/static/js/web/meta-8f3891906f608bcf23444ff13ebcc48c.js", "_expo/static/js/web/movers-abdea32618ecfbc70bd925fa17736cfa.js", "_expo/static/js/web/mydecks-76731188419292f7f4e8294f48e91eea.js", "_expo/static/js/web/pick-e229bbe68bc015cdcf8509b33bafe99d.js", "_expo/static/js/web/pnl-f1ec0fd2280224d9f4086e7dccf2a011.js", "_expo/static/js/web/portfolio-2f6a3772f60d84eda19c23a8fe95f9aa.js", "_expo/static/js/web/poster-d64cdfd227afcf93cdb9b5a28a311dd1.js", "_expo/static/js/web/pro-de464ddbf556f19aa633b89001b0a647.js", "_expo/static/js/web/promos-5113edec0ade530e51034ba831092ebf.js", "_expo/static/js/web/report-c7411dcff55b2f86a53315d5202ba55a.js", "_expo/static/js/web/reset-8fe242a4ff512e3ec36f1d448bc54dbd.js", "_expo/static/js/web/rewards-010913b57a4be143e1c4a21a84d0091d.js", "_expo/static/js/web/sales-d2800ccc9eb85e77aaeedea3c80b687b.js", "_expo/static/js/web/scan-ef90958ab82041b1d53945849e586d1f.js", "_expo/static/js/web/search-c93d05b4f0e00efa21a9dc272c35e529.js", "_expo/static/js/web/sell-224dfcfedc98c6578ba3083f4c097080.js", "_expo/static/js/web/selling-f39988cdc4316f13cdceba9ccadbc35b.js", "_expo/static/js/web/sets-47d7f44865cd50d972c326e1c5ea4960.js", "_expo/static/js/web/settings-03c1ce32817434040d5bfed968f73e21.js", "_expo/static/js/web/shop-68e693372b6bc52de345cda0a99af553.js", "_expo/static/js/web/signup-59fa650be35a454d864a3e98077460aa.js", "_expo/static/js/web/spin-912772d8e93bf3da7fe40c13060ee179.js", "_expo/static/js/web/sponsors-154cbcd72b3ddbd6af5edce012009f83.js", "_expo/static/js/web/stats-b85323864d015005747b52670be22652.js", "_expo/static/js/web/store-17cd3d44a6193e5d4e4f3d679a02e223.js", "_expo/static/js/web/tools-9d0e45e1da60abf76a6b8794199a4f2a.js", "_expo/static/js/web/trade-ea893782980c79c3aaa72333425945da.js", "_expo/static/js/web/tradeqr-1f14b0819389a429fd822f53423ea7c2.js", "_expo/static/js/web/traders-0c8638c10c1b81522a67aa8daf458197.js", "_expo/static/js/web/trades-8097ec02d9d43ca9d9d93ae7b3b6ef62.js", "_expo/static/js/web/verified-055aae3617e6cc35be6d011936413d67.js", "_expo/static/js/web/watchlist-d3c0050058183c9adeae669869186d14.js"];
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

// OneMate: lets the home-screen app open without signal.
// Pages: the saved copy straight away (no waiting on the network to open), with a fresh copy saved behind it for next time;
// network first only for the reload onto a new version (?v=…, from src/update.js) or when nothing is saved yet.
// Built files (names change every build): saved copy first.
// Prices, your collection and TCGplayer card pictures come from other sites and are not touched here (your own photos are, below).
const CACHE = 'opm-v1';   // change to clear every phone's saved copy
const PHOTOS = 'opm-photos-v1';
// Every screen's code file of this build (filled in by build-web.sh). Saved as soon as this version installs, so the
// first tap on any screen opens it straight away instead of downloading its code first.
const PRECACHE = ["_expo/static/js/web/+not-found-79869434d7775c8d3d77d06715e454ef.js", "_expo/static/js/web/[id]-0004c6a3194b1f3b1db831aefd70a3df.js", "_expo/static/js/web/[id]-0b3df8d1e768622d76c33425086b8f8b.js", "_expo/static/js/web/[id]-42f2419c3bb63027dc7a158eca9b2d29.js", "_expo/static/js/web/[id]-a19c96406f8ceff21aa3a7d60f654110.js", "_expo/static/js/web/[id]-c613d8f6ba171cf4314924c519639923.js", "_expo/static/js/web/[id]-d9093e7d9cc835a8b3748460f3e8f5b7.js", "_expo/static/js/web/[id]-efa05f8cc3db012418e96a70449c6ba3.js", "_expo/static/js/web/[id]-fd828c7b2da57f6478b414957e86d0df.js", "_expo/static/js/web/[k]-25155380ca4a11deb69fba37649630b1.js", "_expo/static/js/web/[row]-ebeeb7a4d3ed6281e8d66a7123e97609.js", "_expo/static/js/web/__common-8c27bce17e37eea4c11e8c746e6707a9.js", "_expo/static/js/web/__expo-metro-runtime-8c088df87a31e4e6accd81c554ec290d.js", "_expo/static/js/web/_layout-b448f0d4a9a9de01b1c64d2bf121f06b.js", "_expo/static/js/web/_layout-d3febc968e26b7caf387f12e984c5cf5.js", "_expo/static/js/web/about-02e48a583a8a1d9493e2d1092d137f35.js", "_expo/static/js/web/account-2719f05594fb9165db31815c416e5f3f.js", "_expo/static/js/web/addcard-b56e68f2c52fd6dc2284f3daec310056.js", "_expo/static/js/web/binders-499fa99e0e446cedddbd8b393194b93e.js", "_expo/static/js/web/binderscan-7dc488fb6d048da80ad89fce02aa2487.js", "_expo/static/js/web/check-c6a6d2cfa460529f0bbd7f37d7dcde3f.js", "_expo/static/js/web/consign-b6ec8ba8647d858e9e888470192d779c.js", "_expo/static/js/web/deals-ed9d0f8dd01b513d16dfa7944b899f88.js", "_expo/static/js/web/deck-1827adf720a9e98f8b7186c1c1cd0f2c.js", "_expo/static/js/web/decks-1a5a0a9253a7a2422870e82bbd930695.js", "_expo/static/js/web/desk-153460743df718379580ba11468e9624.js", "_expo/static/js/web/earn-cda211c372433358495af0e0571d92d9.js", "_expo/static/js/web/entry-a7cb9ee663ab79bd9154de0c0b6c7662.js", "_expo/static/js/web/fx-33b9ac74edb1432cca60377115851b4c.js", "_expo/static/js/web/help-c6388479b0949a519557deb52dda5d33.js", "_expo/static/js/web/history-2604d82dd2ba3e33201fd622e0cca070.js", "_expo/static/js/web/import-4a867002fac7a2ce6ddd9c0197bd5a61.js", "_expo/static/js/web/index-ef387e3195ff3a4f83bfaeaa1cbdd101.js", "_expo/static/js/web/market-e4c01d3137ba498d67da591b9a2f6f64.js", "_expo/static/js/web/meta-0f1d03fa1664b1393e3c9439866b9dc1.js", "_expo/static/js/web/movers-4b423682faf5c8e5924dc9e73d64538f.js", "_expo/static/js/web/mydecks-177d7fbc60fdd46f7c5499e84752897e.js", "_expo/static/js/web/owner-1e6a624c751b55307e26893ded8ebc38.js", "_expo/static/js/web/pick-c25778279995d9267130c3d70400d078.js", "_expo/static/js/web/picks-b50bbd58c8ec40917e841e747386fe75.js", "_expo/static/js/web/pnl-611cc3feaf083d26922dab0722a2bc4c.js", "_expo/static/js/web/portfolio-c7761c659432ef2cfb0c6d7e07646b08.js", "_expo/static/js/web/poster-62dc6101a7287098538229582af2c6b7.js", "_expo/static/js/web/pro-f92a83c353343cbb885f43011dfcb17f.js", "_expo/static/js/web/promos-9d73208dbc8b118712e96848b40989d2.js", "_expo/static/js/web/report-5d238f7d24e20d2ef3f8df7e5648a81e.js", "_expo/static/js/web/reset-7a4ad185a02d945c1ba4042b5dbf3a09.js", "_expo/static/js/web/rewards-4b312a81f3dfb3bcc63e70a54ce389f3.js", "_expo/static/js/web/sales-1ecdf000ccf6c13f6fd8ad0ef94c4446.js", "_expo/static/js/web/scan-bbb44608b350cc993964f5becd4b3f68.js", "_expo/static/js/web/search-c3f78d09a501b6a964cb7dc26ee42947.js", "_expo/static/js/web/sell-4cd42ad67c3185b2c5a62c7a75cdf0db.js", "_expo/static/js/web/selling-399ec2b63c017f3f4df2d5b166eb95c9.js", "_expo/static/js/web/sets-09347e7aff9280c8c3ae86d6bff64a1e.js", "_expo/static/js/web/settings-aff687db509a29b48db441576fad8dac.js", "_expo/static/js/web/shop-559f953eded79c5efb2e57f83500cf59.js", "_expo/static/js/web/signup-12eca2e88da51913eddfb595980c9450.js", "_expo/static/js/web/spin-e0d286ee166e4c0b42bfbc6f57a537e1.js", "_expo/static/js/web/sponsors-3e5da6c21efeeedd6124bc538d218a1f.js", "_expo/static/js/web/stats-3dad3736f456132991b7b30a389884c0.js", "_expo/static/js/web/store-1d783b5eb4369e7b591c8187844eae4e.js", "_expo/static/js/web/tools-b574bea40747d92d99cc0c1b148328a7.js", "_expo/static/js/web/trade-e6b19158f7789a061ef77b2d282ee396.js", "_expo/static/js/web/tradeqr-ed2dbd40e9f055b4e5d3b5a681e028ae.js", "_expo/static/js/web/traders-175313c8ea0e7135b99708937767fdf3.js", "_expo/static/js/web/trades-adeea394458c1287af9daa9c5962bcb5.js", "_expo/static/js/web/verified-06139995ccfb34e17333a86bf4835225.js", "_expo/static/js/web/watchlist-af676aa927f6a598e0f411a7645f6870.js"];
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

// OneMate: lets the home-screen app open without signal.
// Pages: the saved copy straight away (no waiting on the network to open), with a fresh copy saved behind it for next time;
// network first only for the reload onto a new version (?v=…, from src/update.js) or when nothing is saved yet.
// Built files (names change every build): saved copy first.
// Prices, your collection and TCGplayer card pictures come from other sites and are not touched here (your own photos are, below).
const CACHE = 'opm-v1';   // change to clear every phone's saved copy
const PHOTOS = 'opm-photos-v1';
// Every screen's code file of this build (filled in by build-web.sh). Saved as soon as this version installs, so the
// first tap on any screen opens it straight away instead of downloading its code first.
const PRECACHE = ["_expo/static/js/web/+not-found-79869434d7775c8d3d77d06715e454ef.js", "_expo/static/js/web/[id]-0b3df8d1e768622d76c33425086b8f8b.js", "_expo/static/js/web/[id]-4959cf6f0355ba4b5c20ef91b4e19d22.js", "_expo/static/js/web/[id]-5f9fc15335f86f23d3830839186d9f76.js", "_expo/static/js/web/[id]-700aa76c216a5aad903ee9bef21c6adc.js", "_expo/static/js/web/[id]-781522b0d63a9267cfe24dfe3eb64f29.js", "_expo/static/js/web/[id]-9a4d4906ff740323abd98f9c9b4e7c3f.js", "_expo/static/js/web/[id]-aa25168143bdbe04b0ef6c40ffc3d767.js", "_expo/static/js/web/[id]-efa05f8cc3db012418e96a70449c6ba3.js", "_expo/static/js/web/[k]-05bd07747c84cab2b98a83291f9827ec.js", "_expo/static/js/web/[row]-ebeeb7a4d3ed6281e8d66a7123e97609.js", "_expo/static/js/web/__common-5571a603f743d25ff0c97feac5254124.js", "_expo/static/js/web/__expo-metro-runtime-8c088df87a31e4e6accd81c554ec290d.js", "_expo/static/js/web/_layout-3b69d792d14fa1d7194d2324b4f3c0a5.js", "_expo/static/js/web/_layout-b448f0d4a9a9de01b1c64d2bf121f06b.js", "_expo/static/js/web/about-c467548087f134eb990b3edfe9de109b.js", "_expo/static/js/web/account-2719f05594fb9165db31815c416e5f3f.js", "_expo/static/js/web/addcard-b56e68f2c52fd6dc2284f3daec310056.js", "_expo/static/js/web/binders-891424a1151b55a0f5957daf9b569f46.js", "_expo/static/js/web/binderscan-1d9667f9965d9c0787eb8a7f4f9a55ba.js", "_expo/static/js/web/check-7146c437109a5a26ca151fdab663f3dc.js", "_expo/static/js/web/consign-1a5691a821829f2f9168ae8eaa1e6e27.js", "_expo/static/js/web/deals-ed9d0f8dd01b513d16dfa7944b899f88.js", "_expo/static/js/web/deck-ca8a4106f7f4c419a454b239fbb53bf1.js", "_expo/static/js/web/decks-1a5a0a9253a7a2422870e82bbd930695.js", "_expo/static/js/web/desk-5a033677ed3d414102afa8e248603fc4.js", "_expo/static/js/web/earn-1f9b1dc826bc705d81bcdbfd242fdf8b.js", "_expo/static/js/web/entry-818781564373466760c30d1e5856cd99.js", "_expo/static/js/web/fx-33b9ac74edb1432cca60377115851b4c.js", "_expo/static/js/web/help-c6388479b0949a519557deb52dda5d33.js", "_expo/static/js/web/history-2604d82dd2ba3e33201fd622e0cca070.js", "_expo/static/js/web/import-4a867002fac7a2ce6ddd9c0197bd5a61.js", "_expo/static/js/web/index-ef387e3195ff3a4f83bfaeaa1cbdd101.js", "_expo/static/js/web/market-f2b4b57c82642c7eef6225666a764bd0.js", "_expo/static/js/web/meta-0f1d03fa1664b1393e3c9439866b9dc1.js", "_expo/static/js/web/movers-4b423682faf5c8e5924dc9e73d64538f.js", "_expo/static/js/web/mydecks-28e51c693b4c9ecf7661145565e537cc.js", "_expo/static/js/web/owner-b4061f3838113666b0873f5ac2836dc7.js", "_expo/static/js/web/pick-6a2b6435866bdd8b5ae4c1f690cd13e7.js", "_expo/static/js/web/picks-32422e68760536e4406bb39412fac7f2.js", "_expo/static/js/web/pnl-3d0e335b214273875d3b11be2b3d5541.js", "_expo/static/js/web/portfolio-c7761c659432ef2cfb0c6d7e07646b08.js", "_expo/static/js/web/poster-a6eaeedb167d5a285909ed44fc062265.js", "_expo/static/js/web/pro-d6d6b98bf3e6217433cc74debc520fb0.js", "_expo/static/js/web/promos-9d73208dbc8b118712e96848b40989d2.js", "_expo/static/js/web/report-5d238f7d24e20d2ef3f8df7e5648a81e.js", "_expo/static/js/web/reset-7a4ad185a02d945c1ba4042b5dbf3a09.js", "_expo/static/js/web/rewards-c6fc6ecb8ca759646788eb5df7247d61.js", "_expo/static/js/web/sales-c35fbb2e9065939298903a5fcd6a15c1.js", "_expo/static/js/web/scan-b43422c7e44eb017c875ff142f3e3215.js", "_expo/static/js/web/search-c3f78d09a501b6a964cb7dc26ee42947.js", "_expo/static/js/web/sell-4cd42ad67c3185b2c5a62c7a75cdf0db.js", "_expo/static/js/web/selling-399ec2b63c017f3f4df2d5b166eb95c9.js", "_expo/static/js/web/sets-497d55ec474fddf00eb2ca9ddbf25328.js", "_expo/static/js/web/settings-65854957b4462fb2a76fa623cb7d36c8.js", "_expo/static/js/web/shop-f273ac771309e916b2677150caf4b2d7.js", "_expo/static/js/web/signup-12eca2e88da51913eddfb595980c9450.js", "_expo/static/js/web/spin-e0d286ee166e4c0b42bfbc6f57a537e1.js", "_expo/static/js/web/sponsors-1fee31c84deb585a875648a2a5b0d8f0.js", "_expo/static/js/web/stats-3dad3736f456132991b7b30a389884c0.js", "_expo/static/js/web/store-1d783b5eb4369e7b591c8187844eae4e.js", "_expo/static/js/web/tools-b574bea40747d92d99cc0c1b148328a7.js", "_expo/static/js/web/trade-f094f27caf9efb478b2e2ab964e1d9f1.js", "_expo/static/js/web/tradeqr-6fc07caeef49bf82d469dbbbb11dde7f.js", "_expo/static/js/web/traders-175313c8ea0e7135b99708937767fdf3.js", "_expo/static/js/web/trades-b2d2127dd870ad4b2341e00af788f056.js", "_expo/static/js/web/verified-cce011c4e2e901da65fa01b17115b8bc.js", "_expo/static/js/web/watchlist-fcaa5c685f3a414b5556d7020d31a913.js"];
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

// OneMate: lets the home-screen app open without signal.
// Pages: the saved copy straight away (no waiting on the network to open), with a fresh copy saved behind it for next time;
// network first only for the reload onto a new version (?v=…, from src/update.js) or when nothing is saved yet.
// Built files (names change every build): saved copy first.
// Prices, your collection and TCGplayer card pictures come from other sites and are not touched here (your own photos are, below).
const CACHE = 'opm-v1';   // change to clear every phone's saved copy
const PHOTOS = 'opm-photos-v1';
// Every screen's code file of this build (filled in by build-web.sh). Saved as soon as this version installs, so the
// first tap on any screen opens it straight away instead of downloading its code first.
const PRECACHE = ["_expo/static/js/web/[id]-01c8257a442e0bf4b7d6528ebef7cd9d.js", "_expo/static/js/web/[id]-02c5dda3815b090026243cd39d1623b3.js", "_expo/static/js/web/[id]-23dd29a46f03ea3e2d05bba66adc461b.js", "_expo/static/js/web/[id]-27c7d9f5d97e20e6b2a4c00ba4cd34b5.js", "_expo/static/js/web/[id]-4b3aa0cf12f1beed7634e4ebde4dbb02.js", "_expo/static/js/web/[id]-8340060a8b91a64822f206bf729e46ac.js", "_expo/static/js/web/[id]-ac668cebd3313efd832d47cd77413ac1.js", "_expo/static/js/web/[id]-c44024cbaa3cb5cbd697419cf9aa2e06.js", "_expo/static/js/web/[k]-488bf90ccb626c9cb39112baa16341e1.js", "_expo/static/js/web/[row]-30e2e31163164dc7bfe8181cabc8002b.js", "_expo/static/js/web/__common-86e4ffc173ffeafe2cc61c9b7dfea1e7.js", "_expo/static/js/web/__expo-metro-runtime-8c088df87a31e4e6accd81c554ec290d.js", "_expo/static/js/web/_layout-84948af65a3c64fc6a1fa8bf63c01fa8.js", "_expo/static/js/web/_layout-ee49f2a19305b2048c92607de61ac455.js", "_expo/static/js/web/about-251395161591dae11cbeb8e62533574d.js", "_expo/static/js/web/account-1c53c86e2a580831b11ceebfa43a5176.js", "_expo/static/js/web/addcard-57f8653552c3f0edac11f8ce5a0efa9f.js", "_expo/static/js/web/binders-c03ac1f264e327902e470166548773c6.js", "_expo/static/js/web/binderscan-5790485700f27591e7c011e3eb47a768.js", "_expo/static/js/web/deals-b56a1b4b9baefe5da9f4e1e3ac8bcbc7.js", "_expo/static/js/web/deck-c2b11e41eda7acb6d06427d7ad65a714.js", "_expo/static/js/web/decks-7226e7aa910e58d750f5eddd8828e2da.js", "_expo/static/js/web/earn-967c7fb1bad8c0a461c69a15a3c96079.js", "_expo/static/js/web/entry-edc74ef6785827b46ab56f2b584b5718.js", "_expo/static/js/web/help-39a44c2ebade2270d568f37c5a79bf60.js", "_expo/static/js/web/import-1d8709443f2123d7c24f71980c69a168.js", "_expo/static/js/web/index-cd001117f5cedaa56ff81130fa3fa363.js", "_expo/static/js/web/market-c16491529cd7b6306a9c3b1d226729af.js", "_expo/static/js/web/meta-cd48161ee283bda4f2fb8b837adf0a31.js", "_expo/static/js/web/movers-81b9d3166913ef6211e5c92d99d1cbb7.js", "_expo/static/js/web/mydecks-54e423672dd9c8b9dbae6264463a227b.js", "_expo/static/js/web/pick-cd14a90e27b8fb9155182658cf407b72.js", "_expo/static/js/web/pnl-f371208d3bb0a8fcd20ac92e29ef4147.js", "_expo/static/js/web/portfolio-757c4a163134f431eb416c0bcdd4ea89.js", "_expo/static/js/web/poster-b66497d598a39c7d0b0b8878ab36b797.js", "_expo/static/js/web/pro-d9f292d37ef387006c7eb738003ee784.js", "_expo/static/js/web/promos-85dded7e9dfc01fa90fc887a3795e570.js", "_expo/static/js/web/report-3324e8c0dc277192250a97d5dd3fb85c.js", "_expo/static/js/web/reset-fb95cc130c58872739bfbe777aef5eb2.js", "_expo/static/js/web/rewards-7a9df7a73fd88dfaf5e009a323c0eba1.js", "_expo/static/js/web/sales-c8a1c9acc9db2b69409c9674636367c4.js", "_expo/static/js/web/scan-2a9929d76b111db254037a2d0801c0fb.js", "_expo/static/js/web/search-4104f76dba22b67555903aa1c66563f4.js", "_expo/static/js/web/sell-1702ca0b3fc4dde23622d2119d80ddf8.js", "_expo/static/js/web/selling-958041be6d667b6915f2e4009e92bbfa.js", "_expo/static/js/web/sets-6140e43470c91a0c3ee4702e7080a8ff.js", "_expo/static/js/web/settings-be9c3440aba7acf820e7fa4ce55c0c2f.js", "_expo/static/js/web/shop-ee540363e83a05c4b5917a1860ea949e.js", "_expo/static/js/web/signup-641773b23b7a429e16f1e5b9bf495440.js", "_expo/static/js/web/spin-4ca1799d463ac21f82ce17a56bed2d96.js", "_expo/static/js/web/sponsors-633b89a3a794aa02296b59c87a41406b.js", "_expo/static/js/web/stats-6738fdbbd2fb20e7828c43412872ec3c.js", "_expo/static/js/web/store-7bf336f94f9f9ccbc574d23403b7892d.js", "_expo/static/js/web/tools-4724939974480c9f1db52e0ca3491134.js", "_expo/static/js/web/trade-cbba4819fd087b99313ee21a32a1577d.js", "_expo/static/js/web/tradeqr-2a129b29e6f3c4bf9e8dee3ba8428e46.js", "_expo/static/js/web/traders-fc37d5ad7fb028935332f89f916bb978.js", "_expo/static/js/web/trades-8e0bfe42191f4eb805b774b8a17cfd8c.js", "_expo/static/js/web/watchlist-4270229abb1c0dde441d54d586b8dcd1.js"];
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

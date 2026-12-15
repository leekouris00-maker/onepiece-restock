// OneMate: lets the home-screen app open without signal.
// Pages: the saved copy straight away (no waiting on the network to open), with a fresh copy saved behind it for next time;
// network first only for the reload onto a new version (?v=…, from src/update.js) or when nothing is saved yet.
// Built files (names change every build): saved copy first.
// Prices, your collection and TCGplayer card pictures come from other sites and are not touched here (your own photos are, below).
const CACHE = 'opm-v1';   // change to clear every phone's saved copy
const PHOTOS = 'opm-photos-v1';
// Every screen's code file of this build (filled in by build-web.sh). Saved as soon as this version installs, so the
// first tap on any screen opens it straight away instead of downloading its code first.
const PRECACHE = ["_expo/static/js/web/[id]-085207fcb9943cf1057dc42e4c08ce19.js", "_expo/static/js/web/[id]-17eefd7b4da353802b4a98d81087aa38.js", "_expo/static/js/web/[id]-1f7b4ac0460bbe04380e626157c8f6b6.js", "_expo/static/js/web/[id]-4d125ebfa10d51d66ab45c403ff81bfe.js", "_expo/static/js/web/[id]-4d4a05a896f70fe5b4d0851b900bd2e1.js", "_expo/static/js/web/[id]-5afe2c0a61b6ddf9c9a43bd67d274910.js", "_expo/static/js/web/[id]-d66796384766ac67733041e7f4f61cd2.js", "_expo/static/js/web/[id]-d980065171b9cad12b408b19fc04553d.js", "_expo/static/js/web/[k]-65d64e09ea4abe83f05718f14af7a4c1.js", "_expo/static/js/web/[row]-85069a2a793d061d2dfff6e8c7262022.js", "_expo/static/js/web/__common-602a35e5b65327e638be5193c87e7852.js", "_expo/static/js/web/__expo-metro-runtime-8c088df87a31e4e6accd81c554ec290d.js", "_expo/static/js/web/_layout-8cb627c38abf23c90a4218eff14e96e6.js", "_expo/static/js/web/_layout-a488450714c95855ce7b6adb8c088fbc.js", "_expo/static/js/web/about-854a8d8655984893462c94d2ab8d7ad7.js", "_expo/static/js/web/account-71818c6a57621d3bf5386e5b16e02108.js", "_expo/static/js/web/addcard-627cceff27a71b7698af5ab0052d860b.js", "_expo/static/js/web/binders-6b78d76393dd64b90ab8902d98f57b0a.js", "_expo/static/js/web/binderscan-22e0764af4f047fab2bbeef1538db21d.js", "_expo/static/js/web/deals-c6d7fb19437160945dbbf0fe8bd07f20.js", "_expo/static/js/web/deck-f1d21b53e8271f2b3ee3c90512289063.js", "_expo/static/js/web/decks-100277dc802102fde5e740135dc793ce.js", "_expo/static/js/web/earn-9c9182290bca7b4dbda632e63c75f339.js", "_expo/static/js/web/entry-5e984c67f7a01bc2d84d0355855d1c87.js", "_expo/static/js/web/fx-c236fbed2bfd5a5fc2cca53dd8eef89f.js", "_expo/static/js/web/help-97e04db61e4b484bba3039d13b936e40.js", "_expo/static/js/web/history-17d0aaee79e2456865fd6092cb3026d5.js", "_expo/static/js/web/import-b6c8b0df75677f4c0aef537ac050f14f.js", "_expo/static/js/web/index-952fd6b4a3c4541423ff14014cae3079.js", "_expo/static/js/web/market-986565049a010f77f98aa2053f1cee66.js", "_expo/static/js/web/meta-1631ed99192c84d213521e75361ea9c3.js", "_expo/static/js/web/movers-b394c88297c3d378bbdfba6a408d3180.js", "_expo/static/js/web/mydecks-ff932f4abb119eb89905c4be183b993d.js", "_expo/static/js/web/pick-8b8155d539cd9a66255bb2a6995741df.js", "_expo/static/js/web/pnl-7115588709b36e5484c5f59abb1a324a.js", "_expo/static/js/web/portfolio-1ba5873ad484756e02953211f66c380b.js", "_expo/static/js/web/poster-895333bf9d0f8264243dfe72a91b61f4.js", "_expo/static/js/web/pro-ec03443785d63d97b39dfb103019e9c8.js", "_expo/static/js/web/promos-35a23d430178242cd71c86b172d5fdb3.js", "_expo/static/js/web/report-69e4acdb879b65b5960e74eb37b943c0.js", "_expo/static/js/web/reset-11bd6c26518cb1654e9831c68447a89a.js", "_expo/static/js/web/rewards-1e13cf8c0a7284b65adc983e77a7ab4a.js", "_expo/static/js/web/sales-74307a863ff622d6aa46779dc756c488.js", "_expo/static/js/web/scan-c564f429b9b775dc43e1a0d10a23514b.js", "_expo/static/js/web/search-313d5cb77aa9fd3a7f8c2110d264e790.js", "_expo/static/js/web/sell-424494f323b28452eca3ac9bfd249a26.js", "_expo/static/js/web/selling-f675fbe21ad72f2acbbe091adae6e580.js", "_expo/static/js/web/sets-9a9e6efa05ee19416aae000ed99abb96.js", "_expo/static/js/web/settings-8f462ddaaa82c7172510b91e67e6f2c3.js", "_expo/static/js/web/shop-058fc7fd477d81ef330cf9c2b1f75a9e.js", "_expo/static/js/web/signup-d75e4ee68f66fe409969b8c2068c7e4e.js", "_expo/static/js/web/spin-047decbcee34137c5d3a391795eae393.js", "_expo/static/js/web/sponsors-c4f533ee9de66e14257ef1052ff0fbed.js", "_expo/static/js/web/stats-0e17e9407cc6e60d9b79048e91035023.js", "_expo/static/js/web/store-38c7095ed915e5c2b2054aaeba81097d.js", "_expo/static/js/web/tools-6c35fede18057880b38e850aaae7e35b.js", "_expo/static/js/web/trade-80c9d4f6b15aed1c4589ae972f69cdd1.js", "_expo/static/js/web/tradeqr-4168771ffbc51a24e8990d5860331886.js", "_expo/static/js/web/traders-4ff2d8d1702e3f2523ce206ec2f8519b.js", "_expo/static/js/web/trades-d4fb35438409a3347b035eb1837326e5.js", "_expo/static/js/web/watchlist-6d520b427958b74efb99f140dfb32fa0.js"];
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

// OneMate: lets the home-screen app open without signal.
// Pages: the saved copy straight away (no waiting on the network to open), with a fresh copy saved behind it for next time;
// network first only for the reload onto a new version (?v=…, from src/update.js) or when nothing is saved yet.
// Built files (names change every build): saved copy first.
// Prices, your collection and TCGplayer card pictures come from other sites and are not touched here (your own photos are, below).
const CACHE = 'opm-v1';   // change to clear every phone's saved copy
const PHOTOS = 'opm-photos-v1';
// Every screen's code file of this build (filled in by build-web.sh). Saved as soon as this version installs, so the
// first tap on any screen opens it straight away instead of downloading its code first.
const PRECACHE = ["_expo/static/js/web/[id]-0892bc6c1957d397e1919f1b6482af33.js", "_expo/static/js/web/[id]-1a037fb2c192f3cc867f50ad5170d028.js", "_expo/static/js/web/[id]-2c4f86cfaba3b565fc7eba92e2aa5a9c.js", "_expo/static/js/web/[id]-33832ef676ce14367120857a55480deb.js", "_expo/static/js/web/[id]-8c4db9b3887b0347d2984068506de83a.js", "_expo/static/js/web/[id]-be55d0fe1e683fbeada34b1ad86e74ce.js", "_expo/static/js/web/[id]-df318455e5503ec69aa5f756f0f37540.js", "_expo/static/js/web/[id]-f01d83176c339c4d02da4eb069a5580d.js", "_expo/static/js/web/[k]-3a3cf960e6ffc8c5c996a6e9ac839368.js", "_expo/static/js/web/__common-3cf063ef8fc02b5a69c1b1e2c050894a.js", "_expo/static/js/web/__expo-metro-runtime-8c088df87a31e4e6accd81c554ec290d.js", "_expo/static/js/web/_layout-17a2c2510a7aec49463fbfbeeb09faae.js", "_expo/static/js/web/_layout-4016033da200773a1626015756aaddf1.js", "_expo/static/js/web/about-8871ac4cd784f7a3bb875aca762e745b.js", "_expo/static/js/web/account-a8e503143717f8318fdc85d00a19524b.js", "_expo/static/js/web/addcard-df7880f5b20156bc17373959b307832b.js", "_expo/static/js/web/binders-f013b8746d97f651bbf300f2e194370a.js", "_expo/static/js/web/binderscan-32cadf4398c680ebc83e34e66e12b89a.js", "_expo/static/js/web/deals-f641fe3cdd3cc95e01d4d6d3f6825d3d.js", "_expo/static/js/web/deck-c764d32fe9286bcf19cb9623a2de9b58.js", "_expo/static/js/web/decks-2639b977b7a1dba434724fad879bb71c.js", "_expo/static/js/web/earn-0c5da338db98c62b89683e540dd764c5.js", "_expo/static/js/web/entry-af2de0623e35ef3350c95a7da6bb2ffa.js", "_expo/static/js/web/help-010300679554b79d97166a2764867b4b.js", "_expo/static/js/web/import-ea911682373e33edb84b9ae8094c9d41.js", "_expo/static/js/web/index-cece0e8734d47baf47319abe7aaa83fd.js", "_expo/static/js/web/market-66de4d64f131617ffcc9a301d9e17f46.js", "_expo/static/js/web/meta-292a0992ad6f0a758cd69f9cdb4dc871.js", "_expo/static/js/web/movers-35323731f56f6bbce8574924ee13d7fd.js", "_expo/static/js/web/mydecks-fb59ca1fad405aa09c1397370dcaa0fb.js", "_expo/static/js/web/pnl-848abfb11403572505c0c95403d481a3.js", "_expo/static/js/web/portfolio-9dd98ba64361aa33b382330b0723e00b.js", "_expo/static/js/web/poster-664514517f36fbe22ea633d7202dc7af.js", "_expo/static/js/web/pro-cbcf86f5f5790b4f500e47b135e19320.js", "_expo/static/js/web/promos-ab7a87dadf505d469b68ca14c40fe2bd.js", "_expo/static/js/web/rewards-368d16e600d90721fa0c33ebe75becf7.js", "_expo/static/js/web/sales-9603913983bbe6e91eaa776ec30fe09b.js", "_expo/static/js/web/scan-5d7df533d1896b16219ff1046f707c4a.js", "_expo/static/js/web/search-601a4b78415bbb33ce468c4b48aad21b.js", "_expo/static/js/web/sell-f175ef77a9b0a779f32f492182dc07c0.js", "_expo/static/js/web/selling-b6d1a9a7268ad217bb8586360bee23da.js", "_expo/static/js/web/sets-dbccdfd56d712206f5560fefb0ea7d11.js", "_expo/static/js/web/settings-865705f54db46cce844620bbcbc9241a.js", "_expo/static/js/web/shop-a067d837d47f9b649fdf3ab267d8ede9.js", "_expo/static/js/web/spin-9017b8d2ee244606f3807702f109760c.js", "_expo/static/js/web/stats-ab1ffc6444136d7a84e1af37b1b0f56d.js", "_expo/static/js/web/store-816eb42a449ba54dd737c8105ea8fc6e.js", "_expo/static/js/web/tools-7d40eaa12d057cbb9a1347701974c2ac.js", "_expo/static/js/web/trade-ddbb12c4ba8235001ca0911befb677e6.js", "_expo/static/js/web/tradeqr-4d67470c5cdbb67d0c57ce6dab7cceff.js", "_expo/static/js/web/traders-3f916fbf66c10644e3e3bff89ee8be1f.js", "_expo/static/js/web/trades-3b474ae2ece4ebc58b8fde400dd3ca9b.js", "_expo/static/js/web/watchlist-5d8f3ee23f62640a867f5a94fcd033e8.js"];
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

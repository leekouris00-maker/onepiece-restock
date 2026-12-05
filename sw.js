// OneMate: lets the home-screen app open without signal.
// Pages: the saved copy straight away (no waiting on the network to open), with a fresh copy saved behind it for next time;
// network first only for the reload onto a new version (?v=…, from src/update.js) or when nothing is saved yet.
// Built files (names change every build): saved copy first.
// Prices, your collection and TCGplayer card pictures come from other sites and are not touched here (your own photos are, below).
const CACHE = 'opm-v1';   // change to clear every phone's saved copy
const PHOTOS = 'opm-photos-v1';
// Every screen's code file of this build (filled in by build-web.sh). Saved as soon as this version installs, so the
// first tap on any screen opens it straight away instead of downloading its code first.
const PRECACHE = ["_expo/static/js/web/[id]-41bd21090084ca1f4abfc3ec4818aa0a.js", "_expo/static/js/web/[id]-4d4c86aaaf6074034963c2eb939059e7.js", "_expo/static/js/web/[id]-4db7d1e17a814fa2377c41c3f508ca13.js", "_expo/static/js/web/[id]-4e622d084aee87c36d000e404957157b.js", "_expo/static/js/web/[id]-6a509c5df48a228ad0dbc67ea716de9c.js", "_expo/static/js/web/[id]-9266be52c878b75a07c8426efd7283f5.js", "_expo/static/js/web/[id]-ecb0a611a013c24923af41fbdeb2d6de.js", "_expo/static/js/web/[id]-f22664cae60ed1329f15b720ed8e3187.js", "_expo/static/js/web/[k]-e85b5e5994084539b6afdcda53065482.js", "_expo/static/js/web/__common-94831ea2068df1dfaf714a923433203b.js", "_expo/static/js/web/__expo-metro-runtime-8c088df87a31e4e6accd81c554ec290d.js", "_expo/static/js/web/_layout-17a2c2510a7aec49463fbfbeeb09faae.js", "_expo/static/js/web/_layout-bc7ed70c1fda139e3b6de63854c778e1.js", "_expo/static/js/web/about-68f6833d61142cc43838ad5fc9a6147b.js", "_expo/static/js/web/account-a8e503143717f8318fdc85d00a19524b.js", "_expo/static/js/web/addcard-df7880f5b20156bc17373959b307832b.js", "_expo/static/js/web/binders-6b1f90d2f6e8ed49c5da6565014b4b81.js", "_expo/static/js/web/binderscan-dc54d13ba9c3192d309e8c7755f87db9.js", "_expo/static/js/web/deals-12dac45f8b1835544f97ede9aae3a13f.js", "_expo/static/js/web/deck-3be46495c8ac575fe513c66beddd40be.js", "_expo/static/js/web/decks-2639b977b7a1dba434724fad879bb71c.js", "_expo/static/js/web/earn-e73b47684a0c09d6400a0e021becdae1.js", "_expo/static/js/web/entry-d5fbb9311faf840b2042967703d85f51.js", "_expo/static/js/web/help-b502898c85c98374afa40f6a5261d8a7.js", "_expo/static/js/web/import-8687e3aeaadb3f8f50c7b9180a1ec81b.js", "_expo/static/js/web/index-442c7d84076a76fd5e02556c95570451.js", "_expo/static/js/web/market-69968fecd37ca65f8d00e2148c381321.js", "_expo/static/js/web/meta-292a0992ad6f0a758cd69f9cdb4dc871.js", "_expo/static/js/web/movers-7eae89cc74b14de224f0a4dcaae3fcdb.js", "_expo/static/js/web/mydecks-b62469b1876818e6faf8d7fdc552b585.js", "_expo/static/js/web/pnl-848abfb11403572505c0c95403d481a3.js", "_expo/static/js/web/portfolio-850a8832828ed467760925766b849736.js", "_expo/static/js/web/poster-3b22001e40961e3fac52ba4122d949e3.js", "_expo/static/js/web/pro-67dcb7b9097346d56f0a27780e41de74.js", "_expo/static/js/web/promos-ab7a87dadf505d469b68ca14c40fe2bd.js", "_expo/static/js/web/rewards-bde2aa8fe9cbeec3062894da84f35db3.js", "_expo/static/js/web/sales-e63ae688d8a19e4cb3fd3700a414419e.js", "_expo/static/js/web/scan-3e8aa3a38f465b6a2315ecaffd41023c.js", "_expo/static/js/web/search-8bcc39f9e06e23aa2ca1c19bb89790ef.js", "_expo/static/js/web/sell-63415a59747cc55f031618cd8ff9c2d5.js", "_expo/static/js/web/selling-6ef1a5f549c316b925c628bc9a27efdf.js", "_expo/static/js/web/sets-b5b40aff24c517fad8aca6011a218ac9.js", "_expo/static/js/web/settings-1a902d8ab6cd70db58be806a8b859836.js", "_expo/static/js/web/shop-a067d837d47f9b649fdf3ab267d8ede9.js", "_expo/static/js/web/spin-9017b8d2ee244606f3807702f109760c.js", "_expo/static/js/web/stats-ab1ffc6444136d7a84e1af37b1b0f56d.js", "_expo/static/js/web/store-1391d14a94f5575caadf62c9c01b50d9.js", "_expo/static/js/web/tools-7d40eaa12d057cbb9a1347701974c2ac.js", "_expo/static/js/web/trade-5d309c7af1f8651b7d485b4248f87bd1.js", "_expo/static/js/web/tradeqr-d5c6d23d9b563571342e866a15fbea03.js", "_expo/static/js/web/traders-93d1d8af92e821bdce4d8c89b85772dc.js", "_expo/static/js/web/trades-6aec458b8ca56a29ba747c18ec26ca30.js", "_expo/static/js/web/watchlist-edf912d48957e396fbbcfaeaadbefa70.js"];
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

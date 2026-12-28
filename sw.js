// OneMate: lets the home-screen app open without signal.
// Pages: the saved copy straight away (no waiting on the network to open), with a fresh copy saved behind it for next time;
// network first only for the reload onto a new version (?v=…, from src/update.js) or when nothing is saved yet.
// Built files (names change every build): saved copy first.
// Prices, your collection and TCGplayer card pictures come from other sites and are not touched here (your own photos are, below).
const CACHE = 'opm-v1';   // change to clear every phone's saved copy
const PHOTOS = 'opm-photos-v1';
// Every screen's code file of this build (filled in by build-web.sh). Saved as soon as this version installs, so the
// first tap on any screen opens it straight away instead of downloading its code first.
const PRECACHE = ["_expo/static/js/web/+not-found-fa49a4c30fa3931df04330bc56033313.js", "_expo/static/js/web/[id]-6030a7a957aee74ef6d28afb36d25cb4.js", "_expo/static/js/web/[id]-612e062c4223f61ff88f1dae47688afd.js", "_expo/static/js/web/[id]-74d166a27eec39e674f7f81abb56a5d6.js", "_expo/static/js/web/[id]-a24e2e3ac4cac7f2e7edb5416bfb21a0.js", "_expo/static/js/web/[id]-c6dfcc7e835efe0f7d2874a6dbd8e482.js", "_expo/static/js/web/[id]-db14f73620d646f19fa89f8f38562643.js", "_expo/static/js/web/[id]-e1ce87964ed517846c6557df64ce0c30.js", "_expo/static/js/web/[id]-e79e204a5d4d51a6e4141ff25005c213.js", "_expo/static/js/web/[id]-f917d357f70ebbeb5a03db28bb32d03a.js", "_expo/static/js/web/[k]-02a7e0f6f788294fc4eaad28690d82b5.js", "_expo/static/js/web/[row]-048669b5d4c2dd30dd41c508f92c8587.js", "_expo/static/js/web/__common-ae10871519ccb76d5a5f2ab80e298ae0.js", "_expo/static/js/web/__expo-metro-runtime-8c088df87a31e4e6accd81c554ec290d.js", "_expo/static/js/web/_layout-6ad5e3aa08bb15d728453b6031d71b82.js", "_expo/static/js/web/_layout-b91f05c1a92ad4f0c63f9f1f388e62dd.js", "_expo/static/js/web/about-3c97a0fcc7de95814ae391f8718f0a08.js", "_expo/static/js/web/account-a5496671fb5db5819b8662c749d843e4.js", "_expo/static/js/web/addcard-d5d093ae0417032cc28ff130d73177b4.js", "_expo/static/js/web/binders-4de2afb08ee8c53f8f611655dd33744f.js", "_expo/static/js/web/binderscan-c2055218308622f682e7bfc242aeb4fb.js", "_expo/static/js/web/check-f1f4e3898ce9ce66e067e7ca4d39fed1.js", "_expo/static/js/web/consign-73a7babb2eed90c7d6fa11c9594a677b.js", "_expo/static/js/web/deals-d021f9f3cc65548a0a700e59427b7530.js", "_expo/static/js/web/deck-f6b1734c9a40521dde4eb81c721f53e7.js", "_expo/static/js/web/decks-c49c6dce65ab64af1900ab5d2cc4ed95.js", "_expo/static/js/web/desk-5de5d04e722a5c4c152a219f1a3db171.js", "_expo/static/js/web/earn-1acfc031d203550901a2afdc86f57b53.js", "_expo/static/js/web/entry-f0f7ab6f832567d7cbb9bd88ddbe2f68.js", "_expo/static/js/web/fakes-d8cd7eaa2246a34c167b6fd133ddefb5.js", "_expo/static/js/web/fx-10456c932792cdd97ac968664a567b0f.js", "_expo/static/js/web/help-033daa56a066095f9c2e8ad6ee0307a5.js", "_expo/static/js/web/history-f9642fecb95794634a47664a1b4c10a8.js", "_expo/static/js/web/import-bd9e60f8043f8486d7feadb462b23953.js", "_expo/static/js/web/index-ccd924bb11ed8c0f454eed479f5988ae.js", "_expo/static/js/web/jsQR-8208d47265620b7a5aebe5cc1407a5e0.js", "_expo/static/js/web/market-a59fcd931a85c0e03fcd7927ad31b10b.js", "_expo/static/js/web/meta-67bb68575525a1d369afd8e9b56723e9.js", "_expo/static/js/web/movers-f2a15f234b256e3c5a53386d0035a6ea.js", "_expo/static/js/web/mydecks-f8096b9dda8da42268fb86546ca2f95c.js", "_expo/static/js/web/owner-019d35942eb60e0eb8f0c03c59e9f8f3.js", "_expo/static/js/web/pick-a5b303289125ba9814e9bd3e3db358ef.js", "_expo/static/js/web/picks-31256a93cbf9caf4facd15821420f571.js", "_expo/static/js/web/pnl-0b93921917aad453f28c0c57a34170bc.js", "_expo/static/js/web/portfolio-2f0b974450fd792843bee8a2535df0e7.js", "_expo/static/js/web/poster-8d2bdcb05981b4b5f84eaec773e4b4cf.js", "_expo/static/js/web/pro-76b347dc3a9a22d59675a3453ad6ac49.js", "_expo/static/js/web/promos-bd55bdb1d772abe421acda103af278f7.js", "_expo/static/js/web/report-a50a5056c8582e9bde46afba71b7ade3.js", "_expo/static/js/web/reset-b28eeb363c627c8d429d7676fc6be746.js", "_expo/static/js/web/rewards-e2c1fc4b61408a3dc7b5e03b18fd1f32.js", "_expo/static/js/web/sales-00852084a7b20b30662f90055e9378fb.js", "_expo/static/js/web/scan-09314a9ed2402b9123461964d9eeaf3b.js", "_expo/static/js/web/search-5da790281afd42cc4560c8d8504919cd.js", "_expo/static/js/web/sell-1e43c6e5f067d0d34d29f2a22fc39a08.js", "_expo/static/js/web/selling-c6cf017632f6e5c068e253a8f6635b22.js", "_expo/static/js/web/sets-d0a431027bc93ccf480277a5b058ca29.js", "_expo/static/js/web/settings-3cb0c1281e43275e77a98b5a6c9d4906.js", "_expo/static/js/web/shop-e0d945a0d8f90640218a1773e4c83d97.js", "_expo/static/js/web/signup-7dcb95f319c96c4290f71620b60c6d41.js", "_expo/static/js/web/spin-687c0ebae539579bd8dc1be7c198f536.js", "_expo/static/js/web/sponsors-72fbaff5e06b5d8c16e633f4462186da.js", "_expo/static/js/web/stats-e745940936339e9c7924e561368b01f6.js", "_expo/static/js/web/store-a55eac0d0e2b57aae8b52cdcbd356c2a.js", "_expo/static/js/web/tools-ed7c4e8f390416336423de22afd3eb11.js", "_expo/static/js/web/trade-ce323fab07a27e53f95ffb0f02ef66dd.js", "_expo/static/js/web/tradeqr-f85c9e278e225e3d872ad6c23bf50c73.js", "_expo/static/js/web/traders-c199eb73e0b0d2bd048053443e3a03f8.js", "_expo/static/js/web/trades-8ee7ed83b82d6d29c49758462eec3907.js", "_expo/static/js/web/verified-8a91b4baf61df11c2b196dc8b4f84783.js", "_expo/static/js/web/watchlist-20332767f0a2c2c5d5fb6e5fd273a98a.js"];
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

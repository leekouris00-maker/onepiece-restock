// OneMate: lets the home-screen app open without signal.
// Pages: the saved copy straight away (no waiting on the network to open), with a fresh copy saved behind it for next time;
// network first only for the reload onto a new version (?v=…, from src/update.js) or when nothing is saved yet.
// Built files (names change every build): saved copy first.
// Prices, your collection and TCGplayer card pictures come from other sites and are not touched here (your own photos are, below).
const CACHE = 'opm-v1';   // change to clear every phone's saved copy
const PHOTOS = 'opm-photos-v1';
// Every screen's code file of this build (filled in by build-web.sh). Saved as soon as this version installs, so the
// first tap on any screen opens it straight away instead of downloading its code first.
const PRECACHE = ["_expo/static/js/web/[id]-1a088639e8ff0fcb5a61e8514a071d70.js", "_expo/static/js/web/[id]-42ffec1e0427f8688fc0ccd1e775a7f9.js", "_expo/static/js/web/[id]-53c7b7e3390aeedc228cba35b0dd8212.js", "_expo/static/js/web/[id]-66f2224bab9a23ffe1b2665bdd82eb90.js", "_expo/static/js/web/[id]-9831660e9c42c2268f9c8e8e0d652070.js", "_expo/static/js/web/[id]-afc868aa19e38f44c8997890cccd5511.js", "_expo/static/js/web/[id]-b36f93108825125816fcb10332c6583e.js", "_expo/static/js/web/[id]-ba05d2f546afb48065f2d356d671bfda.js", "_expo/static/js/web/[k]-0f5422d24f704921911fd31240d66d54.js", "_expo/static/js/web/[row]-de009e09beb18d988e29fb4037d5e9f9.js", "_expo/static/js/web/__common-3df887e28f9fcae35ca0bd385f7c4c28.js", "_expo/static/js/web/__expo-metro-runtime-6e3724ee93cf01d4fc4eda69f1d718fc.js", "_expo/static/js/web/_layout-022bc7f56479be204a6a93f7bcf7f3d5.js", "_expo/static/js/web/_layout-ecca3c307affba455bf90ba5e608652f.js", "_expo/static/js/web/about-11909e7c58d5e2a14791dd17684e7e8b.js", "_expo/static/js/web/account-008c21e79d2d09d514d42737a7c340a7.js", "_expo/static/js/web/addcard-268123adab551640184ad0c6ce684810.js", "_expo/static/js/web/binders-00246e16b3dba190e30b7683e128be1f.js", "_expo/static/js/web/binderscan-98c7fe197769e20010ecc5923020dede.js", "_expo/static/js/web/check-6cc646b6c96e96f77563f923c06c8416.js", "_expo/static/js/web/consign-44a732232d8d5645f66c55527478c048.js", "_expo/static/js/web/deals-67e19c3a245644fdc0c892ede78ed84f.js", "_expo/static/js/web/deck-831f52ea7bf106aef22a52df01871334.js", "_expo/static/js/web/decks-36d3eb1dfb211d42ad6497ec7fd431cd.js", "_expo/static/js/web/desk-8870564969446dc38417155358c0d1f5.js", "_expo/static/js/web/earn-47d2dde6dbfa118f298ecd83c323cc0e.js", "_expo/static/js/web/entry-6bd8b40d6ba6148fc9ea21fe36b8c8af.js", "_expo/static/js/web/fx-8403ba9f09cd7e4a38d5376c6da6ead3.js", "_expo/static/js/web/help-dc1e551b5c3ece9872236e5fa4e34a66.js", "_expo/static/js/web/history-78b16765ae3e34bacc8c0cff1b1bc79e.js", "_expo/static/js/web/import-44f546ad1d3b4b711e1ecea92ba56861.js", "_expo/static/js/web/index-a9660ffbff15779251c4da8579068619.js", "_expo/static/js/web/market-54c7ce02025e95bbd74162d5618590a3.js", "_expo/static/js/web/meta-e8ca27e2db17939f64e522341ae785ac.js", "_expo/static/js/web/movers-c20570a918d767d346f935b9e7a85ba8.js", "_expo/static/js/web/mydecks-f0d12924b7c84b12aa34133d717b44ec.js", "_expo/static/js/web/pick-ca4c7c2a477eeac94564bf2d45c32c49.js", "_expo/static/js/web/pnl-73fd70d4b0b84ae2fe9e071d1f2a4c6e.js", "_expo/static/js/web/portfolio-2555b9d2de7c9533f417bb3b654deefb.js", "_expo/static/js/web/poster-0138f9f3df6fefca76c5ef375656da8a.js", "_expo/static/js/web/pro-5ffc6feea1fed3fee65c0a151cdd0765.js", "_expo/static/js/web/promos-13bccfe5089e4b244743e28881ec570b.js", "_expo/static/js/web/report-7e5d0648c5a4f4323925779f1e41cd12.js", "_expo/static/js/web/reset-5a66acb4487e432d14c1b7dc24ff6ebf.js", "_expo/static/js/web/rewards-a0be9fbdb8c09a2daccf2714f80923fb.js", "_expo/static/js/web/sales-0a9ccd3894b67627b43ada1b1525ad1a.js", "_expo/static/js/web/scan-e2ba872ae39f2cd4d73a84219f1452c7.js", "_expo/static/js/web/search-0f1f5573e9f2ba93ccc8f6de300712cf.js", "_expo/static/js/web/sell-a01135ae6f7ddbe111de02edfd43e8cb.js", "_expo/static/js/web/selling-ac3267015b0538fdf3253a9acf25fc73.js", "_expo/static/js/web/sets-adacdb7fa0b1d7018d9693d27adebf80.js", "_expo/static/js/web/settings-bf0c0864ae5c12fe4c4203a74d4cecf0.js", "_expo/static/js/web/shop-4f60cf71823933895e707615e7d4b763.js", "_expo/static/js/web/signup-46986f0ee40a2fb25addd52e4bc34e04.js", "_expo/static/js/web/spin-05ef425c3553b01efd59cabae116e805.js", "_expo/static/js/web/sponsors-c3f8c74736cfd183d81bbf8752000088.js", "_expo/static/js/web/stats-96c8e0e2363f393f4dfd8acefdbb631f.js", "_expo/static/js/web/store-10874937dda7eb6903d1499b5b9120ea.js", "_expo/static/js/web/tools-c71c8a4a3da3ce2fc80bdff73d3b5f0f.js", "_expo/static/js/web/trade-0a4632af181fa97f6fe089c2d7947832.js", "_expo/static/js/web/tradeqr-54964d1b76f150ff6d7f08bad63e4373.js", "_expo/static/js/web/traders-1df67e2720b9b8c278c8e6aaa00a4aa6.js", "_expo/static/js/web/trades-0c13d06f55619fd45985a8721d04fa84.js", "_expo/static/js/web/verified-2a36522ccf5107ceb0f3408ee2206c0b.js", "_expo/static/js/web/watchlist-1523e6f8fb4194ae44146fbde40ae0ce.js"];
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

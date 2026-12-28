// OneMate: lets the home-screen app open without signal.
// Pages: the saved copy straight away (no waiting on the network to open), with a fresh copy saved behind it for next time;
// network first only for the reload onto a new version (?v=…, from src/update.js) or when nothing is saved yet.
// Built files (names change every build): saved copy first.
// Prices, your collection and TCGplayer card pictures come from other sites and are not touched here (your own photos are, below).
const CACHE = 'opm-v1';   // change to clear every phone's saved copy
const PHOTOS = 'opm-photos-v1';
// Every screen's code file of this build (filled in by build-web.sh). Saved as soon as this version installs, so the
// first tap on any screen opens it straight away instead of downloading its code first.
const PRECACHE = ["_expo/static/js/web/+not-found-87bcca2de94c8a040e3f72ea19f18063.js", "_expo/static/js/web/[id]-00747b823acdae1fc709160ecc1746c5.js", "_expo/static/js/web/[id]-15e4bc011646f2569deb497a3b81b0c1.js", "_expo/static/js/web/[id]-38fbad74f9832f6cc734780afefc2f34.js", "_expo/static/js/web/[id]-573cfdcdad53def0c8b77db9aac389ea.js", "_expo/static/js/web/[id]-6730ae3afa339fde41526b9d41437f76.js", "_expo/static/js/web/[id]-9bf73d779a9fc8c69a06a1fc3dedc1f8.js", "_expo/static/js/web/[id]-a7d6cb3cc2286199f58b1aca105b66af.js", "_expo/static/js/web/[id]-d70dc5f8220b2900d2f8f27860e0b72d.js", "_expo/static/js/web/[id]-e2719ec66a0b67abb1d37ee5ad2df1c7.js", "_expo/static/js/web/[k]-fb453a8ec1c61caf55f9aa4b2282620c.js", "_expo/static/js/web/[row]-cc7aaedaa1860284cf0a591f784849a7.js", "_expo/static/js/web/__common-ee99253bd24f0c0cc583bfe07916be96.js", "_expo/static/js/web/__expo-metro-runtime-8c088df87a31e4e6accd81c554ec290d.js", "_expo/static/js/web/_layout-40167eaa87ff4db52ac6303b6bebc47c.js", "_expo/static/js/web/_layout-5d562d789da5a8943224b45d93e4514b.js", "_expo/static/js/web/about-de8ee70ed1f519343ac467133af629b7.js", "_expo/static/js/web/account-49a8daa544a065e32dc8f96a37294ad1.js", "_expo/static/js/web/addcard-12f40dc15cb8992b0cbbf11b41cdd54a.js", "_expo/static/js/web/binders-6c707fc30bd93a6fe22f4333afe0908b.js", "_expo/static/js/web/binderscan-09c5eb3451bc5ea223d8d149a2ef0f56.js", "_expo/static/js/web/check-40c3d061853e8b65cc54d03815ee0e7e.js", "_expo/static/js/web/consign-584621cf8d52f9879abdffce69696239.js", "_expo/static/js/web/deals-38e5679951fef986181883c6a5d728b9.js", "_expo/static/js/web/deck-18fe914dfbe3bde9aadf1f6fb73db976.js", "_expo/static/js/web/decks-adf240cf9faa946d53cce4d245f09583.js", "_expo/static/js/web/desk-67505172c40eaf9106dadc5ee9cfb1e7.js", "_expo/static/js/web/earn-14d6375f29350f609527e1e04daf564e.js", "_expo/static/js/web/entry-3b060f7b39e663c1e3166e4a0ebb8aef.js", "_expo/static/js/web/fx-95b17a0c0b22ddd6265646656172b31f.js", "_expo/static/js/web/help-0a8a92639b7184a5ccdd3275a625d452.js", "_expo/static/js/web/history-5fae67cb8ffc568b22319efa0eb9503c.js", "_expo/static/js/web/import-151cd9effb6e29ab783b19be8c268948.js", "_expo/static/js/web/index-226a30e2589bbcea1230cdd8e1fd1496.js", "_expo/static/js/web/market-8b3c17388dec8ff736218b72922ef0ca.js", "_expo/static/js/web/meta-eccf28c227baca758db2ba63f3c6fa6f.js", "_expo/static/js/web/movers-35017c59dddd469ee8eeab1454adf59c.js", "_expo/static/js/web/mydecks-cde93f7ed16b61a6b6d28051e7b892ae.js", "_expo/static/js/web/owner-7070034594d58d3f5a7552222c2a7714.js", "_expo/static/js/web/pick-7d2545e6e261dc4e4f9478b4d49dab05.js", "_expo/static/js/web/picks-a15bda41814a401da9c778c28b2ef520.js", "_expo/static/js/web/pnl-e856e32921ce359320a91164925d0509.js", "_expo/static/js/web/portfolio-d1d24bf9993e1c4f704b0d9681a4c614.js", "_expo/static/js/web/poster-4bd3bc9f52f930a47283c0d172af106f.js", "_expo/static/js/web/pro-ef1ad7358193f0de3acc39e2dca3356c.js", "_expo/static/js/web/promos-d3e6e7487e5b58c259e6e103cea501d5.js", "_expo/static/js/web/report-1d227a465ad47e7eeb196ba7b33a68c1.js", "_expo/static/js/web/reset-4bb147ae43cfc3791019a00db0447785.js", "_expo/static/js/web/rewards-1d997c36a4b1d78f9ee039950bd9a1bf.js", "_expo/static/js/web/sales-54399c23d5e7a6f8a47470d645fba4e0.js", "_expo/static/js/web/scan-c080d9f1bf36f68e0aad9be7955b551c.js", "_expo/static/js/web/search-0a4c9fe5262bcd6c4fa787c5668b268c.js", "_expo/static/js/web/sell-ededfb6b11fcf7d598632d1e8decd71c.js", "_expo/static/js/web/selling-69747c0ced329b3fe1ff305e0c71ccfb.js", "_expo/static/js/web/sets-a4920c0d8bca601f9558f2aa3b93ca29.js", "_expo/static/js/web/settings-cc775b2f961b89976b1e6018bfc3928f.js", "_expo/static/js/web/shop-62005a935a6bf6dd69040df26c244c34.js", "_expo/static/js/web/signup-46c2676568276fabd090463597deed46.js", "_expo/static/js/web/spin-e9faed19d32d09ae131bb57154bbae77.js", "_expo/static/js/web/sponsors-fed51396f599c87af3a7fd0cd26a4fb3.js", "_expo/static/js/web/stats-41d18c0616a8fdc3df944ca0be0264b2.js", "_expo/static/js/web/store-b0225d8a2645a215bf1b4d3b7b13dbce.js", "_expo/static/js/web/tools-97cbd09275bb8e8103d531d2770b9f9c.js", "_expo/static/js/web/trade-8942217e7e479e3930969d5242416f9f.js", "_expo/static/js/web/tradeqr-f452f29c1e85bf9ec5e13e79a5aa8076.js", "_expo/static/js/web/traders-25f64606778e72b91df687a8a529ce5e.js", "_expo/static/js/web/trades-84539f5f4905caf7ed996dde88cc9997.js", "_expo/static/js/web/verified-1f88d4f310a3311c7052b78feed5fa83.js", "_expo/static/js/web/watchlist-858aa9d9771ca1ee263a555333d1f560.js"];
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

// OneMate: lets the home-screen app open without signal.
// Pages: the saved copy straight away (no waiting on the network to open), with a fresh copy saved behind it for next time;
// network first only for the reload onto a new version (?v=…, from src/update.js) or when nothing is saved yet.
// Built files (names change every build): saved copy first.
// Prices, your collection and TCGplayer card pictures come from other sites and are not touched here (your own photos are, below).
const CACHE = 'opm-v1';   // change to clear every phone's saved copy
const PHOTOS = 'opm-photos-v1';
// Every screen's code file of this build (filled in by build-web.sh). Saved as soon as this version installs, so the
// first tap on any screen opens it straight away instead of downloading its code first.
const PRECACHE = ["_expo/static/js/web/+not-found-3fa99f9d4009fe7ed96d6ca402f7a734.js", "_expo/static/js/web/[id]-0702c4744862a0a00b87050f85e48940.js", "_expo/static/js/web/[id]-1826e05b7e5732ac2aca5bcecccceb67.js", "_expo/static/js/web/[id]-1f8f77c694134bcf672c9269a42af8a6.js", "_expo/static/js/web/[id]-51e5aca3c21168030e2ce34cc3bf9f15.js", "_expo/static/js/web/[id]-a4621bdf73b9b3cb00c22b0a339a21f3.js", "_expo/static/js/web/[id]-a46b4630af875595ab12da4dfd92e687.js", "_expo/static/js/web/[id]-a6ad129f2ffaff0c223972852ec104a4.js", "_expo/static/js/web/[id]-c0b7b20ea85f3736517dbe5d9db07ccf.js", "_expo/static/js/web/[id]-fdd6a4e92bf4d912d4ef8c20b32d03f7.js", "_expo/static/js/web/[k]-8507f4c41b1ede0827d2199a709960fb.js", "_expo/static/js/web/[row]-05a5ee15847cfbb5c90f1682583c2736.js", "_expo/static/js/web/__common-5c0789823c1170909bd440b87848be86.js", "_expo/static/js/web/__expo-metro-runtime-8c088df87a31e4e6accd81c554ec290d.js", "_expo/static/js/web/_layout-88f4aa58b53cb5b0ff203d83e7855e59.js", "_expo/static/js/web/_layout-fc929b7c7d7926c9e3c0fe7918a35862.js", "_expo/static/js/web/about-3ebd8adef9a6c35c7ce30c7b233edb11.js", "_expo/static/js/web/account-b5cbee92dabdcff42689875e8f9b2547.js", "_expo/static/js/web/addcard-72ab4e40d25650d30a73ada76941ee04.js", "_expo/static/js/web/binders-a3319cc390eddd385eadb4f96567b572.js", "_expo/static/js/web/binderscan-b330cbefaeffa5bd13592bbe5b85cc62.js", "_expo/static/js/web/check-dacb070763da19c993e5c88d5f51c7d9.js", "_expo/static/js/web/consign-f5c33aff2ad0a7b104ac453ed58bf641.js", "_expo/static/js/web/deals-38af9b0eabbd328f73417aa93cbc1cac.js", "_expo/static/js/web/deck-8aa33dc512520215370e2ff81066ab53.js", "_expo/static/js/web/decks-c49c6dce65ab64af1900ab5d2cc4ed95.js", "_expo/static/js/web/desk-ac028b3144da0bd223fed7a1d8ca959f.js", "_expo/static/js/web/earn-10508466c345b877b3e67694cf12bcea.js", "_expo/static/js/web/entry-9dd0eceee4c0528f12217acadbea7739.js", "_expo/static/js/web/fakes-0babbea0ca9a63b78eaaad5eb6dc0031.js", "_expo/static/js/web/fx-a70168f5903b69e3e7f6e6b95d53ffdd.js", "_expo/static/js/web/help-b51869d64b2956a97450f73c24521e46.js", "_expo/static/js/web/history-ba979cf35406181727e0cef376b04513.js", "_expo/static/js/web/import-85399a07fca7ef2874644f66644816db.js", "_expo/static/js/web/index-93fc65fa09a310ae2d2c28a3f1f0805a.js", "_expo/static/js/web/jsQR-3cf74c5f833f33308d9eec2940d50115.js", "_expo/static/js/web/market-abb4cf9b769f5d1a621b8561b859003a.js", "_expo/static/js/web/meta-65553bed19399bd44b40ab2cf8332db9.js", "_expo/static/js/web/movers-c73b85f51fc19fda9a10a6b90a2fff1e.js", "_expo/static/js/web/mydecks-6f4f2992d6c95c633ae9f7dee83ac480.js", "_expo/static/js/web/owner-46581e5cb62e175ae4991fe59f613713.js", "_expo/static/js/web/pick-23fd81c2799b73d05cb74fbbba4abdde.js", "_expo/static/js/web/picks-b6c6df64bf8937ff489376a469ba92a5.js", "_expo/static/js/web/pnl-2c1897dbcd9c81118c319c372552b912.js", "_expo/static/js/web/portfolio-7a02746dd012f80d13e12af926685d5d.js", "_expo/static/js/web/poster-73c48f7289d24121ee2e6d082e94ba65.js", "_expo/static/js/web/pro-c04bff50f4d443a55b2c2c201dcbfcb0.js", "_expo/static/js/web/promos-bd55bdb1d772abe421acda103af278f7.js", "_expo/static/js/web/reset-2e36a609e80d6ab637d6e63b710c49e6.js", "_expo/static/js/web/rewards-70a387be5a02c7dc6e7d52c22fb89b3e.js", "_expo/static/js/web/sales-7419e021b0afe6ae68f66f6ddb142ab0.js", "_expo/static/js/web/scan-9e07552f26c2320d8d4ab0d658a12f7f.js", "_expo/static/js/web/search-846343e2e07f492becdefba2b1a1a39a.js", "_expo/static/js/web/sell-ee3682321e767d5a03951813d3838ef9.js", "_expo/static/js/web/selling-de05c95d2701500ea46676cf0f23051e.js", "_expo/static/js/web/sets-1cc0e3b65086e43a569e6ecfe4f8f112.js", "_expo/static/js/web/settings-52656c47fc271a481dd17dc2875fbc49.js", "_expo/static/js/web/shop-308fddf49dcdc555774c177d1cc5c369.js", "_expo/static/js/web/signup-3163807136c0cea7966b2e668e670503.js", "_expo/static/js/web/spin-687c0ebae539579bd8dc1be7c198f536.js", "_expo/static/js/web/sponsors-f154cd51c8a9688188415c87cd55b096.js", "_expo/static/js/web/stats-f7baecec98d61eed1c251db9d03e8cb4.js", "_expo/static/js/web/store-4e170d9550ad48f547af5f000364c71c.js", "_expo/static/js/web/tools-83ddb1059fa1bc5149f5aa6b74e3c60e.js", "_expo/static/js/web/trade-5ec8fab42340849f542d9c694d52bf76.js", "_expo/static/js/web/tradeqr-3f93ee11032ecdd117c874932d0552eb.js", "_expo/static/js/web/traders-56b234c5c8ed3fbb3c55b72ffdd8062c.js", "_expo/static/js/web/trades-f27aa63cf83a7da06a54fb3ed80d3ec5.js", "_expo/static/js/web/verified-9bbdbe940f12302aceeabb0b3f0f0a2c.js", "_expo/static/js/web/watchlist-a0a3f3951e9567e45f2483a2a569df99.js"];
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

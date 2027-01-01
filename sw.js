// OneMate: lets the home-screen app open without signal.
// Pages: the saved copy straight away (no waiting on the network to open), with a fresh copy saved behind it for next time;
// network first only for the reload onto a new version (?v=…, from src/update.js) or when nothing is saved yet.
// Built files (names change every build): saved copy first.
// Prices, your collection and TCGplayer card pictures come from other sites and are not touched here (your own photos are, below).
const CACHE = 'opm-v1';   // change to clear every phone's saved copy
const PHOTOS = 'opm-photos-v1';
// Every screen's code file of this build (filled in by build-web.sh). Saved as soon as this version installs, so the
// first tap on any screen opens it straight away instead of downloading its code first.
const PRECACHE = ["_expo/static/js/web/+not-found-3fa99f9d4009fe7ed96d6ca402f7a734.js", "_expo/static/js/web/[id]-03cef0e1b6f3a8b333d6b51ded8b42e7.js", "_expo/static/js/web/[id]-1980203def24076ab11995efcf0e58a2.js", "_expo/static/js/web/[id]-4cf49d7309c1e99ca3ce1554ff721fd7.js", "_expo/static/js/web/[id]-5ae2b380c4e4a5f2e012349adddebb04.js", "_expo/static/js/web/[id]-7451e3be2f98abbf739d568711d556da.js", "_expo/static/js/web/[id]-8168c55bfa5bc3ff48b1116d91d4b340.js", "_expo/static/js/web/[id]-d22b51654c6fa03e7dfa2b993943f6fd.js", "_expo/static/js/web/[id]-ec581a7568bb83e81ede54a22f47f0f2.js", "_expo/static/js/web/[id]-f8c47bc134c52ace70126cfd1de2c5d2.js", "_expo/static/js/web/[k]-8b5c8be5486361cf993652861d494e6f.js", "_expo/static/js/web/[row]-9e817f50e56330c76f806b9cb4cf5b75.js", "_expo/static/js/web/__common-98ecd39d546fe36660e16db1af4e37e3.js", "_expo/static/js/web/__expo-metro-runtime-8c088df87a31e4e6accd81c554ec290d.js", "_expo/static/js/web/_layout-88f4aa58b53cb5b0ff203d83e7855e59.js", "_expo/static/js/web/_layout-aa505023820c2f70e215fbc8eabc0671.js", "_expo/static/js/web/about-271db40636c44cf7b390e0e2a54e56ba.js", "_expo/static/js/web/account-efcf352676f1eab0481f2ff643170884.js", "_expo/static/js/web/addcard-72ab4e40d25650d30a73ada76941ee04.js", "_expo/static/js/web/binders-42e9a58ad7c34a70aea0970dd6c28d79.js", "_expo/static/js/web/binderscan-ee689294fced1fd30a270f51bc4c765d.js", "_expo/static/js/web/check-a53dc0d5662606a92bdce9a012d2914f.js", "_expo/static/js/web/consign-2f46c7f6349e0c744703c39f695d8101.js", "_expo/static/js/web/deals-afcb031efd0928d86fa5e3f240cc0b9d.js", "_expo/static/js/web/deck-a9de2a84a60b91a6c708315ea7771542.js", "_expo/static/js/web/decks-c49c6dce65ab64af1900ab5d2cc4ed95.js", "_expo/static/js/web/desk-90e71ac9cc615db81e30279d391c6064.js", "_expo/static/js/web/earn-f37f3583b39fbfa2deaa81dbeb794e61.js", "_expo/static/js/web/entry-265d5e8c4d5659b865ca196c8efd37cd.js", "_expo/static/js/web/fakes-0babbea0ca9a63b78eaaad5eb6dc0031.js", "_expo/static/js/web/fx-df83e7cb789585e0074d372aa3f919bd.js", "_expo/static/js/web/help-08e0ffd88d3129b4e15ad320ee7891fe.js", "_expo/static/js/web/history-ea37a44886a23d2905e032b3a87113c6.js", "_expo/static/js/web/import-200f813f96cc6dc5fb5e9f90a58bfafb.js", "_expo/static/js/web/index-7a009ef6bf4c6d2129ab0ac150b88fa7.js", "_expo/static/js/web/jsQR-775b271d33f3d35cdd15d1bfd19241d3.js", "_expo/static/js/web/market-1987ed07a7a52717112bf78dc8ba0494.js", "_expo/static/js/web/meta-65553bed19399bd44b40ab2cf8332db9.js", "_expo/static/js/web/movers-37c65e3c47f4ee6510146aebcb98477c.js", "_expo/static/js/web/mydecks-8300f79587d84ef48926bba03b02e8a7.js", "_expo/static/js/web/owner-440ccb7aaa08a88980ccecbbc3184484.js", "_expo/static/js/web/pick-3bda8b7e37badbe30c4d16877a3b9117.js", "_expo/static/js/web/picks-d13b5f455d3a6899c5c8ee1d208f39d4.js", "_expo/static/js/web/pnl-5e133a282448a399c478228c5959d337.js", "_expo/static/js/web/portfolio-32040e98a834426d7a72674a00661389.js", "_expo/static/js/web/poster-0a915477d8b746625c9ed81f80d2cb03.js", "_expo/static/js/web/pro-be0a405a8ccd5c5b4c7e6388b08704ed.js", "_expo/static/js/web/promos-bd55bdb1d772abe421acda103af278f7.js", "_expo/static/js/web/reset-a271f809ae6a4fa62ac5e59b3e05549b.js", "_expo/static/js/web/rewards-d0754277f54fada93d8222f40adc7550.js", "_expo/static/js/web/sales-7824c7fc5dddec44a8772370db42a62a.js", "_expo/static/js/web/scan-00636f81b975482b76ea2aa13e9f25c1.js", "_expo/static/js/web/search-90318948e5f88a069dce115dffb084c3.js", "_expo/static/js/web/sell-a3e3d36ae69761cddb26b42c2142c351.js", "_expo/static/js/web/selling-8d475ef6031de458ffdfa04553c361f2.js", "_expo/static/js/web/sets-049d734b6c5a53b81255e43495da4a2e.js", "_expo/static/js/web/settings-d89c41a24098ed820113c7dc5548edea.js", "_expo/static/js/web/shop-187499c7a57d093c772a26d19d229ac5.js", "_expo/static/js/web/signup-e51173f36d4e2d644b9f3271433e2dde.js", "_expo/static/js/web/spin-687c0ebae539579bd8dc1be7c198f536.js", "_expo/static/js/web/sponsors-824aac4f922bf33cd593a3ca23aefb7c.js", "_expo/static/js/web/stats-d4d7fd6f70fe95a0cb66b149b2f2cc05.js", "_expo/static/js/web/store-4a0f6fe86823bda7e4d5a952c755d01e.js", "_expo/static/js/web/tools-006162e0a3e212f73c460dfc8bb49090.js", "_expo/static/js/web/trade-b4be0467526e553e2541390150bfe684.js", "_expo/static/js/web/tradeqr-25a4389e4c3f5a718cdddf95b123dc3c.js", "_expo/static/js/web/traders-1cc8d5bf8095e0253160e789d3600bea.js", "_expo/static/js/web/trades-e3f38b71ddc99558f3fda4846af14c7c.js", "_expo/static/js/web/verified-8fb644ecbc0103fb8d6e095e839d3940.js", "_expo/static/js/web/watchlist-bfb63d207f54eb263838bf4f61644e16.js"];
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

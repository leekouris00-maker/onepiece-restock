// OneMate: lets the home-screen app open without signal.
// Pages: the saved copy straight away (no waiting on the network to open), with a fresh copy saved behind it for next time;
// network first only for the reload onto a new version (?v=…, from src/update.js) or when nothing is saved yet.
// Built files (names change every build): saved copy first.
// Prices, your collection and TCGplayer card pictures come from other sites and are not touched here (your own photos are, below).
const CACHE = 'opm-v1';   // change to clear every phone's saved copy
const PHOTOS = 'opm-photos-v1';
// Every screen's code file of this build (filled in by build-web.sh). Saved as soon as this version installs, so the
// first tap on any screen opens it straight away instead of downloading its code first.
const PRECACHE = ["_expo/static/js/web/+not-found-3fa99f9d4009fe7ed96d6ca402f7a734.js", "_expo/static/js/web/[id]-02b7f0e0afb2ed197cfe8900641704ea.js", "_expo/static/js/web/[id]-03cef0e1b6f3a8b333d6b51ded8b42e7.js", "_expo/static/js/web/[id]-1980203def24076ab11995efcf0e58a2.js", "_expo/static/js/web/[id]-1aea0e73d1a607dc33a3934892f07cb0.js", "_expo/static/js/web/[id]-3863c409788a31eba831ee7e4f97ef0e.js", "_expo/static/js/web/[id]-706c4cac9f4f45d4ac74a1ebe858177a.js", "_expo/static/js/web/[id]-8168c55bfa5bc3ff48b1116d91d4b340.js", "_expo/static/js/web/[id]-88519b873bfdc0a52cc784501326912f.js", "_expo/static/js/web/[id]-c1ea71e9af108d68841d2ee590256c03.js", "_expo/static/js/web/[k]-43498dae8e8e1392a95ac322c156df88.js", "_expo/static/js/web/[row]-9e817f50e56330c76f806b9cb4cf5b75.js", "_expo/static/js/web/__common-da1f94b7b01e523e300a44065c58ac9b.js", "_expo/static/js/web/__expo-metro-runtime-8c088df87a31e4e6accd81c554ec290d.js", "_expo/static/js/web/_layout-88f4aa58b53cb5b0ff203d83e7855e59.js", "_expo/static/js/web/_layout-aa505023820c2f70e215fbc8eabc0671.js", "_expo/static/js/web/about-271db40636c44cf7b390e0e2a54e56ba.js", "_expo/static/js/web/account-efcf352676f1eab0481f2ff643170884.js", "_expo/static/js/web/addcard-72ab4e40d25650d30a73ada76941ee04.js", "_expo/static/js/web/binders-42e9a58ad7c34a70aea0970dd6c28d79.js", "_expo/static/js/web/binderscan-ee689294fced1fd30a270f51bc4c765d.js", "_expo/static/js/web/check-898a0419f16bd6d59ae4390c8e82528b.js", "_expo/static/js/web/consign-ea109ba6fe192f9c851d5e4d2baf5339.js", "_expo/static/js/web/deals-afcb031efd0928d86fa5e3f240cc0b9d.js", "_expo/static/js/web/deck-991665aed7bbf7159bec31855bc940d0.js", "_expo/static/js/web/decks-c49c6dce65ab64af1900ab5d2cc4ed95.js", "_expo/static/js/web/desk-e05da1a5b750aa6baa39403b778b112e.js", "_expo/static/js/web/earn-f37f3583b39fbfa2deaa81dbeb794e61.js", "_expo/static/js/web/entry-06d05bb7ce233e8912219e4071aae7cd.js", "_expo/static/js/web/fakes-0babbea0ca9a63b78eaaad5eb6dc0031.js", "_expo/static/js/web/fx-df83e7cb789585e0074d372aa3f919bd.js", "_expo/static/js/web/help-08e0ffd88d3129b4e15ad320ee7891fe.js", "_expo/static/js/web/history-ea37a44886a23d2905e032b3a87113c6.js", "_expo/static/js/web/import-200f813f96cc6dc5fb5e9f90a58bfafb.js", "_expo/static/js/web/index-7a009ef6bf4c6d2129ab0ac150b88fa7.js", "_expo/static/js/web/jsQR-a1aa0629ebec1f04aa57108a55321da6.js", "_expo/static/js/web/market-1987ed07a7a52717112bf78dc8ba0494.js", "_expo/static/js/web/meta-65553bed19399bd44b40ab2cf8332db9.js", "_expo/static/js/web/movers-37c65e3c47f4ee6510146aebcb98477c.js", "_expo/static/js/web/mydecks-8300f79587d84ef48926bba03b02e8a7.js", "_expo/static/js/web/owner-8357a028e617f7b691a54306c2c78bb7.js", "_expo/static/js/web/pick-3bda8b7e37badbe30c4d16877a3b9117.js", "_expo/static/js/web/picks-f09b6c18919116c740fd0285d866f74d.js", "_expo/static/js/web/pnl-5e133a282448a399c478228c5959d337.js", "_expo/static/js/web/portfolio-32040e98a834426d7a72674a00661389.js", "_expo/static/js/web/poster-ffe4d0b9f81f33d5e07e79e151ced27d.js", "_expo/static/js/web/pro-be0a405a8ccd5c5b4c7e6388b08704ed.js", "_expo/static/js/web/promos-bd55bdb1d772abe421acda103af278f7.js", "_expo/static/js/web/reset-a271f809ae6a4fa62ac5e59b3e05549b.js", "_expo/static/js/web/rewards-c4e4c9e44fe4190b5c2a5650036298bd.js", "_expo/static/js/web/sales-7824c7fc5dddec44a8772370db42a62a.js", "_expo/static/js/web/scan-eaa26913debb0dc5ee364d7a889273d4.js", "_expo/static/js/web/search-90318948e5f88a069dce115dffb084c3.js", "_expo/static/js/web/sell-a3e3d36ae69761cddb26b42c2142c351.js", "_expo/static/js/web/selling-8d475ef6031de458ffdfa04553c361f2.js", "_expo/static/js/web/sets-049d734b6c5a53b81255e43495da4a2e.js", "_expo/static/js/web/settings-7e941228af326e0748ab2d10bbae3e35.js", "_expo/static/js/web/shop-dd0caec63b491aa017866a2a646656d4.js", "_expo/static/js/web/signup-e51173f36d4e2d644b9f3271433e2dde.js", "_expo/static/js/web/spin-687c0ebae539579bd8dc1be7c198f536.js", "_expo/static/js/web/sponsors-6f0cb394400c38595d40e30f25232590.js", "_expo/static/js/web/stats-d4d7fd6f70fe95a0cb66b149b2f2cc05.js", "_expo/static/js/web/store-4a0f6fe86823bda7e4d5a952c755d01e.js", "_expo/static/js/web/tools-006162e0a3e212f73c460dfc8bb49090.js", "_expo/static/js/web/trade-052bd33fd45438d08d7ffddc4a633059.js", "_expo/static/js/web/tradeqr-1f065fbe9715ad6e9980b38192119656.js", "_expo/static/js/web/traders-1cc8d5bf8095e0253160e789d3600bea.js", "_expo/static/js/web/trades-7aeec89af7fd64a9c3887ce41c494eb4.js", "_expo/static/js/web/verified-fed93f0a80f87ee5c49a8b7bb31f3214.js", "_expo/static/js/web/watchlist-35c58267db5ad8d507ba22f7b0243ddb.js"];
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

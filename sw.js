// OneMate: lets the home-screen app open without signal.
// Pages: the saved copy straight away (no waiting on the network to open), with a fresh copy saved behind it for next time;
// network first only for the reload onto a new version (?v=…, from src/update.js) or when nothing is saved yet.
// Built files (names change every build): saved copy first.
// Prices, your collection and TCGplayer card pictures come from other sites and are not touched here (your own photos are, below).
const CACHE = 'opm-v1';   // change to clear every phone's saved copy
const PHOTOS = 'opm-photos-v1';
// Every screen's code file of this build (filled in by build-web.sh). Saved as soon as this version installs, so the
// first tap on any screen opens it straight away instead of downloading its code first.
const PRECACHE = ["_expo/static/js/web/+not-found-335f100b65f7534d5ea4d21ff4b2eafc.js", "_expo/static/js/web/[id]-07c26335a7c32564bf031ddbe2d47329.js", "_expo/static/js/web/[id]-24faa67bdf19067d701318708937374d.js", "_expo/static/js/web/[id]-2505e86869d493cb5489473ad2d09a8d.js", "_expo/static/js/web/[id]-7a3aa285ef79286b5deda9faedf3fdb9.js", "_expo/static/js/web/[id]-812176503b11624f7968bfd93f38fdd1.js", "_expo/static/js/web/[id]-92b332a4086302ce543a93ce362d2ff6.js", "_expo/static/js/web/[id]-d1dd0699edc03c586e36943cf934e445.js", "_expo/static/js/web/[id]-d60f755401d51c5f2a48fa2b4cff56a7.js", "_expo/static/js/web/[id]-e3e60d6963b09ad5f5ae4fbd559bf490.js", "_expo/static/js/web/[k]-66d3438f3c0c06966bc16fc286953944.js", "_expo/static/js/web/[row]-d604f82381c31a235402fe108efa4b05.js", "_expo/static/js/web/__common-33706ee04d2886687be81d2197d8e3bf.js", "_expo/static/js/web/__expo-metro-runtime-8c088df87a31e4e6accd81c554ec290d.js", "_expo/static/js/web/_layout-150996ab6098ccfb2b774fc20d1d7c32.js", "_expo/static/js/web/_layout-91750d07f937d8e4e771e300d1eea465.js", "_expo/static/js/web/about-7ff6d5061e491fc8d6027b1fbe97bf5c.js", "_expo/static/js/web/account-11fb9dc0a30cce77ae77958cb6260dc3.js", "_expo/static/js/web/addcard-2d7bc185d4dc8904c2a4a3ab5b0a8b8c.js", "_expo/static/js/web/binders-571b3bb38fe4400e59b6072aebf419c3.js", "_expo/static/js/web/binderscan-ec37af4c67f42d87af78b20356cf4e97.js", "_expo/static/js/web/check-9c1fc8ca17de735de1ca427e7501d1b2.js", "_expo/static/js/web/consign-77b0336f0df9e296929123e67b08337a.js", "_expo/static/js/web/deals-1ed177282400da9ee945baa6218e1efe.js", "_expo/static/js/web/deck-bd6a8fb3d0ea6e7846de93bd3b4e7146.js", "_expo/static/js/web/decks-c49c6dce65ab64af1900ab5d2cc4ed95.js", "_expo/static/js/web/desk-ae64364807d7fd3df7b175a1c81e23f5.js", "_expo/static/js/web/earn-11049da16ba48ce8994f1e6f780f9268.js", "_expo/static/js/web/entry-a9ecf3018cb8f8c5bfbd2ab92dacfeaf.js", "_expo/static/js/web/fakes-a5c22cbe4ee81984c1563a860c2ac2d7.js", "_expo/static/js/web/fx-030bc8c50051bde998d38d4dc5a6bbfd.js", "_expo/static/js/web/help-426004c86414b01ebad8400f06569080.js", "_expo/static/js/web/history-32799087f09bb8b716a76ffc20401bbf.js", "_expo/static/js/web/import-62a1a13bac09324a0cdc22c7fac57500.js", "_expo/static/js/web/index-c1c173ca6b66c488498f08e750c2ce6b.js", "_expo/static/js/web/jsQR-1e66969c6cc7fca19200691b83049f33.js", "_expo/static/js/web/market-d509f03bb05ff54755f137ddf56ae41e.js", "_expo/static/js/web/meta-65553bed19399bd44b40ab2cf8332db9.js", "_expo/static/js/web/movers-667025581113e3625551387a41a5c17a.js", "_expo/static/js/web/mydecks-b42ff4d02649701a2eb8496c5869f39c.js", "_expo/static/js/web/owner-7e5a4e21918b0e9b4c4d5218632b33fc.js", "_expo/static/js/web/pick-2e63ec5c5dfbb6262bb6104df26985c3.js", "_expo/static/js/web/picks-5205cd180935c38b7f254a8686b0a3fd.js", "_expo/static/js/web/pnl-f1c5057744fe0290e92e8e593e25f767.js", "_expo/static/js/web/portfolio-da64b93b576f6022ba70008004da3723.js", "_expo/static/js/web/poster-8d6475ff651a29351dfe35942232d59a.js", "_expo/static/js/web/pro-07c68345dc4ddba02719283bb64005cb.js", "_expo/static/js/web/promos-bd55bdb1d772abe421acda103af278f7.js", "_expo/static/js/web/reset-6688619828d9109b5ec0466f93ebae9e.js", "_expo/static/js/web/rewards-edd55d2ace9be2b9ac6281aa9c11f5ce.js", "_expo/static/js/web/sales-11c11bb0972d52e3200fd47a5edf5c5b.js", "_expo/static/js/web/scan-c5801f35f293ec5e15854f6534d2c412.js", "_expo/static/js/web/search-70103d3058509db4c9185354eb960027.js", "_expo/static/js/web/sell-92e1d16b85fdd99e521c34381230bf75.js", "_expo/static/js/web/selling-0ad29d3b291b2ec83e06a585a48dac30.js", "_expo/static/js/web/sets-9e5826c41cb6cd2caafc197e5e7da7b5.js", "_expo/static/js/web/settings-2bad2d9f2075b8a7d6db62bcdb368ccd.js", "_expo/static/js/web/shop-4fde0acc18531e83ce24ceba1ce2dd00.js", "_expo/static/js/web/signup-cc65b01e3e6bd44c2fcbda27565cf0a7.js", "_expo/static/js/web/spin-687c0ebae539579bd8dc1be7c198f536.js", "_expo/static/js/web/sponsors-30cce9f814ef4601d5b2a3b29c3c3828.js", "_expo/static/js/web/stats-4cc5d7e1accf62c03fc629c67c8505c8.js", "_expo/static/js/web/store-fa0717c8f426f230af4e14b258d0783c.js", "_expo/static/js/web/tools-abf7aef38faf68c035a5a690a90ecb33.js", "_expo/static/js/web/trade-8d116f6acbfb98c2449a9460c11169c0.js", "_expo/static/js/web/tradeqr-d19d71ac69efec18b8b620be5dd23613.js", "_expo/static/js/web/traders-53a46725f03066c3945dcbd16f635318.js", "_expo/static/js/web/trades-39747eefe73c04dabfaccfbfd3e76cf9.js", "_expo/static/js/web/verified-8bd237fd466155361426c33fe75b90ad.js", "_expo/static/js/web/watchlist-5ef412fb28e892a2a94021a28a18d12b.js"];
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

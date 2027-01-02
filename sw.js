// OneMate: lets the home-screen app open without signal.
// Pages: the saved copy straight away (no waiting on the network to open), with a fresh copy saved behind it for next time;
// network first only for the reload onto a new version (?v=…, from src/update.js) or when nothing is saved yet.
// Built files (names change every build): saved copy first.
// Prices, your collection and TCGplayer card pictures come from other sites and are not touched here (your own photos are, below).
const CACHE = 'opm-v1';   // change to clear every phone's saved copy
const PHOTOS = 'opm-photos-v1';
// Every screen's code file of this build (filled in by build-web.sh). Saved as soon as this version installs, so the
// first tap on any screen opens it straight away instead of downloading its code first.
const PRECACHE = ["_expo/static/js/web/+not-found-3fa99f9d4009fe7ed96d6ca402f7a734.js", "_expo/static/js/web/[id]-4ef9f78bc4ac2836533acb480f983247.js", "_expo/static/js/web/[id]-5a68f49983177a488afd6a0306ee6d02.js", "_expo/static/js/web/[id]-6a3069ceb08d2248d3eae8a112f26bd8.js", "_expo/static/js/web/[id]-6a8d4e7641523a353b62527f426e0c4b.js", "_expo/static/js/web/[id]-b25a67e601f5b732d33b1de144f5254f.js", "_expo/static/js/web/[id]-b51375dadaa7b5a00072a8fb3fd38d3e.js", "_expo/static/js/web/[id]-e0be0b0b425c6139beab182949ab0e39.js", "_expo/static/js/web/[id]-ea0260c1120ed46bb32d5c12bda26f4f.js", "_expo/static/js/web/[id]-f6f0f5978b1bbb6ebf39dc2e03e43de6.js", "_expo/static/js/web/[k]-f50c2861c18eb1799aacdb69b9b90c4f.js", "_expo/static/js/web/[row]-d634fe5dc2eac8dac1478c2c0509533b.js", "_expo/static/js/web/__common-6de0c98289513971f130a13a2d28343a.js", "_expo/static/js/web/__expo-metro-runtime-8c088df87a31e4e6accd81c554ec290d.js", "_expo/static/js/web/_layout-30543ad6424c37bce813bbf912cf7817.js", "_expo/static/js/web/_layout-88f4aa58b53cb5b0ff203d83e7855e59.js", "_expo/static/js/web/about-268630120634c695497714d4953244b9.js", "_expo/static/js/web/account-efcf352676f1eab0481f2ff643170884.js", "_expo/static/js/web/addcard-72ab4e40d25650d30a73ada76941ee04.js", "_expo/static/js/web/binders-c9828707695b8ad6d3cced23566ab767.js", "_expo/static/js/web/binderscan-448165eb92f5fb68a07080310842e0d6.js", "_expo/static/js/web/check-4bed0a6f4171bb5ff1193f7ad542857c.js", "_expo/static/js/web/consign-ee59c2a20c65987d065150f226cfe6f3.js", "_expo/static/js/web/deals-4c6bf4535395cc244523e7f64c4595f0.js", "_expo/static/js/web/deck-d113e29ab76cd06fafa4eab331e5e949.js", "_expo/static/js/web/decks-c49c6dce65ab64af1900ab5d2cc4ed95.js", "_expo/static/js/web/desk-6bc714b702c4c799ca446c89640a8ef2.js", "_expo/static/js/web/earn-efe08fa20b45e796fc225ff206550730.js", "_expo/static/js/web/entry-11ea1cea7dbe4f31640887e2277d6240.js", "_expo/static/js/web/fakes-0babbea0ca9a63b78eaaad5eb6dc0031.js", "_expo/static/js/web/fx-d73b81376df9db3117a0941e84395420.js", "_expo/static/js/web/help-e89c09ba88a0d275fc40b2d252fe39e9.js", "_expo/static/js/web/history-ea37a44886a23d2905e032b3a87113c6.js", "_expo/static/js/web/import-d476f3d94833ea1f7d4a7f36031e3da9.js", "_expo/static/js/web/index-1b2a0ab06a90aab36a2b9f51e890a5f9.js", "_expo/static/js/web/jsQR-15dc8fb134c7c73d32027fa262d272b1.js", "_expo/static/js/web/market-27a47e3126ce1799e0754a3e834c6efb.js", "_expo/static/js/web/meta-65553bed19399bd44b40ab2cf8332db9.js", "_expo/static/js/web/movers-664b7c24ce5828ce65812b99bd7e338b.js", "_expo/static/js/web/mydecks-f9df2a6b366b06c6934c76c7deb2b81d.js", "_expo/static/js/web/owner-d2118f6002f4c9d1a4a74aea2e29ad6d.js", "_expo/static/js/web/pick-ca4883af7dc7ce992d0667760de4fc69.js", "_expo/static/js/web/picks-c530aca176132e570b18c82ab424fe60.js", "_expo/static/js/web/pnl-6a4c42d95ba9ab2ec13ffac62ff7b8e6.js", "_expo/static/js/web/portfolio-3754290c2567f8742607f192226f9e74.js", "_expo/static/js/web/poster-05f7ae762c05640e1d6b3fe9002eb2d5.js", "_expo/static/js/web/pro-a07f9b428c6c65bcc906ddafa741b28e.js", "_expo/static/js/web/promos-bd55bdb1d772abe421acda103af278f7.js", "_expo/static/js/web/reset-9d131a817435daf3f7af6d18926c7d82.js", "_expo/static/js/web/rewards-f03aaa2ce34b8b1f04383fa1b3459b3a.js", "_expo/static/js/web/sales-d64f3aa97501552726ca817b36a455c1.js", "_expo/static/js/web/scan-51e3a415e0a25ee61e044cb65edc0b6a.js", "_expo/static/js/web/search-4a96cb6b00d9089807bc71c14d2e800b.js", "_expo/static/js/web/sell-7ad5712dc80d3757eb589835eddf3863.js", "_expo/static/js/web/selling-8d475ef6031de458ffdfa04553c361f2.js", "_expo/static/js/web/sets-093901ca662bb51122fdab2b202ad3bd.js", "_expo/static/js/web/settings-8202c9b7c6338a544120834eccccb0f3.js", "_expo/static/js/web/shop-271c30d704781f1e6b6b95baf7b9bf7a.js", "_expo/static/js/web/signup-93db3983aeba9a4ce2c6c9638f2693cd.js", "_expo/static/js/web/spin-687c0ebae539579bd8dc1be7c198f536.js", "_expo/static/js/web/sponsors-0a9dfbb45dbeb431f2d5814e7e59c1cc.js", "_expo/static/js/web/stats-077d66ac51d523d8159bd3884e36d324.js", "_expo/static/js/web/store-4a0f6fe86823bda7e4d5a952c755d01e.js", "_expo/static/js/web/tools-99fc43c5af13a2204ed28d3069f0ab05.js", "_expo/static/js/web/trade-da872b4549cda6d6c9fd50df79d074d1.js", "_expo/static/js/web/tradeqr-0952f1608cb628fce33591d478231805.js", "_expo/static/js/web/traders-9402a9091f67433e66b7028928866c41.js", "_expo/static/js/web/trades-3e78beaa61d3015b6f0a1b2df6395698.js", "_expo/static/js/web/verified-f0152653d2e4c092cb8fb49cab81c899.js", "_expo/static/js/web/watchlist-d5aba8f064a7d314622d28a308cfa6cb.js"];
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

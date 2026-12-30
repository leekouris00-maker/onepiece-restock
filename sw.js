// OneMate: lets the home-screen app open without signal.
// Pages: the saved copy straight away (no waiting on the network to open), with a fresh copy saved behind it for next time;
// network first only for the reload onto a new version (?v=…, from src/update.js) or when nothing is saved yet.
// Built files (names change every build): saved copy first.
// Prices, your collection and TCGplayer card pictures come from other sites and are not touched here (your own photos are, below).
const CACHE = 'opm-v1';   // change to clear every phone's saved copy
const PHOTOS = 'opm-photos-v1';
// Every screen's code file of this build (filled in by build-web.sh). Saved as soon as this version installs, so the
// first tap on any screen opens it straight away instead of downloading its code first.
const PRECACHE = ["_expo/static/js/web/+not-found-3fa99f9d4009fe7ed96d6ca402f7a734.js", "_expo/static/js/web/[id]-081f83a3349a930ed20eeb09d26c0cd3.js", "_expo/static/js/web/[id]-29c8c1f1a444c08679f7362d68d2bedb.js", "_expo/static/js/web/[id]-3dff216a62e4b333d254590d1c710ea8.js", "_expo/static/js/web/[id]-4c9393b4e7d8dc3242171f98ce82f226.js", "_expo/static/js/web/[id]-872efbbad4ecb1f43df281c801b1798a.js", "_expo/static/js/web/[id]-958f8dcdfe3e41438de92a0b433fe7fd.js", "_expo/static/js/web/[id]-a51c863f8fa749f5df09961bcf9992b6.js", "_expo/static/js/web/[id]-ac0605b3f1d36f28c3b533b8cf32ff32.js", "_expo/static/js/web/[id]-c77b394a80c1aa342039a6be57f536f4.js", "_expo/static/js/web/[k]-118c5b261dc82c45e36c43a97e827e1b.js", "_expo/static/js/web/[row]-229bd2cd0aace8d35c6de6facacb24ec.js", "_expo/static/js/web/__common-f0d62e110da670d9cbea72c162b3eb9c.js", "_expo/static/js/web/__expo-metro-runtime-8c088df87a31e4e6accd81c554ec290d.js", "_expo/static/js/web/_layout-00d0c7b61561a18f5a54e5c9dc634917.js", "_expo/static/js/web/_layout-160608bde6a1dfbe66352bdf02d30526.js", "_expo/static/js/web/about-19bf45142d3194149720fcf13596d9cd.js", "_expo/static/js/web/account-f9afa72b6671e7b311ea55e2ceb78513.js", "_expo/static/js/web/addcard-3f58b6a881f5c20d874830e7cc5098da.js", "_expo/static/js/web/binders-1736b334bfc8c55be9f19308189e131c.js", "_expo/static/js/web/binderscan-533bc12ffb1b03b20273d050a179f58a.js", "_expo/static/js/web/check-9cf88e142b5d0fb492d21d0f8fac3bac.js", "_expo/static/js/web/consign-62fe7d23f616663cf6cb75ccaa1cf596.js", "_expo/static/js/web/deals-cde650d89505652b56189a7e7b6df675.js", "_expo/static/js/web/deck-15e2b5ce661a7d029c3f1aeb1526a5f5.js", "_expo/static/js/web/decks-c49c6dce65ab64af1900ab5d2cc4ed95.js", "_expo/static/js/web/desk-623a9c22b7c89ed6832258ef66352685.js", "_expo/static/js/web/earn-a57bb8941f898910a00898ac91ccac6e.js", "_expo/static/js/web/entry-aa994be68343f7f3b8cab392b294041f.js", "_expo/static/js/web/fakes-a2c42afda5d4f38ffec38bdf5c1dc443.js", "_expo/static/js/web/fx-c793a8b662687c7a9ce493daf56f4bb5.js", "_expo/static/js/web/help-c9716aad5692eee8f984b7927a392a7d.js", "_expo/static/js/web/history-1554c2171bc4ab27bcfd51c885a5087b.js", "_expo/static/js/web/import-0779d847caa21c0e2f88ee741efde3ca.js", "_expo/static/js/web/index-62e12919a3141a47d6de017b604cbc9b.js", "_expo/static/js/web/jsQR-e2b93f2844679bd309437b216f8efb65.js", "_expo/static/js/web/market-b01e5ba9b8a9f75a56078a3eb12dccd2.js", "_expo/static/js/web/meta-65553bed19399bd44b40ab2cf8332db9.js", "_expo/static/js/web/movers-11e8d2962ab8d2473da938fa73195e6d.js", "_expo/static/js/web/mydecks-e08ba89a2bd21befc7268878e3840a8b.js", "_expo/static/js/web/owner-acb91e850c231511dcfada37fa9d6c6a.js", "_expo/static/js/web/pick-1ea3e0499a124bf09aafe57f87d2440d.js", "_expo/static/js/web/picks-e2688250ac076ebfd43d654c65aa223e.js", "_expo/static/js/web/pnl-2383fa3b064f61c5aebf2368f9e9e5b4.js", "_expo/static/js/web/portfolio-3ed021c14a474a55bdc54a48866a0dac.js", "_expo/static/js/web/poster-581b1c083cd6caf2daefc0b941b835a0.js", "_expo/static/js/web/pro-860e8171019239022d06bd0e72bf2388.js", "_expo/static/js/web/promos-bd55bdb1d772abe421acda103af278f7.js", "_expo/static/js/web/reset-e126fa9126830fb4144dc4372e5f57b1.js", "_expo/static/js/web/rewards-ae1521c9b8a62c6974b1fa927df4447c.js", "_expo/static/js/web/sales-deec77aea31793ac1bdc950a41b670a3.js", "_expo/static/js/web/scan-076711596421be349f2a387bb7367e46.js", "_expo/static/js/web/search-6e6d98bb6318beee56c958d6688b899a.js", "_expo/static/js/web/sell-ba29071ea83a568754812b38cdc62f34.js", "_expo/static/js/web/selling-b203917a05d1e36c5605adffbe271d3f.js", "_expo/static/js/web/sets-e625cfe0c5737386acb6ee614f23da7a.js", "_expo/static/js/web/settings-be08dc50dbad7699c27fc8fd79ce00c5.js", "_expo/static/js/web/shop-d31edc087ba996bfacd073a05661e687.js", "_expo/static/js/web/signup-3fce8e56e4c767ff13d9819e4affb395.js", "_expo/static/js/web/spin-687c0ebae539579bd8dc1be7c198f536.js", "_expo/static/js/web/sponsors-861d0b6de8f95d2128d02686d856f530.js", "_expo/static/js/web/stats-7071a7dadce669fb2ebad3e45288b58e.js", "_expo/static/js/web/store-0c26a787456320442abb041c87711ca5.js", "_expo/static/js/web/tools-68bdf4e5718bddd4da16f1548551fab3.js", "_expo/static/js/web/trade-3cdf1829d7d5b41c620d55aa32ef603a.js", "_expo/static/js/web/tradeqr-4663cafe7357401236b3998a83b86f22.js", "_expo/static/js/web/traders-ee89a8e7a3bba64b4f7704baa7808bec.js", "_expo/static/js/web/trades-f8bceed311b6bace9dd88af885e60861.js", "_expo/static/js/web/verified-740f3917a5610366449c98ee1925e298.js", "_expo/static/js/web/watchlist-a5aacfa1f809b11db28d11fdd9e4cc11.js"];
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

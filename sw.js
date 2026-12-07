// OneMate: lets the home-screen app open without signal.
// Pages: the saved copy straight away (no waiting on the network to open), with a fresh copy saved behind it for next time;
// network first only for the reload onto a new version (?v=…, from src/update.js) or when nothing is saved yet.
// Built files (names change every build): saved copy first.
// Prices, your collection and TCGplayer card pictures come from other sites and are not touched here (your own photos are, below).
const CACHE = 'opm-v1';   // change to clear every phone's saved copy
const PHOTOS = 'opm-photos-v1';
// Every screen's code file of this build (filled in by build-web.sh). Saved as soon as this version installs, so the
// first tap on any screen opens it straight away instead of downloading its code first.
const PRECACHE = ["_expo/static/js/web/[id]-2a139d06dfebdcb148f721140f3e9e60.js", "_expo/static/js/web/[id]-332163f824a7cd2f6e28be5b57908b5a.js", "_expo/static/js/web/[id]-3e4934f4d5a7b77463ac91beea16b2d2.js", "_expo/static/js/web/[id]-541e1c82c3162e846a7595d6f4d0b5af.js", "_expo/static/js/web/[id]-64fdc27ce9217804bbc0e3e7c06f9c8f.js", "_expo/static/js/web/[id]-be24a70ce5f558c408abfe316b5fc154.js", "_expo/static/js/web/[id]-c67970e30bb7ea563a48639ac22ac825.js", "_expo/static/js/web/[id]-fa84dd4d5f98d906cb182518502925cd.js", "_expo/static/js/web/[k]-7ca38709571349f1a09663ccd642ba15.js", "_expo/static/js/web/[row]-7c0a0139b444e14a31c353bdc4d9b654.js", "_expo/static/js/web/__common-7b8c9fba530c35ce4243b807ae6ed284.js", "_expo/static/js/web/__expo-metro-runtime-8c088df87a31e4e6accd81c554ec290d.js", "_expo/static/js/web/_layout-7340c017e5e68463b5d281d3b75536b4.js", "_expo/static/js/web/_layout-ff0f76b8e883bcfb84328b8bbc46f03c.js", "_expo/static/js/web/about-3599a472703a0ebb083b9178593b8dbe.js", "_expo/static/js/web/account-2e336e8cace05368c89ee218543ac4e5.js", "_expo/static/js/web/addcard-70805fccb68f18ead8b65512e76f4b88.js", "_expo/static/js/web/binders-15d7c6d15df8a9ebf438ee13cdff3987.js", "_expo/static/js/web/binderscan-ffea1149621d8fdc1fb51903f174eabd.js", "_expo/static/js/web/deals-29d968b880230ed852ccfbcbcc884ced.js", "_expo/static/js/web/deck-594d5b592011bdbbf9fd116032083d5e.js", "_expo/static/js/web/decks-0dc677163d7e978adaade3808d652746.js", "_expo/static/js/web/earn-d74bebed596414522376fd4e56039654.js", "_expo/static/js/web/entry-b75fd10ad53e35bc6b929e97743e0f45.js", "_expo/static/js/web/help-6de51842ee2e475842269b257606ea7a.js", "_expo/static/js/web/import-df6d96518c6e7b92f7ce68cf45d8a7ce.js", "_expo/static/js/web/index-5dfe4de27e4f0abc6c1b548d681e1eab.js", "_expo/static/js/web/market-5b00de5f16936680919aea06bd9c28be.js", "_expo/static/js/web/meta-7b04a37f8e31f35a55c07e6446a3de86.js", "_expo/static/js/web/movers-56551cb69e8f424a159e3194b194a08e.js", "_expo/static/js/web/mydecks-692d9666eb5ddcf938e3ec0937dfcbde.js", "_expo/static/js/web/pick-5740e141a1cbd3f0627793d0c4a6a52e.js", "_expo/static/js/web/pnl-90852ffb1669747ecf4eed436a154cd6.js", "_expo/static/js/web/portfolio-cdc85b5cf7a06906e667c7d9be7879c8.js", "_expo/static/js/web/poster-276f5abca0770281ac95c7e8bc7f89f2.js", "_expo/static/js/web/pro-83d1f800027f2d8fed1004d04a964a86.js", "_expo/static/js/web/promos-662720f9e59fd498a93cbccb24c6796f.js", "_expo/static/js/web/rewards-790a87f257c65327b95690a70de67ed4.js", "_expo/static/js/web/sales-549bcbdee7f4847853e93a23a9b2768d.js", "_expo/static/js/web/scan-8cd60470022db79b66a6462673c470ac.js", "_expo/static/js/web/search-4c11a749a477ed7b6d2e762af6ad1364.js", "_expo/static/js/web/sell-c49510d5e720dc7ff50ad744cdd2f2d0.js", "_expo/static/js/web/selling-f357611e6cef873f51ae53a55a5ed547.js", "_expo/static/js/web/sets-672eed9744758e91c49c0157290ae42b.js", "_expo/static/js/web/settings-f7b14e32d800711e55c8deb6dbf561ec.js", "_expo/static/js/web/shop-afd7764945934e8f3fc6af775277f25d.js", "_expo/static/js/web/spin-d3efcd195315814abfa636e98ff650d6.js", "_expo/static/js/web/stats-a812241c4fab11e72e315629c80bf575.js", "_expo/static/js/web/store-ead0c6198600883d6da19d577811af1e.js", "_expo/static/js/web/tools-56b1f6b3c672309203778b029a65be0e.js", "_expo/static/js/web/trade-30b693fe2ea7f57e53a46918fea07cb7.js", "_expo/static/js/web/tradeqr-d2444a16847f1a6d53cf3a50ff43c71c.js", "_expo/static/js/web/traders-3f7a141a2446282b791c0e21e0503358.js", "_expo/static/js/web/trades-2fd543c2084c0604882c6c81e8549196.js", "_expo/static/js/web/watchlist-c9844e54c2b3a3d0ee2a210f75a89b73.js"];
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

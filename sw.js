// OneMate: lets the home-screen app open without signal.
// Pages: the saved copy straight away (no waiting on the network to open), with a fresh copy saved behind it for next time;
// network first only for the reload onto a new version (?v=…, from src/update.js) or when nothing is saved yet.
// Built files (names change every build): saved copy first.
// Prices, your collection and TCGplayer card pictures come from other sites and are not touched here (your own photos are, below).
const CACHE = 'opm-v1';   // change to clear every phone's saved copy
const PHOTOS = 'opm-photos-v1';
// Every screen's code file of this build (filled in by build-web.sh). Saved as soon as this version installs, so the
// first tap on any screen opens it straight away instead of downloading its code first.
const PRECACHE = ["_expo/static/js/web/+not-found-79869434d7775c8d3d77d06715e454ef.js", "_expo/static/js/web/[id]-0b3df8d1e768622d76c33425086b8f8b.js", "_expo/static/js/web/[id]-41d711a8ff47c710d56dcafe0e466e8b.js", "_expo/static/js/web/[id]-8558dc5463c2a1633b942fdffb402922.js", "_expo/static/js/web/[id]-aa25168143bdbe04b0ef6c40ffc3d767.js", "_expo/static/js/web/[id]-ab384010f04dc2fd60260828a56b3191.js", "_expo/static/js/web/[id]-b84f09d346888175be43558ba6efc783.js", "_expo/static/js/web/[id]-efa05f8cc3db012418e96a70449c6ba3.js", "_expo/static/js/web/[id]-f89788dc76a74ca015c511054a93108c.js", "_expo/static/js/web/[k]-6cb23f7388089af55aa4e87501f55bfc.js", "_expo/static/js/web/[row]-ebeeb7a4d3ed6281e8d66a7123e97609.js", "_expo/static/js/web/__common-284f790fe639446a395fcb49d4467c47.js", "_expo/static/js/web/__expo-metro-runtime-8c088df87a31e4e6accd81c554ec290d.js", "_expo/static/js/web/_layout-3b69d792d14fa1d7194d2324b4f3c0a5.js", "_expo/static/js/web/_layout-b448f0d4a9a9de01b1c64d2bf121f06b.js", "_expo/static/js/web/about-c467548087f134eb990b3edfe9de109b.js", "_expo/static/js/web/account-2719f05594fb9165db31815c416e5f3f.js", "_expo/static/js/web/addcard-b56e68f2c52fd6dc2284f3daec310056.js", "_expo/static/js/web/binders-891424a1151b55a0f5957daf9b569f46.js", "_expo/static/js/web/binderscan-a968fbafac8c951189ddfa04f0356e91.js", "_expo/static/js/web/check-616d85cb27e82fee845345c03d9be78d.js", "_expo/static/js/web/consign-b00383ebfd327fe7dc78d68017672e8a.js", "_expo/static/js/web/deals-ed9d0f8dd01b513d16dfa7944b899f88.js", "_expo/static/js/web/deck-c1ad2046c234d8922ff8e76d7fc3c9cb.js", "_expo/static/js/web/decks-1a5a0a9253a7a2422870e82bbd930695.js", "_expo/static/js/web/desk-31f21a6ce0913bff7697d07994aa12f0.js", "_expo/static/js/web/earn-1f9b1dc826bc705d81bcdbfd242fdf8b.js", "_expo/static/js/web/entry-0c84217e75df4d3d6f3a9e88c9217312.js", "_expo/static/js/web/fx-33b9ac74edb1432cca60377115851b4c.js", "_expo/static/js/web/help-c6388479b0949a519557deb52dda5d33.js", "_expo/static/js/web/history-2604d82dd2ba3e33201fd622e0cca070.js", "_expo/static/js/web/import-4a867002fac7a2ce6ddd9c0197bd5a61.js", "_expo/static/js/web/index-ef387e3195ff3a4f83bfaeaa1cbdd101.js", "_expo/static/js/web/market-f2b4b57c82642c7eef6225666a764bd0.js", "_expo/static/js/web/meta-0f1d03fa1664b1393e3c9439866b9dc1.js", "_expo/static/js/web/movers-4b423682faf5c8e5924dc9e73d64538f.js", "_expo/static/js/web/mydecks-28e51c693b4c9ecf7661145565e537cc.js", "_expo/static/js/web/owner-8d7f3d2262a26abd67c5d2043130a6f6.js", "_expo/static/js/web/pick-6a2b6435866bdd8b5ae4c1f690cd13e7.js", "_expo/static/js/web/picks-ec33c28d3ddc1d394def6ca5190fd7ec.js", "_expo/static/js/web/pnl-3cded8b8caf785e1645e34532a96c35d.js", "_expo/static/js/web/portfolio-c7761c659432ef2cfb0c6d7e07646b08.js", "_expo/static/js/web/poster-306fd184e2451b7def1b4edcb88dea8c.js", "_expo/static/js/web/pro-d6d6b98bf3e6217433cc74debc520fb0.js", "_expo/static/js/web/promos-9d73208dbc8b118712e96848b40989d2.js", "_expo/static/js/web/report-5d238f7d24e20d2ef3f8df7e5648a81e.js", "_expo/static/js/web/reset-7a4ad185a02d945c1ba4042b5dbf3a09.js", "_expo/static/js/web/rewards-a2df0ff172d5ee233dd2e70c7b8eb9fc.js", "_expo/static/js/web/sales-5a2e87aa4587e7fb0444be8032150081.js", "_expo/static/js/web/scan-1ad663d5b94ba81f0f3133c1a7da5581.js", "_expo/static/js/web/search-c3f78d09a501b6a964cb7dc26ee42947.js", "_expo/static/js/web/sell-4cd42ad67c3185b2c5a62c7a75cdf0db.js", "_expo/static/js/web/selling-399ec2b63c017f3f4df2d5b166eb95c9.js", "_expo/static/js/web/sets-497d55ec474fddf00eb2ca9ddbf25328.js", "_expo/static/js/web/settings-cfa2b8dc26694ef0b7e50d4557e7ddb2.js", "_expo/static/js/web/shop-b7829a4f4964d06187d14375d208ae08.js", "_expo/static/js/web/signup-12eca2e88da51913eddfb595980c9450.js", "_expo/static/js/web/spin-e0d286ee166e4c0b42bfbc6f57a537e1.js", "_expo/static/js/web/sponsors-c462c0f3084a70c278a2f2f212c3d7ea.js", "_expo/static/js/web/stats-3dad3736f456132991b7b30a389884c0.js", "_expo/static/js/web/store-1d783b5eb4369e7b591c8187844eae4e.js", "_expo/static/js/web/tools-b574bea40747d92d99cc0c1b148328a7.js", "_expo/static/js/web/trade-86dde2e035bb3219dc8991b9537419f6.js", "_expo/static/js/web/tradeqr-c73aadf48890adb2be2814405d3bfebc.js", "_expo/static/js/web/traders-175313c8ea0e7135b99708937767fdf3.js", "_expo/static/js/web/trades-6d1b77114a6e34d36069886380101476.js", "_expo/static/js/web/verified-d682e321bd1b841f68beb5c9abe9754e.js", "_expo/static/js/web/watchlist-e7a6020d9e71dbccf7d608e09d22eb97.js"];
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

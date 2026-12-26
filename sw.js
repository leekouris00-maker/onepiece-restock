// OneMate: lets the home-screen app open without signal.
// Pages: the saved copy straight away (no waiting on the network to open), with a fresh copy saved behind it for next time;
// network first only for the reload onto a new version (?v=…, from src/update.js) or when nothing is saved yet.
// Built files (names change every build): saved copy first.
// Prices, your collection and TCGplayer card pictures come from other sites and are not touched here (your own photos are, below).
const CACHE = 'opm-v1';   // change to clear every phone's saved copy
const PHOTOS = 'opm-photos-v1';
// Every screen's code file of this build (filled in by build-web.sh). Saved as soon as this version installs, so the
// first tap on any screen opens it straight away instead of downloading its code first.
const PRECACHE = ["_expo/static/js/web/+not-found-79869434d7775c8d3d77d06715e454ef.js", "_expo/static/js/web/[id]-0b3df8d1e768622d76c33425086b8f8b.js", "_expo/static/js/web/[id]-384b5f40e4d5d382750feab00f0f4c04.js", "_expo/static/js/web/[id]-55eab852f889a8d3170190052446cb1d.js", "_expo/static/js/web/[id]-648811f659f8ccb3aecc7726039f8cf6.js", "_expo/static/js/web/[id]-71599b8edb9b00d1f2c4b7d5a50178c8.js", "_expo/static/js/web/[id]-78a5f761fc80b3a5a6cf3ae56d2ad98d.js", "_expo/static/js/web/[id]-d7e2d0a7a6380e7806e72ec1d51abf25.js", "_expo/static/js/web/[id]-efa05f8cc3db012418e96a70449c6ba3.js", "_expo/static/js/web/[k]-a17ab00b4c62d015d672bcc1c8bd1281.js", "_expo/static/js/web/[row]-ebeeb7a4d3ed6281e8d66a7123e97609.js", "_expo/static/js/web/__common-df8cffef088810b93ab478b07e328a9a.js", "_expo/static/js/web/__expo-metro-runtime-8c088df87a31e4e6accd81c554ec290d.js", "_expo/static/js/web/_layout-b448f0d4a9a9de01b1c64d2bf121f06b.js", "_expo/static/js/web/_layout-d3febc968e26b7caf387f12e984c5cf5.js", "_expo/static/js/web/about-c467548087f134eb990b3edfe9de109b.js", "_expo/static/js/web/account-2719f05594fb9165db31815c416e5f3f.js", "_expo/static/js/web/addcard-b56e68f2c52fd6dc2284f3daec310056.js", "_expo/static/js/web/binders-1b4f4612a204e119d875d153e6fb14dc.js", "_expo/static/js/web/binderscan-c3042e67fd8cd7492af5223185b3ddb7.js", "_expo/static/js/web/check-af2e54a42ec309e9d71d93291a0a4d2d.js", "_expo/static/js/web/consign-05f4a2f3c8e2d536387642405a02f029.js", "_expo/static/js/web/deals-ed9d0f8dd01b513d16dfa7944b899f88.js", "_expo/static/js/web/deck-f22a2b49ccf4a53ebe090bcc08f35b0b.js", "_expo/static/js/web/decks-1a5a0a9253a7a2422870e82bbd930695.js", "_expo/static/js/web/desk-bff58768058c27d8ccafdae1e9db58c6.js", "_expo/static/js/web/earn-1e4cd6344187dc5d7622a43493928b22.js", "_expo/static/js/web/entry-8cdae199c95e441b9a1d307fb4cccca6.js", "_expo/static/js/web/fx-33b9ac74edb1432cca60377115851b4c.js", "_expo/static/js/web/help-c6388479b0949a519557deb52dda5d33.js", "_expo/static/js/web/history-2604d82dd2ba3e33201fd622e0cca070.js", "_expo/static/js/web/import-4a867002fac7a2ce6ddd9c0197bd5a61.js", "_expo/static/js/web/index-ef387e3195ff3a4f83bfaeaa1cbdd101.js", "_expo/static/js/web/market-f2b4b57c82642c7eef6225666a764bd0.js", "_expo/static/js/web/meta-0f1d03fa1664b1393e3c9439866b9dc1.js", "_expo/static/js/web/movers-4b423682faf5c8e5924dc9e73d64538f.js", "_expo/static/js/web/mydecks-f5a30a4c2ad9fdd77ac5907fcee0c340.js", "_expo/static/js/web/owner-69d938891c5a49b290549048336c5148.js", "_expo/static/js/web/pick-c25778279995d9267130c3d70400d078.js", "_expo/static/js/web/picks-8ba601200540d19d94d0e636028b804f.js", "_expo/static/js/web/pnl-050cf03d940c428aa32be8ce32237583.js", "_expo/static/js/web/portfolio-c7761c659432ef2cfb0c6d7e07646b08.js", "_expo/static/js/web/poster-25dc19ec8e8f4b8e21371d37edbf60ce.js", "_expo/static/js/web/pro-2ef9bc00da7aeaee35f53aed6864aa14.js", "_expo/static/js/web/promos-9d73208dbc8b118712e96848b40989d2.js", "_expo/static/js/web/report-5d238f7d24e20d2ef3f8df7e5648a81e.js", "_expo/static/js/web/reset-7a4ad185a02d945c1ba4042b5dbf3a09.js", "_expo/static/js/web/rewards-4b312a81f3dfb3bcc63e70a54ce389f3.js", "_expo/static/js/web/sales-4e8e1dfa47ffc77c2f1944329ab7ebdd.js", "_expo/static/js/web/scan-5730f1c88c8afcc114ab8dff3c81c82d.js", "_expo/static/js/web/search-c3f78d09a501b6a964cb7dc26ee42947.js", "_expo/static/js/web/sell-4cd42ad67c3185b2c5a62c7a75cdf0db.js", "_expo/static/js/web/selling-399ec2b63c017f3f4df2d5b166eb95c9.js", "_expo/static/js/web/sets-16d2b281489a0bc5bf07882a0f502117.js", "_expo/static/js/web/settings-bb73ef3dfeba8be07c5ba87bb6f3d0fe.js", "_expo/static/js/web/shop-bfd3fa424e1553e3964bb95c845e3164.js", "_expo/static/js/web/signup-12eca2e88da51913eddfb595980c9450.js", "_expo/static/js/web/spin-e0d286ee166e4c0b42bfbc6f57a537e1.js", "_expo/static/js/web/sponsors-407375205bd34c89e441671eccd8d5a3.js", "_expo/static/js/web/stats-3dad3736f456132991b7b30a389884c0.js", "_expo/static/js/web/store-1d783b5eb4369e7b591c8187844eae4e.js", "_expo/static/js/web/tools-b574bea40747d92d99cc0c1b148328a7.js", "_expo/static/js/web/trade-b68997c8de2fe9df0003fc200979aa80.js", "_expo/static/js/web/tradeqr-af8939e8611b5934c5883a77801bba83.js", "_expo/static/js/web/traders-175313c8ea0e7135b99708937767fdf3.js", "_expo/static/js/web/trades-568ed71f9c89773a00b160a1b42e738e.js", "_expo/static/js/web/verified-80c7ef40f4a6ad4b3b26b4c0d3f87fb7.js", "_expo/static/js/web/watchlist-991d93633b5f1c2a3836131d1953d29c.js"];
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

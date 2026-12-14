// OneMate: lets the home-screen app open without signal.
// Pages: the saved copy straight away (no waiting on the network to open), with a fresh copy saved behind it for next time;
// network first only for the reload onto a new version (?v=…, from src/update.js) or when nothing is saved yet.
// Built files (names change every build): saved copy first.
// Prices, your collection and TCGplayer card pictures come from other sites and are not touched here (your own photos are, below).
const CACHE = 'opm-v1';   // change to clear every phone's saved copy
const PHOTOS = 'opm-photos-v1';
// Every screen's code file of this build (filled in by build-web.sh). Saved as soon as this version installs, so the
// first tap on any screen opens it straight away instead of downloading its code first.
const PRECACHE = ["_expo/static/js/web/[id]-4bc219a8ee0712a36957079c53c78d90.js", "_expo/static/js/web/[id]-52572746f7b771666eba132bced735f3.js", "_expo/static/js/web/[id]-5c80943c62ec4d756fc16ef58c11eaea.js", "_expo/static/js/web/[id]-6ed1fce0fb9fc1017945d2c7f28cf570.js", "_expo/static/js/web/[id]-b8a9ec01726416b3621ca24a04971cd9.js", "_expo/static/js/web/[id]-cb8c76862c6136a72f89af4c804f4580.js", "_expo/static/js/web/[id]-d165d0963ff8bae214cef5698d4bc7db.js", "_expo/static/js/web/[id]-f7bcbef7924a1cd98eb5bc1b9190fbcc.js", "_expo/static/js/web/[k]-126144eec273ca292ea2060c4fab62e2.js", "_expo/static/js/web/[row]-bd8becd438f3d75b98faf9c99621da80.js", "_expo/static/js/web/__common-7e0add617771a96304299bc1423ef7dd.js", "_expo/static/js/web/__expo-metro-runtime-6e3724ee93cf01d4fc4eda69f1d718fc.js", "_expo/static/js/web/_layout-75affb86f247885378d91641a4bac46b.js", "_expo/static/js/web/_layout-a91e38a636bbc10af2f6a816eaf5abb6.js", "_expo/static/js/web/about-69036f4a20cedf399defbf2f634bf807.js", "_expo/static/js/web/account-156cc3fae7d33f3c75735ade45263aea.js", "_expo/static/js/web/addcard-73cfb021641e907e742260de966cf689.js", "_expo/static/js/web/binders-580087f43d89141871ac9fff6388bb2e.js", "_expo/static/js/web/binderscan-2cd017c1dceb6f679a6df8154fef3b91.js", "_expo/static/js/web/deals-c580705ed8e18d43c64b3904dd36d9c3.js", "_expo/static/js/web/deck-f2de2b3e5351736ac0ad77e88bce0933.js", "_expo/static/js/web/decks-fbce155985015c64f3535309966fe8a5.js", "_expo/static/js/web/earn-5dda56f6b960d372ac3c97cdd3438bfc.js", "_expo/static/js/web/entry-3994a0a8594dbddacac1a4d5e2fe0911.js", "_expo/static/js/web/help-d8f04c05b5982400f933068d28d29304.js", "_expo/static/js/web/import-e86e792bec029496a7d716fb4c4354f6.js", "_expo/static/js/web/index-00dc1883f61c229c9784788ec8676aef.js", "_expo/static/js/web/market-555b1e1ee89826bb7a3533713a8d3bca.js", "_expo/static/js/web/meta-e5d27f2d73e6f4c55f3e0b1b692e167d.js", "_expo/static/js/web/movers-f14e0cb979288c045b67907337332ab7.js", "_expo/static/js/web/mydecks-4e775b7feef4025b85af6d4e8c65fddb.js", "_expo/static/js/web/pick-da6281aacb59a5a61b7a95e0bacba839.js", "_expo/static/js/web/pnl-a7f8a23c6ebf3fb9bfde34d690b34dae.js", "_expo/static/js/web/portfolio-1824b5abfa1185477a05a878135ed88b.js", "_expo/static/js/web/poster-44a175f0920cc6f66e0e888cb454defb.js", "_expo/static/js/web/pro-bdb3016814c9ab6072bbd58a44a80b6f.js", "_expo/static/js/web/promos-e9f9922568e76d26850110fff68f5e0c.js", "_expo/static/js/web/report-2eb719d4bb0fea3b7bf78461900a363a.js", "_expo/static/js/web/reset-e5e388ee2829c68ec8d961a15e3e3791.js", "_expo/static/js/web/rewards-1b2214f8da20a9b44e195607f1bce025.js", "_expo/static/js/web/sales-525fd1571dd078e60e0f2fc1b74a25d9.js", "_expo/static/js/web/scan-ba7c37eb0627e04487f60fc1c0f3f456.js", "_expo/static/js/web/search-b5bd77f4c153ac8491a26d872c9151f3.js", "_expo/static/js/web/sell-317ffe8e1e43b48d59ac5351665ec5a6.js", "_expo/static/js/web/selling-831a8858ed8e1667eacfcf03903782c9.js", "_expo/static/js/web/sets-704a33c2aaee515dc09e600cf96165b9.js", "_expo/static/js/web/settings-876d72db0f68bb57c45b03f0e790f92c.js", "_expo/static/js/web/shop-9b7fdd0a79ef61d1bcacdf642fca5f5d.js", "_expo/static/js/web/signup-00a33fd9221f23b5da61bdeb3f613abc.js", "_expo/static/js/web/spin-27ca49daa0defb5cd8f160f45a67350b.js", "_expo/static/js/web/sponsors-4b259e946ba87bd9357ebb2b6ba0752e.js", "_expo/static/js/web/stats-d50d4a003242d5fe7109b9cfe9d92bb9.js", "_expo/static/js/web/store-d314d8dcb9eeef57886f7c5c434edf7f.js", "_expo/static/js/web/tools-92c7d634a7583da335599540cf8d440c.js", "_expo/static/js/web/trade-87864ee9be2b0f91a0fbab8d6b6855d1.js", "_expo/static/js/web/tradeqr-5a9ff6320e874821af74e3ea4e06caff.js", "_expo/static/js/web/traders-fe8aabf7ac50ee58c027bfce5176d255.js", "_expo/static/js/web/trades-e880dfe4b93f8625ac173c8640a2a935.js", "_expo/static/js/web/watchlist-00280564dd772b9d5675225ba1e0bfee.js"];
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

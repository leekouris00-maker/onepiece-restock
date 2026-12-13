// OneMate: lets the home-screen app open without signal.
// Pages: the saved copy straight away (no waiting on the network to open), with a fresh copy saved behind it for next time;
// network first only for the reload onto a new version (?v=…, from src/update.js) or when nothing is saved yet.
// Built files (names change every build): saved copy first.
// Prices, your collection and TCGplayer card pictures come from other sites and are not touched here (your own photos are, below).
const CACHE = 'opm-v1';   // change to clear every phone's saved copy
const PHOTOS = 'opm-photos-v1';
// Every screen's code file of this build (filled in by build-web.sh). Saved as soon as this version installs, so the
// first tap on any screen opens it straight away instead of downloading its code first.
const PRECACHE = ["_expo/static/js/web/[id]-33582504e54b315ac56554413ca47475.js", "_expo/static/js/web/[id]-34f524e45d6355c06af43cfe16228fff.js", "_expo/static/js/web/[id]-6d8b3480bb32b376c646174deb559485.js", "_expo/static/js/web/[id]-6ed1fce0fb9fc1017945d2c7f28cf570.js", "_expo/static/js/web/[id]-95ad9da920fbf1b3f5cce17726a199f2.js", "_expo/static/js/web/[id]-bba6a4f3c53f37609d92548772e2c3cf.js", "_expo/static/js/web/[id]-cb8c76862c6136a72f89af4c804f4580.js", "_expo/static/js/web/[id]-eb4a8d5924e3cf3ac1950dec6ec2a1c0.js", "_expo/static/js/web/[k]-75af7a71c77ac6f5296bb6d8ce703e99.js", "_expo/static/js/web/[row]-bd8becd438f3d75b98faf9c99621da80.js", "_expo/static/js/web/__common-080948ac467927cbc57d6df1d6a05206.js", "_expo/static/js/web/__expo-metro-runtime-6e3724ee93cf01d4fc4eda69f1d718fc.js", "_expo/static/js/web/_layout-0923dd40ee75cff82d266e6767caac4a.js", "_expo/static/js/web/_layout-a91e38a636bbc10af2f6a816eaf5abb6.js", "_expo/static/js/web/about-69036f4a20cedf399defbf2f634bf807.js", "_expo/static/js/web/account-156cc3fae7d33f3c75735ade45263aea.js", "_expo/static/js/web/addcard-73cfb021641e907e742260de966cf689.js", "_expo/static/js/web/binders-1acb39ba36c4740156b30ca2bca1fc08.js", "_expo/static/js/web/binderscan-4915388741aae8ea47349590794d5e86.js", "_expo/static/js/web/deals-c580705ed8e18d43c64b3904dd36d9c3.js", "_expo/static/js/web/deck-b080feee5aa2597691b2da4210cf2ad2.js", "_expo/static/js/web/decks-fbce155985015c64f3535309966fe8a5.js", "_expo/static/js/web/earn-e406f3705442c8cc087a35745a7ad0ef.js", "_expo/static/js/web/entry-53577b8f7cbc87fc4fab525ea31373df.js", "_expo/static/js/web/help-d8f04c05b5982400f933068d28d29304.js", "_expo/static/js/web/import-e86e792bec029496a7d716fb4c4354f6.js", "_expo/static/js/web/index-00dc1883f61c229c9784788ec8676aef.js", "_expo/static/js/web/market-555b1e1ee89826bb7a3533713a8d3bca.js", "_expo/static/js/web/meta-e5d27f2d73e6f4c55f3e0b1b692e167d.js", "_expo/static/js/web/movers-f14e0cb979288c045b67907337332ab7.js", "_expo/static/js/web/mydecks-e4f6225b53257d73dcce79aa88942e3d.js", "_expo/static/js/web/pick-da6281aacb59a5a61b7a95e0bacba839.js", "_expo/static/js/web/pnl-a7f8a23c6ebf3fb9bfde34d690b34dae.js", "_expo/static/js/web/portfolio-1824b5abfa1185477a05a878135ed88b.js", "_expo/static/js/web/poster-9a4c21c896531519e774ebf2e4750761.js", "_expo/static/js/web/pro-8faa8c5dde453b24abd36056573d9ba0.js", "_expo/static/js/web/promos-e9f9922568e76d26850110fff68f5e0c.js", "_expo/static/js/web/report-2eb719d4bb0fea3b7bf78461900a363a.js", "_expo/static/js/web/reset-e5e388ee2829c68ec8d961a15e3e3791.js", "_expo/static/js/web/rewards-1b2214f8da20a9b44e195607f1bce025.js", "_expo/static/js/web/sales-525fd1571dd078e60e0f2fc1b74a25d9.js", "_expo/static/js/web/scan-f338129ffd90fcd221824c994c5c7021.js", "_expo/static/js/web/search-b5bd77f4c153ac8491a26d872c9151f3.js", "_expo/static/js/web/sell-317ffe8e1e43b48d59ac5351665ec5a6.js", "_expo/static/js/web/selling-831a8858ed8e1667eacfcf03903782c9.js", "_expo/static/js/web/sets-d035a79f5149be98bb0bc75c3ed2f166.js", "_expo/static/js/web/settings-96179b21dcdf4f7686117fd4ea6da6d2.js", "_expo/static/js/web/shop-c0afc8a3bc2beb2e99227c67846b0632.js", "_expo/static/js/web/signup-00a33fd9221f23b5da61bdeb3f613abc.js", "_expo/static/js/web/spin-27ca49daa0defb5cd8f160f45a67350b.js", "_expo/static/js/web/sponsors-364e9fa99a4a032d9898496ff1cb913d.js", "_expo/static/js/web/stats-d50d4a003242d5fe7109b9cfe9d92bb9.js", "_expo/static/js/web/store-d314d8dcb9eeef57886f7c5c434edf7f.js", "_expo/static/js/web/tools-92c7d634a7583da335599540cf8d440c.js", "_expo/static/js/web/trade-06155c40a3cc0814034a7e909803a250.js", "_expo/static/js/web/tradeqr-10541ddddabab4b22872d991b5261d29.js", "_expo/static/js/web/traders-fe8aabf7ac50ee58c027bfce5176d255.js", "_expo/static/js/web/trades-e880dfe4b93f8625ac173c8640a2a935.js", "_expo/static/js/web/watchlist-00280564dd772b9d5675225ba1e0bfee.js"];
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

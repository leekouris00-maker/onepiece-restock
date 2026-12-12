// OneMate: lets the home-screen app open without signal.
// Pages: the saved copy straight away (no waiting on the network to open), with a fresh copy saved behind it for next time;
// network first only for the reload onto a new version (?v=…, from src/update.js) or when nothing is saved yet.
// Built files (names change every build): saved copy first.
// Prices, your collection and TCGplayer card pictures come from other sites and are not touched here (your own photos are, below).
const CACHE = 'opm-v1';   // change to clear every phone's saved copy
const PHOTOS = 'opm-photos-v1';
// Every screen's code file of this build (filled in by build-web.sh). Saved as soon as this version installs, so the
// first tap on any screen opens it straight away instead of downloading its code first.
const PRECACHE = ["_expo/static/js/web/[id]-63d8738074d8dc22142bafc214b9ed17.js", "_expo/static/js/web/[id]-63fa2f39479fa6f23c87d0002c563179.js", "_expo/static/js/web/[id]-6a19ef3241731e6c87ca5c5cc8112a02.js", "_expo/static/js/web/[id]-8edb1c1edc070a27e68a166014348dd0.js", "_expo/static/js/web/[id]-a0d0700c5fd0d5e502f8f320dd37ba0d.js", "_expo/static/js/web/[id]-a29478950e379d608159f50f5d622ed4.js", "_expo/static/js/web/[id]-af07314e1616fdef45f008a540ae316c.js", "_expo/static/js/web/[id]-b656025410b1568f71b8dbf7576c6977.js", "_expo/static/js/web/[k]-3adf3e45acb2f174437266558f3c368e.js", "_expo/static/js/web/[row]-ff37a370e4dbc81a1a1449cb1673f1b9.js", "_expo/static/js/web/__common-df78e08e53d598a1a39822cd659ec7b9.js", "_expo/static/js/web/__expo-metro-runtime-6e3724ee93cf01d4fc4eda69f1d718fc.js", "_expo/static/js/web/_layout-a91e38a636bbc10af2f6a816eaf5abb6.js", "_expo/static/js/web/_layout-ce8ee2d4ac224b122fa02e64ad8ad2e7.js", "_expo/static/js/web/about-3b3edc7e47b79a8d14f64a3b4ebdd86c.js", "_expo/static/js/web/account-156cc3fae7d33f3c75735ade45263aea.js", "_expo/static/js/web/addcard-73cfb021641e907e742260de966cf689.js", "_expo/static/js/web/binders-3fab36802bc7fb113c47d2968269b63b.js", "_expo/static/js/web/binderscan-41c8a13a8dd7fdbff4b6ed2500e85582.js", "_expo/static/js/web/deals-c580705ed8e18d43c64b3904dd36d9c3.js", "_expo/static/js/web/deck-89d6b0c93dc5bf36b85c12c3516f85ea.js", "_expo/static/js/web/decks-fbce155985015c64f3535309966fe8a5.js", "_expo/static/js/web/earn-8b60eacff25b4578cb24836e5d0ec10a.js", "_expo/static/js/web/entry-486460f30336d99e5ba64efe8954fc37.js", "_expo/static/js/web/help-5dc0f11edf7e2ab3880557224608ded5.js", "_expo/static/js/web/import-8e969b201d8075dd011ca9d4f9589cb8.js", "_expo/static/js/web/index-6af1f840517872e01cc47e802f1124ed.js", "_expo/static/js/web/market-cc94d5c470a3841992eea20e2d016fd2.js", "_expo/static/js/web/meta-e5d27f2d73e6f4c55f3e0b1b692e167d.js", "_expo/static/js/web/movers-218aa52acf3ca051e53727e144ccc288.js", "_expo/static/js/web/mydecks-1bb879c7af7cf2d4e58e92fe7bdd2a31.js", "_expo/static/js/web/pick-738d96635703bdeff473e915f14140aa.js", "_expo/static/js/web/pnl-a7f8a23c6ebf3fb9bfde34d690b34dae.js", "_expo/static/js/web/portfolio-4685bed84035fb8873e89047b3758f9c.js", "_expo/static/js/web/poster-2bb4df691cdcdae3a38324008d7dd3c7.js", "_expo/static/js/web/pro-56656be34a3c02d4c27af1df8f46869b.js", "_expo/static/js/web/promos-e9f9922568e76d26850110fff68f5e0c.js", "_expo/static/js/web/report-2eb719d4bb0fea3b7bf78461900a363a.js", "_expo/static/js/web/reset-bd1d21e3fee733e817338e92a4b42283.js", "_expo/static/js/web/rewards-c2d172e244b188fdff1137ef331c1289.js", "_expo/static/js/web/sales-38952408f8c49c6d914caae97ccaf15b.js", "_expo/static/js/web/scan-6f1d90261e07558e402d51ed96aca38a.js", "_expo/static/js/web/search-b8f8cc78fb1c40906de0df2a50f2307d.js", "_expo/static/js/web/sell-d806f7c4a5b20d4cfa6593848ce9fbe0.js", "_expo/static/js/web/selling-831a8858ed8e1667eacfcf03903782c9.js", "_expo/static/js/web/sets-3335dc47d284262f6940c0dda0c9159e.js", "_expo/static/js/web/settings-cb1668368b573b0e40f47c2ed0eeda00.js", "_expo/static/js/web/shop-19ae67e9a96200097591182c4bd0ef95.js", "_expo/static/js/web/signup-aafba775ef71179c8c3074852d29e31a.js", "_expo/static/js/web/spin-27ca49daa0defb5cd8f160f45a67350b.js", "_expo/static/js/web/sponsors-130196ae86459d0516ffbc92b6e86d1e.js", "_expo/static/js/web/stats-d50d4a003242d5fe7109b9cfe9d92bb9.js", "_expo/static/js/web/store-d314d8dcb9eeef57886f7c5c434edf7f.js", "_expo/static/js/web/tools-92c7d634a7583da335599540cf8d440c.js", "_expo/static/js/web/trade-4ee205eb478ada29045c41224ea0fab4.js", "_expo/static/js/web/tradeqr-500470dc057e52da863f21cf7b3d2a13.js", "_expo/static/js/web/traders-4f74c9b1f608d6c6f1ed1339c9df23d5.js", "_expo/static/js/web/trades-804a3cdc009d24f577f747574e84bc4e.js", "_expo/static/js/web/watchlist-2dd05e9e1b355c4bd15514bcc461d3b1.js"];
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

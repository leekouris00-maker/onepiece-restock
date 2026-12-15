// OneMate: lets the home-screen app open without signal.
// Pages: the saved copy straight away (no waiting on the network to open), with a fresh copy saved behind it for next time;
// network first only for the reload onto a new version (?v=…, from src/update.js) or when nothing is saved yet.
// Built files (names change every build): saved copy first.
// Prices, your collection and TCGplayer card pictures come from other sites and are not touched here (your own photos are, below).
const CACHE = 'opm-v1';   // change to clear every phone's saved copy
const PHOTOS = 'opm-photos-v1';
// Every screen's code file of this build (filled in by build-web.sh). Saved as soon as this version installs, so the
// first tap on any screen opens it straight away instead of downloading its code first.
const PRECACHE = ["_expo/static/js/web/[id]-0b3bca6792ab1e5a77d658105c726f28.js", "_expo/static/js/web/[id]-2a851c022cc9cf2e952326fb6830c1b5.js", "_expo/static/js/web/[id]-3a7f48b9d7ecf826be10b4f348ce4927.js", "_expo/static/js/web/[id]-5be1cd94a58ce0087fe0e52eef429343.js", "_expo/static/js/web/[id]-6ed1fce0fb9fc1017945d2c7f28cf570.js", "_expo/static/js/web/[id]-8860826888441d86486588bcf4dd8cf3.js", "_expo/static/js/web/[id]-bf1eb4fbf8b66a62dbb6d8d697199dd4.js", "_expo/static/js/web/[id]-cb8c76862c6136a72f89af4c804f4580.js", "_expo/static/js/web/[k]-623c45243cccbea42d7b49c291fbfec9.js", "_expo/static/js/web/[row]-2ece9702276cfc7587492eea3db3a1ea.js", "_expo/static/js/web/__common-d67c72273bb6c2ad942e4c8e2c939417.js", "_expo/static/js/web/__expo-metro-runtime-8c088df87a31e4e6accd81c554ec290d.js", "_expo/static/js/web/_layout-4438c01c237bdcb4a67d35b4de16ad81.js", "_expo/static/js/web/_layout-7a7eb526821e40e0b6b6fa418dc7a6cb.js", "_expo/static/js/web/about-e5dee45fffbf35a47ecd257d158bdc01.js", "_expo/static/js/web/account-e412f832f0cc74e49c19a80b6bc8e010.js", "_expo/static/js/web/addcard-beabc859ec796fa69fbb3bf9406a53fa.js", "_expo/static/js/web/binders-cac72dfd30b9093da532dcaf9482282c.js", "_expo/static/js/web/binderscan-8dfed49f9c472cef18bbfca6bbea13da.js", "_expo/static/js/web/deals-598040783838fd9d96bdf71b3a3f9642.js", "_expo/static/js/web/deck-7f7a8e268829de6d8cc4808f1783e3fd.js", "_expo/static/js/web/decks-22bc84af7ad1890f87de210a3110b884.js", "_expo/static/js/web/earn-c2238fb21b86c718a19aeb2eaaa2a9e9.js", "_expo/static/js/web/entry-f4ec1592b8358ebed5e818a21448564a.js", "_expo/static/js/web/fx-255f18555bdacc58418986522ae417db.js", "_expo/static/js/web/help-6223be3eee3ad653e8a87025f919d602.js", "_expo/static/js/web/import-e86e792bec029496a7d716fb4c4354f6.js", "_expo/static/js/web/index-7598b7c43dcd7585ab243b62bdd0950a.js", "_expo/static/js/web/market-4f1a120337dfd6656f0ebf21b9332934.js", "_expo/static/js/web/meta-e5d27f2d73e6f4c55f3e0b1b692e167d.js", "_expo/static/js/web/movers-f14e0cb979288c045b67907337332ab7.js", "_expo/static/js/web/mydecks-78d960cb1fa0411272e66e41e6904204.js", "_expo/static/js/web/pick-920ac022540e8e308723d4a0305177eb.js", "_expo/static/js/web/pnl-a7f8a23c6ebf3fb9bfde34d690b34dae.js", "_expo/static/js/web/portfolio-cb6d2e550ac3f6342c585b94733aa023.js", "_expo/static/js/web/poster-b63609923605cdc46f238d7c35f6aaaf.js", "_expo/static/js/web/pro-7ca493f29aef009ef30b9b7b61be5e37.js", "_expo/static/js/web/promos-e9f9922568e76d26850110fff68f5e0c.js", "_expo/static/js/web/report-2eb719d4bb0fea3b7bf78461900a363a.js", "_expo/static/js/web/reset-25ffd0695c16166d0168a224d32cbcbd.js", "_expo/static/js/web/rewards-db1b92716b1846807a2704181bc91c89.js", "_expo/static/js/web/sales-525fd1571dd078e60e0f2fc1b74a25d9.js", "_expo/static/js/web/scan-a86e3a52ce6446dba47508ac0e1d48b9.js", "_expo/static/js/web/search-7335b9eb99bb90f580de1b740b596f97.js", "_expo/static/js/web/sell-317ffe8e1e43b48d59ac5351665ec5a6.js", "_expo/static/js/web/selling-831a8858ed8e1667eacfcf03903782c9.js", "_expo/static/js/web/sets-93f88b5f138a5c2cabea415f45315035.js", "_expo/static/js/web/settings-977de3fa1992757ebeab45d381d10e01.js", "_expo/static/js/web/shop-544229bebcd80a8bc34f46889a8255a5.js", "_expo/static/js/web/signup-3630cbd7bf28415083395ed772047b6f.js", "_expo/static/js/web/spin-27ca49daa0defb5cd8f160f45a67350b.js", "_expo/static/js/web/sponsors-805090d1b5b9e6e91ddbfc9c9fc34a80.js", "_expo/static/js/web/stats-d50d4a003242d5fe7109b9cfe9d92bb9.js", "_expo/static/js/web/store-d314d8dcb9eeef57886f7c5c434edf7f.js", "_expo/static/js/web/tools-92c7d634a7583da335599540cf8d440c.js", "_expo/static/js/web/trade-9bc1f1e6c308697b34013c90c307dda0.js", "_expo/static/js/web/tradeqr-30918a55647b2da86fa4182c098e9792.js", "_expo/static/js/web/traders-fe8aabf7ac50ee58c027bfce5176d255.js", "_expo/static/js/web/trades-84372328937dfa654c0040e1b8da8360.js", "_expo/static/js/web/watchlist-00280564dd772b9d5675225ba1e0bfee.js"];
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

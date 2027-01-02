// OneMate: lets the home-screen app open without signal.
// Pages: the saved copy straight away (no waiting on the network to open), with a fresh copy saved behind it for next time;
// network first only for the reload onto a new version (?v=…, from src/update.js) or when nothing is saved yet.
// Built files (names change every build): saved copy first.
// Prices, your collection and TCGplayer card pictures come from other sites and are not touched here (your own photos are, below).
const CACHE = 'opm-v1';   // change to clear every phone's saved copy
const PHOTOS = 'opm-photos-v1';
// Every screen's code file of this build (filled in by build-web.sh). Saved as soon as this version installs, so the
// first tap on any screen opens it straight away instead of downloading its code first.
const PRECACHE = ["_expo/static/js/web/+not-found-3fa99f9d4009fe7ed96d6ca402f7a734.js", "_expo/static/js/web/[id]-0b33de1403d85a8aae351189372ba4ec.js", "_expo/static/js/web/[id]-265ba14f321a67ea3b3e9c317566d979.js", "_expo/static/js/web/[id]-392094aeb88ad1482281fc61b956f75c.js", "_expo/static/js/web/[id]-3b94b3f3bc9ed154a6ea2cc8c1ebdc22.js", "_expo/static/js/web/[id]-528a5d549122ea30b50ce643a9027a99.js", "_expo/static/js/web/[id]-85d0a951e757d82bcf5f70d07fa4f435.js", "_expo/static/js/web/[id]-88da2c1b9e39bc7aeed5794d3e9e47cd.js", "_expo/static/js/web/[id]-a67c412de139602c0b512be789918d99.js", "_expo/static/js/web/[id]-cc551ed159e8013fccde1d2b3b84112a.js", "_expo/static/js/web/[k]-00b1f759cd0a2b3afc03b429778fab55.js", "_expo/static/js/web/[row]-281c55db66160ef0477c5f7f0b303a17.js", "_expo/static/js/web/__common-5f9d2d541a0443804a0f48712e418f9f.js", "_expo/static/js/web/__expo-metro-runtime-8c088df87a31e4e6accd81c554ec290d.js", "_expo/static/js/web/_layout-129272d6e34d15e5afe339661a28dfc9.js", "_expo/static/js/web/_layout-87724b640afd7aae6006219db392b14e.js", "_expo/static/js/web/about-28828de90cdf3de343f9a314ba4edf49.js", "_expo/static/js/web/account-098fa781054c25eae6b7db3a66b92c05.js", "_expo/static/js/web/addcard-72ab4e40d25650d30a73ada76941ee04.js", "_expo/static/js/web/binders-24614e4a5919b71b0058e5ba6e328025.js", "_expo/static/js/web/binderscan-ecbbfeff1accfd8b010a1d4561914388.js", "_expo/static/js/web/check-b2d8e30c1f14c82d206d32cd822f51ac.js", "_expo/static/js/web/consign-6f2001a3f7462e218d9802cb179f9280.js", "_expo/static/js/web/deals-dd9b0b09d7387a2ed805391545156edb.js", "_expo/static/js/web/deck-ce758e5aea797f84a653ccc26936218b.js", "_expo/static/js/web/decks-c49c6dce65ab64af1900ab5d2cc4ed95.js", "_expo/static/js/web/desk-4498ba4ca73744d8be52262f48c44c99.js", "_expo/static/js/web/earn-77e09142e4300ee2b5fede99c01af899.js", "_expo/static/js/web/entry-6cf9da97927d5ae05f5889af16d4b1ef.js", "_expo/static/js/web/fakes-0babbea0ca9a63b78eaaad5eb6dc0031.js", "_expo/static/js/web/fx-6207f59a79989841371ec5f333517e85.js", "_expo/static/js/web/help-4cfd9b8bcb09be1397256551f5c55bd5.js", "_expo/static/js/web/history-02e48613b14cc2247198bb7c0820b6af.js", "_expo/static/js/web/import-0adcfba8f52e6b35a1db47a84f4bbf3e.js", "_expo/static/js/web/index-17d34b1e2db8c7621df5aa96fa7b8311.js", "_expo/static/js/web/jsQR-0991adec5efcf555ed6638719f497d30.js", "_expo/static/js/web/market-b1058b93f0e508ba2d310369707bcc3a.js", "_expo/static/js/web/meta-65553bed19399bd44b40ab2cf8332db9.js", "_expo/static/js/web/movers-f493bd129a7e6f4624c992a9a93451f9.js", "_expo/static/js/web/mydecks-6d7d957a08b2f3ef377319219041ce48.js", "_expo/static/js/web/owner-a6a1f208f7d443885650876bc57ff243.js", "_expo/static/js/web/pick-44562dbdea21949aeb9fe2e69d054a06.js", "_expo/static/js/web/picks-a83a3cc2291178c9c242aecd9e0cd9e1.js", "_expo/static/js/web/pnl-4d2055db13d907a7ea2be728a97e889b.js", "_expo/static/js/web/portfolio-eaaaf92162484d81589ad8aa07a1e62c.js", "_expo/static/js/web/poster-c3c0e261f0e2524a8c7138f846d288ed.js", "_expo/static/js/web/pro-65051ca566c530582e8a3b558e2809ef.js", "_expo/static/js/web/promos-bd55bdb1d772abe421acda103af278f7.js", "_expo/static/js/web/reset-0656bfb5725fbd2bd6a442eff37ef79a.js", "_expo/static/js/web/rewards-f3cdb3acebd028d13bfc2298ca5624fc.js", "_expo/static/js/web/sales-a778e2173da21b10ce579d9671f2f147.js", "_expo/static/js/web/scan-10eed1056917113ea1f409ac35be1d92.js", "_expo/static/js/web/search-3297ee2a398319a1240d965febe845d1.js", "_expo/static/js/web/sell-63b189fdc939627ce7a255f0ac4cb6ee.js", "_expo/static/js/web/selling-50b88794fd1ad0ed2a235a1c9482dcab.js", "_expo/static/js/web/sets-a13ad31c9e552e48c21dec31acd030fc.js", "_expo/static/js/web/settings-ec33aabe7035d64d8b4af2fe246c26a6.js", "_expo/static/js/web/shop-15666874af921b1c11118b91a06116cc.js", "_expo/static/js/web/signup-62b7d7053195ef4ed95f934fa7f40f8a.js", "_expo/static/js/web/spin-687c0ebae539579bd8dc1be7c198f536.js", "_expo/static/js/web/sponsors-70825eb823d43048a1d6c299fcd14598.js", "_expo/static/js/web/stats-a555576487b5966953782f6ff40b51e6.js", "_expo/static/js/web/store-3e36d0306e6af97b0f99966f913c556e.js", "_expo/static/js/web/tools-2cbb917d33c981a4e5d136e4bf431204.js", "_expo/static/js/web/trade-c6415e90affa959f340ff299967946e0.js", "_expo/static/js/web/tradeqr-2e8578d0517f2d3ab8bec1f56b70dafe.js", "_expo/static/js/web/traders-30d39b1cda16a6d43a75e1abf09923e5.js", "_expo/static/js/web/trades-fbbe3cdf47651bbf0b86295ee01f74da.js", "_expo/static/js/web/verified-ca4eeaecca47ec6ca766d8c518517571.js", "_expo/static/js/web/watchlist-996e465392cf6d08f577bef008057c2f.js"];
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

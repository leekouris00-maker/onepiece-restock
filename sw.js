// OneMate: lets the home-screen app open without signal.
// Pages: the saved copy straight away (no waiting on the network to open), with a fresh copy saved behind it for next time;
// network first only for the reload onto a new version (?v=…, from src/update.js) or when nothing is saved yet.
// Built files (names change every build): saved copy first.
// Prices, your collection and TCGplayer card pictures come from other sites and are not touched here (your own photos are, below).
const CACHE = 'opm-v1';   // change to clear every phone's saved copy
const PHOTOS = 'opm-photos-v1';
// Every screen's code file of this build (filled in by build-web.sh). Saved as soon as this version installs, so the
// first tap on any screen opens it straight away instead of downloading its code first.
const PRECACHE = ["_expo/static/js/web/+not-found-3fa99f9d4009fe7ed96d6ca402f7a734.js", "_expo/static/js/web/[id]-0b33de1403d85a8aae351189372ba4ec.js", "_expo/static/js/web/[id]-3b94b3f3bc9ed154a6ea2cc8c1ebdc22.js", "_expo/static/js/web/[id]-50de77063d541613ad35335828ba3a12.js", "_expo/static/js/web/[id]-528a5d549122ea30b50ce643a9027a99.js", "_expo/static/js/web/[id]-65672f29dcb04bb3cec17d506f3bed17.js", "_expo/static/js/web/[id]-81d8af676216e85eadd305ac00a66c6a.js", "_expo/static/js/web/[id]-8a20670569289622de0ee87cd24508cf.js", "_expo/static/js/web/[id]-a18bb4d0cb38f45ad89d2958183d9870.js", "_expo/static/js/web/[id]-a67c412de139602c0b512be789918d99.js", "_expo/static/js/web/[k]-faf53e6ef7dd77a36052c6eb47990bfc.js", "_expo/static/js/web/[row]-281c55db66160ef0477c5f7f0b303a17.js", "_expo/static/js/web/__common-1b37f5675858662db30d60c6f8b1fda7.js", "_expo/static/js/web/__expo-metro-runtime-8c088df87a31e4e6accd81c554ec290d.js", "_expo/static/js/web/_layout-04b731f1646b2a8d9bd75b7b8f0379a5.js", "_expo/static/js/web/_layout-af8d9d4f1a572ea18d92b620819e6bbe.js", "_expo/static/js/web/about-28828de90cdf3de343f9a314ba4edf49.js", "_expo/static/js/web/account-098fa781054c25eae6b7db3a66b92c05.js", "_expo/static/js/web/addcard-72ab4e40d25650d30a73ada76941ee04.js", "_expo/static/js/web/binders-24614e4a5919b71b0058e5ba6e328025.js", "_expo/static/js/web/binderscan-ecbbfeff1accfd8b010a1d4561914388.js", "_expo/static/js/web/check-41d376d90b71c475959b3c41767c1894.js", "_expo/static/js/web/consign-6f2001a3f7462e218d9802cb179f9280.js", "_expo/static/js/web/deals-dd9b0b09d7387a2ed805391545156edb.js", "_expo/static/js/web/deck-ce758e5aea797f84a653ccc26936218b.js", "_expo/static/js/web/decks-c49c6dce65ab64af1900ab5d2cc4ed95.js", "_expo/static/js/web/desk-4498ba4ca73744d8be52262f48c44c99.js", "_expo/static/js/web/earn-77e09142e4300ee2b5fede99c01af899.js", "_expo/static/js/web/entry-da47b614e79caf6293dc3985a151efd1.js", "_expo/static/js/web/fakes-0babbea0ca9a63b78eaaad5eb6dc0031.js", "_expo/static/js/web/fx-6207f59a79989841371ec5f333517e85.js", "_expo/static/js/web/help-4cfd9b8bcb09be1397256551f5c55bd5.js", "_expo/static/js/web/history-02e48613b14cc2247198bb7c0820b6af.js", "_expo/static/js/web/import-0adcfba8f52e6b35a1db47a84f4bbf3e.js", "_expo/static/js/web/index-ec55c067909006ab2122f5b381ab8202.js", "_expo/static/js/web/jsQR-7d82cd7edb6d1893978053738a307020.js", "_expo/static/js/web/market-5cdbf47467dafb7b615cb26def8f82df.js", "_expo/static/js/web/meta-65553bed19399bd44b40ab2cf8332db9.js", "_expo/static/js/web/movers-180757d6b16313145350efa47630ba78.js", "_expo/static/js/web/mydecks-6d7d957a08b2f3ef377319219041ce48.js", "_expo/static/js/web/owner-5e840d034309215788e362aaea4100e3.js", "_expo/static/js/web/pick-44562dbdea21949aeb9fe2e69d054a06.js", "_expo/static/js/web/picks-06ea9e009b22fe8dcd65a6f563cc3d73.js", "_expo/static/js/web/pnl-4d2055db13d907a7ea2be728a97e889b.js", "_expo/static/js/web/portfolio-75215de35f972e5229ab9cbbac7cb0de.js", "_expo/static/js/web/poster-682c2fd40e651f7b47abd7297302d0e7.js", "_expo/static/js/web/pro-64fa609008c30b57ef64dd718dfb964b.js", "_expo/static/js/web/promos-bd55bdb1d772abe421acda103af278f7.js", "_expo/static/js/web/reset-0656bfb5725fbd2bd6a442eff37ef79a.js", "_expo/static/js/web/rewards-e9d9731aabbb4243ab463a422d8aab9a.js", "_expo/static/js/web/sales-a778e2173da21b10ce579d9671f2f147.js", "_expo/static/js/web/scan-9a67bd5ffc26bca0c5cdfaf05a03231d.js", "_expo/static/js/web/search-3297ee2a398319a1240d965febe845d1.js", "_expo/static/js/web/sell-63b189fdc939627ce7a255f0ac4cb6ee.js", "_expo/static/js/web/selling-50b88794fd1ad0ed2a235a1c9482dcab.js", "_expo/static/js/web/sets-a13ad31c9e552e48c21dec31acd030fc.js", "_expo/static/js/web/settings-3f12df365fa56d7c2ef2fe7219b67c0f.js", "_expo/static/js/web/shop-44c46c7e1039815186563bcc0119d998.js", "_expo/static/js/web/signup-62b7d7053195ef4ed95f934fa7f40f8a.js", "_expo/static/js/web/spin-687c0ebae539579bd8dc1be7c198f536.js", "_expo/static/js/web/sponsors-882d0d80938abafaa24abec65e3689d2.js", "_expo/static/js/web/stats-ada59cc75f8139b00317ba08a395abf0.js", "_expo/static/js/web/store-3e36d0306e6af97b0f99966f913c556e.js", "_expo/static/js/web/tools-2cbb917d33c981a4e5d136e4bf431204.js", "_expo/static/js/web/trade-c8035f637c50bde06144f74ac7928725.js", "_expo/static/js/web/tradeqr-a803d335b10ab34d34748eb187685f44.js", "_expo/static/js/web/traders-30d39b1cda16a6d43a75e1abf09923e5.js", "_expo/static/js/web/trades-b660577adf9eebca2444308b2ce6ee6a.js", "_expo/static/js/web/verified-a47675799ca1012109170f746103a144.js", "_expo/static/js/web/watchlist-8782d934176a7c978ae63a3812ab545b.js"];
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

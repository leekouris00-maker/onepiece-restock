// OneMate: lets the home-screen app open without signal.
// Pages: the saved copy straight away (no waiting on the network to open), with a fresh copy saved behind it for next time;
// network first only for the reload onto a new version (?v=…, from src/update.js) or when nothing is saved yet.
// Built files (names change every build): saved copy first.
// Prices, your collection and TCGplayer card pictures come from other sites and are not touched here (your own photos are, below).
const CACHE = 'opm-v1';   // change to clear every phone's saved copy
const PHOTOS = 'opm-photos-v1';
// Every screen's code file of this build (filled in by build-web.sh). Saved as soon as this version installs, so the
// first tap on any screen opens it straight away instead of downloading its code first.
const PRECACHE = ["_expo/static/js/web/+not-found-335f100b65f7534d5ea4d21ff4b2eafc.js", "_expo/static/js/web/[id]-194be27a88b13ec4402be0a5900df2dd.js", "_expo/static/js/web/[id]-293dfbfb11aee4319335729fd21552af.js", "_expo/static/js/web/[id]-2d36c4a09c0b9c3c7ba4042468b48169.js", "_expo/static/js/web/[id]-63734569a301f5d555a5b97de5693803.js", "_expo/static/js/web/[id]-736d21223278dbf964cfb48705e3ffc3.js", "_expo/static/js/web/[id]-889c64db5a92d452a21ecf6440518150.js", "_expo/static/js/web/[id]-92617218b2f615b93ea020a82e8b7342.js", "_expo/static/js/web/[id]-e65cddac9443ad125f17279229de0fc7.js", "_expo/static/js/web/[id]-e6a9ad0d635836c1491d0b12569054fe.js", "_expo/static/js/web/[k]-90e13f34668ef19c96b326e8a17a27c2.js", "_expo/static/js/web/[row]-724016010bf7ffa4ffccc5e8ff9b3b43.js", "_expo/static/js/web/__common-f356a4f6248259035fa295ca1f35a0e7.js", "_expo/static/js/web/__expo-metro-runtime-8c088df87a31e4e6accd81c554ec290d.js", "_expo/static/js/web/_layout-150996ab6098ccfb2b774fc20d1d7c32.js", "_expo/static/js/web/_layout-ae1d732029e1da9243574066a5e52dae.js", "_expo/static/js/web/about-9b3b98d5b616951e52f4111f51290b87.js", "_expo/static/js/web/account-11fb9dc0a30cce77ae77958cb6260dc3.js", "_expo/static/js/web/addcard-2d7bc185d4dc8904c2a4a3ab5b0a8b8c.js", "_expo/static/js/web/binders-3efdae635981e9ed4d19bcfbd50278b7.js", "_expo/static/js/web/binderscan-38b6f22a553d327c871698e5573f5d06.js", "_expo/static/js/web/check-4f1f782a0f3def36f9cc2da5b78547a0.js", "_expo/static/js/web/consign-334fd8d7ddcf222c2bd0638fb2cc8153.js", "_expo/static/js/web/deals-ff51ca84c42e451be3f055085be5bf90.js", "_expo/static/js/web/deck-d39bc1aaf0abcab4b8012080c43494a0.js", "_expo/static/js/web/decks-c49c6dce65ab64af1900ab5d2cc4ed95.js", "_expo/static/js/web/desk-bfaba873a99b3291ed26ff80ffec70bd.js", "_expo/static/js/web/earn-59059a73059405be5a776389b37451c6.js", "_expo/static/js/web/entry-b4301a8945824450e4429384c8849a47.js", "_expo/static/js/web/fakes-a5c22cbe4ee81984c1563a860c2ac2d7.js", "_expo/static/js/web/fx-991b858192c4186f2e419069385baf3e.js", "_expo/static/js/web/help-0735993bd0e5d7131093a0d91f775c31.js", "_expo/static/js/web/history-32799087f09bb8b716a76ffc20401bbf.js", "_expo/static/js/web/import-e9db8413bff8914796194afbd8bc813a.js", "_expo/static/js/web/index-afd4d2502a1b19d0ca6ca9b95e5f3016.js", "_expo/static/js/web/jsQR-862932570a31925d24c7cea1ce58765c.js", "_expo/static/js/web/market-32d7274037c49c6fbee2407e0984e23c.js", "_expo/static/js/web/meta-65553bed19399bd44b40ab2cf8332db9.js", "_expo/static/js/web/movers-d6d53e92c992f6879fcc9eb8831541e1.js", "_expo/static/js/web/mydecks-7b0cdd0b8dcffdd09b84ae0fc04f1cb0.js", "_expo/static/js/web/owner-6caee19cca52c9045ecadfe78a911300.js", "_expo/static/js/web/pick-67f0073b2acacd1edc0989120cb2fdaa.js", "_expo/static/js/web/picks-4a80a87f6740163494896d0d8cbe1cdd.js", "_expo/static/js/web/pnl-c474a5d221b3dc4e58ff6cea711b9aa2.js", "_expo/static/js/web/portfolio-087d25f725ddad5906eb3a0a044ed253.js", "_expo/static/js/web/poster-f55168fb702f275cde38a5547d6d123c.js", "_expo/static/js/web/pro-f7cd36da7584fa5719459ce851a864a1.js", "_expo/static/js/web/promos-bd55bdb1d772abe421acda103af278f7.js", "_expo/static/js/web/reset-fa92e944a407fbaa5344bd19f344192d.js", "_expo/static/js/web/rewards-4e594e8bc1f6fbf330a76fdfd104241e.js", "_expo/static/js/web/sales-c05c923d2c3cf556d9693631de07e9c7.js", "_expo/static/js/web/scan-57d393e0142832e4c39b03dd0285b159.js", "_expo/static/js/web/search-a8f861cf892978c4d504b7b6a371364d.js", "_expo/static/js/web/sell-06c80fb1b9b11d8ad4a161bee3288beb.js", "_expo/static/js/web/selling-ecb44912a7ce8d3875b4dc315c24a416.js", "_expo/static/js/web/sets-a403c539b9e5cd78d777c041822400d0.js", "_expo/static/js/web/settings-cb7c14e7e0e9b8b8e76e2a88529db9f9.js", "_expo/static/js/web/shop-80559cf0f320e8cd5905e4d4c2bbfdb4.js", "_expo/static/js/web/signup-834dab5fffcb4bd0945dec5b66dfa71c.js", "_expo/static/js/web/spin-687c0ebae539579bd8dc1be7c198f536.js", "_expo/static/js/web/sponsors-8deebd4498a3f9dcb07269421164cbfd.js", "_expo/static/js/web/stats-668cea0d94178dca396ae1670ea81b9c.js", "_expo/static/js/web/store-c7493bbc38902e1b3305809286c4116c.js", "_expo/static/js/web/tools-8ead04b718a426784668cee013fadffd.js", "_expo/static/js/web/trade-e31c9665cb711d8f67fc1ca3d50b6509.js", "_expo/static/js/web/tradeqr-d43c5da794ae9d36bf0ec2787d0664a6.js", "_expo/static/js/web/traders-293a7f1f4e25e266a40921cee3975e88.js", "_expo/static/js/web/trades-433c3eaa1896d92e7b2052f157c0629f.js", "_expo/static/js/web/verified-3019aba285507bfd42e69dd60e95d187.js", "_expo/static/js/web/watchlist-98ad736e2d9dfe2211713c9c8f7da90c.js"];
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

import { reduceMotion } from './fx';
import { available, rateLine, rateOf, show, showWhole, usable } from './currency';
import { collectionEvidence, displayableSale } from './printingSafety';
import { farOff, soldBefore, soldNow } from './recent';
import 'react-native-url-polyfill/auto';
import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform, View } from 'react-native';
import { useIsFocused } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { buildIndex } from './find';
import { checkOwn, getFile } from './files';
import { donName } from './don';
import { current, extraCard, listed } from './extras';
import { GUEST_KEY, GUEST_MAX, copies, guestFull, guestLeft, guestRoom, guestToMove, readGuestText } from './guest';

const SB_URL = process.env.EXPO_PUBLIC_SUPABASE_URL;
const SB_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

export { checkedComps, heldMarkers, mergeComps } from './comps';
import { checkedComps, heldMarkers, mergeComps } from './comps';
import { coverage } from './pricestatus';
import { forOwner } from './setup';
import { isEstimate, shownBefore, withShown } from './shown';
// A Japanese card's version words for eBay, from its English printing's name (same as ebay_comps.py jp_words):
// 'manga', 'sp gold' / 'sp silver' / 'sp', 'super', 'parallel', or '' for the plain card.
export const jpWords = enName => {
  const v = (String(enName || '').match(/\(([^)]*)\)/g) || []).join(' ').toLowerCase();
  if (/manga/.test(v)) return 'manga';
  if (/\(sp\)/.test(v)) return 'sp' + (/gold/.test(v) ? ' gold' : /silver/.test(v) ? ' silver' : '');
  if (/super[ -]?(alternate|alt)[ -]?art|super parallel/.test(v)) return 'super';
  if (/alternate art|alt art|parallel/.test(v)) return 'parallel';
  return '';
};
// eBay sold entry usable for a Japanese card? A special version (manga, SP, super alt art, alt art) only counts once it
// was looked up with its version words (v 3, 13 Dec 2026): older lookups mixed in the plain parallel's sales.
export const jpSoldOk = (e, enName) => !!(e && !e.none && e.median != null && (!jpWords(enName) || (e.v || 0) >= 3));
export const supabase = SB_URL && SB_KEY
  ? createClient(SB_URL, SB_KEY, { auth: { storage: AsyncStorage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false } })
  : null;

export const KINDS = [
  ['promo', 'Promos'], ['event', 'Release event cards'], ['booster', 'Booster sets'], ['extra', 'Extra boosters'],
  ['premium', 'Premium boosters'], ['pre-release', 'Pre-release'], ['starter', 'Starter decks'], ['other', 'Deck sets'],
];

// Count one use of a key feature for the owner's stats page (see supabase/2026-11-25-rewards.sql).
// Only for signed-in people; only the names the database accepts; the same name at most every 15 s; errors ignored.
const lastTrack = {};
export function track(what) {
  if (!supabase) return;
  const now = Date.now();
  if (lastTrack[what] && now - lastTrack[what] < 15000) return;
  lastTrack[what] = now;
  supabase.auth.getSession().then(({ data }) => { if (data && data.session) supabase.rpc('track', { what }).then(() => {}, () => {}); }).catch(() => {});
}
// cards added from the scanner, for the scan milestones (14 Dec 2026, supabase/2026-12-14-rank-rewards.sql). Quiet if not set up.
export function logScanned(n) {
  if (!supabase || !(n > 0)) return;
  const parts = [];
  for (let left = Math.min(120, Math.round(n)); left > 0; left -= 60) parts.push(Math.min(60, left));   // the database takes 60 a call
  supabase.auth.getSession().then(({ data }) => { if (data && data.session) parts.forEach(k => supabase.rpc('log_scanned', { n: k }).then(() => {}, () => {})); }).catch(() => {});
}
export function useTrack(what) { useEffect(() => { track(what); }, []); }

export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
// Today's date where you are (not UTC: before 11am in Melbourne, UTC is still yesterday)
export const today = () => { const t = new Date(); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; };
export const clean = n => String(n || '').replace(/\s*\((?:\d{3})\)/, '');
export const tcgImage = (k, size = 200) => (k && k.startsWith('t:x-') ? null : k && k.startsWith('t:') ? `https://tcgplayer-cdn.tcgplayer.com/product/${k.slice(2)}_${size}w.jpg` : k && k.startsWith('j:') ? jpImage(k, size) : null);
// Japanese cards: Bandai's own picture from its official card list, always through an image
// resizer (wsrv.nl). Bandai's server refuses pictures asked for straight from a phone or browser
// (checked 30 Nov 2026 from Melbourne: every direct request failed, the resizer loaded them all).
// retry = the resizer's second address (images.weserv.nl, same service) as a fresh request.
const BANDAI_IMG = 'www.onepiece-cardgame.com/images/cardlist/card/';
// Brand-new products (release event cards, new promos) often have no TCGplayer picture for a few weeks.
// artFallback: card key -> { k: the same card's regular printing (same number and same name, from a
// booster/starter), en: Bandai's English card-list picture is the same artwork }. Only same-artwork
// stand-ins: an Alternate Art / Parallel never borrows the regular picture.
export const artFallback = new Map();
const MAIN_KINDS = { booster: 1, extra: 2, premium: 3, starter: 4 };
function buildArtFallback(list, sets) {
  const kind = Object.fromEntries(sets.map(s => [s.id, s.kind]));
  const byNum = new Map();
  for (const x of list) if (x.t === 'card' && x.num && MAIN_KINDS[kind[x.g]]) (byNum.get(x.num) || byNum.set(x.num, []).get(x.num)).push(x);
  artFallback.clear();
  for (const x of list) {
    if (x.t !== 'card' || !x.num) continue;
    const name = clean(x.n);
    const best = (byNum.get(x.num) || []).filter(o => o.k !== x.k && clean(o.n) === name)
      .sort((a, b) => MAIN_KINDS[kind[a.g]] - MAIN_KINDS[kind[b.g]])[0];
    // "(Alternate Art)", "(Parallel)"… with no same-named regular card: its own artwork, no stand-in
    const en = !!best || !/\(/.test(name);
    if (best || en) artFallback.set(x.k, { k: best ? best.k : null, en });
  }
  // Gold DON!! cards TCGplayer has no photo of yet (EB05's two, 14 Dec 2026): the same set's plain DON!! of the
  // same artwork, shown with a gold mark (gold: true) so it never passes for the cheap card.
  const dons = new Map();
  for (const x of list) if (x.t === 'don' && !/\(gold\)/i.test(x.n)) dons.set(x.g + '|' + clean(x.n).replace(/\s*\((normal|foil)\)/i, ''), x);
  for (const x of list) {
    if (x.t !== 'don' || !/\(gold\)/i.test(x.n)) continue;
    const plain = dons.get(x.g + '|' + clean(x.n).replace(/\s*\(gold\)/i, ''));
    if (plain) artFallback.set(x.k, { k: plain.k, en: false, gold: true });
  }
}
export const enImage = (num, size = 200) => (num && /^[A-Z]{2,3}\d{2}-\d{3}$/.test(num)
  ? `https://wsrv.nl/?url=${encodeURIComponent('en.onepiece-cardgame.com/images/cardlist/card/' + num + '.png')}&w=${size >= 400 ? 600 : size}&output=webp` : null);
export const jpImage = (k, size = 200, retry = false) =>
  `https://${retry ? 'images.weserv.nl' : 'wsrv.nl'}/?url=${encodeURIComponent(BANDAI_IMG + k.slice(2) + '.png')}&w=${size >= 400 ? 600 : size}&output=webp`;
// OneMate's own copies of the pictures (card_images.py -> Cloudflare R2, img.onemate.au).
// card_images.json says which are copied ("all", or lists while the first copy is still going).
let IMGS = null;
export function setOwnImages(j) {
  if (!j || !j.base) { IMGS = null; return; }
  IMGS = { base: j.base, all: !!j.all, mid: !!j.mid, en: j.all ? null : new Set(j.en || []), jp: j.all ? null : new Set(j.jp || []) };
}
// size: false = small (200 wide), 'm' = middle (280, once every picture has one: "mid" in card_images.json), true = large
export const ownImage = (k, big) => {
  if (!IMGS || !k || (!k.startsWith('t:') && !k.startsWith('j:'))) return null;
  const lang = k[0] === 't' ? 'en' : 'jp', id = k.slice(2);
  if (!IMGS.all && !IMGS[lang].has(id)) return null;
  return `${IMGS.base}/${lang}/${encodeURIComponent(id)}-${big === 'm' && IMGS.mid ? 'm' : big ? 'l' : 's'}.webp`;
};
// Number formatters made once: building one per price (toLocaleString with options) was a big share of drawing time
// 'PSA 10' / 'Beckett 9.5' / 'cgc 9.0' -> 'PSA 10' / 'BGS 9.5' / 'CGC 9'; raw, sealed or 'Other graded' -> null
// cards TCGplayer doesn't sell ('t:x-…'): their price is the eBay sold median (US$, like TCGplayer's), once looked up
function pricedExtras(b, comps) {
  if (!b.list.some(x => x.x)) return b;
  const list = b.list.map(x => {
    if (!x.x) return x;
    const e = comps[x.k];
    return collectionEvidence(e) ? { ...x, m: soldNow(e), ms: 'ebay', n90: e.count } : { ...x, m: null, ms: null };
  });
  return { ...b, list, byKey: { ...b.byKey, ...Object.fromEntries(list.map(x => [x.k, x])) } };   // b.byKey: retired extras stay findable
}
export const gradeKey = cond => {
  const m = /^\s*(PSA|BGS|BECKETT|CGC|TAG|SGC)\s*(\d+(?:\.\d)?)/i.exec(cond || '');
  if (!m) return null;
  const by = m[1].toUpperCase() === 'BECKETT' ? 'BGS' : m[1].toUpperCase();
  return `${by} ${Number(m[2])}`;
};
export const median = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

// Prices: the saved copy shows at once (and offline); a fresh copy is fetched behind it.
// Returns [data, failed, text] where failed = the network fetch didn't work and the saved copy was used,
// and text = the file as it came (so a caller can tell an unchanged file from a new one).
export async function loadJSON(name, fresh, every = 36e5) {   // every: how long one copy can be reused by the browser/GitHub (ms)
  const key = 'cache:' + name;
  if (!fresh) {
    const c = await AsyncStorage.getItem(key).catch(() => null);
    if (c) { refreshLater(name); try { return [JSON.parse(c), false, c]; } catch {} }
  }
  try {
    const r = await getFile(name + '?h=' + Math.floor(Date.now() / every));
    if (!r.ok) throw new Error(String(r.status));
    const txt = await r.text();
    AsyncStorage.setItem(key, txt).catch(() => {});
    return [JSON.parse(txt), false, txt];
  } catch (e) {
    const c = await AsyncStorage.getItem(key).catch(() => null);
    return [c ? JSON.parse(c) : null, true, c];
  }
}
const pending = {};
let onFresh = null;                       // set by the provider: swap in newer prices when they arrive
function refreshLater(name) {
  if (pending[name]) return;
  pending[name] = getFile(name + '?h=' + Math.floor(Date.now() / 36e5)).then(r => (r.ok ? r.text() : null))
    .then(async t => {
      if (!t) return [null, true];
      const old = await AsyncStorage.getItem('cache:' + name).catch(() => null);
      if (t === old) return [null, false];              // same prices as the saved copy: nothing to redo
      const j = JSON.parse(t);                          // a broken download never replaces the saved copy
      AsyncStorage.setItem('cache:' + name, t).catch(() => {}); onFresh && onFresh(name, t);
      return [j, false];
    }).catch(() => [null, true]);
}
// What the fetch behind a saved copy brought: [newer data or null when nothing changed, failed].
// null when loadJSON didn't use a saved copy (its own answer is already the fresh one).
export const freshCopy = name => pending[name] || null;

const isOnline = () => (typeof navigator === 'undefined' || navigator.onLine !== false);

// database rows <-> app objects
// Columns added by later database updates: only sent once the database has them (supabase/2026-11-24.sql)
export const cols = { soldAt: false, notified: false, deal: false, dealNm: false };
const fromOwned = r => ({ id: r.id, card: r.card, name: r.name, qty: r.qty, kind: r.kind, cond: r.cond, lang: r.lang, group: r.grp || 'Other', paid: r.paid, value: r.value, notes: r.notes || '', status: r.status, soldFor: r.sold_for, added: r.added, num: r.num, photo: r.photo,
  soldAt: r.sold_at || null, updated: r.updated_at ? String(r.updated_at).slice(0, 10) : null });
const toOwned = o => {
  const row = { id: o.id, card: o.card || null, name: o.name, qty: o.qty || 1, kind: o.kind, cond: o.cond, lang: o.lang || 'EN', grp: o.group || 'Other', paid: o.paid ?? null, value: o.value ?? null, notes: o.notes || '', status: o.status || 'owned', sold_for: o.soldFor ?? null, added: o.added || today(), num: o.num || null, photo: o.photo || null, updated_at: new Date().toISOString() };
  // the day it was sold: kept when it has one, today when it's newly marked sold
  if (cols.soldAt) row.sold_at = row.status === 'sold' ? o.soldAt || today() : null;
  return row;
};
const fromCard = r => ({ id: r.id, lang: r.lang, num: r.num, name: r.name, set: r.set_name, rar: r.rar, note: r.note });

const Ctx = createContext(null);
const moveMemo = new WeakMap();           // card -> 7-day move (a new price file brings new card objects)
// same rows as before? (a reload that changed nothing shouldn't redraw the whole app)
const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
export const useData = () => useContext(Ctx);
// A tab you aren't looking at keeps the data it last drew with: a reload, a price update or a change made on another
// screen no longer redraws every hidden tab (they stay open underneath). It catches up the moment you come back to it.
export function DataGate({ children }) {
  const d = useContext(Ctx), focused = useIsFocused();
  const held = useRef(d);
  if (focused || !held.current) held.current = d;
  // website: a tab you aren't on is also skipped by the browser (data-taboff, src/fx.jsx). It used to stay fully drawn
  // underneath, so every frame of the tab you were on paid for all the others too. Its place and what it shows are kept.
  if (Platform.OS === 'web') return <Ctx.Provider value={held.current}><TabBox on={focused}>{children}</TabBox></Ctx.Provider>;
  return <Ctx.Provider value={held.current}>{children}</Ctx.Provider>;
}
// Keeps your place: how far each list in the tab was scrolled is noted while you're on it and put back when you return,
// for browsers that forget it while the tab is skipped (Chrome keeps it by itself).
function TabBox({ on, children }) {
  const box = useRef(null), at = useRef(new Map()), live = useRef(on);
  live.current = on;
  useEffect(() => {
    const el = box.current;
    if (!el || !el.addEventListener) return undefined;
    const note = e => { const t = e.target; if (live.current && t && t.nodeType === 1) at.current.set(t, [t.scrollTop, t.scrollLeft]); };
    el.addEventListener('scroll', note, { capture: true, passive: true });
    return () => el.removeEventListener('scroll', note, { capture: true });
  }, []);
  const first = useRef(true);
  useLayoutEffect(() => {
    if (!on) return;
    // the section you go to comes up softly instead of switching like a slide (3 Jan 2027); its first visit has its own way in
    const el = box.current;
    if (!first.current && el && el.animate && !reduceMotion()) el.animate([{ opacity: 0.15 }, { opacity: 1 }], { duration: 180, easing: 'ease-out' });
    first.current = false;
    for (const [t, [y, x]] of at.current) {
      if (!t.isConnected) { at.current.delete(t); continue; }
      if (Math.abs(t.scrollTop - y) > 1) t.scrollTop = y;
      if (Math.abs(t.scrollLeft - x) > 1) t.scrollLeft = x;
    }
  }, [on]);
  return <View ref={box} style={{ flex: 1 }} dataSet={{ taboff: on ? undefined : '1' }}>{children}</View>;
}
// tab screen -> the same screen behind a DataGate
export const gated = Screen => { const G = props => <DataGate><Screen {...props} /></DataGate>; G.displayName = 'Gated(' + (Screen.name || 'Screen') + ')'; return G; };

const noTable = e => e.code === '42P01' || e.code === 'PGRST205' || /could not find the table|does not exist/i.test(e.message || '');
export function DataProvider({ children }) {
  const [base0, setCat] = useState(null);            // English cards (TCGplayer)
  const [jpRaw, setJpRaw] = useState(null);            // Japanese cards (jp_catalog.json), priced below
  const [jpCm, setJpCm] = useState(null);              // Japanese prices from Cardmarket (jp_cardmarket.json)
  const [loadedComps, setComps] = useState({});
  // withheld: cards that have a sold price we are not showing yet (looked up before their own title check), so the
  // card page can say so instead of "not fetched yet"
  const [comps, withheld] = useMemo(() => {
    const out = {}, held = new Set();
    for (const [key, entry] of Object.entries(loadedComps)) {
      const id = key.split('|')[0];
      if (id.startsWith('t:')) {
        const safe = displayableSale(base0?.byKey[id], entry);
        if (safe) out[key] = safe;
        else if (base0?.byKey[id] && !entry.none && entry.median != null) held.add(key);
      } else if (!entry.check || entry.source_key) out[key] = entry;
    }
    return [out, held];
  }, [base0, loadedComps]);
  const compsRaw = useRef({}), extraRaw = useRef({});        // ebay_comps.json items, ebay_checked_sold.json items
  const [held, setHeld] = useState({});                // sold prices on hold: key -> marker (comps.heldMarkers)
  // 3 Jan 2027 (src/shown.js): the OneMate prices for lists and totals, or null. src/onemateprice.jsx OneMatePrices loads them,
  // for testers only while PRICE_LIVE is false; for everyone else this stays null and no card carries a second price.
  const [omp, setOmp] = useState(null);
  const putComps = () => { setComps(mergeComps(compsRaw.current, extraRaw.current)); setHeld(heldMarkers(compsRaw.current)); };
  const [catError, setCatError] = useState(null);
  const [curWant, setCurState] = useState('AUD');
  const [session, setSession] = useState(null);
  const [authReady, setAuthReady] = useState(!supabase);
  const [owned0, setOwned] = useState([]);
  // things added before DON!! cards said which set they are (src/don.js) show the fuller name too
  const owned = useMemo(() => (base0 ? owned0.map(o => { const c = o.card && base0.byKey[o.card]; return c && c.n0 && o.name === clean(c.n0) ? { ...o, name: clean(c.n) } : o; }) : owned0), [owned0, base0]);
  // latest collection, for Undo buttons that run long after the screen that offered them
  const ownedRef = useRef(owned); ownedRef.current = owned;
  const [sales, setSales] = useState([]);
  const [cards, setCards] = useState([]);
  const [watch, setWatch] = useState([]);
  const [photos, setPhotos] = useState({});   // card key -> storage path
  const [urls, setUrls] = useState({});       // storage path -> signed url
  const [busy, setBusy] = useState(false);
  const [stale, setStale] = useState(false);        // prices came from the saved copy because the update failed
  const [offline, setOffline] = useState(!isOnline());
  const [cachedAt, setCachedAt] = useState(null);   // your collection is the saved copy from this time
  const [favsReady, setFavsReady] = useState(false);    // the watchlist is known (its saved copy, or fresh)
  const [favs, setFavs] = useState([]);             // watchlist: { card, below, above, created_at }
  const [favLocal, setFavLocal] = useState(false);  // watchlist table not in the database yet: kept on this device

  // prices
  const applyCat = useCallback(c => {
    // 'x-…' ids: cards TCGplayer doesn't sell (extra_cards.json, the Nike DON!! cards); priced from eBay sold below
    const setOf = Object.fromEntries(c.sets.map(s => [s.id, s]));
    const all = c.cards.map(([id, g, num, n, r, t, m, l, h, lang, now, xnum]) => {
      const x = String(id).startsWith('x-');
      // a set's own DON!! cards all share one bare name: say which set (src/don.js). n0 = the name before that.
      if (t === 'don' && !x) { const full = donName(n, setOf[g]); if (full !== n) return { k: 't:' + id, g, num, n: full, n0: n, r, t, m, l, h: h || [] }; }
      return x ? extraCard(id, g, num, n, r, t, lang, now, xnum) : { k: 't:' + id, g, num, n, r, t, m, l, h: h || [] };
    });
    // 1 Jan 2027: a hand-added card the official lists have caught up with leaves the lists but keeps its key (src/extras.js)
    const list = listed(all);
    buildArtFallback(list, c.sets);
    setCat({ meta: c.meta, sets: c.sets, byId: Object.fromEntries(c.sets.map(s => [s.id, s])), list, byKey: Object.fromEntries(all.map(x => [x.k, x])) });
  }, []);
  // the text of each price file the app is showing: a reload that brings the same file changes nothing, so the
  // whole app isn't redrawn for it (Reload buttons, coming back online)
  const shown = useRef({});
  const isNew = (name, t) => { if (t != null && shown.current[name] === t) return false; shown.current[name] = t; return true; };
  const loadCatalog = useCallback(async fresh => {
    const [[c, f1, ct], [e, f2, et], [j, , jt]] = await Promise.all([loadJSON('market_catalog.json', fresh), loadJSON('ebay_comps.json', fresh), loadJSON('jp_catalog.json', fresh)]);
    setStale(f1 || f2);
    if (!c) { setCatError('Prices could not load. Check your connection and pull down to try again.'); return; }
    setCatError(null);
    if (isNew('market_catalog.json', ct)) applyCat(c);
    if (j && j.cards && isNew('jp_catalog.json', jt)) setJpRaw(j);
    if (isNew('ebay_comps.json', et)) { compsRaw.current = (e && e.items) || {}; putComps(); }
    loadJSON('ebay_checked_sold.json', fresh).then(([x, , xt]) => { if (x && x.items && isNew('ebay_checked_sold.json', xt)) { extraRaw.current = x.items; putComps(); } }).catch(() => {});
    loadJSON('jp_cardmarket.json', fresh).then(([m, , mt]) => { if (m && m.items && isNew('jp_cardmarket.json', mt)) setJpCm(m); }).catch(() => {});
    // own picture copies: not needed to show prices, so loaded after and never an error
    loadJSON('card_images.json', fresh).then(([im]) => setOwnImages(im)).catch(() => {});
  }, [applyCat]);
  useEffect(() => { const t = setTimeout(() => checkOwn(), 4000); return () => clearTimeout(t); }, []);
  useEffect(() => {
    // a newer copy of a price file arrived behind the saved one. Only the price files are applied here: other files
    // read through loadJSON (game.json, meta.json…) wiped the eBay prices when they changed.
    onFresh = (name, t) => {
      try {
        const j = JSON.parse(t);
        if (name === 'market_catalog.json') { shown.current[name] = t; applyCat(j); }
        else if (name === 'jp_catalog.json') { shown.current[name] = t; setJpRaw(j); }
        else if (name === 'jp_cardmarket.json') { shown.current[name] = t; setJpCm(j); }
        else if (name === 'ebay_comps.json') { shown.current[name] = t; compsRaw.current = j.items || {}; putComps(); }
        else if (name === 'ebay_checked_sold.json') { shown.current[name] = t; extraRaw.current = j.items || {}; putComps(); return; }
        else if (name === 'onemate_prices.json') { setOmp(cur => (cur ? j.items || cur : cur)); return; }      // only where they're on
        else if (name === 'card_images.json') { setOwnImages(j); return; }
        else return;
        setStale(false);
      } catch {}
    };
    return () => { onFresh = null; };
  }, [applyCat]);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.addEventListener) return undefined;
    const on = () => { setOffline(false); loadCatalog(true); }, off = () => setOffline(true);
    window.addEventListener('online', on); window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, [loadCatalog]);
  useEffect(() => { loadCatalog(false); AsyncStorage.getItem('cur').then(v => v && setCurState(v)).catch(() => {}); }, [loadCatalog]);
  const setCur = v => { setCurState(v); AsyncStorage.setItem('cur', v).catch(() => {}); };

  // Japanese cards join the catalogue as 'j:<Bandai id>' (OP18-119_p1). Their price (13 Dec 2026), first found:
  // 1. Cardmarket's 30-day average (else trend) for Japanese copies of that version (jp_cardmarket.json, EUR, ms 'cm');
  // 2. Japanese eBay sold median of that exact version (3+ sales, ms 'ebay');
  // 3. plain cards only: the matched English card's TCGplayer price as a guide (ms 'en'). A special version (parallel,
  //    manga, SP...) gets no price otherwise: the English price is far off for those.
  // They stay out of cat.list and cat.sets (movers, promos, deck prices… are English); cat.jpList,
  // cat.jpSets and cat.inSet(id) reach them.
  const jpBase = useMemo(() => {
    if (!base0 || !jpRaw) return null;
    // src / srcJa: where a promo came from ("BASE SHOP Limited Card Collection Vol. 1"), from Bandai's card list (promo_sources.py)
    const list = jpRaw.cards.map(([id, g, num, n, r, jn, en, eg, ver, src, srcJa]) => ({ k: 'j:' + id, g, num, n, r, jn, en: en ? 't:' + en : null, eg: eg || 0, ver: ver || '', src: src || '', srcJa: srcJa || '', t: 'card', l: null, h: [], jp: true, lang: 'JP' }));
    return { meta: jpRaw.meta, sets: jpRaw.sets.map(x => ({ ...x, jp: true })), list };
  }, [base0, jpRaw]);
  const cat = useMemo(() => {
    if (!base0) return null;
    const base = withShown(pricedExtras(base0, comps), omp, k => withheld.has(k));
    const cmItems = jpCm && jpCm.items, cmRate = Number(jpCm?.meta?.eur_usd) || 1.08;
    if (!jpBase) return { ...base, jpList: [], jpSets: [], jpMeta: null, inSet: id => base.list.filter(x => x.g === id) };
    const jpList = jpBase.list.map(x => {
      const e = comps[x.k], en = x.en ? base.byKey[x.en] : null;
      const r = cmItems && cmItems[x.k], eur = r ? (r[0] ?? r[1]) : null;
      const cm = r ? { avg30: r[0], trend: r[1], low: r[2], avg7: r[3], id: r[4], eur } : null;
      if (eur != null) return { ...x, m: eur * cmRate, ms: 'cm', cm };
      if (jpSoldOk(e, en && en.n) && collectionEvidence(e)) return { ...x, m: soldNow(e), ms: 'ebay' };
      if (jpWords(en && en.n) || /^parallel/i.test(x.ver || '')) return { ...x, m: null, ms: null };
      return { ...x, m: en && en.m != null ? en.m : null, ms: en && en.m != null ? 'en' : null };
    });
    const byKey = { ...base.byKey }, byId = { ...base.byId }, bySet = new Map();
    for (const x of jpList) { byKey[x.k] = x; (bySet.get(x.g) || bySet.set(x.g, []).get(x.g)).push(x); }
    for (const st of jpBase.sets) byId[st.id] = st;
    return { ...base, byKey, byId, jpList, jpSets: jpBase.sets, jpMeta: jpBase.meta,
      inSet: id => (String(id).startsWith('jp') ? bySet.get(id) || [] : base.list.filter(x => x.g === id)) };
  }, [base0, jpBase, comps, jpCm, omp, withheld]);

  // account
  useEffect(() => {
    if (!supabase) return;
    // keep the same session object while it's the same person and token, so nothing reloads for no reason
    // an anonymous account (no email) isn't a real sign-in: sign it out so Profile shows Sign in / Create account
    const put = n => {
      if (n?.user?.is_anonymous || (n?.user && !n.user.email && !n.user.phone)) { supabase.auth.signOut().catch(() => {}); n = null; }
      setSession(o => (o && n && o.user?.id === n.user?.id && o.access_token === n.access_token ? o : n));
    };
    supabase.auth.getSession().then(({ data }) => { put(data.session); setAuthReady(true); });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => put(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  // Photo links: kept on the phone and reused until a day before they run out. A new link every time the app
  // opened meant the phone could never reuse a photo it had already downloaded.
  const signedKey = session?.user?.id ? 'signed:' + session.user.id : null;
  const signed = useRef({});                         // path -> { u: link, x: expires (ms) }
  useEffect(() => {
    signed.current = {};
    if (!signedKey) return;
    AsyncStorage.getItem(signedKey).then(t => {
      const m = t ? JSON.parse(t) : {}, now = Date.now(), ok = {};
      for (const [p, v] of Object.entries(m)) if (v && v.x > now) ok[p] = v;
      signed.current = { ...ok, ...signed.current };
      setUrls(u => ({ ...Object.fromEntries(Object.entries(ok).map(([p, v]) => [p, v.u])), ...u }));
    }).catch(() => {});
  }, [signedKey]);
  const signUrls = useCallback(async paths => {
    const all = [...new Set(paths.filter(Boolean))], soon = Date.now() + 86400000;
    const known = all.filter(p => signed.current[p] && signed.current[p].x > soon);
    if (known.length) setUrls(u => (known.every(p => u[p] === signed.current[p].u) ? u : { ...u, ...Object.fromEntries(known.map(p => [p, signed.current[p].u])) }));
    const need = all.filter(p => !known.includes(p));
    if (!supabase || !need.length) return;
    const life = 60 * 60 * 24 * 7;
    const { data } = await supabase.storage.from('photos').createSignedUrls(need, life);
    if (!data) return;
    const got = data.filter(d => d.signedUrl), x = Date.now() + life * 1000 - 60000;
    for (const d of got) signed.current[d.path] = { u: d.signedUrl, x };
    if (signedKey) AsyncStorage.setItem(signedKey, JSON.stringify(signed.current)).catch(() => {});
    setUrls(u => ({ ...u, ...Object.fromEntries(got.map(d => [d.path, d.signedUrl])) }));
  }, [signedKey]);

  const lastLoad = useRef(0);
  const [loadError, setLoadError] = useState('');
  const [loaded, setLoaded] = useState(false);        // first load of this account done (saved copy or fresh)
  const uid = session?.user?.id;
  const cacheKey = uid ? 'mine:' + uid : null;
  // Cards saved before signing up (1 Jan 2027, src/guest.js). Signed out, the collection is a list kept on this device
  // (10 cards at most); it moves into the account at sign-up or sign-in. No points, scans or tracking for it.
  const guest = !!supabase && authReady && !session;
  const guestRows = useRef([]);                           // the device's list
  const guestOn = useRef(false);                          // `owned` is showing the device's list
  const [guestWaiting, setGuestWaiting] = useState([]);   // signed in to an account that already has cards: asked before these are added
  const [guestMoved, setGuestMoved] = useState(0);        // how many just moved into the account (said once, src/guestui.jsx)
  const readGuest = () => AsyncStorage.getItem(GUEST_KEY).then(readGuestText, () => []);
  // into the account under their own ids (moving twice changes nothing), then the device's list is emptied
  const moveGuestRows = async rows => {
    if (!rows.length) return;
    const out = rows.map(toOwned);
    for (let i = 0; i < out.length; i += 200) { const r = await supabase.from('owned').upsert(out.slice(i, i + 200)); if (r.error) throw new Error(r.error.message); }
    await AsyncStorage.removeItem(GUEST_KEY).catch(() => {});
    guestRows.current = [];
    const ids = new Set(out.map(r => r.id));
    setOwned(a => [...a.filter(x => !ids.has(x.id)), ...out.map(fromOwned)]);
    setGuestWaiting([]); setGuestMoved(copies(rows));
  };
  const favStale = useRef(false);                      // the last watchlist load failed
  const loadFavs = useCallback(async () => {
    // guests keep theirs on the device; "local" for a member only means the table isn't in the database yet (28 Dec 2026:
    // it was also set before sign-in had loaded and after any failed load, so stars could stay on one device)
    const local = async () => { setFavLocal(!!session); if (session) setFavsReady(true); try { setFavs(JSON.parse(await AsyncStorage.getItem('favs:' + (uid || 'guest')) || '[]')); } catch { setFavs([]); } };
    if (!supabase || !session) return local();
    const r = await supabase.from('watchlist').select('*');
    if (r.error && noTable(r.error)) return local();   // table not created yet (run supabase/watchlist.sql)
    if (r.error) {                                     // a failed load: show the last saved copy, and look a card up before changing it
      favStale.current = true; setFavLocal(false); setFavsReady(true);
      try { const c = JSON.parse(await AsyncStorage.getItem('favcopy:' + uid) || 'null'); if (c) setFavs(f => (f.length ? f : c)); } catch { /* no copy */ }
      return;
    }
    favStale.current = false; AsyncStorage.setItem('favcopy:' + uid, JSON.stringify(r.data || [])).catch(() => {});
    cols.dealNm = r.data?.length ? 'deal_nm' in r.data[0] :
      !(await supabase.from('watchlist').select('deal_nm').limit(1)).error;
    if (r.data && r.data[0]) { cols.notified = 'notified' in r.data[0]; cols.deal = 'deal_below' in r.data[0]; }
    else if (!r.error) {
      const known = JSON.parse((await AsyncStorage.getItem('cols:watchlist').catch(() => null)) || '{}');
      if (known.deal && known.notified) { cols.deal = true; cols.notified = true; }
      else {
        const [t, t2] = await Promise.all([supabase.from('watchlist').select('deal_below').limit(1), supabase.from('watchlist').select('notified').limit(1)]);
        cols.deal = !t.error; cols.notified = !t2.error;
      }
    }
    if (cols.deal && cols.notified) AsyncStorage.setItem('cols:watchlist', '{"deal":true,"notified":true}').catch(() => {});
    setFavLocal(false); setFavs(f => (same(f, r.data || []) ? f : r.data || [])); setFavsReady(true);
  }, [session, uid]);
  const load = useCallback(async () => {
    if (!supabase || !session) return;
    try {
      if (!isOnline()) throw new Error('offline');
      const [o, s, c, w, p] = await Promise.all([
        supabase.from('owned').select('*'), supabase.from('sales').select('*'), supabase.from('cards').select('*'),
        supabase.from('watch').select('*'), supabase.from('photos').select('*'),
      ]);
      const bad = [o, s, c, w, p].find(r => r.error);
      setLoadError(bad ? bad.error.message : '');
      if (o.error) return;
      if (o.data && o.data[0]) cols.soldAt = 'sold_at' in o.data[0];
      const ow = (o.data || []).map(fromOwned);
      const keep = next => cur => (same(cur, next) ? cur : next);
      setOwned(keep(ow)); setSales(keep(s.data || [])); setCards(keep((c.data || []).map(fromCard))); setWatch(keep(w.data || []));
      const pm = Object.fromEntries((p.data || []).map(r => [r.card, r.path]));
      setPhotos(keep(pm)); setCachedAt(null); setLoaded(true);
      AsyncStorage.setItem(cacheKey, JSON.stringify({ at: new Date().toISOString(), o: o.data || [], s: s.data || [], c: c.data || [], w: w.data || [], p: p.data || [] })).catch(() => {});
      await signUrls([...Object.values(pm), ...ow.map(x => x.photo)]);
      loadFavs();
      // cards added on this device before signing in: an empty (new) account takes them straight away, an account
      // that already has cards is asked first. A failed move is tried again at the next load.
      try {
        const kept = await readGuest(), waiting = guestToMove(ow, kept);
        if (kept.length && !waiting.length) { AsyncStorage.removeItem(GUEST_KEY).catch(() => {}); guestRows.current = []; }
        if (waiting.length && !ow.length) await moveGuestRows(waiting);
        else setGuestWaiting(cur => (same(cur, waiting) ? cur : waiting));
      } catch { /* next load */ }
    } catch (e) {
      const msg = e.message || String(e);
      if (msg === 'offline' || /fetch|network/i.test(msg)) { setOffline(!isOnline() || offline); setLoadError(''); }
      else setLoadError(msg);
    } finally { lastLoad.current = Date.now(); }
  }, [session, signUrls, cacheKey, loadFavs]);
  const inFlight = useRef(null);
  const startLoad = useCallback(() => {
    if (!supabase || !session) return Promise.resolve();
    if (inFlight.current) return inFlight.current;         // already loading: share that load
    inFlight.current = load().finally(() => { inFlight.current = null; });
    return inFlight.current;
  }, [session, load]);
  // Reload buttons, pull down and the first load show the spinner (busy). Background reloads (a tab opening, the app
  // coming back to the front) load quietly: flipping busy on and off redrew every screen twice even when nothing changed.
  const busyN = useRef(0);
  const refresh = useCallback(() => {
    if (!supabase || !session) return Promise.resolve();
    busyN.current++; setBusy(true);
    return startLoad().finally(() => { if (--busyN.current <= 0) { busyN.current = 0; setBusy(false); } });
  }, [session, startLoad]);
  // when a screen opens: skip it if the collection was loaded in the last 30 s (Reload buttons still load straight away)
  const refreshSoft = useCallback(() => (inFlight.current || Date.now() - lastLoad.current >= 30000 ? startLoad() : Promise.resolve()), [startLoad]);
  const startLoadRef = useRef(startLoad); startLoadRef.current = startLoad;
  const refreshRef = useRef(refresh); refreshRef.current = refresh;
  // the saved copy first, so the collection shows instantly and works without signal
  useEffect(() => {
    if (!cacheKey) return;
    // 30 Dec 2026: the watchlist's saved copy too. It used to arrive last and push the page down as it did
    AsyncStorage.getItem('favcopy:' + uid).then(t => { const f = t && JSON.parse(t); if (f) { setFavs(cur => (cur.length ? cur : f)); setFavsReady(true); } }).catch(() => {});
    AsyncStorage.getItem(cacheKey).then(t => {
      if (!t) return;
      const m = JSON.parse(t);
      setOwned(cur => (cur.length ? cur : (m.o || []).map(fromOwned)));
      setSales(cur => (cur.length ? cur : m.s || [])); setCards(cur => (cur.length ? cur : (m.c || []).map(fromCard)));
      setWatch(cur => (cur.length ? cur : m.w || [])); setPhotos(cur => (Object.keys(cur).length ? cur : Object.fromEntries((m.p || []).map(r => [r.card, r.path]))));
      setCachedAt(m.at); setLoaded(true);
    }).catch(() => {});
  }, [cacheKey]);
  useEffect(() => { if (uid) track('open'); }, [uid]);
  // a new person signed in (or out): load their things. A renewed token for the same person doesn't reload.
  useEffect(() => {
    if (uid) { if (guestOn.current) { guestOn.current = false; setOwned([]); setLoaded(false); } refreshRef.current(); }
    else { setOwned([]); setSales([]); setCards([]); setWatch([]); setPhotos({}); setLoadError(''); setLoaded(false); setGuestWaiting([]); setGuestMoved(0); loadFavs(); }
  }, [uid]);
  // signed out: the cards kept on this device are the collection
  useEffect(() => {
    if (!supabase || !authReady || uid) return undefined;
    let on = true;
    readGuest().then(rows => { if (!on) return; guestRows.current = rows; guestOn.current = true; setOwned(rows); setLoaded(true); });
    return () => { on = false; };
  }, [authReady, uid]);
  // reload whenever the app comes back to the front (pull-to-refresh doesn't exist in the web version)
  useEffect(() => {
    const sub = AppState.addEventListener('change', st => { if (st === 'active') track('open'); if (st === 'active' && Date.now() - lastLoad.current > 5000) startLoadRef.current(); });
    return () => sub.remove();
  }, []);

  const need = () => {
    if (!supabase) throw new Error('Saving is not set up in this build yet.');
    if (!session) throw new Error('Sign in first (Profile tab).');
    if (!isOnline()) throw new Error('You’re offline. Changes can be saved once you have signal again.');
  };
  const saveCache = (o) => cacheKey && AsyncStorage.getItem(cacheKey).then(t => { const m = t ? JSON.parse(t) : {}; m.o = o.map(toOwned); return AsyncStorage.setItem(cacheKey, JSON.stringify(m)); }).catch(() => {});
  useEffect(() => { if (loaded && cacheKey && !busy) saveCache(owned); }, [owned]);
  const check = r => { if (r.error) throw new Error(r.error.message); return r; };
  // signed out: the same saves and removes, written to this device instead (src/guest.js)
  const guestPut = async next => { await AsyncStorage.setItem(GUEST_KEY, JSON.stringify(next)); guestRows.current = next; guestOn.current = true; setOwned(next); };
  const guestSave = async list => {
    const rows = list.map(o => fromOwned(toOwned(o))), ids = new Set(rows.map(r => r.id)), was = guestRows.current;
    const next = [...was.filter(x => !ids.has(x.id)), ...rows];
    if (!guestRoom(was, next)) throw guestFull();
    await guestPut(next);
  };
  const guestRemove = async ids => { const s = new Set(ids); await guestPut(guestRows.current.filter(x => !s.has(x.id))); };

  const api = {
    ownedNow() { return ownedRef.current; },
    async saveOwned(o) { if (guest) return guestSave([o]); need(); const row = toOwned(o); const isNew = !owned.some(x => x.id === o.id); check(await supabase.from('owned').upsert(row)); if (isNew) track('card_add'); setOwned(a => [...a.filter(x => x.id !== o.id), fromOwned(row)]); },
    // several at once (bulk edits, scanned stacks, imports): one request
    async saveMany(list) {
      if (guest) { if (list.length) await guestSave(list); return; }
      need(); if (!list.length) return;
      const rows = list.map(toOwned);
      for (let i = 0; i < rows.length; i += 200) check(await supabase.from('owned').upsert(rows.slice(i, i + 200)));
      if (rows.some(r => !owned.some(x => x.id === r.id))) track('card_add');
      const ids = new Set(rows.map(r => r.id));
      setOwned(a => [...a.filter(x => !ids.has(x.id)), ...rows.map(fromOwned)]);
    },
    async removeOwned(id) { if (guest) return guestRemove([id]); need(); check(await supabase.from('owned').delete().eq('id', id)); setOwned(a => a.filter(x => x.id !== id)); },
    async removeMany(ids) { if (guest) return guestRemove(ids); need(); if (!ids.length) return; check(await supabase.from('owned').delete().in('id', ids)); const s = new Set(ids); setOwned(a => a.filter(x => !s.has(x.id))); },
    // cards added on this device before signing in to an account that already had cards (asked in src/guestui.jsx)
    async moveGuest() { need(); await moveGuestRows(guestWaiting); },
    async dropGuest() { await AsyncStorage.removeItem(GUEST_KEY).catch(() => {}); guestRows.current = []; setGuestWaiting([]); },
    clearGuestMoved() { setGuestMoved(0); },
    // watchlist + price alerts (A$). Kept in the database when supabase/watchlist.sql has been run, else on this device.
    async setFav(card, f) {
      // fields left out keep their current value; pass null to clear one
      let old = favs.find(x => x.card === card) || {};
      if (favStale.current && !favLocal && supabase && session) { const r = await supabase.from('watchlist').select('*').eq('card', card); check(r); old = r.data?.[0] || {}; }
      const pick = k => (f && k in f ? f[k] : old[k] ?? null);
      const row = { card, below: pick('below'), above: pick('above'), created_at: old.created_at || new Date().toISOString() };
      if (cols.deal) row.deal_below = pick('deal_below');
      if (cols.dealNm) row.deal_nm = !!pick('deal_nm');
      if (cols.notified) { row.notified = null; row.notified_at = null; }   // a new price = a new alert
      const next = [...favs.filter(x => x.card !== card), row];
      if (!favLocal && supabase && session) { need(); check(await supabase.from('watchlist').upsert(row, { onConflict: 'user_id,card' })); if (row.below != null || row.above != null) track('alert_set'); }
      else await AsyncStorage.setItem('favs:' + (uid || 'guest'), JSON.stringify(next));
      setFavs(next);
    },
    // star several cards at once (Top decks → Watch the deck); cards already on the list keep their alerts
    async favMany(keys) {
      const have = new Set(favs.map(x => x.card)), at = new Date().toISOString();
      const rows = [...new Set(keys)].filter(k => !have.has(k)).map(card => ({ card, below: null, above: null, created_at: at }));
      if (!rows.length) return [];
      const next = [...favs, ...rows];
      if (!favLocal && supabase && session) { need(); check(await supabase.from('watchlist').upsert(rows, { onConflict: 'user_id,card' })); }
      else await AsyncStorage.setItem('favs:' + (uid || 'guest'), JSON.stringify(next));
      setFavs(next);
      return rows.map(r => r.card);
    },
    async unFavMany(keys) {
      const drop = new Set(keys), next = favs.filter(x => !drop.has(x.card));
      if (!favLocal && supabase && session) { need(); check(await supabase.from('watchlist').delete().in('card', [...drop])); }
      else await AsyncStorage.setItem('favs:' + (uid || 'guest'), JSON.stringify(next));
      setFavs(next);
    },
    async unFav(card) {
      const next = favs.filter(x => x.card !== card);
      if (!favLocal && supabase && session) { need(); check(await supabase.from('watchlist').delete().eq('card', card)); }
      else await AsyncStorage.setItem('favs:' + (uid || 'guest'), JSON.stringify(next));
      setFavs(next);
    },
    async addSale(s) { need(); const row = { id: newId(), ...s }; check(await supabase.from('sales').insert(row)); setSales(a => [...a, row]); return row; },
    async removeSale(id) { need(); check(await supabase.from('sales').delete().eq('id', id)); setSales(a => a.filter(x => x.id !== id)); },
    async addCard(c) { need(); const row = { id: c.id || newId(), lang: c.lang, num: c.num, name: c.name, set_name: c.set, rar: c.rar, note: c.note }; check(await supabase.from('cards').insert(row)); const card = fromCard(row); setCards(a => [...a, card]); return card; },
    async removeCard(id) { need(); check(await supabase.from('cards').delete().eq('id', id)); setCards(a => a.filter(x => x.id !== id)); },
    async setTrack(card, w) { need(); const row = { card, q: w.q, lang: w.lang || null, graded: w.graded ?? null, updated_at: new Date().toISOString() }; check(await supabase.from('watch').upsert(row, { onConflict: 'user_id,card' })); setWatch(a => [...a.filter(x => x.card !== card), row]); },
    // Delete the account: photo files first (only the app can remove those), then the login, which takes
    // every row with it (cascade). Needs supabase/delete-account.sql to have been run once.
    async deleteAccount() {
      need();
      const uid = session.user.id;
      for (;;) {
        const { data, error } = await supabase.storage.from('photos').list(uid, { limit: 100 });
        if (error || !data || !data.length) break;
        const { error: e2 } = await supabase.storage.from('photos').remove(data.map(f => `${uid}/${f.name}`));
        if (e2) throw new Error('Could not delete your photos: ' + e2.message);
        if (data.length < 100) break;
      }
      // the binder photo, if they sent one (18 Dec 2026, src/tradehub.js); fine if that bucket isn't there yet
      try {
        const { data } = await supabase.storage.from('proofs').list(uid, { limit: 100 });
        if (data && data.length) await supabase.storage.from('proofs').remove(data.map(f => `${uid}/${f.name}`));
      } catch {}
      // photos of cards in verified trades (28 Dec 2026, src/desk.js): one folder per trade
      try {
        const { data: trades } = await supabase.storage.from('deskphotos').list(uid, { limit: 1000 });
        for (const t of trades || []) {
          const { data } = await supabase.storage.from('deskphotos').list(`${uid}/${t.name}`, { limit: 1000 });
          if (data && data.length) await supabase.storage.from('deskphotos').remove(data.map(f => `${uid}/${t.name}/${f.name}`));
        }
      } catch {}
      // photos of cards put up for trade (28 Dec 2026, src/proofs.js): one folder per card
      try {
        const { data: folders } = await supabase.storage.from('cardproofs').list(uid, { limit: 1000 });
        for (const t of folders || []) {
          const { data } = await supabase.storage.from('cardproofs').list(`${uid}/${t.name}`, { limit: 100 });
          if (data && data.length) await supabase.storage.from('cardproofs').remove(data.map(f => `${uid}/${t.name}/${f.name}`));
        }
      } catch {}
      const r = await supabase.rpc('delete_my_account');
      if (r.error) {
        if (/delete_my_account|function|schema cache/i.test(r.error.message)) throw new Error(forOwner('Account deletion isn\'t switched on in the database yet (run supabase/delete-account.sql once).', 'Deleting your account from the app isn’t switched on yet. Email hello@onemate.au and it will be done by hand.'));
        throw new Error(r.error.message);
      }
      await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
      for (const k of ['owned', 'sales', 'cards', 'watch', 'photos', 'mine:' + uid, 'favs:' + uid]) await AsyncStorage.removeItem(k).catch(() => {});
      setOwned([]); setSales([]); setCards([]); setWatch([]); setPhotos({});
    },
    // Tester feedback: anyone can send; a picture only when signed in (it goes in your photo folder)
    async sendFeedback({ note, page, uri, device }) {
      if (!supabase) throw new Error('Feedback isn’t set up in this build.');
      if (!isOnline()) throw new Error('You’re offline. Try again when you have signal.');
      let photo = null;
      if (uri && session) {
        const small = await manipulateAsync(uri, [{ resize: { width: 1000 } }], { compress: 0.8, format: SaveFormat.JPEG });
        const body = await (await fetch(small.uri)).arrayBuffer();
        photo = `${session.user.id}/feedback-${newId()}.jpg`;
        const up = await supabase.storage.from('photos').upload(photo, body, { contentType: 'image/jpeg' });
        if (up.error) photo = null;
      }
      const r = await supabase.from('feedback').insert({ note, page, device, photo, email: session?.user?.email || null, user_id: session?.user?.id || null });
      if (r.error) {
        if (/feedback|schema cache|relation/i.test(r.error.message)) throw new Error('NOT_SET_UP');
        throw new Error(r.error.message);
      }
    },
    // Read-only links to one group of your collection
    async listShares() { if (!supabase || !session) return []; const r = await supabase.from('shares').select('*'); if (r.error) throw new Error(/shares|schema cache/i.test(r.error.message) ? 'NOT_SET_UP' : r.error.message); return r.data || []; },
    async createShare(grp, title) {
      need();
      const id = Array.from({ length: 10 }, () => 'abcdefghijkmnpqrstuvwxyz23456789'[Math.floor(Math.random() * 32)]).join('');
      const r = await supabase.from('shares').insert({ id, grp, title: title || grp });
      if (r.error) throw new Error(/shares|schema cache/i.test(r.error.message) ? 'NOT_SET_UP' : r.error.message);
      return id;
    },
    async removeShare(id) { need(); check(await supabase.from('shares').delete().eq('id', id)); },
    async restoreShare(row) { need(); check(await supabase.from('shares').upsert(row)); },
    // Phone notifications
    async savePushSub(sub, device) { need(); const j = sub.toJSON ? sub.toJSON() : sub; const r = await supabase.from('push_subs').upsert({ endpoint: j.endpoint, sub: j, device }); if (r.error) throw new Error(/push_subs|schema cache/i.test(r.error.message) ? 'NOT_SET_UP' : r.error.message); },
    async listDeals() { if (!supabase || !session) return []; const r = await supabase.from('deals').select('*').order('found_at', { ascending: false }).limit(100); if (r.error) throw new Error(/deals|schema cache/i.test(r.error.message) ? 'NOT_SET_UP' : r.error.message); return r.data || []; },
    async dismissDeal(item) { need(); check(await supabase.from('deals').delete().eq('item_id', item)); },
    async removePushSub(endpoint) { if (supabase && session) await supabase.from('push_subs').delete().eq('endpoint', endpoint); },
    async untrack(card) { need(); check(await supabase.from('watch').delete().eq('card', card)); setWatch(a => a.filter(x => x.card !== card)); },
    async addPhoto(target, uri) {
      need();
      const small = await manipulateAsync(uri, [{ resize: { width: 1200 } }], { compress: 0.85, format: SaveFormat.JPEG });
      const body = await (await fetch(small.uri)).arrayBuffer();
      const path = `${session.user.id}/${newId()}.jpg`;
      check(await supabase.storage.from('photos').upload(path, body, { contentType: 'image/jpeg', upsert: false, cacheControl: '31536000' }));
      if (target.card) {
        check(await supabase.from('photos').upsert({ card: target.card, path, updated_at: new Date().toISOString() }, { onConflict: 'user_id,card' }));
        setPhotos(p => ({ ...p, [target.card]: path }));
      } else {
        const o = owned.find(x => x.id === target.owned);
        if (o) await api.saveOwned({ ...o, photo: path });
      }
      await signUrls([path]);
    },
  };

  // lookups
  const custom = useMemo(() => cards.map(c => ({ k: 'u:' + c.id, id: c.id, g: 'mine:' + (c.set || 'Other'), num: c.num || '', n: c.name || '', r: c.rar || '', t: 'card', m: null, l: null, h: [], lang: c.lang, note: c.note, mine: true, setName: c.set })), [cards]);
  const customBy = useMemo(() => new Map(custom.map(x => [x.k, x])), [custom]);
  const card = k => (k && k.startsWith('u:') ? customBy.get(k) : cat?.byKey[k]) || null;
  // card number -> every version (TCGplayer + your own cards), and the search index
  // Built the first time something needs them (search, scanner, deck price…), not on every open of the app
  const lazy = useRef({});
  if (lazy.current.cat !== cat || lazy.current.custom !== custom) lazy.current = { cat, custom };
  const getByNum = () => {
    const z = lazy.current;
    if (!z.byNum) {
      const m = new Map();
      for (const x of [...(cat?.list || []), ...custom]) { const n = String(x.num || '').toUpperCase(); if (n) (m.get(n) || m.set(n, []).get(n)).push(x); }
      z.byNum = m;
    }
    return z.byNum;
  };
  const getJpByNum = () => {
    const z = lazy.current;
    if (!z.jpByNum) {
      const m = new Map();
      for (const x of cat?.jpList || []) { const n = String(x.num || '').toUpperCase(); (m.get(n) || m.set(n, []).get(n)).push(x); }
      z.jpByNum = m;
    }
    return z.jpByNum;
  };
  // get the search index ready while the phone is idle, so the first search is quick
  useEffect(() => {
    if (!cat) return undefined;
    const idle = typeof requestIdleCallback === 'function' ? cb => requestIdleCallback(cb, { timeout: 8000 }) : cb => setTimeout(cb, 3000);
    const t = setTimeout(() => idle(() => { if (lazy.current.cat === cat) getIndex(); }), 2500);
    return () => clearTimeout(t);
  }, [cat, custom]);
  const getIndex = () => { const z = lazy.current; if (!z.index) z.index = cat ? buildIndex([...custom, ...cat.list, ...cat.jpList], cat) : []; return z.index; };
  // the Japanese regular print of an English card (for "Add Japanese copy")
  const jpOf = c => (c && !c.jp && !c.mine ? (getJpByNum().get(String(c.num || '').toUpperCase()) || []).find(x => x.en === c.k && x.eg === 0) || null : null);
  // the Japanese print of this exact English version (regular, alternate art, super alt art...): the surest match
  // first (same card, then the only parallel, then parallels matched by price order), a reprint last
  const jpMatch = c => (c && !c.jp && !c.mine ? (getJpByNum().get(String(c.num || '').toUpperCase()) || []).filter(x => x.en === c.k)
    .sort((a, b) => a.eg - b.eg || (a.ver === 'Reprint' ? 1 : 0) - (b.ver === 'Reprint' ? 1 : 0))[0] || null : null);
  const fx = cat?.meta?.fx || 1.5;
  const watchBy = useMemo(() => new Map(watch.map(w => [w.card, w])), [watch]);
  const salesBy = useMemo(() => {
    const m = new Map();
    for (const x of sales) (m.get(x.card) || m.set(x.card, []).get(x.card)).push(x);
    for (const l of m.values()) l.sort((a, b) => String(b.date).localeCompare(String(a.date)));
    return m;
  }, [sales]);
  const watchOf = k => watchBy.get(k) || null;
  const ownedQty = useMemo(() => {
    const m = new Map();
    for (const o of owned) if (o.card && o.status !== 'sold') m.set(o.card, (m.get(o.card) || 0) + (Number(o.qty) || 1));
    return m;
  }, [owned]);
  const ownCount = k => ownedQty.get(k) || 0;
  const compOf = k => { const w = watchOf(k), c = comps[k]; return (w || (c && c.always)) && c && !c.none && c.median != null ? c : null; };
  const salesOf = k => [...(salesBy.get(k) || [])];
  const rates = cat?.meta?.rates, cur = usable(curWant, fx, rates), rate = rateOf(cur, fx, rates);     // src/currency.js
  const toUsd = (p, c) => (c === 'USD' ? Number(p) : Number(p) / fx);
  const photoOf = k => { const p = photos[k]; return p ? urls[p] || null : null; };
  const ownPhoto = o => (o.card && photoOf(o.card)) || (o.photo ? urls[o.photo] || null : null);
  // Graded copies: eBay sold median for that exact grade (ebay_comps.py looks up owned slabs as '<card>|PSA 10'),
  // else your own logged sales at that grade, else the raw price, said plainly.
  const ownVal = o => {
    if (o.value != null && o.value !== '') return { a: Number(o.value), src: 'your estimate' };
    const g = o.card ? gradeKey(o.cond) : null;
    if (!g) return rawVal(o);
    const cg = comps[o.card + '|' + g];
    if (collectionEvidence(cg)) return { a: soldNow(cg) * fx, src: `eBay recent sales, ${g}`, key: o.card + '|' + g, was: b => soldBefore(cg, b) };
    const gs = salesOf(o.card).filter(x => gradeKey(x.grade) === g).map(x => toUsd(x.price, x.cur));
    if (gs.length >= 3) return { a: median(gs) * fx, src: `your logged ${g} sales`, gs: gs.length };
    const r = rawVal(o);
    return r.a == null ? r : { ...r, src: `raw price (${r.src}), no ${g} sales found yet`, rawFor: g, pending: !cg };   // pending: not looked up on eBay yet
  };
  const rawVal = o => {
    const c = current(card(o.card), cat?.byKey); if (!c) return { a: null, src: 'no price yet' };   // a retired hand-added card: the official card's price
    if (c.x) return c.m != null ? { a: c.m * fx, src: 'eBay recent sales', was: b => soldBefore(comps[c.k], b) } : { a: null, src: 'no eBay sales yet' };
    if (c.jp) {
      const raw = salesOf(c.k).filter(s => (s.grade || 'Raw') === 'Raw').map(s => toUsd(s.price, s.cur));
      if (c.ms === 'cm') return { a: c.m * fx, src: 'Cardmarket 30-day average, Japanese' };
      if (c.ms === 'ebay') return { a: c.m * fx, src: 'eBay recent sales, Japanese', was: b => soldBefore(comps[c.k], b) };
      if (raw.length >= 3) return { a: median(raw) * fx, src: 'your logged sales' };
      if (c.m != null) return { a: c.m * fx, src: 'English price (TCGplayer) as a guide, no Japanese price yet' };
      return { a: null, src: 'no price yet' };
    }
    // TCGplayer only prices English cards; a Japanese copy uses Japanese-only eBay prices when the card is tracked that way
    const jp = (o.lang || 'EN') !== 'EN' && !c.mine, w = watchOf(c.k), jpSearch = w?.lang === 'ja';
    // 30 Dec 2026: any card with good sales, tracked or not ("want" says whether the lookup was for English or Japanese
    // copies; an entry without it is from before and still needs the card to be tracked)
    // 3 Jan 2027: where the card has a OneMate price, an English copy is worth that: the figure its own page leads with
    if (!jp && c.p != null) {
      const e = comps[c.k], ok = collectionEvidence(e) && (!e.want || e.want === 'en');
      return { a: c.p * fx, src: isEstimate(c) ? 'OneMate estimate' : 'OneMate price', n: c.pn, was: b => shownBefore(c, { soldNow: ok ? soldNow(e) : null, soldBefore: ok ? soldBefore(e, b) : null, usBefore: priceAt(c, b) }) };
    }
    const any = !jp && c.mixed ? null : comps[c.k], cp = (!jp && c.mixed ? null : compOf(c.k)) || (any && any.want ? any : null);
    if (collectionEvidence(cp) && jp === (cp.want ? cp.want === 'ja' : jpSearch)) return { a: soldNow(cp) * fx, src: jp ? 'eBay recent sales, Japanese' : 'eBay recent sales', was: b => soldBefore(cp, b) };
    const raw = salesOf(c.k).filter(s => (s.grade || 'Raw') === 'Raw').map(s => toUsd(s.price, s.cur));
    if (raw.length >= 3) return { a: median(raw) * fx, src: 'your logged sales' };
    if (jp) { const tw = jpOf(c); if (tw && tw.ms === 'cm') return { a: tw.m * fx, src: 'Cardmarket 30-day average, Japanese' }; }
    if (c.m != null) return { a: c.m * fx, src: jp ? 'TCGplayer English price, no Japanese price yet' : 'TCGplayer' };
    return { a: null, src: 'no price yet' };
  };
  const money = usd => show(usd, cur, rate);
  const aud = a => (a == null ? '–' : money(a / fx));
  const move = c => {
    if (!c) return null;
    let v = moveMemo.get(c);
    if (v === undefined) { let o = null; for (const [ago, p] of c.h) if (ago >= 7) o = p; v = o && c.m != null ? ((c.m - o) / o) * 100 : null; moveMemo.set(c, v); }
    return v;
  };
  // TCGplayer price a given number of days ago (the last change on or before that day)
  const priceAt = (c, a) => { if (!c || a <= 0 || !c.h.length) return c?.m ?? null; let v = null; for (const [ago, p] of c.h) if (ago >= a) v = p; return v ?? c.h[0][1] ?? c.m; };
  // one item's A$ value each, a given number of days ago. A card valued on its eBay sales uses the sales up to then
  const unitAt = (o, a) => {
    const now = ownVal(o); if (!a) return now.a;
    if (now.was) { const s = now.was(a); return s == null ? now.a : s * fx; }
    if (!now.src.startsWith('TCGplayer')) return now.a;
    const p = priceAt(card(o.card), a); return p == null ? now.a : p * fx;
  };
  // total collection value (A$) for each of the last `days` days, oldest first
  const series = days => {
    const live = owned.filter(o => o.status !== 'sold').map(o => ({ o, now: ownVal(o), c: card(o.card), q: Number(o.qty) || 1 })), out = [];
    for (let a = days; a >= 0; a--) {
      let n = 0;
      for (const { now, c, q } of live) {
        let u = now.a;
        if (a && now.was) { const s = now.was(a); if (s != null) u = s * fx; }
        else if (a && now.src.startsWith('TCGplayer')) { const p = priceAt(c, a); if (p != null) u = p * fx; }
        n += (u || 0) * q;
      }
      out.push(n);
    }
    return out;
  };

  // Best price to compare against for a card (US$): what it sells for on eBay now (src/recent.js), else TCGplayer market
  const refPrice = c => {
    if (!c) return { usd: null, src: '', n: null };
    const e = comps[c.k];
    if (c.jp) return c.ms === 'cm' ? { usd: c.m, src: 'Cardmarket, Japanese', n: null }
      : c.ms === 'ebay' ? { usd: c.m, src: 'recent eBay sales, Japanese', n: e.count }
      : c.m != null ? { usd: c.m, src: 'English price as a guide', n: null } : { usd: null, src: '', n: null };
    if (c.p != null) return { usd: c.p, src: isEstimate(c) ? 'OneMate estimate' : 'OneMate price', n: c.pn || null };
    if (c.mixed && c.m != null) return { usd: c.m, src: 'TCGplayer market', n: null };
    // an eBay median 4× away from TCGplayer is nearly always a search catching another version: don't trust it
    const off = e && farOff(e.median, c.m);
    if (e && !e.none && e.median != null && e.count >= 3 && !off) return { usd: soldNow(e), src: 'recent eBay sales', n: e.count };
    if (c.m != null) return { usd: c.m, src: 'TCGplayer market', n: null };
    if (e && !e.none && e.median != null && !off) return { usd: soldNow(e), src: 'recent eBay sales', n: e.count };
    return { usd: null, src: '', n: null };
  };
  // How many sales an owned item's value rests on (null = not from sales)
  const valCount = o => {
    const v = ownVal(o); const c = card(o.card);
    if (!c) return null;
    if (v.key) return comps[v.key]?.count ?? null;
    if (v.gs) return v.gs;
    if (v.src === 'OneMate price') return v.n || null;
    if (v.src.startsWith('eBay')) return comps[c.k]?.count ?? null;
    if (v.src === 'your logged sales') return salesOf(c.k).filter(s => (s.grade || 'Raw') === 'Raw').length;
    return null;
  };
  const isFav = k => favs.some(f => f.card === k);
  // Watchlist cards whose price crossed an alert you set
  const alerts = useMemo(() => favs.map(f => {
    const c = card(f.card); const p = refPrice(c).usd; if (p == null) return null;
    const a = p * fx;
    if (f.below != null && a <= Number(f.below)) return { f, c, a, dir: 'below', at: Number(f.below) };
    if (f.above != null && a >= Number(f.above)) return { f, c, a, dir: 'above', at: Number(f.above) };
    return null;
  }).filter(Boolean), [favs, cat, comps, cards, fx]);

  const value = {
    setOmp, omp: !!omp, cat, catError, comps, withheld, held, coverage: () => coverage(owned.filter(o => o.status !== 'sold').map(o => ({ a: ownVal(o).a, held: !!(o.card && (held[o.card] || withheld.has(o.card))) }))), loadCatalog, cur, setCur, rate, currencies: available(fx, rates), whole: usd => showWhole(usd, cur, rate), rateLine: rateLine(cur, fx, rates), session, authReady, configured: !!supabase, busy, refresh, refreshSoft, loadError, loaded,
    guest, guestMax: GUEST_MAX, guestLeft: guest ? guestLeft(owned0) : null, guestWaiting, guestMoved,
    stale, offline, cachedAt, favs, favsReady, favLocal, isFav, alerts, refPrice, valCount,
    owned, sales, cards, watch, custom, card, fx, ownCount, watchOf, compOf, salesOf, toUsd, photoOf, ownPhoto, ownVal, money, aud, move, priceAt, unitAt, series, ...api,
  };
  Object.defineProperty(value, 'byNum', { get: getByNum, enumerable: true });
  Object.defineProperty(value, 'jpByNum', { get: getJpByNum, enumerable: true });
  value.jpOf = jpOf;
  value.jpMatch = jpMatch;
  Object.defineProperty(value, 'index', { get: getIndex, enumerable: true });
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

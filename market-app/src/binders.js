// Binders (26 Nov 2026): page-by-page views of cards, like a real 9-pocket binder.
// Saved to your account (supabase/2026-11-26-binders.sql); until that's run, kept on this device.
// A binder's cards come from:  a collection group  |  a whole set (missing cards shown faded)  |  cards you pick.
import { useCallback, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase, useData, newId } from './data';

// Matte cover colours, like real binder covers (same names as before, so saved binders keep their colour)
// Covers are themes now (8 Dec 2026, src/leather.js); `color` keeps the theme id (old colour names still work).
import { THEMES, themeOf, lookOf, styleOf, coverPocket, coverSub } from './binderstyle';
import { ownPrice } from './collectionInsights';
import { priceOf } from './shown';
export { THEMES, themeOf, lookOf, styleOf, coverPocket, coverSub };
export const COLORS = THEMES.map(t => [t.id, t.base]);
export const colorOf = name => themeOf(name).base;
export const GRIDS = { '2x2': [2, 2], '3x3': [3, 3], '4x3': [4, 3] };   // [columns, rows]
// Pro (14 Dec 2026), only while Pro is switched on: free accounts keep FREE_BINDERS binders and the 3x3 page.
// Nothing already made is taken away: a free account with more binders, or a 2x2 / 4x3 binder, keeps them.
// 18 Dec 2026 (Lee): 1 binder for free accounts (was 3).
export const FREE_BINDERS = 1;
export const PRO_GRIDS = ['2x2', '4x3'];
// Kept inside source too (no new column): source.pages = { pageIndex: 'divider name' },
// source.tags = { pocketKey: { tag: 'trade' | 'sale' | 'hold', ask: A$ } }
export const pageTitles = b => (b?.source?.pages && typeof b.source.pages === 'object' ? b.source.pages : {});
export const tagsOf = b => (b?.source?.tags && typeof b.source.tags === 'object' ? b.source.tags : {});
export const tagKey = p => (p ? p.copyOf || p.key : null);
// 15 Dec 2026 (src/binderstyle.js): source.style = the look in layers, source.coverCard = the card in the cover's
// window, source.sub = the line under the name. All optional; a binder without them looks as it always did.
// the ribbon on a sleeve: "TRADE", "SALE A$85", "HOLD" (short, so it fits a 12-pocket page on a phone)
export function badgeOf(t) {
  if (!t || !t.tag) return null;
  if (t.tag === 'trade') return { text: 'TRADE', tone: 'trade' };
  if (t.tag === 'hold') return { text: 'HOLD', tone: 'hold' };
  const ask = Number(t.ask);
  return { text: ask ? `SALE ${'A$' + ask.toLocaleString('en-AU', { minimumFractionDigits: ask % 1 ? 2 : 0, maximumFractionDigits: 2 })}` : 'FOR SALE', tone: 'sale' };
}

// "Copies" (stack in one pocket / one pocket each) is kept inside source, so it needs no new column
const fromRow = r => ({ id: r.id, name: r.name, color: r.color, grid: r.grid, source: r.source || { kind: 'pick' }, sort: r.sort, slots: r.slots || [], showPrices: r.show_prices !== false, stack: !!(r.source && r.source.stack), position: r.position || 0 });
const toRow = b => ({ id: b.id, name: b.name, color: b.color, grid: b.grid, source: { ...(b.source || { kind: 'pick' }), stack: b.stack === true }, sort: b.sort, slots: b.slots, show_prices: b.showPrices, position: b.position || 0, updated_at: new Date().toISOString() });
const missingTable = e => e && (e.code === '42P01' || e.code === 'PGRST205' || /could not find the table|does not exist/i.test(e.message || ''));

// shared between screens
let cache = { uid: null, list: [], local: false, ready: false };
const subs = new Set();
const publish = next => { cache = { ...cache, ...next }; subs.forEach(f => f(cache)); };
const localKey = uid => 'binders:' + (uid || 'guest');
async function load(uid) {
  publish({ uid, ready: cache.uid === uid && cache.ready });
  if (supabase && uid) {
    const r = await supabase.from('binders').select('*').order('position').order('created_at');
    if (!r.error) {
      let list = r.data.map(fromRow);
      // binders made on this phone before the account table existed: move them to the account once
      try {
        const raw = await AsyncStorage.getItem(localKey(uid));
        const old = raw ? JSON.parse(raw) : [];
        const have = new Set(list.map(x => x.id));
        const move = old.filter(x => x && x.id && !have.has(x.id)).map((x, i) => ({ ...x, position: list.length + i }));
        if (move.length) {
          const up = await supabase.from('binders').upsert(move.map(toRow));
          if (up.error) throw up.error;
          list = [...list, ...move];
        }
        if (raw) await AsyncStorage.removeItem(localKey(uid));
      } catch (e) { /* keep the phone copy and try again next time */ }
      publish({ list, local: false, ready: true }); return;
    }
    if (!missingTable(r.error)) { publish({ ready: true, error: r.error.message }); return; }
  }
  const raw = await AsyncStorage.getItem(localKey(uid));
  publish({ list: raw ? JSON.parse(raw) : [], local: true, ready: true });
}
async function persist(list) {
  publish({ list });
  if (cache.local) await AsyncStorage.setItem(localKey(cache.uid), JSON.stringify(list));
}

export function useBinders() {
  const d = useData();
  const uid = d.session?.user?.id || null;
  const [c, setC] = useState(cache);
  useEffect(() => { subs.add(setC); setC(cache); return () => { subs.delete(setC); }; }, []);
  useEffect(() => { if (cache.uid !== uid || !cache.ready) load(uid); }, [uid]);
  const save = useCallback(async b => {
    const list = cache.list.some(x => x.id === b.id) ? cache.list.map(x => (x.id === b.id ? b : x)) : [...cache.list, b];
    await persist(list);
    if (!cache.local) { const r = await supabase.from('binders').upsert(toRow(b)); if (r.error) throw new Error(r.error.message); }
    return b;
  }, []);
  // Merge a change into the latest copy, so quick taps never undo each other
  const update = useCallback(async (id, patch) => {
    const cur = cache.list.find(x => x.id === id);
    if (!cur) return null;
    return save({ ...cur, ...(typeof patch === 'function' ? patch(cur) : patch) });
  }, [save]);
  const remove = useCallback(async id => {
    const gone = cache.list.find(x => x.id === id);
    await persist(cache.list.filter(x => x.id !== id));
    if (!cache.local) { const r = await supabase.from('binders').delete().eq('id', id); if (r.error) throw new Error(r.error.message); }
    return gone;
  }, []);
  // Put one binder first in the list
  const moveTop = useCallback(async id => {
    const me = cache.list.find(x => x.id === id);
    if (!me) return;
    const list = [me, ...cache.list.filter(x => x.id !== id)].map((x, i) => ({ ...x, position: i }));
    await persist(list);
    if (!cache.local) { const r = await supabase.from('binders').upsert(list.map(toRow)); if (r.error) throw new Error(r.error.message); }
  }, []);
  const create = useCallback(async (init = {}) => save({ id: newId(), name: 'My binder', color: 'noir', grid: '3x3', source: { kind: 'pick' }, sort: 'number', slots: [], showPrices: true, stack: false, position: cache.list.length, ...init }), [save]);
  return { binders: c.list, ready: c.ready, local: c.local, error: c.error, save, update, remove, create, moveTop, reload: () => load(uid) };
}

const numCmp = (a, b) => String(a || '').localeCompare(String(b || ''), undefined, { numeric: true });

// What's in the binder, in order. Each pocket: { key, own (owned row) | card (catalogue card, missing), have } or null (empty)
// Cards taken out of a group or set binder are remembered in its slots as "x:<key>"
export const hiddenOf = b => (b?.slots || []).filter(k => typeof k === 'string' && k.startsWith('x:'));
const isHidden = k => typeof k === 'string' && k.startsWith('x:');

// Slots after taking one card out: a picked binder just closes the gap; a group or set binder remembers it
export function slotsWithout(b, key) {
  const slots = (b.slots || []).filter(k => k !== key && k !== 'x:' + key);
  return (b.source?.kind || 'pick') === 'pick' ? slots : [...slots, 'x:' + key];
}

export function binderPockets(d, b, opts) {
  const out = pocketsInOrder(d, b);
  // raw: one entry per collection row (qty as it is), for lists like Trade
  if (opts && opts.raw) return out;
  // 16 Dec 2026: a set binder has one pocket per card whatever you own of it (three copies used to take three pockets,
  // so a 154-card set read "42 of 156"); the pocket shows the count
  if ((b.source && b.source.kind) === 'set') return out;
  return opts && opts.stack ? stackCopies(out) : spreadCopies(out);
}
// One pocket per copy: a row with qty 3 fills three pockets in a row. The extra pockets are copies
// (copyOf = the real key) and each pocket counts qty 1, so the binder's value isn't counted twice.
export function spreadCopies(list) {
  const out = [];
  for (const e of list) {
    const n = e && e.own ? Math.max(1, Math.floor(Number(e.own.qty) || 1)) : 1;
    if (n < 2) { out.push(e); continue; }
    const one = { ...e.own, qty: 1 };
    out.push({ ...e, own: one, copies: n });
    for (let i = 1; i < n; i++) out.push({ ...e, own: one, key: e.key + '#' + i, copyOf: e.key, copies: n });
  }
  return out;
}

// Copies of the same card (same condition and language) kept as separate collection rows share one pocket,
// like a stack in a real binder sleeve: the first one's place, the total count, every row's key in keys.
export function stackCopies(list) {
  const first = new Map(), out = [];
  for (const e of list) {
    const k = e && e.own && e.own.card ? `${e.own.card}|${e.own.cond || 'Raw'}|${e.own.lang || 'EN'}` : null;
    if (!k) { out.push(e); continue; }
    const f = first.get(k);
    if (!f) { const m = { ...e, keys: [e.key], rows: [e.own] }; first.set(k, m); out.push(m); continue; }
    f.keys.push(e.key); f.rows.push(e.own);
    f.own = { ...f.own, qty: (Number(f.own.qty) || 1) + (Number(e.own.qty) || 1) };
  }
  while (out.length && out[out.length - 1] == null) out.pop();
  return out;
}

// A card you don't own yet, at today's price in A$: the same sum for master-set binders and one-per-number binders
// (the catalogue's US$ market price times the day's rate; 0 when the catalogue has no price for it).
export const missingPrice = (x, d) => (Number(priceOf(x)) || 0) * (d.cat?.meta?.fx || 1.5);
function pocketsInOrder(d, b) {
  const hidden = new Set(hiddenOf(b).map(k => k.slice(2)));
  const ready = d.ownedReady !== false && (d.owned || []).length > 0;      // never blank a binder while the collection is still loading
  const live = (d.owned || []).filter(o => o.status !== 'sold');
  // est: a graded card with no sales at its grade yet is shown at the raw card's price, and says so
  const ownEntry = o => { const card = o.card ? d.card(o.card) : null; const v = d.ownVal ? d.ownVal(o) : null; return { key: 'o:' + o.id, own: o, card, num: o.num || card?.num || '', price: d.unitAt(o, 0), added: o.added || '', have: true, ...(v && v.rawFor ? { est: 'raw' } : null) }; };
  // every row you own of one card, in one pocket (set binders): the dearest copy shows, the count and value are all of them
  const q = r => Math.max(1, Number(r.qty) || 1);
  const setEntry = rows => {
    if (rows.length === 1) return ownEntry(rows[0]);
    const es = rows.map(ownEntry).sort((x, y) => (y.price || 0) - (x.price || 0));
    const tq = rows.reduce((t, r) => t + q(r), 0), tv = es.reduce((t, e) => t + (e.price || 0) * q(e.own), 0);
    return { ...es[0], own: { ...es[0].own, qty: tq }, price: tq ? tv / tq : es[0].price, rows: es.map(e => e.own), keys: es.map(e => e.key), est: es.some(e => e.est) ? 'raw' : undefined };
  };
  let list = [];
  const src = b.source || { kind: 'pick' };
  if (src.kind === 'group') list = live.filter(o => (o.group || 'Other') === src.group).map(ownEntry);
  else if (src.kind === 'set') {
    const cards = (d.cat?.list || []).filter(x => x.g === src.set && x.t === 'card');
    const mine = new Map();
    for (const o of live) if (o.card) (mine.get(o.card) || mine.set(o.card, []).get(o.card)).push(o);
    if (src.master) list = cards.map(x => (mine.has(x.k) ? setEntry(mine.get(x.k)) : { key: 'k:' + x.k, card: x, num: x.num, price: missingPrice(x, d), have: false }));
    else {
      // one pocket per card number from the set itself (owned version if you have one, else the cheapest)
      // 15 Dec 2026: the cheapest version that has a price (a version priced 0 used to win, so the card showed as free)
      const code = d.cat?.byId[src.set]?.code || '';
      const pre = code.split(/[-\s]/).filter(p => /^[A-Z]+\d+$/.test(p)).map(p => p + '-');
      const own = pre.length ? cards.filter(x => pre.some(p => x.num.startsWith(p))) : cards;
      const byNum = new Map();
      for (const x of own.length ? own : cards) (byNum.get(x.num) || byNum.set(x.num, []).get(x.num)).push(x);
      for (const [num, vs] of byNum) {
        const got = vs.find(x => mine.has(x.k));
        if (got) list.push(setEntry(mine.get(got.k)));
        else { const x = vs.filter(v => Number(priceOf(v)) > 0).sort((p, q) => priceOf(p) - priceOf(q))[0] || vs[0]; list.push({ key: 'k:' + x.k, card: x, num, price: missingPrice(x, d), have: false }); }
      }
    }
  }
  // cards added with + to a group binder live only in its slots: keep them whatever the order
  if (src.kind === 'group') {
    const inList = new Set(list.map(e => e.key));
    for (const k of b.slots || []) {
      if (typeof k !== 'string' || !k.startsWith('o:') || inList.has(k)) continue;
      const o = live.find(x => 'o:' + x.id === k);
      if (o) { list.push(ownEntry(o)); inList.add(k); }
    }
  }
  list = list.filter(e => !(e.keys || [e.key]).some(k => hidden.has(k)));
  if (src.kind === 'pick' || b.sort === 'custom') {
    // custom order: the saved slots first (null = empty pocket), then anything new at the end
    const byKey = new Map(list.map(e => [e.key, e]));
    const out = [];
    for (const k of b.slots || []) {
      if (k == null) { out.push(null); continue; }
      if (isHidden(k) || hidden.has(k)) continue;
      let e = byKey.get(k);
      if (!e && k.startsWith('o:')) { const o = live.find(x => 'o:' + x.id === k); if (o) e = ownEntry(o); }
      if (e) { out.push(e); byKey.delete(k); }
      // 16 Dec 2026: a card that has been sold or deleted leaves its pocket empty, like taking it out of a real binder
      // (the cards after it used to slide up, off their pages and away from their page names)
      else if (k.startsWith('o:') && ready) out.push(null);
    }
    if (src.kind !== 'pick') for (const e of byKey.values()) out.push(e);
    while (out.length && out[out.length - 1] == null) out.pop();
    return out;
  }
  const by = { number: (p, q) => numCmp(p.num, q.num), price: (p, q) => (q.price || 0) - (p.price || 0), added: (p, q) => String(q.added).localeCompare(String(p.added)) }[b.sort] || ((p, q) => numCmp(p.num, q.num));
  return list.sort(by);
}

// value = A$ of the cards you have; paid / paidValue = what you paid and what those same cards are worth now
// (only cards with a paid price, so cards without one don't count as profit); week = A$ change over 7 days
// (cards priced from TCGplayer only: eBay and Japanese prices have no history yet); mover = the card that moved most.
export function binderStats(pockets, d) {
  const filled = pockets.filter(Boolean);
  const have = filled.filter(p => p.have);
  const qty = p => Number(p.own?.qty) || 1;
  const value = have.reduce((s, p) => s + (p.price || 0) * qty(p), 0);
  const missing = filled.filter(p => !p.have);
  const missingCost = missing.reduce((s, p) => s + (p.price || 0), 0), unpriced = missing.filter(p => !p.price).length;
  let paid = 0, paidValue = 0, paidCount = 0, week = 0, weekBase = 0, mover = null;
  for (const p of have) {
    const o = p.own; if (!o) continue;
    const rows = p.rows || [o];                 // a stacked pocket holds several rows
    for (const r of rows) {
      if (r.paid != null && r.paid !== '' && !isNaN(Number(r.paid))) {
        const q = Number(r.qty) || 1;
        // the one rule for profit (collectionInsights.js): a copy with only a stand-in price is left out
        const now = d && d.ownVal ? ownPrice(d.ownVal(r)) : p.est ? null : p.price || 0;
        if (now == null) continue;
        paid += Number(r.paid) * q; paidValue += now * q; paidCount += 1;
      }
    }
    if (d && d.unitAt) {
      const then = d.unitAt(o, 7), now = p.price || 0;
      if (then && now && then !== now) {
        week += (now - then) * qty(p); weekBase += then * qty(p);
        const pct = (now - then) / then;
        if (!mover || Math.abs(pct) > Math.abs(mover.pct)) mover = { p, pct, by: now - then };
      } else if (then) weekBase += then * qty(p);
    }
  }
  return { total: filled.length, have: have.length, value, missingCost, unpriced, missingKeys: missing.map(p => p.card?.k).filter(Boolean),
    paid, paidValue, paidCount, gain: paidValue - paid, week, weekPct: weekBase ? (week / weekBase) * 100 : null, mover };
}

// Pages as a whole (Pro): the pocket keys in order, cut into pages of `per`, then put back together.
// move: page a goes to position z. insert: a blank page goes in before page i. Titles follow their page.
export function pagesMove(keys, per, titles, a, z) {
  const pages = cut(keys, per);
  while (pages.length <= Math.max(a, z)) pages.push(Array(per).fill(null));
  const [pg] = pages.splice(a, 1); pages.splice(z, 0, pg);
  const order = Array.from({ length: pages.length }, (_, i) => i); const [o] = order.splice(a, 1); order.splice(z, 0, o);
  const t = {}; order.forEach((from, to) => { if (titles[from]) t[to] = titles[from]; });
  return { keys: trim(pages.flat()), titles: t };
}
export function pagesInsert(keys, per, titles, i) {
  const pages = cut(keys, per);
  pages.splice(i, 0, Array(per).fill(null));
  const t = {}; Object.entries(titles).forEach(([k, v]) => { const n = Number(k); if (v) t[n >= i ? n + 1 : n] = v; });
  return { keys: pages.flat(), titles: t };
}
// take an empty page out (only if every pocket on it is empty)
export function pagesDrop(keys, per, titles, i) {
  const pages = cut(keys, per);
  if (!pages[i] || pages[i].some(Boolean)) return null;
  pages.splice(i, 1);
  const t = {}; Object.entries(titles).forEach(([k, v]) => { const n = Number(k); if (n !== i && v) t[n > i ? n - 1 : n] = v; });
  return { keys: trim(pages.flat()), titles: t };
}
function cut(keys, per) { const out = []; for (let i = 0; i < keys.length; i += per) { const pg = keys.slice(i, i + per); while (pg.length < per) pg.push(null); out.push(pg); } return out; }
function trim(a) { const x = [...a]; while (x.length && x[x.length - 1] == null) x.pop(); return x; }

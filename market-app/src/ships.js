// Ships (28 Dec 2026, testers only): trading laid out like a card show. Each trader is a ship; the binders and groups on
// their trade list are its trunks. Database side: supabase/2026-12-28c-ships.sql.
//   Market › Trades has the harbour (src/harbour.jsx) → app/ship/[id].jsx is one ship → tap a trunk to open it →
//   pick cards from any trunk → the offer sheet (src/offersheet.jsx) puts both sides next to each other.
// Everyone else keeps the plain trade list at /t/[id]; a ship never shows more than that list does, plus binder names
// and covers.
import { useEffect, useState } from 'react';
import { supabase } from './data';

export const SHIPS_SQL = 'supabase/2026-12-28c-ships.sql';
const missing = e => e && (e.code === 'PGRST202' || e.code === 'PGRST204' || e.code === '42883' || e.code === '42703' || /could not find|does not exist|schema cache/i.test(e.message || ''));
const call = async (fn, args) => {
  if (!supabase) throw new Error('Not available in this build.');
  const r = await supabase.rpc(fn, args);
  if (r.error) { const e = new Error(missing(r.error) ? `Needs one database step first: run ${SHIPS_SQL}` : r.error.message); e.missing = missing(r.error); throw e; }
  return r.data;
};

export const LOOKS = [['navy', 'Navy'], ['canvas', 'Canvas'], ['black', 'Black'], ['crimson', 'Crimson']];
// what a ship is called: its own name, else the trader's
export const shipName = x => (x?.ship || (!x?.name || x.name === 'A OneMate collector' ? 'Unnamed ship' : `${x.name}${/s$/i.test(x.name) ? '’' : '’s'} ship`));

export const loadHarbour = keys => call('harbour', { keys: (keys || []).slice(0, 6000) });
export const setFigurehead = id => call('set_figurehead', { oid: id || null });
export const saveShip = (name, look, order) => call('save_ship', { p_name: name || null, p_look: look || null, p_order: order || [] });
// want / give: [{ id, qty }]. cash = you add it; cashWant = they add it. counter = the request this answers.
export const sendOffer = ({ lid, want, give, msg, cash, cashWant, counter }) => call('send_offer', { lid: lid || null, want, give: give || [], msg: msg || null,
  p_cash: cash || null, p_cash_want: cashWant || null, p_counter: counter || null });
export const answerOffer = (r, status, reply) => call('answer_offer', { rid: r.id, p_status: status, p_reply: reply || null, p_seen: r.updated_at });

// a ship stays in hand for a minute, so opening a trunk doesn't ask again
const held = new Map();
export async function getShip(id, fresh) {
  const h = held.get(id);
  if (!fresh && h && Date.now() - h.at < 60000) return h.ship;
  const ship = await call('get_ship', { lid: id });
  held.set(id, { ship, at: Date.now() });
  return ship;
}
export const forgetShips = () => held.clear();

// ---------- what you've picked, per ship (kept while you go from trunk to trunk) ----------
const picks = new Map(), subs = new Set();       // ship id -> Map(card id -> qty)
const tell = () => subs.forEach(f => f({}));
export function setPick(ship, id, qty) {
  const m = new Map(picks.get(ship) || []);
  if (qty > 0) m.set(id, qty); else m.delete(id);
  picks.set(ship, m); tell();
}
export function clearPicks(ship) { picks.delete(ship); tell(); }
const NONE = new Map();
export function usePicks(ship) {
  const [, bump] = useState({});
  useEffect(() => { subs.add(bump); return () => { subs.delete(bump); }; }, []);
  return picks.get(ship) || NONE;
}

// ---------- sums ----------
// one card's worth in A$: graded cards at their grade, like in a collection. null = no price
export const worth = (d, x) => { const v = x && x.card ? d.ownVal({ card: x.card, cond: x.cond, lang: x.lang }).a : null; return v == null || isNaN(v) ? null : v; };
// { value, n, unpriced } for a side; qtyOf(x) = how many of it
export function side(d, items, qtyOf = x => Number(x.qty) || 1) {
  let value = 0, n = 0, unpriced = 0;
  for (const x of items || []) { const q = qtyOf(x), v = worth(d, x); n += q; if (v == null) unpriced += q; else value += v * q; }
  return { value, n, unpriced };
}
// cash that would make it even, to the nearest dollar: { cash } you add, { cashWant } they add, or null (within A$1,
// or a card has no price so nobody can say)
export function evenUp(get, give) {
  if (get.unpriced || give.unpriced) return null;
  const diff = Math.round(get.value - give.value);
  return Math.abs(diff) < 1 ? null : diff > 0 ? { cash: diff } : { cashWant: -diff };
}

// a trunk's cards in the order its binder keeps them
export function trunkCards(d, t) {
  const xs = (t?.cards || []).map(x => ({ x, v: worth(d, x), num: String(x.num || (x.card && d.card(x.card)?.num) || '') }));
  const byNum = (a, b) => a.num.localeCompare(b.num, undefined, { numeric: true });
  if (t && (t.sort === 'price' || !t.sort)) xs.sort((a, b) => (b.v || 0) - (a.v || 0) || byNum(a, b));
  else if (t && t.sort === 'number') xs.sort(byNum);
  return xs;
}
// how many cards in it you're after
export const wantedIn = (t, keys) => { const s = keys instanceof Set ? keys : new Set(keys || []); return (t?.cards || []).filter(x => s.has(x.card)).length; };
// move a trunk one place: the new order of ids
export function moved(ids, id, by) {
  const i = ids.indexOf(id), j = i + by;
  if (i < 0 || j < 0 || j >= ids.length) return ids;
  const out = [...ids]; out.splice(i, 1); out.splice(j, 0, id);
  return out;
}

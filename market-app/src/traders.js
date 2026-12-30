// Find traders + trade requests (2 Dec 2026). Database side: supabase/2026-12-02-traders.sql.
// People switch on "Show my trade list in search" (off by default) and pick a place + state. Anyone can then find
// who has a card up for trade, browse lists, and (signed in) send a trade request: cards from their list, a message
// and optional cash. The other person accepts or declines with a reply. No emails or contact details are shared.
import { useEffect, useState } from 'react';
import { supabase } from './data';
import { needs } from './setup';

export const STATES = ['VIC', 'NSW', 'QLD', 'SA', 'WA', 'TAS', 'ACT', 'NT', 'NZ'];
const needsTraders = () => needs('2026-12-02-traders.sql', 'Find traders');
const SAFETY = 'Report and block isn’t switched on yet. Email hello@onemate.au and we’ll help.';
const missing = e => e && (e.code === 'PGRST202' || e.code === 'PGRST205' || e.code === '42P01' || e.code === '42883' || /could not find|does not exist|schema cache/i.test(e.message || ''));
const call = async (fn, args) => {
  if (!supabase) throw new Error('Not available in this build.');
  const r = await supabase.rpc(fn, args);
  if (r.error) throw new Error(missing(r.error) ? (/report_trader|block/.test(fn) ? SAFETY : needsTraders()) : r.error.message);
  return r.data;
};
export const placeText = x => [x?.place, x?.state].filter(Boolean).join(', ');

// people with these cards up for trade: [{ id, name, place, state, cards: [{ id, card, name, qty, cond, lang, num }] }]
export async function tradersFor(keys, nums = []) {
  try { return (await call('traders_for', { keys, nums })) || []; } catch { return []; }
}
export const findTraders = st => call('find_traders', { st: st || null }).then(x => x || []);
export const askTrade = (lid, items, msg, cash) => call('ask_trade', { lid, items, msg: msg || null, cash: cash || null });
export const answerTrade = (rid, status, reply) => call('answer_trade', { rid, new_status: status, reply: reply || null });
export const cancelTrade = rid => call('cancel_trade', { rid });
export const myTrades = () => call('my_trades', {}).then(x => x || { got: [], sent: [] });
// report (with a reason) and block, or just block: { lid } or { rid }. supabase/2026-12-15c-trade-safety.sql
export const reportTrader = (target, reason, note) => call('report_trader', { lid: target.lid || null, rid: target.rid || null, reason: reason || null, note: note || null }).then(blocksChanged);
// 28 Dec 2026: the pages underneath stay open while you block someone, so they have to be told: goes up by one after
// every block or unblock, and each page that shows other people's cards loads again (blocked people drop off straight away)
let blockN = 0;
const blockSubs = new Set();
function blocksChanged(x) { blockN++; traded = null; blockSubs.forEach(f => f(blockN)); return x; }
export function useBlocks() {
  const [n, setN] = useState(blockN);
  useEffect(() => { setN(blockN); blockSubs.add(setN); return () => { blockSubs.delete(setN); }; }, []);
  return n;
}
export async function myBlocks() { try { return (await call('my_blocks', {})) || []; } catch { return []; } }
export const unblockTrader = bid => call('unblock_trader', { bid }).then(blocksChanged);
export async function tradePlace(lid) { try { return await call('trade_place', { lid }); } catch { return null; } }

// every card key / number up for trade by others (Search filter), cached for 5 minutes
let traded = null, tradedAt = 0, tradedP = null;
export function loadTraded() {
  if (traded && Date.now() - tradedAt < 300000) return Promise.resolve(traded);
  if (tradedP) return tradedP;
  tradedP = call('traded_cards', {}).then(rows => {
    const keys = new Map(), nums = new Map();
    for (const r of rows || []) { if (r.k) keys.set(r.k, (keys.get(r.k) || 0) + r.people); if (r.num) nums.set(r.num, (nums.get(r.num) || 0) + r.people); }
    traded = { keys, nums }; tradedAt = Date.now(); return traded;
  }, () => (traded = { keys: new Map(), nums: new Map(), off: true })).finally(() => { tradedP = null; });
  return tradedP;
}
export function useTraded(on) {
  const [t, setT] = useState(traded);
  useEffect(() => { if (on) loadTraded().then(setT); }, [on]);
  return t;
}

// Trade list + QR (30 Nov 2026): one public, read-only list of the cards you're happy to trade, behind an
// unguessable link that's shown as a QR code. Database side: supabase/2026-11-30-trade-list.sql.
// What's on it: the collection groups and binders you switch on, minus cards you hide. Off until you turn it on.
import { useCallback, useEffect, useState } from 'react';
import { supabase, useData } from './data';
import { siteBase } from './ocr';
import { getRandomValues } from 'expo-crypto';

export const tradeUrl = id => siteBase() + 't/' + id;
const missingTable = e => e && (e.code === '42P01' || e.code === 'PGRST205' || e.code === 'PGRST202' || /could not find|does not exist|schema cache/i.test(e.message || ''));

// 12 random letters/numbers (what the database accepts as a link id)
export function newLinkId() {
  const abc = 'abcdefghijklmnopqrstuvwxyz0123456789', out = [];
  const r = new Uint8Array(12);
  getRandomValues(r);   // expo-crypto: the browser's crypto on the website, the phone's in the app
  for (const b of r) out.push(abc[b % 36]);
  return out.join('');
}

// listed / place / state: from supabase/2026-12-02-traders.sql (has = those columns exist)
const fromRow = r => (r ? { id: r.id, name: r.name || '', live: !!r.live, groups: r.groups || [], binders: r.binders || [], hidden: r.hidden || [],
  listed: !!r.listed, place: r.place || '', state: r.state || '', ship: r.ship_name || '', has: 'listed' in r } : null);

// shared between screens
let cache = { uid: null, status: 'idle', row: null };
const subs = new Set();
const publish = next => { cache = { ...cache, ...next }; subs.forEach(f => f(cache)); };

async function load(uid) {
  if (!supabase || !uid) { publish({ uid, status: 'signedout', row: null }); return; }
  publish({ uid, status: cache.uid === uid && cache.row ? 'ok' : 'loading' });
  const r = await supabase.from('trade_lists').select('*').maybeSingle();
  if (cache.uid !== uid) return;
  if (r.error) publish({ status: missingTable(r.error) ? 'missing' : 'error', error: r.error.message });
  else publish({ status: 'ok', row: fromRow(r.data) });
}

export function useTradeList() {
  const d = useData();
  const uid = d.session?.user?.id || null;
  const [c, setC] = useState(cache);
  useEffect(() => { subs.add(setC); setC(cache); return () => { subs.delete(setC); }; }, []);
  useEffect(() => { if (cache.uid !== uid || cache.status === 'idle') load(uid); }, [uid]);
  // change some fields (creates the row the first time); the screen updates straight away
  const save = useCallback(async patch => {
    const before = cache.row;
    const next = { ...(before || { id: null, name: '', live: false, groups: [], binders: [], hidden: [] }), ...patch };
    publish({ row: next });
    const body = { name: next.name || null, live: next.live, groups: next.groups, binders: next.binders, hidden: next.hidden, updated_at: new Date().toISOString() };
    if (patch.id) body.id = patch.id;
    if (next.has || 'listed' in patch) Object.assign(body, { listed: !!next.listed, place: (next.place || '').trim() || null, state: next.state || null });
    const r = before
      ? await supabase.from('trade_lists').update(body).eq('user_id', uid).select('*').single()
      : await supabase.from('trade_lists').insert(body).select('*').single();
    if (r.error) { publish({ row: before }); throw new Error(missingTable(r.error) || /listed|place|state/.test(r.error.message || '') && /column/i.test(r.error.message || '') ? ('listed' in patch ? 'Needs one database step first: run supabase/2026-12-02-traders.sql' : 'Needs one database step first: run supabase/2026-11-30-trade-list.sql') : r.error.message); }
    publish({ row: fromRow(r.data) });
    return fromRow(r.data);
  }, [uid]);
  return { status: uid && c.uid === uid ? c.status : uid ? 'loading' : 'signedout', row: c.uid === uid ? c.row : null, error: c.error, save, reload: () => load(uid) };
}

// the same choice the database makes, worked out on the phone (for counts on the settings screen)
export function onList(d, row, binders) {
  if (!row) return [];
  const groups = new Set(row.groups), pick = new Set(), hidden = new Set(row.hidden);
  for (const b of binders || []) {
    if (!row.binders.includes(b.id)) continue;
    if (b.source?.kind === 'group') groups.add(b.source.group);
    if (b.source?.kind === 'group' || b.source?.kind === 'pick') for (const s of b.slots || []) if (typeof s === 'string' && s.startsWith('o:')) pick.add(s.slice(2));
  }
  return d.owned.filter(o => o.status !== 'sold' && !hidden.has(o.id) && (groups.has(o.group || 'Other') || pick.has(o.id)));
}

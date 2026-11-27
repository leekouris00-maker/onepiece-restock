// Trade history (28 Nov 2026): every trade done in the collection is kept, so it can be undone later.
// Saved to your account (supabase/2026-11-28-trades-undo.sql); until that's run, kept on this device.
import { useCallback, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase, useData, newId } from './data';

const missingTable = e => e && (e.code === '42P01' || e.code === 'PGRST205' || /could not find the table|does not exist/i.test(e.message || ''));
const localKey = uid => 'trades:' + (uid || 'guest');
const KEEP = 200;

let cache = { uid: null, list: [], local: false, ready: false };
const subs = new Set();
const publish = next => { cache = { ...cache, ...next }; subs.forEach(f => f(cache)); };
const byNewest = (a, b) => String(b.at).localeCompare(String(a.at));

async function load(uid) {
  publish({ uid, ready: cache.uid === uid && cache.ready });
  if (supabase && uid) {
    const r = await supabase.from('trades').select('*').order('created_at', { ascending: false }).limit(KEEP);
    if (!r.error) {
      let list = r.data.map(x => ({ ...x.data, id: x.id }));
      // trades kept on this phone before the account table existed: move them to the account once
      try {
        const raw = await AsyncStorage.getItem(localKey(uid));
        const old = raw ? JSON.parse(raw) : [];
        const have = new Set(list.map(x => x.id));
        const move = old.filter(x => x && x.id && !have.has(x.id));
        if (move.length) {
          const up = await supabase.from('trades').upsert(move.map(t => ({ id: t.id, data: t })));
          if (up.error) throw up.error;
          list = [...list, ...move].sort(byNewest);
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

async function put(t) {
  const list = [t, ...cache.list.filter(x => x.id !== t.id)].sort(byNewest).slice(0, KEEP);
  publish({ list });
  if (cache.local) await AsyncStorage.setItem(localKey(cache.uid), JSON.stringify(list));
  else { const r = await supabase.from('trades').upsert({ id: t.id, data: t }); if (r.error) throw new Error(r.error.message); }
  return t;
}

export function useTrades() {
  const d = useData();
  const uid = d.session?.user?.id || null;
  const [c, setC] = useState(cache);
  useEffect(() => { subs.add(setC); setC(cache); return () => { subs.delete(setC); }; }, []);
  useEffect(() => { if (uid && (cache.uid !== uid || !cache.ready)) load(uid); }, [uid]);
  const record = useCallback(t => put({ id: newId(), at: new Date().toISOString(), undone: null, ...t }), []);
  const mark = useCallback((id, patch) => { const cur = cache.list.find(x => x.id === id); return cur ? put({ ...cur, ...patch }) : null; }, []);
  return { trades: c.list, ready: c.ready, local: c.local, record, mark };
}

// Undo a trade, now or weeks later: your cards come back, theirs go out.
// Works from what's in the collection now, so anything you've changed since is respected:
//  - a card you gave: one you still hold gets the count back; one that's gone is put back as it was
//  - a card you got: its count goes down by what came in (removed when it reaches 0); already gone = nothing to do
// Returns { back, out, missing, before, created } (before/created let the undo itself be undone).
export async function undoTrade(d, t) {
  const save = [], remove = [], created = [], touched = new Set();
  let back = 0, out = 0, missing = 0;
  const all = d.ownedNow ? d.ownedNow() : d.owned;
  const now = id => all.find(o => o.id === id);
  for (const l of t.give || []) {
    const cur = now(l.owned);
    if (cur && cur.status !== 'sold') { save.push({ ...cur, qty: (Number(cur.qty) || 1) + l.qty }); touched.add(cur.id); }
    else if (l.row) {
      // gone (or since sold): put it back as it was, under a new id if the old one is a sale record now
      const id = cur ? newId() : l.row.id;
      save.push({ ...l.row, id, qty: l.qty, status: 'owned', soldFor: null, soldAt: null });
      created.push(id);
    } else { missing++; continue; }
    back += l.qty;
  }
  for (const l of t.get || []) {
    const cur = now(l.owned);
    if (!cur || cur.status === 'sold') { missing++; continue; }   // already gone or sold: leave it
    touched.add(cur.id);
    const q = (Number(cur.qty) || 1) - l.qty;
    if (q > 0) save.push({ ...cur, qty: q }); else remove.push(cur.id);
    out += Math.min(l.qty, Number(cur.qty) || 1);
  }
  const before = all.filter(o => touched.has(o.id)).map(o => ({ ...o }));
  if (save.length) await d.saveMany(save);
  if (remove.length) await d.removeMany(remove);
  return { back, out, missing, before, created };
}

// Put things back after an undo (redo): remove what the undo created, restore what it changed
export async function revert(d, { before, created }) {
  if (created.length) await d.removeMany(created);
  if (before.length) await d.saveMany(before);
}

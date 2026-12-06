// Decks (2 Dec 2026): Collection → Decks. Decks you play, as decklists: name, cards [[number, count]] (leader
// included), a note. Saved to your account (supabase/2026-12-02-decks.sql); until that's run, kept on this device
// and moved to the account the first time the table is there (same as Binders).
import { useCallback, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase, useData, newId, gameOfId, isLead } from './data';
import { parseDeck } from './deckparse';

const fromRow = r => ({ id: r.id, name: r.name || 'My deck', cards: Array.isArray(r.cards) ? r.cards : [], note: r.note || '', position: r.position || 0, updated: r.updated_at || null });
const toRow = x => ({ id: x.id, name: x.name, cards: x.cards, note: x.note || null, position: x.position || 0, updated_at: new Date().toISOString() });
const missingTable = e => e && (e.code === '42P01' || e.code === 'PGRST205' || /could not find the table|does not exist/i.test(e.message || ''));

let cache = { uid: null, list: [], local: false, ready: false };
const subs = new Set();
const publish = next => { cache = { ...cache, ...next }; subs.forEach(f => f(cache)); };
const localKey = uid => 'decks:' + (uid || 'guest');

async function load(uid) {
  publish({ uid, ready: cache.uid === uid && cache.ready });
  if (supabase && uid) {
    const r = await supabase.from('decks').select('*').order('position').order('created_at');
    if (!r.error) {
      let list = r.data.map(fromRow);
      try {
        const raw = await AsyncStorage.getItem(localKey(uid));
        const old = raw ? JSON.parse(raw) : [];
        const have = new Set(list.map(x => x.id));
        const move = old.filter(x => x && x.id && !have.has(x.id)).map((x, i) => ({ ...x, position: list.length + i }));
        if (move.length) {
          const up = await supabase.from('decks').upsert(move.map(toRow));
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

export function useDecks() {
  const d = useData();
  const uid = d.session?.user?.id || null;
  const [c, setC] = useState(cache);
  useEffect(() => { subs.add(setC); setC(cache); return () => { subs.delete(setC); }; }, []);
  useEffect(() => { if (cache.uid !== uid || !cache.ready) load(uid); }, [uid]);
  const save = useCallback(async x => {
    const list = cache.list.some(y => y.id === x.id) ? cache.list.map(y => (y.id === x.id ? x : y)) : [...cache.list, x];
    await persist(list);
    if (!cache.local) { const r = await supabase.from('decks').upsert(toRow(x)); if (r.error) throw new Error(r.error.message); }
    return x;
  }, []);
  const remove = useCallback(async id => {
    const gone = cache.list.find(x => x.id === id);
    await persist(cache.list.filter(x => x.id !== id));
    if (!cache.local) { const r = await supabase.from('decks').delete().eq('id', id); if (r.error) throw new Error(r.error.message); }
    return gone;
  }, []);
  // decks belong to the game they were made in: Riftbound ones have ids starting 'rb-'
  const game = d.game;
  const create = useCallback(async (init = {}) => save({ id: (game === 'rb' ? 'rb-' : '') + newId(), name: 'My deck', cards: [], note: '', position: cache.list.length, ...init }), [save, game]);
  return { decks: c.list.filter(x => gameOfId(x.id) === game), ready: c.ready, local: c.local, error: c.error, save, remove, create, reload: () => load(uid) };
}

// pasted decklist text → [[number, count]]; the leader (rarity L in the price list) goes first
export function cardsFromText(text, byNum, names) {
  const rows = parseDeck(text, names).map(x => [x.num, x.n]);
  const isLeader = num => ((byNum && byNum.get(num)) || []).some(isLead);
  return [...rows.filter(([n]) => isLeader(n)), ...rows.filter(([n]) => !isLeader(n))];
}
export const deckCount = cards => cards.reduce((s, [, n]) => s + n, 0);

// Where the big price files are kept on the device (1 Jan 2027).
// Website: the browser's database (IndexedDB), not its small storage (localStorage). The small storage holds about
// 5 million characters for the whole site and the price files alone had reached 2.8 million; it is also where the
// sign-in is kept, so filling it up would have signed people out. Each save of a price file there also stopped the
// page for a moment (it is written while the page waits); the database is written in the background.
// Files saved before this date are moved over the first time they are read. A browser with no database (some private
// windows) keeps using the small storage, as before.
// iPhone app: AsyncStorage, unchanged (it has no such limit).
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

// "this file is saved": read by the page's first lines (build-web.sh), which ask for the price files before the app's
// code has arrived when the phone has none. Small storage, because those lines can't wait for the database.
export const MARK = 'big:';

// the database as three plain functions, or null when this browser has none
export function browserDb(idb = typeof indexedDB !== 'undefined' ? indexedDB : null, name = 'onemate-files') {
  if (!idb) return null;
  let opened = null;
  const open = () => opened || (opened = new Promise((ok, no) => {
    const r = idb.open(name, 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('files'); };
    r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); opened = null; }; ok(r.result); };
    r.onerror = () => { opened = null; no(r.error || new Error('no database')); };
    r.onblocked = () => { opened = null; no(new Error('database blocked')); };
  }));
  const run = (mode, fn) => open().then(db => new Promise((ok, no) => {
    const t = db.transaction('files', mode), q = fn(t.objectStore('files'));
    t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => no(t.error || q.error || new Error('not saved'));
  }));
  return { get: k => run('readonly', s => s.get(k)).then(v => (v == null ? null : v)), put: (k, v) => run('readwrite', s => s.put(v, k)), del: k => run('readwrite', s => s.delete(k)) };
}

// db: the database above (or null); small: AsyncStorage; mark: whether to leave the "saved" notes (website only)
export function makeBig({ db, small, mark }) {
  const note = (key, on) => (mark ? (on ? small.setItem(MARK + key, '1') : small.removeItem(MARK + key)).catch(() => {}) : Promise.resolve());
  async function get(key) {
    if (db) {
      try { const v = await db.get(key); if (v != null) return v; } catch { /* the database can't be read: the small storage below */ }
    }
    const old = await small.getItem(key).catch(() => null);
    if (old != null && db) {
      // saved before the move: into the database, and out of the small storage only once it is safely there
      db.put(key, old).then(() => small.removeItem(key)).then(() => note(key, true)).catch(() => {});
    }
    return old;
  }
  // true when the file was saved somewhere
  async function set(key, text) {
    if (db) {
      try {
        await db.put(key, text);
        await small.removeItem(key).catch(() => {});
        await note(key, true);
        return true;
      } catch { /* full, or no database in this window: try the small storage */ }
    }
    try { await small.setItem(key, text); await note(key, true); return true; }
    catch { await note(key, false); return false; }
  }
  async function remove(key) {
    if (db) await db.del(key).catch(() => {});
    await small.removeItem(key).catch(() => {});
    await note(key, false);
  }
  return { get, set, remove };
}

const web = Platform.OS === 'web';
const big = makeBig({ db: web ? browserDb() : null, small: AsyncStorage, mark: web });
export const getBig = big.get, setBig = big.set, removeBig = big.remove;

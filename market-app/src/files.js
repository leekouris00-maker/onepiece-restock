// Where the app's price files come from (30 Dec 2026). Two copies of the same files:
//   OWN     OneMate's Cloudflare storage, beside the card pictures (data_publish.py puts them there after each job)
//   GITHUB  the public repo, where the jobs save them
// GitHub limits how much one internet connection may download without signing in, and a card show is one connection.
// OWN also sends them smaller. It goes first as soon as it has worked once on this device; until then GitHub does, and
// OWN is tried quietly in the background. Whichever is second steps in when the first one fails.
import AsyncStorage from '@react-native-async-storage/async-storage';

export const GITHUB = 'https://raw.githubusercontent.com/leekouris00-maker/onepiece-restock/master/';
export const OWN = 'https://img.onemate.au/data/';
const KEY = 'files:own', FRESH = 86400;
let own = false, checked = null;

export const order = ownWorks => (ownWorks ? [OWN, GITHUB] : [GITHUB, OWN]);

// once per opening: does our own copy answer here? (a browser refuses it until Cloudflare is told to allow the website)
export function checkOwn(get = fetch) {
  if (!checked) {
    checked = (async () => {
      own = (await AsyncStorage.getItem(KEY).catch(() => null)) === '1';
      try {
        const r = await get(OWN + 'ready.json?h=' + Math.floor(Date.now() / 36e5));
        const at = r.ok ? (await r.json()).at : 0;
        own = Date.now() / 1000 - at < FRESH;             // the publishing job has stopped: old prices, so not from here
      } catch { own = false; }
      AsyncStorage.setItem(KEY, own ? '1' : '0').catch(() => {});
      return own;
    })();
  }
  return checked;
}
AsyncStorage.getItem(KEY).then(v => { own = v === '1'; }).catch(() => {});

// like fetch, for one of the price files ('game.json?h=123'). A 404 is an answer (that set has no file), not a failure.
export async function getFile(path, get = fetch) {
  let last, missing = null;
  for (const base of order(own)) {
    try {
      const r = await get(base + path);
      if (r.ok) return r;
      if (r.status === 404) missing = r;
      last = new Error(String(r.status));
    } catch (e) { last = e; }
    if (base === OWN && !missing) own = false;           // for the rest of this visit GitHub goes first again
    if (missing && base === GITHUB) return missing;      // the repo is the original: not there means there isn't one
  }
  if (missing) return missing;
  throw last;
}

// build-web.sh puts a few lines at the top of the page that start downloading the price files straight away when this
// device has none saved (window.__early: file name -> its text, or null if that didn't work). Each is handed over once.
export function takeEarly(name, w = typeof window !== 'undefined' ? window : null) {
  const e = w && w.__early, p = e && e[name];
  if (!p) return null;
  delete e[name];
  return Promise.resolve(p).then(t => (typeof t === 'string' && t ? t : null), () => null);
}

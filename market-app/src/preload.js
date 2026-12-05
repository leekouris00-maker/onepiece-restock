// Every screen's code is loaded ahead of time, in quiet moments after the app opens. Without this, the first visit to
// each screen (a tab, a card page, the scanner…) waited for that screen's code to arrive, and then about 0.3 s more
// before it appeared, because React holds back a screen that had to wait. Loaded ahead, it's drawn on the first tap.
// The list of code files (names only) comes from build-web.sh (window.__screens); the dev server has none, so nothing happens there.
import { Platform } from 'react-native';

export function preloadScreens() {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return () => {};
  const list = window.__screens;
  const load = globalThis[(globalThis.__METRO_GLOBAL_PREFIX__ || '') + '__loadBundleAsync'];
  if (!Array.isArray(list) || !list.length || typeof load !== 'function') return () => {};
  let stop = false, i = 0, t = null;
  const idle = cb => (typeof requestIdleCallback === 'function' ? requestIdleCallback(cb, { timeout: 3000 }) : setTimeout(cb, 60));
  // one file at a time, each in a quiet moment: never in the way of a tap or of the first screen being drawn
  const next = () => {
    if (stop || i >= list.length) return;
    const p = '/_expo/static/js/web/' + list[i++];        // the same path the app itself asks for, so it's loaded once
    let r;
    try { r = load(p); } catch { r = null; }
    Promise.resolve(r).catch(() => {}).then(() => { if (!stop) idle(next); });   // a miss loads when the screen opens, as before
  };
  t = setTimeout(() => idle(next), 2500);
  return () => { stop = true; clearTimeout(t); };
}

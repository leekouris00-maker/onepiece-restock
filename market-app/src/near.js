// Card pictures load when they are nearly on screen, not all at once (30 Dec 2026).
// Market asked for about 180 pictures as it opened, most of them far down the page or far along a sideways row, so the
// ones you were looking at waited in the queue. The browser's own "lazy" starts too late on an iPhone (that's why it was
// switched off on 29 Nov), and it can't look ahead inside a sideways row. So: one shared check, on scroll, of the
// pictures still waiting. Anything within a screen of what you see, any way you scroll, is asked for straight away.
import { useLayoutEffect, useState } from 'react';
import { Platform } from 'react-native';

const WEB = Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.addEventListener === 'function';
// is this box within reach of the screen? (own function so the tests can run it)
export const inReach = (r, w, h) => r.top < h * 2 && r.bottom > -h && r.left < w * 2 && r.right > -w;

const waiting = new Map();                 // element -> the function that lets its picture load
let queued = false, listening = false;
function look() {
  queued = false;
  const w = window.innerWidth, h = window.innerHeight, go = [];
  for (const [el, ok] of waiting) {
    if (!el.isConnected) { waiting.delete(el); continue; }
    if (inReach(el.getBoundingClientRect(), w, h)) go.push([el, ok]);
  }
  for (const [el, ok] of go) { waiting.delete(el); ok(); }
}
// boxes that move without a scroll (a tab opened again, a panel unfolded, a list that got shorter)
const seen = WEB && typeof IntersectionObserver === 'function'
  ? new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { const ok = waiting.get(e.target); if (ok) { waiting.delete(e.target); ok(); } } }, { rootMargin: '100% 0px' }) : null;
let last = 0;
function soon() {
  if (queued || !waiting.size) return;
  queued = true;
  const gap = 100 - (Date.now() - last);
  setTimeout(() => { last = Date.now(); requestAnimationFrame(look); }, Math.max(0, gap));
}
function listen() {
  if (listening) return;
  listening = true;
  // capture: a scroll inside a list or a sideways row doesn't bubble up to the window
  window.addEventListener('scroll', soon, { passive: true, capture: true });
  window.addEventListener('resize', soon, { passive: true });
}

// true once the picture should load; it never goes back to false
export function useNear(ref) {
  const [near, setNear] = useState(!WEB);
  useLayoutEffect(() => {
    if (near) return undefined;
    const el = ref.current;
    if (!el || !el.getBoundingClientRect) { setNear(true); return undefined; }
    const r = el.getBoundingClientRect();
    if (inReach(r, window.innerWidth, window.innerHeight)) { setNear(true); return undefined; }
    listen();
    waiting.set(el, () => setNear(true));
    if (seen) seen.observe(el);
    return () => { waiting.delete(el); if (seen) seen.unobserve(el); };
  }, [near]);
  return near;
}

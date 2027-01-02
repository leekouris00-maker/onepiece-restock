// The card you tap becomes the card on the page that opens (30 Dec 2026, design polish).
// A tap on a card used to swap one page for another with a fade, and the picture you were looking at vanished and came
// back somewhere else. Now the picture travels from the list to its place on the card's page.
// Website only, with the browser's own view transitions: iPhone Safari 18+, Chrome, Edge. Anywhere else, and with
// "reduce motion" on, the page simply opens as before. The page never waits long for it: after WAIT ms it opens anyway.
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { router } from 'expo-router';
import { holdRise, reduceMotion } from './fx';

export const WAIT = 380;
const NAME = 'om-card';
let busy = false, opened = null, quiet = 0;         // opened: the small picture the last card was opened from
export const morphing = () => busy;

const can = () => Platform.OS === 'web' && typeof document !== 'undefined' && typeof document.startViewTransition === 'function' && !reduceMotion();
const onScreen = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.bottom > 0 && r.top < window.innerHeight && r.right > 0 && r.left < window.innerWidth; };
// the big picture of card k on the page that is showing (pages underneath are not drawn, so they measure 0)
const heroOf = k => Array.from(document.querySelectorAll('[data-hero]')).find(el => el.getAttribute('data-hero') === k && el.getBoundingClientRect().width > 0);

// e = the press; go = what the press does (router.push…). Which card it is comes from the picture itself.
export function morph(e, go, flipping) {
  const row = can() && !busy && e && e.currentTarget && e.currentTarget.querySelector ? e.currentTarget : null;
  const art = row ? row.querySelector('[data-art]') : null, k = art && art.getAttribute('data-art');
  if (!k || !onScreen(art)) { go(); return; }
  busy = true; holdRise(true); opened = art;
  if (flipping) document.documentElement.setAttribute('data-flip', '');
  art.style.viewTransitionName = NAME;
  let hero = null, gone = false;
  const leave = () => { if (!gone) { gone = true; go(); } };
  const done = () => { busy = false; holdRise(false); document.documentElement.removeAttribute('data-flip'); art.style.viewTransitionName = ''; if (hero) hero.style.viewTransitionName = ''; };
  try {
    const t = document.startViewTransition(() => new Promise(ok => {
      art.style.viewTransitionName = '';
      leave();
      const t0 = Date.now();
      // timers, not animation frames: the browser holds those while it waits for the new page
      const look = () => {
        hero = heroOf(k);
        if (hero && hero !== art) { hero.style.viewTransitionName = NAME; ok(); } else if (Date.now() - t0 > WAIT) { hero = null; ok(); } else setTimeout(look, 12);
      };
      setTimeout(look, 0);
    }));
    t.ready.catch(() => {}); t.updateCallbackDone.catch(() => {});
    t.finished.then(done, done);
  } catch { done(); leave(); }
}

// Another version of the same card, from the arrow keys: the picture and the page melt into the next one.
export function flip(from, to, go) {
  const hero = can() && !busy ? heroOf(from) : null;
  if (!hero || !onScreen(hero)) { go(); return; }
  travel(hero, go, () => { const h = heroOf(to); return h && h !== hero ? h : null; }, true);
}

// Going back (3 Jan 2027): the big picture flies home to the small one it came from, if that one is still in view.
// useBackMorph(k) goes in the page with the big picture and looks after the page's own Back arrow; back() is the same
// for code that leaves the page (Escape, saving an item). Without a picture to send home, both simply go back.
// A phone browser's swipe back and the browser's Back button have their own movement and are left alone.
// quietBack(): the next one goes without it (a card being added has its own way out, src/drop.js).
export const quietBack = () => { quiet = Date.now(); };
const pages = [];          // the big-picture pages that are open, newest last
export function useBackMorph(k) {
  useEffect(() => {
    if (!k || !can()) return undefined;
    const me = { k };
    pages.push(me);
    const press = e => {
      if (pages[pages.length - 1] !== me || e.metaKey || e.ctrlKey || e.shiftKey || !e.target.closest || !e.target.closest('[aria-label="Go back"]')) return;
      if (home(k)) { e.preventDefault(); e.stopPropagation(); }
    };
    document.addEventListener('click', press, true);
    return () => { document.removeEventListener('click', press, true); pages.splice(pages.indexOf(me), 1); };
  }, [k]);
}
export function back() { const p = pages[pages.length - 1]; if (!p || !home(p.k)) router.back(); }

// Sends the picture of card k home, leaving the page. false when there is nothing to send: the caller just goes back.
function home(k) {
  if (busy || !can() || Date.now() - quiet < 600 || !router.canGoBack()) return false;
  const hero = heroOf(k);
  if (!hero || !onScreen(hero) || hero.getBoundingClientRect().bottom < 60) return false;
  const fits = el => el && el.isConnected && el.getAttribute('data-art') === k && !el.hasAttribute('data-hero') && !el.closest('[data-taboff]') && onScreen(el);
  travel(hero, () => router.back(), () => (hero.isConnected && hero.getBoundingClientRect().width > 0 ? null : fits(opened) ? opened : Array.from(document.querySelectorAll('[data-art]')).find(fits) || null));
  return true;
}

// from: the picture that leaves. go: changes the page. find: the picture it lands on, once that page is there.
function travel(from, go, find, flipping) {
  busy = true; holdRise(true);
  if (flipping) document.documentElement.setAttribute('data-flip', '');
  from.style.viewTransitionName = NAME;
  let land = null, gone = false;
  const leave = () => { if (!gone) { gone = true; go(); } };
  const done = () => { busy = false; holdRise(false); document.documentElement.removeAttribute('data-flip'); from.style.viewTransitionName = ''; if (land) land.style.viewTransitionName = ''; };
  try {
    const t = document.startViewTransition(() => new Promise(ok => {
      from.style.viewTransitionName = '';
      leave();
      const t0 = Date.now(), wait = flipping ? WAIT : 260;
      const look = () => {
        land = find();
        if (land) { land.style.viewTransitionName = NAME; ok(); } else if (Date.now() - t0 > wait) ok(); else setTimeout(look, 12);
      };
      setTimeout(look, 0);
    }));
    t.ready.catch(() => {}); t.updateCallbackDone.catch(() => {});
    t.finished.then(done, done);
  } catch { done(); leave(); }
}

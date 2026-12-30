// The card you tap becomes the card on the page that opens (30 Dec 2026, design polish).
// A tap on a card used to swap one page for another with a fade, and the picture you were looking at vanished and came
// back somewhere else. Now the picture travels from the list to its place on the card's page.
// Website only, with the browser's own view transitions: iPhone Safari 18+, Chrome, Edge. Anywhere else, and with
// "reduce motion" on, the page simply opens as before. The page never waits long for it: after WAIT ms it opens anyway.
import { Platform } from 'react-native';
import { holdRise, reduceMotion } from './fx';

export const WAIT = 380;
const NAME = 'om-card';
let busy = false;
export const morphing = () => busy;

const can = () => Platform.OS === 'web' && typeof document !== 'undefined' && typeof document.startViewTransition === 'function' && !reduceMotion();
const onScreen = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.bottom > 0 && r.top < window.innerHeight && r.right > 0 && r.left < window.innerWidth; };
// the big picture of card k on the page that is showing (pages underneath are not drawn, so they measure 0)
const heroOf = k => Array.from(document.querySelectorAll('[data-hero]')).find(el => el.getAttribute('data-hero') === k && el.getBoundingClientRect().width > 0);

// e = the press; go = what the press does (router.push…). Which card it is comes from the picture itself.
export function morph(e, go) {
  const row = can() && !busy && e && e.currentTarget && e.currentTarget.querySelector ? e.currentTarget : null;
  const art = row ? row.querySelector('[data-art]') : null, k = art && art.getAttribute('data-art');
  if (!k || !onScreen(art)) { go(); return; }
  busy = true; holdRise(true);
  art.style.viewTransitionName = NAME;
  let hero = null, gone = false;
  const leave = () => { if (!gone) { gone = true; go(); } };
  const done = () => { busy = false; holdRise(false); art.style.viewTransitionName = ''; if (hero) hero.style.viewTransitionName = ''; };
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

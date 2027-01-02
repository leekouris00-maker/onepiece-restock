// A card you add drops into your collection (3 Jan 2027): its picture lifts, shrinks and falls into the Collection tab,
// which gives a small nudge. On a page that covers the tabs, the bar slides up to catch it and leaves again.
// Website only, once per card added, under half a second, and never under "reduce motion". Nothing waits for it.
import { Platform } from 'react-native';
import { emit } from './bus';
import { reduceMotion } from './fx';

const seen = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < window.innerHeight && !el.closest('[data-taboff]') ? r : null; };
const inView = (sel, ok = () => true) => Array.from(document.querySelectorAll(sel)).map(el => [el, seen(el)]).find(([el, r]) => r && ok(r, el));

// Call before leaving the page with the card's big picture on it; then leave. Gives nothing back.
export function dropIntoCollection() {
  if (Platform.OS !== 'web' || typeof document === 'undefined' || reduceMotion() || !document.body.animate) return;
  try {
    const all = Array.from(document.querySelectorAll('[data-hero]')).filter(el => el.getBoundingClientRect().width > 0), hero = all[all.length - 1];
    const img = hero && Array.from(hero.querySelectorAll('img')).filter(i => i.complete && i.naturalWidth).pop();
    if (!img) return;
    const k = hero.getAttribute('data-hero'), src = img.currentSrc || img.src;
    setTimeout(() => {
      // it peels off the card's big picture if the page you land on shows it; otherwise it appears mid-screen
      const big = inView('[data-hero]', (r, el) => el.getAttribute('data-hero') === k && r.top > -r.height * 0.3 && r.top < window.innerHeight * 0.6);
      const w = big ? big[1].width : 116, h = (w * 88) / 63, x = big ? big[1].left : (window.innerWidth - w) / 2, y = big ? big[1].top : window.innerHeight * 0.42 - h / 2;
      const fly = document.createElement('img');
      fly.src = src; fly.alt = ''; fly.setAttribute('aria-hidden', 'true'); fly.setAttribute('data-drop', '');
      fly.style.cssText = `position:fixed;left:${x}px;top:${y}px;width:${w}px;height:${h}px;object-fit:cover;border-radius:${Math.max(4, w / 20)}px;box-shadow:0 18px 40px rgba(0,0,0,.55);z-index:1010;pointer-events:none;will-change:transform,opacity`;
      document.body.appendChild(fly);
      fly.animate(big ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: 'scale(.9)' }, { opacity: 1, transform: 'none' }], { duration: 110, easing: 'ease-out' });
      const gone = () => fly.remove();
      setTimeout(gone, 1600);          // whatever happens, it never stays
      // the tab bar if it shows; otherwise the quick bar is asked to come up first
      const there = inView('[data-collect]:not([data-collect="quick"])');
      if (!there) emit('quicknav');
      setTimeout(() => {
        const t = there || inView('[data-collect]');
        if (!t) { fly.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' }).onfinish = gone; return; }
        const b = t[0].getBoundingClientRect(), dx = b.left + b.width / 2 - (x + w / 2), dy = b.top + b.height / 2 - (y + h / 2), s = Math.max(0.08, 20 / w);
        fly.animate([
          { transform: 'none', opacity: 1, easing: 'cubic-bezier(.3,0,.6,1)' },
          { transform: `translate(${dx * 0.06}px,-12px) scale(1.03)`, opacity: 1, offset: 0.24, easing: 'cubic-bezier(.5,0,.75,.4)' },
          { transform: `translate(${dx * 0.94}px,${dy * 0.9}px) scale(${s * 1.5})`, opacity: 1, offset: 0.9 },
          { transform: `translate(${dx}px,${dy}px) scale(${s})`, opacity: 0 }], { duration: 420, fill: 'forwards' }).onfinish = () => {
          gone();
          t[0].animate([{ transform: 'none' }, { transform: 'translateY(2px) scale(1.24)', offset: 0.35 }, { transform: 'scale(.95)', offset: 0.7 }, { transform: 'none' }], { duration: 300, easing: 'ease-out' });
        };
      }, there ? 0 : 230);
    }, 90);
  } catch { /* an effect: never in the way of saving */ }
}

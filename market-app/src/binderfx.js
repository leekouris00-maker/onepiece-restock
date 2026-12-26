// Moving cards between binder pockets, the way it feels with a real binder (27 Dec 2026, web).
// A card slides up out of its pocket from behind the plastic, comes away from the page, travels, and slides back down
// behind the plastic of the new pocket, which gives a little as it seats and catches the light.
//
// How: the card you see moving is a copy in a layer over the page (so the binder's edges can't cut it off), with a copy
// of the pocket's plastic over it while it's in a pocket. The real card stays hidden in its new pocket until the copy
// lands. The browser runs the movement itself; React only draws the binder once, in its new order.
//
//   capture(lead, why)  just before the binder changes: where every card is now. lead(key) = the cards you moved
//   play()              right after the new order is drawn, before it's on screen: moves everything from old to new
//   finish()            jump to the end (a new press, a scroll, leaving the page): nothing ever waits for an animation
//   pickUp / hold       the card under your finger while dragging (used by src/binderdrag.js)
//
// The parts are found by data attributes set in app/binder/[id].jsx and src/binderart.jsx:
//   data-bcard = the card (its pocket key), data-bfilm = the plastic, data-bwith = things that belong to the card.
import { haptic } from './haptic';
import { reduceMotion } from './fx';

const LIFT = 0.66;            // how far a card rises out of its pocket, as a share of its height
const EASE_OUT = 'cubic-bezier(0.22, 0.8, 0.28, 1)', EASE_IO = 'cubic-bezier(0.45, 0.05, 0.4, 1)', EASE_SLIDE = 'cubic-bezier(0.3, 0.55, 0.25, 1)';
const web = () => typeof document !== 'undefined' && typeof Element !== 'undefined' && !!Element.prototype.animate;
export const motionOn = () => web() && !reduceMotion();

const pocketOf = i => document.getElementById('pk-' + i);
const cardIn = pocket => pocket && pocket.querySelector('[data-bcard]');
const rectOf = el => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };
const at = (x, y, rot = 0, s = 1) => `translate3d(${x}px, ${y}px, 0) rotate(${rot}deg) scale(${s})`;

export function createBinderFx(areaId) {
  let layer = null, before = null, hidden = [], timers = [], held = null, run = 0;

  const top = () => {
    if (!layer || !layer.isConnected) {
      layer = document.createElement('div');
      layer.setAttribute('aria-hidden', 'true');
      layer.dataset.binderfx = '';
      layer.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;z-index:9990;pointer-events:none';
      (document.getElementById('card-motion') || document.body).appendChild(layer);
    }
    return layer;
  };
  const hide = el => { if (el && !hidden.includes(el)) { hidden.push(el); el.style.visibility = 'hidden'; } };
  const show = el => { const n = hidden.indexOf(el); if (n >= 0) { hidden.splice(n, 1); el.style.visibility = ''; } };
  const later = (f, ms) => { const mine = run; timers.push(setTimeout(() => { if (mine === run) f(); }, ms)); };

  // a loose copy of a card: { box (moved about), shade (its shadow, faded in as it leaves the page) }
  function copyCard(el, r, z) {
    const box = document.createElement('div');
    box.style.cssText = `position:fixed;left:0;top:0;width:${r.w}px;height:${r.h}px;z-index:${z};will-change:transform;transform:${at(r.x, r.y)}`;
    const shade = document.createElement('div');
    shade.style.cssText = `position:absolute;inset:2px;border-radius:${Math.max(4, r.w / 20)}px;box-shadow:0 14px 26px rgba(0,0,0,.55),0 3px 7px rgba(0,0,0,.45);opacity:0`;
    const card = el.cloneNode(true);
    card.removeAttribute('data-bcard');
    Object.assign(card.style, { visibility: '', transform: 'none', transition: 'none', opacity: '1', position: 'relative' });
    box.append(shade, card);
    top().appendChild(box);
    return { box, shade };
  }
  // a copy of a pocket's plastic, lying over the moving card; the pocket's own is hidden meanwhile
  function copyFilm(pocket, z) {
    const el = pocket && pocket.querySelector('[data-bfilm]');
    if (!el) return null;
    const r = rectOf(el), f = el.cloneNode(true);
    f.removeAttribute('data-bfilm');
    Object.assign(f.style, { position: 'fixed', left: r.x + 'px', top: r.y + 'px', right: 'auto', bottom: 'auto', width: r.w + 'px', height: r.h + 'px', zIndex: String(z), visibility: '' });
    top().appendChild(f);
    hide(el);
    return { el: f, off: () => { f.remove(); show(el); } };
  }
  // the pocket gives a touch as the card reaches the bottom, and light runs across the plastic
  function seat(pocket, r) {
    if (!pocket) return;
    pocket.animate([{ transform: 'scale(1)' }, { transform: 'scale(0.982)', offset: 0.35 }, { transform: 'scale(1)' }], { duration: 230, easing: 'ease-out' });
    const g = document.createElement('div');
    g.style.cssText = `position:fixed;left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px;overflow:hidden;border-radius:${Math.max(4, r.w / 20)}px;z-index:8`;
    const s = document.createElement('div');
    s.style.cssText = 'position:absolute;top:-20%;bottom:-20%;left:0;width:55%;background:linear-gradient(100deg,rgba(255,255,255,0),rgba(255,255,255,.3) 50%,rgba(255,255,255,0))';
    g.appendChild(s); top().appendChild(g);
    s.animate([{ transform: 'translateX(-110%) skewX(-12deg)' }, { transform: 'translateX(200%) skewX(-12deg)' }], { duration: 420, easing: 'ease-out', fill: 'both' });
    later(() => g.remove(), 430);
  }

  function finish() {
    run++;
    timers.forEach(clearTimeout); timers = [];
    hidden.forEach(el => { el.style.visibility = ''; }); hidden = [];
    if (held) { cancelAnimationFrame(held.raf); held = null; }
    if (layer) { layer.remove(); layer = null; }
    before = null;
  }

  // the last stretch of any move: from just above the pocket, down behind its plastic
  function slideIn(c, r, pocket, delay, dur, extra) {
    later(() => {
      const film = copyFilm(pocket, 6);
      const lead = c.box.animate([
        { transform: at(r.x, r.y - r.h * LIFT, 0, 1.02), easing: EASE_SLIDE },
        { transform: at(r.x, r.y + 1.5, 0, 1), offset: 0.84, easing: 'ease-out' },
        { transform: at(r.x, r.y, 0, 1) }], { duration: dur, fill: 'forwards' });
      c.shade.animate([{ opacity: 0.8 }, { opacity: 0 }], { duration: dur * 0.7, fill: 'forwards' });
      if (film) film.el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 90 });
      later(() => { haptic(); seat(pocket, r); }, dur * 0.8);
      later(() => { lead.cancel(); c.box.remove(); if (film) film.off(); (extra || []).forEach(show); }, dur + 10);
    }, delay);
  }

  // where a card is now: its place, a copy to move, and its pocket
  // (atRest: where it sits in the pocket, even if it was standing part way out a moment ago)
  const seen = atRest => {
    const area = document.getElementById(areaId);
    const m = new Map();
    if (!area) return m;
    const a = area.getBoundingClientRect();
    area.querySelectorAll('[data-bcard]').forEach(el => {
      if (atRest) el.style.transition = 'none';
      const r = rectOf(el);
      if (atRest) el.style.transition = '';
      m.set(el.dataset.bcard, { el, r, pocket: el.closest('[id^="pk-"]'), on: r.x + r.w / 2 > a.left && r.x + r.w / 2 < a.right });
    });
    return m;
  };

  const areaAt = () => { const a = document.getElementById(areaId); return a ? rectOf(a) : { x: 0, y: 0 }; };

  function capture(lead) {
    if (!motionOn()) return;
    const h = held; held = null;                       // a card in the hand carries on from where it is
    if (h) cancelAnimationFrame(h.raf);
    const keepLayer = h ? h.c : null;
    if (!h) finish();
    const cards = seen(), was = new Map();
    // copies are made now: once React redraws, these elements show other cards
    cards.forEach((v, k) => { if (v.on) was.set(k, { r: v.r, node: v.el.cloneNode(true), pocket: v.pocket }); });
    before = { was, lead, area: areaAt(), carry: keepLayer ? { ...keepLayer, key: h.key, x: h.x, y: h.y, rot: h.rot, s: h.s, w: h.r.w, h: h.r.h } : null };
    const mine = before;
    // the change never came (nothing to redraw): put everything back
    setTimeout(() => { if (before === mine) finish(); }, 900);
  }

  function play() {
    if (!before) return;
    const { was, lead, carry, area } = before;
    before = null;
    // the whole binder may have moved a little on the page (a line of text above it came or went): that isn't a card moving
    const a = areaAt(), ox = a.x - area.x, oy = a.y - area.y;
    was.forEach(o => { o.r = { ...o.r, x: o.r.x + ox, y: o.r.y + oy }; });
    run++; timers.forEach(clearTimeout); timers = [];
    hidden.forEach(el => { el.style.visibility = ''; }); hidden = [];
    const now = seen(true);
    const isLead = k => !!lead && lead(k);
    // the card in the hand: over to its pocket, straighten up, slide in
    let carried = null;
    if (carry) {
      // copies of one card move together: the one in the hand goes to the first pocket of them on show
      const root = String(carry.key).replace(/#\d+$/, '');
      const k = now.get(carry.key)?.on ? carry.key : [...now.keys()].find(x => x.replace(/#\d+$/, '') === root && now.get(x).on);
      const v = k && now.get(k);
      const c = { box: carry.box, shade: carry.shade };
      if (v) {
        carried = k;
        land(c, carry, v);
      } else { const a = c.box.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' }); a.onfinish = () => c.box.remove(); }
    }
    const leads = [], shifts = [];
    now.forEach((v, k) => {
      if (!v.on || k === carried) return;
      const o = was.get(k);
      if (o && Math.abs(o.r.x - v.r.x) < 2 && Math.abs(o.r.y - v.r.y) < 2) return;       // hasn't moved
      (isLead(k) ? leads : shifts).push({ k, v, o });
    });
    leads.forEach((m, n) => pullAcross(m, n, leads.length > 1));
    // the rest shift along, one after another, nearest the gap first
    const from = carried ? now.get(carried).r : leads[0] ? leads[0].v.r : null;
    const far = m => (from ? Math.hypot(m.v.r.x - from.x, m.v.r.y - from.y) : 0);
    shifts.sort((a, b) => far(a) - far(b));
    const gap = Math.min(24, 170 / Math.max(1, shifts.length));
    shifts.forEach((m, n) => shift(m, 30 + n * gap));
    // cards that left the page (taken out, or pushed over to the next one)
    was.forEach((o, k) => { const v = now.get(k); if ((!v || !v.on) && !(carry && k === carry.key)) leave(o, isLead(k)); });
  }

  const hideCard = v => { const own = [v.el, ...(v.pocket ? v.pocket.querySelectorAll('[data-bwith]') : [])]; own.forEach(hide); return own; };

  function land(c, h, v) {
    const own = hideCard(v), r = v.r;
    const tx = r.x, ty = r.y - r.h * LIFT;
    const dur = Math.max(110, Math.min(230, 90 + Math.hypot(tx - h.x, ty - h.y) * 0.45));
    c.box.style.zIndex = '5';
    c.box.animate([{ transform: at(h.x, h.y, h.rot, h.s) }, { transform: at(tx, ty, 0, 1.02) }], { duration: dur, easing: EASE_OUT, fill: 'forwards' });
    slideIn(c, r, v.pocket, dur, 250, own);
  }

  // out of one pocket, across, into another
  function pullAcross({ v, o }, n, pair) {
    const own = hideCard(v), r = v.r;
    if (!o) {                                          // it comes from another page (or was just put back): in from above
      const c = copyCard(v.el, r, 5);
      c.box.animate([{ opacity: 0, transform: at(r.x, r.y - r.h * (LIFT + 0.25), 0, 1.05) }, { opacity: 1, transform: at(r.x, r.y - r.h * LIFT, 0, 1.02) }], { duration: 160, easing: EASE_OUT, fill: 'both' });
      slideIn(c, r, v.pocket, 160, 250, own);
      return;
    }
    const s = o.r, wait = n * 70, out = 210;
    const c = copyCard(o.node, s, pair && n ? 4 : 5), film = copyFilm(o.pocket, 6);
    const dx = r.x - s.x, dy = r.y - s.y, dist = Math.hypot(dx, dy) || 1;
    const fly = Math.max(170, Math.min(340, 130 + dist * 0.5));
    const y1 = s.y - s.h * LIFT, y2 = r.y - r.h * LIFT;
    // two cards changing places pass each other on opposite sides
    const side = pair ? 0.16 * s.w : 0, bx = (-dy / dist) * side, by = (dx / dist) * side - s.h * 0.1;
    const tilt = Math.max(-7, Math.min(7, dx * 0.05));
    c.box.animate([{ transform: at(s.x, s.y) }, { transform: at(s.x, y1, 0, 1.02) }], { duration: out, delay: wait, easing: EASE_IO, fill: 'both' });
    c.shade.animate([{ opacity: 0 }, { opacity: 0.9 }], { duration: out, delay: wait, fill: 'both' });
    if (film) { film.el.animate([{ opacity: 1 }, { opacity: 1, offset: 0.6 }, { opacity: 0 }], { duration: out, delay: wait, fill: 'both' }); later(film.off, wait + out); }
    later(() => c.box.animate([
      { transform: at(s.x, y1, 0, 1.02), easing: 'ease-in' },
      { transform: at((s.x + r.x) / 2 + bx, (y1 + y2) / 2 + by, tilt, 1.09), easing: 'ease-out' },
      { transform: at(r.x, y2, 0, 1.02) }], { duration: fly, fill: 'forwards' }), wait + out);
    slideIn(c, r, v.pocket, wait + out + fly, 250, own);
  }

  // the cards making room: a small hop along, not the whole pull-out
  function shift({ v, o }, delay) {
    const own = hideCard(v), r = v.r;
    const c = copyCard(o ? o.node : v.el, o ? o.r : r, 2);
    // it keeps its shine on the way: the pocket's plastic goes along with it
    const film = v.pocket && v.pocket.querySelector('[data-bfilm]');
    if (film) {
      const q = rectOf(film), f = film.cloneNode(true);
      f.removeAttribute('data-bfilm');
      Object.assign(f.style, { position: 'absolute', left: q.x - r.x + 'px', top: q.y - r.y + 'px', visibility: '' });
      c.box.appendChild(f); hide(film); own.push(film);
    }
    const s = o ? o.r : { ...r, y: r.y - r.h * 0.3 }, dur = 270, up = r.h * 0.07;
    c.box.animate([
      { transform: at(s.x, s.y), opacity: o ? 1 : 0, easing: 'ease-in-out' },
      { transform: at((s.x + r.x) / 2, (s.y + r.y) / 2 - up, 0, 1.03), opacity: 1, easing: 'ease-out' },
      { transform: at(r.x, r.y), opacity: 1 }], { duration: dur, delay, fill: 'both' });
    c.shade.animate([{ opacity: 0 }, { opacity: 0.55, offset: 0.5 }, { opacity: 0 }], { duration: dur, delay, fill: 'both' });
    later(() => { c.box.remove(); own.forEach(show); }, delay + dur + 10);
  }

  function leave(o, lead) {
    const c = copyCard(o.node, o.r, lead ? 5 : 1), r = o.r, dur = lead ? 340 : 200;
    c.box.animate(lead ? [
      { transform: at(r.x, r.y), opacity: 1, easing: EASE_IO },
      { transform: at(r.x, r.y - r.h * LIFT, 0, 1.03), opacity: 1, offset: 0.62, easing: 'ease-in' },
      { transform: at(r.x, r.y - r.h * (LIFT + 0.3), 4, 1.06), opacity: 0 }]
      : [{ transform: at(r.x, r.y), opacity: 1 }, { transform: at(r.x, r.y - r.h * 0.12), opacity: 0 }], { duration: dur, fill: 'forwards' });
    if (lead) c.shade.animate([{ opacity: 0 }, { opacity: 0.9 }], { duration: dur * 0.6, fill: 'forwards' });
    later(() => c.box.remove(), dur + 10);
  }

  // ---- the card in your hand ----
  // It leaves its pocket upwards while catching up with the finger, then hangs from it: a quick sideways move swings it.
  function pickUp(i, px, py) {
    finish();
    const pocket = pocketOf(i), el = cardIn(pocket);
    if (!el) return null;
    const r = rectOf(el), calm = !motionOn();
    const c = copyCard(el, r, 7), film = calm ? null : copyFilm(pocket, 8);
    const h = { c, r, key: el.dataset.bcard, pocket: i, gx: px - r.x, gy: py - r.y, px, py, x: r.x, y: r.y, vx: 0, rot: 0, s: 1, t0: performance.now(), last: performance.now(), film };
    held = h;
    c.box.style.transformOrigin = `${h.gx}px ${h.gy}px`;
    haptic();
    const step = t => {
      if (held !== h) return;
      const dt = Math.min(0.04, Math.max(0.001, (t - h.last) / 1000)); h.last = t;
      const age = t - h.t0, p = calm ? 1 : Math.min(1, Math.max(0, age / 190));
      const out = p < 1 ? Math.sin(p * Math.PI / 2) : 1;
      // first up out of the pocket, then to the finger
      const up = r.y - r.h * 0.5 * out, k = p * p * (3 - 2 * p);
      const tx = r.x + (h.px - h.gx - r.x) * k, ty = up + (h.py - h.gy - up) * k;
      const f = calm ? 1 : 1 - Math.exp(-dt * 38);
      const nx = h.x + (tx - h.x) * f;
      h.vx += ((nx - h.x) / dt - h.vx) * (1 - Math.exp(-dt * 14));
      h.x = nx; h.y += (ty - h.y) * f;
      const lean = calm ? 0 : Math.max(-11, Math.min(11, h.vx * 0.011));
      h.rot += (lean - h.rot) * (1 - Math.exp(-dt * 16));
      h.s = 1 + 0.07 * k;
      c.box.style.transform = at(h.x, h.y, h.rot, h.s);
      c.shade.style.opacity = String(0.95 * k);
      if (h.film) { if (p > 0.75) { h.film.off(); h.film = null; } else h.film.el.style.opacity = String(p < 0.4 ? 1 : 1 - (p - 0.4) / 0.35); }
      h.raf = requestAnimationFrame(step);
    };
    h.raf = requestAnimationFrame(step);
    return { move: (x, y) => { h.px = x; h.py = y; }, home: () => goHome(h), drop: () => letGo(h) };
  }
  // the box turns about the finger while held; from here on about its middle, without a jump
  function letGo(h) {
    if (held !== h) return;
    if (h.film) { h.film.off(); h.film = null; }
    const { gx, gy, rot, s, r } = h, a = rot * Math.PI / 180, cx = r.w / 2 - gx, cy = r.h / 2 - gy;
    h.x += gx + (cx * Math.cos(a) - cy * Math.sin(a)) * s - r.w / 2;
    h.y += gy + (cx * Math.sin(a) + cy * Math.cos(a)) * s - r.h / 2;
    h.gx = r.w / 2; h.gy = r.h / 2;
    h.c.box.style.transformOrigin = '50% 50%';
    h.c.box.style.transform = at(h.x, h.y, h.rot, h.s);
    cancelAnimationFrame(h.raf);
    // its old pocket stays empty until the new order is drawn
    const el = cardIn(pocketOf(h.pocket));
    if (el && el.dataset.bcard === h.key) hide(el);
  }
  // let go somewhere that isn't a pocket (or the one it came from): back it goes
  function goHome(h) {
    if (held !== h) return;
    letGo(h); held = null;
    const v = seen().get(h.key);
    if (!motionOn()) { finish(); return; }
    if (v && v.on) land(h.c, h, v);
    else { h.c.box.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 170, fill: 'forwards' }); later(finish, 180); }
  }

  // the page scrolled or changed size: cards on the move land at once (one in your hand stays there)
  const settle = () => { if (!held && layer) finish(); };

  return { capture, play, finish, settle, pickUp };
}

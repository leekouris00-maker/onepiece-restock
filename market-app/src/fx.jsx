// Motion and light for the whole app (15 Dec 2026). Lee: "increased quality of [visual effects], usability".
// Before this the app had almost no movement outside the wanted poster: pages and sheets popped in, bars and
// figures jumped to their new value, buttons snapped, and nothing reacted to the mouse on a computer.
// Everything here is short, quiet and skipped when the phone/computer is set to "reduce motion".
//   installFxStyle()  website only: smooth presses, hover light, keyboard focus ring, scrollbars, text selection
//   Rise              a page's content fades up as it opens
//   useEnter          0 -> 1 when something opens (sheets slide up with it)
//   useCountUp        a money figure rolls to its new value
//   Reveal            a chart draws itself in from the left
//   Pulse             the soft ring round a chart's "now" dot
//   EdgeSheen         a slow glint along the top edge of the one featured panel
//   useTilt           the big card picture leans towards the mouse with a foil glare (computer only)
import React, { useEffect, useRef, useState, useLayoutEffect } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, View } from 'react-native';

const web = Platform.OS === 'web' && typeof document !== 'undefined';

// "Reduce motion": read once, kept up to date
let calm = false;
if (web && window.matchMedia) {
  const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
  calm = mq.matches;
  mq.addEventListener && mq.addEventListener('change', e => { calm = e.matches; });
} else if (!web) {
  AccessibilityInfo.isReduceMotionEnabled().then(v => { calm = !!v; }).catch(() => {});
  AccessibilityInfo.addEventListener('reduceMotionChanged', v => { calm = !!v; });
}
export const reduceMotion = () => calm;
// a page that opens while a card's picture is travelling to it (src/morph.js) doesn't also fade up
let still = false;
export const holdRise = v => { still = v; };

const OUT = Easing.bezier(0.2, 0.8, 0.2, 1);     // quick start, soft landing

// Looping effects on the website are CSS animations (16 Dec 2026). As Animated loops they redrew through React on
// every frame, for ever, on every tab that had been opened: with the phone doing nothing the page was still busy most
// of the time, and every tap and scroll queued behind it. The browser runs these itself, off the page's own thread.
export const KF = { rise: 'omRise', pulse: 'omPulse', sheen: 'omSheen', sheenA: 'omSheenA', live: 'omLive', skel: 'omSkel', breath: { tl: 'omBreathTL', tr: 'omBreathTR', br: 'omBreathBR', bl: 'omBreathBL' }, sweep: 'omSweep', sweepA: 'omSweepA', sheet: 'omSheet', dialog: 'omDialog', fade: 'omFade' };
let fxDone = false;
export function installFxStyle() {
  if (!web || fxDone) return;
  fxDone = true;
  if (document.getElementById('fx-style')) return;
  const s = document.createElement('style');
  s.id = 'fx-style';
  s.textContent = [
    '@keyframes omRise{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}',
    '@keyframes omPulse{0%{opacity:.45;transform:scale(1);animation-timing-function:cubic-bezier(.25,.46,.45,.94)}69.57%,100%{opacity:0;transform:scale(4.2)}}',
    '@keyframes omSheen{0%{transform:translateX(-90px);animation-timing-function:cubic-bezier(.45,0,.55,1)}36.67%,100%{transform:translateX(100%)}}',
    '@keyframes omSheenA{0%{opacity:0}5.5%{opacity:1}31.17%{opacity:1}36.67%,100%{opacity:0}}',
    '@keyframes omLive{0%,100%{opacity:1}50%{opacity:.3}}',
    '@keyframes omSkel{0%{transform:translateX(-100%)}100%{transform:translateX(167%)}}',
    ...[['TL', 4, 4], ['TR', -4, 4], ['BR', -4, -4], ['BL', 4, -4]].map(([n, x, y]) => `@keyframes omBreath${n}{0%,100%{transform:translate(0,0)}50%{transform:translate(${x}px,${y}px)}}`),
    '@keyframes omSweep{0%{transform:translateY(0)}100%{transform:translateY(100%)}}',
    '@keyframes omSweepA{0%{opacity:0}8%{opacity:1}88%{opacity:1}100%{opacity:0}}',
    // sheets, dialogs and their backdrop (src/ui.jsx Sheet); loading shapes wait a moment before they show
    '@keyframes omSheet{from{transform:translateY(100%)}to{transform:none}}',
    '@keyframes omDialog{from{opacity:0;transform:scale(.97)}to{opacity:1;transform:none}}',
    '@keyframes omFade{from{opacity:0}to{opacity:1}}',
    // a card's picture travelling to its page (src/morph.js)
    '::view-transition{pointer-events:none}::view-transition-old(root){animation:omFade .11s ease-in reverse both}::view-transition-new(root){animation:omFade .2s ease-out .08s both}',
    '::view-transition-group(om-card){animation-duration:.34s;animation-timing-function:cubic-bezier(.32,.72,0,1);z-index:2}::view-transition-old(om-card),::view-transition-new(om-card){animation-duration:.2s;height:100%;width:100%}',
    // flipping between versions of a card: the page melts from one to the other at full strength, so the glow never dips
    'html[data-flip]::view-transition-old(root){animation:omFade .26s linear reverse both;mix-blend-mode:plus-lighter}html[data-flip]::view-transition-new(root){animation:omFade .26s linear both;mix-blend-mode:plus-lighter}',
    // a tab you are not on: the browser skips drawing and measuring it (it used to stay fully drawn underneath)
    '[data-taboff]{content-visibility:hidden}',
    // presses and colour changes ease instead of snapping (anything dragged opts out with data-nofx)
    '@media (prefers-reduced-motion: no-preference){[role=button]:not([data-nofx]),[role=link]:not([data-nofx]),[role=tab]{transition:transform .16s cubic-bezier(.2,.8,.2,1),background-color .16s ease,border-color .16s ease,opacity .16s ease,filter .16s ease}}',
    // a computer mouse: whatever can be clicked lights up a touch
    '@media (hover:hover) and (pointer:fine){[role=button]:not([aria-disabled=true]):hover,[role=link]:hover{filter:brightness(1.1)}}',
    // keyboard: a clear ring on the thing in focus (mouse and touch never show it). Off-white, so it also shows round a brass button
    ':focus-visible{outline:2px solid #f4f2ed;outline-offset:2px}',
    'input:focus-visible,textarea:focus-visible{outline:none}',
    '::selection{background:rgba(226,178,63,.32);color:#fff}',
    // computer scrollbars: thin and dark instead of the browser's grey slab
    '@media (pointer:fine){*{scrollbar-width:thin;scrollbar-color:#33332e transparent}::-webkit-scrollbar{width:10px;height:10px}::-webkit-scrollbar-thumb{background:#33332e;border-radius:8px;border:2px solid #0a0a09}::-webkit-scrollbar-thumb:hover{background:#4a4a43}::-webkit-scrollbar-track{background:transparent}}',
    // the foil glare on a tilted card picture
    '[data-tilt]{transition:transform .5s cubic-bezier(.2,.8,.2,1),box-shadow .5s ease;will-change:transform}[data-tilt][data-live]{transition:transform .08s linear,box-shadow .08s linear}',
    '[data-glare]{position:absolute;inset:0;pointer-events:none;opacity:0;transition:opacity .35s ease;mix-blend-mode:screen;border-radius:inherit}',
  ].join('');
  document.head.appendChild(s);
}

// 0 -> 1 once `on` turns true (and back to 0, instantly, when it turns false)
export function useEnter(on = true, ms = 260, delay = 0) {
  const v = useRef(new Animated.Value(on && calm ? 1 : 0)).current;
  useEffect(() => {
    if (!on) { v.setValue(0); return undefined; }
    if (calm) { v.setValue(1); return undefined; }
    const a = Animated.timing(v, { toValue: 1, duration: ms, delay, easing: OUT, useNativeDriver: false });
    a.start();
    return () => a.stop();
  }, [on]);
  return v;
}

// A page's content fades up a few pixels as it opens. Once it has landed the wrapper is a plain View again, so it
// can't get in the way of anything inside that sticks to the top or opens over the page.
export function Rise({ children, by = 8, ms = 240, style }) {
  const [done, setDone] = useState(() => calm || still);
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (done) return undefined;
    if (web) { const t = setTimeout(() => setDone(true), ms + 40); return () => clearTimeout(t); }
    const a = Animated.timing(v, { toValue: 1, duration: ms, easing: OUT, useNativeDriver: true });
    a.start(({ finished }) => finished && setDone(true));
    return () => a.stop();
  }, []);
  // The wrapper stays the same kind of box before and after (16 Dec 2026). It used to swap from an animated box to a
  // plain one when it landed, which made React throw the whole page away and build it a second time on every open.
  if (web) { installFxStyle(); return <View style={[style, done ? null : { animation: `${KF.rise} ${ms}ms cubic-bezier(.2,.8,.2,1) both` }]}>{children}</View>; }
  return <Animated.View style={[style, done ? null : { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [by, 0] }) }] }]}>{children}</Animated.View>;
}

const useIsoLayout = typeof document !== 'undefined' ? useLayoutEffect : useEffect;

// A number that rolls to its new value (ease-out, ~half a second) when it changes while you are looking at it.
// The first value shown just appears: a figure that counts up every time the page opens reads as a game, not a balance.
export function useCountUp(target, ms = 650) {
  const ok = typeof target === 'number' && isFinite(target);
  const [shown, setShown] = useState(target);
  const from = useRef(ok ? target : null), raf = useRef(null);
  useEffect(() => {
    if (!ok) { setShown(target); return undefined; }
    if (from.current == null || calm || typeof requestAnimationFrame === 'undefined') { from.current = target; setShown(target); return undefined; }
    const a = from.current, t0 = Date.now();
    if (Math.abs(a - target) < 0.005) { setShown(target); return undefined; }
    const step = () => {
      const k = Math.min(1, (Date.now() - t0) / ms), e = 1 - Math.pow(1 - k, 3);
      const now = a + (target - a) * e;
      from.current = now;
      setShown(k >= 1 ? target : now);
      if (k < 1) raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf.current);
  }, [target, ok]);
  return shown;
}

// A chart draws itself in from the left the first time it shows
export function Reveal({ width, height, children, ms = 700, delay = 80 }) {
  const v = useEnter(true, ms, delay);
  return (
    <Animated.View style={{ width: v.interpolate({ inputRange: [0, 1], outputRange: [0, width] }), height, overflow: 'hidden' }}>
      <View style={{ width, height }}>{children}</View>
    </Animated.View>
  );
}

// The soft ring that breathes round a "this is now" dot
export function Pulse({ x, y, color, size = 7 }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (calm || web) return undefined;
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(v, { toValue: 1, duration: 1600, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.delay(700)]));
    loop.start();
    return () => loop.stop();
  }, []);
  if (calm) return null;
  const box = { position: 'absolute', left: x - size / 2, top: y - size / 2, width: size, height: size, borderRadius: size / 2, backgroundColor: color };
  if (web) { installFxStyle(); return <View pointerEvents="none" style={[box, { opacity: 0, animation: `${KF.pulse} 2300ms infinite` }]} />; }
  return <Animated.View pointerEvents="none" style={[box, { opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.45, 0] }),
    transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 4.2] }) }] }]} />;
}

// A slow glint that crosses the top edge of the featured panel every few seconds
export function EdgeSheen({ color = 'rgba(255,255,255,0.55)', inset = 18 }) {
  const [w, setW] = useState(0);
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (calm || web || !w) return undefined;
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(v, { toValue: 1, duration: 2200, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.delay(3800)]));
    loop.start();
    return () => loop.stop();
  }, [w]);
  const seg = 90;
  if (web) {
    if (calm) return null;
    installFxStyle();
    return (
      <View pointerEvents="none" style={{ position: 'absolute', top: -1, left: inset, right: inset, height: 1, overflow: 'hidden' }}>
        <View style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: 1, animation: `${KF.sheen} 6000ms infinite` }}>
          <View style={{ width: seg, height: 1, backgroundColor: color, borderRadius: 1, opacity: 0, animation: `${KF.sheenA} 6000ms linear infinite` }} />
        </View>
      </View>
    );
  }
  return (
    <View pointerEvents="none" onLayout={e => setW(e.nativeEvent.layout.width)} style={{ position: 'absolute', top: -1, left: inset, right: inset, height: 1, overflow: 'hidden' }}>
      {w && !calm ? <Animated.View style={{ position: 'absolute', top: 0, width: seg, height: 1, backgroundColor: color, borderRadius: 1,
        opacity: v.interpolate({ inputRange: [0, 0.15, 0.85, 1], outputRange: [0, 1, 1, 0] }),
        transform: [{ translateX: v.interpolate({ inputRange: [0, 1], outputRange: [-seg, w] }) }] }} /> : null}
    </View>
  );
}

// The big card picture leans towards the mouse and catches the light like foil (a computer with a mouse only;
// touch screens keep hold-to-zoom to themselves). Works on the element directly: no re-draws while the mouse moves.
// touch (16 Dec 2026, the big picture in the Edit item sheet): on a phone the picture leans under your finger as you
// drag across it, and settles back when you let go. tiltDrag.at = when a drag last ended, so the tap that closes the
// sheet isn't fired by the end of a drag.
// 'pan' (3 Jan 2027, the card page and the Pro card on a phone): only a sideways drag leans the picture, gently; up and
// down still scrolls the page, and a tap or a hold still opens the big picture.
export const tiltDrag = { at: 0 };
export function useTilt(ref, enabled, mode) {
  const pan = mode === 'pan', touch = !!mode && !pan;
  useEffect(() => {
    const el = web && enabled && !calm ? ref.current : null;
    if (!el || !el.addEventListener || !window.matchMedia) return undefined;
    const mouse = window.matchMedia('(hover:hover) and (pointer:fine)').matches;
    if (!mouse && !touch && !pan) return undefined;
    el.setAttribute('data-tilt', '');
    const glare = document.createElement('div');
    glare.setAttribute('data-glare', '');
    el.appendChild(glare);
    let raf = 0;
    // 16 Dec 2026: the sheet's big picture (touch) leans about twice as far, from closer up, lifts off the sheet with a
    // shadow that falls away from the raised edge, and catches more light. The card page's picture keeps the gentle lean.
    const S = touch ? { rx: 20, ry: 24, far: 620, up: 1.06, light: 0.5, foil: 1.7 } : { rx: 9, ry: 11, far: 900, up: 1.02, light: 0.32, foil: 1 };
    const move = e => {
      const r = el.getBoundingClientRect();
      const px = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), py = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        el.setAttribute('data-live', '');
        el.style.transform = `perspective(${S.far}px) rotateX(${((0.5 - py) * S.rx).toFixed(2)}deg) rotateY(${((px - 0.5) * S.ry).toFixed(2)}deg) scale(${S.up})`;
        if (touch) el.style.boxShadow = `${((0.5 - px) * 44).toFixed(1)}px ${(18 + (0.5 - py) * 36).toFixed(1)}px 46px rgba(0,0,0,.6)`;
        const a = Math.round(px * 100), b = Math.round(py * 100);
        glare.style.opacity = '1';
        glare.style.background = `radial-gradient(circle at ${a}% ${b}%, rgba(255,255,255,${S.light}), rgba(255,255,255,0) 46%),`
          + `linear-gradient(${105 + (px - 0.5) * 50}deg, rgba(255,120,190,0) 20%, rgba(255,120,190,${0.10 * S.foil}) ${28 + b * 0.2}%, rgba(120,210,255,${0.12 * S.foil}) ${44 + a * 0.2}%, rgba(255,230,140,${0.10 * S.foil}) ${60 + b * 0.2}%, rgba(255,230,140,0) 82%)`;
      });
    };
    const leave = () => { cancelAnimationFrame(raf); el.removeAttribute('data-live'); el.style.transform = ''; if (touch) el.style.boxShadow = ''; glare.style.opacity = '0'; };
    if (!mouse) {
      // a finger: the picture follows it from touch to lift (the page doesn't scroll from the picture meanwhile)
      let id = null, x0 = 0, y0 = 0, far = false;
      const was = el.style.touchAction;
      el.style.touchAction = pan ? 'pan-y' : 'none';
      const down = e => { id = e.pointerId; x0 = e.clientX; y0 = e.clientY; far = false; try { el.setPointerCapture(id); } catch (_) {} if (!pan) move(e); };
      const drag = e => {
        if (e.pointerId !== id) return;
        if (Math.hypot(e.clientX - x0, e.clientY - y0) > 8) far = true;
        if (pan && !far) return;
        move(e);
      };
      const up = e => { if (e.pointerId !== id) return; id = null; if (far) tiltDrag.at = Date.now(); leave(); };
      el.addEventListener('pointerdown', down);
      el.addEventListener('pointermove', drag);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
      return () => { el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', drag); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up);
        leave(); el.style.touchAction = was; el.removeAttribute('data-tilt'); glare.remove(); };
    }
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerleave', leave);
    return () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerleave', leave); leave(); el.removeAttribute('data-tilt'); glare.remove(); };
  }, [enabled, mode]);
}

// Something that opens under its row: it unfolds and the page makes room, and folds away again (3 Jan 2027).
//   <Unfold>{open ? <View>…</View> : null}</Unfold>
// Keeps the last thing it showed while it folds. Open from the start = simply there. A very tall one only moves as far
// as the screen can show. In a parent with a gap between its children, the gap opens and closes with it.
// The iPhone and Android apps show it at once, as before.
export function Unfold({ children, style }) {
  const has = !(children == null || children === false || (Array.isArray(children) && !children.length));
  const box = useRef(null), last = useRef(children), run = useRef(null), was = useRef(has);
  const [shown, setShown] = useState(has);
  if (has) last.current = children;
  const draw = has || shown;
  useIsoLayout(() => {
    if (was.current === has) return;
    was.current = has;
    const el = box.current;
    if (!web || calm || !el || !el.animate) { setShown(has); return; }
    const par = el.parentElement, gap = par ? parseFloat(getComputedStyle(par).rowGap) || 0 : 0;
    const from = run.current ? el.getBoundingClientRect().height : has ? 0 : Math.min(el.offsetHeight, window.innerHeight);
    if (run.current) run.current.cancel();
    const to = has ? Math.min(el.scrollHeight, window.innerHeight) : 0;
    setShown(true);
    el.style.overflow = 'hidden';
    const shut = { height: '0px', opacity: 0, marginTop: `${-gap}px` };
    const a = el.animate(has ? [{ ...shut, height: from + 'px' }, { height: to + 'px', opacity: 1, marginTop: '0px' }] : [{ height: from + 'px', opacity: 1, marginTop: '0px' }, shut],
      { duration: has ? 260 : 200, easing: 'cubic-bezier(.32,.72,0,1)', fill: has ? 'none' : 'forwards' });
    run.current = a;
    a.onfinish = () => { run.current = null; el.style.overflow = ''; if (!has) setShown(false); };
  }, [has]);
  if (!draw) return null;
  return <View ref={box} style={style}>{has ? children : last.current}</View>;
}

// A small pop when something turns on (the star on a card you start watching). Never on the way in, never off.
export function Pop({ on, children }) {
  const box = useRef(null), was = useRef(on);
  useEffect(() => {
    const turned = on && !was.current; was.current = on;
    if (!turned || calm || !web || !box.current || !box.current.animate) return;
    box.current.animate([{ transform: 'scale(.6) rotate(-24deg)' }, { transform: 'scale(1.38) rotate(6deg)', offset: 0.5 }, { transform: 'none' }], { duration: 340, easing: 'cubic-bezier(.2,.8,.2,1)' });
  }, [on]);
  return <View ref={box}>{children}</View>;
}

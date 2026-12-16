// Three stand-alone effects (15 Dec 2026). Each draws on nothing (a transparent background), so it can sit over the
// camera, a dark panel or the wanted poster. All three run on the website and in the phone app (Animated + SVG, no
// video files), and all three stand still when the phone/computer is set to "reduce motion".
//   Viewfinder      the scanner's card outline: four corner brackets that breathe and a gold scan line (2 s loop);
//                   state="success" snaps the brackets in and turns them emerald (0.4 s)
//   GoldBurst       a one-shot 1.8 s celebration: a gold shockwave ring and 18 gold / amber embers
//   celebrate()     plays a GoldBurst in the middle of the screen from anywhere (CelebrateHost sits in the root layout)
//   LightningFrame  a 3 s seamless loop round the border of a 2:3 poster: crimson and obsidian lightning with small
//                   dark-red sparks; the middle 70% is never drawn on
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Platform, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { KF, installFxStyle, reduceMotion } from './fx';

const WEB = Platform.OS === 'web';
const EMERALD = '#22C55E';

// an input range has to keep rising: nudge equal neighbours apart
const mono = arr => arr.map((v, i) => (i && v <= arr[i - 1] ? (arr[i] = arr[i - 1] + 1e-4) : v));
// the same "random" numbers every time, so an effect looks the same on every draw (and in the tests)
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ---------------------------------------------------------------------------------------------------------------
// Viewfinder
// ---------------------------------------------------------------------------------------------------------------
const CORNERS = [['tl', -1, -1], ['tr', 1, -1], ['br', 1, 1], ['bl', -1, 1]];
// one L-shaped bracket: 2px line, 6px corner, square ends
function bracketPath(L, r, sw, sx, sy) {
  const o = sw / 2, x = v => (sx < 0 ? v : L - v), y = v => (sy < 0 ? v : L - v);
  return `M ${x(o)} ${y(L)} L ${x(o)} ${y(o + r)} Q ${x(o)} ${y(o)} ${x(o + r)} ${y(o)} L ${x(L)} ${y(o)}`;
}

export function Viewfinder({ width, height = Math.round((width * 88) / 63), state = 'idle', scan = true, arm, stroke = 2, radius = 6, color = '#ffffff', gold = '#e8b85c', style }) {
  const calm = reduceMotion();
  const L = arm || Math.max(18, Math.round(Math.min(width, height) * 0.13));
  const breath = useRef(new Animated.Value(0)).current;      // 0 -> 1 -> 0 every 2 s: the brackets move 4px in and back
  const sweep = useRef(new Animated.Value(0)).current;       // the scan line, top to bottom every 2 s
  const snap = useRef(new Animated.Value(0)).current;        // 0 -> 1 with a spring on success: 8px in
  const tint = useRef(new Animated.Value(0)).current;        // white -> emerald
  const flash = useRef(new Animated.Value(0)).current;       // the edge flash, 1 -> 0
  const ok = state === 'success';

  // website: the breathing brackets and the scan line are CSS animations (the scanner needs the page's thread for reading cards)
  const css = WEB && typeof document !== 'undefined';
  if (css) installFxStyle();
  useEffect(() => {
    if (calm || ok || css) return undefined;
    const a = Animated.loop(Animated.sequence([
      Animated.timing(breath, { toValue: 1, duration: 1000, easing: Easing.inOut(Easing.sin), useNativeDriver: false }),
      Animated.timing(breath, { toValue: 0, duration: 1000, easing: Easing.inOut(Easing.sin), useNativeDriver: false })]));
    const b = scan ? Animated.loop(Animated.timing(sweep, { toValue: 1, duration: 2000, easing: Easing.inOut(Easing.quad), useNativeDriver: false })) : null;
    a.start(); b && b.start();
    return () => { a.stop(); b && b.stop(); };
  }, [ok, scan, calm]);

  useEffect(() => {
    if (!ok) {
      const back = Animated.parallel([
        Animated.timing(snap, { toValue: 0, duration: 180, easing: Easing.out(Easing.quad), useNativeDriver: false }),
        Animated.timing(tint, { toValue: 0, duration: 180, useNativeDriver: false })]);
      back.start();
      return () => back.stop();
    }
    if (calm) { tint.setValue(1); snap.setValue(1); return undefined; }
    flash.setValue(1);
    const go = Animated.parallel([
      Animated.timing(breath, { toValue: 0, duration: 90, useNativeDriver: false }),
      // stiff and lightly damped: one small overshoot, settled inside 0.4 s
      Animated.spring(snap, { toValue: 1, stiffness: 520, damping: 22, mass: 0.7, useNativeDriver: false }),
      Animated.timing(tint, { toValue: 1, duration: 140, easing: Easing.out(Easing.quad), useNativeDriver: false }),
      Animated.timing(flash, { toValue: 0, duration: 400, easing: Easing.out(Easing.cubic), useNativeDriver: false })]);
    go.start();
    return () => go.stop();
  }, [ok, calm]);

  const move = Animated.add(Animated.multiply(breath, 4), Animated.multiply(snap, 8));
  const trail = Math.max(28, Math.round(height * 0.16));
  return (
    <View pointerEvents="none" style={[{ width, height }, style]}>
      {/* the scan line: 1px of gold with a soft tail above it, hidden while a card has just been read */}
      {scan && !calm && !ok ? <View style={{ position: 'absolute', left: stroke + 3, right: stroke + 3, top: 0, bottom: 0, overflow: 'hidden', borderRadius: radius }}>
        <Animated.View style={css
          ? { position: 'absolute', left: 0, right: 0, top: -(height + trail), height: height + trail, justifyContent: 'flex-end', opacity: 0,
            animation: `${KF.sweep} 2000ms cubic-bezier(.45,0,.55,1) infinite, ${KF.sweepA} 2000ms linear infinite` }
          : { position: 'absolute', left: 0, right: 0, top: -trail, height: trail,
            opacity: sweep.interpolate({ inputRange: [0, 0.08, 0.88, 1], outputRange: [0, 1, 1, 0] }),
            transform: [{ translateY: sweep.interpolate({ inputRange: [0, 1], outputRange: [0, height + trail] }) }] }}>
          <Svg width="100%" height={trail} preserveAspectRatio="none" viewBox={`0 0 10 ${trail}`}>
            <Defs><LinearGradient id="vf-trail" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={gold} stopOpacity="0" /><Stop offset="0.7" stopColor={gold} stopOpacity="0.07" /><Stop offset="1" stopColor={gold} stopOpacity="0.2" />
            </LinearGradient></Defs>
            <Rect x="0" y="0" width="10" height={trail - 1} fill="url(#vf-trail)" />
            <Rect x="0" y={trail - 1} width="10" height="1" fill={gold} opacity="0.75" />
          </Svg>
        </Animated.View>
      </View> : null}
      {/* the edge flash on success: an emerald line round the card that fades out */}
      <Animated.View style={{ position: 'absolute', left: 8, top: 8, right: 8, bottom: 8, borderRadius: radius + 2, borderWidth: 1.5, borderColor: EMERALD,
        backgroundColor: 'rgba(34,197,94,0.10)', opacity: flash.interpolate({ inputRange: [0, 1], outputRange: [0, 0.9] }),
        ...(WEB ? { boxShadow: '0 0 18px rgba(34,197,94,0.55), inset 0 0 22px rgba(34,197,94,0.22)' } : null) }} />
      {CORNERS.map(([id, sx, sy]) => {
        const d = bracketPath(L, radius, stroke, sx, sy);
        return (
          <View key={id} style={[{ position: 'absolute', width: L, height: L, [sx < 0 ? 'left' : 'right']: 0, [sy < 0 ? 'top' : 'bottom']: 0 },
            css && !calm && !ok ? { animation: `${KF.breath[id]} 2000ms cubic-bezier(.37,0,.63,1) infinite` } : null]}>
          <Animated.View style={{ width: L, height: L,
            transform: [{ translateX: Animated.multiply(move, -sx) }, { translateY: Animated.multiply(move, -sy) }] }}>
            <Animated.View style={{ position: 'absolute', opacity: tint.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }}>
              <Svg width={L} height={L}><Path d={d} stroke={color} strokeWidth={stroke} fill="none" strokeLinecap="butt" /></Svg>
            </Animated.View>
            <Animated.View style={{ position: 'absolute', opacity: tint }}>
              <Svg width={L} height={L}><Path d={d} stroke={EMERALD} strokeWidth={stroke} fill="none" strokeLinecap="butt" /></Svg>
            </Animated.View>
          </Animated.View>
          </View>
        );
      })}
    </View>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// GoldBurst
// ---------------------------------------------------------------------------------------------------------------
const GOLDS = ['#e2b23f', '#f3cc6a', '#c99a2e', '#ffb347', '#f59e2e', '#ffd27a'];     // brushed gold and warm amber only
const SPARKS = (() => {
  const r = rng(1808);
  return Array.from({ length: 18 }, (_, i) => {
    const ang = ((i + r() * 0.7 - 0.35) / 18) * Math.PI * 2;
    return { ang, reach: 0.27 + r() * 0.2, fall: 0.02 + r() * 0.05, delay: r() * 0.08, life: 0.62 + r() * 0.3, len: 5 + Math.round(r() * 5), thin: r() < 0.45 ? 1.5 : 2,
      col: GOLDS[Math.floor(r() * GOLDS.length)] };
  });
})();

// playKey: change it to play again. onDone fires when the 1.8 s are up.
export function GoldBurst({ size = 240, playKey = 0, onDone, style }) {
  const t = useRef(new Animated.Value(0)).current;
  const [live, setLive] = useState(false);
  useEffect(() => {
    if (reduceMotion()) { onDone && onDone(); return undefined; }
    t.setValue(0); setLive(true);
    const a = Animated.timing(t, { toValue: 1, duration: 1800, easing: Easing.linear, useNativeDriver: false });
    a.start(({ finished }) => { if (finished) { setLive(false); onDone && onDone(); } });
    return () => a.stop();
  }, [playKey]);
  if (!live) return <View pointerEvents="none" style={[{ width: size, height: size }, style]} />;
  const mid = size / 2;
  // a ring that grows from the centre: fast out, slowing, gone by `end`
  const ring = (start, end, max, w, col, peak) => {
    const steps = [0, 0.18, 0.4, 0.65, 1], ease = k => 1 - Math.pow(1 - k, 3);
    const D = t.interpolate({ inputRange: steps.map(k => start + (end - start) * k), outputRange: steps.map(k => 10 + (max - 10) * ease(k)), extrapolate: 'clamp' });
    const at = D.interpolate({ inputRange: [0, max], outputRange: [mid, mid - max / 2] });
    return <Animated.View style={{ position: 'absolute', width: D, height: D, borderRadius: max, borderWidth: w, borderColor: col, left: at, top: at,
      opacity: t.interpolate({ inputRange: mono([0, start, start + 0.02, start + (end - start) * 0.45, end, 1]), outputRange: [0, 0, peak, peak * 0.85, 0, 0], extrapolate: 'clamp' }) }} />;
  };
  return (
    <View pointerEvents="none" style={[{ width: size, height: size }, style]}>
      {/* a small hot core where it starts */}
      <Animated.View style={{ position: 'absolute', left: mid - 9, top: mid - 9, width: 18, height: 18, borderRadius: 9, backgroundColor: '#ffe2a0',
        opacity: t.interpolate({ inputRange: [0, 0.03, 0.16, 1], outputRange: [0, 0.95, 0, 0] }),
        transform: [{ scale: t.interpolate({ inputRange: [0, 0.16, 1], outputRange: [0.4, 2.4, 2.4] }) }],
        ...(WEB ? { boxShadow: '0 0 18px rgba(255,200,110,0.9)' } : null) }} />
      {/* the shockwave: a bright gold line with a darker gold rim inside it and a thin pale edge, like turned metal */}
      {ring(0, 0.5, size * 0.9, 2.5, '#f3cc6a', 1)}
      {ring(0, 0.5, size * 0.9 - 6, 1, '#8a6a1f', 0.8)}
      {ring(0.005, 0.5, size * 0.9 + 4, 1, 'rgba(255,240,200,0.9)', 0.7)}
      {ring(0.09, 0.62, size * 0.66, 1, '#e2b23f', 0.5)}
      {SPARKS.map((s, i) => {
        const a = s.delay, z = Math.min(1, s.delay + s.life), cx = Math.cos(s.ang), cy = Math.sin(s.ang), R = s.reach * size;
        // drag: most of the distance is covered early, then it drifts and sinks a little
        const ks = [0, 0.15, 0.35, 0.6, 1], dist = [0.06, 0.52, 0.8, 0.94, 1];
        const inp = ks.map(k => a + (z - a) * k);
        return (
          <Animated.View key={i} style={{ position: 'absolute', left: mid - s.len / 2, top: mid - s.thin / 2, width: s.len, height: s.thin, borderRadius: s.thin, backgroundColor: s.col,
            opacity: t.interpolate({ inputRange: mono([0, a, a + 0.03, a + (z - a) * 0.55, z, 1]), outputRange: [0, 0, 1, 0.9, 0, 0], extrapolate: 'clamp' }),
            transform: [
              { translateX: t.interpolate({ inputRange: inp, outputRange: dist.map(k => cx * R * k), extrapolate: 'clamp' }) },
              { translateY: t.interpolate({ inputRange: inp, outputRange: dist.map((k, j) => cy * R * k + s.fall * size * ks[j] * ks[j]), extrapolate: 'clamp' }) },
              { rotate: `${(s.ang * 180) / Math.PI}deg` },
              { scaleX: t.interpolate({ inputRange: [a, z], outputRange: [1.5, 0.35], extrapolate: 'clamp' }) }] }} />
        );
      })}
    </View>
  );
}

// celebrate(): one burst in the middle of the screen, over whatever is showing. Nothing can be tapped through it less
// easily: it never takes a touch.
let fire = null;
export function celebrate() { if (fire) fire(); }
export function CelebrateHost() {
  const [n, setN] = useState(0);
  useEffect(() => { fire = () => setN(x => x + 1); return () => { fire = null; }; }, []);
  if (!n) return null;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', zIndex: 9999 }}>
      <GoldBurst key={n} size={300} playKey={n} onDone={() => setN(x => (x === n ? 0 : x))} />
    </View>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// LightningFrame
// ---------------------------------------------------------------------------------------------------------------
const BEATS = 6;                 // six strikes in the 3 s loop, one every half second
// a point `s` px along the middle of the border band (clockwise from the top-left), pushed `off` px outwards
function onBand(s, off, W, H, bx, by) {
  const x0 = bx / 2, y0 = by / 2, w = W - bx, h = H - by, P = 2 * (w + h);
  s = ((s % P) + P) % P;
  if (s < w) return [x0 + s, y0 - off];
  if (s < w + h) return [x0 + w + off, y0 + (s - w)];
  if (s < 2 * w + h) return [x0 + w - (s - w - h), y0 + h + off];
  return [x0 - off, y0 + h - (s - 2 * w - h)];
}
function boltSet(seed, W, H, bx, by) {
  const r = rng(seed), P = 2 * (W - bx + H - by), amp = Math.min(bx, by) / 2 - 2.5, out = [];
  const count = 5 + Math.floor(r() * 3);
  for (let b = 0; b < count; b++) {
    const s0 = ((b + r() * 0.8) / count) * P, len = P * (0.07 + r() * 0.1), stepLen = 7 + r() * 5;
    let d = '', off = (r() - 0.5) * amp;
    const forks = [];
    for (let s = 0, i = 0; s <= len; s += stepLen * (0.6 + r() * 0.8), i++) {
      off = Math.max(-amp, Math.min(amp, off + (r() - 0.5) * amp * 1.5));
      const edge = Math.min(1, s / 14, (len - s) / 14);            // thin ends: a bolt starts and ends on the band's middle
      const [x, y] = onBand(s0 + s, off * edge, W, H, bx, by);
      d += `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)} `;
      if (i > 1 && r() < 0.22) {
        const dir = off > 0 ? -1 : 1, [fx, fy] = onBand(s0 + s + 5 + r() * 6, Math.max(-amp, Math.min(amp, off + dir * amp * (0.7 + r() * 0.5))), W, H, bx, by);
        forks.push(`M${x.toFixed(1)} ${y.toFixed(1)} L${fx.toFixed(1)} ${fy.toFixed(1)}`);
      }
    }
    out.push({ d, forks: forks.join(' ') });
  }
  return out;
}

// width x height should be 2:3. inner = how much of the middle stays clear (0.7 = the middle 70% each way).
export function LightningFrame({ width, height = Math.round(width * 1.5), inner = 0.7, style }) {
  const calm = reduceMotion();
  const bx = (width * (1 - inner)) / 2, by = (height * (1 - inner)) / 2, band = Math.min(bx, by);
  const sets = useMemo(() => Array.from({ length: BEATS }, (_, i) => boltSet(4100 + i * 97, width, height, band, band)), [width, height, band]);
  const sparks = useMemo(() => {
    const r = rng(733), w = width - band, h = height - band, P = 2 * (w + h);
    return Array.from({ length: 16 }, () => {
      const [x, y] = onBand(r() * P, (r() - 0.5) * (band - 14), width, height, band, band);
      const start = 0.02 + r() * 0.4, life = 0.4 + r() * 0.16;
      return { x, y, start, end: start + life, dx: (r() - 0.5) * 6, dy: (r() - 0.5) * 6 - 3, size: 2 + Math.round(r() * 2), col: r() < 0.5 ? '#8b0f1a' : '#c2182b' };
    });
  }, [width, height, band]);
  const t = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (calm) return undefined;
    const a = Animated.loop(Animated.timing(t, { toValue: 1, duration: 3000, easing: Easing.linear, useNativeDriver: false }));
    a.start();
    return () => a.stop();
  }, [calm]);
  const layer = (bolts, k) => (
    <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
      {bolts.map((b, i) => (
        <React.Fragment key={i}>
          {/* a faint red glow, then obsidian so the bolt keeps a clean dark edge on parchment, then the crimson and a hot core */}
          <Path d={b.d} stroke="#c8102e" strokeOpacity="0.16" strokeWidth={10 * k} strokeLinejoin="round" fill="none" />
          <Path d={b.d} stroke="#0a0204" strokeWidth={5.6 * k} strokeLinejoin="miter" strokeLinecap="square" fill="none" />
          {b.forks ? <Path d={b.forks} stroke="#0a0204" strokeWidth={3.8 * k} strokeLinecap="square" fill="none" /> : null}
          <Path d={b.d} stroke="#e11d2e" strokeWidth={2.4 * k} strokeLinejoin="miter" strokeLinecap="square" fill="none" />
          {b.forks ? <Path d={b.forks} stroke="#d01a2a" strokeWidth={1.5 * k} strokeLinecap="square" fill="none" /> : null}
          <Path d={b.d} stroke="#ffc2c8" strokeWidth={0.8 * k} strokeLinejoin="miter" fill="none" />
        </React.Fragment>
      ))}
    </Svg>
  );
  const k = Math.max(0.7, Math.min(1.4, width / 280));
  // the thin frame the lightning runs along: a dark line with a crimson hair inside it, pulsing with the strikes
  const pulseIn = Array.from({ length: BEATS * 2 + 1 }, (_, i) => i / (BEATS * 2));
  const frame = (
    <Animated.View style={{ position: 'absolute', left: band / 2 - 1, top: band / 2 - 1, right: band / 2 - 1, bottom: band / 2 - 1, borderWidth: 2, borderColor: '#0a0204',
      opacity: calm ? 0.85 : t.interpolate({ inputRange: pulseIn, outputRange: pulseIn.map((_, i) => (i % 2 ? 0.95 : 0.55)) }) }}>
      <View style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, borderWidth: 1, borderColor: '#7a0c18' }} />
    </Animated.View>
  );
  if (calm) return <View pointerEvents="none" style={[{ width, height }, style]}>{frame}<View style={{ position: 'absolute', opacity: 0.9 }}>{layer(sets[0], k)}</View></View>;
  return (
    <View pointerEvents="none" style={[{ width, height }, style]}>
      {frame}
      {sets.map((bolts, i) => {
        // each set strikes on its own beat: on in a blink, a flicker, then it dies away before the next one
        const b = (i + 0.12) / BEATS, w = 1 / BEATS;
        return (
          <Animated.View key={i} style={{ position: 'absolute', left: 0, top: 0,
            opacity: t.interpolate({ inputRange: mono([0, b - 0.004, b, b + w * 0.14, b + w * 0.22, b + w * 0.34, b + w * 0.62, b + w * 0.86, 1]),
              outputRange: [0, 0, 1, 0.95, 0.35, 0.9, 0.45, 0, 0], extrapolate: 'clamp' }) }}>
            {layer(bolts, k)}
          </Animated.View>
        );
      })}
      {sparks.map((s, i) => (
        <Animated.View key={i} style={{ position: 'absolute', left: s.x - s.size / 2, top: s.y - s.size / 2, width: s.size, height: s.size, backgroundColor: s.col,
          borderWidth: 0.5, borderColor: '#1a0306',
          opacity: t.interpolate({ inputRange: mono([0, s.start, s.start + 0.05, s.end - 0.12, s.end, 1]), outputRange: [0, 0, 1, 0.8, 0, 0] }),
          transform: [
            { translateX: t.interpolate({ inputRange: [s.start, s.end], outputRange: [0, s.dx], extrapolate: 'clamp' }) },
            { translateY: t.interpolate({ inputRange: [s.start, s.end], outputRange: [0, s.dy], extrapolate: 'clamp' }) },
            { rotate: '45deg' }] }} />
      ))}
    </View>
  );
}

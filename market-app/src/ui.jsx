import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ToastHost } from './toast';
import { Animated, Easing, Modal, PanResponder, Platform, Pressable, ScrollView, Text, TextInput, View, StyleSheet, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import Ionicons from '@expo/vector-icons/Ionicons';
import Svg, { Path, Circle, Line, Defs, LinearGradient, RadialGradient, Stop, Rect, Polygon } from 'react-native-svg';
import { CARD, F, METAL, R, RAISED, WELL, sheen, snap, useTheme } from './theme';
import { router } from 'expo-router';
import { link } from './link';
import { artFallback, enImage, jpImage, ownImage, tcgImage } from './data';
import { useModalPause } from './modal';
import { useNear } from './near';
import { useWide } from './layout';
import { useHoldToZoom } from './zoom';
import { EdgeSheen, KF, Pop, Pulse, Reveal, installFxStyle, reduceMotion, useCountUp, useEnter, useTilt } from './fx';
import { pressed } from './a11y';
import { pathOf, smoothHeights, useLineMorph } from './linemorph';

// Text. head = extra-bold for titles and big figures.
// Sizes snap to the type scale in theme.js (raw = exact size, for text that is fitted to its space).
// Figures are tabular so prices line up in columns; big text is set a little tighter.
export function T({ style, serif, head, caps, w, mute, mono, raw, size, children, ...p }) {
  const c = useTheme();
  const fs = raw ? (size || 15) : snap(size || 15);
  // weight rule (15 Dec 2026): SemiBold only from heading size (17) up and for explicit bold; smaller "semi" text is Medium
  const font = mono ? F.mono : head || serif ? F.head : w === 'bold' ? F.bold : w === 'semi' ? (fs >= 17 ? F.semi : F.medium) : w === 'medium' ? F.medium : F.text;
  return <Text {...p} style={[{ color: mute ? c.mute : c.ink, fontFamily: font, fontSize: fs, fontVariant: ['tabular-nums'] },
    fs >= 20 && !mono ? { letterSpacing: -fs * 0.025 } : null,
    caps ? { textTransform: 'uppercase', letterSpacing: 0.8 } : null, style]}>{children}</Text>;
}

export function Chip({ on, onPress, children, style }) {
  const c = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" {...pressed(on)}
      hitSlop={4} style={({ pressed }) => [{ minHeight: 36, paddingHorizontal: 14, borderRadius: 999, alignItems: 'center', justifyContent: 'center', borderWidth: 1, transform: [{ scale: pressed ? 0.97 : 1 }],
        borderColor: on ? c.strong : 'transparent', backgroundColor: on ? c.raise : pressed ? c.fillHi : c.fill }, on ? { boxShadow: RAISED } : null, style]}>
      <Text style={{ color: on ? c.ink : c.label, fontFamily: F.medium, fontSize: 13 }}>{children}</Text>
    </Pressable>
  );
}

// Buttons (15 Dec 2026): an 8px rectangle, not a pill. The main action is solid brass with dark text, and there is
// one per screen; ghost = a raised grey button with a thin edge; danger = red text and edge.
// disabled: plain grey with grey text, so it reads as "not yet" rather than a faded version of the real button.
// small = 36px high, for a button that sits in a row of chips.
export function Button({ onPress, children, ghost, danger, style, disabled, icon, lead, leadOn, small, ...rest }) {
  const c = useTheme();
  const main = !ghost && !danger && !disabled;
  // the icon leads the words, as everywhere else in the app; only an open/close arrow follows them (2 Jan 2027)
  const after = icon && /^(chevron|arrow)/.test(icon) ? icon : null, front = lead || (after ? null : icon);
  const fg = disabled ? c.faint : danger ? c.down : main ? c.onBrand : c.ink;
  return (
    <Pressable {...rest} onPress={onPress} disabled={disabled} accessibilityRole="button" aria-disabled={!!disabled}
      style={({ pressed, hovered }) => [{ minHeight: small ? 36 : 48, paddingHorizontal: small ? 14 : 20, borderRadius: R.md, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8, borderWidth: 1, transform: [{ scale: pressed ? 0.98 : 1 }],
        backgroundColor: disabled ? c.soft : main ? c.brand : pressed || hovered ? c.raise : c.soft,
        borderColor: disabled ? c.soft : main ? 'transparent' : danger ? 'rgba(255,106,92,0.45)' : 'rgba(255,250,240,0.09)' },
        main ? { ...(pressed ? METAL.down : hovered ? METAL.hover : METAL.rest), boxShadow: METAL.edge, borderWidth: 0 } : disabled ? null : { boxShadow: RAISED }, style]}>
      {front ? <Pop on={!!leadOn}><Ionicons name={front} size={small ? 15 : 18} color={leadOn && !main ? c.gold : fg} /></Pop> : null}
      <Text style={{ color: fg, fontFamily: main ? F.semi : F.medium, fontSize: small ? 13 : 15 }}>{children}</Text>
      {after ? <Ionicons name={after} size={small ? 15 : 17} color={fg} /> : null}
    </Pressable>
  );
}

export function Field({ label, style, ...p }) {
  const c = useTheme();
  const [focus, setFocus] = useState(false);
  return (
    <View style={[{ gap: 6, flexGrow: 1, flexBasis: 140 }, style]}>
      <T size={13} mute>{label}</T>
      <TextInput placeholderTextColor={c.mute} keyboardAppearance="dark" accessibilityLabel={label} {...p} onFocus={e => { setFocus(true); p.onFocus?.(e); }} onBlur={e => { setFocus(false); p.onBlur?.(e); }}
        style={{ minHeight: 48, paddingHorizontal: 14, borderRadius: R.md, borderWidth: 1, borderColor: focus ? c.mute : c.edge,
          backgroundColor: c.inset, boxShadow: focus ? '0 0 0 3px rgba(244,242,237,0.08)' : WELL, color: c.ink, fontFamily: F.text, fontSize: 16, outlineStyle: 'none' }} />
    </View>
  );
}

export function SearchBar({ value, onChangeText, placeholder, right, autoFocus, inputRef, onSubmitEditing, onKeyPress, hint }) {
  const c = useTheme();
  const [focus, setFocus] = useState(false);
  return (
    <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, borderRadius: R.md, borderWidth: 1, borderColor: focus ? c.mute : c.line, backgroundColor: c.fill, boxShadow: focus ? '0 0 0 3px rgba(244,242,237,0.08)' : 'none', paddingHorizontal: 14 }}>
        <Ionicons name="search" size={18} color={c.mute} />
        <TextInput ref={inputRef} value={value} onChangeText={onChangeText} onSubmitEditing={onSubmitEditing} onKeyPress={onKeyPress} onFocus={() => setFocus(true)} onBlur={() => setFocus(false)} placeholder={placeholder} placeholderTextColor={c.mute} autoFocus={autoFocus}
          autoCorrect={false} autoCapitalize="none" returnKeyType="search" keyboardAppearance="dark"
          style={{ flex: 1, color: c.ink, fontFamily: F.text, fontSize: 16, minHeight: 44, outlineStyle: 'none' }} />
        {value ? <Pressable onPress={() => onChangeText('')} hitSlop={12} accessibilityLabel="Clear search"><Ionicons name="close-circle" size={20} color={c.mute} /></Pressable>
          : hint ? <View style={{ paddingHorizontal: 7, paddingVertical: 2, borderRadius: 4, borderWidth: 1, borderColor: c.edge }}><T size={11} mute mono>{hint}</T></View> : null}
      </View>
      {right}
    </View>
  );
}

// Small rounded dropdown ("1 Month ▾"); the choices open in a bottom sheet
export function Select({ value, options, onChange, label, style }) {
  const c = useTheme();
  const [open, setOpen] = useState(false);
  const cur = options.find(o => o[0] === value);
  return (
    <>
      <Pressable onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={`${label || 'Choose'}: ${cur?.[1]}`}
        style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', minHeight: 36, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: 'transparent', backgroundColor: pressed ? c.fillHi : c.fill }, style]}>
        <T w="medium" size={13}>{cur?.[1]}</T>
        <Ionicons name="chevron-down" size={14} color={c.mute} />
      </Pressable>
      <Sheet open={open} onClose={() => setOpen(false)} title={label} maxWidth={420}>
        <View style={{ marginHorizontal: -8 }}>
          {options.map(([v, l]) => (
            <Pressable key={String(v)} onPress={() => { onChange(v); setOpen(false); }} accessibilityRole="button" {...pressed(v === value)}
              style={({ pressed, hovered }) => ({ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8, minHeight: 48, borderRadius: 8, backgroundColor: pressed || hovered ? c.soft : 'transparent' })}>
              <T w={v === value ? 'medium' : 'text'} size={15}>{l}</T>
              {v === value ? <Ionicons name="checkmark" size={20} color={c.ink} /> : null}
            </Pressable>
          ))}
        </View>
      </Sheet>
    </>
  );
}

// A small up/down triangle drawn as a shape (the ▲▼ letters sat above the line of the figures beside them)
export function Tri({ up, color, size = 8 }) {
  const h = Math.round(size * 0.82);
  return <Svg width={size} height={h} accessible={false}><Polygon points={up ? `0,${h} ${size / 2},0 ${size},${h}` : `0,0 ${size},0 ${size / 2},${h}`} fill={color} /></Svg>;
}

// A change: triangle + figure in green (up) or red (down), in the same type as prices (not mono), one decimal.
// pct = the percentage; text = something else to show after the triangle instead.
export function Delta({ pct, text, size = 13, w = 'medium', style, label }) {
  const c = useTheme();
  const up = pct > 0, col = up ? c.up : c.down;
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 4 }, style]} accessibilityLabel={label || `${up ? 'up' : 'down'} ${Math.abs(pct).toFixed(1)} percent`}>
      <Tri up={up} color={col} size={Math.max(7, Math.round(size * 0.6))} />
      <T w={w} size={size} style={{ color: col }}>{text != null ? text : Math.abs(pct).toFixed(1) + '%'}</T>
    </View>
  );
}

// "▲ 2.4%" in green, "▼ …" in red
export function ChangePill({ now, then, size = 13 }) {
  if (now == null || !then) return null;
  const p = ((now - then) / then) * 100;
  if (Math.abs(p) < 0.05) return null;
  return <Delta pct={p} size={size} style={{ alignSelf: 'center' }} />;
}

// Price as plain bold text (kept under its old name so screens didn't need renaming)
export function Bounty({ children, size = 15, style }) {
  return <T w="bold" size={size} style={style}>{children}</T>;
}

export function Choice({ label, value, options, onChange, style }) {
  return (
    <View style={[{ gap: 6, flexBasis: '100%' }, style]}>
      <T size={12.5} mute>{label}</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {options.map(o => { const [v, l] = Array.isArray(o) ? o : [o, o]; return <Chip key={String(v)} on={value === v} onPress={() => onChange(v)}>{l}</Chip>; })}
      </View>
    </View>
  );
}

// The card's picture: your photo, else OneMate's own copy (img.onemate.au), else TCGplayer's image
// (Bandai's through the resizer for Japanese cards), else the regular printing's or Bandai's picture when
// TCGplayer has none yet, else the card number. Each one that won't load moves on to the next;
// a Japanese picture is tried once more through the resizer's second address.
// tilt (15 Dec 2026): on a computer the picture leans towards the mouse with a foil glare (the card page's big picture)
const TILE_W = 140;       // card tiles this wide or less use the middle picture size
// hero (30 Dec 2026): the one big picture of a card's own page; a tapped card's picture travels to it (src/morph.js)
export function CardArt({ k, photo, num, label, width, qty, big, noZoom, tilt, hero }) {
  const c = useTheme();
  // hold the picture to see it big (src/zoom.jsx)
  const box = useRef(null), me = useRef(null);
  me.current = { k, photo, num, label };
  useHoldToZoom(box, me, !noZoom && !!(k || photo));
  useTilt(box, !!tilt && !!(k || photo), tilt === 'drag' ? 'drag' : 'pan');      // 'drag': it follows a finger any way; otherwise only a sideways drag, so the page still scrolls
  const [failed, setFailed] = useState(0);
  const jp = !!k && k.startsWith('j:');
  // English cards with no TCGplayer picture yet: the regular printing's picture, then Bandai's
  // a tile is a third of the big picture's size: the middle size is plenty there (30 Dec 2026)
  const own = ownImage(k, big && width <= TILE_W ? 'm' : big);   // known only once card_images.json has loaded, so it's a dependency below
  const [chain, fbAt] = useMemo(() => {
    if (photo) return [[photo], 99];
    const sz = big ? 400 : 200;
    const fb = !jp && k && artFallback.get(k);
    const mine = [own, tcgImage(k, sz)].filter(Boolean);
    return [[...mine, ...(jp ? [jpImage(k, sz, true)]
        : [fb && fb.gold ? ownImage(fb.k, big) : null, fb && fb.k ? tcgImage(fb.k, sz) : null, fb && fb.en ? enImage(num, sz) : null])].filter(Boolean), mine.length];
  }, [photo, k, num, big, jp, own]);
  useEffect(() => { setFailed(0); }, [k, own]);
  // a gold DON!! showing its plain version's picture (its own pictures all failed): marked gold
  const goldStandIn = !photo && !jp && !!k && !!(artFallback.get(k) || {}).gold && failed >= fbAt;
  // Big pictures: the small one (already saved on the phone from the list you came from) shows at once
  // underneath, then the sharp one fades in over it. Japanese pictures are fetched from Bandai in Japan
  // through the resizer, so the big one can take a few seconds the first time.
  const under = useMemo(() => {
    if (!big || photo || !k) return null;
    const fb = !jp && artFallback.get(k);
    if (fb && fb.gold) return null;          // gold stand-in: no blurry plain picture underneath
    return [ownImage(k, false), tcgImage(k, 200),
      ...(jp ? [jpImage(k, 200, true)] : [fb && fb.k ? tcgImage(fb.k, 200) : null, fb && fb.en ? enImage(num, 200) : null])].filter(Boolean);
  }, [photo, k, num, big, jp]);
  const [underFailed, setUnderFailed] = useState(0);
  useEffect(() => { setUnderFailed(0); }, [k]);
  const near = useNear(box);
  const src = near ? chain[failed] || null : null;
  const usrc = near && under ? under[underFailed] || null : null;
  return (
    <View ref={box} dataSet={{ art: k || '', ...(hero ? { hero: k || '' } : null) }} style={[{ width, aspectRatio: 63 / 88, borderRadius: Math.max(4, width / 20), overflow: 'hidden', backgroundColor: c.soft,
      alignItems: 'center', justifyContent: 'center', padding: 6 },
      { boxShadow: big && width > 170 ? '0 2px 6px rgba(0,0,0,0.45), 0 22px 48px rgba(0,0,0,0.6)' : width >= 80 ? '0 1px 3px rgba(0,0,0,0.5), 0 10px 22px rgba(0,0,0,0.38)' : '0 1px 3px rgba(0,0,0,0.55)' }]}>
      {usrc ? <Image alt="" source={{ uri: usrc }} style={StyleSheet.absoluteFill} contentFit="cover" transition={0} onError={() => setUnderFailed(f => f + 1)}
          loading="eager" priority="high" accessible={false} /> : null}
      {src ? <Image alt={label || num || ''} key={src} source={{ uri: src }} style={StyleSheet.absoluteFill} contentFit="cover" transition={big ? 120 : 160} onError={() => setFailed(f => f + 1)}
          loading="eager" priority={big ? 'high' : 'normal'} />
        : usrc || !near ? null : width >= 80 ? <>
            <T head size={big ? Math.min(20, width / 7) : Math.min(15, width / 7)} style={{ textAlign: 'center', color: c.mute }} numberOfLines={2}>{num || '★'}</T>
            {label ? <T size={11} mute style={{ textAlign: 'center', marginTop: 4 }}>{label}</T> : null}
          </> : <Ionicons name="image-outline" size={16} color={c.mute} />}
      {goldStandIn && src ? <>
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(212,166,58,0.22)', borderWidth: Math.max(2, width / 28), borderColor: '#d4a63a', borderRadius: Math.max(4, width / 20) }]} />
        <View pointerEvents="none" style={{ position: 'absolute', bottom: Math.max(4, width / 14), alignSelf: 'center', backgroundColor: '#d4a63a', borderRadius: 4, paddingHorizontal: width >= 80 ? 6 : 3, paddingVertical: 1 }}>
          <Text style={{ color: '#1a1405', fontFamily: F.mono, fontWeight: '700', fontSize: width >= 80 ? 11 : 8 }}>{width >= 120 ? 'GOLD · stand-in' : 'GOLD'}</Text>
        </View>
      </> : null}
      {/* a faint 1px edge on top of the picture, so a dark card doesn't melt into the page (14 Dec 2026) */}
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: Math.max(4, width / 20), borderWidth: 1, borderColor: 'rgba(255,250,240,0.10)' }]} />
      {qty > 1 ? <View style={{ position: 'absolute', top: 4, right: 4, backgroundColor: 'rgba(10,10,9,0.85)', borderRadius: 999, paddingHorizontal: 6, paddingVertical: 1 }}>
        <Text style={{ color: c.ink, fontFamily: F.mono, fontSize: 11 }}>×{qty}</Text></View> : null}
    </View>
  );
}

// "A$2,911.40" → small "A$" + big "2,911" + ".40"
export function BigMoney({ text, size = 42 }) {
  const c = useTheme();
  const m = /^([^\d]*)([\d,]+)(\.\d+)?$/.exec(text || '') || [null, '', text, ''];
  // 15 Dec 2026: the figure rolls to its new value instead of jumping (and settles into place when the page opens)
  const dec = m[3] ? m[3].length - 1 : 0;
  const target = m[0] ? Number(m[2].replace(/,/g, '') + (m[3] || '')) : null;
  const shown = useCountUp(target);
  let whole = m[2], cents = m[3];
  if (m[0] && typeof shown === 'number' && shown !== target) {
    const [a, b] = Math.max(0, shown).toFixed(dec).split('.');
    whole = a.replace(/\B(?=(\d{3})+(?!\d))/g, ','); cents = b ? '.' + b : '';
  }
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start' }} accessibilityLabel={text}>
      <T w="medium" size={Math.round(size * 0.48)} mute style={{ marginTop: Math.round(size * 0.14), marginRight: 3 }}>{m[1]}</T>
      <T w="medium" size={size} style={{ letterSpacing: -size / 30 }}>{whole}</T>
      {cents ? <T w="medium" size={size} style={{ letterSpacing: -size / 30, color: c.dim }}>{cents}</T> : null}
    </View>
  );
}

// ▲ A$0.71 (5.3%) in green, ▼ … in red; nothing when flat
// roll: the figures run to their new value when the period changes (Home)
export function Change({ now, then, aud, size = 14, pctOnly, roll }) {
  const ok = now != null && then != null && !!then;
  const was = useCountUp(roll && ok ? then : null, 380);
  if (!ok) return null;
  const d = now - (roll && typeof was === 'number' ? was : then), p = (d / (now - d)) * 100;
  if (Math.abs(p) < 0.05) return null;
  return <Delta pct={p} size={size} text={pctOnly ? null : `${aud(Math.abs(d))} (${Math.abs(p).toFixed(1)}%)`} />;
}

const DAY = 86400000;
const shortDate = t => new Date(t).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });

// Two to four choices side by side; the raised part slides to the one you pick (3 Jan 2027).
// fill: each takes an equal share of the width. options: [value, label, spoken label?]
export function Segmented({ value, options, onChange, label, fill, height = 34, size = 13, style }) {
  const c = useTheme(), at = useRef({}), [box, setBox] = useState(null);
  const put = (v, move) => { const b = at.current[v]; if (b) setBox(o => (o && o.x === b.x && o.w === b.w ? o : { ...b, move: !!o && move })); };
  useEffect(() => { put(value, true); }, [value]);
  const slide = Platform.OS === 'web' && box && box.move && !reduceMotion() ? { transitionProperty: 'transform, width', transitionDuration: '260ms', transitionTimingFunction: 'cubic-bezier(.32,.72,0,1)' } : null;
  return (
    <View style={[{ flexDirection: 'row', padding: 3, borderRadius: R.md, backgroundColor: c.fill }, style]} accessibilityRole="tablist" accessibilityLabel={label}>
      {box ? <View pointerEvents="none" testID="seg-thumb" style={[{ position: 'absolute', left: 0, top: 3, bottom: 3, width: box.w, transform: [{ translateX: box.x }], borderRadius: 8, backgroundColor: c.raise, boxShadow: RAISED }, slide]} /> : null}
      {options.map(([v, l, a11y]) => {
        const on = v === value;
        return (
          <Pressable key={v} onPress={() => onChange(v)} accessibilityRole="tab" aria-selected={on} accessibilityLabel={a11y || l} hitSlop={4}
            onLayout={e => { const { x, width } = e.nativeEvent.layout; at.current[v] = { x, w: width }; if (v === value) put(v, false); }}
            style={({ pressed: down }) => ({ ...(fill ? { flex: 1, minWidth: 52 } : { minWidth: 44, paddingHorizontal: 10 }), height, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: down && !on ? c.fill : on && !box ? c.raise : 'transparent' })}>
            <T w="medium" size={size} style={{ color: on ? c.ink : c.mute }}>{l}</T>
          </Pressable>
        );
      })}
    </View>
  );
}

// Value chart: one thin line, green when the period ends up, red when it ends down, with a dotted line
// at the starting value. Drag across it to read any day. values: oldest first, one per day ending today.
let chartN = 0;
export function GlowChart({ values, width, height = 230, fmt }) {
  const c = useTheme();
  const [sel, setSel] = useState(null);
  const gid = useMemo(() => `gc${++chartN}`, []);
  const dotIn = useEnter(true, 220, 760);
  const ready = !!width && values.length >= 2;
  const going = useLineMorph(ready ? (() => { const a = Math.min(...values), b = Math.max(...values), s = b - a || b * 0.05 || 1, bot = height - 8; return smoothHeights(values.map(v => bot - ((bot - 24) * (v - a)) / s)); })() : null,
    ready && values[values.length - 1] >= values[0] ? c.up : c.down, `${Math.round(width)}x${height}`);
  if (!ready) return <View style={{ height: height + 26 }} />;
  const n = values.length, i = sel == null ? n - 1 : sel;
  const lo = Math.min(...values), hi = Math.max(...values), span = hi - lo || hi * 0.05 || 1;
  const Tp = 24, B = height - 8, X = k => (k / (n - 1)) * width, Y = v => B - ((B - Tp) * (v - lo)) / span;
  let d = `M${X(0)},${Y(values[0])}`;
  for (let k = 1; k < n; k++) { const x0 = X(k - 1), x1 = X(k), xm = (x0 + x1) / 2; d += ` C${xm},${Y(values[k - 1])} ${xm},${Y(values[k])} ${x1},${Y(values[k])}`; }
  const col = values[n - 1] >= values[0] ? c.up : c.down;
  const px = X(i), py = Y(values[i]), when = Date.now() - (n - 1 - i) * DAY;
  // on its way from one range to another (src/linemorph.js)
  const gone = going && sel == null ? going : null, line = gone ? pathOf(gone.hs, 0, width) : d, ink = gone ? gone.col : col, y0 = gone ? gone.hs[0] : Y(values[0]), dotY = gone ? gone.hs[gone.hs.length - 1] : py;
  const tipW = 124, tipX = Math.min(width - tipW - 4, Math.max(4, px - tipW / 2)), tipY = py - 64 < 0 ? Math.min(height - 46, py + 14) : py - 64;   // no room above the point: the note goes below it
  const pick = e => setSel(Math.max(0, Math.min(n - 1, Math.round((e.nativeEvent.locationX / width) * (n - 1)))));
  const ticks = [0, Math.round((n - 1) / 3), Math.round((2 * (n - 1)) / 3), n - 1];
  return (
    <View>
      <View style={{ width, height }} onStartShouldSetResponder={() => true} onMoveShouldSetResponder={() => true}
        onResponderGrant={pick} onResponderMove={pick} onResponderRelease={() => setSel(null)} onResponderTerminationRequest={() => false} accessibilityLabel="Value chart, drag to read a day">
        {/* 15 Dec 2026: the line draws itself in, with a soft fade of its colour underneath and a breathing "now" dot */}
        <Reveal width={width} height={height}>
          <Svg width={width} height={height}>
            <Defs><LinearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={ink} stopOpacity="0.16" /><Stop offset="1" stopColor={ink} stopOpacity="0" />
            </LinearGradient></Defs>
            <Line x1={0} y1={y0} x2={width} y2={y0} stroke={c.edge} strokeWidth={1} strokeDasharray="2 4" />
            <Path d={`${line} L${width},${height} L0,${height} Z`} fill={`url(#${gid})`} stroke="none" />
            {sel != null ? <Line x1={px} y1={0} x2={px} y2={height} stroke={c.edge} strokeWidth={1} /> : null}
            <Path d={line} fill="none" stroke={ink} strokeWidth={1.75} strokeLinejoin="round" />
            <Circle cx={Math.min(width - 4, Math.max(4, px))} cy={dotY} r={3.5} fill={ink} />
          </Svg>
        </Reveal>
        {sel == null && !gone ? <Animated.View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, opacity: dotIn }}>
          <Pulse x={Math.min(width - 4, Math.max(4, px))} y={py} color={col} /></Animated.View> : null}
        {sel != null ? <View pointerEvents="none" style={{ position: 'absolute', left: tipX, top: tipY, width: tipW, backgroundColor: c.panel, borderWidth: 1, borderColor: c.edge, borderRadius: 8, paddingVertical: 7, paddingHorizontal: 10 }}>
          <T w="semi" size={13}>{fmt(values[i])}</T>
          <T size={11} mute style={{ marginTop: 1 }}>{i === n - 1 ? 'Today' : shortDate(when)}</T>
        </View> : null}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 }}>
        {ticks.map((k, j) => <T key={j} size={11} mute>{k === n - 1 ? 'Today' : shortDate(Date.now() - (n - 1 - k) * DAY)}</T>)}
      </View>
    </View>
  );
}

// 35-day stepped price line for one card
export function Sparkline({ hist, now, width, height = 150, label }) {
  const c = useTheme();
  const gid = useMemo(() => `sp${++chartN}`, []);
  const pts = hist.map(([ago, p]) => [35 - ago, p]); if (now != null) pts.push([35, now]);
  if (pts.length < 2 || !width) return <T mute size={13} style={{ paddingVertical: 20 }}>Not enough price history yet.</T>;
  const ys = pts.map(p => p[1]), lo = Math.min(...ys), hi = Math.max(...ys), pad = (hi - lo) * 0.15 || hi * 0.05 || 1;
  const L = 4, R = width - 80, Tp = 8, B = height - 8, X = d => L + ((R - L) * Math.max(0, d)) / 35, Y = v => B - ((B - Tp) * (v - (lo - pad))) / (hi + pad - (lo - pad));
  let d = `M${X(pts[0][0])},${Y(pts[0][1])}`; for (let i = 1; i < pts.length; i++) d += `H${X(pts[i][0])}V${Y(pts[i][1])}`;
  const last = pts[pts.length - 1], col = last[1] >= pts[0][1] ? c.up : c.down;
  return (
    <View style={{ width, height }}>
      <Reveal width={width} height={height} ms={600}>
        <Svg width={width} height={height}>
          <Defs><LinearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={col} stopOpacity="0.10" /><Stop offset="1" stopColor={col} stopOpacity="0" />
          </LinearGradient></Defs>
          <Line x1={L} y1={Y(pts[0][1])} x2={R} y2={Y(pts[0][1])} stroke={c.edge} strokeWidth={1} strokeDasharray="2 4" />
          <Path d={`${d} V${B + 8} H${X(pts[0][0])} Z`} fill={`url(#${gid})`} stroke="none" />
          <Path d={d} fill="none" stroke={col} strokeWidth={1.75} />
          <Circle cx={X(35)} cy={Y(last[1])} r={3.5} fill={col} />
        </Svg>
      </Reveal>
      <Pulse x={X(35)} y={Y(last[1])} color={col} />
      <T size={13} w="medium" style={{ position: 'absolute', left: R + 10, top: Math.min(height - 20, Math.max(0, Y(last[1]) - 9)) }}>{label}</T>
    </View>
  );
}

// A panel sits one step lighter than the page with a 1px hairline (14 Dec 2026; before, panels were the page colour
// and only the outline set them apart). lit = a faint highlight along the top edge, for the one featured panel.
export function Panel({ title, right, children, style, lit }) {
  const c = useTheme();
  return (
    <View style={[CARD, { padding: 18, gap: 12 }, style]}>
      {lit ? <View pointerEvents="none" style={{ position: 'absolute', top: -1, left: 18, right: 18, height: 1, backgroundColor: c.lit }} /> : null}
      {lit ? <EdgeSheen color={c.brand} /> : null}
      {title ? <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}><T w="semi" size={17} accessibilityRole="header">{title}</T>{right}</View> : null}
      {children}
    </View>
  );
}

export function Section({ title, right, children }) {
  return <Panel title={title} right={right} style={{ marginTop: 16 }}>{children}</Panel>;
}

export function Stat({ label, value, tone }) {
  const c = useTheme();
  return (
    <View style={{ flexGrow: 1, flexBasis: 100, borderRadius: R.md, padding: 12, backgroundColor: c.fill }}>
      <T size={12} mute>{label}</T>
      <FitT w="medium" size={20} style={[{ marginTop: 3 }, tone ? { color: tone } : null]}>{value}</FitT>
    </View>
  );
}

// One line of text that gets smaller to fit its space instead of breaking a figure in two ("A$19,4 / 95").
// (adjustsFontSizeToFit does nothing in the web version, so the size is worked out from the width.)
export function FitT({ size = 15, min = 12, children, style, ...p }) {
  const [w, setW] = useState(0);
  const len = String(children ?? '').length || 1;
  const fit = w ? Math.max(min, Math.min(size, Math.floor((w / (len * 0.62)) * 2) / 2)) : size;
  return (
    <View onLayout={e => setW(e.nativeEvent.layout.width)} style={{ alignSelf: 'stretch' }}>
      <T {...p} raw size={fit} numberOfLines={1} style={style}>{children}</T>
    </View>
  );
}

export function Empty({ children }) {
  return <T mute style={{ textAlign: 'center', paddingVertical: 36, paddingHorizontal: 20 }}>{children}</T>;
}

// Grey placeholder shapes with a soft light sweeping across while something loads (14 Dec 2026, was a pulse)
let skelN = 0;
const WEB_FX = Platform.OS === 'web' && typeof document !== 'undefined';
export function Skel({ w = '100%', h = 14, r = 8, style }) {
  const c = useTheme();
  // website: one plain box with a CSS sweep (no measuring, no drawing code running while the page is busy loading)
  if (WEB_FX) {
    installFxStyle();
    return (
      <View style={[{ width: w, height: h, borderRadius: r, backgroundColor: c.soft, overflow: 'hidden' }, style]}>
        {reduceMotion() ? null : <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, bottom: 0, width: '60%', minWidth: 60,
          backgroundImage: 'linear-gradient(90deg,rgba(255,255,255,0),rgba(255,255,255,.07),rgba(255,255,255,0))', animation: `${KF.skel} 1400ms ease-in-out infinite` }} />}
      </View>
    );
  }
  return <SkelNative w={w} h={h} r={r} style={style} />;
}
function SkelNative({ w, h, r, style }) {
  const c = useTheme();
  const id = useMemo(() => `sk${++skelN}`, []);
  const [box, setBox] = useState(null);
  const x = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(x, { toValue: 1, duration: 1400, easing: Easing.inOut(Easing.ease), useNativeDriver: true }));
    loop.start(); return () => loop.stop();
  }, []);
  const band = box ? Math.max(60, box.w * 0.6) : 0;
  return (
    <View onLayout={e => { const { width: bw, height: bh } = e.nativeEvent.layout; if (!box || box.w !== bw || box.h !== bh) setBox({ w: bw, h: bh }); }}
      style={[{ width: w, height: h, borderRadius: r, backgroundColor: c.soft, overflow: 'hidden' }, style]}>
      {box ? <Animated.View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, width: band, height: box.h,
        transform: [{ translateX: x.interpolate({ inputRange: [0, 1], outputRange: [-band, box.w] }) }] }}>
        <Svg width={band} height={box.h}>
          <Defs><LinearGradient id={id} x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor="#ffffff" stopOpacity="0" /><Stop offset="0.5" stopColor="#ffffff" stopOpacity="0.07" /><Stop offset="1" stopColor="#ffffff" stopOpacity="0" />
          </LinearGradient></Defs>
          <Rect x={0} y={0} width={band} height={box.h} fill={`url(#${id})`} />
        </Svg>
      </Animated.View> : null}
    </View>
  );
}

// Something is on its way (30 Dec 2026): grey shapes where it will land, instead of the word "Loading…" that then jumped
// away. They wait a moment before showing, so a quick load shows nothing at all. rows = a list; art = with card pictures.
export function Loading({ rows = 3, art, label = 'Loading…', style }) {
  const delay = WEB_FX && !reduceMotion() ? { animation: `${KF.fade} 200ms ease 140ms both` } : null;
  if (WEB_FX) installFxStyle();
  return (
    <View accessibilityRole="progressbar" accessibilityLabel={label} testID="loading" style={[{ paddingVertical: 8 }, delay, style]}>
      {art ? <SkelRows n={rows} art={art === true ? 40 : art} /> : <View style={{ gap: 16 }}>{Array.from({ length: rows }, (_, i) => (
        <View key={i} style={{ gap: 8 }}><Skel w={['62%', '48%', '70%'][i % 3]} h={14} /><Skel w={['88%', '76%', '54%'][i % 3]} h={11} /></View>))}</View>}
    </View>
  );
}

// A small dot that slowly pulses: "this is running right now"
export function LiveDot({ color, size = 7 }) {
  const c = useTheme();
  const a = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (WEB_FX) return undefined;
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(a, { toValue: 0.3, duration: 900, useNativeDriver: true }), Animated.timing(a, { toValue: 1, duration: 900, useNativeDriver: true })]));
    loop.start(); return () => loop.stop();
  }, []);
  const dot = { width: size, height: size, borderRadius: size / 2, backgroundColor: color || c.up };
  if (WEB_FX) { installFxStyle(); return <View style={[dot, { animation: `${KF.live} 1800ms ease-in-out infinite` }]} />; }
  return <Animated.View style={[dot, { opacity: a }]} />;
}

export function SkelRows({ n = 5, art = 40 }) {
  return <View style={{ gap: 14, paddingVertical: 8 }}>{Array.from({ length: n }, (_, i) => (
    <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <Skel w={art} h={art / (63 / 88)} r={5} />
      <View style={{ flex: 1, gap: 7 }}><Skel w="70%" h={13} /><Skel w="40%" h={11} /></View>
      <Skel w={58} h={14} />
    </View>))}</View>;
}

// A sheet: menus, choices and small forms. On a phone it slides up from the bottom; drag the top bar (handle + title)
// down, or tap outside, to close. On a computer it is a dialog in the middle with a close button (dock = keep it at the
// bottom, for the binder studio, where you watch the binder behind it).
// `header` stays put above the scrolling part (e.g. Back + search), `footer` stays put below it (e.g. Done).
// 30 Dec 2026: it now leaves the way it came. Before, closing dropped it 64px in one frame and then faded it, and a
// sheet you had dragged down jumped back up first. What was in it stays drawn until it has gone.
const SHEET_IN = 320, SHEET_OUT = 200, IN_CURVE = 'cubic-bezier(.32,.72,0,1)', OUT_CURVE = 'cubic-bezier(.4,0,1,1)';
export function Sheet({ open, onClose, title, children, maxWidth = 560, header, footer, dock }) {
  const c = useTheme(), wide = useWide() && !dock, ins = useSafeAreaInsets(), { height: winH } = useWindowDimensions();
  const [shown, setShown] = useState(!!open);          // still drawn: open, or on its way out
  const last = useRef(null);
  if (open) { last.current = { title, children, header, footer }; if (!shown) setShown(true); }
  const x = open ? { title, children, header, footer } : last.current || {};
  // ignore touches for a moment after opening, so the finger that long-pressed to open it can't tap an item by lifting
  // (on the website only that leftover click is dropped: a new tap works straight away)
  const [armed, setArmed] = useState(WEB_FX);
  const box = useRef(null), back = useRef(null);       // website: moved by the browser itself, off the page's own thread
  const drag = useRef(new Animated.Value(0)).current, inn = useRef(new Animated.Value(0)).current;      // iPhone app
  const slide = useMemo(() => Animated.add(drag, inn.interpolate({ inputRange: [0, 1], outputRange: [winH, 0] })), [winH]);
  const openRef = useRef(open); openRef.current = open;
  const closeRef = useRef(onClose); closeRef.current = onClose;
  const wideRef = useRef(wide); wideRef.current = wide;
  const timers = useRef([]), leaving = useRef(false);
  const later = (f, ms) => timers.current.push(setTimeout(f, ms));
  useModalPause(!!open);

  const place = (y, ms, curve) => {
    if (box.current && box.current.style) {
      box.current.style.transition = ms ? `transform ${ms}ms ${curve},opacity ${ms}ms ease` : 'none';
      if (wideRef.current) { box.current.style.opacity = y ? '0' : ''; box.current.style.transform = y ? 'scale(.98)' : ''; }
      else box.current.style.transform = y ? `translateY(${typeof y === 'number' ? y + 'px' : y})` : '';
    }
    if (back.current && back.current.style && typeof y !== 'number') { back.current.style.transition = `opacity ${ms}ms ease`; back.current.style.opacity = y ? '0' : ''; }
    if (back.current && back.current.style && y === 0) { back.current.style.transition = `opacity ${ms}ms ease`; back.current.style.opacity = ''; }
  };
  const animateOut = then => {
    if (reduceMotion()) { then(); return; }
    if (WEB_FX) { place('100%', SHEET_OUT, OUT_CURVE); later(then, SHEET_OUT); }
    else Animated.timing(inn, { toValue: 0, duration: SHEET_OUT, easing: Easing.bezier(0.4, 0, 1, 1), useNativeDriver: true }).start(then);
  };
  const settle = () => (WEB_FX ? place(0, 260, IN_CURVE) : Animated.parallel([Animated.spring(drag, { toValue: 0, useNativeDriver: true, bounciness: 0 }), Animated.timing(inn, { toValue: 1, duration: 200, useNativeDriver: true })]).start());
  // tap outside, drag down, Escape: it goes first, then the page is told. A page that keeps it open gets it back.
  const dismiss = () => {
    if (leaving.current || !openRef.current) return;
    leaving.current = true;
    animateOut(() => {
      closeRef.current && closeRef.current();
      later(() => { if (openRef.current) { leaving.current = false; settle(); } }, 60);
    });
  };
  const dismissRef = useRef(dismiss); dismissRef.current = dismiss;

  useEffect(() => {
    if (open) {
      timers.current.forEach(clearTimeout); timers.current = [];
      leaving.current = false;
      drag.setValue(0);
      if (box.current && box.current.style) { box.current.style.transition = 'none'; box.current.style.transform = ''; box.current.style.opacity = ''; }
      if (back.current && back.current.style) back.current.style.opacity = '';
      if (WEB_FX) {
        let fresh = false;
        const down = () => { fresh = true; }, click = e => { if (!fresh) { e.stopPropagation(); e.preventDefault(); } };
        const on = [['pointerdown', down], ['touchstart', down], ['keydown', down], ['click', click]];
        on.forEach(([n, f]) => window.addEventListener(n, f, true));
        const off = () => on.forEach(([n, f]) => window.removeEventListener(n, f, true));
        const t = setTimeout(off, 450);
        return () => { clearTimeout(t); off(); };
      }
      if (reduceMotion()) inn.setValue(1);
      else { inn.setValue(0); Animated.timing(inn, { toValue: 1, duration: SHEET_IN, easing: Easing.bezier(0.32, 0.72, 0, 1), useNativeDriver: true }).start(); }
      const t = setTimeout(() => setArmed(true), 450);
      return () => { clearTimeout(t); setArmed(false); };
    }
    // iPhone app: gone at once (iOS fades it out itself). A sheet still on screen can stop the next page or sheet from
    // opening, and closing one to open another is what most menus do. Its slide starts from the bottom next time.
    if (!WEB_FX) { leaving.current = false; later(() => { if (!openRef.current) inn.setValue(0); }, 400); return undefined; }
    if (!shown) return undefined;
    const gone = () => { if (!openRef.current) { leaving.current = false; last.current = null; setShown(false); } };
    if (leaving.current) gone(); else { leaving.current = true; animateOut(gone); }
    return undefined;
  }, [!!open]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => !wideRef.current,
    onMoveShouldSetPanResponder: (_, g) => !wideRef.current && Math.abs(g.dy) > 4,
    onPanResponderTerminationRequest: () => false,
    onPanResponderMove: (_, g) => {
      const y = Math.max(0, g.dy);
      if (!WEB_FX) { drag.setValue(y); return; }
      if (box.current) { box.current.style.transition = 'none'; box.current.style.transform = y ? `translateY(${y}px)` : ''; }
      if (back.current) { back.current.style.transition = 'none'; back.current.style.opacity = String(Math.max(0.35, 1 - y / 500)); }
    },
    onPanResponderRelease: (_, g) => { if (g.dy > 90 || (g.dy > 30 && g.vy > 0.6)) dismissRef.current(); else settle(); },
    onPanResponderTerminate: () => settle(),
  })).current;

  if (WEB_FX && !shown && !open) return null;
  const calm = reduceMotion();
  if (WEB_FX) installFxStyle();
  const look = { backgroundColor: c.panel, ...sheen('linear-gradient(180deg, rgba(255,250,240,0.045) 0px, rgba(255,250,240,0) 180px)'), borderWidth: 1, borderColor: 'rgba(255,250,240,0.10)', width: '100%', maxWidth, alignSelf: 'center', overflow: 'hidden',
    ...(wide ? { borderRadius: R.lg, maxHeight: '84%', shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 40, shadowOffset: { width: 0, height: 16 } }
      : { borderTopLeftRadius: R.xl, borderTopRightRadius: R.xl, borderBottomWidth: 0, maxHeight: '88%' }),
    paddingBottom: x.footer ? 0 : wide ? 20 : Math.max(30, ins.bottom + 14) };
  const inside = <>
    <View {...pan.panHandlers} style={{ paddingTop: wide ? 16 : 10, paddingBottom: x.title ? 6 : 8, paddingHorizontal: 18, ...(wide ? { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52 } : { touchAction: 'none', cursor: 'grab' }) }}>
      {wide ? null : <View style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: c.strong, alignSelf: 'center', marginBottom: 12 }} />}
      {x.title ? <T w="semi" size={20} style={wide ? { flex: 1 } : null}>{x.title}</T> : wide ? <View style={{ flex: 1 }} /> : null}
      {wide ? <Pressable onPress={dismiss} accessibilityRole="button" accessibilityLabel="Close this" hitSlop={6}
        style={({ hovered, pressed }) => ({ width: 36, height: 36, borderRadius: 18, marginRight: -8, alignItems: 'center', justifyContent: 'center', backgroundColor: hovered || pressed ? c.soft : 'transparent' })}>
        <Ionicons name="close" size={20} color={c.mute} /></Pressable> : null}
    </View>
    {x.header ? <View style={{ paddingHorizontal: 18, paddingBottom: 10, gap: 10 }}>{x.header}</View> : null}
    <ScrollView style={{ flexGrow: 0, flexShrink: 1, overscrollBehavior: 'contain' }} contentContainerStyle={{ paddingHorizontal: 18, paddingTop: 2, paddingBottom: x.footer ? 12 : 0, gap: 10 }}
      keyboardShouldPersistTaps="handled" pointerEvents={armed ? 'auto' : 'none'}>
      {x.children}
    </ScrollView>
    {x.footer ? <View style={{ paddingHorizontal: 18, paddingTop: 10, paddingBottom: wide ? 18 : Math.max(26, ins.bottom + 10), borderTopWidth: 1, borderTopColor: c.line }}>{x.footer}</View> : null}
  </>;
  const dim = [StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.66)' }];
  return (
    <Modal visible={WEB_FX || !!open} transparent animationType={WEB_FX ? 'none' : 'fade'} onRequestClose={dismiss}>
      <View style={{ flex: 1, justifyContent: wide ? 'center' : 'flex-end', padding: wide ? 24 : 0 }}>
        {/* the dimmed backdrop is its own layer, so it never sits between your finger and the list */}
        {WEB_FX ? <View ref={back} style={[dim, calm ? null : { animation: `${KF.fade} 220ms ease backwards` }]}>
            <Pressable onPress={dismiss} style={{ flex: 1 }} accessibilityLabel="Close" /></View>
          : <Animated.View style={[dim, { opacity: inn }]}><Pressable onPress={() => armed && dismiss()} style={{ flex: 1 }} accessibilityLabel="Close" /></Animated.View>}
        {WEB_FX ? <View ref={box} testID="sheet" style={[look, calm ? null : { animation: `${wide ? KF.dialog : KF.sheet} ${wide ? 180 : SHEET_IN}ms ${IN_CURVE} backwards` }]}>{inside}</View>
          : <Animated.View style={[look, { transform: [{ translateY: slide }] }]}>{inside}</Animated.View>}
        {open || WEB_FX ? <ToastHost inSheet /> : null}
      </View>
    </Modal>
  );
}

// Help that used to sit on the page as a grey paragraph: a small (i), or a quiet one-line label with an (i),
// that opens the explanation in a sheet (15 Dec 2026). The page shows figures; the how-it-works is one tap away.
export function Info({ title, label, children, style }) {
  const c = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable onPress={() => setOpen(true)} hitSlop={12} accessibilityRole="button" accessibilityLabel={label || title || 'More information'}
        style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: label ? 'flex-start' : 'center', minHeight: label ? 28 : undefined, opacity: pressed ? 0.6 : 1 }, style]}>
        {label ? <T size={12} mute>{label}</T> : null}
        <Ionicons name="information-circle-outline" size={label ? 15 : 18} color={c.mute} />
      </Pressable>
      <Sheet open={open} onClose={() => setOpen(false)} title={title || label}>
        <T size={14} mute style={{ lineHeight: 21, paddingBottom: 8 }}>{children}</T>
      </Sheet>
    </>
  );
}

// An empty page that says what goes here and gives the one thing to do about it
export function EmptyState({ icon, title, children, action, onAction, actionIcon, style }) {
  const c = useTheme();
  return (
    <View style={[{ alignItems: 'center', gap: 8, paddingVertical: 32, paddingHorizontal: 20 }, style]}>
      {icon ? <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: c.soft, borderWidth: 1, borderColor: c.hair, boxShadow: RAISED, alignItems: 'center', justifyContent: 'center', marginBottom: 8 }}>
        <Ionicons name={icon} size={26} color={c.brand} /></View> : null}
      <T w="semi" size={20} style={{ textAlign: 'center' }}>{title}</T>
      {children ? <T mute size={14} style={{ textAlign: 'center', lineHeight: 20, maxWidth: 420 }}>{children}</T> : null}
      {action ? <Button icon={actionIcon} onPress={onAction} style={{ alignSelf: 'stretch', marginTop: 12 }}>{action}</Button> : null}
    </View>
  );
}

// One line in a menu sheet
// A page that only works with an account, opened without one (30 Dec 2026): says what the page is for and gives the
// one button that gets you in. Deal alerts used to be a blank page here, and two others said "sign in" with no button.
export function SignInFirst({ icon = 'person-outline', title, children, style }) {
  return <EmptyState icon={icon} title={title} action="Sign in or create an account" onAction={() => router.push('/account')} style={style}>{children}</EmptyState>;
}

// href: the page this row opens, when it has an address (a real link on the website, src/link.js)
export function MenuItem({ icon, label, sub, onPress, danger, right, href }) {
  const c = useTheme();
  return (
    <Pressable accessibilityRole="button" {...(href ? link(href, onPress) : { onPress })}
      style={({ pressed, hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 52, paddingHorizontal: 6, paddingVertical: 8, borderRadius: 8, backgroundColor: pressed || hovered ? c.soft : 'transparent' })}>
      {icon ? <Ionicons name={icon} size={20} color={danger ? c.down : c.mute} /> : null}
      <View style={{ flex: 1 }}>
        <T w="medium" size={15} style={danger ? { color: c.down } : null}>{label}</T>
        {sub ? <T mute size={12.5} style={{ marginTop: 1 }}>{sub}</T> : null}
      </View>
      {right}
    </Pressable>
  );
}

// Note box: 'warn' (red) or plain ('info' looks plain too)
export function Note({ tone, title, children, action, onAction, style }) {
  const c = useTheme();
  const bg = tone === 'warn' ? c.downDim : c.fill;
  const fg = tone === 'warn' ? c.down : c.ink;
  return (
    <View style={[{ padding: 16, borderRadius: 12, backgroundColor: bg, borderWidth: 1, borderColor: tone === 'warn' ? 'rgba(255,122,107,0.3)' : 'transparent', flexDirection: 'row', alignItems: 'center', gap: 12 }, style]}>
      <View style={{ flex: 1 }}>
        {title ? <T w="semi" size={14} style={{ color: fg }}>{title}</T> : null}
        {children ? <T size={13} mute style={{ marginTop: title ? 2 : 0 }}>{children}</T> : null}
      </View>
      {action ? <Pressable onPress={onAction} hitSlop={8} accessibilityRole="button"><T w="semi" size={13} style={{ color: fg }}>{action}</T></Pressable> : null}
    </View>
  );
}

// How sure a price is, from how many sales it rests on
export function Confidence({ n }) {
  const c = useTheme();
  if (n == null) return null;
  const [label, col] = n >= 10 ? ['Solid', c.up] : n >= 3 ? ['Fair', c.mute] : ['Few sales', c.gold];
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, backgroundColor: c.soft }}>
      <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: col }} />
      <T size={11.5} w="medium">{label} · {n} {n === 1 ? 'sale' : 'sales'}</T>
    </View>
  );
}

// "today", "yesterday", "3 days ago", else the date
export function ago(day) {
  if (!day) return '';
  const t = new Date(String(day).length <= 10 ? day + 'T12:00:00' : day).getTime();
  if (isNaN(t)) return String(day);
  const n = Math.round((Date.now() - t) / 864e5);
  return n <= 0 ? 'today' : n === 1 ? 'yesterday' : n < 31 ? `${n} days ago` : new Date(t).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' });
}

// Round icon button with its label underneath (1 Dec 2026, Collectr-style action row): a dark disc with a soft
// top highlight and a thin edge. `featured` draws a lime-to-teal ring for the one action that matters most;
// `on` fills it (a mode that's switched on); `locked` adds a small Pro lock; `badge` a count.
let ringN = 0;
export function RoundAction({ icon, label, onPress, onLongPress, featured, on, locked, badge, size = 58, width = 72, dim, hint, a11y, overCamera }) {
  const c = useTheme();
  const id = useMemo(() => `ra${++ringN}`, []);
  const r = size / 2;
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress} delayLongPress={400} accessibilityRole="button"
      accessibilityLabel={a11y || (locked ? `${label}, a Pro feature` : label)} accessibilityHint={hint} {...pressed(on)}
      style={({ pressed }) => ({ width, alignItems: 'center', gap: 7, paddingVertical: 2, opacity: dim ? 0.45 : 1, transform: [{ scale: pressed ? 0.95 : 1 }] })}>
      {({ pressed }) => <>
        <View style={{ width: size, height: size }}>
          <Svg width={size} height={size} style={{ position: 'absolute', left: 0, top: 0 }}>
            <Defs>
              <RadialGradient id={`${id}h`} cx="50%" cy="0%" rx="75%" ry="75%">
                <Stop offset="0" stopColor="#ffffff" stopOpacity={on ? 0 : pressed ? 0.14 : 0.09} />
                <Stop offset="1" stopColor="#ffffff" stopOpacity="0" />
              </RadialGradient>
              <LinearGradient id={`${id}r`} x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0" stopColor={c.ring[0]} />
                <Stop offset="0.55" stopColor={c.ring[1]} />
                <Stop offset="1" stopColor={c.ring[2]} />
              </LinearGradient>
            </Defs>
            <Circle cx={r} cy={r} r={r - 1} fill={on ? c.ink : pressed ? c.raise : c.panel} fillOpacity={overCamera && !on ? 0.88 : 1} />
            <Circle cx={r} cy={r} r={r - 1} fill={`url(#${id}h)`} />
            {featured
              ? <Circle cx={r} cy={r} r={r - 1.5} fill="none" stroke={c.brand} strokeWidth={1.5} />
              : <Circle cx={r} cy={r} r={r - 0.5} fill="none" stroke={on ? c.ink : c.edge} strokeWidth={1} />}
          </Svg>
          <View style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={icon} size={Math.round(size * 0.38)} color={on ? c.bg : featured ? c.brand : c.ink} />
          </View>
          {locked ? <View style={{ position: 'absolute', right: -1, bottom: -1, width: 20, height: 20, borderRadius: 10, backgroundColor: c.bg, borderWidth: 1, borderColor: c.edge, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="lock-closed" size={10} color={c.brand} /></View> : null}
          {badge ? <View style={{ position: 'absolute', right: -4, top: -4, minWidth: 20, height: 20, paddingHorizontal: 5, borderRadius: 10, backgroundColor: c.brand, alignItems: 'center', justifyContent: 'center' }}>
            <T w="semi" size={11} style={{ color: c.onBrand }}>{badge}</T></View> : null}
        </View>
        <T size={12} w="medium" numberOfLines={2} style={[{ textAlign: 'center', lineHeight: 15, color: featured || on || overCamera ? c.ink : c.label },
          overCamera ? { textShadowColor: 'rgba(0,0,0,0.85)', textShadowRadius: 6, textShadowOffset: { width: 0, height: 1 } } : null]}>{label}</T>
      </>}
    </Pressable>
  );
}

// a centred row of RoundActions that spreads out on a phone and sits close together on a computer
export function RoundRow({ children, style }) {
  return <View style={[{ flexDirection: 'row', justifyContent: 'space-around', alignItems: 'flex-start', marginTop: 18 }, style]}>{children}</View>;
}

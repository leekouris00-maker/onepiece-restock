import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { useNavigation } from 'expo-router';
import { ActivityIndicator, Platform, Pressable, RefreshControl, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme } from './theme';
import { T } from './ui';
import { useWide } from './layout';
import { haptic } from './haptic';
import { useData } from './data';
import { keyParts } from './keys';
import { HScroll } from './hscroll';
import { Rise } from './fx';
import { priceDay } from './pricedate';
import { link } from './link';

export const BAR_SPACE = 30;
// The phone's bottom bar is glass and sits over the page (2 Jan 2027): how tall it is, so the last row can clear it.
// Only the five sections have it; pages on top of them get 0.
export const BAR_H = 54;
export function useBar() { const ins = useSafeAreaInsets(), wide = useWide(), tab = useContext(InTabs); return tab && !wide ? BAR_H + Math.max(ins.bottom, 8) : 0; }

// Is this one of the five sections (no bar above it), or a page opened on top (the bar with Back is above it, and has
// already left room for the clock and the notch)? 30 Dec 2026: pages on top left that room a second time.
export const InTabs = createContext(false);
export function useTop() { const ins = useSafeAreaInsets(), wide = useWide(), tab = useContext(InTabs); return tab ? ins.top + (wide ? 28 : 10) : wide ? 16 : 8; }

// A page with its own big title: once that has scrolled away, the bar above takes the name over and gets a hairline, so
// you always know where you are and the page doesn't run into the bar. Returns what to call as the page scrolls.
export function useBarTitle(text, at = 44) {
  const nav = useNavigation(), c = useTheme(), tab = useContext(InTabs), on = useRef(false);
  const say = v => nav.setOptions({ ...(text ? { title: v ? text : '' } : null), headerShadowVisible: false,
    headerStyle: { backgroundColor: c.bg, ...(Platform.OS === 'web' ? { borderBottomWidth: 1, borderBottomColor: v ? c.line : c.bg } : null) } });
  useEffect(() => { if (!tab && on.current) say(true); }, [text]);
  return y => { const v = y > (text ? at : 6); if (tab || v === on.current) return; on.current = v; say(v); };
}
const TitleBox = createContext(null);

// Page that scrolls. Pull down from the top to refresh: the phone app's own pull on iPhone/Android,
// and a hand-made one in the browser / home-screen app (where the built-in one doesn't exist).
// light: what glows behind the top of the page (src/light.jsx), drawn under everything and scrolling away with it
export function Screen({ children, onRefresh, refreshing, max = 1100, pad, after, light, ...p }) {
  const c = useTheme(), top = useTop(), wide = useWide(), barH = useBar();
  pad ??= wide ? 32 : 18;
  const web = Platform.OS === 'web';
  const [name, setName] = useState('');
  const bar = useBarTitle(name);
  const y = useRef(0), start = useRef(null), [pull, setPull] = useState(0), [spin, setSpin] = useState(false);
  const PULL = 70;
  const touch = web && onRefresh && !wide ? {
    // 30 Dec 2026: only a finger on the page itself. A sheet opened from the page passes its touches up to it, so dragging
    // the sheet closed also pulled the page underneath down and reloaded it, and the next tap landed on the wrong thing
    onTouchStart: e => { const own = e.currentTarget && e.currentTarget.contains ? e.currentTarget.contains(e.target) : true; start.current = own && y.current <= 0 ? e.nativeEvent.touches[0].pageY : null; },
    onTouchMove: e => {
      if (start.current == null) return;
      const d = (e.nativeEvent.touches[0].pageY - start.current) * 0.5;
      if (d > 0 && y.current <= 0) { if (d >= PULL && pull < PULL) haptic(); setPull(Math.min(d, PULL * 1.4)); } else if (pull) setPull(0);
    },
    onTouchEnd: async () => {
      start.current = null;
      if (pull >= PULL) { setSpin(true); setPull(PULL * 0.7); try { await onRefresh(); } finally { setTimeout(() => { setSpin(false); setPull(0); }, 500); } }
      else setPull(0);
    },
  } : null;
  return (
    <View style={{ flex: 1 }}>
      {touch && (pull > 0 || spin) ? <View pointerEvents="none" style={{ position: 'absolute', top: top - 6 + Math.min(pull, PULL) * 0.4, left: 0, right: 0, alignItems: 'center', zIndex: 5 }}>
        <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: c.panel, alignItems: 'center', justifyContent: 'center' }}>
          {spin || refreshing ? <ActivityIndicator size="small" color={c.accent} />
            : <Ionicons name="arrow-down" size={18} color={pull >= PULL ? c.accent : c.mute} style={{ transform: [{ rotate: pull >= PULL ? '180deg' : '0deg' }] }} />}
        </View>
      </View> : null}
      <ScrollView keyboardShouldPersistTaps="handled" scrollEventThrottle={16} {...p} {...touch}
        onScroll={e => { y.current = e.nativeEvent.contentOffset.y; bar(y.current); p.onScroll && p.onScroll(e); }}
        contentContainerStyle={{ paddingTop: top + (touch ? pull * 0.6 : 0), paddingHorizontal: pad, paddingBottom: wide ? 56 : BAR_SPACE + barH + (after ? 70 : 0), maxWidth: max, width: '100%', alignSelf: 'center' }}
        refreshControl={onRefresh && !web ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={c.accent} /> : undefined}>
        {light || null}
        <StatusNotes />
        {/* 15 Dec 2026: a page's content fades up as it opens */}
        <TitleBox.Provider value={setName}><Rise>{children}</Rise></TitleBox.Provider>
      </ScrollView>
      {after}
    </View>
  );
}

// Offline / old-prices notes at the top of every page
export function StatusNotes() {
  const d = useData(), c = useTheme();
  if (!d) return null;
  const old = d.cat && d.cat.meta?.updated && (Date.now() - new Date(d.cat.meta.updated + 'T12:00:00').getTime()) / 864e5 > 2.5;
  const msg = d.offline ? `You’re offline. Showing saved prices${d.cat ? ` from ${priceDay(d.cat.meta.updated)}` : ''}${d.session ? ' and your saved collection' : ''}. Changes need signal.`
    : d.stale ? `Couldn’t update prices just now, so these are from ${priceDay(d.cat?.meta?.updated) || 'the last update'}. Pull down to try again.`
    : old ? `Prices were last updated ${priceDay(d.cat.meta.updated)}.` : null;
  if (!msg) return null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: c.line, marginBottom: 12 }}>
      <Ionicons name={d.offline ? 'cloud-offline-outline' : 'time-outline'} size={16} color={c.mute} />
      <T size={12.5} mute style={{ flex: 1 }}>{msg}</T>
    </View>
  );
}

export function Title({ children, right, sub }) {
  const { width } = useWindowDimensions(), tell = useContext(TitleBox);
  useEffect(() => { if (tell && typeof children === 'string') tell(children); }, [children]);
  return (
    <View style={{ marginBottom: 6 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10, minHeight: 40 }}>
        {/* small phones (iPhone SE / mini): a little smaller, so the title and its buttons fit on one line */}
        <T head size={String(children).length > 16 ? (width < 385 ? 24 : 28) : !right ? 34 : width < 370 ? 24 : width < 385 ? 28 : 34} numberOfLines={1} style={{ flexShrink: 1 }} accessibilityRole="header">{children}</T>{right}
      </View>
      {sub ? <T mute size={13} style={{ marginTop: 2 }}>{sub}</T> : null}
    </View>
  );
}

export function Heading({ children, right, style, onMore, more = 'See all', href }) {
  const c = useTheme(), { width } = useWindowDimensions();
  return (
    <View style={[{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 }, style]}>
      <T w="semi" size={width < 385 && right ? 17 : 20} numberOfLines={2} style={{ flexShrink: 1 }} accessibilityRole="header">{children}</T>
      {right || (onMore || href ? <Pressable hitSlop={10} accessibilityRole="link" {...(href ? link(href, onMore) : { onPress: onMore })} style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}><T size={13} w="medium" style={{ color: c.label }}>{more}</T><Ionicons name="chevron-forward" size={13} color={c.mute} /></Pressable> : null)}
    </View>
  );
}

// Plain round icon button for headers. On a computer, hovering shows its name and shortcut.
export function IconBtn({ icon, onPress, label, on, keys }) {
  const c = useTheme(), wide = useWide(), { width } = useWindowDimensions(), sz = width < 385 ? 40 : 44;
  const [tip, setTip] = useState(false);
  return (
    <View style={{ zIndex: tip ? 60 : undefined }}>
      <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={6}
        onHoverIn={wide ? () => setTip(true) : undefined} onHoverOut={wide ? () => setTip(false) : undefined}
        style={({ pressed, hovered }) => ({ width: sz, height: sz, borderRadius: sz / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed || on ? c.soft : hovered ? c.soft : 'transparent' })}>
        <Ionicons name={icon} size={20} color={on ? c.ink : c.tabIcon} />
      </Pressable>
      {tip && label ? <View pointerEvents="none" style={{ position: 'absolute', top: 50, right: 0, zIndex: 60 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: c.paper }}>
          <T w="semi" size={12} style={{ color: c.paperInk }} numberOfLines={1}>{label}</T>
          {keys ? <T w="bold" size={11.5} style={{ color: c.paperMute }}>{keyParts(keys).join(' then ')}</T> : null}
        </View>
      </View> : null}
    </View>
  );
}

// Chips: one scrolling row on a phone; wrapped onto as many lines as needed on a computer, where sideways scrolling is awkward
export function ChipRow({ children, pad = 0, style }) {
  const wide = useWide();
  if (wide) return <View style={[{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: pad }, style]}>{children}</View>;
  return (
    <HScroll keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ gap: 8, paddingHorizontal: pad }} style={style}>
      {children}
    </HScroll>
  );
}

// Card tiles: a sideways carousel on a phone; a wrapped grid on a computer
export function TileRail({ children, pad = 18 }) {
  const wide = useWide();
  if (wide) return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 18, rowGap: 22, paddingVertical: 14 }}>{children}</View>;
  return (
    <HScroll contentContainerStyle={{ gap: 14, paddingVertical: 12, paddingHorizontal: pad }} style={{ marginHorizontal: -pad }}>
      {children}
    </HScroll>
  );
}

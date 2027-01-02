// The five sections, one scroll away on every page (19 Dec 2026).
// Lee: "when you scroll up the buttons from the bottom (home) are made visible if they weren't, a transition to
// always get to home quickly". Pages opened on top of the tabs (a card, Edit item, Deals, a binder…) cover the bottom
// bar, so getting Home meant Back, Back, Back. On those pages, scrolling up slides the same bar in from the bottom;
// scrolling down, a few seconds without a touch, or leaving the page slides it away again.
// Phone-width website only for now: the iPhone app has no page-wide scroll to listen to (and its sheets sit above
// anything drawn here), and a computer keeps Back and the keyboard shortcuts.
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Platform, Pressable, View } from 'react-native';
import { router, usePathname } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { F, useTheme } from './theme';
import { T } from './ui';
import { useWide } from './layout';
import { on } from './bus';

export const QUICK_TABS = [['/', 'Home', 'home'], ['/search', 'Search', 'search'], ['/market', 'Market', 'compass'], ['/portfolio', 'Collection', 'albums'], ['/account', 'Profile', 'person']];
const TAB_PATHS = QUICK_TABS.map(t => t[0]);
const NOT_ON = /^\/(scan|reset|signup)(\/|$)/;      // the camera fills the screen; signing in shouldn't be walked away from by accident
export const SHOW_AFTER = 24, STAY_MS = 4000;       // px scrolled up before it shows; how long it stays without a touch

// What one scroll event means for the bar: 'show', 'hide' or nothing. state: { last: WeakMap(element -> top), up }
// Sideways rows and pages too short to scroll don't count, and neither does the bounce past either end on an iPhone.
export function scrollSays(el, state) {
  if (!el || typeof el.scrollTop !== 'number') return null;
  const max = el.scrollHeight - el.clientHeight;
  if (!(max >= 40)) return null;
  const y = Math.max(0, Math.min(max, el.scrollTop)), prev = state.last.get(el);
  state.last.set(el, y);
  if (prev == null) return null;
  const d = y - prev;
  if (d > 4) { state.up = 0; return 'hide'; }
  if (d < -1) { state.up -= d; if (state.up >= SHOW_AFTER) return 'show'; }
  return null;
}

export function openTab(path) {
  try { if (router.canDismiss && router.canDismiss()) router.dismissAll(); } catch { /* nothing on top of the tabs */ }
  router.navigate(path);
}

export function QuickNav() {
  const c = useTheme(), ins = useSafeAreaInsets(), wide = useWide(), path = usePathname();
  const usable = Platform.OS === 'web' && typeof document !== 'undefined' && !wide && !TAB_PATHS.includes(path) && !NOT_ON.test(path);
  const [shown, setShown] = useState(false);
  const slide = useRef(new Animated.Value(0)).current, live = useRef(false), timer = useRef(null);
  const set = v => {
    clearTimeout(timer.current);
    if (v) timer.current = setTimeout(() => set(false), STAY_MS);
    if (live.current === v) return;
    live.current = v; setShown(v);
    Animated.timing(slide, { toValue: v ? 1 : 0, duration: v ? 220 : 160, useNativeDriver: false }).start();
  };
  useEffect(() => {
    set(false);
    if (!usable) return undefined;
    const state = { last: new WeakMap(), up: 0 };
    const onScroll = e => {
      const says = scrollSays(e.target === document ? document.scrollingElement : e.target, state);
      if (says) set(says === 'show');
    };
    document.addEventListener('scroll', onScroll, true);
    // a card on its way into the collection asks for the bar, briefly (src/drop.js)
    const off = on('quicknav', () => { set(true); clearTimeout(timer.current); timer.current = setTimeout(() => set(false), 1400); });
    return () => { off(); document.removeEventListener('scroll', onScroll, true); clearTimeout(timer.current); };
  }, [usable, path]);
  if (!usable) return null;
  return (
    <Animated.View pointerEvents={shown ? 'auto' : 'none'} accessibilityRole="tablist" accessibilityLabel="Go to a section" aria-hidden={!shown} testID="quicknav"
      onTouchStart={() => set(true)}
      style={{ position: 'absolute', left: 0, right: 0, bottom: 0, zIndex: 950, backgroundColor: c.bg, borderTopWidth: 1, borderTopColor: c.line,
        paddingBottom: Math.max(ins.bottom, 8), opacity: slide, transform: [{ translateY: slide.interpolate({ inputRange: [0, 1], outputRange: [72, 0] }) }] }}>
      <View style={{ flexDirection: 'row', width: '100%', maxWidth: 640, alignSelf: 'center' }}>
        {QUICK_TABS.map(([to, label, icon]) => (
          <Pressable key={to} onPress={() => openTab(to)} accessibilityRole="tab" accessibilityLabel={label} tabIndex={shown ? 0 : -1}
            style={{ flex: 1, alignItems: 'center', paddingTop: 10, paddingBottom: 4, gap: 3 }}>
            <View dataSet={to === '/portfolio' ? { collect: 'quick' } : undefined}><Ionicons name={icon + '-outline'} size={22} color={c.mute} /></View>
            <T size={11} style={{ color: c.mute, fontFamily: F.medium }}>{label}</T>
          </Pressable>
        ))}
      </View>
    </Animated.View>
  );
}

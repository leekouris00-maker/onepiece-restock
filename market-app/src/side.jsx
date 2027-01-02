// The computer's side menu: the logo, Find anything and the five sections down the left.
// 30 Dec 2026: it lived inside the five tabs, so every page opened on top of them (a card, a set, Movers, Tools…)
// lost it and left only a Back arrow; pages are already laid out with room for it (src/layout.js). Now it is drawn
// once, beside whatever page is open, and stays. Not on the scanner (the camera fills the screen) or while signing up
// or resetting a password, the same pages the phone's slide-up bar stays off (src/quicknav.jsx).
import React from 'react';
import { Pressable, View } from 'react-native';
import { router, usePathname } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { R, RAISED, useTheme } from './theme';
import { T } from './ui';
import { SIDE } from './layout';
import { emit } from './bus';
import { keyParts } from './keys';
import { Logo } from './logo';
import { link } from './link';
import { pathKey } from './pagetitle';
import { QUICK_TABS, openTab } from './quicknav';

export const NO_SIDE = /^\/(scan|reset|signup)(\/|$)/;

export function Side() {
  const c = useTheme(), at = pathKey(usePathname());
  return (
    <View accessibilityRole="navigation" accessibilityLabel="OneMate" testID="side"
      style={{ width: SIDE, backgroundColor: c.bg, borderRightWidth: 1, borderRightColor: c.line, paddingTop: 26, paddingHorizontal: 14, gap: 4 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10, marginBottom: 22 }}>
        <Logo size={34} />
        <T w="semi" size={17} style={{ letterSpacing: -0.35 }}>OneMate</T>
      </View>
      <Pressable onPress={() => emit('palette')} accessibilityRole="button" accessibilityLabel="Find anything: search all functions and cards"
        style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 42, paddingHorizontal: 12, borderRadius: R.md, marginBottom: 16,
          backgroundColor: hovered ? c.fillHi : c.fill })}>
        <Ionicons name="flash-outline" size={17} color={c.mute} />
        <T mute size={13.5} style={{ flex: 1 }}>Find anything</T>
        <View style={{ paddingHorizontal: 6, paddingVertical: 1, borderRadius: 4, borderWidth: 1, borderColor: c.edge }}><T mute mono size={11}>{keyParts('mod+k')[0]}</T></View>
      </Pressable>
      <View accessibilityRole="tablist" style={{ gap: 4 }}>
        {QUICK_TABS.map(([path, label, icon], i) => {
          const on = at === path;
          return (
            <Pressable key={path} {...link(path, () => { if (!on) openTab(path); })} accessibilityRole="tab" aria-selected={on} accessibilityLabel={label}
              style={({ pressed, hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, paddingHorizontal: 12, borderRadius: R.md,
                backgroundColor: on ? c.raise : pressed || hovered ? c.fill : 'transparent', boxShadow: on ? RAISED : 'none' })}>
              {on ? <View style={{ position: 'absolute', left: -14, top: 12, bottom: 12, width: 2, borderRadius: 1, backgroundColor: c.brand }} /> : null}
              <View dataSet={path === '/portfolio' ? { collect: 'side' } : undefined}><Ionicons name={icon + (on ? '' : '-outline')} size={20} color={on ? c.accent : c.mute} /></View>
              <T w="medium" size={15} style={{ color: on ? c.ink : c.mute, flex: 1 }}>{label}</T>
              <T size={11} mono style={{ color: c.mute, opacity: 0.6 }}>{i + 1}</T>
            </Pressable>
          );
        })}
      </View>
      <View style={{ flex: 1 }} />
      <View style={{ gap: 2, paddingBottom: 18 }}>
        <SideLink icon="apps-outline" label="All functions" href="/help" />
        <SideLink icon="keypad-outline" label="Keyboard shortcuts" hint="?" onPress={() => emit('cheatsheet')} />
      </View>
    </View>
  );
}

function SideLink({ icon, label, hint, onPress, href }) {
  const c = useTheme();
  return (
    <Pressable accessibilityRole="button" {...(href ? link(href, onPress) : { onPress })}
      style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 8, backgroundColor: hovered ? c.soft : 'transparent' })}>
      <Ionicons name={icon} size={17} color={c.mute} />
      <T size={13.5} mute style={{ flex: 1 }}>{label}</T>
      {hint ? <T size={11} mono style={{ color: c.mute, opacity: 0.6 }}>{hint}</T> : null}
    </Pressable>
  );
}

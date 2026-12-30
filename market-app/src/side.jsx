import React from 'react';
import { Pressable, View } from 'react-native';
import { router, usePathname } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme } from './theme';
import { T } from './ui';
import { SIDE, useWide } from './layout';
import { emit } from './bus';
import { keyParts } from './keys';
import { Logo } from './logo';
import { QUICK_TABS, openSection } from './quicknav';

// Computer: a sidebar down the left with the logo and the five sections.
// 30 Dec 2026: it stays on every page. It used to belong to the five sections only, so opening a card, Settings or a set
// took it away and the whole page jumped to the left. On a page opened from a section, that section stays lit.
const NOT_ON = /^\/scan(\/|$)/;          // the camera takes the whole window
let lastAt = '/';
export function Side() {
  const c = useTheme(), wide = useWide(), path = usePathname();
  if (QUICK_TABS.some(([to]) => to === path)) lastAt = path;
  if (!wide || NOT_ON.test(path)) return null;
  return (
    <View style={{ width: SIDE, backgroundColor: c.bg, borderRightWidth: 1, borderRightColor: c.line, paddingTop: 26, paddingHorizontal: 14, gap: 4 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10, marginBottom: 22 }}>
        <Logo size={34} />
        <T w="semi" size={17} style={{ letterSpacing: -0.35 }}>OneMate</T>
      </View>
      <Pressable onPress={() => emit('palette')} accessibilityRole="button" accessibilityLabel="Search all functions and cards"
        style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 40, paddingHorizontal: 12, borderRadius: 8, marginBottom: 14,
          backgroundColor: hovered ? c.soft : 'transparent', borderWidth: 1, borderColor: c.edge })}>
        <Ionicons name="flash-outline" size={17} color={c.mute} />
        <T mute size={13.5} style={{ flex: 1 }}>Find anything</T>
        <View style={{ paddingHorizontal: 6, paddingVertical: 1, borderRadius: 4, borderWidth: 1, borderColor: c.edge }}><T mute mono size={11}>{keyParts('mod+k')[0]}</T></View>
      </Pressable>
      <View accessibilityRole="tablist" style={{ gap: 4 }}>
      {QUICK_TABS.map(([to, label, icon], i) => {
        const on = lastAt === to;
        return (
          <Pressable key={to} onPress={() => { if (path !== to) openSection(to); }} accessibilityRole="tab" aria-selected={on} accessibilityLabel={label}
            style={({ pressed, hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 8,
              backgroundColor: on ? c.soft : pressed || hovered ? c.soft : 'transparent' })}>
            <Ionicons name={icon + (on ? '' : '-outline')} size={20} color={on ? c.accent : c.mute} />
            <T w="medium" size={15} style={{ color: on ? c.ink : c.mute, flex: 1 }}>{label}</T>
            <T size={11} mono style={{ color: c.mute, opacity: 0.6 }}>{i + 1}</T>
          </Pressable>
        );
      })}
      </View>
      <View style={{ flex: 1 }} />
      <View style={{ gap: 2, paddingBottom: 18 }}>
        <SideLink icon="apps-outline" label="All functions" onPress={() => router.push('/help')} />
        <SideLink icon="keypad-outline" label="Keyboard shortcuts" hint="?" onPress={() => emit('cheatsheet')} />
      </View>
    </View>
  );
}

function SideLink({ icon, label, hint, onPress }) {
  const c = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button"
      style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 8, backgroundColor: hovered ? c.soft : 'transparent' })}>
      <Ionicons name={icon} size={17} color={c.mute} />
      <T size={13.5} mute style={{ flex: 1 }}>{label}</T>
      {hint ? <T size={11} mono style={{ color: c.mute, opacity: 0.6 }}>{hint}</T> : null}
    </Pressable>
  );
}

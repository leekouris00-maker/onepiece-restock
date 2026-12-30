import React from 'react';
import { Pressable, View } from 'react-native';
import { Tabs, router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { F, useTheme } from '../../src/theme';
import { T } from '../../src/ui';
import { SIDE, useWide } from '../../src/layout';
import { emit } from '../../src/bus';
import { keyParts } from '../../src/keys';
import { Logo } from '../../src/logo';
import { Guard } from '../../src/errors';

const ICONS = { index: 'home', search: 'search', market: 'compass', portfolio: 'albums', account: 'person' };

const goTo = r => router.navigate(r.name === 'index' ? '/' : '/' + r.name);

// Computer: a sidebar down the left with the logo and the five sections
function Side({ state, descriptors }) {
  const c = useTheme();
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
      {state.routes.map((r, i) => {
        const on = state.index === i, label = descriptors[r.key].options.title ?? r.name;
        return (
          <Pressable key={r.key} onPress={() => { if (!on) goTo(r); }} accessibilityRole="tab" aria-selected={on} accessibilityLabel={label}
            style={({ pressed, hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 8,
              backgroundColor: on ? c.soft : pressed || hovered ? c.soft : 'transparent' })}>
            <Ionicons name={ICONS[r.name] + (on ? '' : '-outline')} size={20} color={on ? c.accent : c.mute} />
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
      style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 10, backgroundColor: hovered ? c.soft : 'transparent' })}>
      <Ionicons name={icon} size={17} color={c.mute} />
      <T size={13.5} mute style={{ flex: 1 }}>{label}</T>
      {hint ? <T size={11} mono style={{ color: c.mute, opacity: 0.6 }}>{hint}</T> : null}
    </Pressable>
  );
}

// Phone: quiet bar along the bottom: icons with small labels, the active one in white
function Bar({ state, descriptors }) {
  const c = useTheme(), ins = useSafeAreaInsets();
  return (
    <View style={{ backgroundColor: c.bg, borderTopWidth: 1, borderTopColor: c.line, paddingBottom: Math.max(ins.bottom, 8) }}>
      <View accessibilityRole="tablist" style={{ flexDirection: 'row', width: '100%', maxWidth: 640, alignSelf: 'center' }}>
        {state.routes.map((r, i) => {
          const on = state.index === i, label = descriptors[r.key].options.title ?? r.name;
          const go = () => { if (!on) goTo(r); };
          return (
            <Pressable key={r.key} onPress={go} accessibilityRole="tab" aria-selected={on} accessibilityLabel={label}
              style={{ flex: 1, alignItems: 'center', paddingTop: 10, paddingBottom: 4, gap: 3 }}>
              <Ionicons name={ICONS[r.name] + (on ? '' : '-outline')} size={22} color={on ? c.ink : c.mute} />
              <T size={11} style={{ color: on ? c.ink : c.mute, fontFamily: F.medium }}>{label}</T>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function TabsLayout() {
  const c = useTheme(), wide = useWide();
  return (
    <Tabs screenLayout={({ children }) => <Guard>{children}</Guard>} tabBar={p => (wide ? <Side {...p} /> : <Bar {...p} />)}
      screenOptions={{ headerShown: false, tabBarPosition: wide ? 'left' : 'bottom', sceneStyle: { backgroundColor: c.bg } }}>
      <Tabs.Screen name="index" options={{ title: 'Home' }} />
      <Tabs.Screen name="search" options={{ title: 'Search' }} />
      <Tabs.Screen name="market" options={{ title: 'Market' }} />
      <Tabs.Screen name="portfolio" options={{ title: 'Collection' }} />
      <Tabs.Screen name="account" options={{ title: 'Profile' }} />
    </Tabs>
  );
}

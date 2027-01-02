import React from 'react';
import { Platform, Pressable, View } from 'react-native';
import { Tabs, router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { F, useTheme } from '../../src/theme';
import { T } from '../../src/ui';
import { useWide } from '../../src/layout';
import { InTabs } from '../../src/screen';
import { Guard } from '../../src/errors';
import { link } from '../../src/link';

const ICONS = { index: 'home', search: 'search', market: 'compass', portfolio: 'albums', account: 'person' };

const hrefOf = r => (r.name === 'index' ? '/' : '/' + r.name);
const goTo = r => router.navigate(hrefOf(r));

// Computer: the side menu is drawn once for every page, beside this (src/side.jsx, app/_layout.jsx)

// Phone: a bar of dark glass along the bottom; the page runs on underneath it (2 Jan 2027). Icons with small labels, the
// active one in white with a short brass line over it. Pages leave room for it with useBar() (src/screen.jsx).
const GLASS = Platform.OS === 'web' ? { backgroundColor: 'rgba(12,12,11,0.9)', backdropFilter: 'blur(22px) saturate(1.7)', WebkitBackdropFilter: 'blur(22px) saturate(1.7)' } : { backgroundColor: 'rgba(12,12,11,0.97)' };
function Bar({ state, descriptors }) {
  const c = useTheme(), ins = useSafeAreaInsets();
  return (
    <View testID="tabbar" style={[GLASS, { position: 'absolute', left: 0, right: 0, bottom: 0, borderTopWidth: 1, borderTopColor: 'rgba(255,250,240,0.08)', paddingBottom: Math.max(ins.bottom, 8) }]}>
      <View accessibilityRole="tablist" style={{ flexDirection: 'row', width: '100%', maxWidth: 640, alignSelf: 'center' }}>
        {state.routes.map((r, i) => {
          const on = state.index === i, label = descriptors[r.key].options.title ?? r.name;
          const go = () => { if (!on) goTo(r); };
          return (
            <Pressable key={r.key} {...link(hrefOf(r), go)} accessibilityRole="tab" aria-selected={on} accessibilityLabel={label}
              style={({ pressed }) => ({ flex: 1, alignItems: 'center', paddingTop: 10, paddingBottom: 4, gap: 3, transform: [{ scale: pressed ? 0.94 : 1 }] })}>
              <View style={{ position: 'absolute', top: -1, width: 24, height: 2, borderRadius: 1, backgroundColor: c.brand, opacity: on ? 1 : 0, transform: [{ scaleX: on ? 1 : 0.2 }], ...(Platform.OS === 'web' ? { transitionProperty: 'opacity, transform', transitionDuration: '220ms' } : null) }} />
              <View dataSet={r.name === 'portfolio' ? { collect: 'tab' } : undefined}><Ionicons name={ICONS[r.name] + (on ? '' : '-outline')} size={22} color={on ? c.ink : c.mute} /></View>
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
    <Tabs screenLayout={({ children }) => <InTabs.Provider value><Guard>{children}</Guard></InTabs.Provider>} tabBar={p => (wide ? null : <Bar {...p} />)}
      screenOptions={{ headerShown: false, tabBarPosition: 'bottom', ...(Platform.OS !== 'web' ? { animation: 'fade' } : null),      // website: TabBox in src/data.js does the same fade
         sceneStyle: { backgroundColor: c.bg } }}>
      <Tabs.Screen name="index" options={{ title: 'Home' }} />
      <Tabs.Screen name="search" options={{ title: 'Search' }} />
      <Tabs.Screen name="market" options={{ title: 'Market' }} />
      <Tabs.Screen name="portfolio" options={{ title: 'Collection' }} />
      <Tabs.Screen name="account" options={{ title: 'Profile' }} />
    </Tabs>
  );
}

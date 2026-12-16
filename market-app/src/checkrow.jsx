// "Check a deal" row (16 Dec 2026): the way into app/check.jsx from wherever someone is weighing up a listing
// (Market › eBay deals, a card's Buy box). q: text to start the checker with, e.g. the card it was opened from.
import React from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useData } from './data';
import { useTheme } from './theme';
import { T } from './ui';
import { ProTag, lockedFor } from './buy';
export { checkText } from './buy';
import { usePlan } from './earn';

export const openCheck = q => router.push(q ? { pathname: '/check', params: { q } } : '/check');
export function CheckDealRow({ q, title = 'Found a listing? Check the price', sub = 'Paste an eBay link, or a title and price from anywhere', boxed = true, style }) {
  const d = useData(), c = useTheme(), locked = lockedFor(usePlan(d.session));
  return (
    <Pressable onPress={() => openCheck(q)} accessibilityRole="link" accessibilityLabel={`${title}. ${sub}${locked ? '. Pro' : ''}`} testID="check-row"
      style={({ pressed, hovered }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, opacity: pressed ? 0.7 : 1 },
        boxed ? { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12, borderWidth: 1, borderColor: c.line, backgroundColor: hovered ? c.raise : c.panel } : { borderTopWidth: 1, borderTopColor: c.line }, style]}>
      <Ionicons name="shield-checkmark-outline" size={boxed ? 22 : 19} color={boxed ? c.brand : c.ink} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <T w="semi" size={14.5} numberOfLines={1}>{title}</T>
        <T mute size={12} numberOfLines={1}>{sub}</T>
      </View>
      {locked ? <ProTag /> : null}
      <Ionicons name="chevron-forward" size={16} color={c.mute} />
    </Pressable>
  );
}

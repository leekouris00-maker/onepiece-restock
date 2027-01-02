// The first thing on a busy page (30 Dec 2026): one sentence about what it means for you, one line of detail and one
// place to go. One per page. The words come from src/insight.js counts, never from a guess.
import React from 'react';
import { Pressable, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { CARD, useTheme } from './theme';
import { ArtLight } from './light';
import { CardArt, T } from './ui';

export function Lead({ title, sub, action, onPress, card, icon, style }) {
  const c = useTheme();
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined} testID="lead"
      style={({ pressed, hovered }) => [CARD, { flexDirection: 'row', alignItems: 'center', gap: 18, padding: 18, overflow: 'hidden' }, pressed || (hovered && onPress) ? { backgroundColor: c.soft } : null, style]}>
      {card ? <ArtLight k={card.k} height={240} strength={0.6} at="12%" from="top" /> : null}
      {card ? <CardArt k={card.k} num={card.num} width={72} noZoom />
        : icon ? <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: c.fillHi, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={icon} size={19} color={c.ink} /></View> : null}
      <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
        <T w="semi" size={20} style={{ lineHeight: 25 }}>{title}</T>
        {sub ? <T size={13} style={{ lineHeight: 19, color: c.label }}>{sub}</T> : null}
        {action ? <T w="semi" size={13} style={{ marginTop: 3 }}>{action} ›</T> : null}
      </View>
    </Pressable>
  );
}

// "Show all 15" / "Show fewer" under a shortened list
export function MoreRows({ open, onPress, children }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" hitSlop={6} style={({ pressed }) => ({ minHeight: 40, justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
      <T size={13} w="semi">{open ? 'Show fewer' : children}</T>
    </Pressable>
  );
}

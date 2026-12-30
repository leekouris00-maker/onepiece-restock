// The first thing on a busy page (30 Dec 2026): one sentence about what it means for you, one line of detail and one
// place to go. One per page. The words come from src/insight.js counts, never from a guess.
import React from 'react';
import { Pressable, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme } from './theme';
import { CardArt, T } from './ui';

export function Lead({ title, sub, action, onPress, card, icon, style }) {
  const c = useTheme();
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined} testID="lead"
      style={({ pressed, hovered }) => [{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 12, borderWidth: 1, borderColor: c.hair, backgroundColor: pressed || (hovered && onPress) ? c.soft : c.panel }, style]}>
      {card ? <CardArt k={card.k} num={card.num} width={44} noZoom />
        : icon ? <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: c.soft, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={icon} size={19} color={c.ink} /></View> : null}
      <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
        <T w="semi" size={17} style={{ lineHeight: 23 }}>{title}</T>
        {sub ? <T mute size={13} style={{ lineHeight: 18 }}>{sub}</T> : null}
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

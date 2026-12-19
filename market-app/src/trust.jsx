// A trader's trust line (18 Dec 2026): "Binder sighted · 18 Dec", "2 verified trades" or "3 trades agreed".
// What each means is in src/tradehub.js; nothing shows for someone with none of them.
import React from 'react';
import { View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme } from './theme';
import { T } from './ui';
import { trustBits } from './tradehub';

export function TrustLine({ trust, size = 12, style }) {
  const c = useTheme();
  const bits = trustBits(trust);
  if (!bits.length) return null;
  return (
    <View style={[{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 10, rowGap: 2 }, style]} testID="trust-line">
      {bits.map(b => (
        <View key={b.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Ionicons name={b.icon} size={size + 1} color={b.key === 'agreed' ? c.mute : c.brand} />
          <T size={size} w="medium" style={{ color: b.key === 'agreed' ? c.mute : c.ink }}>{b.text}</T>
        </View>
      ))}
    </View>
  );
}

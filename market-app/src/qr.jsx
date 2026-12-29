// A QR code drawn on the phone (no website involved, so it shows even without signal).
// Drawn as an SVG: the qrcode package's toDataURL needs a browser canvas, so in the iPhone app it failed and left
// a plain white square (29 Dec 2026).
import React, { useMemo } from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { qrPath } from './qrpath';

export function QR({ value, size = 240 }) {
  const { d, box } = useMemo(() => qrPath(value), [value]);
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={`QR code for ${value}`}
      style={{ width: size, height: size, borderRadius: 12, overflow: 'hidden', backgroundColor: '#ffffff' }}>
      <Svg width={size} height={size} viewBox={`0 0 ${box} ${box}`}><Path d={d} fill="#0a0d0b" /></Svg>
    </View>
  );
}

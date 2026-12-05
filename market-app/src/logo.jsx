// OneMate logo: a wooden ship's wheel with brass hub holding a card (5 Dec 2026). The picture is drawn by
// /home/claude/icons/make.py (wood/logo.py) as assets/logo-wheel.png: the bold small-size version, which stays
// clear at 28-34px. `tile` puts it on the navy rounded square like the app icon.
import React from 'react';
import { Image, View } from 'react-native';

const WHEEL = require('../assets/logo-wheel.png');

export function Logo({ size = 28, bg = '#0a1020', tile = false, label = 'OneMate' }) {
  const img = <Image source={WHEEL} style={{ width: size * (tile ? 0.86 : 1), height: size * (tile ? 0.86 : 1) }} accessibilityLabel={label} accessibilityRole="image" />;
  if (!tile) return img;
  return <View style={{ width: size, height: size, borderRadius: size * 0.2237, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>{img}</View>;
}

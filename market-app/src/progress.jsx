import React, { useEffect, useRef } from 'react';
import { Animated, Easing, View } from 'react-native';
import { useTheme } from './theme';
import { reduceMotion } from './fx';

// 15 Dec 2026: the bar fills to its value (and glides to a new one) instead of jumping
export function Progress({ v, h = 8, label = 'Progress' }) {
  const c = useTheme();
  const to = Math.max(0, Math.min(1, v || 0));
  const a = useRef(new Animated.Value(reduceMotion() ? to : 0)).current;
  useEffect(() => {
    if (reduceMotion()) { a.setValue(to); return undefined; }
    const run = Animated.timing(a, { toValue: to, duration: 620, easing: Easing.bezier(0.2, 0.8, 0.2, 1), useNativeDriver: false });
    run.start();
    return () => run.stop();
  }, [to]);
  return (
    <View style={{ height: h, borderRadius: h / 2, backgroundColor: c.fillHi, overflow: 'hidden' }} accessibilityRole="progressbar" accessibilityLabel={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(to * 100)}>
      <Animated.View style={{ width: a.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }), height: '100%', borderRadius: h / 2, backgroundColor: c.accent }} />
    </View>
  );
}

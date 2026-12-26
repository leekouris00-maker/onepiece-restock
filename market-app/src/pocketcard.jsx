// A card in a binder pocket that can move (27 Dec 2026). Picked up in arrange mode, it rises part way out of the pocket
// and stays there, still behind the plastic. On the web the move itself is src/binderfx.js, which finds the card by its
// data-bcard key. In the app there's no layer over the page, so a card that has moved slides down into its new pocket here.
import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, View } from 'react-native';
import { reduceMotion } from './fx';

const PEEK = 0.15;          // how far a picked card stands out of its pocket, as a share of its height

export function PocketCard(props) { return Platform.OS === 'web' ? <WebCard {...props} /> : <AppCard {...props} />; }

// gone = it's in your hand: the pocket is empty
function WebCard({ id, up, gone, height, children }) {
  return (
    <View dataSet={{ bcard: id }} style={{ opacity: gone ? 0 : 1, transform: [{ translateY: up ? -Math.round(height * PEEK) : 0 }],
      ...(reduceMotion() ? null : { transitionProperty: 'transform', transitionDuration: '190ms', transitionTimingFunction: 'cubic-bezier(0.25, 1.35, 0.45, 1)' }) }}>
      {children}
    </View>
  );
}

// land = a number that changes each time this card has just been moved here
function AppCard({ up, land, height, children }) {
  const y = useRef(new Animated.Value(0)).current, last = useRef(land);
  useEffect(() => {
    const moved = land && land !== last.current;
    last.current = land;
    const to = up ? -height * PEEK : 0;
    if (reduceMotion()) { y.setValue(to); return; }
    if (moved) { y.setValue(-height * 0.6); Animated.timing(y, { toValue: to, duration: 280, easing: Easing.bezier(0.3, 0.55, 0.25, 1), useNativeDriver: true }).start(); }
    else Animated.spring(y, { toValue: to, speed: 22, bounciness: 7, useNativeDriver: true }).start();
  }, [up, land]);
  return <Animated.View style={{ transform: [{ translateY: y }] }}>{children}</Animated.View>;
}

// Ship and trunk pictures (28 Dec 2026): our own ship and trunk, rendered from 3D models (art/ship).
// The sails and the trunk's lock carry OneMate's ship's wheel. A trunk is three pictures from one camera: shut, open,
// and the open one's front board alone, which goes over the cards so they stand inside it.
import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Image, View } from 'react-native';
import { CardArt } from './ui';
import { reduceMotion } from './fx';

const HERO = { navy: require('../assets/ship/navy.webp'), canvas: require('../assets/ship/canvas.webp'), black: require('../assets/ship/black.webp'), crimson: require('../assets/ship/crimson.webp') };
const TILE = { navy: require('../assets/ship/navy_s.webp'), canvas: require('../assets/ship/canvas_s.webp'), black: require('../assets/ship/black_s.webp'), crimson: require('../assets/ship/crimson_s.webp') };
const SHUT = require('../assets/ship/trunk.webp'), OPEN = require('../assets/ship/trunk_open.webp'), FRONT = require('../assets/ship/trunk_front.webp');
export const SHIP_ASP = 0.75;
// the big picture fades out at its edges, so it needs no frame; the small one is square-edged for tiles
export function ShipPicture({ look, width, small, style }) {
  const set = small ? TILE : HERO;
  return <Image source={set[look] || set.navy} accessible={false} resizeMode="cover" style={[{ width, height: Math.round(width * SHIP_ASP) }, style]} />;
}

export const TRUNK_ASP = 0.6301, OPEN_ASP = 1.0068;     // height / width; both are cropped to the same width
export const TrunkShut = ({ width }) => <Image source={SHUT} accessible={false} resizeMode="stretch" style={{ width, height: Math.round(width * TRUNK_ASP) }} />;

// The open trunk with up to three cards standing in it. They rise as it opens.
export function TrunkOpen({ width, cards }) {
  const h = Math.round(width * OPEN_ASP), up = useRef(new Animated.Value(reduceMotion() ? 1 : 0)).current;
  useEffect(() => { if (!reduceMotion()) Animated.timing(up, { toValue: 1, duration: 520, delay: 90, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start(); }, []);
  const cw = Math.round(width * 0.21), ch = cw * 88 / 63, rim = Math.round(h * 0.6353);        // rim = top of the front board
  const xs = (cards || []).slice(0, 3), order = xs.length === 3 ? [1, 2, 0] : xs.map((_, i) => i);
  return (
    <View style={{ width, height: h }} pointerEvents="none">
      <Image source={OPEN} accessible={false} resizeMode="stretch" style={{ position: 'absolute', width, height: h }} />
      {/* dearest card in the middle and in front */}
      {order.map(i => {
        const at = i - (xs.length - 1) / 2, x = xs[xs.length === 3 ? [1, 0, 2][i] : i], mid = at === 0;
        return (
          <Animated.View key={x.id} style={{ position: 'absolute', left: width / 2 - cw / 2 + at * cw * 0.98, top: rim - ch * (mid ? 0.86 : 0.76), zIndex: mid ? 2 : 1,
            transform: [{ translateY: up.interpolate({ inputRange: [0, 1], outputRange: [ch * 0.8, 0] }) }, { rotate: `${at * 7}deg` }] }}>
            <CardArt k={x.card} num={x.num} width={cw} noZoom />
          </Animated.View>
        );
      })}
      <Image source={FRONT} accessible={false} resizeMode="stretch" style={{ position: 'absolute', width, height: h, zIndex: 3 }} />
    </View>
  );
}

// ---------- 28 Dec 2026: the figurehead and the finish ----------
// ships cut out of their picture (hull and all: the sea in front hides the part that's under water), the empty sea, and a gilt frame
export const CUT = { navy: require('../assets/ship/navy_cut.webp'), canvas: require('../assets/ship/canvas_cut.webp'), black: require('../assets/ship/black_cut.webp'), crimson: require('../assets/ship/crimson_cut.webp') };
export const SEA = require('../assets/ship/sea.webp'), SEA_FRONT = require('../assets/ship/sea_front.webp'), FRAME = require('../assets/ship/frame.webp');
export const CUT_ASP = 0.75, SEA_ASP = 0.262, FRONT_ASP = 0.1185, FRAME_ASP = 1.3065, FRAME_WIN = [0.1678, 0.1298, 0.6627, 0.7064];       // window: left, top, width, height

// one card from the ship in a gilt frame, over the sea at the bow
export function Figurehead({ card, width, style }) {
  const h = Math.round(width * FRAME_ASP), [x, y, w, wh] = FRAME_WIN;
  return (
    <View pointerEvents="none" style={[{ width, height: h }, style]}>
      <View style={{ position: 'absolute', left: x * width, top: y * h, width: w * width, height: wh * h, backgroundColor: '#0a0a09', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
        <CardArt k={card.card} num={card.num} width={Math.ceil(w * width)} noZoom /></View>
      <Image source={FRAME} accessible={false} resizeMode="stretch" style={{ position: 'absolute', width, height: h }} />
    </View>
  );
}

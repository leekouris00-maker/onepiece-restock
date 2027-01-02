// A small fan of cards held up like a hand (2 Jan 2027): your three most valuable, beside the collection value on Home.
import React, { useEffect, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { OwnedArt } from './slab';
import { link } from './link';
import { reduceMotion } from './fx';

// [turn, across, down] for each place, back to front; they spread a little under the mouse
const PLACES = { 1: [[4, 0, 0]], 2: [[-8, -0.3, 0.03], [7, 0.28, 0]], 3: [[-14, -0.56, 0.1], [13, 0.56, 0.1], [0, 0, 0]] };

export function CardFan({ items, d, width = 66, style, href = '/portfolio', label = 'Your most valuable cards. Opens your collection', onPress }) {
  const [open, setOpen] = useState(false);
  // the hand opens once, when the page does (3 Jan 2027)
  const [held, setHeld] = useState(() => Platform.OS === 'web' && !reduceMotion());
  useEffect(() => { if (!held) return undefined; const t = setTimeout(() => setHeld(false), 140); return () => clearTimeout(t); }, []);
  const n = Math.min(3, items.length);
  if (!n) return null;
  // the best card is in front, in the middle
  const order = n === 3 ? [items[1], items[2], items[0]] : n === 2 ? [items[1], items[0]] : [items[0]];
  const h = (width * 88) / 63, box = width * (n === 1 ? 1.2 : n === 2 ? 1.75 : 2.3);
  return (
    <Pressable {...link(href, onPress)} accessibilityRole="link" accessibilityLabel={label} testID="card-fan"
      onHoverIn={() => setOpen(true)} onHoverOut={() => setOpen(false)}
      style={({ pressed }) => [{ width: box, height: h * 1.16, alignItems: 'center', justifyContent: 'center', transform: [{ scale: pressed ? 0.97 : 1 }] }, style]}>
      {order.map((o, i) => {
        const [turn, x, y] = PLACES[n][i], k = held ? 0.12 : open ? 1.2 : 1, card = d.card(o.card);
        return (
          <View key={o.id} style={{ position: 'absolute', transform: [{ translateX: x * width * k }, { translateY: y * h }, { rotate: `${turn * k}deg` }],
            ...(reduceMotion() ? null : { transitionProperty: 'transform', transitionDuration: '380ms', transitionTimingFunction: 'cubic-bezier(.2,.8,.2,1)' }) }}>
            <OwnedArt o={o} d={d} card={card} k={o.card} photo={d.ownPhoto(o)} num={card?.num || o.num} width={width} big noZoom />
          </View>
        );
      })}
    </Pressable>
  );
}

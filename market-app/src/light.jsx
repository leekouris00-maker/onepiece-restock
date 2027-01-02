// Card light (2 Jan 2027, "premium finish"): a card's own picture, blurred until only its colour is left, glowing behind the
// place where that card matters: Home (your best card), the card page, Edit item, a set, and the one lead panel on a page.
// It is the only decoration in the app, and it always comes from a real card: no stock gradients.
// Cheap on purpose: the smallest picture (already on the phone from the list you came from), blurred once in its own layer.
import React, { useEffect, useMemo, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { jpImage, ownImage, tcgImage } from './data';

const web = Platform.OS === 'web';
const CALM = '#0a0a09';

// The glow has no edge anywhere: it fades sideways in an oval and up and down in a line, so it never shows its box.
// height: how far down it reaches. strength: 0..1. at: where it is brightest. from: 'top' = the page's own top edge, brightest
// there; 'mid' = behind a picture further down, fading out above it as well.
const DOWN = { top: 'linear-gradient(180deg, #000 0%, rgba(0,0,0,.78) 28%, rgba(0,0,0,.36) 60%, rgba(0,0,0,.1) 84%, transparent 100%)',
  mid: 'linear-gradient(180deg, transparent 0%, rgba(0,0,0,.34) 12%, #000 34%, #000 52%, rgba(0,0,0,.4) 76%, rgba(0,0,0,.1) 90%, transparent 100%)' };
const mask = m => ({ maskImage: m, WebkitMaskImage: m });
export function ArtLight({ k, photo, height = 420, strength = 0.5, at = '50%', from = 'mid', reach = '62%', style }) {
  const own = ownImage(k, false);          // known only once card_images.json has loaded, so it is asked for on every draw
  const srcs = useMemo(() => (photo ? [photo] : !k ? [] : [own, k.startsWith('j:') ? jpImage(k, 200) : tcgImage(k, 200)].filter(Boolean)), [k, photo, own]);
  const [bad, setBad] = useState(0);
  useEffect(() => setBad(0), [srcs]);
  const src = srcs[bad];
  if (!src) return null;
  return (
    <View pointerEvents="none" accessible={false} aria-hidden testID="art-light" style={[{ position: 'absolute', top: 0, left: 0, right: 0, height, overflow: 'hidden' }, web ? mask(DOWN[from]) : null, style]}>
      <View style={[StyleSheet.absoluteFill, web ? mask(`radial-gradient(${reach} 120% at ${at} 46%, #000 0%, rgba(0,0,0,.72) 38%, rgba(0,0,0,.24) 72%, transparent 100%)`) : null]}>
        <View style={[{ position: 'absolute', left: '-10%', right: '-10%', top: -height * 0.3, height: height * 1.6, opacity: strength }, web ? { filter: 'blur(38px) saturate(2.3) brightness(.8)', willChange: 'transform' } : null]}>
          <Image alt="" key={src} source={{ uri: src }} style={StyleSheet.absoluteFill} contentFit="cover" blurRadius={web ? 0 : 60} transition={360} onError={() => setBad(b => b + 1)} accessible={false} />
        </View>
      </View>
      {web ? null : <View style={[StyleSheet.absoluteFill, { experimental_backgroundImage: from === 'top' ? `linear-gradient(180deg, rgba(10,10,9,.3) 0%, ${CALM} 100%)` : `linear-gradient(180deg, ${CALM} 0%, rgba(10,10,9,.3) 42%, ${CALM} 100%)` }]} />}
    </View>
  );
}

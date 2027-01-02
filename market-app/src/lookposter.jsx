// A poster look as a real little poster (3 Jan 2027), with your own card in it: for the points shop, Customise and the rank
// ladder. Plain pictures, so lists of them are quick and the iPhone app shows the same thing as the website.
import React from 'react';
import { Image, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { CardArt } from './ui';
import { designOf } from './posterplates';
import { thumbModule } from './posterassets';
import THUMBS from './lookthumbs';

const RATIO = 1560 / 1080;
// where the card is in each kind of picture, as shares of its width and height: the whole poster, or a closer look at the card
const WHOLE = { x: 0.3088, y: 0.2372, w: 0.3824 }, EDGE = { x: 0.0876, y: 0.1011, w: 0.826 }, ROUND = { x: 0.1445, y: 0.1432, w: 0.712 };
const isDesign = (slot, val) => slot === 'rank' || slot === 'frame' || (slot === 'paper' && (val === 'black' || val === 'scorch'));
export function LookPoster({ slot, val, base = 'rookie', card, d, width, radius = 8, dim, locked, color = '#e8b85c', style }) {
  const plain = !val || val === 'none', design = plain ? base : slot === 'rank' ? val : isDesign(slot, val) ? designOf({ [slot]: val }) : null;
  const src = design ? thumbModule(design) : THUMBS[`${slot}-${val}`];
  const at = design || slot === 'fx' ? WHOLE : slot === 'border' ? EDGE : slot === 'haki' ? ROUND : null;
  const h = Math.round(width * RATIO), photo = card && d ? d.ownPhoto(card) : null;
  return (
    <View style={[{ width, height: h, borderRadius: radius, overflow: 'hidden', backgroundColor: '#0d0b09' }, style]}>
      {src ? <Image source={src} style={{ width, height: h }} resizeMode="cover" fadeDuration={0} aria-hidden accessibilityIgnoresInvertColors /> : null}
      {at && card && /^[tj]:/.test(card.card || '') ? <View pointerEvents="none" style={{ position: 'absolute', left: width * at.x, top: h * at.y }}>
        <CardArt k={card.card} num={card.num} photo={photo} width={width * at.w} big={width * at.w > 60} noZoom />
      </View> : null}
      {dim ? <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: `rgba(8,8,7,${dim === true ? 0.5 : dim})` }} /> : null}
      {locked ? <View style={{ position: 'absolute', top: 6, right: 6, width: 26, height: 26, borderRadius: 13, backgroundColor: 'rgba(0,0,0,0.72)', alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name="lock-closed" size={13} color={color} />
      </View> : null}
    </View>
  );
}

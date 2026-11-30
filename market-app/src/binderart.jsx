// Binder look (1 Dec 2026): drawn like a real 9-pocket binder.
// Cover: matte colour, darker spine down the left with a crease, stitched edge, a name label and a window
// showing the first card. Inside: the cover's colour shows round the pages, pages are punched with three
// holes on the binding side, metal rings go through them, and each pocket is a clear sleeve (open top edge,
// a faint sheen across the plastic).
import React from 'react';
import { View } from 'react-native';
import { T } from './ui';

export const PAGE = '#141514';           // page board
export const RING = '#a7aca9';           // metal rings
const HOLES = ['18%', '50%', '82%'];     // ring positions down the page

// Darker shade of a cover colour (spine, inside edges)
export function shade(hex, f = 0.62) {
  const n = parseInt(String(hex).replace('#', ''), 16);
  const ch = s => Math.round(((n >> s) & 255) * f);
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}

// The closed binder, as on a shelf. `window` = what shows through the cut-out (usually the first card).
export function BinderCover({ color, name, width, window }) {
  const h = Math.round(width * 1.24), spine = Math.max(12, Math.round(width * 0.09));
  return (
    <View style={{ width, height: h, flexDirection: 'row', borderTopLeftRadius: 3, borderBottomLeftRadius: 3, borderTopRightRadius: 7, borderBottomRightRadius: 7, overflow: 'hidden', backgroundColor: color }}>
      {/* spine with a crease where the cover folds */}
      <View style={{ width: spine, backgroundColor: shade(color, 0.7) }}>
        <View style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: 1, backgroundColor: 'rgba(0,0,0,0.35)' }} />
        <View style={{ position: 'absolute', right: 3, top: 0, bottom: 0, width: 1, backgroundColor: 'rgba(255,255,255,0.10)' }} />
      </View>
      <View style={{ flex: 1, padding: Math.round(width * 0.07) }}>
        {/* stitched edge */}
        <View pointerEvents="none" style={{ position: 'absolute', top: 5, bottom: 5, left: 5, right: 5, borderRadius: 4, borderWidth: 1, borderStyle: 'dashed', borderColor: 'rgba(255,255,255,0.22)' }} />
        {/* name label */}
        <View style={{ backgroundColor: 'rgba(10,11,11,0.72)', borderRadius: 3, borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)', paddingHorizontal: 8, paddingVertical: 6 }}>
          <T w="semi" size={width < 150 ? 12 : 13} numberOfLines={2} style={{ color: '#f2f2ef' }}>{name}</T>
        </View>
        {/* window with the first card */}
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ padding: 3, borderRadius: 5, backgroundColor: 'rgba(0,0,0,0.35)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)' }}>
            {window}
          </View>
        </View>
      </View>
    </View>
  );
}

// One page of the open binder. holes: 'left' | 'right' | null (which edge is punched). num = page number shown in the corner.
export function BinderPage({ holes, num, children, pad }) {
  const holeCol = holes ? 18 : 0;
  return (
    <View style={{ flexDirection: holes === 'right' ? 'row-reverse' : 'row', backgroundColor: PAGE, borderRadius: 3,
      borderWidth: 1, borderColor: 'rgba(255,255,255,0.05)' }}>
      {holes ? <View style={{ width: holeCol }}>
        {HOLES.map(top => <View key={top} style={{ position: 'absolute', top, marginTop: -5, left: 4, width: 10, height: 10, borderRadius: 5, backgroundColor: '#070807', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' }} />)}
      </View> : null}
      <View style={{ padding: pad, paddingBottom: pad + 14 }}>
        {children}
        {num != null ? <T mono size={11} mute style={{ position: 'absolute', bottom: 4, [holes === 'right' ? 'left' : 'right']: pad + 2, opacity: 0.7 }}>{num}</T> : null}
      </View>
    </View>
  );
}

// Rings through a single page's holes (phone: the rings sit on the left edge, half over the cover)
export function SideRings({ left }) {
  return HOLES.map(top => (
    <View key={top} pointerEvents="none" style={{ position: 'absolute', top, marginTop: -7, left, width: 22, height: 14, borderRadius: 7, borderWidth: 3, borderColor: RING,
      borderRightColor: 'rgba(167,172,169,0.55)' }} />
  ));
}

// Rings across the middle of a two-page spread
export function MiddleRings({ left, width }) {
  return HOLES.map(top => (
    <View key={top} pointerEvents="none" style={{ position: 'absolute', top, marginTop: -8, left, width, height: 16, borderRadius: 8, borderWidth: 3, borderColor: RING }} />
  ));
}

// A clear plastic pocket. Everything inside is drawn as if behind the plastic.
export function Sleeve({ width, picked, dim, children, style }) {
  return (
    <View style={[{ width, borderRadius: 3, overflow: 'hidden', padding: 4, paddingTop: 6,
      backgroundColor: 'rgba(255,255,255,0.035)', borderWidth: 1, borderColor: picked ? '#ededeb' : dim ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.10)' }, style]}>
      {children}
      {/* the open top edge of the sleeve */}
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 2, backgroundColor: 'rgba(255,255,255,0.10)' }} />
      {/* light catching the plastic */}
      <View pointerEvents="none" style={{ position: 'absolute', top: -width * 0.3, left: width * 0.42, width: width * 0.2, height: width * 2.2, backgroundColor: 'rgba(255,255,255,0.03)', transform: [{ rotate: '24deg' }] }} />
    </View>
  );
}

// Binder look (1 Dec 2026): drawn like a real 9-pocket binder.
// Cover: matte colour, darker spine down the left with a crease, stitched edge, a name label and a window
// showing the first card. Inside: the cover's colour shows round the pages, pages are punched with three
// holes on the binding side, metal rings go through them, and each pocket is a clear sleeve (open top edge,
// a faint sheen across the plastic).
import React from 'react';
import { Image, Platform, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { T } from './ui';
import { METALS, materialTile, sheenImage, tone } from './leather';
// 8 Dec 2026: covers and the open binder are leather (or carbon) with stitching, a foil-stamped name plate,
// metal corners and metal rings in the theme's metal (src/leather.js).
const SERIF = Platform.OS === 'web' ? '"PosterSC", "IM FELL English SC", Georgia, serif' : 'PosterSC';   // the app loads it in app/_layout.jsx
const WEB = Platform.OS === 'web';

// the theme's material filling its parent (texture + light), drawn behind everything else.
// corners = [top-left, top-right, bottom-right, bottom-left] when they differ (the closed cover), else radius.
export function Material({ theme, radius = 0, corners, sheen = true, dark = 0 }) {
  const tile = materialTile(theme), sh = sheen ? sheenImage() : null;
  const round = corners ? { borderTopLeftRadius: corners[0], borderTopRightRadius: corners[1], borderBottomRightRadius: corners[2], borderBottomLeftRadius: corners[3] } : { borderRadius: radius };
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, ...round, overflow: 'hidden', backgroundColor: theme.base }}>
      {tile ? <Image source={{ uri: tile }} resizeMode="repeat" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} /> : null}
      {sh ? <Image source={{ uri: sh }} resizeMode="stretch" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} /> : null}
      {dark ? <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: `rgba(0,0,0,${dark})` }} /> : null}
    </View>
  );
}
// a line of stitching just inside an edge
export function Stitch({ theme, inset = 6, radius = 4 }) {
  if (!theme.thread) return null;                     // stitchless (15 Dec 2026)
  return <View pointerEvents="none" style={{ position: 'absolute', top: inset, bottom: inset, left: inset, right: inset, borderRadius: radius, borderWidth: 1.5, borderStyle: 'dashed', borderColor: theme.thread, opacity: 0.75 }} />;
}
// a metal corner cap (corner: 'tr' | 'br')
function Corner({ metal, corner, size }) {
  const [hi, mid, lo] = METALS[metal] || METALS.silver;
  const top = corner === 'tr';
  return <View pointerEvents="none" style={{ position: 'absolute', right: -1, [top ? 'top' : 'bottom']: -1, width: size, height: size, backgroundColor: mid,
    [top ? 'borderTopRightRadius' : 'borderBottomRightRadius']: size * 0.45, borderLeftWidth: 1.5, borderLeftColor: hi, [top ? 'borderBottomWidth' : 'borderTopWidth']: 1.5, [top ? 'borderBottomColor' : 'borderTopColor']: lo,
    shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 2, shadowOffset: { width: -1, height: top ? 1 : -1 } }} />;
}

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
// 15 Dec 2026: theme is a binder's whole look (src/binderstyle.js lookOf): its sub line sits under the name plate, its
// crest is stamped in foil (large when there is no window, small in the corner when there is), and a material with a
// trim gets a thin metal line inside the stitching. window = null draws no cut-out at all.
export function BinderCover({ theme, name, width, window }) {
  const sub = theme.sub, crest = theme.crest;
  const h = Math.round(width * 1.24), spine = Math.max(14, Math.round(width * 0.1)), cap = Math.max(12, Math.round(width * 0.1));
  const [mhi] = METALS[theme.metal] || METALS.silver;
  return (
    <View style={{ width, height: h, flexDirection: 'row', borderTopLeftRadius: 3, borderBottomLeftRadius: 3, borderTopRightRadius: 8, borderBottomRightRadius: 8,
      shadowColor: '#000', shadowOpacity: 0.55, shadowRadius: 10, shadowOffset: { width: 2, height: 6 } }}>
      {/* the block of pages, just showing past the front cover's edge: a closed binder has some thickness */}
      <View pointerEvents="none" style={{ position: 'absolute', right: -3, top: cap * 0.7, bottom: cap * 0.7, width: 5, borderTopRightRadius: 2, borderBottomRightRadius: 2,
        backgroundColor: '#1b1c1b', borderRightWidth: 1, borderRightColor: 'rgba(255,255,255,0.10)' }}>
        <View style={{ position: 'absolute', right: 1, top: 0, bottom: 0, width: 1, backgroundColor: 'rgba(255,255,255,0.05)' }} />
      </View>
      {/* leather cut to the cover's own corners (square corners used to show past the rounded ones) */}
      <Material theme={theme} corners={[3, 8, 8, 3]} />
      {/* spine: darker, with raised bands like a bound book, and the hinge crease */}
      <View style={{ width: spine, overflow: 'hidden', borderTopLeftRadius: 3, borderBottomLeftRadius: 3 }}>
        <Material theme={theme} sheen={false} dark={0.38} />
        {[0.12, 0.2, 0.8, 0.88].map(f => (
          <View key={f} style={{ position: 'absolute', left: 0, right: 0, top: `${f * 100}%`, height: 3, backgroundColor: 'rgba(0,0,0,0.35)', borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.14)' }} />
        ))}
        <View style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: 2, backgroundColor: 'rgba(0,0,0,0.55)' }} />
        <View style={{ position: 'absolute', right: 3, top: 0, bottom: 0, width: 1, backgroundColor: 'rgba(255,255,255,0.12)' }} />
      </View>
      <View style={{ flex: 1, padding: Math.round(width * 0.08), paddingTop: Math.round(width * 0.1) }}>
        <Stitch theme={theme} inset={6} />
        {theme.trim ? <View pointerEvents="none" style={{ position: 'absolute', top: 10, bottom: 10, left: 10, right: 10, borderRadius: 3, borderWidth: 1, borderColor: theme.trim, opacity: 0.8 }} /> : null}
        {/* name plate: pressed into the leather, lettering in foil */}
        <View style={{ backgroundColor: 'rgba(0,0,0,0.26)', borderRadius: 3, borderWidth: 1, borderColor: 'rgba(0,0,0,0.45)', borderBottomColor: 'rgba(255,255,255,0.10)', paddingHorizontal: 8, paddingVertical: 7 }}>
          <View style={{ position: 'absolute', top: 2, left: 2, right: 2, bottom: 2, borderRadius: 2, borderWidth: 1, borderColor: theme.foil, opacity: 0.55 }} />
          <T numberOfLines={2} size={width < 150 ? 12 : 13.5} style={{ color: theme.foil, textAlign: 'center', fontFamily: SERIF, letterSpacing: 1.2, textTransform: 'uppercase',
            textShadowColor: 'rgba(0,0,0,0.6)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 0 }}>{name}</T>
        </View>
        {sub ? <T numberOfLines={1} size={width < 150 ? 9.5 : 10.5} style={{ marginTop: 5, color: theme.foil, opacity: 0.85, textAlign: 'center', letterSpacing: 1.4, textTransform: 'uppercase' }}>{sub}</T> : null}
        {/* window with the first card, edged in foil */}
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          {window ? <View style={{ padding: 3, borderRadius: 4, backgroundColor: 'rgba(0,0,0,0.45)', borderWidth: 1, borderColor: theme.foil,
            shadowColor: '#000', shadowOpacity: 0.6, shadowRadius: 4, shadowOffset: { width: 0, height: 2 } }}>
            {window}
          </View>
            : crest ? <Ionicons name={crest.icon} size={Math.round(width * 0.36)} color={theme.foil} style={{ opacity: 0.9, ...(WEB ? { filter: 'drop-shadow(0 1px 0 rgba(0,0,0,0.6))' } : null) }} />
            : <View style={{ width: '56%', height: 1, backgroundColor: theme.foil, opacity: 0.35 }} />}
        </View>
        {window && crest ? <Ionicons name={crest.icon} size={Math.max(13, Math.round(width * 0.1))} color={theme.foil} style={{ position: 'absolute', left: Math.round(width * 0.08) + 2, bottom: Math.round(width * 0.07), opacity: 0.85 }} /> : null}
      </View>
      <Corner metal={theme.metal} corner="tr" size={cap} />
      <Corner metal={theme.metal} corner="br" size={cap} />
      {/* a thin highlight along the top edge, where light catches the leather */}
      <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: spine, right: cap, height: 1, backgroundColor: mhi, opacity: 0.12 }} />
    </View>
  );
}

// One page of the open binder. holes: 'left' | 'right' | null (which edge is punched). num = page number shown in the
// outer corner; title (a divider name) and value (what the cards on the page are worth) along the bottom.
// 14 Dec 2026: shadow where the page curves into the rings, a darker punched strip, and the edges of the pages
// underneath showing on the outer side, so a spread has some thickness.
// backing (15 Dec 2026) = the page board's fabric { color, light }; a light one gets dark footer lettering.
export function BinderPage({ holes, num, title, value, children, pad, backing }) {
  const holeCol = holes ? 18 : 0, right = holes === 'right';
  const board = (backing && backing.color) || PAGE, light = !!(backing && backing.light), ink = light ? { color: 'rgba(40,32,20,0.8)' } : null;
  const outer = right ? 'left' : 'right';
  return (
    <View style={{ flexDirection: right ? 'row-reverse' : 'row', backgroundColor: board, borderRadius: 3,
      borderWidth: 1, borderColor: light ? 'rgba(0,0,0,0.25)' : 'rgba(255,255,255,0.05)' }}>
      {/* pages underneath, a step out on the outer side */}
      {holes ? [[-3, 4, light ? shade(board, 0.9) : '#191a19'], [-5, 8, light ? shade(board, 0.8) : '#121312']].map(([o, inset, bg]) => (
        <View key={o} pointerEvents="none" style={{ position: 'absolute', [outer]: o, top: inset, bottom: inset, width: 6, zIndex: -1, backgroundColor: bg,
          borderRadius: 2, [right ? 'borderLeftWidth' : 'borderRightWidth']: 1, [right ? 'borderLeftColor' : 'borderRightColor']: 'rgba(255,255,255,0.07)' }} />
      )) : null}
      {holes ? <View style={{ width: holeCol, backgroundColor: 'rgba(0,0,0,0.22)', [right ? 'borderLeftWidth' : 'borderRightWidth']: 1, [right ? 'borderLeftColor' : 'borderRightColor']: 'rgba(255,255,255,0.04)' }}>
        {HOLES.map(top => <View key={top} style={{ position: 'absolute', top, marginTop: -5, left: 4, width: 10, height: 10, borderRadius: 5, backgroundColor: '#050605', borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)' }} />)}
      </View> : null}
      <View style={{ padding: pad, paddingBottom: pad + 14 }}>
        {children}
        <View pointerEvents="none" style={{ position: 'absolute', bottom: 3, left: pad + 2, right: pad + 2, height: 15, flexDirection: right ? 'row' : 'row-reverse', alignItems: 'center', gap: 8 }}>
          {num != null ? <T mono size={11} mute style={[{ opacity: 0.7 }, ink]}>{num}</T> : null}
          {value ? <T mono size={10.5} mute style={[{ opacity: 0.8 }, ink]}>{value}</T> : null}
          <T size={10.5} mute numberOfLines={1} style={[ink, { flex: 1, opacity: 0.75, textAlign: right ? 'right' : 'left', fontFamily: title ? SERIF : undefined, letterSpacing: title ? 0.8 : 0 }]}>{title ? String(title).toUpperCase() : ''}</T>
        </View>
      </View>
      {/* the page curving down into the rings */}
      {holes && WEB ? <View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, [right ? 'right' : 'left']: holeCol, width: 26,
        backgroundImage: `linear-gradient(${right ? 'to left' : 'to right'}, rgba(0,0,0,0.5), rgba(0,0,0,0.14) 45%, rgba(0,0,0,0))` }} /> : null}
    </View>
  );
}

// Rings through a single page's holes (phone: the rings sit on the left edge, half over the cover)
export function SideRings({ left, metal = 'silver' }) {
  const [hi, mid, lo] = METALS[metal] || METALS.silver;
  return HOLES.map(top => (
    <View key={top} pointerEvents="none" style={{ position: 'absolute', top, marginTop: -7, left, width: 22, height: 14, borderRadius: 7, borderWidth: 3, borderColor: mid,
      borderTopColor: hi, borderBottomColor: lo, borderRightColor: mid, shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 2, shadowOffset: { width: 0, height: 2 } }} />
  ));
}

// Rings across the middle of a two-page spread
export function MiddleRings({ left, width, metal = 'silver' }) {
  const [hi, mid, lo] = METALS[metal] || METALS.silver;
  return <>
    {/* the ring mechanism's plate down the spine */}
    <View pointerEvents="none" style={{ position: 'absolute', top: '8%', bottom: '8%', left: left + width / 2 - 6, width: 12, borderRadius: 4, backgroundColor: mid,
      borderLeftWidth: 2, borderLeftColor: hi, borderRightWidth: 2, borderRightColor: lo, shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 3, shadowOffset: { width: 0, height: 2 } }} />
    {HOLES.map(top => (
      <View key={top} pointerEvents="none" style={{ position: 'absolute', top, marginTop: -8, left, width, height: 16, borderRadius: 8, borderWidth: 3, borderColor: mid,
        borderTopColor: hi, borderBottomColor: lo, shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 2, shadowOffset: { width: 0, height: 2 } }} />
    ))}
  </>;
}

// A clear plastic pocket. Everything inside is drawn as if behind the plastic.
// 14 Dec 2026: soft sheen across the plastic (web), an empty pocket looks pressed in, graded cards get a
// tinted rim (the card itself is already drawn as a slab), badge = a trade / sale ribbon ({ text, tone }),
// insert = 'before' while dragging a card over a filled pocket (it will go in here, the rest shift along).
const RIMS = { 'PSA 10': 'rgba(232,196,108,0.55)', 'PSA 9': 'rgba(215,228,245,0.40)', 'Other graded': 'rgba(215,228,245,0.28)' };
const BADGE = { trade: ['#7fd6a4', 'rgba(127,214,164,0.6)'], sale: ['#f5d27a', 'rgba(240,198,107,0.65)'], hold: ['#c9ced6', 'rgba(201,206,214,0.5)'] };
// 15 Dec 2026: the pocket is a recess lined with matte microfibre (darker than the page, shadowed along its top edge,
// a fine weave on the web), and the diagonal plastic sheen only shows over a card that's actually in the sleeve.
// kind (15 Dec 2026, src/binderstyle.js): 'clear' | 'matte' (no glare, a frosted face) | 'gold' (a gold filigree edge) |
// 'holo' (a rainbow edge). light = the page behind is a light fabric (the recess stays dark, like a lined pocket).
const WEAVE = 'repeating-linear-gradient(45deg, rgba(255,255,255,0.022) 0 1px, rgba(255,255,255,0) 1px 3px), repeating-linear-gradient(-45deg, rgba(255,255,255,0.014) 0 1px, rgba(255,255,255,0) 1px 3px)';
const HOLO = 'linear-gradient(120deg, #ff8fb1, #ffd36e, #8ff0c8, #7fb7ff, #c79bff, #ff8fb1)';
export function Sleeve({ width, picked, dim, slab, badge, insert, children, style, sheen = !dim, kind = 'clear', light }) {
  const rim = RIMS[slab] || (kind === 'gold' ? 'rgba(226,178,63,0.75)' : kind === 'holo' && !WEB ? 'rgba(170,200,255,0.6)' : null);
  const [ink, line] = BADGE[badge?.tone] || BADGE.sale;
  return (
    <View style={[{ width, borderRadius: 4, overflow: 'hidden', padding: 4, paddingTop: 6,
      backgroundColor: dim ? '#0b0c0b' : '#0f100f', borderWidth: kind === 'gold' && !picked ? 1.5 : 1,
      borderColor: picked ? '#e8eef8' : rim || 'rgba(0,0,0,0.55)', borderBottomColor: picked ? '#e8eef8' : rim || 'rgba(255,255,255,0.07)',
      ...(WEB ? { backgroundImage: WEAVE, boxShadow: dim ? 'inset 0 3px 8px rgba(0,0,0,0.75), inset 0 0 0 1px rgba(0,0,0,0.3)' : 'inset 0 2px 6px rgba(0,0,0,0.65)' } : null) }, style]}>
      {children}
      {/* the open top edge of the sleeve */}
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 2, backgroundColor: 'rgba(255,255,255,0.12)' }} />
      {/* matte: a faint frosted face over the card instead of a glare */}
      {kind === 'matte' && sheen ? <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(255,255,255,0.045)' }} /> : null}
      {/* holo edge: a rainbow line round the pocket (web); gold filigree: small corner pieces */}
      {kind === 'holo' && WEB ? <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: 3, padding: 1.5, backgroundImage: HOLO, opacity: 0.85,
        WebkitMask: 'linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)', WebkitMaskComposite: 'xor', maskComposite: 'exclude' }} /> : null}
      {kind === 'gold' ? [['top', 'left'], ['top', 'right'], ['bottom', 'left'], ['bottom', 'right']].map(([v, h]) => (
        <View key={v + h} pointerEvents="none" style={{ position: 'absolute', [v]: 1, [h]: 1, width: 7, height: 7, [`border${v === 'top' ? 'Top' : 'Bottom'}Width`]: 2, [`border${h === 'left' ? 'Left' : 'Right'}Width`]: 2, borderColor: '#f3cf6b' }} />)) : null}
      {/* light catching the plastic: a soft diagonal sheen on the web, a faint band elsewhere (matte sleeves have none) */}
      {!sheen || kind === 'matte' ? null : <View pointerEvents="none" style={WEB ? { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
        backgroundImage: 'linear-gradient(118deg, rgba(255,255,255,0) 28%, rgba(255,255,255,0.085) 44%, rgba(255,255,255,0.02) 51%, rgba(255,255,255,0) 60%, rgba(255,255,255,0) 78%, rgba(255,255,255,0.03) 86%, rgba(255,255,255,0) 92%)' }
        : { position: 'absolute', top: -width * 0.3, left: width * 0.42, width: width * 0.2, height: width * 2.2, backgroundColor: 'rgba(255,255,255,0.03)', transform: [{ rotate: '24deg' }] }} />}
      {badge ? <View pointerEvents="none" style={{ position: 'absolute', top: 8, right: 6, maxWidth: width - 12, paddingHorizontal: 5, paddingVertical: 1.5, borderRadius: 3,
        backgroundColor: 'rgba(10,12,15,0.86)', borderWidth: 1, borderColor: line }}>
        <T mono size={9.5} w="bold" numberOfLines={1} style={{ color: ink }}>{badge.text}</T>
      </View> : null}
      {insert === 'before' ? <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 3, bottom: 3, width: 3, borderRadius: 2, backgroundColor: '#f5d27a',
        ...(WEB ? { boxShadow: '0 0 8px rgba(245,210,122,0.8)' } : null) }} /> : null}
    </View>
  );
}

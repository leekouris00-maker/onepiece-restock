// Binder look. 16 Dec 2026: every part is a picture rendered from a 3D model under one light (src/binderassets.js):
// leather with a fine grain, sewn thread, metal corners and rings, clear pockets that catch the light. The pictures
// are layers, so any cover goes with any metal, thread, crest and window, and your own cards, the binder's name and
// the prices are drawn live between them. The same pictures are used on the website and in the app.
// (1 Dec 2026: first drawn binder. 8 Dec: leather themes. 14–15 Dec: page block, gutter, sleeves, looks.)
import React from 'react';
import { Image, Platform, Text, View } from 'react-native';
import { Asset } from 'expo-asset';
import { T } from './ui';
<<<<<<< HEAD
import { METALS, materialTile, sheenImage, tone } from './leather';
// 8 Dec 2026: covers and the open binder are leather (or carbon) with stitching, a foil-stamped name plate,
// metal corners and metal rings in the theme's metal (src/leather.js).
const SERIF = Platform.OS === 'web' ? '"PosterSC", "IM FELL English SC", Georgia, serif' : 'PosterSC';   // the app loads it in app/_layout.jsx
const WEB = Platform.OS === 'web';
=======
import { setTileUri, tone } from './leather';
import { BA, META } from './binderassets';
>>>>>>> origin/master

const WEB = Platform.OS === 'web';
const SERIF = WEB ? '"PosterSC", "IM FELL English SC", Georgia, serif' : undefined;
const FIGS = WEB ? 'Georgia, "Times New Roman", serif' : undefined;      // figures that stand full height ("OP05", not "OPo5")
const FILL = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 };
const uris = {};
export const uriOf = key => { if (!(key in uris)) { try { uris[key] = BA[key] ? Asset.fromModule(BA[key]).uri : null; } catch { uris[key] = null; } } return uris[key]; };
setTileUri(id => uriOf('tile_' + id));
const U_PX = 145;                                       // screen pixels per unit of the 3D model, for repeating textures
const has = key => !!BA[key];
const matKey = theme => (has('base_' + theme.id) ? theme.id : 'noir');

// a picture layer filling its parent
function Layer({ k, style, mode = 'stretch' }) {
  if (!has(k)) return null;
  return <Image source={BA[k]} resizeMode={mode} pointerEvents="none" accessible={false} style={[FILL, { width: '100%', height: '100%' }, style]} />;
}
// a repeating texture filling its parent, at the model's scale (units = how much of the model one tile shows)
export function Tile({ k, units = 1.5, scale = 1, style }) {
  if (!has(k)) return null;
  const px = Math.round(units * U_PX * scale);
  if (WEB) return <View pointerEvents="none" style={[FILL, { backgroundImage: `url(${uriOf(k)})`, backgroundSize: `${px}px ${px}px` }, style]} />;
  return <Image source={BA[k]} resizeMode="repeat" pointerEvents="none" style={[FILL, { width: '100%', height: '100%' }, style]} />;
}

// the theme's material filling its parent (grain + light), drawn behind everything else.
// corners = [top-left, top-right, bottom-right, bottom-left] when they differ, else radius.
export function Material({ theme, radius = 0, corners, sheen = true, dark = 0, scale = 1 }) {
  const id = matKey(theme);
  const round = corners ? { borderTopLeftRadius: corners[0], borderTopRightRadius: corners[1], borderBottomRightRadius: corners[2], borderBottomLeftRadius: corners[3] } : { borderRadius: radius };
  return (
    <View pointerEvents="none" style={[FILL, round, { overflow: 'hidden', backgroundColor: theme.base }]}>
      <Tile k={'tile_' + id} units={(META.units || {})['tile_' + id] || 1.5} scale={scale} />
      {sheen && WEB ? <View style={[FILL, { backgroundImage: 'radial-gradient(120% 90% at 26% 12%, rgba(255,255,255,0.13), rgba(255,255,255,0.02) 46%, rgba(0,0,0,0) 60%), radial-gradient(140% 120% at 50% 50%, rgba(0,0,0,0) 55%, rgba(0,0,0,0.34))' }]} /> : null}
      {dark ? <View style={[FILL, { backgroundColor: `rgba(0,0,0,${dark})` }]} /> : null}
    </View>
  );
}
// which thread picture a look uses: its own colour, or the contrast gold / crimson from the shop; null = none
const threadKey = theme => (!theme.thread ? null : theme.stitch === 'gold' || theme.stitch === 'crimson' ? theme.stitch : matKey(theme));
// a line of real stitching just inside an edge (the open binder's cover)
export function Stitch({ theme, inset = 6, radius = 4 }) {
  const k = threadKey(theme);
  if (!k) return null;
  if (WEB && has('sframe_' + k)) {
    return <View pointerEvents="none" style={{ position: 'absolute', top: inset - 3, bottom: inset - 3, left: inset - 3, right: inset - 3, borderStyle: 'solid', borderWidth: 10, borderColor: 'transparent',
      borderImageSource: `url(${uriOf('sframe_' + k)})`, borderImageSlice: META.sframeSlice || 52, borderImageRepeat: 'round', filter: 'drop-shadow(0 1px 0.5px rgba(0,0,0,0.55))' }} />;
  }
  return <View pointerEvents="none" style={{ position: 'absolute', top: inset, bottom: inset, left: inset, right: inset, borderRadius: radius, borderWidth: 1.5, borderStyle: 'dashed', borderColor: theme.thread, opacity: 0.75 }} />;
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

// lettering pressed into the cover in foil: light catches the top of each letter
function foilStyle(foil, light) {
  if (!WEB) return { color: foil };
  return { color: 'transparent', backgroundImage: `linear-gradient(176deg, ${tone(foil, 1.45)} 8%, ${foil} 42%, ${tone(foil, 0.62)} 58%, ${foil} 92%)`, WebkitBackgroundClip: 'text', backgroundClip: 'text',
    filter: light ? 'drop-shadow(0 1px 0 rgba(255,255,255,0.35))' : 'drop-shadow(0 1px 0 rgba(0,0,0,0.7)) drop-shadow(0 -0.5px 0 rgba(255,255,255,0.10))' };
}
function FoilName({ name, size, foil, light, width }) {
  const parts = String(name || '').toUpperCase().split(/(\d+)/).filter(Boolean);
  return (
    <Text numberOfLines={2} style={[{ width, textAlign: 'center', fontFamily: SERIF, fontSize: size, lineHeight: Math.round(size * 1.16), letterSpacing: size * 0.09 }, foilStyle(foil, light)]}>
      {parts.map((p, i) => (/^\d+$/.test(p) ? <Text key={i} style={{ fontFamily: FIGS, fontSize: size * 0.9 }}>{p}</Text> : p))}
    </Text>
  );
}
function Crest({ id, size, foil, style }) {
  const k = 'crest_' + id;
  if (!has(k)) return null;
  if (WEB) { const u = `url(${uriOf(k)})`; return <View pointerEvents="none" style={[{ width: size, height: size, backgroundImage: `linear-gradient(160deg, ${tone(foil, 1.4)}, ${foil} 45%, ${tone(foil, 0.6)} 62%, ${foil})`,
    WebkitMaskImage: u, maskImage: u, WebkitMaskSize: 'contain', maskSize: 'contain', WebkitMaskRepeat: 'no-repeat', maskRepeat: 'no-repeat', filter: 'drop-shadow(0 1px 0 rgba(0,0,0,0.6))' }, style]} />; }
  return <Image source={BA[k]} pointerEvents="none" style={[{ width: size, height: size, tintColor: foil }, style]} />;
}

// how wide the card in a cover's window should be drawn, for a cover of this width
export const coverCardW = width => Math.round(width * META.win[2] / 0.945);
export const coverH = width => Math.round(width * META.asp);

// The closed binder, as on a shelf: a rendered cover in the binder's material, its thread, its metal corners, the
// name pressed in foil and (unless the cover has no window) a card behind a metal-edged window.
// `window` = what shows through the cut-out (a card drawn coverCardW(width) wide); null = no window.
export function BinderCover({ theme, name, width, window }) {
  const h = coverH(width), id = matKey(theme), metal = has('corners_' + theme.metal) ? theme.metal : 'brass';
  const tk = threadKey(theme), crest = theme.crest, sub = theme.sub;
  const [wx, wy, ww, wh] = META.win, [bx, by, bw, bh] = META.bezel || META.win;
  const face = (META.face[1] - META.face[0]) * width, cx = META.cx * width;
  const len = String(name || '').length;
  const size = Math.max(9, width * 0.078 * (len > 22 ? 0.62 : len > 13 ? 0.76 : 1));
  const low = !window && !!crest;                    // an emblem cover: crest in the middle, name beneath it
  const nameY = (low ? META.lowNameY : META.nameY) * h, lineY = nameY + size * 0.72 + (len > 13 && len <= 22 ? 0 : 0);
  return (
    <View style={{ width, height: h }}>
      <Layer k={'base_' + id} />
      {tk ? <Layer k={'stitch_' + tk} /> : null}
      {window ? <>
        <View pointerEvents="none" style={{ position: 'absolute', left: (wx - 0.012) * width, top: (wy - 0.008) * h, width: (ww + 0.024) * width, height: (wh + 0.016) * h, borderRadius: width * 0.02, backgroundColor: '#060606' }} />
        <View style={{ position: 'absolute', left: wx * width, top: wy * h, width: ww * width, height: wh * h, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', borderRadius: width * 0.014 }}>
          <View style={{ transform: [{ scaleX: 0.945 }] }}>{window}</View>
          {WEB ? <View pointerEvents="none" style={[FILL, { boxShadow: 'inset 0 3px 7px rgba(0,0,0,0.7), inset 0 0 2px rgba(0,0,0,0.8)' }]} /> : null}
        </View>
        <Image source={BA['bezel_' + metal]} pointerEvents="none" accessible={false} style={{ position: 'absolute', left: bx * width, top: by * h, width: bw * width, height: bh * h }} />
      </> : null}
      <Layer k={'corners_' + metal} />
      {/* the name, pressed in foil, with a ruled line and a diamond under it */}
      <View pointerEvents="none" style={{ position: 'absolute', left: cx - face / 2, width: face, top: nameY - size * (len > 13 ? 1.7 : 1.05), alignItems: 'center' }}>
        <View style={{ minHeight: size * (len > 13 ? 2.32 : 1.16), justifyContent: 'flex-end' }}>
          <FoilName name={name} size={size} foil={theme.foil} light={theme.light} width={face * 0.88} />
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: width * 0.012, marginTop: size * 0.32, opacity: 0.9 }}>
          <View style={{ width: width * 0.085, height: Math.max(1, width * 0.004), backgroundColor: theme.foil }} />
          <View style={{ width: width * 0.014, height: width * 0.014, backgroundColor: theme.foil, transform: [{ rotate: '45deg' }] }} />
          <View style={{ width: width * 0.085, height: Math.max(1, width * 0.004), backgroundColor: theme.foil }} />
        </View>
        {sub ? <Text numberOfLines={1} style={[{ marginTop: size * 0.34, fontSize: Math.max(8, size * 0.42), letterSpacing: size * 0.13, textTransform: 'uppercase', fontFamily: 'Geist_500Medium', maxWidth: face * 0.86 }, foilStyle(theme.foil, theme.light)]}>{sub}</Text> : null}
      </View>
      {low ? <Crest id={crest.id} foil={theme.foil} size={META.crestR * 2 * width} style={{ position: 'absolute', left: cx - META.crestR * width, top: META.crestY * h - META.crestR * width }} /> : null}
      {window && crest ? <Crest id={crest.id} foil={theme.foil} size={width * 0.105} style={{ position: 'absolute', left: cx - width * 0.0525, top: META.smallCrestY * h - width * 0.0525 }} /> : null}
    </View>
  );
}

// One page of the open binder. holes: 'left' | 'right' | null (which edge is punched). num = page number shown in the
// outer corner; title (a divider name) and value (what the cards on the page are worth) along the bottom.
// backing = the page board's fabric { id, color, light }; a light one gets dark footer lettering.
export function BinderPage({ holes, num, title, value, children, pad, backing }) {
  const holeCol = holes ? 18 : 0, right = holes === 'right';
  const board = (backing && backing.color) || PAGE, light = !!(backing && backing.light), ink = light ? { color: 'rgba(40,32,20,0.85)' } : null;
  const outer = right ? 'left' : 'right', bk = 'back_' + ((backing && backing.id) || 'black');
  return (
    <View style={{ flexDirection: right ? 'row-reverse' : 'row', backgroundColor: board, borderRadius: 4,
      ...(WEB ? { boxShadow: '0 6px 14px rgba(0,0,0,0.5), 0 1px 2px rgba(0,0,0,0.6)' } : null) }}>
      {/* the pages underneath, each a step out on the outer side */}
      {holes ? [[-2, 3, 0.86], [-4, 6, 0.74], [-6, 9, 0.62]].map(([o, inset, f]) => (
        <View key={o} pointerEvents="none" style={{ position: 'absolute', [outer]: o, top: inset, bottom: inset, width: 8, zIndex: -1, backgroundColor: shade(board.length === 7 ? board : PAGE, f),
          borderRadius: 3, [right ? 'borderLeftWidth' : 'borderRightWidth']: 1, [right ? 'borderLeftColor' : 'borderRightColor']: light ? 'rgba(0,0,0,0.2)' : 'rgba(255,255,255,0.09)' }} />
      )) : null}
      <View pointerEvents="none" style={[FILL, { borderRadius: 4, overflow: 'hidden' }]}>
        <Tile k={bk} units={(META.units || {})[bk] || 0.9} />
        <View style={[FILL, { borderRadius: 4, borderWidth: 1, borderColor: light ? 'rgba(0,0,0,0.22)' : 'rgba(255,255,255,0.06)' }]} />
      </View>
      {holes ? <View style={{ width: holeCol }}>
        {HOLES.map(top => <View key={top} style={{ position: 'absolute', top, marginTop: -6, left: 3, width: 12, height: 12, borderRadius: 6, backgroundColor: '#020202', borderWidth: 1.5, borderColor: light ? 'rgba(120,104,74,0.9)' : 'rgba(255,255,255,0.16)',
          ...(WEB ? { boxShadow: 'inset 0 2px 3px rgba(0,0,0,0.9)' } : null) }} />)}
      </View> : null}
      <View style={{ padding: pad, paddingBottom: pad + 14 }}>
        {children}
        <View pointerEvents="none" style={{ position: 'absolute', bottom: 3, left: pad + 2, right: pad + 2, height: 15, flexDirection: right ? 'row' : 'row-reverse', alignItems: 'center', gap: 8 }}>
          {num != null ? <T mono size={11} mute style={[{ opacity: 0.75 }, ink]}>{num}</T> : null}
          {value ? <T mono size={10.5} mute style={[{ opacity: 0.85 }, ink]}>{value}</T> : null}
          <T size={10.5} mute numberOfLines={1} style={[ink, { flex: 1, opacity: 0.8, textAlign: right ? 'right' : 'left', fontFamily: title ? SERIF : undefined, letterSpacing: title ? 0.8 : 0 }]}>{title ? String(title).toUpperCase() : ''}</T>
        </View>
      </View>
      {/* the page curving down into the rings */}
      {holes && WEB ? <View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, [right ? 'right' : 'left']: 0, width: holeCol + 30, borderRadius: 4,
        backgroundImage: `linear-gradient(${right ? 'to left' : 'to right'}, rgba(0,0,0,0.62), rgba(0,0,0,0.26) 34%, rgba(0,0,0,0.08) 66%, rgba(0,0,0,0))` }} /> : null}
    </View>
  );
}

// The ring mechanism: a metal plate down the spine with three rings through the pages' holes.
// cx = where its centre line is (pixels from the left); u = screen pixels per unit of the model (pocket width / 0.715).
function Mechanism({ cx, metal, u = 140 }) {
  const m = has('ring_' + metal) ? metal : 'silver';
  u *= 0.86;
  const w = 0.72 * u, cap = 0.32 * u, rh = (82 / 375) * u;
  return <>
    <View pointerEvents="none" style={{ position: 'absolute', top: '5%', bottom: '5%', left: cx - w / 2, width: w }}>
      <Image source={BA['ptop_' + m]} resizeMode="stretch" style={{ width: w, height: cap }} />
      <Image source={BA['pmid_' + m]} resizeMode="stretch" style={{ width: w, flex: 1 }} />
      <Image source={BA['pbot_' + m]} resizeMode="stretch" style={{ width: w, height: cap }} />
    </View>
    {HOLES.map(top => <Image key={top} source={BA['ring_' + m]} resizeMode="stretch" pointerEvents="none" style={{ position: 'absolute', top, marginTop: -rh / 2, left: cx - w / 2, width: w, height: rh }} />)}
  </>;
}
// Rings through a single page's holes (phone): left = the centre line of the plate
export function SideRings({ left, metal = 'silver', u }) { return <Mechanism cx={left} metal={metal} u={u} />; }
// Rings across the middle of a two-page spread: left / width = the gap between the pages
export function MiddleRings({ left, width, metal = 'silver', u }) { return <Mechanism cx={left + width / 2} metal={metal} u={u} />; }

// A clear pocket. The card sits in a dark-lined recess; over it lies the plastic, a rendered picture with the light
// running across it and the pocket's open lip along the top. The plastic only covers the card, so the price under it
// is printed on the page itself.
// kind (src/binderstyle.js): 'clear' | 'matte' (no glare) | 'gold' (a gold welded edge) | 'holo' (a rainbow edge).
// light = a light page fabric. slab = a graded card's grade (a tinted rim). badge = a trade / sale ribbon.
// insert = 'before' | 'after' while a card is dragged over a filled pocket (where it will land). v = which of the
// three lights-on-plastic pictures to use (the pocket's number), so a page isn't nine copies of one reflection.
const RIMS = { 'PSA 10': 'rgba(232,196,108,0.75)', 'PSA 9': 'rgba(215,228,245,0.5)', 'Other graded': 'rgba(215,228,245,0.34)' };
const rimOf = cond => RIMS[cond] || (/^(BGS|CGC|TAG|SGC|PSA|ACE|ARS)\b/i.test(cond || '') ? (/\b10\b/.test(cond) ? RIMS['PSA 10'] : RIMS['PSA 9']) : null);
const BADGE = { trade: ['#7fd6a4', 'rgba(127,214,164,0.6)'], sale: ['#f5d27a', 'rgba(240,198,107,0.65)'], hold: ['#c9ced6', 'rgba(201,206,214,0.5)'] };
export const SLEEVE_X = 10, SLEEVE_TOP = 6;
export function Sleeve({ width, picked, dim, slab, badge, insert, children, style, sheen = !dim, kind = 'clear', light, v = 0, empty }) {
  const cw = width - SLEEVE_X, ch = cw * 88 / 63, rim = rimOf(slab);
  const [ink, line] = BADGE[badge?.tone] || BADGE.sale;
  const ox = SLEEVE_X / 2 - cw * 0.0595, oy = SLEEVE_TOP - ch * 0.036, ow = cw * 1.119, oh = ch * 1.085;
  const film = empty ? 'film_empty' : kind === 'matte' ? 'film_matte' : 'film_' + 'abc'[v % 3];
  const seam = 'seam_' + (kind === 'gold' || kind === 'holo' ? kind : light ? 'light' : 'dark');
  return (
    <View style={[{ width, paddingHorizontal: SLEEVE_X / 2, paddingTop: SLEEVE_TOP, paddingBottom: 3 }, style]}>
      {/* the recess the card sits in */}
      <View pointerEvents="none" style={{ position: 'absolute', left: SLEEVE_X / 2 - 2.5, top: SLEEVE_TOP - 3, width: cw + 5, height: ch + 6, borderRadius: Math.max(4, cw / 18), backgroundColor: light ? 'rgba(60,48,28,0.55)' : '#070807',
        borderWidth: 1, borderColor: picked ? '#e8eef8' : rim || 'rgba(0,0,0,0.6)', ...(WEB ? { boxShadow: picked ? '0 0 0 1.5px #e8eef8, 0 0 12px rgba(232,238,248,0.45)' : rim ? `0 0 0 1px ${rim}, inset 0 2px 6px rgba(0,0,0,0.8)` : 'inset 0 2px 6px rgba(0,0,0,0.8), 0 1px 0 rgba(255,255,255,0.05)' } : null) }} />
      {children}
      {/* the plastic over the card, then the welded edge of the pocket */}
      <Image source={BA[film]} resizeMode="stretch" pointerEvents="none" accessible={false} style={{ position: 'absolute', left: ox, top: oy, width: ow, height: oh, opacity: sheen || empty ? 1 : 0.7 }} />
      <Image source={BA[seam]} resizeMode="stretch" pointerEvents="none" accessible={false} style={{ position: 'absolute', left: ox, top: oy, width: ow, height: oh, opacity: kind === 'gold' || kind === 'holo' ? 1 : 0.9 }} />
      {badge ? <View pointerEvents="none" style={{ position: 'absolute', top: SLEEVE_TOP + 3, right: SLEEVE_X / 2 + 2, maxWidth: width - 14, paddingHorizontal: 5, paddingVertical: 1.5, borderRadius: 3,
        backgroundColor: 'rgba(10,12,15,0.86)', borderWidth: 1, borderColor: line }}>
        <T mono size={9.5} w="bold" numberOfLines={1} style={{ color: ink }}>{badge.text}</T>
      </View> : null}
      {insert ? <View pointerEvents="none" style={{ position: 'absolute', [insert === 'after' ? 'right' : 'left']: -1, top: SLEEVE_TOP, height: ch, width: 3, borderRadius: 2, backgroundColor: '#f5d27a',
        ...(WEB ? { boxShadow: '0 0 8px rgba(245,210,122,0.85)' } : null) }} /> : null}
    </View>
  );
}

// Graded cards drawn in a slab: a clear case with a grading label on top (grader, grade, card name and number),
// like Collectr shows them. Our own generic drawing, coloured per grader; no grader's logo is copied.
import React, { useRef } from 'react';
import { usePref } from './prefs';
import { Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { F } from './theme';
import { CardArt } from './ui';
import { clean } from './data';

export const GRADERS = ['PSA', 'BGS', 'CGC', 'TAG', 'SGC', 'Other'];
export const GRADES = { PSA: ['10', '9', '8', '7', '6', '5', '4', '3', '2', '1'], other: ['10', '9.5', '9', '8.5', '8', '7.5', '7', '6', '5'] };
export const gradesFor = by => GRADES[by] || GRADES.other;

// "PSA 10" → { by: 'PSA', g: '10' }; "Other graded" → { by: 'Other', g: null }; Raw / Sealed / blank → null
export function parseGrade(cond) {
  const m = /^\s*(PSA|BGS|BECKETT|CGC|TAG|SGC|ACE|ARS|Other graded|Graded)\s*([\d]+(?:\.5)?)?/i.exec(cond || '');
  if (!m) return null;
  let by = m[1].toUpperCase();
  if (by === 'BECKETT') by = 'BGS';
  if (by === 'OTHER GRADED' || by === 'GRADED') by = 'Other';
  return { by, g: m[2] || null };
}
// back to the text kept on the collection item
export const gradeText = (by, g) => (by === 'Other' ? (g ? `Other graded ${g}` : 'Other graded') : `${by} ${g || '10'}`);

const WORDS = {
  PSA: { 10: 'GEM MT', 9: 'MINT', 8: 'NM-MT', 7: 'NM', 6: 'EX-MT', 5: 'EX', 4: 'VG-EX', 3: 'VG', 2: 'GOOD', 1: 'PR' },
  BGS: { 10: 'PRISTINE', 9.5: 'GEM MINT', 9: 'MINT', 8.5: 'NM-MT+', 8: 'NM-MT', 7.5: 'NEAR MINT+', 7: 'NEAR MINT' },
  other: { 10: 'GEM MINT', 9.5: 'MINT+', 9: 'MINT', 8.5: 'NM-MT+', 8: 'NM-MT', 7.5: 'NM+', 7: 'NM', 6: 'EX-MT', 5: 'EX' },
};
const wordOf = ({ by, g }) => (g == null ? '' : (WORDS[by] || WORDS.other)[Number(g)] || '');

// label colours: paper, ink, accent (border and grader name)
function look({ by, g }) {
  if (by === 'PSA') return { bg: '#ffffff', ink: '#16181a', ac: '#c8102e' };
  if (by === 'BGS') return g === '10' ? { bg: '#121212', ink: '#f1f1f1', ac: '#d4b25a' } : { bg: '#f3f3f1', ink: '#16181a', ac: g === '9.5' ? '#c9a64a' : '#9aa0a6' };
  if (by === 'CGC') return { bg: '#f5f7fb', ink: '#0d1b33', ac: '#1f4e9c' };
  if (by === 'TAG') return { bg: '#0f0f10', ink: '#f6f6f6', ac: '#e9e9e9' };
  if (by === 'SGC') return { bg: '#101211', ink: '#f3f3f3', ac: '#3aa76d' };
  return { bg: '#eef1ee', ink: '#16181a', ac: '#8b958d' };
}

// slab proportions, as parts of its width (a real slab is about 0.6 as wide as it is tall)
const P = { top: 0.06, label: 0.27, gap: 0.05, side: 0.08, inset: 0.025, bottom: 0.08 };
const CARD = 1 - 2 * P.side - 2 * P.inset;                       // card width inside the slab
const H = P.top + P.label + P.gap + CARD * 88 / 63 + 2 * P.inset + P.bottom;   // slab height / width
let gid = 0;

// grade: from parseGrade. name / sub: label lines. width: the slab's width, or with fit the width of the
// card-shaped box it has to sit in (so a slab lines up with raw cards in a grid or a row).
export function Slab({ grade, k, photo, num, top, name, sub, width, fit, qty, big, hero }) {
  const id = useRef(null); if (id.current == null) id.current = 'slabgloss' + gid++;
  const W = fit ? Math.floor((width * 88 / 63) / H) : width;
  const L = look(grade), word = wordOf(grade), mini = W < 64, s = n => Math.max(1, W * n);
  const cw = Math.round(W * CARD);
  const slab = (
    <View accessible accessibilityLabel={`${grade.by === 'Other' ? 'Graded' : grade.by} ${grade.g || ''} slab`.trim()}
      style={{ width: W, height: Math.round(W * H), borderRadius: s(0.05), backgroundColor: 'rgba(214,224,218,0.13)',
        borderWidth: 1, borderColor: 'rgba(235,242,238,0.34)', paddingTop: s(P.top), paddingHorizontal: s(P.side) - 1, alignItems: 'center', overflow: 'hidden' }}>
      {/* the label */}
      <View style={{ width: '100%', height: s(P.label), backgroundColor: L.bg, borderRadius: s(0.022), borderWidth: Math.max(1, W * 0.014), borderColor: L.ac,
        flexDirection: 'row', alignItems: 'center', paddingHorizontal: s(0.035), gap: s(0.03), overflow: 'hidden' }}>
        {mini ? <Text style={{ flex: 1, textAlign: 'right', color: L.ink, fontFamily: F.head, fontSize: s(0.15), lineHeight: s(0.18) }}>{grade.g || ''}</Text> : <>
          <View style={{ flex: 1, minWidth: 0, justifyContent: 'center' }}>
            {top ? <Text numberOfLines={1} style={{ color: L.ink, opacity: 0.8, fontFamily: F.semi, fontSize: s(0.042), lineHeight: s(0.052) }}>{top}</Text> : null}
            <Text numberOfLines={2} style={{ color: L.ink, fontFamily: F.bold, fontSize: s(0.052), lineHeight: s(0.061), textTransform: 'uppercase' }}>{name || 'Graded card'}</Text>
            {sub ? <Text numberOfLines={1} style={{ color: L.ink, opacity: 0.8, fontFamily: F.medium, fontSize: s(0.042), lineHeight: s(0.052) }}>{sub}</Text> : null}
          </View>
          <View style={{ alignItems: 'flex-end', justifyContent: 'center', minWidth: s(0.2) }}>
            <Text numberOfLines={1} style={{ color: L.ac, fontFamily: F.head, fontSize: s(0.048), lineHeight: s(0.058), letterSpacing: s(0.005) }}>{grade.by === 'Other' ? 'GRADED' : grade.by}</Text>
            {word ? <Text numberOfLines={1} style={{ color: L.ink, fontFamily: F.bold, fontSize: s(0.042), lineHeight: s(0.052) }}>{word}</Text> : null}
            <Text style={{ color: L.ink, fontFamily: F.head, fontSize: s(grade.g && grade.g.length > 2 ? 0.11 : 0.13), lineHeight: s(0.14) }}>{grade.g || '–'}</Text>
          </View>
        </>}
      </View>
      {/* the card window */}
      <View style={{ marginTop: s(P.gap), padding: s(P.inset), borderRadius: s(0.035), backgroundColor: 'rgba(0,0,0,0.28)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)' }}>
        <CardArt k={k} photo={photo} num={num} width={cw} big={big} hero={hero} />
      </View>
      {/* shine across the plastic */}
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 }}>
        <Svg width="100%" height="100%">
          <Defs>
            <LinearGradient id={id.current} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor="#ffffff" stopOpacity="0.16" />
              <Stop offset="0.38" stopColor="#ffffff" stopOpacity="0.03" />
              <Stop offset="0.55" stopColor="#ffffff" stopOpacity="0.09" />
              <Stop offset="1" stopColor="#ffffff" stopOpacity="0" />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${id.current})`} />
        </Svg>
      </View>
      {qty > 1 ? <View style={{ position: 'absolute', bottom: s(0.02) + 2, right: s(0.04) + 2, backgroundColor: 'rgba(10,13,11,0.85)', borderRadius: 999, paddingHorizontal: 6, paddingVertical: 1 }}>
        <Text style={{ color: '#f2f5f0', fontFamily: F.bold, fontSize: 11 }}>×{qty}</Text></View> : null}
    </View>
  );
  return fit ? <View style={{ width, height: Math.round(width * 88 / 63), alignItems: 'center', justifyContent: 'center' }}>{slab}</View> : slab;
}

// The picture for a collection item: a slab when it's graded (and the slab view is on), else the plain card.
// Takes the same props as CardArt plus the item (o) for its condition and label text.
export function OwnedArt({ o, cond, d, card, width, qty, big, k, photo, num, fit = true, tilt, noZoom, hero }) {
  const [on] = usePref('slabs', true);
  // a Japanese copy saved against the English card shows the Japanese card's picture
  if (o?.lang === 'JP' && k && k.startsWith('t:') && d?.jpOf) { const jp = d.jpOf(d.card(k)); if (jp) k = jp.k; }
  const g = parseGrade(cond ?? o?.cond);
  if (!on || !g || (o?.kind === 'Sealed')) return <CardArt k={k} photo={photo} num={num} width={width} qty={qty} big={big} tilt={tilt} noZoom={noZoom} hero={hero} />;
  const lang = o?.lang || 'EN', set = card && d && !card.mine ? d.cat?.byId[card.g] : null;
  const year = set?.date ? set.date.slice(0, 4) : null, code = set?.code && !/^\d+$/.test(set.code) ? set.code : null;
  const top = [year, 'ONE PIECE', lang === 'JP' ? 'JAPANESE' : lang !== 'EN' ? lang : null, code].filter(Boolean).join(' ');
  return <Slab grade={g} k={k} photo={photo} num={num} top={top} name={clean(o?.name || card?.n || '')} sub={num || ''} width={width} fit={fit} qty={qty} big={big} hero={hero} />;
}


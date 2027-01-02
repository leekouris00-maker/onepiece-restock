// The Pro membership card (2 Jan 2027): dark metal with brass engraving, drawn in code. Members see their own; everyone
// else sees what it looks like. The engraving is OneMate's ship's wheel, turned from fine lines like a banknote.
import React, { useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import Svg, { Circle, G, Line } from 'react-native-svg';
import { sheen, useTheme } from './theme';
import { T } from './ui';
import { Logo } from './logo';
import { useTilt } from './fx';

function Wheel({ size, color }) {
  const r = size / 2;
  const rings = useMemo(() => [0.98, 0.94, 0.9, 0.86, 0.66, 0.63, 0.6, 0.3, 0.27, 0.24], []);
  return (
    <Svg width={size} height={size} accessible={false}>
      {rings.map(k => <Circle key={k} cx={r} cy={r} r={r * k - 0.5} fill="none" stroke={color} strokeWidth={0.7} />)}
      <G>{Array.from({ length: 72 }, (_, i) => { const a = (i * Math.PI) / 36; return <Line key={i} x1={r + Math.cos(a) * r * 0.3} y1={r + Math.sin(a) * r * 0.3} x2={r + Math.cos(a) * r * 0.6} y2={r + Math.sin(a) * r * 0.6} stroke={color} strokeWidth={i % 9 === 0 ? 1.8 : 0.5} />; })}</G>
      <G>{Array.from({ length: 144 }, (_, i) => { const a = (i * Math.PI) / 72; return <Line key={i} x1={r + Math.cos(a) * r * 0.66} y1={r + Math.sin(a) * r * 0.66} x2={r + Math.cos(a + 0.09) * r * 0.86} y2={r + Math.sin(a + 0.09) * r * 0.86} stroke={color} strokeWidth={0.45} />; })}</G>
    </Svg>
  );
}

// name: who it belongs to. line: what they have ("Member · renews 3 Feb"). dim: not theirs yet.
export function ProCard({ name, line, dim, style }) {
  const c = useTheme(), box = useRef(null), [w, setW] = useState(0);
  useTilt(box, true, 'pan');
  return (
    <View ref={box} onLayout={e => setW(Math.round(e.nativeEvent.layout.width))} testID="pro-card" accessible accessibilityLabel={`OneMate Pro membership card${name ? `, ${name}` : ''}${line ? `, ${line}` : ''}`}
      style={[{ width: '100%', maxWidth: 400, aspectRatio: 1.62, borderRadius: 20, overflow: 'hidden', alignSelf: 'center', padding: 22, justifyContent: 'space-between', backgroundColor: '#12110f', borderWidth: 1, borderColor: 'rgba(226,178,63,0.38)',
        ...sheen('linear-gradient(128deg, #2b2821 0%, #151412 34%, #0c0c0a 58%, #221f18 100%)'), boxShadow: 'inset 0 1px 0 rgba(255,236,190,0.22), 0 24px 60px rgba(0,0,0,0.6), 0 2px 6px rgba(0,0,0,0.5)' }, style]}>
      {w ? <View pointerEvents="none" style={{ position: 'absolute', right: -w * 0.2, top: -w * 0.06, opacity: 0.34 }}><Wheel size={Math.round(w * 0.78)} color={c.brand} /></View> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Logo size={30} /><T w="semi" size={17}>OneMate</T>
      </View>
      <View style={{ gap: 4 }}>
        <T head size={42} style={{ color: c.brandHi, letterSpacing: -1, lineHeight: 46 }}>Pro</T>
        {name ? <T w="medium" size={15} numberOfLines={1}>{name}</T> : null}
        {line ? <T size={13} numberOfLines={1} style={{ color: dim ? c.mute : c.label }}>{line}</T> : null}
      </View>
    </View>
  );
}

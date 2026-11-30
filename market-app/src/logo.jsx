// OneMate logo: a ship's wheel holding a card. Refined version A (chosen 29 Nov 2026): ring, 8 handles with
// round knobs, a plain framed card in the middle (no star). Drawn without a tile unless `tile` is set.
import React from 'react';
import Svg, { Circle, Line, Rect } from 'react-native-svg';

const HANDLES = [0, 45, 90, 135, 180, 225, 270, 315].map(a => {
  const r = ((a - 90) * Math.PI) / 180, x = Math.cos(r), y = Math.sin(r);
  return { x1: 50 + 26 * x, y1: 50 + 26 * y, x2: 50 + 34.5 * x, y2: 50 + 34.5 * y, kx: 50 + 36.6 * x, ky: 50 + 36.6 * y };
});

export function Logo({ size = 28, c = '#c6f432', bg = '#0b0c0c', tile = false, label = 'OneMate' }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100" accessibilityLabel={label} accessibilityRole="image">
      {tile ? <Rect width="100" height="100" rx="22.37" fill={bg} /> : null}
      {HANDLES.map((h, i) => (
        <React.Fragment key={i}>
          <Line x1={h.x1} y1={h.y1} x2={h.x2} y2={h.y2} stroke={c} strokeWidth="5" />
          <Circle cx={h.kx} cy={h.ky} r="4.1" fill={c} />
        </React.Fragment>
      ))}
      <Circle cx="50" cy="50" r="25" fill="none" stroke={c} strokeWidth="7" />
      <Rect x="40.5" y="36.73" width="19" height="26.54" rx="2.85" fill={c} />
      {size > 24 ? <Rect x="43.78" y="40.01" width="12.44" height="19.98" rx="1.43" fill="none" stroke={bg} strokeWidth="1.6" /> : null}
    </Svg>
  );
}

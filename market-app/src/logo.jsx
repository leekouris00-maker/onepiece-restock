// OneMate logo (29 Nov 2026): a ship's wheel holding a card. Same drawing as public/apple-touch-icon.png.
import React from 'react';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';

export function Logo({ size = 28, c = '#c6f432', bg = '#0a0d0b', label = 'OneMate' }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100" accessibilityLabel={label} accessibilityRole="image">
      <Rect width="100" height="100" rx="22" fill={bg} />
      <Line x1="50.00" y1="19.00" x2="50.00" y2="11.00" stroke={c} strokeWidth="4.5" strokeLinecap="round"/>
      <Circle cx="50.00" cy="11.00" r="4" fill={c}/>
      <Line x1="71.92" y1="28.08" x2="77.58" y2="22.42" stroke={c} strokeWidth="4.5" strokeLinecap="round"/>
      <Circle cx="77.58" cy="22.42" r="4" fill={c}/>
      <Line x1="81.00" y1="50.00" x2="89.00" y2="50.00" stroke={c} strokeWidth="4.5" strokeLinecap="round"/>
      <Circle cx="89.00" cy="50.00" r="4" fill={c}/>
      <Line x1="71.92" y1="71.92" x2="77.58" y2="77.58" stroke={c} strokeWidth="4.5" strokeLinecap="round"/>
      <Circle cx="77.58" cy="77.58" r="4" fill={c}/>
      <Line x1="50.00" y1="81.00" x2="50.00" y2="89.00" stroke={c} strokeWidth="4.5" strokeLinecap="round"/>
      <Circle cx="50.00" cy="89.00" r="4" fill={c}/>
      <Line x1="28.08" y1="71.92" x2="22.42" y2="77.58" stroke={c} strokeWidth="4.5" strokeLinecap="round"/>
      <Circle cx="22.42" cy="77.58" r="4" fill={c}/>
      <Line x1="19.00" y1="50.00" x2="11.00" y2="50.00" stroke={c} strokeWidth="4.5" strokeLinecap="round"/>
      <Circle cx="11.00" cy="50.00" r="4" fill={c}/>
      <Line x1="28.08" y1="28.08" x2="22.42" y2="22.42" stroke={c} strokeWidth="4.5" strokeLinecap="round"/>
      <Circle cx="22.42" cy="22.42" r="4" fill={c}/>
      <Circle cx="50" cy="50" r="26" fill="none" stroke={c} strokeWidth="8"/>
      <Rect x="41" y="37" width="18" height="26" rx="3" fill={c}/>
      <Rect x="43.5" y="39.5" width="13" height="21" rx="1.6" fill="none" stroke={bg} strokeWidth="1.3"/>
      <Path d="M50 45.5 L51.44 48.56 L54.5 50 L51.44 51.44 L50 54.5 L48.56 51.44 L45.5 50 L48.56 48.56 Z" fill={bg}/>
    </Svg>
  );
}

// A bounty rank's medal (27 Dec 2026): <Medal id="warlord" size={52} locked={false} />. Pictures in src/rankassets.js.
import React from 'react';
import { Image } from 'react-native';
import { RANK_ART } from './rankassets';

export function Medal({ id, size = 52, locked, label, style }) {
  const a = RANK_ART[id] || RANK_ART.rookie;
  return <Image source={locked ? a.locked : size > 100 ? a.large : a.medal} style={[{ width: size, height: size }, style]} resizeMode="contain"
    fadeDuration={0} accessible={!!label} accessibilityLabel={label} aria-hidden={label ? undefined : true} accessibilityIgnoresInvertColors />;
}

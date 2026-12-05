// "Prices from TCGplayer": shown wherever a price comes from TCGplayer's market data, with a link back to
// TCGplayer (the card's own page when there is one). Goes through openBuy, so the affiliate link is used.
import React from 'react';
import { Text } from 'react-native';
import { useTheme } from './theme';
import { T } from './ui';
import { openBuy, tcgProduct } from './earn';

export const TCG_HOME = 'https://www.tcgplayer.com/search/one-piece-card-game/product';

export function TcgCredit({ k, extra, size = 12, style }) {
  const c = useTheme();
  const url = (k && tcgProduct(k)) || TCG_HOME;
  return (
    <T mute size={size} style={[{ marginTop: 10 }, style]}>
      {'Prices from '}
      <Text accessibilityRole="link" onPress={() => openBuy(url)} style={{ color: c.link, textDecorationLine: 'underline' }}>TCGplayer</Text>
      {extra ? ` · ${extra}` : ''}
    </T>
  );
}

// Once, for people whose cards changed price method (30 Dec 2026): English cards with enough eBay sales are valued on
// what they sell for now, not TCGplayer's US price, so a total can drop overnight with nothing sold. Closed for good on tap.
import React from 'react';
import { useData } from './data';
import { usePref } from './prefs';
import { Note } from './ui';

export function PriceMethodNote({ style }) {
  const d = useData();
  const [seen, setSeen] = usePref('priceMethodSeen', false);
  if (seen !== false || !d.loaded || !d.cat) return null;
  const n = d.owned.filter(o => o.status !== 'sold' && /^t:(?!x-)/.test(o.card || '') && d.ownVal(o).src === 'eBay recent sales').length;
  if (!n) return null;
  return (
    <Note tone="info" title="Your total may have changed" action="Got it" onAction={() => setSeen(true)} style={style}>
      {`${n} of your cards ${n === 1 ? 'is' : 'are'} now valued on what ${n === 1 ? 'it sells' : 'they sell'} for on eBay, not the US price, which often ran high. Your cards haven’t changed.`}
    </Note>
  );
}

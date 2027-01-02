import React from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useData, clean } from './data';
import { useTheme } from './theme';
import { CardArt, Delta, T } from './ui';
import { srcShort } from './find';
import { nameParts } from './insight';
import { morph } from './morph';
import { soldNow } from './recent';
import { cardLink, setLink } from './link';
import { priceOf } from './shown';
// memo: long result lists don't redraw every row on each letter typed (each row still follows data changes)
export const CardRow = React.memo(function CardRow({ card, showSet, onOpen, active }) {
  const d = useData(), c = useTheme();
  const sl = d.salesOf(card.k), last = sl[0], cp = d.compOf(card.k), mv = d.move(card), own = d.ownCount(card.k);
  const [name, ver] = card.t === 'sealed' ? [clean(card.n), ''] : nameParts(clean(card.n));
  const ebay = last ? d.money(d.toUsd(last.price, last.cur)) : cp ? d.money(soldNow(cp)) : null;
  return (
    <Pressable accessibilityRole="button" {...cardLink(card.k, e => { onOpen && onOpen(); morph(e, () => router.push({ pathname: '/card/[k]', params: { k: card.k } })); })} accessibilityLabel={`${clean(card.n)}, ${card.num || ''}${own ? `, you own ${own}` : ''}, ${d.money(priceOf(card))}`}
      style={({ pressed, hovered }) => ({ flexDirection: 'row', gap: 14, alignItems: 'center', paddingVertical: 10, paddingHorizontal: 18, opacity: pressed ? 0.6 : 1,
        borderRadius: 8, backgroundColor: active ? c.soft : hovered ? 'rgba(255,255,255,0.03)' : 'transparent' })}>
      <CardArt k={card.k} photo={d.photoOf(card.k)} num={card.num} width={46} />
      <View style={{ flex: 1, gap: 2 }}>
        <T size={15} w="medium" numberOfLines={1}>{name}</T>
        {/* 30 Dec 2026: the version has its own place (two lines if it needs them) instead of being cut off the name */}
        <T size={12.5} mute numberOfLines={ver || card.src ? 2 : 1}>
          {own ? <T size={12.5} w="medium" style={{ color: c.ink }}>{'You own ' + own + '  ·  '}</T> : null}
          {[card.num, ver || card.r, card.jp ? (card.src ? 'JP ' + srcShort(card.src) : card.ver ? 'JP ' + card.ver : 'JP') : null, showSet && !ver ? (card.mine ? card.setName : d.cat?.byId[card.g]?.code) : null].filter(Boolean).join(' · ')}
        </T>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 2 }}>
        <T w="medium" size={15}>{card.mine ? (ebay || '–') : d.money(priceOf(card))}</T>
        {card.jp ? <T size={12} mute>{card.ms === 'cm' ? 'Cardmarket JP' : card.ms === 'ebay' ? 'eBay JP' : card.ms === 'en' ? 'EN guide' : 'no price yet'}</T>
          : mv != null && Math.abs(mv) >= 0.05 ? <Delta pct={mv} size={12} />
          : !card.mine && ebay && card.p == null ? <T size={12} mute>eBay {ebay}</T> : null}
      </View>
    </Pressable>
  );
});

export const SetRow = React.memo(function SetRow({ set, count, active }) {
  const c = useTheme();
  return (
    <Pressable accessibilityRole="button" {...setLink(set)}
      style={({ pressed, hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, paddingHorizontal: 18, opacity: pressed ? 0.6 : 1,
        borderRadius: 8, backgroundColor: active ? c.soft : hovered ? 'rgba(255,255,255,0.03)' : 'transparent' })}>
      <View style={{ width: 54, height: 36, borderRadius: 6, borderWidth: 1, borderColor: c.edge, alignItems: 'center', justifyContent: 'center' }}>
        <T mono size={11} numberOfLines={1}>{set.code}</T>
      </View>
      <View style={{ flex: 1 }}>
        <T w="medium" size={15} numberOfLines={1}>{set.name}</T>
        {set.date || count ? <T size={12} mute>{[set.date, count ? `${count} cards` : null].filter(Boolean).join(' · ')}</T> : null}
      </View>
      <Ionicons name="chevron-forward" size={16} color={c.mute} />
    </Pressable>
  );
});

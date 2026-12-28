// "Up for trade" on a card page (2 Dec 2026): collectors who share their trade list and have this card (any version).
// Tap one to open their list with the card already picked, then Ask to trade.
import React, { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useData } from './data';
import { useTheme } from './theme';
import { Panel, T } from './ui';
import { versionTag } from './find';
import { placeText, tradersFor, useBlocks } from './traders';

export function UpForTrade({ card, versions }) {
  const d = useData(), c = useTheme();
  const [list, setList] = useState(null), blocks = useBlocks();
  const keys = [card.k, ...(versions || []).map(v => v.k)].filter(Boolean);
  const num = String(card.num || '').toUpperCase();
  useEffect(() => { let live = true; setList(null); tradersFor(keys.slice(0, 200), num ? [num] : []).then(x => live && setList(x)); return () => { live = false; }; }, [card.k, blocks]);
  if (!list || !list.length) return null;
  return (
    <Panel title={`Up for trade (${list.length})`} style={{ marginTop: 16 }} right={<Pressable onPress={() => router.push('/traders')} hitSlop={8}><T size={12.5} style={{ color: c.accent }}>All traders</T></Pressable>}>
      {list.slice(0, 8).map(t => {
        const mine = (t.cards || []).filter(x => x.card === card.k);
        const shown = mine.length ? mine : t.cards || [];
        const what = shown.slice(0, 3).map(x => { const v = x.card ? d.card(x.card) : null; return [v ? versionTag(d.cat, v) : x.num, x.cond && x.cond !== 'Raw' ? x.cond : null, x.lang && x.lang !== 'EN' ? x.lang : null, x.qty > 1 ? `×${x.qty}` : null].filter(Boolean).join(' '); }).join(' · ');
        return (
          <Pressable key={t.id} onPress={() => router.push({ pathname: '/t/[id]', params: { id: t.id, pick: shown.map(x => x.id).join(',') } })} accessibilityRole="button"
            accessibilityLabel={`${t.name}${placeText(t) ? ', ' + placeText(t) : ''}: ${what}. Open their trade list`}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6, opacity: pressed ? 0.6 : 1 })}>
            <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: c.soft, alignItems: 'center', justifyContent: 'center' }}>
              <T w="bold" size={14}>{(t.name || '?').slice(0, 1).toUpperCase()}</T>
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <T w="semi" size={14} numberOfLines={1}>{t.name}{placeText(t) ? <T mute size={12.5}>{`  ${placeText(t)}`}</T> : null}</T>
              <T mute size={12.5} numberOfLines={1}>{what}</T>
            </View>
            <Ionicons name="chevron-forward" size={18} color={c.mute} />
          </Pressable>
        );
      })}
      <T mute size={11.5}>Collectors who share their trade list. Tap one to pick cards and send a trade request.</T>
    </Panel>
  );
}

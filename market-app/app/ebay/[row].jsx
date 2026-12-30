// One eBay shop row in full (Market › Shop › eBay › See all): every listing in a grid, clocks counting down.
import React, { useMemo } from 'react';
import { ScrollView, View, useWindowDimensions } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useTrack } from '../../src/data';
import { useTheme } from '../../src/theme';
import { Empty, Loading, T } from '../../src/ui';
import { usePref } from '../../src/prefs';
import { EbayTile, useEbayShop, useNow, visible } from '../../src/ebayshop';

export default function EbayRow() {
  const { row } = useLocalSearchParams();
  const c = useTheme(), { width } = useWindowDimensions();
  useTrack('ebay_row');
  const { rows } = useEbayShop();
  const now = useNow();
  const [auOnly] = usePref('ebayAuOnly', false);
  const r = (rows || []).find(x => x.id === row);
  const list = useMemo(() => (r ? visible(r.items, now, auOnly) : []), [r, now, auOnly]);
  const inner = Math.min(width, 1100) - 36, gap = 12;
  const cols = Math.max(2, Math.floor((inner + gap) / (168 + gap)));
  const w = Math.floor((inner - gap * (cols - 1)) / cols);
  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={{ padding: 18, paddingTop: 8, paddingBottom: 60, gap: 14, width: '100%', maxWidth: 1100, alignSelf: 'center' }}>
      <Stack.Screen options={{ title: r ? r.title : 'eBay' }} />
      {!rows ? <Loading rows={6} art /> : !r ? <Empty>This row isn’t here any more.</Empty> : null}
      {r && !list.length ? <Empty>{auOnly ? 'Nothing from Australia in this row right now.' : 'Nothing right now. Check back soon.'}</Empty> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap }}>
        {list.map(x => <EbayTile key={x.id} x={x} width={w} now={now} tag={'shop-' + r.id} />)}
      </View>
      {list.length ? <T mute size={11.5}>{auOnly ? 'Posted from Australia only. ' : 'Listings that post to Australia. '}Prices in A$; tap to open on eBay. Green dot: 10%+ under the same card and grade elsewhere; yellow: within 10%; red: over.</T> : null}
    </ScrollView>
  );
}

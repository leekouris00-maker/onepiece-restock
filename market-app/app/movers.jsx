// Movers (12 Dec 2026): your cards, price movers (up or down over 24h / 7d / 30d) and meta movers (cards showing up
// more or less in winning decks, from meta.json). Price movers leave out cards that are listed a lot but not selling.
import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { clean, useData, useTrack } from '../src/data';
import { CardRow } from '../src/rows';
import { OwnedRow } from '../src/tiles';
import { CardArt, Chip, Empty, T } from '../src/ui';
import { TcgCredit } from '../src/credit';
import { useTheme } from '../src/theme';
import { cardsFor, useGame } from '../src/game';
import { usePref } from '../src/prefs';
import { PERIODS, hotMovers, periodMove, useInterest } from '../src/morepicks';

const TABS = [['mine', 'My cards'], ['price', 'Price movers'], ['meta', 'Meta movers']];

export default function Movers() {
  useTrack('movers');
  const d = useData(), c = useTheme();
  const p = useLocalSearchParams();
  const [tab, setTab] = useState(TABS.some(t => t[0] === p.tab) ? p.tab : d.session ? 'mine' : 'price');
  const [dir, setDir] = useState(p.dir === 'down' ? -1 : 1);
  const [days, setDays] = usePref('moverDays', 7);
  const { meta } = useGame();
  const { dead } = useInterest();
  const data = useMemo(() => {
    if (!d.cat) return [];
    if (tab === 'mine') return d.owned.filter(o => o.status !== 'sold').map(o => ({ o, a: d.unitAt(o, 0), b: d.unitAt(o, days) }))
      .filter(x => x.a && x.b && x.a !== x.b).sort((x, y) => Math.abs(y.a - y.b) / y.b - Math.abs(x.a - x.b) / x.b).map(x => ({ key: x.o.id, o: x.o }));
    if (tab === 'price') return hotMovers(d, days, dead, dir).slice(0, 100).map(r => ({ key: r.x.k, card: r.x, mv: r.mv }));
    const list = meta ? (dir > 0 ? meta.rising : meta.falling) || [] : [];
    return list.map(r => ({ key: 'm:' + r.num, num: r.num, rate: r.rate, prev: r.prev, delta: r.delta, card: cardsFor(d, r.num)[0] || null }));
  }, [tab, dir, days, d.cat, d.owned, meta, dead]);
  const pl = PERIODS.find(x => x[0] === days)?.[1] || '7d';
  const note = tab === 'mine' ? `Your items with a price change over the last ${pl}, biggest first.`
    : tab === 'price' ? `Cards worth A$10 or more, biggest ${pl} ${dir > 0 ? 'rise' : 'drop'} first. Cards listed a lot but not selling on eBay are left out.`
    : meta ? `Cards in ${dir > 0 ? 'more' : 'fewer'} top-8 decks over the last ${meta.window_days || 14} days than the ${meta.window_days || 14} before (${meta.source || 'online tournaments'}).` : 'Loading the meta…';
  return (
    <FlatList data={data} keyExtractor={x => x.key} style={{ width: '100%', maxWidth: 900, alignSelf: 'center' }}
      ListHeaderComponent={<View style={{ padding: 18, gap: 10 }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {TABS.map(([v, l]) => <Chip key={v} on={tab === v} onPress={() => setTab(v)}>{l}</Chip>)}
        </ScrollView>
        {tab !== 'mine' ? <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          <Chip on={dir > 0} onPress={() => setDir(1)}>{tab === 'meta' ? 'Rising' : 'Up'}</Chip>
          <Chip on={dir < 0} onPress={() => setDir(-1)}>{tab === 'meta' ? 'Falling' : 'Down'}</Chip>
        </View> : null}
        {tab !== 'meta' ? <View style={{ flexDirection: 'row', gap: 8 }}>
          {PERIODS.map(([v, l]) => <Chip key={v} on={days === v} onPress={() => setDays(v)}>{l}</Chip>)}
        </View> : null}
        <T mute size={13}>{note}</T>
        {tab !== 'meta' ? <TcgCredit style={{ marginTop: 0 }} /> : null}
      </View>}
      ListEmptyComponent={<Empty>{tab === 'mine' ? `None of your items changed price over ${pl}.` : tab === 'meta' ? `No cards ${dir > 0 ? 'rising' : 'falling'} in the meta right now.` : 'No changes yet.'}</Empty>}
      renderItem={({ item }) => item.o ? <View style={{ paddingHorizontal: 18 }}><OwnedRow o={item.o} /></View>
        : tab === 'meta' ? <MetaRow r={item} />
        : <View><CardRow card={item.card} showSet />
            <T size={12} style={{ paddingHorizontal: 18, marginTop: -6, marginBottom: 6, color: item.mv >= 0 ? c.up : c.down }}>{`${item.mv >= 0 ? '▲' : '▼'} ${Math.abs(item.mv).toFixed(1)}% over ${pl}`}</T></View>}
      contentContainerStyle={{ paddingBottom: 60 }} />
  );
}

function MetaRow({ r }) {
  const d = useData(), c = useTheme();
  const x = r.card;
  return (
    <Pressable onPress={() => (x ? router.push({ pathname: '/card/[k]', params: { k: x.k } }) : null)} accessibilityRole="button"
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, paddingVertical: 8, backgroundColor: pressed ? c.raise : 'transparent' })}>
      <CardArt k={x ? x.k : null} num={r.num} width={40} noZoom />
      <View style={{ flex: 1, minWidth: 0 }}>
        <T w="semi" size={14} numberOfLines={1}>{x ? `${clean(x.n)} · ${r.num}` : r.num}</T>
        <T mute size={12.5}>{`In ${Math.round((r.rate || 0) * 100)}% of top decks (was ${Math.round((r.prev || 0) * 100)}%)${x && x.m != null ? ` · ${d.money(x.m)}` : ''}`}</T>
      </View>
      <T w="semi" size={13.5} style={{ color: r.delta >= 0 ? c.up : c.down }}>{`${r.delta >= 0 ? '+' : '−'}${Math.abs(Math.round((r.delta || 0) * 100))} pts`}</T>
    </Pressable>
  );
}

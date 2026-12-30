// Movers (12 Dec 2026): your cards, price movers (up or down over 24h / 7d / 30d) and meta movers (cards showing up
// more or less in winning decks, from meta.json). Price movers leave out cards that are listed a lot but not selling.
// 12 Dec 2026 (clearer): each price mover shows then → now in A$, the dollar and % change, and how many sold on eBay
// over 7 / 30 days with a "Sells fast / steadily / slowly" tag; "Only cards that sell" hides thinly traded moves;
// a short "How to read this" explains where the numbers come from. Meta movers say "in X% of decks, up from Y%" (estimated over
// every player since 12 Dec: see meta_radar.py).
import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, View } from 'react-native';
import { nameParts } from '../src/insight';
import { router, useLocalSearchParams } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { clean, useData, useTrack } from '../src/data';
import { OwnedRow } from '../src/tiles';
import { CardArt, Chip, Empty, T } from '../src/ui';
import { TcgCredit } from '../src/credit';
import { useTheme } from '../src/theme';
import { basisText, cardsFor, deckWord, fieldBasis, useGame } from '../src/game';
import { usePref } from '../src/prefs';
import { PERIODS, SoldLine, hotMovers, soldOf, useInterest } from '../src/morepicks';
import { HScroll } from '../src/hscroll';

const TABS = [['mine', 'My cards'], ['price', 'Price movers'], ['meta', 'Meta movers']];
const SELLING = 5;      // "Only cards that sell": 5+ eBay sales in the last 30 days
const SPAN = { 1: '24 hours', 7: '7 days', 30: '30 days' };

export default function Movers() {
  useTrack('movers');
  const d = useData(), c = useTheme();
  const p = useLocalSearchParams();
  const [tab, setTab] = useState(TABS.some(t => t[0] === p.tab) ? p.tab : d.session ? 'mine' : 'price');
  const [dir, setDir] = useState(p.dir === 'down' ? -1 : 1);
  const [days, setDays] = usePref('moverDays', 7);
  const [selling, setSelling] = usePref('moverSelling', false);
  const [help, setHelp] = useState(false);
  const { meta } = useGame();
  const { dead, demand } = useInterest();
  const data = useMemo(() => {
    if (!d.cat) return [];
    if (tab === 'mine') return d.owned.filter(o => o.status !== 'sold').map(o => ({ o, a: d.unitAt(o, 0), b: d.unitAt(o, days) }))
      .filter(x => x.a && x.b && x.a !== x.b).sort((x, y) => Math.abs(y.a - y.b) / y.b - Math.abs(x.a - x.b) / x.b).map(x => ({ key: x.o.id, o: x.o }));
    if (tab === 'price') return hotMovers(d, days, dead, dir).map(r => ({ key: r.x.k, card: r.x, mv: r.mv, s: soldOf(d, demand, r.x.k) }))
      .filter(r => !selling || (r.s && r.s.n30 >= SELLING)).slice(0, 100);
    const list = meta ? (dir > 0 ? meta.rising : meta.falling) || [] : [];
    return list.map(r => { const card = cardsFor(d, r.num)[0] || null; return { key: 'm:' + r.num, num: r.num, rate: r.rate, prev: r.prev, delta: r.delta, card, s: card ? soldOf(d, demand, card.k) : null }; });
  }, [tab, dir, days, selling, d.cat, d.owned, meta, dead, demand]);
  const pl = PERIODS.find(x => x[0] === days)?.[1] || '7d';
  const note = tab === 'mine' ? `Your items with a price change over the last ${SPAN[days]}, biggest first.`
    : tab === 'price' ? `Cards worth A$10 or more that ${dir > 0 ? 'went up' : 'went down'} the most in the last ${SPAN[days]}.`
    : meta ? `Cards in ${dir > 0 ? 'more' : 'fewer'} ${fieldBasis(meta) ? 'decks' : 'top-8 decks'} over the last ${meta.window_days || 14} days than the ${meta.window_days || 14} days before (${meta.source || 'online tournaments'}, ${basisText(meta)}).` : 'Loading the meta…';
  return (
    <FlatList data={data} keyExtractor={x => x.key} style={{ width: '100%', maxWidth: 900, alignSelf: 'center' }}
      ListHeaderComponent={<View style={{ padding: 18, gap: 10 }}>
        <HScroll contentContainerStyle={{ gap: 8 }}>
          {TABS.map(([v, l]) => <Chip key={v} on={tab === v} onPress={() => setTab(v)}>{l}</Chip>)}
        </HScroll>
        {tab !== 'mine' ? <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          <Chip on={dir > 0} onPress={() => setDir(1)}>{tab === 'meta' ? 'Rising' : 'Up'}</Chip>
          <Chip on={dir < 0} onPress={() => setDir(-1)}>{tab === 'meta' ? 'Falling' : 'Down'}</Chip>
          {tab === 'price' ? <Chip on={selling} onPress={() => setSelling(!selling)}>Only cards that sell</Chip> : null}
        </View> : null}
        {tab !== 'meta' ? <View style={{ flexDirection: 'row', gap: 8 }}>
          {PERIODS.map(([v, l]) => <Chip key={v} on={days === v} onPress={() => setDays(v)}>{l}</Chip>)}
        </View> : null}
        <T mute size={13}>{note}</T>
        {tab !== 'mine' ? <Pressable onPress={() => setHelp(!help)} hitSlop={6} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start' }}>
          <Ionicons name="help-circle-outline" size={15} color={c.accent} /><T size={13} w="medium" style={{ color: c.accent }}>How to read this</T>
          <Ionicons name={help ? 'chevron-up' : 'chevron-down'} size={13} color={c.accent} />
        </Pressable> : null}
        {help && tab === 'price' ? <View style={{ gap: 6, padding: 12, borderRadius: 10, backgroundColor: c.soft }}>
          <T size={13}>{'• Price: the TCGplayer market price (what the card sells for in the US), shown in A$.'}</T>
          <T size={13}>{`• A$12 → A$18: the price ${SPAN[days]} ago, then today. The % and +A$ are the difference.`}</T>
          <T size={13}>{'• Sold on eBay: how many copies sold on eBay in the last 7 and 30 days. More sales = easier to buy or sell near that price.'}</T>
          <T size={13}>{'• Sells fast (15+ a month) · steadily (5–14) · slowly (1–4) · Not selling (0). A big move on a slow card can come from just one or two sales, so it may not last.'}</T>
          <T size={13}>{'• Cards with lots of eBay listings and no sales are left out.'}</T>
        </View> : null}
        {help && tab === 'meta' ? <View style={{ gap: 6, padding: 12, borderRadius: 10, backgroundColor: c.soft }}>
          {fieldBasis(meta) ? <>
            <T size={13}>{'• “In 12% of decks, up from 4%”: about 12% of all decks in recent online tournaments ran this card, compared with 4% in the two weeks before.'}</T>
            <T size={13}>{'• It’s an estimate: we know the leader every player used, but most players don’t publish their list, so each leader’s usual cards come from the lists that were published.'}</T>
          </> : <T size={13}>{'• “In 30% of top decks, up from 18%”: of the decks that made top 8 in recent online tournaments, 30% ran this card, compared with 18% in the two weeks before.'}</T>}
          <T size={13}>{'• Rising cards are being played more. Their price often follows, but not always.'}</T>
        </View> : null}
        {tab !== 'meta' ? <TcgCredit style={{ marginTop: 0 }} /> : null}
      </View>}
      ListEmptyComponent={<Empty>{tab === 'mine' ? `None of your items changed price over ${pl}.` : tab === 'meta' ? `No cards ${dir > 0 ? 'rising' : 'falling'} in the meta right now.`
        : selling ? `No card with ${SELLING}+ eBay sales this month moved over ${pl}. Turn off “Only cards that sell” to see them all.` : 'No changes yet.'}</Empty>}
      renderItem={({ item }) => item.o ? <View style={{ paddingHorizontal: 18 }}><OwnedRow o={item.o} /></View>
        : tab === 'meta' ? <MetaRow r={item} /> : <PriceRow r={item} days={days} />}
      contentContainerStyle={{ paddingBottom: 60 }} />
  );
}

// art · name · "A$12.40 → A$18.10 in 7 days" · sold on eBay | big % and +A$ on the right
function PriceRow({ r, days }) {
  const d = useData(), c = useTheme();
  const x = r.card, up = r.mv >= 0, col = up ? c.up : c.down;
  const then = d.priceAt(x, days), diff = then != null ? x.m - then : null;
  return (
    <Pressable onPress={() => router.push({ pathname: '/card/[k]', params: { k: x.k } })} accessibilityRole="button"
      accessibilityLabel={`${clean(x.n)}, ${up ? 'up' : 'down'} ${Math.abs(r.mv).toFixed(1)} percent in ${SPAN[days]}`}
      style={({ pressed, hovered }) => ({ flexDirection: 'row', gap: 12, alignItems: 'center', paddingVertical: 10, paddingHorizontal: 18, backgroundColor: pressed || hovered ? c.raise : 'transparent' })}>
      <CardArt k={x.k} photo={d.photoOf(x.k)} num={x.num} width={44} noZoom />
      <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
        <T size={15} w="medium" numberOfLines={1}>{nameParts(clean(x.n))[0]}</T>
        <T size={12.5} mute numberOfLines={1}>{[x.num, nameParts(clean(x.n))[1] || x.r, d.cat?.byId[x.g]?.code].filter(Boolean).join(' · ')}</T>
        {then != null ? <T size={13} numberOfLines={1}><T size={13} mute>{d.money(then)}</T>{'  →  '}<T size={13} w="semi">{d.money(x.m)}</T><T size={13} mute>{`  in ${SPAN[days]}`}</T></T> : null}
        <SoldLine s={r.s} />
      </View>
      <View style={{ alignItems: 'flex-end', gap: 2 }}>
        <T w="semi" size={16} style={{ color: col }}>{`${up ? '▲' : '▼'} ${Math.abs(r.mv).toFixed(1)}%`}</T>
        {diff != null ? <T size={12.5} mono style={{ color: col }}>{`${up ? '+' : '−'}${d.money(Math.abs(diff))}`}</T> : null}
      </View>
    </Pressable>
  );
}

function MetaRow({ r }) {
  const d = useData(), c = useTheme();
  const { meta } = useGame();
  const x = r.card, up = (r.delta || 0) >= 0;
  const now = Math.round((r.rate || 0) * 100), was = Math.round((r.prev || 0) * 100);
  return (
    <Pressable onPress={() => (x ? router.push({ pathname: '/card/[k]', params: { k: x.k } }) : null)} accessibilityRole="button"
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, paddingVertical: 10, backgroundColor: pressed ? c.raise : 'transparent' })}>
      <CardArt k={x ? x.k : null} num={r.num} width={44} noZoom />
      <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
        <T w="semi" size={14} numberOfLines={1}>{x ? `${clean(x.n)} · ${r.num}` : r.num}</T>
        <T size={13} style={{ color: up ? c.up : c.down }}>{`${up ? '▲' : '▼'} In ${now}% of ${deckWord(meta)}, ${up ? 'up' : 'down'} from ${was}%`}</T>
        {x ? <SoldLine s={r.s} /> : null}
      </View>
      {x && x.m != null ? <T w="medium" size={15}>{d.money(x.m)}</T> : null}
    </Pressable>
  );
}

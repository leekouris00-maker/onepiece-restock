import React, { useMemo, useState } from 'react';
import { FlatList, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useData, clean } from '../../src/data';
import { CARD, useTheme } from '../../src/theme';
import { ArtLight } from '../../src/light';
import { CardRow } from '../../src/rows';
import { Button, CardArt, Chip, Empty, Info, Loading, Select, T } from '../../src/ui';
import { nameParts } from '../../src/insight';
import { setProgress } from '../../src/sets';
import { setDate, setIdOf } from '../../src/setlink';
import { usePref } from '../../src/prefs';
import { BoxEV } from '../../src/ev';
import { Progress } from '../../src/progress';
import { ChipRow, Screen } from '../../src/screen';
import { useWide } from '../../src/layout';
import { TcgCredit } from '../../src/credit';
import { nameSet, usePageTitle } from '../../src/pagetitle';
import { priceOf } from '../../src/shown';
const SORTS = [['price', 'Highest price'], ['num', 'Card number'], ['move', 'Biggest move']];

export default function SetScreen() {
  const { id: asked } = useLocalSearchParams();
  const d = useData(), c = useTheme(), wide = useWide();
  const id = useMemo(() => setIdOf(d.cat, asked), [d.cat, asked]);     // /set/OP09 works as well as the set's own id
  const [type, setType] = useState('card');
  const [ebay, setEbay] = useState(false);
  const [sort, setSort] = useState('price');
  const [missingOnly, setMissingOnly] = useState(false);
  const [master, setMaster] = usePref('masterSet', false);
  const mine = String(id).startsWith('mine:');
  const set = mine ? { name: String(id).slice(5), code: '' } : d.cat?.byId[id];
  usePageTitle(asked ? '/set/' + asked : null, set && !mine ? nameSet(String(id).startsWith('jp') ? `${set.name} (Japanese)` : set.name) : null);
  const jp = String(id).startsWith('jp');
  const all = useMemo(() => (mine ? d.custom.filter(x => x.g === id) : d.cat ? d.cat.inSet(id) : []), [d.cat, d.custom, id]);
  const prog = useMemo(() => (mine || !d.cat ? null : setProgress(d, id, master)), [d.cat, d.owned, id, master]);
  const list = useMemo(() => {
    let l = all;
    if (missingOnly && prog) { const miss = new Set(prog.missing.map(x => x.k)); l = master ? l.filter(x => miss.has(x.k)) : prog.missing; }
    else if (ebay) l = l.filter(x => d.salesOf(x.k).length || d.compOf(x.k));
    else if (!mine && !jp) l = l.filter(x => x.t === type);
    const by = { price: (a, b) => (priceOf(b) ?? -1) - (priceOf(a) ?? -1), num: (a, b) => a.num.localeCompare(b.num, undefined, { numeric: true }), move: (a, b) => Math.abs(d.move(b) ?? 0) - Math.abs(d.move(a) ?? 0) };
    return [...l].sort(by[sort]);
  }, [all, type, ebay, sort, d.sales, d.watch, d.comps, missingOnly, prog, master]);
  if (!set) {
    const waiting = !d.cat || (jp && !d.cat.jpSets);                    // Japanese sets arrive a moment after the English ones
    return waiting ? (d.catError ? <Empty>{d.catError}</Empty> : <Loading rows={8} art style={{ padding: 18 }} />) : <Screen max={560}><Empty>We can’t find that set.</Empty><Button ghost onPress={() => router.replace('/search')}>Browse all sets</Button></Screen>;
  }
  const nm = mine ? set.name : String(set.name || '').replace(/^[A-Z]{2,4}-?\d{2}(-[A-Z]{2}\d{2})?:\s*/, '').replace(/\s*\(Japanese\)\s*$/, '') || set.name;
  const top = list.filter(x => priceOf(x) != null).reduce((a, x) => (!a || priceOf(x) > priceOf(a) ? x : a), null);
  return (
    <>
      <Stack.Screen options={{ title: jp ? `${set.code} JP` : set.code || 'My cards' }} />
      <FlatList key={wide ? 'wide' : 'phone'} numColumns={wide ? 2 : 1} columnWrapperStyle={wide ? { paddingHorizontal: 14, gap: 12 } : undefined}
        data={list} keyExtractor={x => x.k} initialNumToRender={20} windowSize={9}
        style={{ width: '100%', maxWidth: wide ? 1100 : undefined, alignSelf: 'center' }}
        ListHeaderComponent={<View style={{ padding: wide ? 32 : 18, paddingBottom: 18, gap: 10 }}>
          {/* 2 Jan 2027: the set's dearest card lights its page and stands beside the name; the code has its own line */}
          {top ? <ArtLight k={top.k} height={320} strength={0.7} at="80%" reach={wide ? '20%' : '62%'} /> : null}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 18, minHeight: 120, marginBottom: 6 }}>
            <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
              {set.code ? <T mono size={13} style={{ color: c.brand }}>{jp ? `${set.code} JP` : set.code}</T> : null}
              <T serif size={nm.length > 44 ? 20 : nm.length > 22 ? 24 : 34} style={{ lineHeight: nm.length > 44 ? 25 : nm.length > 22 ? 29 : 38 }} accessibilityRole="header">{nm}</T>
            </View>
            {top ? <View style={{ transform: [{ rotate: '5deg' }], marginRight: 6 }}><CardArt k={top.k} num={top.num} width={82} big noZoom /></View> : null}
          </View>
          <T size={13} style={{ color: c.label }}>{[String(setDate(set.date) || '').replace(/^./, x => x.toUpperCase()), `${list.length} ${type === 'sealed' ? 'products' : 'cards'}`, top && `top card ${nameParts(clean(top.n))[0]} ${d.money(priceOf(top))}`].filter(Boolean).join(' · ')}</T>
          {prog && prog.total && d.session ? <View style={{ gap: 8, ...CARD, padding: 16 }}>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
              <T w="bold" size={15}>{master ? 'Master set' : 'Set'}: {prog.have} of {prog.total}</T>
              <T w="bold" size={15} style={{ color: c.accent }}>{Math.round((prog.have / prog.total) * 100)}%</T>
            </View>
            <Progress v={prog.have / prog.total} />
            <T mute size={12.5}>{prog.missing.length ? `${prog.missing.length} to go · about ${d.money(prog.cost)} to finish at ${jp || d.omp ? 'today’s prices' : 'TCGplayer prices'}${master ? '' : ', cheapest version of each'}${prog.unpriced ? ` (${prog.unpriced} without a price)` : ''}` : 'Complete!'}</T>
            {!jp ? <TcgCredit style={{ marginTop: 0 }} /> : null}
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              <Chip on={missingOnly} onPress={() => { setMissingOnly(!missingOnly); setEbay(false); setType('card'); }}>{`Missing ${prog.missing.length}`}</Chip>
              <Chip on={!!master} onPress={() => setMaster(!master)}>Count every version</Chip>
            </View>
          </View> : null}
          {jp && set.jname ? <T mute size={12.5}>{set.jname}</T> : null}
          {jp ? <Info label="Where Japanese prices come from">The cards are from Bandai’s Japanese card list. Prices are Cardmarket’s 30-day averages for Japanese copies of each version, else Japanese eBay sold medians of that exact version. Without either, plain cards show the English price as a guide (EN guide); parallels, manga and SP cards show no price, because the English price is far off for them.</Info> : null}
          {!mine && !jp && d.cat ? <BoxEV setId={id} compact /> : null}
          <ChipRow style={{ paddingVertical: 4 }}>
            <Select label="Sort by" value={sort} onChange={setSort} options={SORTS} />
            {!mine && !jp && [['card', 'Cards'], ['don', 'DON!!'], ['sealed', 'Sealed']].map(([v, l]) => <Chip key={v} on={!ebay && !missingOnly && type === v} onPress={() => { setEbay(false); setMissingOnly(false); setType(v); }}>{l}</Chip>)}
            <Chip on={ebay} onPress={() => { setEbay(!ebay); setMissingOnly(false); }}>Has eBay prices</Chip>
          </ChipRow>
        </View>}
        ListEmptyComponent={<Empty>{missingOnly ? 'Nothing missing. Set complete!' : ebay ? 'No eBay prices in this set yet. Open a card to track it or log a sale.' : 'Nothing of this type here.'}</Empty>}
        renderItem={({ item }) => (wide ? <View style={{ flex: 1, maxWidth: '50%' }}><CardRow card={item} /></View> : <CardRow card={item} />)} contentContainerStyle={{ paddingBottom: 40, backgroundColor: c.bg }} />
    </>
  );
}

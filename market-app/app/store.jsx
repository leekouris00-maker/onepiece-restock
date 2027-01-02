// Our store (29 Nov 2026): everything the owner has for sale. Anyone can browse, signed in or not.
import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useData, useTrack } from '../src/data';
import { useTheme } from '../src/theme';
import { Button, Chip, Empty, EmptyState, Loading, SearchBar, T } from '../src/ui';
import { ChipRow, IconBtn, Screen, Title } from '../src/screen';
import { useListings } from '../src/store';
import { ListingTile } from '../src/buy';
import { usePlan, useSettings } from '../src/earn';
import { useWide } from '../src/layout';
import { useDesk } from '../src/desk';

const KINDS = [['all', 'All'], ['single', 'Singles'], ['graded', 'Graded'], ['sealed', 'Sealed'], ['other', 'Other']];
const SORTS = [['new', 'Newest'], ['low', 'Price: low'], ['high', 'Price: high']];

export default function Store() {
  const d = useData(), c = useTheme(), wide = useWide(), s = useSettings(), plan = usePlan(d.session);
  useTrack('store');
  const desk = useDesk(d.session);
  const { live, loaded, reload } = useListings();
  const [kind, setKind] = useState('all'), [sort, setSort] = useState('new'), [q, setQ] = useState('');
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    const l = live.filter(x => (kind === 'all' || x.kind === kind) && (!t || `${x.title} ${x.grade || ''} ${x.lang || ''}`.toLowerCase().includes(t)));
    return sort === 'low' ? [...l].sort((a, b) => a.price - b.price) : sort === 'high' ? [...l].sort((a, b) => b.price - a.price) : l;
  }, [live, kind, sort, q]);
  const kinds = KINDS.filter(([v]) => v === 'all' || live.some(x => x.kind === v));
  const tileW = wide ? 170 : 160;
  return (
    <Screen onRefresh={reload} max={1100}>
      <Title right={plan.owner ? <IconBtn icon="create-outline" label="Store manager" onPress={() => router.push('/selling')} /> : null}
        sub={s.store_note || 'Cards and sealed product from our own collection, shipped tracked from Melbourne.'}>Our store</Title>
      {live.length > 6 ? <SearchBar value={q} onChangeText={setQ} placeholder="Search the store" /> : null}
      {live.length ? <ChipRow style={{ marginTop: 10 }}>
        {kinds.map(([v, l]) => <Chip key={v} on={kind === v} onPress={() => setKind(v)}>{l}</Chip>)}
        <View style={{ width: 8 }} />
        {SORTS.map(([v, l]) => <Chip key={v} on={sort === v} onPress={() => setSort(v)}>{l}</Chip>)}
      </ChipRow> : null}
      {!loaded ? <Loading rows={4} art />
        : !live.length ? <EmptyState icon="storefront-outline" title="Nothing for sale right now">{plan.owner ? 'Open any item in your collection and tap “Sell this in your store”.' : 'New cards go up here first. Check back soon.'}</EmptyState>
        : !shown.length ? <Empty>Nothing matches.</Empty>
        : <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16, marginTop: 16, justifyContent: wide ? 'flex-start' : 'space-between' }}>
            {shown.map(x => <ListingTile key={x.id} x={x} width={tileW} />)}
          </View>}
      {live.length ? <T mute size={12} style={{ marginTop: 22, textAlign: 'center' }}>Questions about a card? Open it and tap “Ask about this”.</T> : null}
      {/* 18 Dec 2026: consignment, while it's being tested with a few accounts (src/desk.js) */}
      {desk.can && !plan.owner ? <Button ghost icon="storefront-outline" onPress={() => router.push('/consign')} style={{ marginTop: 18 }}>Sell your cards through our store</Button> : null}
    </Screen>
  );
}

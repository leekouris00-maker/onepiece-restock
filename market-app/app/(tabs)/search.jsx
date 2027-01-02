import React, { startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { nameParts } from '../../src/insight';
import Ionicons from '@expo/vector-icons/Ionicons';
import { searchCards } from '../../src/find';
import { usePref } from '../../src/prefs';
import { on } from '../../src/bus';
import { useTheme } from '../../src/theme';
import { KINDS, clean, track, useData, gated } from '../../src/data';
import { CardRow } from '../../src/rows';
import { SetRow, useSetInfo } from '../../src/setlist';
import { FilterButton, FilterPills, FilterSheet, NO_FILT, applyFilters, filtCount, metaInfo } from '../../src/searchfilters';
import { useGame } from '../../src/game';
import { useTraded } from '../../src/traders';
import { CardArt, Chip, Empty, SearchBar, Skel, SkelRows, T } from '../../src/ui';
import { BAR_SPACE, ChipRow, Heading, IconBtn, Title, useBar, useTop } from '../../src/screen';
import { router } from 'expo-router';
import { useWide } from '../../src/layout';
import { morph } from '../../src/morph';
import { useKeys, web } from '../../src/keys';
import { CheckDealRow } from '../../src/checkrow';
import { cardLink } from '../../src/link';
import { priceOf } from '../../src/shown';
const WIDE_CELL = { flex: 1, maxWidth: '50%' };
const ORDER = ['all', 'booster', 'extra', 'premium', 'starter', 'promo', 'event', 'pre-release', 'other', 'jp', 'mine'];

function Search() {
  const d = useData(), top = useTop(), barH = useBar(), wide = useWide(), px = wide ? 32 : 18;
  const c = useTheme();
  const [q, setQ] = useState('');
  const [kind, setKind] = useState('all');
  const [recent, setRecent] = usePref('recentSearches', []);
  const input = useRef(null);
  const [hi, setHi] = useState(-1);                 // highlighted result (keyboard)
  useEffect(() => on('focus-search', () => input.current && input.current.focus()), []);
  useEffect(() => on('search-for', v => { setQ(v); setKind('all'); }), []);
  const remember = () => { const t = q.trim(); if (t.length >= 2) track('search'); if (t.length >= 2) setRecent(r => [t, ...(r || []).filter(x => x.toLowerCase() !== t.toLowerCase())].slice(0, 8)); };
  // the same function for every row, so typing doesn't redraw the rows (it always remembers the latest search)
  const rememberRef = useRef(remember); rememberRef.current = remember;
  const rememberRow = useCallback(() => rememberRef.current(), []);
  // search once typing pauses, not on every letter (clearing the box shows the sets straight away)
  const [dq, setDq] = useState(q);
  // the new results are drawn as a low-priority update: the next letter you type never waits for them
  useEffect(() => { if (!q.trim()) { setDq(q); return undefined; } const t = setTimeout(() => startTransition(() => setDq(q)), 140); return () => clearTimeout(t); }, [q]);
  const s = dq.trim().toLowerCase().replace(/\s+/g, ' ');
  const typed = s.length >= 2;
  const [filt, setFilt] = useState(NO_FILT);
  const [filtOpen, setFiltOpen] = useState(false);
  const { meta } = useGame();
  const mi = useMemo(() => (meta ? metaInfo(meta) : null), [meta]);
  const traded = useTraded(filt.mine === 'traded');
  const browsing = !typed && filtCount(filt) > 0;      // filters on, nothing typed: browse every card that fits
  const searching = typed || browsing;
  // Japanese cards and sets have a chip of their own
  const kindOf = x => (x.mine ? 'mine' : x.jp ? 'jp' : d.cat?.byId[x.g]?.kind || 'other');

  // every match across all sets; the chips then narrow it to one kind of set
  const matches = useMemo(() => {
    if (!d.cat) return [];
    const raw = typed ? searchCards(d.index, s, 1000) : browsing ? [...d.custom, ...d.cat.list.filter(x => x.t === 'card'), ...d.cat.jpList] : [];
    // browsing has no "best match": priciest first unless another sort is picked
    return applyFilters(raw, browsing && filt.sort === 'best' ? { ...filt, sort: 'high' } : filt, d, mi, traded);
  }, [s, typed, browsing, filt, d.cat, d.custom, d.owned, d.favs, mi, traded]);

  // before anything's typed: your watchlist and what's trending, so there's something to tap straight away
  const idle = !q && kind === 'all' && !filtCount(filt);
  const watched = useMemo(() => (idle ? (d.favs || []).map(f => d.card(f.card)).filter(Boolean).slice(0, 12) : []), [idle, d.favs, d.cat]);
  const trending = useMemo(() => (idle && d.cat ? d.cat.list.filter(x => x.t === 'card' && x.m >= 15 && d.move(x) != null && d.move(x) > 0 && d.move(x) <= 75)
    .sort((a, b) => d.move(b) - d.move(a)).slice(0, 12) : []), [idle, d.cat]);
  const setInfo = useSetInfo();
  const allSets = useMemo(() => {
    if (!d.cat) return [];
    const mine = [...new Set(d.custom.map(x => x.setName || 'Other'))].sort().map(n => ({ id: 'mine:' + n, code: '★', name: n, kind: 'mine' }));
    const byDate = l => [...l].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
    return byDate(d.cat.sets).concat(byDate(d.cat.jpSets || []).map(x => ({ ...x, kind: 'jp' })), mine);
  }, [d.cat, d.custom]);

  const counts = useMemo(() => {
    const n = { all: searching ? matches.length : allSets.length };
    for (const x of searching ? matches : allSets) { const k = searching ? kindOf(x) : x.kind; n[k] = (n[k] || 0) + 1; }
    if (!searching) n.all = allSets.filter(x => x.kind !== 'jp').length;
    return n;
  }, [searching, matches, allSets]);

  const chips = useMemo(() => {
    const names = Object.fromEntries([['all', searching ? 'All sets' : 'All'], ...KINDS, ['jp', 'Japanese'], ['mine', 'My cards']]);
    return ORDER.filter(v => v === 'all' || v === kind || (allSets.some(x => x.kind === v) && (!searching || counts[v]))).map(v => [v, names[v] || v]);
  }, [allSets, searching, counts, kind]);

  const results = useMemo(() => (searching ? (kind === 'all' ? matches : matches.filter(x => kindOf(x) === kind)).slice(0, 300) : []), [searching, kind, matches]);
  const sets = useMemo(() => (searching ? [] : kind === 'all' ? allSets.filter(x => x.kind !== 'jp') : allSets.filter(x => x.kind === kind)), [searching, kind, allSets]);
  const label = (chips.find(([v]) => v === kind) || [, ''])[1];
  const data = searching ? results : sets;
  useEffect(() => { setHi(-1); }, [s, kind]);
  const moveHi = by => {
    if (!data.length) return;
    const j = hi < 0 ? (by > 0 ? 0 : data.length - 1) : Math.max(0, Math.min(data.length - 1, hi + by));
    setHi(j);
    if (web) setTimeout(() => { const el = [...document.querySelectorAll('[id="sr-' + j + '"]')].find(x => x.offsetParent); el && el.scrollIntoView({ block: 'nearest' }); }, 0);
  };
  const openHi = () => {
    const x = data[hi]; if (!x) return;
    if (searching) { remember(); router.push({ pathname: '/card/[k]', params: { k: x.k } }); } else router.push({ pathname: '/set/[id]', params: { id: x.id } });
  };
  useKeys([
    { keys: ['/'], label: 'Jump to the search box', run: () => input.current && input.current.focus() },
    { keys: ['arrowdown'], label: 'Next result', typing: true, run: () => moveHi(1) },
    { keys: ['arrowup'], label: 'Previous result', typing: true, run: () => moveHi(-1) },
    { keys: ['j'], run: () => moveHi(1) },
    { keys: ['k'], run: () => moveHi(-1) },
    { keys: ['enter'], label: 'Open the highlighted card or set', typing: true, when: () => hi >= 0, run: openHi },
    { keys: ['escape'], label: 'Clear the search', typing: true, when: () => !!q, run: () => setQ('') },
  ]);

  const renderItem = useCallback(({ item, index }) => {
    const row = searching ? <CardRow card={item} showSet onOpen={rememberRow} active={index === hi} /> : <SetRow s={item} info={setInfo.get(item.id)} compact active={index === hi} />;
    return <View nativeID={'sr-' + index} style={wide ? WIDE_CELL : null}>{row}</View>;
  }, [searching, hi, setInfo, wide, rememberRow]);

  return (
    <FlatList key={wide ? 'wide' : 'phone'} numColumns={wide ? 2 : 1} columnWrapperStyle={wide ? { paddingHorizontal: 14, gap: 12 } : undefined}
      data={data} keyExtractor={x => (searching ? x.k : 'set:' + x.id)} initialNumToRender={14} maxToRenderPerBatch={12} windowSize={7} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
      style={{ width: '100%', maxWidth: wide ? 1100 : 900, alignSelf: 'center' }}
      ListHeaderComponent={<View style={{ paddingTop: top, paddingBottom: 6, gap: 22 }}>
        <View style={{ paddingHorizontal: px, gap: 10 }}>
          <Title>Search</Title>
          <SearchBar value={q} onChangeText={setQ} placeholder="Sabo, op13 120, chopper re, luffy alt…" inputRef={input} onSubmitEditing={() => (hi >= 0 ? openHi() : remember())} hint={wide && !q ? '/' : null}
            right={<IconBtn icon="scan" label="Scan a card" keys="s" onPress={() => router.push('/scan')} />} />
          {!q && recent && recent.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <Ionicons name="time-outline" size={16} color={c.mute} />
            {recent.map(r => <Chip key={r} onPress={() => setQ(r)} style={{ minHeight: 34 }}>{r}</Chip>)}
            <Pressable onPress={() => setRecent([])} hitSlop={8}><T size={12.5} mute>Clear</T></Pressable>
          </View> : null}
        </View>
        {idle && d.session && !d.favsReady && !watched.length ? <View style={{ paddingHorizontal: px, gap: 12, height: 86 }}><Skel w={130} h={17} /><View style={{ flexDirection: 'row', gap: 8, overflow: 'hidden' }}><Skel w={150} h={54} /><Skel w={150} h={54} /></View></View> : null}
        {watched.length ? <View style={{ gap: 12 }}>
          <View style={{ paddingHorizontal: px }}><Heading onMore={() => router.push('/watchlist')}>Your watchlist</Heading></View>
          <ChipRow pad={px}>{watched.map(x => <MiniCard key={x.k} x={x} onOpen={e => morph(e, () => router.push({ pathname: '/card/[k]', params: { k: x.k } }))} />)}</ChipRow>
        </View> : null}
        {trending.length ? <View style={{ gap: 12 }}>
          <View style={{ paddingHorizontal: px }}><Heading onMore={() => router.push('/movers')} more="Movers">Trending this week</Heading></View>
          <ChipRow pad={px}>{trending.map(x => <MiniCard key={x.k} x={x} up onOpen={e => morph(e, () => router.push({ pathname: '/card/[k]', params: { k: x.k } }))} />)}</ChipRow>
        </View> : null}
        {d.cat ? <ChipRow pad={px}>
          <FilterButton f={filt} onPress={() => setFiltOpen(true)} />
          {chips.map(([v, l]) => <Chip key={v} on={kind === v} onPress={() => setKind(v)}>{searching ? `${l} ${counts[v] || 0}` : l}</Chip>)}
        </ChipRow> : null}
        {/* 16 Dec 2026: an eBay link pasted into Search can only mean one thing: check that deal */}
        {/\bebay\.[a-z.]+\//i.test(q) ? <View style={{ paddingHorizontal: px }}><CheckDealRow q={q.trim()} title="Check this eBay listing" sub="Good buy, fair or overpriced, delivered to Australia" /></View> : null}
        <T mute size={13} style={{ paddingHorizontal: px }}>
          {searching
            ? (!results.length ? 'No matches' : `${results.length >= 300 ? 'First 300' : results.length} ${browsing ? (results.length === 1 ? 'card' : 'cards') : results.length === 1 ? 'match' : 'matches'}${kind === 'all' ? '' : ' in ' + label}${results.length > 1 ? (filt.sort === 'low' ? ', cheapest first' : filt.sort === 'played' ? ', most played first' : filt.sort === 'high' || browsing ? ', priciest first' : ', best match first') : ''}${wide ? ' · ↓ ↑ and Enter to open' : ''}`)
            : d.cat ? `${sets.length} sets${(d.favs || []).length ? ' · starred cards are on your watchlist' : ''}` : ''}
        </T>
        {filtCount(filt) || filt.sort !== 'best' ? <View style={{ paddingHorizontal: px }}><FilterPills f={filt} set={setFilt} /></View> : null}
        <FilterSheet open={filtOpen} onClose={() => setFiltOpen(false)} f={filt} set={setFilt} count={searching ? results.length : null} mi={mi} />
      </View>}
      ListEmptyComponent={!d.cat ? (d.catError ? <Empty>{d.catError}</Empty> : <View style={{ paddingHorizontal: px }}><SkelRows n={8} /></View>)
        : browsing ? <Empty>No cards fit these filters. Take one off above.</Empty>
        : searching ? <Empty>{filtCount(filt) ? `Nothing matches “${q}” with these filters. Take one off above.` : kind === 'all' ? `Nothing matches “${q}”. Try a card number like OP05-119, part of a name, or fewer words.` : `Nothing in ${label} matches “${q}”. Try All sets.`}</Empty>
        : <Empty>No sets here yet.</Empty>}
      renderItem={renderItem}
      contentContainerStyle={{ paddingBottom: BAR_SPACE + barH }} />
  );
}

// hidden behind other tabs: not redrawn by data changes until you come back (src/data.js DataGate)
export default gated(Search);

// a small card chip (picture, name, price) for the rows above the sets
function MiniCard({ x, onOpen, up }) {
  const d = useData(), c = useTheme(), mv = d.move(x);
  return (
    <Pressable accessibilityRole="button" {...cardLink(x.k, onOpen)} accessibilityLabel={`${x.n}, ${d.money(priceOf(x))}`}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 8, paddingRight: 16, borderRadius: 12, backgroundColor: pressed ? c.fillHi : c.fill, maxWidth: 260 })}>
      <CardArt k={x.k} photo={d.photoOf(x.k)} num={x.num} width={40} />
      <View style={{ flexShrink: 1 }}>
        <T size={14} w="medium" numberOfLines={1}>{nameParts(clean(x.n))[0]}</T>
        <T size={12} mute numberOfLines={1}>{nameParts(clean(x.n))[1] ? nameParts(clean(x.n))[1] + ' · ' : ''}{d.money(priceOf(x))}{up && mv != null ? <T size={12} style={{ color: c.up }}>{`  +${mv.toFixed(0)}%`}</T> : null}</T>
      </View>
    </Pressable>
  );
}

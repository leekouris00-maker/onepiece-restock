import { Unfold } from '../../src/fx';
import React, { startTransition, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useData, clean, gated } from '../../src/data';
import { CARD, F, METAL, R, RAISED, sheen, useTheme } from '../../src/theme';
import { OwnedArt } from '../../src/slab';
import { BigMoney, Button, CardArt, ChangePill, Change, Choice, Empty, Field, MenuItem, RoundAction, RoundRow, Note, Panel, SearchBar, Select, Sheet, SkelRows, Skel, T, Info } from '../../src/ui';
import { IconBtn, Screen, Title, useBar } from '../../src/screen';
import { onPaper } from '../../src/collectionInsights';
import { OwnedRow, OwnedTile, PL, plOf } from '../../src/tiles';
import { useLayout } from '../../src/layout';
import { ItemMenu, MoveTo, SetPaid, useOwnedActions } from '../../src/ownact';
import { getPref, setPref, usePref } from '../../src/prefs';
import { exportCollection } from '../../src/csv';
import { setToastLift, toast } from '../../src/toast';
import { ShareSheet } from '../../src/share';
import { useKeys, web } from '../../src/keys';
import { on } from '../../src/bus';
import { usePlan } from '../../src/earn';
import { goPro, lockedFor } from '../../src/buy';
import { TcgCredit } from '../../src/credit';
import { HScroll } from '../../src/hscroll';
import { pressed } from '../../src/a11y';
import { GuestCollection, GuestMove } from '../../src/guestui';
import { wellPriced } from '../../src/shown';
const FIRST_ROWS = 30, MORE_ROWS = 40;
const SORTS = [['value', 'Highest value'], ['profit', 'Profit / loss'], ['move', 'Biggest change'], ['name', 'Name'], ['new', 'Newest']];
const SHOW = [['owned', 'Owned'], ['sold', 'Sold']];
// Advanced filters (Pro once Pro is on, 30 Nov 2026)
const NO_FILT = { lang: 'any', cond: 'any', move: 'any', pl: 'any', min: '', max: '' };
const GRADED = /^(PSA|BGS|CGC|TAG|SGC|Other graded)\b/i;
const condOf = o => (o.cond === 'Sealed' || o.kind === 'Sealed' ? 'sealed' : GRADED.test(o.cond || '') ? 'graded' : 'raw');
const num = v => { const n = parseFloat(String(v || '').replace(/[^0-9.]/g, '')); return isNaN(n) ? null : n; };
const filtCount = f => ['lang', 'cond', 'move', 'pl'].filter(k => f[k] !== 'any').length + (num(f.min) != null || num(f.max) != null ? 1 : 0);

function Collection() {
  const d = useData(), c = useTheme(), act = useOwnedActions(), barH = useBar();
  const [q, setQ] = useState('');
  const [show, setShow] = useState('owned');
  const [grid, setGrid] = usePref('colGrid', false);
  // the swipe tip shows on the first 3 visits only (launch polish, 7 Dec 2026)
  const [tipSeen] = usePref('swipeTip', 0);
  useEffect(() => { getPref('swipeTip', 0).then(n => { if (n < 4) setPref('swipeTip', n + 1); }); }, []);
  const [sort, setSort] = usePref('colSort', 'value');
  const [shut, setShut] = useState({});
  const [menu, setMenu] = useState(null);          // entry whose long-press menu is open
  const [more, setMore] = useState(false);
  const [share, setShare] = useState(false);
  const [sel, setSel] = useState(null);            // Set of ids when selecting, else null
  const [bulk, setBulk] = useState(null);          // 'move' | 'paid'
  const [hi, setHi] = useState(null);              // id of the row the keyboard is on
  const [filt, setFilt] = useState(NO_FILT), [filtOpen, setFiltOpen] = useState(false);
  const locked = lockedFor(usePlan(d.session));
  const nFilt = locked ? 0 : filtCount(filt);
  const searchRef = useRef(null);
  useEffect(() => on('collection-share', () => setShare(true)), []);
  const sold = show === 'sold';
  useFocusEffect(useCallback(() => { if (d.session) d.refreshSoft(); }, [d.session, d.refreshSoft]));
  // tile size from the grid's real width (measured once it's on screen): working it out from the page width
  // was 1-2px over on some iPhones (the group box's border), so the third tile wrapped to the next row
  const [gridW, setGridW] = useState(null);
  const { inner, wide } = useLayout(), avail = gridW || inner - 36, gap = 12;
  const cols = Math.max(3, Math.min(8, Math.floor((avail + gap) / (130 + gap))));
  const tileW = Math.floor((avail - gap * (cols - 1)) / cols);

  const live = d.owned.filter(o => o.status !== 'sold');
  const tot = o => (d.unitAt(o, 0) || 0) * (Number(o.qty) || 1);
  const sumAt = a => live.reduce((n, o) => n + (d.unitAt(o, a) || 0) * (Number(o.qty) || 1), 0);
  const worth = useMemo(() => [sumAt(0), sumAt(7)], [d.owned, d.cat, d.comps, d.sales, d.watch]);
  const units = live.reduce((n, o) => n + (Number(o.qty) || 1), 0);
  const paidSum = useMemo(() => onPaper(d, live), [d.owned, d.cat, d.comps, d.sales, d.watch]);      // the same sum as Profit & loss

  // the list follows the search box as a low-priority update, so letters appear the moment you type them
  const dq = useDeferredValue(q);
  const groups = useMemo(() => {
    const s = dq.trim().toLowerCase();
    let l = sold ? d.owned.filter(o => o.status === 'sold') : live;
    if (s) l = l.filter(o => { const k = d.card(o.card); return (clean(o.name) + ' ' + (k?.num || o.num || '') + ' ' + (o.group || '') + ' ' + (o.notes || '')).toLowerCase().includes(s); });
    const chg = o => { const a = d.unitAt(o, 0), b = d.unitAt(o, 7); return a && b ? (a - b) / b : 0; };
    const pl = o => plOf(d, o)?.d ?? -Infinity;
    if (nFilt) {
      const lo = num(filt.min), hiV = num(filt.max);
      l = l.filter(o => {
        const lang = o.lang || (String(o.card || '').startsWith('j:') ? 'JP' : 'EN');
        if (filt.lang !== 'any' && lang !== filt.lang) return false;
        if (filt.cond !== 'any' && condOf(o) !== filt.cond) return false;
        const u = d.unitAt(o, 0);
        if (lo != null && !(u != null && u >= lo)) return false;
        if (hiV != null && !(u != null && u <= hiV)) return false;
        if (filt.move === 'up' && !(chg(o) > 0)) return false;
        if (filt.move === 'down' && !(chg(o) < 0)) return false;
        const p = plOf(d, o)?.d;
        if (filt.pl === 'profit' && !(p != null && p > 0)) return false;
        if (filt.pl === 'loss' && !(p != null && p < 0)) return false;
        return true;
      });
    }
    const by = { value: (a, b) => tot(b) - tot(a), profit: (a, b) => pl(b) - pl(a), move: (a, b) => Math.abs(chg(b)) - Math.abs(chg(a)), name: (a, b) => clean(a.name).localeCompare(clean(b.name)), new: (a, b) => String(b.added || '').localeCompare(String(a.added || '')) };
    const m = {}; for (const o of l) (m[sold ? 'Sold' : o.group || 'Other'] ??= []).push(o);
    return Object.entries(m).map(([g, items]) => ({ g, items: items.sort(by[sort] || by.value), total: items.reduce((n, o) => n + (sold ? (Number(o.soldFor) || 0) * (Number(o.qty) || 1) : tot(o)), 0) }))
      .sort((a, b) => b.total - a.total);
  }, [dq, sold, sort, d.owned, d.cat, d.comps, filt, nFilt]);

  const liftBy = sel ? 120 : wide ? 0 : 66;
  useFocusEffect(useCallback(() => { setToastLift(liftBy); return () => setToastLift(0); }, [liftBy]));
  const toggle = useCallback(o => setSel(s => { const n = new Set(s || []); n.has(o.id) ? n.delete(o.id) : n.add(o.id); return n; }), []);
  // the same actions object for every row (memoised rows); it always runs the latest actions
  const actRef = useRef(act); actRef.current = act;
  const rowAct = useMemo(() => ({ plus: o => actRef.current.plus(o), minus: o => actRef.current.minus(o), sold: o => actRef.current.sold(o), remove: o => actRef.current.remove(o) }), []);
  const startSel = o => setSel(new Set(o ? [o.id] : []));
  const chosen = sel ? d.owned.filter(o => sel.has(o.id)) : [];
  const shown = groups.flatMap(g => g.items);
  // A big collection is drawn a screenful first, then the rest in small low-priority steps: the tab opens straight
  // away instead of waiting for every row, and taps and typing are never stuck behind the rest being drawn.
  const [limit, setLimit] = useState(FIRST_ROWS);
  useEffect(() => {
    if (limit >= shown.length) return undefined;
    const t = setTimeout(() => startTransition(() => setLimit(l => l + MORE_ROWS)), 0);
    return () => clearTimeout(t);
  }, [limit, shown.length]);
  const filtered = !!q || sold || nFilt > 0;
  const clearAll = () => { setQ(''); setShow('owned'); setSel(null); setHi(null); setFilt(NO_FILT); };

  // keyboard: move through rows, open, +/−, tick, bulk actions
  const cur = () => shown.find(o => o.id === hi);
  const scrollTo = id => { if (web) setTimeout(() => { const el = [...document.querySelectorAll('[id="own-' + id + '"]')].find(x => x.offsetParent); el && el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, 0); };
  const moveHi = by => {
    if (!shown.length) return;
    const i = shown.findIndex(o => o.id === hi);
    const j = i < 0 ? (by > 0 ? 0 : shown.length - 1) : Math.max(0, Math.min(shown.length - 1, i + by));
    if (j >= limit) setLimit(shown.length);          // the keyboard went past the rows drawn so far
    setShut({}); setHi(shown[j].id); scrollTo(shown[j].id);
  };
  const searchFocused = () => web && searchRef.current && document.activeElement === searchRef.current;
  useKeys([
    { keys: ['j', 'arrowdown'], label: 'Next item', run: () => moveHi(1) },
    { keys: ['k', 'arrowup'], label: 'Previous item', run: () => moveHi(-1) },
    { keys: ['arrowdown'], typing: true, when: searchFocused, run: () => { searchRef.current.blur(); moveHi(1); } },
    { keys: ['enter'], label: 'Open the highlighted item', when: () => !!cur(), run: () => { const o = cur(); sel ? toggle(o) : router.push({ pathname: '/item/[id]', params: { id: o.id } }); } },
    { keys: ['+'], label: 'One more of it', when: () => !!cur() && !sold, run: () => act.plus(cur()) },
    { keys: ['-'], label: 'One less of it', when: () => !!cur() && !sold, run: () => act.minus(cur()) },
    { keys: ['x'], label: 'Tick it', when: () => !!cur(), run: () => (sel ? toggle(cur()) : startSel(cur())) },
    { keys: ['e'], label: 'Select several on / off', run: () => (sel ? setSel(null) : startSel()) },
    { keys: ['a'], label: 'Select all (while selecting)', when: () => !!sel, run: () => setSel(new Set(shown.map(o => o.id))) },
    { keys: ['m'], label: 'Move ticked items to a group', when: () => chosen.length > 0, run: () => setBulk('move') },
    { keys: ['p'], label: 'Set price paid on ticked items', when: () => chosen.length > 0, run: () => setBulk('paid') },
    { keys: ['delete'], label: 'Remove ticked or highlighted (Undo)', when: () => chosen.length > 0 || !!cur(), run: () => { if (chosen.length) { act.removeMany(chosen); setSel(null); } else { const o = cur(); moveHi(1); act.remove(o); } } },
    { keys: ['/'], label: 'Search your collection', run: () => searchRef.current && searchRef.current.focus() },
    { keys: ['v'], label: 'Grid / list', run: () => setGrid(!grid) },
    { keys: ['b'], label: 'Binders', run: () => router.push('/binders') },
    { keys: ['o'], label: 'Owned / sold', run: () => { setShow(sold ? 'owned' : 'sold'); setSel(null); } },
    { keys: ['shift+x'], label: 'Clear search and filters', run: clearAll },
    { keys: ['escape'], typing: true, label: 'Stop selecting / clear search', when: () => !!sel || (!!q && (searchFocused() || !web || !document.activeElement || document.activeElement === document.body)),
      run: () => { if (sel) setSel(null); else { setQ(''); searchRef.current && searchRef.current.blur(); } } },
  ]);

  // 1 Jan 2027: signed out, the first cards are kept on this device (src/guest.js, src/guestui.jsx)
  if (d.guest && d.owned.length) return <GuestCollection />;
  if (!d.configured || (d.authReady && !d.session)) return (
    <Screen><Title>Collection</Title><View style={{ gap: 14, marginTop: 10, maxWidth: 520 }}>
      <T head size={22}>Track what you own</T>
      <T mute>{d.configured ? `Add your first ${d.guestMax} cards without an account and see what they’re worth. They’re kept on this device; a free account keeps them for good and puts them on your phone and computer.` : 'Saving isn’t set up in this build yet.'}</T>
      {d.configured ? <Button icon="add" onPress={() => router.push('/item/new')}>Add a card</Button> : null}
      <Button ghost icon="scan" onPress={() => router.push('/scan')}>Scan a card</Button>
      {d.configured ? <Button ghost onPress={() => router.push('/account')}>Sign in or create an account</Button> : null}
    </View></Screen>
  );

  const firm = d.omp && d.loaded ? wellPriced(d.owned.filter(o => o.status !== 'sold').map(o => { const v = d.ownVal(o); return { a: (v.a || 0) * (Number(o.qty) || 1), card: d.card(o.card), src: v.src }; })) : null;
  const firstLoad = !d.loaded && d.busy;
  const empty = !firstLoad && !d.owned.length;
  let left = limit;                                    // rows still to draw (see limit above)
  const rowProps = o => ({ active: hi === o.id, swipe: !sold && !wide, actions: rowAct, selecting: !!sel, selected: !!sel?.has(o.id), onSelect: toggle, onLong: sel ? toggle : setMenu, showPL: sort === 'profit' });

  // phone: Scan / Add within thumb reach, or the selection bar while selecting
  const bottom = sel ? <SelBar n={chosen.length} all={shown.length} onAll={() => setSel(new Set(shown.map(o => o.id)))} onDone={() => setSel(null)}
      onMove={() => setBulk('move')} onPaid={() => setBulk('paid')} onSold={() => { act.many(chosen.filter(o => o.status !== 'sold'), o => ({ status: 'sold', soldFor: d.unitAt(o, 0) == null ? null : Math.round(d.unitAt(o, 0) * 100) / 100 }), `Marked ${chosen.length} sold`); setSel(null); }}
      onRemove={() => { act.removeMany(chosen); setSel(null); }} />
    : !wide && !empty ? <View pointerEvents="box-none" style={{ position: 'absolute', right: 16, bottom: barH + 14, flexDirection: 'row', gap: 10 }}>
        <Fab icon="add" label="Add" primary onPress={() => router.push('/item/new')} />
      </View> : null;

  return (
    <Screen onRefresh={async () => { d.loadCatalog(true); await d.refresh(); }} refreshing={d.busy} after={bottom}>
      <Title right={<View style={{ flexDirection: 'row', gap: wide ? 8 : 6 }}>
        {wide ? <IconBtn icon="refresh" label="Reload" keys="r" onPress={() => { d.refresh(); d.loadCatalog(true); }} /> : null}
        <IconBtn icon={grid ? 'list' : 'grid-outline'} label={grid ? 'List view' : 'Grid view'} keys="v" onPress={() => setGrid(!grid)} />
        {wide ? <IconBtn icon="add" label="Add item" keys="n" onPress={() => router.push('/item/new')} /> : null}
        <IconBtn icon="ellipsis-horizontal" label="More" onPress={() => setMore(true)} />
      </View>}>Collection</Title>

      <GuestMove style={{ marginBottom: 12 }} />
      {firstLoad ? <View style={{ gap: 10, marginTop: 4 }}><Skel w={180} h={34} /><Skel w={120} h={12} /></View> : <>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 2 }}>
          {d.cat ? <BigMoney text={d.aud(worth[0])} size={42} /> : <T head size={42}>…</T>}
          <ChangePill now={worth[0]} then={worth[1]} size={15} />
        </View>
        {empty ? <T mute size={13}>{units} items · change over 7 days</T> : <Pressable onPress={() => router.push('/report')} accessibilityRole="button" accessibilityLabel="Weekly report" hitSlop={6} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start' }}>
          <T mute size={13}>{units} items · change over 7 days ·</T><T size={13} style={{ color: c.accent }}>Your week</T><Ionicons name="chevron-forward" size={13} color={c.accent} />
        </Pressable>}
        {/* 3 Jan 2027, testers: how much of the total rests on a price rated moderate or better (src/shown.js) */}
        {firm ? <T mute size={13} testID="well-priced" style={{ marginTop: 4 }}>{firm.pct === 100 ? 'Every price here rests on good sales.' : `${firm.pct}% of this value rests on good sales. The rest is less certain.`}</T> : null}
        {paidSum.paid || d.owned.some(o => o.status === 'sold') ? <Pressable onPress={() => router.push('/pnl')} accessibilityRole="button" accessibilityLabel="Profit and loss"
          style={{ flexDirection: 'row', gap: 6, marginTop: 4, flexWrap: 'wrap', alignItems: 'center', alignSelf: 'flex-start', minHeight: 32 }}>
          {paidSum.paid ? <><T size={13} mute>Paid {d.aud(paidSum.paid)} ·</T><PL v={paidSum} size={13} /></> : <T size={13} mute>Profit & loss</T>}
          <Ionicons name="chevron-forward" size={14} color={c.mute} />
        </Pressable> : null}
      </>}

      {/* phone: one slim row of pill buttons, so the list starts higher (launch polish, 7 Dec 2026) */}
      {!empty && !firstLoad && !wide ? <HScroll style={{ marginTop: 14, marginHorizontal: -18 }}
        contentContainerStyle={{ gap: 8, paddingHorizontal: 18 }}>
        <Pill icon="scan" label="Scan" onPress={() => router.push('/scan')} />
        <Pill icon="book-outline" label="Binders" onPress={() => router.push('/binders')} />
        <Pill icon="layers-outline" label="Decks" onPress={() => router.push('/mydecks')} />
        <Pill icon="swap-horizontal" label="Trade" onPress={() => router.push('/trade')} />
        <Pill icon={sel ? 'checkmark' : 'checkmark-done-outline'} label={sel ? 'Selecting' : 'Select'} on={!!sel} onPress={() => (sel ? setSel(null) : startSel())} />
      </HScroll> : null}
      {!empty && !firstLoad && wide ? <RoundRow style={{ justifyContent: 'flex-start', gap: 14 }}>
        <RoundAction featured icon="scan" label="Scan" onPress={() => router.push('/scan')} />
        <RoundAction icon="book-outline" label="Binders" onPress={() => router.push('/binders')} />
        <RoundAction icon="layers-outline" label="Decks" onPress={() => router.push('/mydecks')} />
        <RoundAction icon="swap-horizontal" label="Trade" onPress={() => router.push('/trade')} />
        <RoundAction icon={sel ? 'checkmark' : 'checkmark-done-outline'} label={sel ? 'Selecting' : 'Select'} on={!!sel} onPress={() => (sel ? setSel(null) : startSel())} />
        {wide ? <RoundAction icon="share-outline" label="Export" locked={locked} onPress={() => exportCollection(d)} /> : null}
      </RoundRow> : null}

      {d.loadError ? <Note tone="warn" title="Couldn’t load your collection" style={{ marginTop: 14 }} action="Retry" onAction={() => d.refresh()}>{d.loadError}</Note> : null}

      {empty ? <Panel style={{ marginTop: 18, gap: 12 }}>
        <T head size={20}>Start your collection</T>
        <T mute size={14}>Scan cards with your camera, search for them by name or number, or bring in a list from Collectr or a spreadsheet.</T>
        <Button icon="scan" onPress={() => router.push('/scan')}>Scan your first card</Button>
        <Button ghost icon="search" onPress={() => router.push('/search')}>Search and add</Button>
        <Button ghost icon="cloud-upload-outline" onPress={() => router.push('/import')}>Import a CSV</Button>
      </Panel> : <>
        <View style={{ marginTop: 16 }}><SearchBar value={q} onChangeText={setQ} placeholder="Search your collection" inputRef={searchRef} hint={wide && !q ? '/' : null} /></View>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 12, flexWrap: 'wrap', alignItems: 'center' }}>
          <Select value={sort} onChange={setSort} options={SORTS} label="Sort by" />
          <Select value={show} onChange={v => { setShow(v); setSel(null); }} options={SHOW} label="Show" />
          <Pressable onPress={() => (locked ? goPro('filters') : setFiltOpen(true))} accessibilityRole="button"
            accessibilityLabel={locked ? 'Filters, a Pro feature' : nFilt ? `Filters, ${nFilt} on` : 'Filters'}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, paddingHorizontal: 14, borderRadius: 999,
              borderWidth: 1, borderColor: nFilt ? c.strong : 'transparent', backgroundColor: nFilt ? c.raise : pressed ? c.fillHi : c.fill })}>
            <Ionicons name="funnel-outline" size={14} color={nFilt ? c.accent : c.ink} />
            <T w="semi" size={13} style={{ color: nFilt ? c.accent : c.ink }}>{nFilt ? `Filters · ${nFilt}` : 'Filters'}</T>
            {locked ? <Ionicons name="lock-closed" size={11} color={c.accent} /> : null}
          </Pressable>
          {filtered ? <Pressable onPress={clearAll} accessibilityRole="button" accessibilityLabel="Clear search and filters"
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 36, paddingHorizontal: 14, borderRadius: 999, backgroundColor: pressed ? c.fillHi : c.fill })}>
            <Ionicons name="close" size={14} color={c.ink} /><T w="semi" size={13}>Clear</T>
          </Pressable> : null}
          {wide ? <T size={12} mute style={{ marginLeft: 'auto' }}>J / K to move · Enter to open · ? for all keys</T> : null}
          {!wide && !sel && !grid && !sold && tipSeen < 4 ? <T size={12} mute style={{ marginLeft: 4 }}>Swipe a row left for quick changes, hold for more</T> : null}
        </View>
      </>}

      {firstLoad ? <Panel style={{ marginTop: 14 }}><SkelRows n={6} art={38} /></Panel> : null}
      {!empty && !firstLoad && !groups.length ? <Empty>{q ? `Nothing in your collection matches “${q}”.` : sold ? 'Nothing sold yet.' : 'Nothing here yet.'}</Empty> : null}
      {wide && !grid && !firstLoad && groups.length ? <Table groups={groups} sel={sel} toggle={toggle} onMenu={setMenu} sold={sold} hi={hi} limit={limit} /> : groups.map(({ g, items, total }) => {
        const closed = shut[g] && !q;
        const vis = closed ? items : items.slice(0, Math.max(0, left)); if (!closed) left -= vis.length;
        return (
          <Panel key={g} style={{ marginTop: 16, gap: 0, ...sheen('none') }}>
            <Pressable onPress={() => setShut(s => ({ ...s, [g]: !s[g] }))} accessibilityRole="button" aria-expanded={!closed}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 40, marginBottom: closed ? 0 : 8 }}>
              <View style={{ flex: 1 }}>
                <T w="bold" size={15.5} numberOfLines={1}>{g}</T>
                <T size={12} mute>{items.length} {items.length === 1 ? 'entry' : 'entries'}</T>
              </View>
              {sel ? <Pressable hitSlop={8} onPress={() => setSel(s => { const n = new Set(s); const all = items.every(o => n.has(o.id)); items.forEach(o => (all ? n.delete(o.id) : n.add(o.id))); return n; })}>
                <T w="semi" size={13} style={{ color: c.accent }}>{items.every(o => sel.has(o.id)) ? 'None' : 'All'}</T></Pressable> : null}
              <T w="bold" size={15}>{d.aud(total)}</T>
              <Ionicons name={closed ? 'chevron-down' : 'chevron-up'} size={16} color={c.mute} />
            </Pressable>
            <Unfold>{closed ? null : grid ? (
              <View onLayout={e => { const w = Math.floor(e.nativeEvent.layout.width); if (w > 0 && w !== gridW) setGridW(w); }} style={{ flexDirection: 'row', flexWrap: 'wrap', gap, rowGap: 16, marginTop: 6 }}>
                {vis.map(o => <OwnedTile key={o.id} o={o} active={hi === o.id} width={tileW} selecting={!!sel} selected={!!sel?.has(o.id)} onSelect={toggle} onLong={sel ? toggle : setMenu} />)}
              </View>
            ) : vis.map(o => <OwnedRow key={o.id} o={o} {...rowProps(o)} bg={c.panel} line />)}</Unfold>
          </Panel>
        );
      })}
      {!empty ? <Info label="How values are worked out" style={{ marginTop: 18 }}>{d.omp ? 'English cards use the OneMate price, the same figure as on the card’s own page. Otherwise: ' : ''}Values use your own estimate first, then what the card sold for on eBay lately (the middle of the last five days with a sale, when it has three or more sales), then your logged sales, then TCGplayer’s US price in A$. Japanese cards use Cardmarket’s 30-day average for Japanese copies where it has one.</Info> : null}
      {!empty ? <TcgCredit style={{ marginTop: 4 }} /> : null}

      {menu ? <ItemMenu o={menu} onClose={() => setMenu(null)} onSelect={o => startSel(o)} /> : null}
      <Sheet open={more} onClose={() => setMore(false)} title="Collection">
        <MenuItem icon="refresh" label="Reload" sub="Get the latest prices and your saved items" onPress={() => { setMore(false); d.refresh(); d.loadCatalog(true); }} />
        <MenuItem icon="cloud-upload-outline" label="Import a CSV" sub="From Collectr, TCGplayer or a spreadsheet" onPress={() => { setMore(false); router.push('/import'); }} />
        <MenuItem icon="download-outline" label="Export as CSV" sub={locked ? 'Pro · opens in Excel or Google Sheets' : 'Opens in Excel or Google Sheets'} onPress={() => { setMore(false); exportCollection(d); }} />
        <MenuItem icon="star-outline" label="Watchlist and price alerts" onPress={() => { setMore(false); router.push('/watchlist'); }} />
        <MenuItem icon="book-outline" label="Binders" sub="Your cards page by page, like a real binder" onPress={() => { setMore(false); router.push('/binders'); }} />
        <MenuItem icon="layers-outline" label="Decks" sub="The decks you play: cards, worth, what you still need" onPress={() => { setMore(false); router.push('/mydecks'); }} />
        <MenuItem icon="grid-outline" label="Set progress" sub="What’s missing from each set" onPress={() => { setMore(false); router.push('/sets'); }} />
        <MenuItem icon="share-outline" label="Share a group" sub="A read-only link for a buyer or a friend" onPress={() => { setMore(false); setShare(true); }} />
        <MenuItem icon="swap-horizontal" label="Trade calculator" onPress={() => { setMore(false); router.push('/trade'); }} />
        <MenuItem icon="ribbon-outline" label="Your wanted poster" sub="Your bounty and collection as a picture to share" onPress={() => { setMore(false); router.push('/poster'); }} />
        <MenuItem icon="document-text-outline" label="Weekly report" sub={locked ? 'Pro · your week: movers, new highs, cards near their peak' : 'Your week: movers, new highs, cards near their peak'} onPress={() => { setMore(false); router.push('/report'); }} />
        <MenuItem icon="trending-up-outline" label="Profit & loss" sub="What you’ve made from what you bought and sold for" onPress={() => { setMore(false); router.push('/pnl'); }} />
        <MenuItem icon="receipt-outline" label="Sales report" sub="Sold items and profit by year" onPress={() => { setMore(false); router.push('/sales'); }} />
      </Sheet>
      <ShareSheet open={share} onClose={() => setShare(false)} />
      <Sheet open={filtOpen} onClose={() => setFiltOpen(false)} title="Filters"
        footer={<View style={{ flexDirection: 'row', gap: 8 }}>
          <Button ghost onPress={() => setFilt(NO_FILT)} style={{ flex: 1 }}>Clear</Button>
          <Button onPress={() => setFiltOpen(false)} style={{ flex: 1 }}>{`Show ${shown.length} ${shown.length === 1 ? 'entry' : 'entries'}`}</Button>
        </View>}>
        <View style={{ gap: 14, paddingBottom: 6 }}>
          <Choice label="Language" value={filt.lang} onChange={v => setFilt(f => ({ ...f, lang: v }))} options={[['any', 'Any'], ['EN', 'English'], ['JP', 'Japanese']]} />
          <Choice label="Condition" value={filt.cond} onChange={v => setFilt(f => ({ ...f, cond: v }))} options={[['any', 'Any'], ['raw', 'Raw'], ['graded', 'Graded'], ['sealed', 'Sealed']]} />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Field label="Value each from, A$" value={filt.min} onChangeText={v => setFilt(f => ({ ...f, min: v }))} keyboardType="decimal-pad" placeholder="0" />
            <Field label="to, A$" value={filt.max} onChangeText={v => setFilt(f => ({ ...f, max: v }))} keyboardType="decimal-pad" placeholder="Any" />
          </View>
          <Choice label="Price this week" value={filt.move} onChange={v => setFilt(f => ({ ...f, move: v }))} options={[['any', 'Any'], ['up', 'Going up'], ['down', 'Going down']]} />
          <Choice label="Against what you paid" value={filt.pl} onChange={v => setFilt(f => ({ ...f, pl: v }))} options={[['any', 'Any'], ['profit', 'In profit'], ['loss', 'At a loss']]} />
        </View>
      </Sheet>
      <Sheet open={!!bulk} onClose={() => setBulk(null)} title={bulk === 'move' ? `Move ${chosen.length} to a group` : 'Price paid'}>
        {bulk === 'move' ? <MoveTo list={chosen} onDone={() => { setBulk(null); setSel(null); }} /> : bulk === 'paid' ? <SetPaid list={chosen} onDone={() => { setBulk(null); setSel(null); }} /> : null}
      </Sheet>
    </Screen>
  );
}

function Fab({ icon, label, onPress, primary }) {
  const c = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, height: 50, paddingHorizontal: 18, borderRadius: R.pill, transform: [{ scale: pressed ? 0.96 : 1 }],
        backgroundColor: primary ? c.brand : c.panel, borderWidth: primary ? 0 : 1, borderColor: c.edge, ...(primary ? { ...METAL.rest, boxShadow: METAL.edge + ', 0 10px 28px rgba(0,0,0,0.55)' } : null) })}>
      <Ionicons name={icon} size={19} color={primary ? c.onBrand : c.ink} />
      <T w="semi" size={15} style={{ color: primary ? c.onBrand : c.ink }}>{label}</T>
    </Pressable>
  );
}

function SelBar({ n, all, onAll, onDone, onMove, onPaid, onSold, onRemove }) {
  const c = useTheme(), barH = useBar();
  const B = ({ icon, label, onPress, danger }) => (
    <Pressable onPress={onPress} disabled={!n} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed }) => ({ flex: 1, minWidth: 58, alignItems: 'center', justifyContent: 'center', gap: 2, paddingVertical: 6, borderRadius: 12, opacity: !n ? 0.4 : pressed ? 0.6 : 1 })}>
      <Ionicons name={icon} size={20} color={danger ? c.down : c.ink} />
      <T size={11.5} w="semi" style={danger ? { color: c.down } : null}>{label}</T>
    </Pressable>
  );
  return (
    <View style={{ position: 'absolute', left: 12, right: 12, bottom: barH + 12, alignItems: 'center' }}>
      <View style={[CARD, { width: '100%', maxWidth: 620, borderColor: c.edge, padding: 12, gap: 6, boxShadow: '0 12px 32px rgba(0,0,0,0.6)' }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 6 }}>
          <T w="bold" size={14}>{n} selected</T>
          <View style={{ flexDirection: 'row', gap: 16 }}>
            <Pressable onPress={onAll} hitSlop={8}><T w="semi" size={13.5} style={{ color: c.accent }}>All {all}</T></Pressable>
            <Pressable onPress={onDone} hitSlop={8}><T w="semi" size={13.5}>Done</T></Pressable>
          </View>
        </View>
        <View style={{ flexDirection: 'row' }}>
          <B icon="folder-open-outline" label="Move" onPress={onMove} />
          <B icon="pricetag-outline" label="Paid" onPress={onPaid} />
          <B icon="cash-outline" label="Sold" onPress={onSold} />
          <B icon="trash-outline" label="Remove" danger onPress={onRemove} />
        </View>
      </View>
    </View>
  );
}

// Computer: a table you can edit in place (quantity and price paid save when you leave the box)
function Table({ groups, sel, toggle, onMenu, sold, hi, limit }) {
  const d = useData(), c = useTheme();
  let left = limit;
  const H = ({ children, w, right }) => <T mute size={12} w="semi" style={{ width: w, flex: w ? undefined : 1, textAlign: right ? 'right' : 'left' }}>{children}</T>;
  return groups.map(({ g, items, total }) => { const vis = items.slice(0, Math.max(0, left)); left -= vis.length; return (
    <Panel key={g} style={{ marginTop: 14, gap: 0, paddingVertical: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 6 }}>
        <T w="bold" size={15.5} style={{ flex: 1 }}>{g} <T mute size={12.5}>· {items.length}</T></T>
        <T w="bold" size={15}>{d.aud(total)}</T>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: c.line }}>
        {sel ? <View style={{ width: 24 }} /> : null}
        <H>Card</H><H w={64} right>Qty</H><H w={96} right>Paid each</H><H w={96} right>Value each</H><H w={104} right>Total</H><H w={140} right>{sold ? 'Sold for' : 'Profit / loss'}</H><H w={78} right>7 days</H><View style={{ width: 32 }} />
      </View>
      {vis.map(o => <TableRow key={o.id} o={o} sel={sel} toggle={toggle} onMenu={onMenu} active={hi === o.id} />)}
    </Panel>
  ); });
}

// Prices in the table read like the rest of it ("A$2,378") until you click in; then the exact number to edit
const PAID_FMT = [new Intl.NumberFormat('en-AU', { maximumFractionDigits: 0 }), new Intl.NumberFormat('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })];
const paidText = n => (Number(n) >= 1000 ? PAID_FMT[0] : PAID_FMT[1]).format(Number(n));

function Cell({ value, onSave, w, prefix, money, label }) {
  const c = useTheme();
  const [v, setV] = useState(null);
  const [focus, setFocus] = useState(false);
  const raw = value == null || value === '' ? '' : String(value);
  const shown = v ?? (money && !focus && raw !== '' && !isNaN(Number(raw)) ? paidText(raw) : raw);
  const commit = () => { if (v != null && v !== String(value ?? '')) onSave(v); setV(null); };
  return (
    <View style={{ width: w, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 1, borderRadius: 8, borderWidth: 1, borderColor: focus ? c.accent : 'transparent', backgroundColor: focus ? c.soft : 'transparent', paddingHorizontal: 6 }}>
      {prefix && shown !== '' ? <T mute={focus} size={14} style={focus ? null : { opacity: 0.9 }}>{prefix}</T> : null}
      <TextInput value={shown} onChangeText={setV} onFocus={e => { setFocus(true); const el = e?.target; if (el && el.select) setTimeout(() => el.select && el.select(), 0); }}
        onBlur={() => { setFocus(false); commit(); }} onSubmitEditing={commit} accessibilityLabel={label}
        placeholder="–" placeholderTextColor={c.mute} keyboardType="decimal-pad" selectTextOnFocus
        style={{ flex: 1, minWidth: 0, height: 34, textAlign: 'right', color: c.ink, fontFamily: F.text, fontSize: 14, outlineStyle: 'none' }} />
    </View>
  );
}

// memo: drawing more rows (or ticking one) doesn't redraw the rows already there
const TableRow = React.memo(function TableRow({ o, sel, toggle, onMenu, active }) {
  const d = useData(), c = useTheme(), act = useOwnedActions();
  const card = d.card(o.card), q = Number(o.qty) || 1, each = d.unitAt(o, 0), soldIt = o.status === 'sold';
  const save = ch => { const was = { ...o }; return d.saveOwned({ ...o, ...ch }).then(() => toast('Saved', { action: { label: 'Undo', onPress: () => d.saveOwned(was).catch(e => toast(e.message || String(e))) } }), e => toast(e.message || String(e))); };
  const num = s => { const n = parseFloat(String(s).replace(',', '.')); return isNaN(n) ? null : n; };
  return (
    <View nativeID={'own-' + o.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: c.line,
      backgroundColor: active ? c.soft : 'transparent', borderRadius: active ? 10 : 0, marginHorizontal: -8, paddingHorizontal: 8, borderLeftWidth: 3, borderLeftColor: active ? c.accent : 'transparent' }}>
      {sel ? <Pressable onPress={() => toggle(o)} hitSlop={6} accessibilityRole="checkbox" aria-checked={sel.has(o.id)}>
        <Ionicons name={sel.has(o.id) ? 'checkmark-circle' : 'ellipse-outline'} size={22} color={sel.has(o.id) ? c.accent : c.mute} /></Pressable> : null}
      <Pressable onPress={() => (sel ? toggle(o) : router.push({ pathname: '/item/[id]', params: { id: o.id } }))} accessibilityRole="link"
        style={({ hovered }) => ({ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minWidth: 0, borderRadius: 8, padding: 2, backgroundColor: hovered ? c.soft : 'transparent' })}>
        <OwnedArt o={o} d={d} card={card} k={o.card} photo={d.ownPhoto(o)} num={card?.num || o.num} width={30} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <T w="semi" size={14} numberOfLines={1}>{clean(o.name)}</T>
          <T mute size={12} numberOfLines={1}>{[card?.num || o.num, o.cond !== 'Raw' ? o.cond : null, o.lang !== 'EN' ? o.lang : null].filter(Boolean).join(' · ')}{!soldIt && d.ownVal(o).rawFor ? <T size={12} style={{ color: c.gold }}>{d.ownVal(o).pending ? `  raw price, ${d.ownVal(o).rawFor} price coming` : `  raw price, no ${d.ownVal(o).rawFor} sales yet`}</T> : null}</T>
        </View>
      </Pressable>
      <Cell w={64} value={q} label="Quantity" onSave={v => { const n = parseInt(v, 10); if (n > 0) save({ qty: n }); else if (n === 0) act.remove(o); }} />
      <Cell w={96} prefix="A$" money value={o.paid} label="Paid each, A$" onSave={v => save({ paid: num(String(v).replace(/,(?=\d{3}(\D|$))/g, '')) })} />
      <T size={14} style={{ width: 96, textAlign: 'right' }}>{soldIt ? d.aud(Number(o.soldFor) || 0) : d.aud(each)}</T>
      <T size={14} w="bold" style={{ width: 104, textAlign: 'right' }}>{soldIt ? d.aud((Number(o.soldFor) || 0) * q) : d.aud(each == null ? null : each * q)}</T>
      <View style={{ width: 140, alignItems: 'flex-end' }}>{plOf(d, o) ? <PL v={plOf(d, o)} size={13} /> : <T mute size={13}>–</T>}</View>
      <View style={{ width: 78, alignItems: 'flex-end' }}>{soldIt ? <T mute size={12.5}>Sold</T> : <Change now={each} then={d.unitAt(o, 7)} aud={d.aud} size={12.5} pctOnly />}</View>
      <Pressable onPress={() => onMenu(o)} hitSlop={6} accessibilityLabel="More" style={({ hovered }) => ({ width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: hovered ? c.raise : 'transparent' })}>
        <Ionicons name="ellipsis-horizontal" size={18} color={c.mute} />
      </Pressable>
    </View>
  );
});

// hidden behind other tabs: not redrawn by data changes until you come back (src/data.js DataGate)
export default gated(Collection);

// a slim pill button for the phone's action row
function Pill({ icon, label, onPress, featured, on }) {
  const c = useTheme();
  const hi = featured || on;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} {...pressed(on)}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, paddingHorizontal: 16, borderRadius: R.md,
        borderWidth: 1, borderColor: featured ? c.brand || c.accent : on ? c.strong : 'rgba(255,250,240,0.07)', boxShadow: RAISED,
        backgroundColor: pressed ? c.raise : hi ? c.raise : c.soft })}>
      <Ionicons name={icon} size={16} color={featured ? c.brand || c.accent : c.ink} />
      <T w="semi" size={13.5}>{label}</T>
    </Pressable>
  );
}

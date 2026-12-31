import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { KINDS, useData, gated } from '../../src/data';
import { useLater } from '../../src/later';
import { SetRow, useSetInfo } from '../../src/setlist';
import { useTheme } from '../../src/theme';
import { Chip, Empty, Panel, Skel, T } from '../../src/ui';
import { ChipRow, Heading, Screen, TileRail, Title } from '../../src/screen';
import { useTiles } from '../../src/layout';
import { HScroll } from '../../src/hscroll';
import { reduceMotion } from '../../src/fx';
import { CardTile } from '../../src/tiles';
import { PromosView } from '../../src/promosview';
import { MetaView } from '../../src/metaview';
import { DecksView } from '../../src/decksview';
import { RestocksView } from '../../src/restocks';
import { ValueView } from '../../src/value';
import { EbayShopView, loadEbayShop } from '../../src/ebayshop';
import { usePref } from '../../src/prefs';
import { TcgCredit } from '../../src/credit';
import { RESTOCKS_LIVE, SHOW_SOON } from '../../src/soon';
import { usePlan } from '../../src/earn';
import { FeaturedShop } from '../../src/sponsors';
import { hotMovers, useInterest } from '../../src/morepicks';
import { TradesView } from '../../src/tradesview';
import { priceDay } from '../../src/pricedate';
import { fixedTitle, usePageTitle } from '../../src/pagetitle';
import { link, setHref } from '../../src/link';

// 18 Dec 2026: Trades joins Market (it was two tiles in Tools). Six tabs don't fit a phone, so the row scrolls sideways.
const TABS = [['prices', 'Prices'], ['trades', 'Trades'], ['restocks', RESTOCKS_LIVE ? 'Restocks' : 'Deals'], ['promos', 'Promos'], ['decks', 'Decks'], ['meta', 'Meta']];
// the address each tab has of its own (the sitemap lists /promos, /decks and /meta, which open here)
const TAB_HREF = { prices: '/market', promos: '/promos', decks: '/decks', meta: '/meta' };

// Prices | Trades | Restocks | Promos | Decks | Meta at the top of Market. On a phone the row scrolls sideways and
// brings the tab you're on into view (a link can open Meta, the last one).
function Tabs({ tab, setTab }) {
  const c = useTheme(), pad = useTiles().wide ? 0 : 18;
  const sv = useRef(null), xs = useRef({}), [bar, setBar] = useState(null);
  // the line under the chosen tab glides across to the next one
  const show = v => { const p = xs.current[v]; if (p) setBar(b => (b && b.x === p.x && b.w === p.w ? b : { x: p.x, w: p.w, move: !!b })); if (p && sv.current) sv.current.scrollTo({ x: Math.max(0, p.x - 120), animated: true }); };
  useEffect(() => { const t = setTimeout(() => show(tab), 60); return () => clearTimeout(t); }, [tab]);
  return (
    <View style={{ borderBottomWidth: 1, borderBottomColor: c.line, marginTop: 12, marginHorizontal: -pad }}>
      <HScroll ref={sv} arrows={false} contentContainerStyle={{ flexDirection: 'row', gap: 22, paddingHorizontal: pad }} accessibilityRole="tablist">
        {TABS.map(([v, l]) => (
          <Pressable key={v} {...link(TAB_HREF[v] || '/market?tab=' + v, () => setTab(v))} accessibilityRole="tab" aria-selected={tab === v}
            onLayout={e => { xs.current[v] = { x: e.nativeEvent.layout.x, w: e.nativeEvent.layout.width }; if (v === tab) show(v); }}
            style={{ alignItems: 'center', justifyContent: 'center', minHeight: 44 }}>
            <T w="medium" size={15} style={{ color: tab === v ? c.ink : c.mute }}>{l}</T>
          </Pressable>
        ))}
        {bar ? <View pointerEvents="none" style={{ position: 'absolute', left: 0, bottom: 0, height: 2, borderRadius: 1, backgroundColor: c.ink, width: bar.w, transform: [{ translateX: bar.x }],
          ...(bar.move && !reduceMotion() ? { transitionProperty: 'transform, width', transitionDuration: '260ms', transitionTimingFunction: 'cubic-bezier(.32,.72,0,1)' } : null) }} /> : null}
      </HScroll>
    </View>
  );
}

function Rail({ title, cards, onMore, right, href }) {
  const t = useTiles();
  if (!cards.length) return null;
  // computer: one full row of tiles (See all for more); phone: the sideways carousel
  const shown = t.wide ? cards.slice(0, t.cols) : cards;
  return <>
    <Heading style={{ marginTop: t.wide ? 30 : 24 }} onMore={onMore} href={href} right={right}>{title}</Heading>
    <TileRail>{shown.map(x => <CardTile key={x.k} card={x} width={t.width} />)}</TileRail>
  </>;
}

const SHORT = { booster: 'Boosters', extra: 'Extra boosters', premium: 'Premium', starter: 'Starter decks', promo: 'Promos', event: 'Release events', 'pre-release': 'Pre-release', other: 'Deck sets', mine: 'My cards' };
// Two or three choices, small and to the right of a heading (EN | JP, Rising | Falling)
function Switch2({ value, onChange, options, label }) {
  const c = useTheme();
  return (
    <View style={{ flexDirection: 'row', padding: 3, borderRadius: 8, backgroundColor: c.soft }} accessibilityRole="tablist" accessibilityLabel={label}>
      {options.map(([v, l, a11y]) => (
        <Pressable key={v} onPress={() => onChange(v)} accessibilityRole="tab" aria-selected={value === v} accessibilityLabel={a11y || l}
          hitSlop={4} style={{ minWidth: 44, minHeight: 30, paddingHorizontal: 10, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: value === v ? c.raise : 'transparent' }}>
          <T w="semi" size={12.5} style={{ color: value === v ? c.ink : c.mute }}>{l}</T>
        </Pressable>
      ))}
    </View>
  );
}

function Market() {
  const d = useData(), c = useTheme(), wide = useTiles().wide;
  const { tab: tabParam, card: cardParam, lead: leadParam, part: partParam, q: promoQ } = useLocalSearchParams();
  const [tab, setTabState] = useState(TABS.some(([v]) => v === tabParam) ? tabParam : 'prices');
  React.useEffect(() => { if (TABS.some(([v]) => v === tabParam)) setTabState(tabParam); }, [tabParam]);
  const setTab = v => { setTabState(v); router.setParams({ tab: v }); };
  // /meta and /decks open here, so the browser tab says which one this is (30 Dec 2026)
  usePageTitle('/market', { meta: fixedTitle('/meta'), decks: fixedTitle('/decks'), promos: fixedTitle('/promos') }[tab] || null);
  const [kind, setKind] = useState('booster');
  const [lang, setLang] = usePref('marketLang', 'en');           // which sets the Sets list shows: English or Japanese
  const jpOn = lang === 'jp' && !!d.cat?.jpSets?.length;
  const langSets = d.cat ? (jpOn ? d.cat.jpSets : d.cat.sets) : [];
  const { dead } = useInterest();
  const [dir, setDir] = useState('up');               // This week's movers: rising | falling
  const r = useMemo(() => {
    if (!d.cat) return null;
    const cards = d.cat.list.filter(x => x.t === 'card' && x.m != null);
    // moves over 75% are skipped: those are nearly always a bad TCGplayer data point, not a real swing
    const newest = d.cat.sets.filter(s => s.kind === 'booster' && s.date).sort((a, b) => b.date.localeCompare(a.date)).find(s => cards.some(x => x.g === s.id));     // the newest with prices: an unreleased set left this row empty
    return {
      // 30 Dec 2026: worth A$10+ and not "listed a lot, never sells" (was US$5+): a A$9 card up 66% helps nobody
      up: hotMovers(d, 7, dead, 1).filter(r => r.mv <= 75).slice(0, 15).map(r => r.x),
      down: hotMovers(d, 7, dead, -1).filter(r => r.mv >= -75).slice(0, 15).map(r => r.x),
      newest, newestTop: newest ? cards.filter(x => x.g === newest.id).sort((a, b) => b.m - a.m).slice(0, 15) : [],
    };
  }, [d.cat, dead]);
  const kinds = useMemo(() => {
    const order = ['booster', 'extra', 'premium', 'starter', 'promo', 'event', 'pre-release', 'other'];
    const k = d.cat ? KINDS.filter(([v]) => langSets.some(s => s.kind === v)).sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0])) : [];
    return d.custom.length ? [...k, ['mine', 'My cards']] : k;
  }, [d.cat, d.custom, jpOn]);
  const counts = useMemo(() => {
    const n = {};
    for (const st of langSets) n[st.kind] = (n[st.kind] || 0) + 1;
    n.mine = new Set(d.custom.map(x => x.setName || 'Other')).size;
    return n;
  }, [d.cat, d.custom, jpOn]);
  const sets = !d.cat ? [] : kind === 'mine'
    ? [...new Set(d.custom.map(x => x.setName || 'Other'))].sort().map(n => ({ id: 'mine:' + n, code: '★', name: n }))
    : langSets.filter(s => s.kind === kind).sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));

  const [tick, setTick] = useState(0);            // Trades: pull to refresh
  const setInfo = useSetInfo();
  const later = useLater(!!d.cat);                     // the sets list: drawn just after the rails above it (src/later.js)
  // Restocks are quiet for now: the tab opens on eBay good value, the restock board one tap away (5 Dec 2026)
  // links can open a part (part=deals | live); otherwise the last part you picked
  const PARTS = ['deals', 'live'];
  const [savedPart, savePart] = usePref('restockPart', 'deals');
  const [linkPart, setLinkPart] = useState(PARTS.includes(partParam) ? partParam : null);
  React.useEffect(() => { if (PARTS.includes(partParam)) setLinkPart(partParam); }, [partParam]);
  const restockPart = linkPart || savedPart;
  const setRestockPart = v => { setLinkPart(v); savePart(v); };

  if (!d.cat) return <Screen><Title>Market</Title>{d.catError ? <Empty>{d.catError}</Empty> : <View style={{ gap: 14, marginTop: 10 }}>
    <Skel h={48} r={14} />{[0, 1].map(i => <View key={i} style={{ gap: 10, marginTop: 14 }}><Skel w={140} h={16} />
      <View style={{ flexDirection: 'row', gap: 14 }}>{[0, 1, 2].map(j => <Skel key={j} w={120} h={168} r={8} />)}</View></View>)}</View>}</Screen>;
  const favCards = d.favs.map(f => d.card(f.card)).filter(Boolean);
  return (
    <Screen onRefresh={() => (tab === 'trades' ? Promise.resolve(setTick(t => t + 1)) : tab === 'prices' ? Promise.all([d.loadCatalog(true), loadEbayShop(true)]) : d.loadCatalog(true))}>
      <Title sub={tab === 'prices' ? `TCGplayer prices · ${priceDay(d.cat.meta.updated)}` : tab === 'promos' ? 'Prize events and every promo card' : tab === 'restocks' ? (restockPart === 'live' && (RESTOCKS_LIVE || SHOW_SOON) ? (RESTOCKS_LIVE ? 'Live retail restocks across Australia' : 'Live retail restocks across Australia: coming soon') : 'eBay listings under what the card is worth') : tab === 'trades' ? 'Trade cards with other collectors' : tab === 'decks' ? 'Winning decklists and the cards in them' : 'Ban list and what’s winning'}>Market</Title>
      <Tabs tab={tab} setTab={setTab} />
      {tab === 'trades' ? <TradesView tick={tick} /> : tab === 'promos' ? <PromosView q0={promoQ} key={promoQ || 'promos'} /> : tab === 'decks' ? <DecksView key="decks" cardFilter={cardParam} leadFilter={leadParam} clearCard={() => router.setParams({ card: '' })} /> : tab === 'meta' ? <MetaView part={partParam} /> : tab === 'restocks' ? <RestockTab part={restockPart} setPart={setRestockPart} /> : <>
      <Pressable onPress={() => router.push('/search')} accessibilityRole="search"
        style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, borderRadius: 8, borderWidth: 1, borderColor: c.edge, backgroundColor: c.panel, paddingHorizontal: 12, marginTop: 14 }}>
        <Ionicons name="search" size={18} color={c.mute} />
        <T mute size={15}>Search {(d.cat.list.length + d.cat.jpList.length).toLocaleString()} cards</T>
      </Pressable>

      <FeaturedShop place="market" style={{ marginTop: 14 }} />
      {!favCards.length && d.session && !d.favsReady ? <View style={{ marginTop: 24, gap: 12 }}><Skel w={130} h={17} /><View style={{ flexDirection: 'row', gap: 14, overflow: 'hidden' }}>{[0, 1, 2].map(j => <Skel key={j} w={120} h={252} />)}</View></View> : null}
      <Rail title="Your watchlist" cards={favCards} onMore={() => router.push('/watchlist')} />
      <Rail title="Moved most this week" cards={dir === 'up' ? r.up : r.down} right={<Switch2 value={dir} onChange={setDir} options={[['up', 'Rising'], ['down', 'Falling']]} />} />
      <Pressable onPress={() => router.push({ pathname: '/movers', params: { tab: 'price', dir } })} accessibilityRole="link" hitSlop={8} style={{ alignSelf: 'flex-start' }}><T w="semi" size={13}>All price movers ›</T></Pressable>
      {r.newest ? <Rail title={`Newest: ${r.newest.code || r.newest.name}`} cards={r.newestTop} href={setHref(r.newest)} onMore={() => router.push({ pathname: '/set/[id]', params: { id: r.newest.id } })} /> : null}
      <TcgCredit style={{ marginTop: 18 }} extra={`updated ${priceDay(d.cat.meta.updated)} · ${d.rateLine}`} />
      <EbayShopView inline style={{ marginTop: 28 }} />

      <Heading style={{ marginTop: 28 }} right={d.cat.jpSets.length ? <Switch2 options={[['en', 'EN', 'English sets'], ['jp', 'JP', 'Japanese sets']]} value={jpOn ? 'jp' : 'en'} onChange={v => { setLang(v); if (kind !== 'mine' && !(v === 'jp' ? d.cat.jpSets : d.cat.sets).some(st => st.kind === kind)) setKind('booster'); }} /> : null}>Sets</Heading>
      <ChipRow pad={wide ? 0 : 18} style={wide ? { marginVertical: 12 } : { marginHorizontal: -18, paddingVertical: 12 }}>
        {kinds.map(([v]) => <Chip key={v} on={kind === v} onPress={() => setKind(v)}>{SHORT[v] || v}</Chip>)}
      </ChipRow>
      <View style={wide ? { flexDirection: 'row', flexWrap: 'wrap', gap: 10 } : { gap: 8 }}>
        {later ? sets.map(s => <SetRow key={s.id} s={s} info={setInfo.get(s.id)} wide={wide} />) : null}
      </View>
      </>}
    </Screen>
  );
}

function RestockTab({ part: asked, setPart }) {
  const d = useData(), plan = usePlan(d.session);
  const both = RESTOCKS_LIVE || SHOW_SOON, part = both ? asked : 'deals';   // the phone app shows only eBay deals until restocks are on
  const [test, setTest] = useState(false);
  return (
    <View style={{ gap: 12, marginTop: 10 }}>
      {/* while store restocks are off, the tab is just the deals; on the website a link can still open the "coming soon" note */}
      {RESTOCKS_LIVE || part === 'live' ? <ChipRow>
        <Chip on={part !== 'live'} onPress={() => setPart('deals')}>eBay deals</Chip>
        <Chip on={part === 'live'} onPress={() => setPart('live')}>{RESTOCKS_LIVE ? 'Store restocks' : 'Store restocks · Soon'}</Chip>
      </ChipRow> : null}
      {part !== 'live' ? <><ValueView /><FeaturedShop place="deals" /></> : RESTOCKS_LIVE || test ? <RestocksView /> : <RestocksSoon onDeals={() => setPart('deals')} onTest={plan.owner ? () => setTest(true) : null} />}
    </View>
  );
}

// Store restocks while they're switched off (src/soon.js): what's coming, and the eBay deals that are here now
function RestocksSoon({ onDeals, onTest }) {
  const c = useTheme();
  return (
    <Panel style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Ionicons name="radio-outline" size={22} color={c.accent} />
        <T w="bold" size={17}>Store restocks are coming soon</T>
      </View>
      <T mute size={13.5}>Booster boxes, packs and sealed coming back in stock at Australian shops, with phone alerts when something you want lands, and sightings from other collectors.</T>
      <Pressable onPress={onDeals} accessibilityRole="button" hitSlop={6}><T w="semi" size={14} style={{ color: c.accent }}>Meanwhile: eBay listings under value ›</T></Pressable>
      {onTest ? <Pressable onPress={onTest} accessibilityRole="button" hitSlop={6}><T mute size={12.5}>Owner: open the restock feed to test</T></Pressable> : null}
    </Panel>
  );
}

// hidden behind other tabs: not redrawn by data changes until you come back (src/data.js DataGate)
export default gated(Market);

import { coverageLines } from '../../src/pricestatus';
import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useData, gated } from '../../src/data';
import { CARD, R, RAISED, useTheme } from '../../src/theme';
import { ArtLight } from '../../src/light';
import { CardFan } from '../../src/fan';
import { BigMoney, Button, Change, Empty, GlowChart, Note, Panel, Skel, SkelRows, T } from '../../src/ui';
import { GuestHome, GuestMove } from '../../src/guestui';
import { AlertList } from '../../src/alerts';
import { SignalsPanel } from '../../src/history';
import { Heading, IconBtn, Screen, TileRail } from '../../src/screen';
import { useTiles } from '../../src/layout';
import { CardTile, OwnedRow } from '../../src/tiles';
import { CardRow } from '../../src/rows';
import { emit } from '../../src/bus';
import { onPaper } from '../../src/collectionInsights';
import { TodayStrip } from '../../src/today';
import { GetStarted } from '../../src/getstarted';
import { PriceMethodNote } from '../../src/pricenote';
import { Shortcuts } from '../../src/shortcuts';
import { StoreRail } from '../../src/buy';
import { Logo } from '../../src/logo';
import { TcgCredit } from '../../src/credit';
import { useLater } from '../../src/later';
import { FeaturedShop } from '../../src/sponsors';
import { link } from '../../src/link';

const CardRowLite = ({ card }) => <View style={{ marginHorizontal: -18 }}><CardRow card={card} /></View>;

const RANGES = [[1, '1D'], [7, '1W'], [30, '1M']];
const RANGE_WORD = { 1: 'today', 7: 'past week', 30: 'past month' };

// One track the width of the chart, the chosen range raised out of it
function Segments({ value, options, onChange, style }) {
  const c = useTheme();
  return (
    <View style={[{ flexDirection: 'row', padding: 3, borderRadius: R.md, backgroundColor: c.fill }, style]} accessibilityRole="tablist" accessibilityLabel="Show change over">
      {options.map(([v, l]) => {
        const on = v === value;
        return (
          <Pressable key={v} onPress={() => onChange(v)} accessibilityRole="tab" aria-selected={on} hitSlop={4}
            style={({ pressed }) => ({ flex: 1, height: 34, minWidth: 52, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? c.raise : pressed ? c.fill : 'transparent', boxShadow: on ? RAISED : 'none' })}>
            <T w="medium" size={13} style={{ color: on ? c.ink : c.mute }}>{l}</T>
          </Pressable>
        );
      })}
    </View>
  );
}

function Home() {
  const d = useData(), c = useTheme();
  const { width } = useWindowDimensions();
  const [days, setDays] = useState(30);
  const [chartW, setChartW] = useState(0);
  const tiles = useTiles(1440), wide = tiles.wide;
  useFocusEffect(useCallback(() => { if (d.session) d.refreshSoft(); }, [d.session, d.refreshSoft]));
  const live = d.owned.filter(o => o.status !== 'sold');
  const values = useMemo(() => (d.cat ? d.series(days) : []), [d.owned, d.cat, d.comps, d.sales, d.watch, days]);
  const tot = o => (d.unitAt(o, 0) || 0) * (Number(o.qty) || 1);
  const stats = useMemo(() => {
    const r = onPaper(d, live);              // the same sum as Profit & loss
    return { paid: r.paid, profit: r.d, left: r.left };
  }, [d.owned, d.cat, d.comps, d.sales, d.watch]);
  const top = useMemo(() => [...live].sort((a, b) => tot(b) - tot(a)).slice(0, wide ? 5 : 4), [d.owned, d.cat, d.comps, d.sales, d.watch]);
  const movers = useMemo(() => live.map(o => ({ o, a: d.unitAt(o, 0), b: d.unitAt(o, 7) }))
    .filter(x => x.a && x.b && Math.abs(x.a - x.b) / x.b >= 0.005)
    .sort((x, y) => Math.abs(y.a - y.b) / y.b - Math.abs(x.a - x.b) / x.b).slice(0, 4).map(x => x.o), [d.owned, d.cat]);
  const hot = useMemo(() => (d.cat ? d.cat.list.filter(x => x.t === 'card' && x.m * d.fx >= 10 && d.move(x) != null && Math.abs(d.move(x)) <= 75).sort((a, b) => d.move(b) - d.move(a)).slice(0, 12) : []), [d.cat]);
  const now = values[values.length - 1], then = values[0];
  const cover = useMemo(() => (d.cat && d.loaded ? coverageLines(d.coverage()) : []), [d.owned, d.cat, d.comps, d.held, d.sales, d.loaded]);
  const flat = values.length > 1 && Math.max(...values) - Math.min(...values) < Math.max(0.005 * Math.max(...values), 0.01);
  const signedOut = !d.configured || (d.authReady && !d.session);
  // your best card lights the page; the top three sit beside the value (src/light.jsx, src/fan.jsx)
  const best = !signedOut && top.length ? top.find(o => o.card && /^[tj]:/.test(o.card)) || null : null;
  const figure = d.cat ? d.aud(now ?? 0) : '…', room = (wide ? chartW : width - 36), big = wide ? (figure.length > 11 ? 50 : 64) : figure.length > 11 ? 34 : figure.length > 9 || width < 375 ? 42 : 50;
  const spare = room - figure.length * big * 0.55 - 14, fanW = wide ? 92 : Math.min(62, Math.floor(spare / 2.3));
  // signed out: the front page opens on three of the best-looking cards in the game, at today's prices
  const faces = useMemo(() => (signedOut && d.cat ? d.cat.list.filter(x => x.t === 'card' && x.m != null && /manga|\(sp\)|alternate art/i.test(x.n)).sort((a, b) => b.m - a.m).slice(0, 3).map(x => ({ id: x.k, card: x.k, name: x.n })) : []), [signedOut, d.cat]);
  // below the value, chart and Add button (phone): drawn just after them, see src/later.js
  const later = useLater(!!d.cat && (signedOut || d.loaded));

  return (
    <Screen onRefresh={() => { d.refresh(); d.loadCatalog(true); }} refreshing={d.busy} max={wide ? 1440 : undefined}
      light={!wide && best ? <ArtLight k={best.card} photo={d.ownPhoto(best)} height={460} strength={0.62} at="74%" from="top" /> : faces.length && !d.owned.length ? <ArtLight k={faces[0].card} height={wide ? 520 : 440} strength={0.7} from="top" reach="50%" /> : null}>
      {wide ? <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', zIndex: 5 }}>
        <T head size={34} accessibilityRole="header">Home</T>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <IconBtn icon="scan" label="Scan a card" keys="s" onPress={() => router.push('/scan')} />
          {!signedOut ? <IconBtn icon="add" label="Add an item" keys="n" onPress={() => router.push('/item/new')} /> : null}
          <IconBtn icon="refresh" label="Reload prices" keys="r" onPress={() => { d.refresh(); d.loadCatalog(true); }} />
        </View>
      </View> : <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Logo size={28} />
          <T w="semi" size={17} style={{ letterSpacing: -0.35 }}>OneMate</T>
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <IconBtn icon="flash-outline" label="Find anything" onPress={() => emit('palette')} />
          <IconBtn icon="scan" label="Scan a card" onPress={() => router.push('/scan')} />
        </View>
      </View>}

      {signedOut ? (
        <View style={{ marginTop: d.guest && d.owned.length ? 18 : faces.length ? 20 : 40, gap: 12, alignItems: 'center' }}>
          {/* 1 Jan 2027: cards added before signing up, kept on this device (src/guestui.jsx) */}
          <GuestHome style={wide ? { alignSelf: 'center', width: 420, maxWidth: '100%' } : null} />
          {faces.length && !d.owned.length ? <CardFan items={faces} d={d} width={wide ? 128 : 104} href="/market" label="Three of the most valuable cards right now. Opens the market" onPress={() => router.push('/market')} style={{ marginBottom: 14 }} /> : null}
          <T head size={wide ? 50 : 34} style={{ textAlign: 'center', lineHeight: wide ? 54 : 38, maxWidth: wide ? 760 : 640 }} accessibilityRole="header">Know what your cards are worth</T>
          <T mute style={{ textAlign: 'center' }}>Prices for every One Piece set and promo. No account needed to look around.</T>
          <View style={{ alignSelf: 'stretch', gap: 12, marginTop: 8, ...(wide ? { alignSelf: 'center', width: 420, maxWidth: '100%' } : null) }}>
            <Button lead="scan" onPress={() => router.push('/scan')} style={{ alignSelf: 'stretch' }}>Scan a card</Button>
            <Button ghost lead="search" onPress={() => router.push('/search')} style={{ alignSelf: 'stretch' }}>Search prices</Button>
          </View>
          {d.configured && !d.owned.length ? <T size={13.5} mute style={{ textAlign: 'center', marginTop: 6 }}>{`Add your first ${d.guestMax} cards without an account. `}<T size={13.5} w="semi" style={{ color: c.accent }} {...link('/item/new')}>Add a card</T>{' or '}<T size={13.5} w="semi" style={{ color: c.accent }} {...link('/account')}>sign in</T></T> : null}
          {d.alerts.length ? <View style={{ alignSelf: 'stretch', marginTop: 12 }}><AlertList max={4} /></View> : null}
        </View>
      ) : !d.loaded && d.busy ? (
        <View style={{ marginTop: 22, gap: 12 }}>
          <Skel w={120} h={14} style={{ marginTop: 6 }} /><Skel w={210} h={48} /><Skel w={150} h={14} />
          <Skel h={wide ? 260 : 150} r={10} style={{ marginTop: 12 }} />
          <View style={{ alignSelf: 'stretch' }}><SkelRows n={4} art={38} /></View>
        </View>
      ) : (
        <>
          {d.loadError ? <Note tone="warn" title="Couldn’t load your collection" style={{ marginTop: 14 }} action="Retry" onAction={() => d.refresh()}>{d.loadError}</Note> : null}
          <GuestMove style={{ marginTop: 14 }} />
          <PriceMethodNote style={{ marginTop: 14 }} />
          <View style={wide ? { flexDirection: 'row', gap: 36, alignItems: 'flex-start', marginTop: 20 } : null}>
          <View style={wide ? { flex: 1.35, minWidth: 0 } : null}>
          {/* a brand-new account: what to do first, instead of an empty A$0.00 chart (launch, 8 Dec 2026) */}
          {d.loaded && !d.owned.length ? <Panel style={{ marginTop: 22, gap: 10 }}>
            <T w="bold" size={18}>Start your collection</T>
            <T mute size={14}>Scan a card and OneMate finds every version with its A$ price. Your collection’s value, movers, alerts and weekly report all build from there.</T>
            <Button icon="scan" onPress={() => router.push('/scan')}>Scan your first card</Button>
            <Button ghost icon="search" onPress={() => router.push('/search')}>Search and add</Button>
            <Button ghost icon="cloud-upload-outline" onPress={() => router.push('/import')}>Import from Collectr or a CSV</Button>
          </Panel> : <>
            {/* 2 Jan 2027: the value leads the page. Phone: straight on the page, lit by your best card; computer: one wide panel */}
            <View style={wide ? [CARD, { padding: 28, overflow: 'hidden' }] : { marginTop: 24 }} testID="value-hero">
            {wide && best ? <ArtLight k={best.card} photo={d.ownPhoto(best)} height={440} strength={0.6} at="84%" from="top" /> : null}
            <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: wide ? 148 : 100 }}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <T size={15} w="medium" style={{ color: c.label }}>Collection value</T>
                <View style={{ marginTop: 4 }}><BigMoney text={figure} size={big} /></View>
                <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginTop: 8, minHeight: 20 }}>
                  <Change now={now} then={then} aud={d.aud} size={15} />
                  {now != null && then && Math.abs((now - then) / then) >= 0.0005 ? <T size={13} style={{ color: c.label }}>{RANGE_WORD[days]}</T> : <T size={13} style={{ color: c.label }}>No change {RANGE_WORD[days]}</T>}
                </View>
              </View>
              {fanW >= 40 && best ? <CardFan items={top} d={d} width={fanW} onPress={() => router.push('/portfolio')} style={{ marginRight: wide ? 12 : -2 }} /> : null}
            </View>
            {/* 20 Dec 2026 (Lee): the total only adds up the cards that have a price. Say how many that is, so a card
                whose price is on hold doesn't read as the collection losing value (src/pricestatus.js) */}
            {cover.length ? <View style={{ marginTop: 6, gap: 1 }} testID="value-coverage">
              {cover.map(line => <T key={line} size={12.5} mute>{line}</T>)}
            </View> : null}

            <View onLayout={e => setChartW(e.nativeEvent.layout.width)} style={{ marginTop: wide ? 20 : 14 }}>
              {/* a flat line (new collection, or nothing moved) gets a slim chart instead of a big empty box */}
              <GlowChart values={values} width={chartW} height={flat ? (wide ? 72 : 48) : wide ? 260 : Math.min(160, width * 0.38)} fmt={d.aud} />
            </View>
            <Segments value={days} options={RANGES} onChange={setDays} style={{ marginTop: 16, ...(wide ? { alignSelf: 'flex-start' } : null) }} />

            {stats.paid ? <View style={{ flexDirection: 'row', marginTop: 24 }}>
              <View style={{ flex: 1 }}><T size={13} mute>Paid</T><T w="medium" size={20} style={{ marginTop: 4 }}>{d.aud(stats.paid)}</T></View>
              <View style={{ flex: 1, paddingLeft: 18, borderLeftWidth: 1, borderLeftColor: 'rgba(255,250,240,0.10)' }}>
                <T size={13} mute>Profit on what you paid</T>
                <T w="medium" size={20} style={{ marginTop: 4, color: stats.profit >= 0 ? c.up : c.down }}>{(stats.profit >= 0 ? '+' : '−') + d.aud(Math.abs(stats.profit))}</T>
              </View>
            </View> : null}
            {stats.paid && stats.left ? <T size={12} mute style={{ marginTop: 8 }}>{`${stats.left} ${stats.left === 1 ? 'card is' : 'cards are'} left out: no price for that exact copy yet.`}</T> : null}

            <View style={{ flexDirection: 'row', gap: 10, marginTop: 24 }}>
              <Button lead="add" onPress={() => router.push('/item/new')} style={wide ? { minWidth: 220 } : { flex: 1 }}>Add to collection</Button>
              <Button ghost lead="scan" onPress={() => router.push('/scan')} style={{ minWidth: 112 }}>Scan</Button>
            </View>
            </View>
          </>}
          {/* what's new today (rewards, price alerts, your biggest mover, restocks, eBay deals): src/today.jsx */}
          <TodayStrip />
          {/* first steps for a new account (src/getstarted.jsx) */}
          <GetStarted />
          {/* phone (15 Dec 2026): shortcuts sit below your most valuable cards, so the first screen is your money, not a menu */}
          {wide ? <Shortcuts /> : null}
          {wide ? <SignalsPanel style={{ marginTop: 32 }} /> : null}
          </View>
          {later ? <View style={wide ? { flex: 1, minWidth: 0 } : null}>

          {/* phone (30 Dec 2026): what's worth acting on comes before the list of what you own */}
          {wide ? null : <SignalsPanel max={3} style={{ marginTop: 32 }} />}

          {d.owned.length ? <View style={{ marginTop: wide ? 0 : 32, gap: 2 }}>
            <Heading href="/portfolio" onMore={() => router.push('/portfolio')} style={{ marginBottom: 4 }}>Most valuable</Heading>
            {top.length ? top.map((o, i) => <OwnedRow key={o.id} o={o} rank={i + 1} />) : <View style={{ gap: 10, paddingVertical: 8 }}>
              <T mute size={14}>Nothing in your collection yet.</T>
              <Button icon="scan" onPress={() => router.push('/scan')}>Scan your first card</Button>
              <Button ghost icon="cloud-upload-outline" onPress={() => router.push('/import')}>Import from Collectr or a CSV</Button>
            </View>}
          </View> : null}

          {wide ? null : <Shortcuts />}

          {d.favs.length ? <View style={{ marginTop: 32, gap: 2 }}>
            <Heading href="/watchlist" onMore={() => router.push('/watchlist')} style={{ marginBottom: 4 }}>Watchlist</Heading>
            {d.favs.map(f => d.card(f.card)).filter(Boolean).slice(0, wide ? 4 : 3).map(x => <CardRowLite key={x.k} card={x} />)}
          </View> : null}

          {movers.length ? <View style={{ marginTop: 32, gap: 2 }}>
            <Heading href="/movers" onMore={() => router.push('/movers')} style={{ marginBottom: 4 }}>Moved this week</Heading>
            {movers.map(o => <OwnedRow key={o.id} o={o} />)}
          </View> : null}
          </View> : null}
          </View>

        </>
      )}

      {later ? <FeaturedShop place="home" style={{ marginTop: 22 }} /> : null}
      {later ? <StoreRail /> : null}

      {/* the wider market is Market's job: Home shows it only until you have cards of your own (30 Dec 2026) */}
      {later && hot.length && !d.owned.length ? <>
        <Heading style={{ marginTop: 26 }} href="/market" onMore={() => router.push('/market')} more="Market">Rising this week</Heading>
        <TileRail>
          {(wide ? hot.slice(0, tiles.cols * Math.max(1, Math.floor(hot.length / tiles.cols))) : hot).map(x => <CardTile key={x.k} card={x} width={tiles.width} />)}
        </TileRail>
      </> : null}
      <TcgCredit style={{ marginTop: 22 }} />
    </Screen>
  );
}

// hidden behind other tabs: not redrawn by data changes until you come back (src/data.js DataGate)
export default gated(Home);

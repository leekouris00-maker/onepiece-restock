// One ship (28 Dec 2026, testers only): its trunks, and inside a trunk the binder's own pages with today's prices.
// ?trunk=<id> is an open trunk, so Back shuts it. Picks are kept from trunk to trunk (src/ships.js).
// On your own ship: its name, sails and trunk order, and an eye to keep a card off.
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { clean, useData, useTrack } from '../../src/data';
import { useTheme } from '../../src/theme';
import { Button, CardArt, Empty, Field, Note, Panel, Skel, T } from '../../src/ui';
import { Heading, IconBtn, Screen } from '../../src/screen';
import { useLayout } from '../../src/layout';
import { GRIDS, lookOf, useBinders } from '../../src/binders';
import { BinderCover, BinderPage, SLEEVE_X, Sleeve, coverCardW, coverH } from '../../src/binderart';
import { useTradeList } from '../../src/tradelist';
import { wantKeys } from '../../src/tradehub';
import { useTester } from '../../src/beta';
import { ReportLink } from '../../src/tradesafety';
import { TrustLine } from '../../src/trust';
import { placeText } from '../../src/traders';
import { PickCards } from '../../src/deskui';
import { OfferSheet } from '../../src/offersheet';
import { LOOKS, clearPicks, forgetShips, getShip, moved, saveShip, setFigurehead, setPick, shipName, side, trunkCards, usePicks, wantedIn } from '../../src/ships';
import { Figurehead, SHIP_ASP, ShipPicture, TRUNK_ASP, TrunkOpen, TrunkShut } from '../../src/shipart';
import { toast } from '../../src/toast';
import { haptic } from '../../src/haptic';
import { MyPhotos, ProofTag, TheirPhotos } from '../../src/proofview';
import { fullProof, lacking } from '../../src/meets';

const n = (x, one) => `${x} ${one}${x === 1 ? '' : 's'}`;
const ago = iso => { const dd = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000); return dd < 1 ? 'today' : dd === 1 ? 'yesterday' : dd < 30 ? `${dd} days ago` : new Date(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' }); };
const PAGES = 6;

export default function ShipPage() {
  useTrack('trade_list');
  const { id, trunk } = useLocalSearchParams();
  const lid = String(id), d = useData(), c = useTheme(), tester = useTester(d.session), bs = useBinders(), tl = useTradeList();
  const [ship, setShip] = useState(undefined), [err, setErr] = useState(null), [offering, setOffering] = useState(false), [photo, setPhoto] = useState(null);
  const picks = usePicks(lid);
  const load = fresh => getShip(lid, fresh).then(x => { setShip(x || null); setErr(null); }, setErr);
  useEffect(() => { if (tester) load(); }, [lid, tester]);
  const keys = useMemo(() => new Set(d.session && d.cat ? wantKeys(d, bs.binders) : []), [d.cat, d.favs, d.owned, bs.binders]);
  const { inner } = useLayout(900);
  const trunks = ship?.trunks || [], open = trunk ? trunks.find(t => t.id === String(trunk)) : null;
  const theirs = useMemo(() => trunks.flatMap(t => t.cards), [ship]);
  const pickedItems = theirs.filter(x => picks.has(x.id)), sum = side(d, pickedItems, x => picks.get(x.id));
  const toggle = x => { haptic(); setPick(lid, x.id, picks.has(x.id) ? 0 : 1); };
  const hide = async x => {
    if (!tl.row) return;
    const before = tl.row.hidden;
    try {
      await tl.save({ hidden: [...new Set([...before, x.id])] });
      await load(true);
      toast(`${clean(x.name)} taken off your ship`, { action: { label: 'Undo', onPress: () => tl.save({ hidden: before }).then(() => load(true)) } });
    } catch (e) { toast(e.message); }
  };

  const blank = body => <Screen max={760}><Stack.Screen options={{ title: '' }} />{body}</Screen>;
  if (!d.session) return blank(<Panel><T mute>Sign in to step aboard.</T><Button onPress={() => router.push({ pathname: '/account', params: { back: '1' } })}>Sign in</Button></Panel>);
  if (err) return blank(<Note title="Couldn’t load this ship" action="Try again" onAction={() => load(true)}>{err.message}</Note>);
  if (ship === null || (!tester && ship === undefined)) return blank(<View style={{ gap: 12 }}><Empty>{tester ? 'This ship has left the harbour, or the link has changed.' : 'Ships are being tested. You can still see the plain trade list.'}</Empty>
    <Button ghost icon="albums-outline" onPress={() => router.replace({ pathname: '/t/[id]', params: { id: lid } })}>Open the trade list</Button></View>);
  if (!ship) return blank(<View style={{ gap: 12 }}><Skel h={Math.round(inner * SHIP_ASP)} r={14} /><Skel w={220} h={26} /><Skel w={150} h={14} /></View>);

  const mine = ship.mine;
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Screen max={900} onRefresh={() => load(true)}>
        <Stack.Screen options={{ title: open ? shipName(ship) : '' }} />
        {trunk && !open ? <Note title="That trunk isn’t on this ship any more" action="See the ship" onAction={() => router.setParams({ trunk: undefined })}>It may have been taken off since you opened it.</Note>
          : open ? <Trunk t={open} keys={keys} inner={inner} mine={mine} picks={picks} toggle={toggle} hide={hide} proofs={ship.proofs ? { ...ship.proofs, ready: true } : {}} need={ship.need || []} onPhoto={setPhoto} />
          : <Deck ship={ship} keys={keys} inner={inner} picks={picks} reload={() => load(true)} />}
        {!mine && !open ? <ReportLink target={{ lid }} name={ship.name} session={d.session} style={{ alignSelf: 'center', marginTop: 24 }} onDone={() => { forgetShips(); if (router.canGoBack()) router.back(); else router.replace('/'); }} /> : null}
        <View style={{ height: pickedItems.length ? 110 : 20 }} />
      </Screen>
      {pickedItems.length && !mine ? <View testID="pick-bar" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: 12, paddingBottom: 20, backgroundColor: c.panel, borderTopWidth: 1, borderColor: c.line }}>
        <View style={{ width: '100%', maxWidth: 900, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <T w="bold" size={15} numberOfLines={1}>{`${n(sum.n, 'card')} · ${d.aud(sum.value)}`}</T>
            <Pressable onPress={() => clearPicks(lid)} hitSlop={8} accessibilityRole="button"><T mute size={12.5}>Put them back</T></Pressable>
          </View>
          <Button icon="swap-horizontal" onPress={() => setOffering(true)}>{ship.open ? 'Change your offer' : 'Make an offer'}</Button>
        </View>
      </View> : null}
      {photo && mine ? <MyPhotos item={photo} proof={(ship.proofs || {})[photo.id]} need={(ship.need || []).includes(photo.id)} shipName={shipName(ship)} onClose={() => { setPhoto(null); load(true); }} onChange={forgetShips} />
        : photo ? <TheirPhotos item={photo} proof={(ship.proofs || {})[photo.id]} onClose={() => setPhoto(null)} /> : null}
      {!mine ? <OfferSheet open={offering} onClose={() => setOffering(false)} lid={lid} name={ship.name === 'A OneMate collector' ? null : ship.name} theirs={theirs} wants={ship.wants}
        get={picks} setGet={m => { for (const k of picks.keys()) if (!m.has(k)) setPick(lid, k, 0); for (const [k, q] of m) setPick(lid, k, q); }}
        onSent={() => { setOffering(false); clearPicks(lid); load(true); }} /> : null}
    </View>
  );
}

// ---------- on deck: the ship and its trunks ----------
function Deck({ ship, keys, inner, picks, reload }) {
  const d = useData(), c = useTheme();
  const all = ship.trunks.flatMap(t => t.cards), total = side(d, all), wide = inner > 640;
  const cols = inner > 700 ? 4 : inner > 520 ? 3 : 2, gap = 14, w = Math.floor((inner - gap * (cols - 1)) / cols), pic = Math.min(inner, 640);
  return <>
    <View style={{ alignSelf: 'center', marginTop: -6, marginHorizontal: wide ? 0 : -12 }}><ShipPicture look={ship.look} width={wide ? pic : inner + 24} />
      {/* the figurehead: one card they're proud of. Tap it to open its trunk. */}
      {ship.figurehead ? <Pressable testID="figurehead" onPress={() => { haptic(); router.push({ pathname: '/ship/[id]', params: { id: ship.id, trunk: ship.figurehead.trunk } }); }} accessibilityRole="button"
        accessibilityLabel={`Figurehead: ${clean(ship.figurehead.name)}. Open its trunk`} style={({ pressed }) => ({ position: 'absolute', right: '4%', bottom: 0, transform: [{ scale: pressed ? 0.96 : 1 }] })}>
        <Figurehead card={ship.figurehead} width={Math.round((wide ? pic : inner + 24) * 0.235)} /></Pressable> : null}
    </View>
    <View style={{ gap: 4, marginTop: 4 }}>
      <T head size={28} testID="ship-name">{shipName(ship)}</T>
      <T mute size={14}>{[ship.mine ? 'Your ship' : ship.ship ? ship.name : null, placeText(ship)].filter(Boolean).join(' · ') || 'Place not shown'}</T>
      <TrustLine trust={ship.trust} size={12.5} />
      <T mute size={13.5}>{`${n(total.n, 'card')} · about `}<T w="semi" size={13.5}>{d.cat ? d.aud(total.value) : '…'}</T>{` · changed ${ago(ship.updated)}`}</T>
    </View>
    {ship.open ? <View style={{ marginTop: 12 }}><Note title="You have an offer waiting here" action="See it" onAction={() => router.push('/trades')}>Sending another replaces it.</Note></View> : null}
    {ship.mine && !ship.live ? <View style={{ marginTop: 12 }}><Note title="Your ship is in dry dock" action="Launch it" onAction={() => router.push('/tradeqr')}>Only you can see it. Switch your trade list on to launch it.</Note></View>
      : ship.mine && !ship.listed ? <View style={{ marginTop: 12 }}><Note title="People can’t find your ship yet" action="Show it" onAction={() => router.push('/tradeqr')}>Only people with your QR code can see it. Switch on “Let people find my trade list”.</Note></View> : null}
    {ship.mine && ship.proofs && lacking(all, ship.proofs, ship.need).length ? <View style={{ marginTop: 12 }}><Note title={`${n(lacking(all, ship.proofs, ship.need).length, 'card')} could use photos`}>Cards worth A$50 or more need photos before you can plan to meet someone. Open a trunk and tap the camera on a card.</Note></View> : null}
    <Heading style={{ marginTop: 20 }} right={ship.trunks.length ? <T mute size={13}>{n(ship.trunks.length, 'trunk')}</T> : null}>Trunks</Heading>
    {!ship.trunks.length ? <Panel><T mute>{ship.mine ? 'No trunks yet. Each binder or group you put up for trade becomes one.' : 'Nothing aboard right now.'}</T>
      {ship.mine ? <Button onPress={() => router.push('/tradeqr')}>Choose your trunks</Button> : null}</Panel> : null}
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: gap, rowGap: 22, marginTop: 12 }}>
      {ship.trunks.map(t => {
        const s = side(d, t.cards), want = ship.mine ? 0 : wantedIn(t, keys), got = t.cards.filter(x => picks.has(x.id)).length;
        return (
          <Pressable key={t.id} onPress={() => { haptic(); router.push({ pathname: '/ship/[id]', params: { id: ship.id, trunk: t.id } }); }} accessibilityRole="button" testID="trunk"
            accessibilityLabel={`${t.name}: ${n(s.n, 'card')}, about ${d.aud(s.value)}${want ? `, ${want} you’re after` : ''}. Open this trunk`}
            style={({ pressed }) => ({ width: w, gap: 3, transform: [{ scale: pressed ? 0.98 : 1 }] })}>
            <TrunkShut width={w} />
            {t.source ? <Leaning t={t} width={Math.round(w * 0.27)} at={w} /> : null}
            {got ? <View style={{ position: 'absolute', top: 0, right: 2, minWidth: 24, height: 24, borderRadius: 12, paddingHorizontal: 7, backgroundColor: c.brand, alignItems: 'center', justifyContent: 'center' }}><T w="bold" size={12.5} style={{ color: c.onBrand }}>{got}</T></View> : null}
            <T w="semi" size={14.5} numberOfLines={1} style={{ marginTop: 6 }}>{t.name}</T>
            <T mute size={12.5} numberOfLines={1}>{`${n(s.n, 'card')} · ${d.aud(s.value)}`}</T>
            {want ? <T w="medium" size={12.5} style={{ color: c.brand }}>{`${want} you’re after`}</T> : null}
          </Pressable>
        );
      })}
    </View>
    {ship.mine ? <FitOut ship={ship} reload={reload} /> : null}
  </>;
}

// the binder itself, leaning on its trunk: how you tell one trunk from the next
function Leaning({ t, width, at }) {
  const d = useData(), look = lookOf({ color: t.color, source: t.source }), xs = useMemo(() => trunkCards(d, t), [t, d.cat]);
  const pick = t.source.coverCard, first = pick === 'none' ? null : xs.find(e => 'o:' + e.x.id === pick) || xs[0];
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: at - width - 4, top: Math.round(at * TRUNK_ASP) - coverH(width) + 6, transform: [{ rotate: '5deg' }] }}>
      <BinderCover theme={{ ...look, sub: null }} name="" width={width} window={first ? <CardArt k={first.x.card} num={first.num} width={coverCardW(width)} noZoom /> : null} />
    </View>
  );
}

// ---------- your own ship: its name, sails and the order of its trunks ----------
function FitOut({ ship, reload }) {
  const c = useTheme();
  const [name, setName] = useState(ship.ship || ''), [busy, setBusy] = useState(false);
  const ids = ship.trunks.map(t => t.id), [picking, setPicking] = useState(false), cards = useMemo(() => ship.trunks.flatMap(t => t.cards), [ship]);
  const head = async id => { setBusy(true); try { await setFigurehead(id); await reload(); haptic('success'); toast(id ? 'Figurehead up' : 'Figurehead taken down'); } catch (e) { toast(e.message); } setBusy(false); };
  const save = async (nm, look, order, ok) => { setBusy(true); try { await saveShip(nm.trim(), look, order); await reload(); if (ok) toast(ok); } catch (e) { toast(e.message); } setBusy(false); };
  return (
    <Panel title="Fit out your ship" style={{ marginTop: 26 }}>
      <Field label="Ship name" value={name} onChangeText={setName} maxLength={30} placeholder={shipName({ name: ship.name })} style={{ flexBasis: 'auto' }}
        onBlur={() => { if (name.trim() !== (ship.ship || '')) save(name, ship.look, ids, 'Ship renamed'); }} />
      {ship.trunks.length && 'figurehead' in ship ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 4 }}>
        {ship.figurehead ? <CardArt k={ship.figurehead.card} num={ship.figurehead.num} width={40} noZoom /> : null}
        <View style={{ flex: 1, minWidth: 0 }}><T w="semi" size={14}>Figurehead</T><T mute size={12.5} numberOfLines={2}>{ship.figurehead ? clean(ship.figurehead.name) : 'One card, framed at the front of your ship'}</T></View>
        {ship.figurehead ? <IconBtn icon="close" label="Take the figurehead down" onPress={() => !busy && head(null)} /> : null}
        <Button ghost small disabled={busy} onPress={() => setPicking(true)}>{ship.figurehead ? 'Change' : 'Choose'}</Button>
      </View> : null}
      <PickCards open={picking} single from={cards} title="Your figurehead" onClose={() => setPicking(false)} onDone={ids => { setPicking(false); head(ids[0]); }} />
      <T mute size={12.5} style={{ marginTop: 4 }}>Sails</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {LOOKS.map(([k, label]) => (
          <Pressable key={k} disabled={busy} onPress={() => { haptic(); save(name, k, ids); }} accessibilityRole="radio" accessibilityState={{ selected: ship.look === k }} accessibilityLabel={`${label} sails`} style={{ gap: 4, alignItems: 'center' }}>
            <View style={{ borderRadius: 10, overflow: 'hidden', borderWidth: 2, borderColor: ship.look === k ? c.brand : c.edge }}><ShipPicture look={k} width={68} small /></View>
            <T size={12} mute={ship.look !== k}>{label}</T>
          </Pressable>))}
      </View>
      {ids.length > 1 ? <>
        <T mute size={12.5} style={{ marginTop: 4 }}>Order of your trunks</T>
        {ship.trunks.map((t, i) => (
          <View key={t.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 }}>
            <T size={14} numberOfLines={1} style={{ flex: 1 }}>{t.name}</T>
            <View style={{ opacity: i && !busy ? 1 : 0.3 }} pointerEvents={i && !busy ? 'auto' : 'none'}><IconBtn icon="arrow-up" label={`Move ${t.name} up`} onPress={() => save(name, ship.look, moved(ids, t.id, -1))} /></View>
            <View style={{ opacity: i < ids.length - 1 && !busy ? 1 : 0.3 }} pointerEvents={i < ids.length - 1 && !busy ? 'auto' : 'none'}><IconBtn icon="arrow-down" label={`Move ${t.name} down`} onPress={() => save(name, ship.look, moved(ids, t.id, 1))} /></View>
          </View>))}
      </> : null}
      <Button ghost icon="cube-outline" onPress={() => router.push('/tradeqr')}>Add or remove trunks</Button>
      <T mute size={12}>People see each trunk’s name, cover and cards. Cards with a Hold ribbon stay off your ship. To keep another card off, open its trunk and tap the eye.</T>
    </Panel>
  );
}

// ---------- an open trunk: the binder's pages ----------
function Trunk({ t, keys, inner, mine, picks, toggle, hide, proofs, need, onPhoto }) {
  const d = useData(), c = useTheme();
  const [shown, setShown] = useState(PAGES);
  const look = lookOf({ color: t.color, source: t.source || {} }), light = look.backing.light;
  const [cols, rows] = GRIDS[t.grid] || GRIDS['3x3'], per = cols * rows;
  const xs = useMemo(() => trunkCards(d, t), [t, d.cat, d.comps]);
  const total = side(d, t.cards), top = useMemo(() => [...xs].sort((a, b) => (b.v || 0) - (a.v || 0)).slice(0, 3).map(e => e.x), [xs]);
  const two = inner > 700, pageW = two ? Math.floor((inner - 18) / 2) : inner, pad = 8, gap = cols > 3 ? 3 : 6;
  const pocketW = Math.floor((pageW - pad * 2 - gap * (cols - 1)) / cols), pages = Math.ceil(xs.length / per);
  return <>
    <View style={{ alignItems: 'center' }} testID="trunk-open"><TrunkOpen width={Math.min(inner, 340)} cards={top} /></View>
    <View style={{ gap: 3, marginTop: 10 }}>
      <T head size={24}>{t.name}</T>
      <T mute size={13.5}>{`${n(total.n, 'card')} · about ${d.aud(total.value)}`}</T>
      <T mute size={12.5}>{mine ? 'Tap the eye to keep a card off your ship.' : 'Tap the cards you want. Hold one for its prices.'}</T>
    </View>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 18, marginTop: 14 }}>
      {Array.from({ length: Math.min(pages, shown) }, (_, p) => (
        <View key={p} style={{ width: pageW }}>
          <BinderPage num={p + 1} pad={pad} backing={look.backing} title={null}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap, width: cols * pocketW + gap * (cols - 1) }}>
              {Array.from({ length: per }, (__, j) => {
                const e = xs[p * per + j];
                if (!e) return <Sleeve key={j} width={pocketW} empty dim v={j} kind={look.sleeve} light={light}><View style={{ width: pocketW - SLEEVE_X, aspectRatio: 63 / 88 }} /></Sleeve>;
                const { x, v, num } = e, on = picks.has(x.id), after = !mine && keys.has(x.card);
                const go = () => x.card && router.push({ pathname: '/card/[k]', params: { k: x.card } });
                return (
                  <Pressable key={x.id} onPress={() => (mine ? go() : toggle(x))} onLongPress={go} dataSet={{ nozoom: '' }} accessibilityRole="button" accessibilityState={{ selected: on }} testID="trunk-card"
                    accessibilityLabel={`${clean(x.name)}${num ? `, ${num}` : ''}${v == null ? '' : `, ${d.aud(v)}`}${after ? ', on your list' : ''}${on ? ', picked' : ''}`} style={{ width: pocketW }}>
                    <Sleeve width={pocketW} picked={on} sheen v={p * per + j} kind={look.sleeve} light={light} slab={x.cond} badge={after ? { text: 'WANTED', tone: 'sale' } : null}>
                      <CardArt k={x.card} num={num} width={pocketW - SLEEVE_X} qty={Number(x.qty) || 1} noZoom />
                    </Sleeve>
                    {on ? <View pointerEvents="none" style={{ position: 'absolute', top: 12, left: 10, width: 24, height: 24, borderRadius: 12, backgroundColor: c.brand, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="checkmark" size={16} color={c.onBrand} /></View> : null}
                    {mine ? <Pressable onPress={() => hide(x)} hitSlop={6} accessibilityRole="button" accessibilityLabel={`Keep ${clean(x.name)} off your ship`}
                      style={{ position: 'absolute', top: 10, left: 9, width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(10,10,9,0.85)', alignItems: 'center', justifyContent: 'center' }}><Ionicons name="eye-off-outline" size={16} color={c.ink} /></Pressable> : null}
                    <ProofTag proof={proofs[x.id]} need={need.includes(x.id)} mine={mine && !!proofs.ready} name={clean(x.name)} onPress={() => onPhoto(x)} size={mine ? 30 : 26} style={{ position: 'absolute', right: 9, top: Math.round((pocketW - SLEEVE_X) * 88 / 63) - 26 }} />
                    <T w="semi" size={cols > 3 ? 11 : 12.5} numberOfLines={1} style={{ textAlign: 'center', color: light ? 'rgba(40,32,20,0.92)' : c.ink, fontVariant: ['tabular-nums'] }}>{v == null ? 'No price' : d.aud(v)}</T>
                    <T size={10.5} mute numberOfLines={1} style={[{ textAlign: 'center', paddingBottom: 4 }, light ? { color: 'rgba(40,32,20,0.7)' } : null]}>{[x.cond && x.cond !== 'Raw' ? x.cond : null, x.lang && x.lang !== 'EN' ? x.lang : null].filter(Boolean).join(' · ') || num || ' '}</T>
                  </Pressable>
                );
              })}
            </View>
          </BinderPage>
        </View>
      ))}
    </View>
    {pages > shown ? <Button ghost style={{ marginTop: 16 }} onPress={() => setShown(s => s + PAGES)}>{`Turn the page (${pages - shown} more)`}</Button> : null}
  </>;
}

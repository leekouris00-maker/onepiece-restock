// The harbour (28 Dec 2026, testers only): the row of ships at the top of Market › Trades. Yours first, then ships
// holding cards you're after, then your state, then the newest. Nothing shows until the SQL has been run.
import React, { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme } from './theme';
import { CardArt, Note, Skel, T } from './ui';
import { Heading } from './screen';
import { HScroll } from './hscroll';
import { BetaTag } from './beta';
import { placeText } from './traders';
import { SHIPS_SQL, loadHarbour, shipName } from './ships';
import { Figurehead, ShipPicture } from './shipart';

export const openShip = id => router.push({ pathname: '/ship/[id]', params: { id } });
const n = (x, one) => `${x} ${one}${x === 1 ? '' : 's'}`;

function ShipTile({ x, mine, width = 232 }) {
  const c = useTheme(), wanted = x.has_n > 0;
  const line = mine ? (!x.live ? 'In dry dock: only you can see it' : !x.listed ? 'Out of sight: QR only' : `${n(x.count, 'card')} aboard`) : `${n(x.trunks, 'trunk')} · ${n(x.count, 'card')}`;
  return (
    <Pressable onPress={() => openShip(x.id)} accessibilityRole="button" testID={mine ? 'my-ship' : 'ship-tile'}
      accessibilityLabel={`${mine ? 'Your ship, ' : ''}${shipName(x)}. ${line}${wanted ? `. Has ${n(x.has_n, 'card')} you’re after` : ''}${x.figurehead ? `. Figurehead: ${x.figurehead.name}` : ''}`}
      style={({ pressed }) => ({ width, borderRadius: 14, overflow: 'hidden', backgroundColor: c.panel, borderWidth: 1, borderColor: wanted ? c.brand : c.edge, opacity: pressed ? 0.8 : 1 })}>
      <ShipPicture look={x.look} width={width} small />
      {x.figurehead ? <Figurehead card={x.figurehead} width={58} style={{ position: 'absolute', right: 8, top: Math.round(width * 0.75) - 68 }} /> : null}
      {mine ? <View style={{ position: 'absolute', top: 10, left: 10, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, backgroundColor: 'rgba(10,10,9,0.78)' }}><T w="semi" size={11.5}>Yours</T></View> : null}
      <View style={{ padding: 12, gap: 3 }}>
        <T w="semi" size={15} numberOfLines={1}>{shipName(x)}</T>
        <T mute size={12.5} numberOfLines={1}>{line}</T>
        {!mine ? <T mute size={12.5} numberOfLines={1}>{placeText(x) || 'Place not shown'}</T> : null}
        {wanted ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 5 }}>
          <View style={{ flexDirection: 'row' }} dataSet={{ nozoom: '' }}>{(x.has || []).slice(0, 3).map((h, i) => <View key={h.id} style={{ marginLeft: i ? -11 : 0 }}><CardArt k={h.card} width={26} noZoom /></View>)}</View>
          <T w="medium" size={12.5} style={{ color: c.brand, flex: 1 }}>{`${n(x.has_n, 'card')} you’re after`}</T>
        </View> : null}
      </View>
    </Pressable>
  );
}

export function Harbour({ keys, tick, owner }) {
  const c = useTheme();
  const [h, setH] = useState(null), [err, setErr] = useState(null);
  useEffect(() => { let on = true;
    const t = setTimeout(() => loadHarbour(keys).then(x => { if (on) { setH(x || { ships: [] }); setErr(null); } }, e => { if (on) setErr(e); }), keys.length ? 0 : 500);
    return () => { on = false; clearTimeout(t); }; }, [keys.length, tick]);
  if (err) return err.missing ? (owner ? <Note tone="warn" title="Ships need one database step">{`Run ${SHIPS_SQL} in Supabase › SQL Editor. Until then nothing else changes.`}</Note> : null)
    : <Note title="Couldn’t load the harbour">Check your connection, then pull down to try again.</Note>;
  const ships = h?.ships || [];
  return (
    <View testID="harbour" style={{ gap: 12 }}>
      <Heading style={{ marginTop: 6 }} right={<View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>{ships.length ? <T mute size={13}>{n(ships.length, 'ship')}</T> : null}<BetaTag /></View>}>The harbour</Heading>
      {!h ? <View style={{ flexDirection: 'row', gap: 12, overflow: 'hidden' }}><Skel w={232} h={250} r={14} /><Skel w={232} h={250} r={14} /></View> : <>
        <HScroll contentContainerStyle={{ gap: 12, paddingHorizontal: 18 }} style={{ marginHorizontal: -18 }}>
          {h.mine ? <ShipTile x={h.mine} mine /> : <Pressable onPress={() => router.push('/tradeqr')} accessibilityRole="button" testID="build-ship"
            style={({ pressed }) => ({ width: 232, borderRadius: 14, borderWidth: 1, borderColor: c.edge, backgroundColor: pressed ? c.raise : c.soft, padding: 16, justifyContent: 'flex-end', gap: 6, minHeight: 240 })}>
            <Ionicons name="add-circle-outline" size={24} color={c.ink} />
            <T w="semi" size={15}>Launch your ship</T>
            <T mute size={12.5}>Pick the binders you’d trade from. Each one becomes a trunk people can look through.</T></Pressable>}
          {ships.map(x => <ShipTile key={x.id} x={x} />)}
        </HScroll>
        {!ships.length ? <T mute size={13}>No other ships in the harbour yet. One appears when someone puts cards up for trade and lets people find them.</T> : null}
      </>}
    </View>
  );
}

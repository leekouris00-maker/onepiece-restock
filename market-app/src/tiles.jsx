import React, { useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { haptic } from './haptic';
import { useData, clean } from './data';
import { useTheme } from './theme';
import { CardArt, Change, Delta, T } from './ui';
import { OwnedArt } from './slab';
import { nameParts } from './insight';
import { morph } from './morph';
import { ownPrice } from './collectionInsights';
import { cardLink } from './link';

export function setNameOf(d, card, o) {
  if (card?.mine) return card.setName || 'My cards';
  if (card) return d.cat?.byId[card.g]?.name || '';
  return o?.group || '';
}

const openItem = (o, e) => morph(e, () => router.push({ pathname: '/item/[id]', params: { id: o.id } }));
const openCard = (k, e) => morph(e, () => router.push({ pathname: '/card/[k]', params: { k } }));

let closeOpen = null;   // only one row's swipe actions open at a time

// Profit or loss on what you paid for this entry (A$), or null when the price paid isn't known or there's no price for
// this exact copy (ownPrice: a graded card at the raw price would be a made-up profit)
export function plOf(d, o) {
  if (o.paid == null || o.paid === '') return null;
  const q = Number(o.qty) || 1, paid = Number(o.paid) * q;
  const own = o.status === 'sold' ? null : ownPrice(d.ownVal(o));
  if (o.status !== 'sold' && own == null) return null;
  const now = (o.status === 'sold' ? Number(o.soldFor) || 0 : own) * q;
  return { d: now - paid, p: paid ? ((now - paid) / paid) * 100 : null };
}

// in the currency you've chosen (paid prices are kept in A$ and converted)
export function PL({ v, size = 12 }) {
  const c = useTheme(), d = useData();
  if (!v) return null;
  return <Delta pct={v.d} size={size} text={`${d.aud(Math.abs(v.d))}${v.p != null ? ` (${Math.abs(v.p).toFixed(1)}%)` : ''}`} label={`${v.d >= 0 ? 'up' : 'down'} ${d.aud(Math.abs(v.d))}`} />;
}

// One owned item as a quiet list row: picture, name, number and set, value and weekly change.
// swipe: drag left for −1 / +1 / Sold. Long-press opens the item menu. selecting: tap ticks it.
// memo: a long collection doesn't redraw every row when you type in its search box or tick one row
// bg = the surface the row sits on (it must be solid: the swipe buttons hide behind it); line = a hairline under the row,
// for rows listed inside a panel (rows are ruled, not boxed: no filled box inside an outlined one)
export const OwnedRow = React.memo(function OwnedRow({ o, rank, swipe, actions, selecting, selected, onSelect, onLong, showPL, active, bg, line }) {
  const d = useData(), c = useTheme();
  const card = d.card(o.card), q = Number(o.qty) || 1, sold = o.status === 'sold';
  const now = d.unitAt(o, 0), then = d.unitAt(o, 7);
  const [name, ver] = o.kind === 'Sealed' ? [clean(o.name), ''] : nameParts(clean(o.name));
  const sub = [q > 1 ? `×${q}` : null, card?.num || o.num, o.cond && o.cond !== 'Raw' ? o.cond : null, o.lang && o.lang !== 'EN' ? o.lang : null, ver || null].filter(Boolean).join(' · ');
  const tx = useRef(new Animated.Value(0)).current, open = useRef(false);
  const [shown, setShown] = useState(false);          // actions drawn only while swiping / open
  const W = 204;
  const snap = to => {
    open.current = to !== 0;
    Animated.spring(tx, { toValue: to, useNativeDriver: false, bounciness: 0, speed: 20 }).start(({ finished }) => { if (finished && to === 0) setShown(false); });
    if (to !== 0) { if (closeOpen && closeOpen !== close) closeOpen(); closeOpen = close; }
  };
  const close = () => snap(0);
  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponderCapture: (e, g) => !!swipe && !selecting && Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy) * 1.6,
    onMoveShouldSetPanResponder: (e, g) => !!swipe && !selecting && Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy) * 1.6,
    onPanResponderGrant: () => { setShown(true); tx.stopAnimation(); tx.setOffset(open.current ? -W : 0); tx.setValue(0); },
    onPanResponderMove: (e, g) => tx.setValue(Math.min(open.current ? W : 0, Math.max(-W - 40 + (open.current ? W : 0), g.dx))),
    onPanResponderRelease: (e, g) => { tx.flattenOffset(); const pos = (open.current ? -W : 0) + g.dx; if (pos < -W / 3 && g.vx < 0.8) { haptic(); snap(-W); } else snap(0); },
    onPanResponderTerminate: () => { tx.flattenOffset(); snap(open.current ? -W : 0); },
    onPanResponderTerminationRequest: () => false,
  }), [swipe, selecting]);
  const act = f => () => { close(); f(o); };
  const rv = !sold ? d.ownVal(o) : null;
  const right = sold ? <T size={12} mute>Sold</T> : rv && rv.rawFor && !showPL ? <T size={11.5} style={{ color: c.gold }}>{rv.pending ? `raw · ${rv.rawFor} price coming` : `raw · no ${rv.rawFor} sales yet`}</T> : showPL ? (plOf(d, o) ? <PL v={plOf(d, o)} /> : <T size={12} mute>{o.paid == null || o.paid === '' ? 'no price paid' : rv && rv.rawFor ? `no ${rv.rawFor} price yet` : 'no exact price yet'}</T>) : <Change now={now} then={then} aud={d.aud} size={12} pctOnly />;
  return (
    <View nativeID={'own-' + o.id} style={[{ overflow: 'hidden' }, line ? { borderTopWidth: 1, borderTopColor: c.line } : { borderRadius: 8 }]}>
      {swipe && !selecting && shown ? <View style={{ position: 'absolute', top: 0, bottom: 0, right: 0, width: W, flexDirection: 'row' }}>
        <SwipeBtn icon="remove" label={q > 1 ? '−1' : 'Remove'} bg={c.raise} onPress={act(actions.minus)} />
        <SwipeBtn icon="add" label="+1" bg={c.soft} onPress={act(actions.plus)} />
        {!sold ? <SwipeBtn icon="cash-outline" label="Sold" bg={c.accent} fg={c.onAccent} onPress={act(actions.sold)} /> : null}
      </View> : null}
      <Animated.View {...pan.panHandlers} style={{ transform: [{ translateX: tx }], backgroundColor: active ? c.soft : bg || c.bg, paddingHorizontal: active ? 8 : 0, touchAction: 'pan-y' }}>
        <Pressable onPress={e => (open.current ? close() : selecting ? onSelect(o) : openItem(o, e))} onLongPress={onLong ? () => { haptic(); onLong(o); } : undefined} delayLongPress={380} dataSet={onLong ? { nozoom: '' } : undefined}
          accessibilityRole="button" accessibilityLabel={`${clean(o.name)}${selecting ? (selected ? ', selected' : ', not selected') : ''}`}
          accessibilityActions={swipe ? [{ name: 'increment', label: 'Add one' }, { name: 'decrement', label: 'Remove one' }] : undefined}
          onAccessibilityAction={e => (e.nativeEvent.actionName === 'increment' ? actions.plus(o) : actions.minus(o))}
          style={({ pressed }) => ({ flexDirection: 'row', gap: 12, alignItems: 'center', paddingVertical: 9, opacity: pressed ? 0.6 : 1 })}>
          {selecting ? <Ionicons name={selected ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={selected ? c.accent : c.mute} />
            : null}
          <OwnedArt o={o} d={d} card={card} k={o.card} photo={d.ownPhoto(o)} num={card?.num || o.num} width={38} />
          <View style={{ flex: 1, gap: 2 }}>
            <T w="medium" size={15} numberOfLines={1}>{name}</T>
            <T size={12.5} mute numberOfLines={ver ? 2 : 1}>{sub || setNameOf(d, card, o)}</T>
          </View>
          <View style={{ alignItems: 'flex-end', gap: 2 }}>
            <T w="medium" size={15}>{sold ? d.aud((Number(o.soldFor) || 0) * q) : d.aud(now == null ? null : now * q)}</T>
            {right}
          </View>
        </Pressable>
      </Animated.View>
    </View>
  );
});

function SwipeBtn({ icon, label, bg, fg, onPress }) {
  const c = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed }) => ({ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2, backgroundColor: bg, opacity: pressed ? 0.75 : 1 })}>
      <Ionicons name={icon} size={19} color={fg || c.ink} />
      <T w="bold" size={12} style={{ color: fg || c.ink }}>{label}</T>
    </Pressable>
  );
}

// Card-first tile for the grid view
export const OwnedTile = React.memo(function OwnedTile({ o, width, selecting, selected, onSelect, onLong, active }) {
  const d = useData(), c = useTheme();
  const card = d.card(o.card), q = Number(o.qty) || 1, now = d.unitAt(o, 0), then = d.unitAt(o, 7);
  return (
    <Pressable onPress={e => (selecting ? onSelect(o) : openItem(o, e))} onLongPress={onLong ? () => { haptic(); onLong(o); } : undefined} delayLongPress={380} dataSet={onLong ? { nozoom: '' } : undefined}
      nativeID={'own-' + o.id} accessibilityRole="button" style={({ pressed }) => ({ width, gap: 3, transform: [{ scale: pressed ? 0.97 : 1 }] })}>
      <View style={active ? { borderRadius: Math.max(4, width / 20) + 3, borderWidth: 3, borderColor: c.accent, margin: -3 } : null}>
        <OwnedArt o={o} d={d} card={card} k={o.card} photo={d.ownPhoto(o)} num={card?.num || o.num || (o.kind === 'Sealed' ? 'Sealed' : '')} width={width} qty={q} big />
        {selecting ? <View style={{ position: 'absolute', top: 6, left: 6, borderRadius: 8, backgroundColor: 'rgba(10,13,11,0.7)' }}>
          <Ionicons name={selected ? 'checkmark-circle' : 'ellipse-outline'} size={26} color={selected ? c.accent : c.ink} /></View> : null}
      </View>
      <T w="semi" size={13} numberOfLines={1} style={{ marginTop: 6 }}>{clean(o.name)}</T>
      <T w="bold" size={14}>{d.aud(now == null ? null : now * q)}</T>
      {o.status !== 'sold' && d.ownVal(o).rawFor ? <T size={11.5} style={{ color: c.gold }} numberOfLines={1}>{d.ownVal(o).pending ? `raw · ${d.ownVal(o).rawFor} price coming` : `raw · no ${d.ownVal(o).rawFor} sales yet`}</T>
        : <Change now={now} then={then} aud={d.aud} size={11.5} pctOnly />}
    </Pressable>
  );
});

// Carousel tile for any card in the market. No separate spoken name (1 Jan 2027): what's written on a tile or row is
// its name, in the order it's shown, so "tap <what you see>" works with voice control (the same in src/rows.jsx,
// src/setlist.jsx, src/side.jsx, the search chips, Profile rows and Market movers).
export function CardTile({ card, width = 120 }) {
  const d = useData();
  const [name, ver] = card.t === 'sealed' ? [clean(card.n), ''] : nameParts(clean(card.n));
  const mv = d.move(card), now = card.m, then = mv == null ? null : now / (1 + mv / 100);
  return (
    <Pressable accessibilityRole="button" {...cardLink(card.k, e => openCard(card.k, e))} style={({ pressed }) => ({ width, gap: 3, transform: [{ scale: pressed ? 0.97 : 1 }] })}>
      <CardArt k={card.k} photo={d.photoOf(card.k)} num={card.num} width={width} big />
      <T w="semi" size={13} numberOfLines={1} style={{ marginTop: 6 }}>{name}</T>
      <T size={12} mute numberOfLines={1}>{card.jp ? `${card.num} · JP${card.ms === 'en' ? ' · EN guide' : ''}` : ver || card.num}</T>
      <T w="bold" size={14}>{d.money(card.m)}</T>
      <Change now={now} then={then} aud={d.aud} size={11.5} pctOnly />
    </Pressable>
  );
}

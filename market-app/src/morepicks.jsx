// More picks beside Our top pick (12 Dec 2026): the hottest mover (24h / 7d / 30d), the most watched card and the
// most wanted card. Watched = on the most watchlists; wanted = the most buy alerts ("tell me if it drops to A$X"
// or an eBay deal alert), counted across everyone by supabase/2026-12-12b-card-interest.sql (counts only, 2+ people).
// A card that's listed a lot but isn't selling (card_demand.json "dead", from card_signals.py) is never picked.
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { clean, loadJSON, supabase, track, useData } from './data';
import { useTheme } from './theme';
import { CardArt, Chip, Panel, T } from './ui';
import { usePlan } from './earn';
import { goPro, lockedFor, ProTag } from './buy';
import { usePref } from './prefs';

export const PERIODS = [[1, '24h'], [7, '7d'], [30, '30d']];
export const MIN_MOVER_AUD = 10;

// % change of a card's TCGplayer price over `days` (null without history)
export function periodMove(d, card, days) {
  if (!card || card.m == null) return null;
  const then = d.priceAt(card, days);
  return then && then !== card.m ? ((card.m - then) / then) * 100 : then ? 0 : null;
}

let interest = null, interestAt = 0, demand = null;
const subs = new Set();
function loadAll(force) {
  if (!force && interest && Date.now() - interestAt < 10 * 60000) return;
  interestAt = Date.now();
  const tell = () => subs.forEach(f => f({ interest, demand }));
  if (supabase) supabase.rpc('card_interest').then(r => { interest = r.error ? { watched: [], wanted: [], missing: true } : r.data; tell(); }, () => {});
  loadJSON('card_demand.json', true).then(([j]) => { demand = j || { items: {}, dead: [] }; tell(); }).catch(() => {});
}
export function useInterest() {
  const [s, setS] = useState({ interest, demand });
  useEffect(() => { subs.add(setS); loadAll(); return () => subs.delete(setS); }, []);
  const dead = useMemo(() => new Set((s.demand && s.demand.dead) || []), [s.demand]);
  return { ...s, dead };
}

// cards that rose most over the period (worth A$10+, not "listed a lot, not selling")
export function hotMovers(d, days, dead, dir = 1) {
  if (!d.cat) return [];
  return d.cat.list.filter(x => x.t === 'card' && !x.jp && x.m != null && x.m * d.fx >= MIN_MOVER_AUD && !(dead && dead.has(x.k)))
    .map(x => ({ x, mv: periodMove(d, x, days) })).filter(r => r.mv != null && r.mv * dir > 0 && Math.abs(r.mv) <= 400)
    .sort((a, b) => (b.mv - a.mv) * dir);
}

export function MorePicks({ style }) {
  const d = useData(), c = useTheme(), plan = usePlan(d.session), locked = lockedFor(plan);
  const [days, setDays] = usePref('moverDays', 7);
  const { interest: it, demand: dm, dead } = useInterest();
  const hot = useMemo(() => hotMovers(d, days, dead)[0] || null, [d.cat, days, dead]);
  const firstCard = list => (list || []).map(r => ({ r, x: d.card(r.card) })).find(z => z.x && !dead.has(z.x.k)) || null;
  const watched = firstCard(it && it.watched), wanted = firstCard(it && it.wanted);
  const sales = k => { const v = dm && dm.items && dm.items[k]; return v && v[0] != null ? `${v[0]} eBay ${v[0] === 1 ? 'sale' : 'sales'} in 30 days` : null; };
  if (!d.cat) return null;
  const Row = ({ icon, kicker, x, stat, sub, onPress }) => (
    <Pressable onPress={locked ? () => { track('pick_locked'); goPro('pick'); } : onPress} accessibilityRole="button"
      accessibilityLabel={`${kicker}: ${locked || !x ? '' : clean(x.n) + ', '}${stat}`}
      style={({ pressed, hovered }) => ({ flexDirection: 'row', gap: 12, alignItems: 'center', padding: 10, borderRadius: 10, backgroundColor: pressed || hovered ? c.raise : c.soft })}>
      {x && !locked ? <CardArt k={x.k} num={x.num} width={46} noZoom /> : <View style={{ width: 46, height: 64, borderRadius: 6, backgroundColor: c.raise, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={locked ? 'lock-closed' : icon} size={18} color={c.mute} /></View>}
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Ionicons name={icon} size={13} color={c.accent} /><T w="semi" size={12} mute>{kicker.toUpperCase()}</T></View>
        {x ? <T w="semi" size={14} numberOfLines={1}>{locked ? 'Join Pro to see the card' : `${clean(x.n)} · ${x.num || ''}`}</T> : null}
        <T size={13} style={{ color: c.ink }}>{stat}</T>
        {sub && !locked ? <T mute size={12}>{sub}</T> : null}
      </View>
    </Pressable>
  );
  return (
    <Panel title="More picks" right={locked ? <ProTag /> : null} style={style}>
      <View style={{ gap: 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <T w="semi" size={13} mute style={{ flex: 1 }}>Hottest mover</T>
          {PERIODS.map(([v, l]) => <Chip key={v} on={days === v} onPress={() => setDays(v)} style={{ minHeight: 30, paddingHorizontal: 10 }}>{l}</Chip>)}
        </View>
        {hot ? <Row icon="flame-outline" kicker={`Hottest mover · ${PERIODS.find(p => p[0] === days)[1]}`} x={hot.x}
            stat={`▲ ${hot.mv.toFixed(1)}% · now ${d.money(hot.x.m)}`} sub={sales(hot.x.k)}
            onPress={() => router.push({ pathname: '/card/[k]', params: { k: hot.x.k } })} />
          : <T mute size={13}>No card worth A$10+ rose over this period.</T>}
      </View>
      {watched ? <Row icon="star-outline" kicker="Most watched" x={watched.x} stat={`On ${watched.r.n} collectors’ watchlists · ${d.money(watched.x.m)}`} sub={sales(watched.x.k)}
          onPress={() => router.push({ pathname: '/card/[k]', params: { k: watched.x.k } })} />
        : <T mute size={13}>{it && it.missing ? 'Most watched and most wanted switch on with the 12 Dec database update.' : 'Most watched: not enough people watching the same card yet.'}</T>}
      {wanted ? <Row icon="cart-outline" kicker="Most wanted" x={wanted.x}
          stat={`${wanted.r.n} people want it${wanted.r.at ? ` at about A$${Math.round(wanted.r.at)}` : ''} · now ${d.money(wanted.x.m)}`} sub={sales(wanted.x.k)}
          onPress={() => router.push({ pathname: '/card/[k]', params: { k: wanted.x.k } })} />
        : it && !it.missing ? <T mute size={13}>Most wanted: not enough buy alerts on the same card yet.</T> : null}
      <Pressable onPress={() => router.push('/movers')} hitSlop={6} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start' }}>
        <T size={13} w="medium" style={{ color: c.accent }}>All price and meta movers</T><Ionicons name="chevron-forward" size={14} color={c.accent} />
      </Pressable>
      <T mute size={11.5}>Wanted = buy alerts people set (“tell me if it drops to A$X”, eBay deal alerts). Counts only, never who. Cards listed a lot but not selling on eBay are left out.</T>
    </Panel>
  );
}

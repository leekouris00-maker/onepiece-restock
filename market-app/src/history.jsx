// Long price history (back to Feb 2024, weekly then daily) and 90-day signals. Built each morning on
// GitHub by long_history.py into price_history/<set>.json and price_signals.json.
import React, { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { pathOf, stepHeights, useLineMorph } from './linemorph';
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { useData } from './data';
import { CARD, useTheme } from './theme';
import { Chip, Delta, Info, T } from './ui';
import { ChipRow } from './screen';
import { CardRow } from './rows';
import Ionicons from '@expo/vector-icons/Ionicons';
import { usePlan } from './earn';
import { goPro, lockedFor } from './buy';
import { TcgCredit } from './credit';
import { soldGap } from './insight';
import { getFile } from './files';

// day numbers are Python date.toordinal(): 1970-01-01 = 719163
export const ordOf = t => Math.floor(t / 864e5) + 719163;
export const todayOrd = () => ordOf(Date.now());
const dateOf = o => new Date((o - 719163) * 864e5);
const short = o => dateOf(o).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: '2-digit' });

const groups = {};
export function loadGroup(g) {
  if (!groups[g]) groups[g] = getFile(`price_history/${g}.json?h=` + Math.floor(Date.now() / 36e5)).then(r => (r.ok ? r.json() : {})).catch(() => ({}));
  return groups[g];
}

let sigP = null;
export function useSignals() {
  const [s, setS] = useState(null);
  useEffect(() => {
    if (!sigP) sigP = getFile('price_signals.json?h=' + Math.floor(Date.now() / 36e5)).then(r => (r.ok ? r.json() : null)).catch(() => null);
    let alive = true; sigP.then(v => alive && setS(v)); return () => { alive = false; };
  }, []);
  return s;
}

// [hi90, lo90, avg90, ath, athDay, then90] → plain words. null when there's nothing worth saying.
// fmt: the app's own money format, so the range is in the currency the person chose (it was always US$ until 25 Dec 2026)
export function signalOf(sig, m, fmt) {
  if (!sig || m == null) return null;
  const [hi, lo, avg, ath, athDay, then] = sig;
  if (hi > lo * 1.08 && m >= hi * 0.98) return { tone: 'up', text: 'At its 90-day high', sub: `It ranged ${fmt(lo)}–${fmt(hi)} over 90 days` };
  if (hi > lo * 1.08 && m <= lo * 1.02) return { tone: 'down', text: 'At its 90-day low', sub: `It ranged ${fmt(lo)}–${fmt(hi)} over 90 days` };
  if (ath > m * 1.25 && ath >= 2) return { tone: 'down', text: `${Math.round((1 - m / ath) * 100)}% below its highest`, sub: `Peaked at ${fmt(ath)} on ${short(athDay)}` };
  if (then && Math.abs(m / then - 1) >= 0.15) return { tone: m > then ? 'up' : 'down', text: `${m > then ? 'Up' : 'Down'} ${Math.round(Math.abs(m / then - 1) * 100)}% in 90 days`, sub: `From ${fmt(then)}` };
  return null;
}

const RANGES = [[30, '1M'], [90, '3M'], [180, '6M'], [365, '1Y'], [99999, 'All']];

export const FREE_DAYS = 90;   // with Pro on, free accounts see up to 3 months (Pro: everything)

// Card page chart with ranges. Falls back to the 35 days in the catalog until the long history loads.
export function PriceHistory({ card, width }) {
  const d = useData(), c = useTheme(), locked = lockedFor(usePlan(d.session));
  const [long, setLong] = useState(null);
  const [days, setDays] = useState(90);
  useEffect(() => { let a = true; if (!card.mine) loadGroup(card.g).then(m => a && setLong(m[card.k.slice(2)] || [])); return () => { a = false; }; }, [card.k]);
  const today = todayOrd();
  const pts = useMemo(() => {
    const m = new Map();
    for (const [o, p] of long || []) m.set(o, p);
    const base = d.cat?.meta?.updated ? ordOf(new Date(d.cat.meta.updated + 'T12:00:00Z').getTime()) : today;
    for (const [ago, p] of card.h || []) if (!m.has(base - ago)) m.set(base - ago, p);
    if (card.m != null) m.set(base, card.m);
    return [...m.entries()].sort((a, b) => a[0] - b[0]);
  }, [long, card.k, d.cat]);
  if (card.mine) return null;
  const first = pts.length ? pts[0][0] : today;
  const span = Math.min(days, today - first + 1);
  const from = today - span;
  // the price on the first day shown = the last change before it
  const shown = pts.filter(p => p[0] >= from);
  const before = [...pts].reverse().find(p => p[0] < from);
  if (before) shown.unshift([from, before[1]]);
  const avail = RANGES.filter(([n]) => n <= 30 || today - first >= n * 0.6 || n === 99999);
  return (
    <View style={{ marginTop: 14, gap: 8 }}>
      <ChipRow>{avail.map(([n, l]) => (locked && n > FREE_DAYS
        ? <Chip key={n} on={false} onPress={() => goPro('history')} style={{ minHeight: 32 }}>{l} <Ionicons name="lock-closed" size={11} color={c.accent} /></Chip>
        : <Chip key={n} on={days === n} onPress={() => setDays(n)} style={{ minHeight: 32 }}>{l}</Chip>))}</ChipRow>
      <Line pts={shown} from={from} to={today} width={width} fmt={d.whole} />
      <TcgCredit size={12.5} style={{ marginTop: 0 }} extra={`market price${long && long.length ? `, since ${short(first)}` : ', last 35 days (longer history loading…)'}`} />
    </View>
  );
}

function Line({ pts, from, to, width, height = 160, fmt }) {
  const c = useTheme();
  const going = useLineMorph(pts.length < 2 || !width ? null : (() => {
    const v = pts.map(p => p[1]), a = Math.min(...v), b = Math.max(...v), q = (b - a) * 0.12 || b * 0.05 || 1, bot = height - 10;
    return stepHeights(pts.map(([o, p]) => [(o - from) / Math.max(1, to - from), bot - ((bot - 10) * (p - (a - q))) / (b + q - (a - q))]), 120);
  })(), c.accent, `${Math.round(width || 0)}x${height}`);
  if (pts.length < 2 || !width) return <T mute size={13} style={{ paddingVertical: 20 }}>Not enough price history yet.</T>;
  const ys = pts.map(p => p[1]), lo = Math.min(...ys), hi = Math.max(...ys), pad = (hi - lo) * 0.12 || hi * 0.05 || 1;
  const L = 4, R = width - 74, Tp = 10, B = height - 10;
  const X = o => L + ((R - L) * (o - from)) / Math.max(1, to - from), Y = v => B - ((B - Tp) * (v - (lo - pad))) / (hi + pad - (lo - pad));
  let dd = `M${X(pts[0][0])},${Y(pts[0][1])}`;
  for (let i = 1; i < pts.length; i++) dd += `H${X(pts[i][0])}V${Y(pts[i][1])}`;
  dd += `H${X(to)}`;
  const last = pts[pts.length - 1][1], X0 = X(pts[0][0]);
  const line = going ? pathOf(going.hs, X(from), X(to)) : dd, endY = going ? going.hs[going.hs.length - 1] : Y(last);      // bending from one range to the next (src/linemorph.js)
  const hiP = pts.reduce((a, p) => (p[1] > a[1] ? p : a)), loP = pts.reduce((a, p) => (p[1] < a[1] ? p : a));
  return (
    <View style={{ width, height }}>
      <Svg width={width} height={height}>
        <Defs><LinearGradient id="lh" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={c.accent} stopOpacity="0.25" /><Stop offset="1" stopColor={c.accent} stopOpacity="0" /></LinearGradient></Defs>
        <Path d={`${line} V${B} H${going ? X(from) : X0} Z`} fill="url(#lh)" />
        <Path d={line} fill="none" stroke={c.accent} strokeWidth={2.2} />
        <Circle cx={X(to)} cy={endY} r={4.5} fill={c.accent} />
      </Svg>
      <T size={13} w="semi" style={{ position: 'absolute', left: R + 8, top: Math.min(height - 20, Math.max(0, Y(last) - 9)) }}>{fmt(last)}</T>
      {hiP[1] !== last && Y(last) - Y(hiP[1]) > 20 ? <T size={11} mute style={{ position: 'absolute', left: R + 8, top: Math.max(0, Y(hiP[1]) - 7) }}>high {fmt(hiP[1])}</T> : null}
      {loP[1] !== last && Y(loP[1]) - Y(hiP[1]) > 24 && Y(loP[1]) - Y(last) > 20 ? <T size={11} mute style={{ position: 'absolute', left: R + 8, top: Math.min(height - 16, Y(loP[1]) - 7) }}>low {fmt(loP[1])}</T> : null}
    </View>
  );
}

// Straight under the price (30 Dec 2026; the 90-day line used to sit under the chart, two screens down): what the price
// means. What eBay buyers really paid against it, where it sits in its range, and whether more decks are playing it.
// noGap: the page leads with the OneMate price, whose strip already shows eBay and TCGplayer side by side
export function PriceMeaning({ card, cp, own, play, us, noGap }) {
  const d = useData(), c = useTheme(), s = useSignals();
  const sg = s && !card.mine ? signalOf(s.items[card.k.slice(2)], card.m, d.money) : null;
  const gap = noGap ? null : soldGap(card.m, cp);
  const rows = [
    gap ? { icon: 'pricetag-outline', title: `Selling for ${gap.pct}% ${gap.under ? 'less' : 'more'} than the US price`,
      sub: `${d.money(gap.at)} on eBay lately, against ${d.money(card.m)} on TCGplayer.${own ? ' Worth knowing before you sell yours.' : ''}` } : null,
    sg ? { icon: sg.tone === 'up' ? 'trending-up-outline' : 'trending-down-outline', title: us ? `US price: ${sg.text.charAt(0).toLowerCase()}${sg.text.slice(1)}` : sg.text, sub: `${sg.sub}.` } : null,
    play ? { icon: 'layers-outline', title: `In ${play.up ? 'more' : 'fewer'} decks than two weeks ago`, sub: `${play.now}% of decks run it, ${play.up ? 'up' : 'down'} from ${play.was}%.` } : null,
  ].filter(Boolean);
  if (!rows.length) return null;
  return (
    <View testID="price-meaning" style={{ marginTop: 16, gap: 14 }}>
      {rows.map(r => (
        <View key={r.title} style={{ flexDirection: 'row', gap: 12 }}>
          <Ionicons name={r.icon} size={18} color={c.ink} style={{ marginTop: 2 }} />
          <View style={{ flex: 1, gap: 1 }}><T w="semi" size={15}>{r.title}</T><T mute size={13}>{r.sub}</T></View>
        </View>
      ))}
    </View>
  );
}

// Home: cards you own that are at a high (time to sell?) and watched cards at a low (time to buy?)
export function SignalsPanel({ style, max = 6 }) {
  const d = useData(), c = useTheme(), s = useSignals();
  const rows = useMemo(() => {
    if (!s || !d.cat) return [];
    const out = [], seen = new Set();
    for (const o of d.owned) {
      if (o.status === 'sold' || !o.card || !o.card.startsWith('t:') || seen.has(o.card)) continue;
      const card = d.card(o.card); if (!card || card.m == null || card.m * d.fx < 10) continue;
      // 30 Dec 2026: a US price at its high means nothing here when eBay buyers are paying a good deal less for the card
      const v = d.ownVal(o); if (v.was && card.m * d.fx > v.a * 1.25) continue;
      const sg = signalOf(s.items[o.card.slice(2)], card.m, d.money);
      if (sg && sg.tone === 'up') { out.push({ card, sg, why: /high/.test(sg.text) ? 'the top of its range' : '' }); seen.add(o.card); }
    }
    for (const f of d.favs) {
      const card = d.card(f.card); if (!card || card.mine || card.m == null || seen.has(card.k)) continue;
      const sg = signalOf(s.items[card.k.slice(2)], card.m, d.money);
      if (sg && sg.tone === 'down') { out.push({ card, sg, why: 'on your watchlist' }); seen.add(card.k); }
    }
    // your dearest cards first: a high on a A$2,000 card matters more than one on a A$12 card
    return out.sort((a, b) => (b.card.m || 0) - (a.card.m || 0)).slice(0, max);
  }, [s, d.cat, d.owned, d.favs, max]);
  if (!rows.length) return null;
  return (
    <View style={[{ ...CARD, padding: 18, gap: 4, marginTop: 14 }, style]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <T w="semi" size={20} accessibilityRole="header">Worth a look today</T>
        <Info title="Worth a look today">Cards you own at a high, and watched cards at a low. A prompt to look, not advice to buy or sell. Highs and lows are over the last 90 days of TCGplayer prices.</Info>
      </View>
      {rows.map(({ card, sg, why }) => (
        <View key={card.k} style={{ marginHorizontal: -18 }}>
          <CardRow card={card} />
          <Delta pct={sg.tone === 'up' ? 1 : -1} size={12} text={`${sg.text}${why ? ` · ${why}` : ''}`} label={sg.text} style={{ marginTop: -4, marginBottom: 8, paddingLeft: 78, paddingRight: 18 }} />
        </View>
      ))}
    </View>
  );
}

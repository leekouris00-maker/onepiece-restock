// "Last sold on eBay" on a collection item (5 Dec 2026), in the Home value style: the latest eBay sale as the big
// number, how it sits against the 90-day median, a thin line of the sales, then median | sales and the last few sales.
// 12 Dec 2026: "Sold in 90 days" (was "Sales"), and a note when the eBay lookup is more than 2 days old.
// Uses the same eBay sold prices as the card's value (ebay_comps.py): the grade's own lookup for a slab
// ('<card>|PSA 10'), Japanese-only listings for a Japanese copy that's tracked that way, else the card's.
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { gradeKey, useData } from './data';
import { useTheme } from './theme';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { BigMoney, T, ago } from './ui';
import { openBuy } from './earn';
import { useSold } from './soldlazy';

export function compForItem(d, card, cond, lang, lazy) {
  if (!card) return { cp: null, label: '' };
  const g = gradeKey(cond);
  if (g) { const cg = d.comps[card.k + '|' + g]; return { cp: cg && !cg.none && cg.sales && cg.sales.length ? cg : null, label: g }; }
  const cp = lazy || d.comps[card.k];
  if (!cp || cp.none || !cp.sales || !cp.sales.length) return { cp: null, label: '' };
  if (card.x) return { cp, label: card.lang === 'JP' ? 'Japanese' : '' };     // Nike DON!! etc.: each language is its own card
  const w = d.watchOf(card.k), jp = !card.jp && (lang || 'EN') !== 'EN', jpSearch = w?.lang === 'ja';
  if (!card.jp && jp !== jpSearch) return { cp: null, label: '' };      // a Japanese copy never shows English sales, and the other way round
  return { cp, label: card.jp || jp ? 'Japanese' : '' };
}

export function EbaySoldBox({ card, cond, lang }) {
  const d = useData(), c = useTheme();
  const [w, setW] = useState(0);
  const lazy = useSold(card, card ? d.comps[card.k] : null);
  if (!card) return null;
  const { cp, label } = compForItem(d, card, cond, lang, lazy);
  const q = encodeURIComponent(`one piece ${card.num || ''} ${String(card.n || '').replace(/\s*\(.*?\)\s*/g, ' ')}${label && label !== 'Japanese' ? ' ' + label : ''}${label === 'Japanese' ? ' japanese' : ''}`.replace(/\s+/g, ' ').trim());
  const soldUrl = `https://www.ebay.com.au/sch/i.html?_nkw=${q}&LH_Sold=1&LH_Complete=1`;
  const sales = cp ? [...cp.sales].filter(x => x.price != null).sort((a, b) => String(b.sold).localeCompare(String(a.sold))) : [];
  const last = sales[0];
  const diff = last && cp.median ? (last.price - cp.median) / cp.median : null;
  const Link = ({ onPress, children }) => (
    <Pressable onPress={onPress} accessibilityRole="link" hitSlop={6} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>{children}</Pressable>);
  return (
    <View style={{ marginTop: 6 }}>
      <T size={13} mute>{`Last sold on eBay${label ? ' · ' + label : ''}`}</T>
      {last ? <>
        <Pressable onPress={() => last.url && openBuy(last.url, card.k)} accessibilityRole="link" accessibilityLabel={`Last sold for ${d.money(last.price)}, ${ago(last.sold)}`} style={{ marginTop: 4, alignSelf: 'flex-start' }}>
          <BigMoney text={d.money(last.price)} />
        </Pressable>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', gap: 8, marginTop: 6 }}>
          {diff != null && Math.abs(diff) >= 0.005 ? <T mono size={13} style={{ color: diff > 0 ? c.up : c.down }}>{`${diff > 0 ? '▲' : '▼'} ${(Math.abs(diff) * 100).toFixed(1)}% vs median`}</T> : null}
          <T size={13} mute>{[`sold ${ago(last.sold)}`, last.grade && last.grade !== 'Raw' ? last.grade : null, last.offer ? 'best offer' : null].filter(Boolean).join(' · ')}</T>
        </View>
        <View onLayout={e => setW(e.nativeEvent.layout.width)} style={{ marginTop: 16 }}>
          <SalesChart sales={sales} median={cp.median} width={w} fmt={d.money} />
        </View>
        <View style={{ flexDirection: 'row', marginTop: 14, borderTopWidth: 1, borderBottomWidth: 1, borderColor: c.line }}>
          <View style={{ flex: 1, paddingVertical: 11 }}><T size={12} mute>90-day median</T><T w="medium" size={15} style={{ marginTop: 3 }}>{d.money(cp.median)}</T></View>
          <View style={{ flex: 1, paddingVertical: 11, paddingLeft: 14, borderLeftWidth: 1, borderLeftColor: c.line }}>
            <T size={12} mute>Sold in 90 days</T>
            <T w="medium" size={15} style={{ marginTop: 3, color: cp.count >= 10 ? c.up : cp.count >= 3 ? c.ink : '#f2c94c' }}>{`${cp.count} · ${cp.count >= 10 ? 'solid' : cp.count >= 3 ? 'fair' : 'few'}`}</T>
          </View>
        </View>
        {cp.at && Date.now() - Date.parse(cp.at) > 2 * 864e5 ? <T size={12} mute style={{ marginTop: 8 }}>
          {`eBay last checked ${ago(cp.at)}, so newer sales aren't in yet. Cards you own are re-checked every few days.`}</T> : null}
        {sales.slice(1, 5).map((x, i) => (
          <Pressable key={i} onPress={() => x.url && openBuy(x.url, card.k)} accessibilityRole="link"
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44, borderBottomWidth: 1, borderColor: c.line, opacity: pressed ? 0.6 : 1 })}>
            <T size={13.5} mute>{[ago(x.sold), x.grade && x.grade !== 'Raw' ? x.grade : null, x.offer ? 'best offer' : null].filter(Boolean).join(' · ')}</T>
            <T w="medium" mono size={14}>{d.money(x.price)}</T>
          </Pressable>
        ))}
      </> : <T size={14} mute style={{ marginTop: 6 }}>{`No eBay sales for this ${label ? label + ' ' : ''}card yet. Cards you own are looked up automatically each morning.`}</T>}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 20, marginTop: 12 }}>
        <Link onPress={() => openBuy(soldUrl, card.k)}><T w="medium" size={13} mute>See sold on eBay</T><Ionicons name="open-outline" size={13} color={c.mute} /></Link>
        {/* soft: 1 = the card page fades in over this one instead of sliding up as a second sheet (app/_layout.jsx) */}
        <Link onPress={() => router.push({ pathname: '/card/[k]', params: { k: card.k, soft: '1' } })}><T w="medium" size={13} mute>All prices ›</T></Link>
      </View>
    </View>
  );
}

// Each sale since the first one shown as a point on one thin line (green when the latest is at or above the first,
// red below), the median dotted across, the latest sale marked. Like the Home value chart.
function SalesChart({ sales, median, width, fmt, height = 120 }) {
  const c = useTheme();
  const pts = sales.map(x => [Date.parse(String(x.sold) + 'T12:00:00'), x.price]).filter(p => !isNaN(p[0])).sort((a, b) => a[0] - b[0]);
  if (!width || pts.length < 2) return null;
  const now = Date.now(), t0 = Math.min(pts[0][0], now - 7 * 864e5) - 864e5;     // from the first sale (at least a week) to today
  const ys = pts.map(p => p[1]).concat(median != null ? [median] : []), lo = Math.min(...ys), hi = Math.max(...ys), span = hi - lo || hi * 0.1 || 1;
  const Tp = 10, B = height - 10, X = t => 4 + ((width - 8) * (t - t0)) / (now - t0), Y = v => B - ((B - Tp) * (v - lo)) / span;
  let p = `M${X(pts[0][0])},${Y(pts[0][1])}`;
  for (let k = 1; k < pts.length; k++) p += ` L${X(pts[k][0])},${Y(pts[k][1])}`;      // straight between sales: they're days apart, a curve would invent prices
  const last = pts[pts.length - 1], col = last[1] >= pts[0][1] ? c.up : c.down;
  const day = t => new Date(t).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });
  return (
    <View>
      <Svg width={width} height={height}>
        {median != null ? <Line x1={0} y1={Y(median)} x2={width} y2={Y(median)} stroke={c.edge} strokeWidth={1} strokeDasharray="2 4" /> : null}
        <Path d={p} fill="none" stroke={col} strokeWidth={1.75} strokeLinejoin="round" />
        {pts.slice(0, -1).map((q, i) => <Circle key={i} cx={X(q[0])} cy={Y(q[1])} r={2} fill={c.mute} />)}
        <Circle cx={X(last[0])} cy={Y(last[1])} r={3.5} fill={col} />
      </Svg>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
        <T size={11} mute>{day(t0)}</T><T size={11} mute>{`median ${fmt(median)}`}</T><T size={11} mute>Today</T>
      </View>
    </View>
  );
}

// Charts for the Owner dashboard (1 Jan 2027). Small, quiet, and each answers one question:
//   Tile       one number, what it's up or down against, and a thin line of how it got there
//   DayChart   one value per day (or per week on long periods): columns for things counted that day, a line for a level
//   Meters     a few percentages, each with the "5 of 8" it came from
//   SegBar     one whole split into a few named groups
//   RankBars   things ranked against each other, biggest first
//   Status     is it fine? an icon and a word, never a colour alone
//   Numbers    every chart's figures as plain rows, behind a "Show the numbers" link
// Drawing rules (kept the same on every chart so they read as one set): one brass for a single series, thin marks,
// solid hairline grid, columns never wider than 24px with a 4px rounded top, 2px gaps instead of outlines, and text
// always in the text colours, never in a series colour. Touch or hover any chart to read a day.
import React, { useMemo, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme } from './theme';
import { Delta, T } from './ui';
import { compact, spanLabel, ticks } from './ownerglance';

// Colours the charts use. The three hues were checked together for colour-blind separation and contrast on the
// panel colour (#151513); grey is "the rest". Brass is the app's own darker brass (brandLo), so Pro stays brass.
export const VIZ = { series: '#b58a2c', seriesHi: '#e2b23f', track: 'rgba(181,138,44,0.18)', blue: '#338ced', aqua: '#00a888', grey: '#5f5d56', dim: '#45453f', neutral: '#8a877f' };
// text set inside a coloured block: near-black on light fills, near-white on dark ones
const onFill = hex => { const n = parseInt(hex.slice(1), 16), l = (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255; return l > 0.42 ? '#0a0a09' : '#f4f2ed'; };

function useBox() {
  const [w, setW] = useState(0);
  return [w, e => { const v = Math.round(e.nativeEvent.layout.width); if (v && v !== w) setW(v); }];
}

// ---------- one number ----------
// delta: { pct, dir, fromZero } from change(); goodUp: is up the good direction (it is for everything here)
export function Tile({ id, label, value, sub, delta, versus, spark }) {
  const c = useTheme();
  const [w, onLayout] = useBox();
  return (
    <View testID={id} onLayout={onLayout} style={{ flexGrow: 1, flexBasis: 150, minWidth: 0, padding: 14, borderRadius: 12, backgroundColor: c.panel, borderWidth: 1, borderColor: c.hair, gap: 3 }}>
      <T mute size={12}>{label}</T>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', columnGap: 8 }}>
        <T w="bold" size={28} style={{ fontVariant: [] }}>{value}</T>
        {delta && delta.pct != null && delta.dir !== 0 ? <Delta pct={delta.pct} size={12} label={`${delta.dir > 0 ? 'up' : 'down'} ${Math.abs(delta.pct)} percent on ${versus}`} /> : null}
        {delta && delta.fromZero ? <T size={12} w="medium" style={{ color: c.up }}>new</T> : null}
      </View>
      <T mute size={12}>{sub}</T>
      {delta && versus ? <T size={11} style={{ color: c.faint }}>{delta.dir === 0 ? `same as ${versus}` : `vs ${versus}`}</T> : null}
      {spark && spark.length > 1 && w ? <Spark values={spark} width={w - 28} /> : null}
    </View>
  );
}
function Spark({ values, width, height = 26 }) {
  const lo = Math.min(...values), hi = Math.max(...values), span = hi - lo || 1, n = values.length;
  const X = i => 3 + (i / (n - 1)) * (width - 6), Y = v => height - 4 - ((height - 8) * (v - lo)) / span;
  const d = values.map((v, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(' ');
  return (
    <Svg width={width} height={height} style={{ marginTop: 4 }} accessible={false}>
      <Path d={d} fill="none" stroke={VIZ.grey} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
      <Circle cx={X(n - 1)} cy={Y(values[n - 1])} r={3} fill={VIZ.seriesHi} />
    </Svg>
  );
}

// ---------- one value per day ----------
// pts: [{ from, to, v }] oldest first (buckets() in ownerglance.js). kind 'columns' | 'line'. noun: "new accounts".
export function DayChart({ id, pts, kind = 'columns', noun, one, height = 150, fmt = compact }) {
  const c = useTheme();
  const [w, onLayout] = useBox();
  const [sel, setSel] = useState(null);
  const n = pts.length, max = Math.max(0, ...pts.map(p => p.v));
  const tk = useMemo(() => ticks(max), [max]);
  const GUT = 30, TOP = 8, AX = 20, plotW = Math.max(0, w - GUT), B = height - AX;
  const band = n ? plotW / n : 0;
  const X = i => GUT + (kind === 'line' ? (n > 1 ? (i / (n - 1)) * (plotW - 8) + 4 : plotW / 2) : band * (i + 0.5));
  const Y = v => B - ((B - TOP) * v) / (tk.top || 1);
  const pick = x => { if (!n || !plotW) return; const i = kind === 'line' ? Math.round(((x - GUT - 4) / Math.max(1, plotW - 8)) * (n - 1)) : Math.floor((x - GUT) / band); setSel(Math.max(0, Math.min(n - 1, i))); };
  const total = pts.reduce((a, p) => a + p.v, 0), peak = pts.reduce((a, p) => (p.v > a.v ? p : a), pts[0] || { v: 0 });
  const word = v => `${fmt(v)} ${v === 1 && one ? one : noun}`;
  const say = !n ? `No ${noun} recorded` : kind === 'line' ? `${noun}: latest ${fmt(pts[n - 1].v)}, most ${fmt(peak.v)} on ${spanLabel(peak)}` : `${noun}: ${fmt(total)} in all, most ${fmt(peak.v)} on ${spanLabel(peak)}`;
  const web = Platform.OS === 'web' ? { onMouseMove: e => pick(e.nativeEvent.clientX - e.currentTarget.getBoundingClientRect().left), onMouseLeave: () => setSel(null) } : null;
  const bw = Math.max(1, Math.min(24, band - 2));
  const col = (i, v) => { const x = X(i) - bw / 2, y = Y(v), h = B - y, r = Math.min(4, bw / 2, h); return `M${x},${B} V${y + r} Q${x},${y} ${x + r},${y} H${x + bw - r} Q${x + bw},${y} ${x + bw},${y + r} V${B} Z`; };
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(p.v).toFixed(1)}`).join(' ');
  const xt = n <= 1 ? [0] : n < 5 ? [0, n - 1] : [0, Math.round((n - 1) / 2), n - 1];
  const tipW = 150, sx = sel == null ? 0 : X(sel), tipX = Math.min(Math.max(GUT, w - tipW), Math.max(GUT, sx - tipW / 2));
  const sy = sel == null ? 0 : Y(pts[sel].v), tipY = sy - 52 < 0 ? Math.min(B - 44, sy + 10) : sy - 52;
  return (
    <View testID={id} onLayout={onLayout} style={{ height }} accessibilityRole="image" accessibilityLabel={say}>
      {w ? <View style={{ width: w, height }} onStartShouldSetResponder={() => true} onMoveShouldSetResponder={() => true} onResponderTerminationRequest={() => false}
        onResponderGrant={e => pick(e.nativeEvent.locationX)} onResponderMove={e => pick(e.nativeEvent.locationX)} {...web}>
        <Svg width={w} height={height}>
          {tk.values.map(v => <Line key={v} x1={GUT} x2={w} y1={Y(v)} y2={Y(v)} stroke={v === 0 ? c.edge : c.line} strokeWidth={1} />)}
          {kind === 'line' && n > 1 ? <>
            {sel != null ? <Line x1={sx} x2={sx} y1={TOP} y2={B} stroke={c.edge} strokeWidth={1} /> : null}
            <Path d={`${line} L${X(n - 1)},${B} L${X(0)},${B} Z`} fill={VIZ.series} fillOpacity={0.1} stroke="none" />
            <Path d={line} fill="none" stroke={VIZ.series} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            <Circle cx={X(sel == null ? n - 1 : sel)} cy={Y(pts[sel == null ? n - 1 : sel].v)} r={5} fill={VIZ.seriesHi} stroke={c.panel} strokeWidth={2} />
          </> : null}
          {kind === 'line' && n === 1 ? <Circle cx={X(0)} cy={Y(pts[0].v)} r={5} fill={VIZ.seriesHi} stroke={c.panel} strokeWidth={2} /> : null}
          {kind === 'columns' ? pts.map((p, i) => (p.v > 0 ? <Path key={i} d={col(i, p.v)} fill={sel === i ? VIZ.seriesHi : VIZ.series} /> : null)) : null}
          {kind === 'columns' && sel != null && pts[sel].v === 0 ? <Rect x={X(sel) - bw / 2} y={B - 2} width={bw} height={2} fill={c.strong} /> : null}
        </Svg>
        {tk.values.map(v => <T key={v} size={11} mute style={{ position: 'absolute', left: 0, width: GUT - 6, textAlign: 'right', top: Y(v) - 7 }}>{fmt(v)}</T>)}
        {xt.map((i, j) => <T key={i} size={11} mute numberOfLines={1}
          style={[{ position: 'absolute', top: B + 5 }, j === 0 ? { left: GUT } : j === xt.length - 1 ? { right: 0 } : { left: GUT + plotW / 2 - 40, width: 80, textAlign: 'center' }]}>{pts[i].to === pts[i].from ? spanLabel(pts[i]) : spanLabel({ from: pts[i].to, to: pts[i].to })}</T>)}
        {sel != null ? <View pointerEvents="none" testID={id ? `${id}-tip` : undefined} style={{ position: 'absolute', left: tipX, top: tipY, width: tipW, backgroundColor: c.raise, borderWidth: 1, borderColor: c.edge, borderRadius: 8, paddingVertical: 6, paddingHorizontal: 10 }}>
          <T w="semi" size={13}>{word(pts[sel].v)}</T>
          <T size={11} mute style={{ marginTop: 1 }}>{spanLabel(pts[sel])}</T>
        </View> : null}
      </View> : null}
    </View>
  );
}

// ---------- a few percentages, each out of its own group ----------
// rows: [{ key, label, pct (0-100 or null), of: "5 of 8 people", none: words for when there is no group yet }]
export function Meters({ rows }) {
  const c = useTheme();
  return (
    <View style={{ gap: 12 }}>
      {rows.map(r => (
        <View key={r.key} testID={`meter-${r.key}`} style={{ gap: 5 }} accessibilityLabel={`${r.label}: ${r.pct == null ? r.none : `${r.pct} percent, ${r.of}`}`}>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 10 }}>
            <T size={13} style={{ flex: 1 }}>{r.label}</T>
            <T mute size={12}>{r.pct == null ? r.none : r.of}</T>
            <T w="semi" size={15} style={{ minWidth: 44, textAlign: 'right' }}>{r.pct == null ? '–' : `${r.pct}%`}</T>
          </View>
          <View style={{ height: 8, borderRadius: 4, backgroundColor: r.pct == null ? c.soft : VIZ.track, overflow: 'hidden' }}>
            {r.pct ? <View style={{ width: `${Math.max(2, Math.min(100, r.pct))}%`, height: 8, borderRadius: 4, backgroundColor: VIZ.series }} /> : null}
          </View>
        </View>
      ))}
    </View>
  );
}

// ---------- one whole, split into named groups ----------
// parts: [{ key, label, n, pct, color }]; a part at zero draws nothing but stays in the list underneath.
// unit: ['account', 'accounts']. The blocks print the share; the list prints the count, so no number is said twice.
export function SegBar({ id, parts, unit = ['', ''] }) {
  const c = useTheme();
  const [w, onLayout] = useBox();
  const shown = parts.filter(p => p.n > 0), total = shown.reduce((a, p) => a + p.n, 0);
  const GAP = 2, free = Math.max(0, w - GAP * (shown.length - 1));
  const say = parts.map(p => `${p.label} ${p.n}`).join(', ');
  return (
    <View testID={id} style={{ gap: 10 }}>
      <View onLayout={onLayout} style={{ height: 28, flexDirection: 'row', gap: GAP }} accessibilityRole="image" accessibilityLabel={say}>
        {w && total ? shown.map(p => {
          const pw = (p.n / total) * free, txt = `${Math.round(p.pct)}%`, fits = pw >= txt.length * 7.5 + 14;
          return <View key={p.key} style={{ width: pw, height: 28, borderRadius: 4, backgroundColor: p.color, justifyContent: 'center', paddingLeft: 7 }}>
            {fits ? <T size={12} w="medium" style={{ color: onFill(p.color) }}>{txt}</T> : null}</View>;
        }) : <View style={{ flex: 1, height: 28, borderRadius: 4, backgroundColor: c.soft }} />}
      </View>
      <View style={{ gap: 6 }}>
        {parts.map(p => (
          <View key={p.key} testID={id ? `${id}-${p.key}` : undefined} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={{ width: 10, height: 10, borderRadius: 2, backgroundColor: p.color }} />
            <T size={13} style={{ flex: 1 }}>{p.label}</T>
            <T size={13} w="medium">{`${p.n.toLocaleString('en-AU')}${unit[0] ? ` ${p.n === 1 ? unit[0] : unit[1]}` : ''}`}</T>
          </View>
        ))}
      </View>
    </View>
  );
}

// ---------- ranked against each other ----------
// rows: [{ key, label, n, value (text at the end), sub }]; one colour, the longest bar is the biggest n
export function RankBars({ id, rows }) {
  const max = Math.max(1, ...rows.map(r => r.n));
  return (
    <View testID={id} style={{ gap: 10 }}>
      {rows.map(r => (
        <View key={r.key} testID={id ? `${id}-${r.key}` : undefined} style={{ gap: 4 }} accessibilityLabel={`${r.label}: ${r.value}`}>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 10 }}>
            <T size={13} style={{ flex: 1 }} numberOfLines={1}>{r.label}</T>
            {r.sub ? <T mute size={12}>{r.sub}</T> : null}
            <T w="medium" size={13}>{r.value}</T>
          </View>
          <View style={{ height: 8, flexDirection: 'row' }}>
            <View style={{ width: `${Math.max(r.n ? 1.5 : 0, (r.n / max) * 100)}%`, height: 8, borderTopRightRadius: 4, borderBottomRightRadius: 4, backgroundColor: VIZ.series }} />
          </View>
        </View>
      ))}
    </View>
  );
}

// ---------- is it fine? ----------
const STATE = { good: ['checkmark-circle', 'up', 'Fine'], warn: ['alert-circle', 'gold', 'Look at this'], bad: ['close-circle', 'down', 'Problem'], none: ['remove-circle-outline', 'faint', 'Nothing recorded'] };
export function Status({ rows }) {
  const c = useTheme();
  return (
    <View style={{ gap: 12 }}>
      {rows.map(r => {
        const [icon, tone, word] = STATE[r.state] || STATE.none;
        return (
          <View key={r.key} testID={`health-${r.key}`} style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }} accessibilityLabel={`${r.label}: ${r.value}. ${word}. ${r.note}`}>
            <Ionicons name={icon} size={18} color={c[tone]} style={{ marginTop: 1 }} />
            <View style={{ flex: 1, gap: 2 }}>
              <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 10 }}>
                <T size={13} style={{ flex: 1 }}>{r.label}</T><T w="semi" size={15}>{r.value}</T>
              </View>
              {r.meter != null ? <View style={{ height: 6, borderRadius: 3, backgroundColor: VIZ.track, overflow: 'hidden', marginVertical: 2 }}><View style={{ width: `${Math.min(100, Math.max(2, r.meter * 100))}%`, height: 6, borderRadius: 3, backgroundColor: r.state === 'bad' ? c.down : r.state === 'warn' ? c.gold : VIZ.series }} /></View> : null}
              <T mute size={12}>{`${word}. ${r.note}`}</T>
            </View>
          </View>
        );
      })}
    </View>
  );
}

// ---------- the figures behind a chart, as plain rows ----------
export function Numbers({ id, head, rows }) {
  const c = useTheme();
  const [open, setOpen] = useState(false);
  if (!rows || !rows.length) return null;
  return (
    <View style={{ gap: 6 }}>
      <Pressable testID={id} onPress={() => setOpen(v => !v)} hitSlop={8} accessibilityRole="button" aria-expanded={open} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', minHeight: 28 }}>
        <T size={12} w="medium" mute>{open ? 'Hide the numbers' : 'Show the numbers'}</T><Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={13} color={c.mute} />
      </Pressable>
      {open ? <View>
        <View style={{ flexDirection: 'row', paddingVertical: 4 }}>{head.map((h, i) => <T key={i} mute size={11} style={{ flex: 1, textAlign: i ? 'right' : 'left' }}>{h}</T>)}</View>
        {rows.map((r, j) => <View key={j} style={{ flexDirection: 'row', paddingVertical: 4, borderTopWidth: 1, borderTopColor: c.line }}>{r.map((v, i) => <T key={i} size={12} style={{ flex: 1, textAlign: i ? 'right' : 'left' }}>{v}</T>)}</View>)}
      </View> : null}
    </View>
  );
}

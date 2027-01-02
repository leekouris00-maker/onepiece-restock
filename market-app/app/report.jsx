// Weekly collection report (8 Dec 2026, Pro). What your collection did over the last 7 days: value and change,
// a 30-day chart, biggest risers and fallers, new highest prices this week, and cards near their highest price.
// The Monday phone notification (push_alerts.py weekly_reports) opens this page. Pro off = everyone sees it all;
// with Pro on, free accounts see the total and the top riser, the rest is locked.
import React, { useMemo } from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import { nameParts } from '../src/insight';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { clean, useData, useTrack } from '../src/data';
import { useTheme } from '../src/theme';
import { Button, CardArt, Empty, GlowChart, Loading, Note, Panel, T } from '../src/ui';
import { Screen } from '../src/screen';
import { usePlan } from '../src/earn';
import { ProNote, goPro, lockedFor } from '../src/buy';
import { todayOrd, useSignals } from '../src/history';

const MIN_AUD = 10;          // "near its highest" and "new high" only for items worth this much each
const NEAR_HIGH = 0.95;      // within 5% of the highest price ever recorded
const q = o => Number(o.qty) || 1;
const range = () => {
  const a = new Date(), b = new Date(); b.setDate(b.getDate() - 7);
  const f = x => x.toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });
  return `${f(b)} – ${f(a)}`;
};

export function weekOf(d, sig) {
  const live = d.owned.filter(o => o.status !== 'sold');
  const rows = live.map(o => {
    const now = d.unitAt(o, 0), then = d.unitAt(o, 7);
    return now == null ? null : { o, now: now * q(o), then: (then ?? now) * q(o), unit: now, d: ((then ?? now) == null ? 0 : (now - then) * q(o)) };
  }).filter(Boolean);
  const total = rows.reduce((n, x) => n + x.now, 0), before = rows.reduce((n, x) => n + x.then, 0);
  const pct = x => (x.then ? (x.now - x.then) / x.then : 0);
  const up = rows.filter(x => x.d > 0.005).sort((a, b) => b.d - a.d).slice(0, 5);
  const down = rows.filter(x => x.d < -0.005).sort((a, b) => a.d - b.d).slice(0, 5);
  // highest price ever (TCGplayer, price_signals.json): [hi90, lo90, avg90, ath, athDay, then90]
  const today = todayOrd(), seen = new Set(), highs = [], near = [];
  for (const x of rows) {
    const k = x.o.card || '';
    if (!k.startsWith('t:') || seen.has(k) || x.unit < MIN_AUD || !/^(TCGplayer|eBay recent sales$|OneMate)/.test(d.ownVal(x.o).src)) continue;
    seen.add(k);
    const s = sig?.items?.[k.slice(2)], m = d.card(k)?.m;
    if (!s || m == null) continue;
    const [, , , ath, athDay] = s;
    if (athDay >= today - 7 && m >= ath * 0.999) highs.push(x);
    else if (m >= ath * NEAR_HIGH) near.push({ ...x, off: 1 - m / ath });
  }
  return { rows, total, before, change: total - before, pct: before ? (total - before) / before : 0, up, down, highs, near: near.sort((a, b) => a.off - b.off).slice(0, 5), nearAll: near, pctOf: pct };
}

export default function Report() {
  useTrack('report');
  const d = useData(), c = useTheme(), { width } = useWindowDimensions(), sig = useSignals();
  const locked = lockedFor(usePlan(d.session));
  const w = useMemo(() => weekOf(d, sig), [d.owned, d.cat, d.comps, sig]);
  const chart = useMemo(() => (d.cat ? d.series(30) : []), [d.owned, d.cat, d.comps]);
  if (!d.session) return <Screen><Empty>Sign in and add cards to your collection to get a weekly report.</Empty></Screen>;
  if (!d.cat) return <Screen><Loading rows={5} label="Loading prices…" /></Screen>;
  if (!w.rows.length) return <Screen><Empty>Add cards to your collection and your weekly report shows up here.</Empty></Screen>;

  const sign = v => (v >= 0 ? '+' : '−') + d.aud(Math.abs(v));
  const tone = v => (v >= 0 ? c.up : c.down);
  const pctTxt = v => `${v >= 0 ? '+' : '−'}${Math.abs(v * 100).toFixed(1)}%`;

  return (
    <Screen max={900}>
      <T mute size={13}>{range()}</T>
      <View style={{ marginTop: 4, gap: 2 }}>
        <T mute size={13}>Your collection is worth</T>
        <T head size={34} style={{ letterSpacing: -1 }}>{d.aud(w.total)}</T>
        <T w="semi" size={15} style={{ color: tone(w.change) }}>{`${sign(w.change)} (${pctTxt(w.pct)}) this week`}</T>
      </View>
      {chart.length > 1 ? <View style={{ marginTop: 12 }}><GlowChart values={chart} width={Math.min(width, 900) - 36} height={110} fmt={v => d.aud(v)} /></View> : null}

      <List title="Biggest risers" rows={locked ? w.up.slice(0, 1) : w.up} d={d} right={x => <T w="bold" size={14} style={{ color: c.up }}>{sign(x.d)}</T>}
        sub={x => `${pctTxt(w.pctOf(x))} · worth ${d.aud(x.now)}`} />

      {locked ? <View style={{ marginTop: 14, gap: 10 }}>
        {/* what's in this week's report for them, counted, not a list of features (30 Dec 2026) */}
        <ProNote>{(() => { const n = w.highs.length + w.nearAll.length, bits = [n ? `${n} of your cards at or near ${n === 1 ? 'its' : 'their'} highest price ever` : null, w.down.length ? `your ${w.down.length} biggest fall${w.down.length === 1 ? '' : 's'}` : null].filter(Boolean); return bits.length ? `Also in this week’s report: ${bits.join(', and ')}.` : 'The full report is part of Pro: every riser and faller, new highs and the cards near their highest price.'; })()}</ProNote>
        <Button icon="sparkles-outline" onPress={() => goPro('report')}>See Pro</Button>
      </View> : <>
        <List title="Biggest fallers" rows={w.down} d={d} right={x => <T w="bold" size={14} style={{ color: c.down }}>{sign(x.d)}</T>}
          sub={x => `${pctTxt(w.pctOf(x))} · worth ${d.aud(x.now)}`} />
        <List title="New highest price this week" rows={w.highs} d={d} icon="trophy-outline"
          sub={x => `${d.aud(x.unit)} each · the most it has ever been`} />
        <List title="Near their highest price" rows={w.near} d={d} icon="flag-outline"
          sub={x => `${d.aud(x.unit)} each · ${Math.round(x.off * 100) ? `${Math.round(x.off * 100)}% under its highest` : 'at its highest'}`} />
        {w.highs.length || w.near.length ? <T mute size={11.5} style={{ marginTop: 8 }}>Cards at or near their highest price can be a good time to think about selling. Not financial advice.</T> : null}
        {!w.up.length && !w.down.length ? <Note style={{ marginTop: 14 }} title="A quiet week">Nothing in your collection changed price this week.</Note> : null}
      </>}
      <Button ghost icon="share-outline" onPress={() => router.push('/poster')} style={{ marginTop: 16 }}>Share your wanted poster</Button>
      <T mute size={12} style={{ marginTop: 14 }}>A new report arrives every Monday morning if phone notifications are on.</T>
    </Screen>
  );
}

function List({ title, rows, d, sub, right, icon }) {
  const c = useTheme();
  if (!rows.length) return null;
  return (
    <Panel title={title} style={{ marginTop: 14, gap: 2 }}>
      {rows.map(x => (
        <Pressable key={x.o.id} onPress={() => router.push({ pathname: '/item/[id]', params: { id: x.o.id } })} accessibilityRole="button"
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 7, opacity: pressed ? 0.6 : 1 })}>
          <CardArt k={x.o.card} photo={d.ownPhoto(x.o)} num={d.card(x.o.card)?.num || x.o.num} width={30} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <T w="semi" size={14} numberOfLines={1}>{nameParts(clean(x.o.name || d.card(x.o.card)?.n || ''))[0]}{q(x.o) > 1 ? ` ×${x.o.qty}` : ''}</T>
            <T mute size={12} numberOfLines={2}>{[sub(x), nameParts(clean(x.o.name || ''))[1]].filter(Boolean).join(' · ')}</T>
          </View>
          {right ? right(x) : icon ? <Ionicons name={icon} size={16} color={c.gold} /> : null}
          <Ionicons name="chevron-forward" size={14} color={c.mute} />
        </Pressable>
      ))}
    </Panel>
  );
}

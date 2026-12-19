// Profit & loss: what you bought and sold for. Made (sold: received − paid) + on paper (still owned:
// worth now − paid) = overall. Month bars of made profit, best and worst sales, biggest paper gains and losses.
// Items with no price paid are left out of the sums (and counted, so you can add what you paid).
import { insights, periodStart, resale } from '../src/collectionInsights';
import React, { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { clean, today, useData, useTrack } from '../src/data';
import { useTheme } from '../src/theme';
import { Button, CardArt, Chip, Empty, Field, Note, Panel, T } from '../src/ui';
import { ChipRow, Screen } from '../src/screen';

const PERIODS = [['30', 'Last 30 days'], ['fy', 'This financial year'], ['all', 'All time']];
export default function PnL() {
  useTrack('pnl');
  const d = useData(), c = useTheme();
  const [period, setPeriod] = useState('all');
  const day = today(), from = periodStart(day, period);
  const r = useMemo(() => insights(d, day, from), [d, day, from]);
  const [month, setMonth] = useState('');
  const selected = r.months.find(m => m.key === month && m.n) || r.months.filter(m => m.n).pop();

  if (!d.session) return <Screen><Empty>Sign in and add what you paid for your cards to see your profit and loss.</Empty></Screen>;
  const sign = v => (v >= 0 ? '+' : '-') + d.aud(Math.abs(v));
  const tone = v => (v >= 0 ? c.up : c.down);
  const pct = (v, base) => (base ? ` (${v >= 0 ? '+' : '-'}${Math.abs((v / base) * 100).toFixed(0)}%)` : '');
  const maxBar = Math.max(1, ...r.months.map(m => Math.abs(m.v)));

  return (
    <Screen max={900}>
      <ChipRow>{PERIODS.map(([v, l]) => <Chip key={v} on={period === v} onPress={() => setPeriod(v)}>{l}</Chip>)}</ChipRow>

      <View style={{ marginTop: 16, gap: 2 }}>
        <T mute size={13}>{from ? 'Sales profit in period' : 'Combined profit on priced entries'}</T>
        <T head size={34} style={{ color: (from ? r.nSales : r.nSales || r.held.length) ? tone(from ? r.made : r.total) : c.mute, letterSpacing: -1 }}>{from ? (r.nSales ? sign(r.made) : '–') : (r.nSales || r.held.length ? sign(r.total) : '–')}</T>
        <T mute size={12.5}>{from ? 'Only dated sales with both prices are included.' : 'Sales profit plus gains and losses on current holdings with both prices.'}</T>
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 14 }}>
        <Box label="Made from sales" value={r.nSales ? sign(r.made) : '–'} sub={r.nSales ? `${r.nSales} ${r.nSales === 1 ? 'sale' : 'sales'} · ${d.aud(r.got)} in${pct(r.made, r.madePaid)}` : 'No complete sales'} tone={r.nSales ? tone(r.made) : null} />
        <Box label="On paper (still own)" value={r.held.length ? sign(r.paper) : '–'} sub={r.held.length ? `paid ${d.aud(r.heldPaid)} · worth ${d.aud(r.worth)}${pct(r.paper, r.heldPaid)}` : 'Needs both cost and value'} tone={r.held.length ? tone(r.paper) : null} />
      </View>
      {period !== 'all' ? <T mute size={11.5} style={{ marginTop: 6 }}>On paper always covers current holdings.</T> : null}

      <Portfolio r={r} d={d} />
      {r.undated ? <Note style={{ marginTop: 12 }}>{`${r.undated} ${r.undated === 1 ? 'sale without a recorded date appears' : 'sales without a recorded date appear'} only in All time. See Sales report for the undated list.`}</Note> : null}
      {r.dated ? <Panel title="Sales profit by month · up to 12 months" style={{ marginTop: 16 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', height: 120, gap: 4 }}>
          {r.months.map(m => (
            <View key={m.key} style={{ flex: 1, height: 120, alignItems: 'center' }} accessibilityLabel={`${m.label}: ${sign(m.v)}`}>
              <View style={{ flex: 1, width: '70%', justifyContent: 'flex-end' }}>{m.v > 0 ? <View style={{ height: `${(m.v / maxBar) * 100}%`, backgroundColor: c.up, borderRadius: 3 }} /> : null}</View>
              <View style={{ height: 1, width: '100%', backgroundColor: c.edge }} />
              <View style={{ flex: 1, width: '70%' }}>{m.v < 0 ? <View style={{ height: `${(-m.v / maxBar) * 100}%`, backgroundColor: c.down, borderRadius: 3 }} /> : null}</View>
            </View>
          ))}
        </View>
        <View style={{ flexDirection: 'row', gap: 4 }}>{r.months.map(m => <T key={m.key} mute size={10} style={{ flex: 1, textAlign: 'center' }}>{m.label}</T>)}</View>
        <ChipRow>{r.months.filter(m => m.n).map(m => <Chip key={m.key} on={m === selected} onPress={() => setMonth(m.key)}>{m.key}</Chip>)}</ChipRow>
        <T w="bold">{selected.key} · {selected.n} complete {selected.n === 1 ? 'entry' : 'entries'} · {sign(selected.v)}</T>
        <T mute size={12}>Received {d.aud(selected.got)} · paid {d.aud(selected.paid)} · within selected dates</T>
      </Panel> : null}

      <List title="Best sales" rows={r.best} d={d} sign={sign} tone={tone} sub={x => `paid ${d.aud(x.paid)} · sold ${d.aud(x.got)}`} />
      <List title="Sold at a loss" rows={r.worst} d={d} sign={sign} tone={tone} sub={x => `paid ${d.aud(x.paid)} · sold ${d.aud(x.got)}`} />
      <List title="Biggest gains you still hold" rows={r.up} d={d} sign={sign} tone={tone} sub={x => `paid ${d.aud(x.paid)} · worth ${d.aud(x.now)}`} />
      <List title="Down on what you paid" rows={r.down} d={d} sign={sign} tone={tone} sub={x => `paid ${d.aud(x.paid)} · worth ${d.aud(x.now)}`} />

      <Button ghost icon="receipt-outline" onPress={() => router.push('/sales')} style={{ marginTop: 16 }}>Sales report and CSV export</Button>
      <T mute size={11.5} style={{ marginTop: 12 }}>Uses the prices you entered. Fees and postage aren’t taken off unless you included them in what you paid or sold for. Not tax or financial advice.</T>
    </Screen>
  );
}

function Box({ label, value, sub, tone }) {
  const c = useTheme();
  return (
    <View style={{ flexGrow: 1, flexBasis: 150, borderRadius: 12, padding: 14, borderWidth: 1, borderColor: c.line, gap: 3 }}>
      <T size={12.5} mute>{label}</T>
      <T w="bold" size={20} style={tone ? { color: tone } : null}>{value}</T>
      {sub ? <T size={11.5} mute>{sub}</T> : null}
    </View>
  );
}

function List({ title, rows, d, sign, tone, sub }) {
  const c = useTheme();
  if (!rows.length) return null;
  return (
    <Panel title={title} style={{ marginTop: 14, gap: 2 }}>
      {rows.map(x => (
        <Pressable key={x.o.id} onPress={() => router.push({ pathname: '/item/[id]', params: { id: x.o.id } })} accessibilityRole="button"
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 7, opacity: pressed ? 0.6 : 1 })}>
          <CardArt k={x.o.card} photo={d.ownPhoto(x.o)} num={d.card(x.o.card)?.num || x.o.num} width={30} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <T w="semi" size={14} numberOfLines={1}>{clean(x.o.name)}{(Number(x.o.qty) || 1) > 1 ? ` ×${x.o.qty}` : ''}</T>
            <T mute size={12} numberOfLines={1}>{sub(x)}</T>
          </View>
          <T w="bold" size={14} style={{ color: tone(x.d) }}>{sign(x.d)}</T>
          <Ionicons name="chevron-forward" size={14} color={c.mute} />
        </Pressable>
      ))}
    </Panel>
  );
}

function Portfolio({ r, d }) {
  const [fee, setFee] = useState('');
  const [post, setPost] = useState('');
  const [tab, setTab] = useState('Prices');
  const [limit, setLimit] = useState(5);
  const net = resale(r.value, fee.trim().replace(',', '.'), post.trim().replace(',', '.'));
  const history = r.history;
  const open = o => router.push({ pathname: '/item/[id]', params: { id: o.id } });
  const rows = tab === 'Review' ? r.review : r.duplicates;
  return (
    <Panel title="Collection today" style={{ marginTop: 16 }}>
      <T head size={24}>{d.aud(r.value)}</T>
      <T mute size={13}>{r.priced} of {r.copies} copies priced · {r.manual} manually valued. Excludes raw fallback prices for graded cards and English guide prices for Japanese cards.</T>
      <ChipRow>{['Prices', 'Resale', 'Duplicates', 'Review'].map(t =>
        <Chip key={t} on={tab === t} onPress={() => { setTab(t); setLimit(5); }}>{t === 'Review' ? t + ' (' + r.review.length + ')' : t}</Chip>
      )}</ChipRow>
      {tab === 'Prices' ? <>
        {r.sets.length ? <T w="bold">Top sets by priced value</T> : null}
        {r.sets.slice(0, 5).map(g => <T key={String(g.key)} size={13}>{g.name} · {d.aud(g.value)}{r.value ? ' · ' + Math.round(100 * g.value / r.value) + '%' : ''}</T>)}
        <T w="bold">30-day price movement · {r.tracked} copies</T>
        {history.length ? <>
          <T>{d.aud(history[0])} → {d.aud(history[30])} ({((history[30] / history[0] - 1) * 100).toFixed(1)}%)</T>
          <T mute size={13}>Low {d.aud(Math.min(...history))} · high {d.aud(Math.max(...history))} · range {((Math.max(...history) - Math.min(...history)) / history[0] * 100).toFixed(1)}% of starting value</T>
          <T mute size={13}>21 days ago {d.aud(history[9])} · 14 days ago {d.aud(history[16])} · 7 days ago {d.aud(history[23])}</T>
          <T mute size={12}>Today’s quantities and exchange rate, using TCGplayer history with a starting quote 30–37 days ago. Missing days use the last quote. Purchases and sales are excluded.</T>
        </> : <T mute size={13}>No eligible TCGplayer starting prices for this window.</T>}
      </> : tab === 'Resale' ? <>
        <T mute size={13}>If every priced copy sold at its estimated value, what would you keep? Enter 0 for any cost that does not apply.</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginVertical: 8 }}>
          <Field label="Selling fee (%)" keyboardType="decimal-pad" value={fee} onChangeText={setFee} />
          <Field label="Total postage and other costs (A$)" keyboardType="decimal-pad" value={post} onChangeText={setPost} />
        </View>
        <T w="bold">{r.value == null ? 'No priced holdings' : net == null ? 'Enter a fee from 0 to 100 and costs of at least zero.' : 'Estimated proceeds before purchase costs · A$' + net.toFixed(2)}</T>
      </> : <>
        <T mute size={13}>{tab === 'Review' ? 'Entries excluded from profit for the selected sales period or current holdings. Tap to inspect.' : 'Extra copies with the same card key, language, condition and item type. Tap to inspect one entry.'}</T>
        {!rows.length ? <T>Nothing to show</T> : null}
        {rows.slice(0, limit).map(({o, why, count}) => (
          <Pressable key={o.id} accessibilityRole="button" onPress={() => open(o)} style={{ paddingVertical: 6 }}>
            <T w="semi">{clean(o.name)} · {o.lang} · {o.cond}</T>
            <T mute size={13}>{why || (count - 1) + ' extra · ' + count + ' total'}</T>
          </Pressable>
        ))}
        {limit < rows.length ? <Button ghost onPress={() => setLimit(limit + 10)}>Show more</Button> : null}
      </>}
    </Panel>
  );
}

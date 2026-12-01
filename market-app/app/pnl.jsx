// Profit & loss: what you bought and sold for. Made (sold: received − paid) + on paper (still owned:
// worth now − paid) = overall. Month bars of made profit, best and worst sales, biggest paper gains and losses.
// Items with no price paid are left out of the sums (and counted, so you can add what you paid).
import React, { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { clean, today, useData, useTrack } from '../src/data';
import { useTheme } from '../src/theme';
import { Button, CardArt, Chip, Empty, Note, Panel, T } from '../src/ui';
import { ChipRow, Screen } from '../src/screen';

const soldDay = o => o.soldAt || o.updated || o.added || '';
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fyStart = () => { const t = today(), y = Number(t.slice(0, 4)), m = Number(t.slice(5, 7)); return `${m >= 7 ? y : y - 1}-07-01`; };
const PERIODS = [['30', 'Last 30 days'], ['fy', 'This financial year'], ['all', 'All time']];
const hasPaid = o => o.paid != null && o.paid !== '';

export default function PnL() {
  useTrack('pnl');
  const d = useData(), c = useTheme();
  const [period, setPeriod] = useState('all');
  const from = period === 'all' ? '' : period === 'fy' ? fyStart() : (() => { const t = new Date(); t.setDate(t.getDate() - 30); return t.toISOString().slice(0, 10); })();

  const r = useMemo(() => {
    const q = o => Number(o.qty) || 1;
    const sold = d.owned.filter(o => o.status === 'sold' && soldDay(o) >= from);
    const live = d.owned.filter(o => o.status !== 'sold');
    const sales = sold.filter(hasPaid).map(o => { const got = (Number(o.soldFor) || 0) * q(o), paid = Number(o.paid) * q(o); return { o, got, paid, d: got - paid }; });
    const held = live.filter(hasPaid).map(o => { const now = (d.unitAt(o, 0) || 0) * q(o), paid = Number(o.paid) * q(o); return { o, now, paid, d: now - paid }; });
    const sum = (l, k) => l.reduce((n, x) => n + x[k], 0);
    const made = sum(sales, 'd'), madePaid = sum(sales, 'paid'), paper = sum(held, 'd'), heldPaid = sum(held, 'paid');
    // made profit per month, the last 12 months (or since the period starts)
    const months = [];
    const t = new Date();
    for (let i = 11; i >= 0; i--) { const x = new Date(t.getFullYear(), t.getMonth() - i, 1); months.push({ key: `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`, label: MON[x.getMonth()], v: 0 }); }
    for (const s of sales) { const m = months.find(x => soldDay(s.o).startsWith(x.key)); if (m) m.v += s.d; }
    const shown = from ? months.filter(m => m.key >= from.slice(0, 7)) : months;
    return {
      made, madePaid, got: sum(sales, 'got'), nSales: sales.length, paper, heldPaid, worth: sum(held, 'now'),
      total: made + paper, months: shown,
      best: [...sales].sort((a, b) => b.d - a.d).filter(x => x.d > 0).slice(0, 3),
      worst: [...sales].sort((a, b) => a.d - b.d).filter(x => x.d < 0).slice(0, 3),
      up: [...held].sort((a, b) => b.d - a.d).filter(x => x.d > 0).slice(0, 3),
      down: [...held].sort((a, b) => a.d - b.d).filter(x => x.d < 0).slice(0, 3),
      noPaidSold: sold.length - sales.length, noPaidHeld: live.length - held.length,
    };
  }, [d.owned, d.cat, d.comps, from]);

  if (!d.session) return <Screen><Empty>Sign in and add what you paid for your cards to see your profit and loss.</Empty></Screen>;
  const sign = v => (v >= 0 ? '+' : '-') + d.aud(Math.abs(v));
  const tone = v => (v >= 0 ? c.up : c.down);
  const pct = (v, base) => (base ? ` (${v >= 0 ? '+' : '-'}${Math.abs((v / base) * 100).toFixed(0)}%)` : '');
  const maxBar = Math.max(1, ...r.months.map(m => Math.abs(m.v)));

  return (
    <Screen max={900}>
      <ChipRow>{PERIODS.map(([v, l]) => <Chip key={v} on={period === v} onPress={() => setPeriod(v)}>{l}</Chip>)}</ChipRow>

      <View style={{ marginTop: 16, gap: 2 }}>
        <T mute size={13}>Overall profit</T>
        <T head size={34} style={{ color: tone(r.total), letterSpacing: -1 }}>{sign(r.total)}</T>
        <T mute size={12.5}>Made from sales plus what your collection is up or down on paper, against what you paid.</T>
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 14 }}>
        <Box label="Made from sales" value={sign(r.made)} sub={r.nSales ? `${r.nSales} ${r.nSales === 1 ? 'sale' : 'sales'} · ${d.aud(r.got)} in${pct(r.made, r.madePaid)}` : 'No sales in this period'} tone={r.nSales ? tone(r.made) : null} />
        <Box label="On paper (still own)" value={sign(r.paper)} sub={r.heldPaid ? `paid ${d.aud(r.heldPaid)} · worth ${d.aud(r.worth)}${pct(r.paper, r.heldPaid)}` : 'Add what you paid to see this'} tone={r.heldPaid ? tone(r.paper) : null} />
      </View>
      {period !== 'all' ? <T mute size={11.5} style={{ marginTop: 6 }}>Sales are the ones in this period; on paper is your collection today.</T> : null}

      {r.nSales ? <Panel title="Made from sales, by month" style={{ marginTop: 16 }}>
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
      </Panel> : null}

      <List title="Best sales" rows={r.best} d={d} sign={sign} tone={tone} sub={x => `paid ${d.aud(x.paid)} · sold ${d.aud(x.got)}`} />
      <List title="Sold at a loss" rows={r.worst} d={d} sign={sign} tone={tone} sub={x => `paid ${d.aud(x.paid)} · sold ${d.aud(x.got)}`} />
      <List title="Biggest gains you still hold" rows={r.up} d={d} sign={sign} tone={tone} sub={x => `paid ${d.aud(x.paid)} · worth ${d.aud(x.now)}`} />
      <List title="Down on what you paid" rows={r.down} d={d} sign={sign} tone={tone} sub={x => `paid ${d.aud(x.paid)} · worth ${d.aud(x.now)}`} />

      {r.noPaidSold || r.noPaidHeld ? <Note style={{ marginTop: 14 }} title={`${r.noPaidSold + r.noPaidHeld} ${r.noPaidSold + r.noPaidHeld === 1 ? 'item has' : 'items have'} no price paid`}>
        {`They're left out of these numbers${r.noPaidSold ? ` (${r.noPaidSold} sold, ${r.noPaidHeld} still owned)` : ''}. Add what you paid on each item, or select several in your collection (Select) and tap Paid.`}
      </Note> : null}

      <Button ghost icon="receipt-outline" onPress={() => router.push('/sales')} style={{ marginTop: 16 }}>Sales report by year (CSV for tax)</Button>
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

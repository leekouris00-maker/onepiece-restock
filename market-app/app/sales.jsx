// Everything you sold in a year: what you got, what you paid, the profit. Australian financial year
// (1 July – 30 June) or calendar year. Not tax advice: a summary to hand to whoever does your tax.
import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { nameParts } from '../src/insight';
import { router } from 'expo-router';
import { clean, today, useData, useTrack } from '../src/data';
import { useTheme } from '../src/theme';
import { Button, CardArt, Chip, Empty, Note, Panel, T } from '../src/ui';
import { Screen } from '../src/screen';
import { ChipRow } from '../src/screen';
import { saveFile, toCSV } from '../src/csv';
import { toast } from '../src/toast';

import { saleDate as soldDay, sale, totals } from '../src/collectionInsights';
const fyOf = day => { const y = Number(day.slice(0, 4)), m = Number(day.slice(5, 7)); return m >= 7 ? y + 1 : y; };   // FY2027 = Jul 2026 – Jun 2027

export default function Sales() {
  useTrack('sales');
  const d = useData(), c = useTheme();
  const [mode, setMode] = useState('fy');
  const sold = d.owned.filter(o => o.status === 'sold');
  const yearOf = o => { const day = soldDay(o); return day ? (mode === 'fy' ? fyOf(day) : Number(day.slice(0, 4))) : null; };
  const years = [...new Set(sold.map(yearOf).filter(Boolean))].sort((a, b) => b - a);
  const now = mode === 'fy' ? fyOf(today()) : new Date().getFullYear();
  const [year, setYear] = useState(null);
  const y = year ?? years[0] ?? now;
  const label = v => v === 'unknown' ? 'Undated' : (mode === 'fy' ? `FY ${v - 1}–${String(v).slice(2)}` : String(v));
  const rows = useMemo(() => sold.filter(o => (yearOf(o) ?? 'unknown') === y).sort((a, b) => soldDay(b).localeCompare(soldDay(a))), [d.owned, y, mode]);
  const entries = rows.map(sale), t = totals(entries);
  const fmt = n => n == null ? '' : n.toFixed(2);

  const exportIt = async () => {
    const head = ['Date sold', 'Name', 'Number', 'Quantity', 'Sold for each (A$)', 'Total received (A$)', 'Paid each (A$)', 'Total paid (A$)', 'Profit (A$)', 'Group', 'Notes'];
    const body = entries.map(({o,q,s,p,got,paid,d:profit}) => [
      soldDay(o), clean(o.name), d.card(o.card)?.num || o.num || '', q ?? '', fmt(s), fmt(got),
      fmt(p), fmt(paid), fmt(profit), o.group || '', o.notes || ''
    ]);
    body.push([], ['Total', '', '', '', '', fmt(t.got), '', fmt(t.paid), fmt(t.profit), '', 'Paid and profit totals include only entries with both prices.']);
    if (await saveFile(`sales-${label(y).replace(/\s+/g, '')}.csv`, toCSV([head, ...body]))) toast('Sales exported');
  };

  if (!d.session) return <Screen><Empty>Sign in to see your sales.</Empty></Screen>;
  return (
    <Screen max={900}>
      <ChipRow>
        <Chip on={mode === 'fy'} onPress={() => { setMode('fy'); setYear(null); }}>Financial year</Chip>
        <Chip on={mode === 'cal'} onPress={() => { setMode('cal'); setYear(null); }}>Calendar year</Chip>
      </ChipRow>
      <ChipRow style={{ marginTop: 10 }}>
        {[...(years.length ? years : [now]), ...(sold.some(o => !soldDay(o)) ? ['unknown'] : [])].map(v => <Chip key={v} on={v === y} onPress={() => setYear(v)}>{label(v)}</Chip>)}
      </ChipRow>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 14 }}>
        <Box label="Received" value={d.aud(t.got)} />
        <Box label="You paid" value={d.aud(t.paid)} />
        <Box label="Profit" value={t.profit == null ? '–' : (t.profit >= 0 ? '+' : '-') + d.aud(Math.abs(t.profit))} tone={t.profit == null ? null : t.profit >= 0 ? c.up : c.down} />
      </View>
      {t.unknown ? <Note style={{ marginTop: 12 }} title={t.unknown + (t.unknown === 1 ? ' incomplete entry' : ' incomplete entries')}>Received includes all known proceeds. Cost and profit require both prices and a valid quantity. Blank amounts in the export are unknown.</Note> : null}
      {sold.some(o => !soldDay(o)) ? <Note style={{ marginTop: 12 }}>Sales without recorded dates are listed under Undated and left out of yearly reports.</Note> : null}
      <Panel style={{ marginTop: 14, gap: 2 }}>
        {!rows.length ? <Empty>Nothing sold in {label(y)}.</Empty> : rows.map(o => {
          const { q, got, paid, d: profit } = sale(o);
          return (
            <View key={o.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 }}>
              <CardArt k={o.card} photo={d.ownPhoto(o)} num={d.card(o.card)?.num || o.num} width={32} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <T w="semi" size={14} numberOfLines={1} onPress={() => router.push({ pathname: '/item/[id]', params: { id: o.id } })}>{nameParts(clean(o.name))[0]}{q > 1 ? ` ×${q}` : ''}</T>
                <T mute size={12}>{nameParts(clean(o.name))[1] ? nameParts(clean(o.name))[1] + ' · ' : ''}{soldDay(o) ? new Date(soldDay(o) + 'T12:00:00').toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Undated'}{paid != null ? ` · paid ${d.aud(paid)}` : ' · price paid unknown'}</T>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <T w="bold" size={14}>{d.aud(got)}</T>
                {profit != null ? <T size={12} w="semi" style={{ color: profit >= 0 ? c.up : c.down }}>{profit >= 0 ? '▲ +' : '▼ -'}{d.aud(Math.abs(profit))}</T> : null}
              </View>
            </View>
          );
        })}
      </Panel>
      {rows.length ? <Button ghost icon="download-outline" onPress={exportIt} style={{ marginTop: 14 }}>Export {label(y)} as CSV</Button> : null}
      <T mute size={11.5} style={{ marginTop: 14 }}>A summary of what you logged, not tax advice. Whether card sales count as a hobby or a business for tax depends on your situation; an accountant can tell you.</T>
    </Screen>
  );
}

function Box({ label, value, tone }) {
  const c = useTheme();
  return (
    <View style={{ flexGrow: 1, flexBasis: 130, borderRadius: 12, padding: 14, borderWidth: 1, borderColor: c.line }}>
      <T size={12.5} mute>{label}</T>
      <T w="bold" size={19} style={[{ marginTop: 3 }, tone ? { color: tone } : null]}>{value}</T>
    </View>
  );
}

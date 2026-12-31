// Points history (15 Dec 2026, supabase/2026-12-15d-looks-quests.sql): every time your points or bounty moved, with
// the reason, newest first. Loaded 50 at a time from the database (points_history).
import React, { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { useTheme } from '../src/theme';
import { Button, Chip, Empty, Loading, Panel, SignInFirst, T } from '../src/ui';
import { Screen, Title } from '../src/screen';
import { berries, usePoints } from '../src/points';
import { toast } from '../src/toast';

const FILTERS = [['all', 'Everything'], ['pts', 'Points'], ['bounty', 'Bounty']];
const dayOf = t => new Date(t).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' });

export default function History() {
  const c = useTheme(), pts = usePoints();
  const [rows, setRows] = useState(null), [more, setMore] = useState(true), [busy, setBusy] = useState(false), [f, setF] = useState('all');
  const load = useCallback(async before => {
    setBusy(true);
    try {
      const page = await pts.history(before);
      setRows(old => (before ? [...(old || []), ...page] : page));
      setMore(page.length >= 50);
    } catch (e) { toast(e.message || String(e)); setRows(old => old || []); setMore(false); } finally { setBusy(false); }
  }, [pts.mode]);
  useEffect(() => { if (pts.mode === 'server') load(null); }, [pts.mode]);
  if (pts.mode === 'signedout') return <Screen max={680}><SignInFirst icon="sparkles-outline" title="Sign in to see your points">Every point you earn and spend is listed here, newest first.</SignInFirst></Screen>;
  const shown = (rows || []).filter(r => f === 'all' || r.unit === f);
  // rows under a heading for each day
  const days = [];
  for (const r of shown) { const k = dayOf(r.at); if (!days.length || days[days.length - 1].k !== k) days.push({ k, list: [] }); days[days.length - 1].list.push(r); }
  return (
    <Screen max={680}>
      <Title sub="Why your balance moved. Points are what you spend; bounty is your rank and never goes down.">Points history</Title>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6, marginBottom: 12 }}>
        {FILTERS.map(([v, l]) => <Chip key={v} on={f === v} onPress={() => setF(v)}>{l}</Chip>)}
        <View style={{ flex: 1 }} />
        <T w="semi" size={15}>{`${pts.pts.toLocaleString()} pts`}</T>
      </View>
      {rows == null ? <Loading rows={5} /> : null}
      {rows && !shown.length ? <T mute size={13.5}>Nothing here yet.</T> : null}
      {days.map(dy => (
        <Panel key={dy.k} title={dy.k} style={{ marginBottom: 12 }}>
          {dy.list.map((r, i) => (
            <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 30 }}>
              <T size={13.5} style={{ flex: 1 }} numberOfLines={2}>{r.why}</T>
              <T w="semi" size={14} style={{ minWidth: 86, textAlign: 'right', color: r.unit === 'bounty' ? c.gold : r.delta >= 0 ? c.up : c.down }}>
                {r.unit === 'bounty' ? `+${berries(r.delta, true)}` : `${r.delta >= 0 ? '+' : '−'}${Math.abs(r.delta).toLocaleString()} pts`}</T>
            </View>
          ))}
        </Panel>
      ))}
      {rows && rows.length && more ? <Button ghost disabled={busy} onPress={() => load(rows[rows.length - 1].at)}>{busy ? 'Loading…' : 'Show older'}</Button> : null}
    </Screen>
  );
}

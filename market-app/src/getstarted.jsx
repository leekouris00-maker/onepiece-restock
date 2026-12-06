// "Get started" on Home for new accounts (launch, 7 Dec 2026): four first steps that make the app useful,
// each paying a points reward the database already checks (milestones in src/points.js, the Morning Log).
// No new database step: the steps are the existing milestones, so this works with the SQL already run.
// Hidden once every step is done, or when the person closes it.
import React from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useData } from './data';
import { useTheme } from './theme';
import { T } from './ui';
import { usePref } from './prefs';
import { usePoints, MILESTONES, CHECKIN } from './points';
import { toast } from './toast';

const pts = id => MILESTONES.find(m => m.id === id)?.pts || 0;

export function GetStarted() {
  const d = useData(), c = useTheme(), p = usePoints();
  const [scanned] = usePref('didScan', false);
  const [closed, setClosed] = usePref('getStartedClosed', false);
  if (!d.session || closed === true || closed == null || !d.loaded || d.game !== 'op') return null;   // One Piece steps (scanner)
  if (p.mode !== 'server' && p.mode !== 'device') return null;
  const items = d.owned.filter(o => o.status !== 'sold').length;
  const alert = (d.favs || []).some(f => f.below != null || f.above != null);
  const steps = [
    { id: 'scan', icon: 'scan-outline', label: 'Scan a card with the camera', done: !!scanned || !!p.ms.scan, reward: p.e(pts('scan')), go: '/scan' },
    { id: 'card10', icon: 'albums-outline', label: items >= 10 ? '10 things in your collection' : `10 things in your collection (${items} so far)`, done: items >= 10 || !!p.ms.card10, reward: p.e(pts('card10')), go: '/scan', frac: Math.min(1, items / 10) },
    { id: 'alert', icon: 'notifications-outline', label: 'Set a price alert on a card you want', done: alert || !!p.ms.alert, reward: p.e(pts('alert')), go: '/watchlist' },
    { id: 'log', icon: 'newspaper-outline', label: 'Open today’s Morning Log', done: p.checkedIn, reward: p.e(CHECKIN), go: '/rewards' },
  ];
  const left = steps.filter(s => !s.done);
  // a milestone that's done but not yet claimed: point them at Rewards to collect
  const unclaimed = steps.filter(s => s.done && s.id !== 'log' && !p.ms[s.id]);
  if (!left.length && !unclaimed.length) return null;
  const total = left.reduce((a, s) => a + s.reward, 0);
  const close = () => { setClosed(true); toast('Get started hidden', { action: { label: 'Undo', onPress: () => setClosed(false) } }); };
  return (
    <View style={{ marginTop: 18, padding: 16, borderRadius: 14, borderWidth: 1, borderColor: c.edge, backgroundColor: c.panel, gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <T w="bold" size={17}>Get started</T>
          <T mute size={12.5}>{left.length ? `${4 - left.length} of 4 done${total ? ` · up to +${total} points still to earn` : ''}` : 'All done. Collect your points in Rewards.'}</T>
        </View>
        <Pressable onPress={close} hitSlop={10} accessibilityRole="button" accessibilityLabel="Hide Get started">
          <Ionicons name="close" size={18} color={c.mute} />
        </Pressable>
      </View>
      <View style={{ height: 4, borderRadius: 2, backgroundColor: c.soft, overflow: 'hidden' }}>
        <View style={{ width: `${((4 - left.length) / 4) * 100}%`, height: 4, backgroundColor: c.brand || c.accent }} />
      </View>
      {steps.map(s => (
        <Pressable key={s.id} onPress={() => router.push(s.done ? '/rewards' : s.go)} accessibilityRole="button"
          accessibilityLabel={`${s.label}${s.done ? ', done' : `, ${s.reward} points`}`}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 40, opacity: pressed ? 0.6 : 1 })}>
          <View style={{ width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: s.done ? c.accent : c.soft }}>
            <Ionicons name={s.done ? 'checkmark' : s.icon} size={16} color={s.done ? c.onAccent : c.ink} />
          </View>
          <T size={14} style={{ flex: 1, color: s.done ? c.mute : c.ink }}>{s.label}</T>
          {s.done
            ? (s.id !== 'log' && !p.ms[s.id] ? <T w="semi" size={13} style={{ color: c.brand || c.accent }}>Collect ›</T> : null)
            : <T w="semi" size={13} style={{ color: c.mute }}>{`+${s.reward}`}</T>}
        </Pressable>
      ))}
    </View>
  );
}

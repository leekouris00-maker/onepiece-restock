// Profile section: turn phone notifications for price alerts on or off, and (8 Dec 2026) the two Pro alerts about your
// own collection: big moves on cards you own, and the Monday report. Kept in notify_prefs (supabase/2026-12-08c-collection-alerts.sql),
// read by push_alerts.py; no row or no column = on.
import React, { useEffect, useState } from 'react';
import { Switch, View } from 'react-native';
import { supabase, useData } from './data';
import { ownerNow, usePlan } from './earn';
import { ProTag, lockedFor } from './buy';
import { useTester } from './beta';
import { Button, Note, Section, T } from './ui';
import { currentSub, pushState, turnOff, turnOn } from './push';
import { toast } from './toast';
import { haptic } from './haptic';
import { useTheme } from './theme';
import { setupWords } from './setup';

export function PushSection() {
  const d = useData(), c = useTheme();
  const [st] = useState(pushState());
  const [on, setOn] = useState(null), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  useEffect(() => { if (st === 'ok') currentSub().then(s => setOn(!!s)); }, [st]);
  const uid = d.session?.user?.id, locked = lockedFor(usePlan(d.session));
  const tester = useTester(d.session);      // 17 Dec 2026: the top pick is for testers only, so is its switch (src/beta.jsx)
  const [prefs, setPrefs] = useState(null);   // { moves, weekly, pick }; false = the database step isn't done yet
  useEffect(() => {
    if (!on || !uid || !supabase) return;
    // pick (13 Dec 2026, supabase/2026-12-13-pick-alerts.sql): until that column exists the switch stays hidden
    const get = cols => supabase.from('notify_prefs').select(cols).eq('user_id', uid).maybeSingle();
    get('moves,weekly,pick').then(r => (r.error ? get('moves,weekly').then(o => [o, false]) : [r, true]))
      .then(([r, hasPick]) => setPrefs(r.error ? false : { moves: r.data?.moves ?? true, weekly: r.data?.weekly ?? true, pick: hasPick ? r.data?.pick ?? true : undefined }), () => setPrefs(false));
  }, [on, uid]);
  const flip = async (k, v) => {
    const was = prefs; setPrefs({ ...prefs, [k]: v });
    const r = await supabase.from('notify_prefs').upsert({ user_id: uid, [k]: v }, { onConflict: 'user_id' });
    if (r.error) { setPrefs(was); toast('Couldn’t save that. Try again.'); }
  };
  if (!d.session) return null;
  const go = async () => {
    setBusy(true); setErr('');
    try {
      if (on) { await turnOff(d); setOn(false); toast('Notifications off'); }
      else { await turnOn(d); setOn(true); haptic('success'); toast('Notifications on'); }
    } catch (e) { setErr(e.message === 'NOT_SET_UP' ? (w => `${w.title}. ${w.text}`)(setupWords(ownerNow(), '2026-11-24.sql', 'Phone notifications')) : e.message || String(e)); }
    finally { setBusy(false); }
  };
  return (
    <Section title="Phone notifications">
      <T mute size={14}>Get a notification when a card on your watchlist passes your alert price, and news about cards you own. Checked each morning after prices update.</T>
      {st === 'homescreen' ? <Note title="Open the app from your home screen">On iPhone, notifications only work in the home-screen app: in Safari tap Share → Add to Home Screen, open it from there, then come back here.</Note>
        : st === 'denied' ? <Note tone="warn" title="Notifications are blocked">Allow them for this app in your phone’s Settings → Notifications, then come back.</Note>
        : st === 'unsupported' ? <Note>This browser can’t show notifications.</Note>
        : <View style={{ gap: 8 }}>
          <Button ghost={!!on} disabled={busy || on === null} icon={on ? 'notifications-off-outline' : 'notifications-outline'} onPress={go}>{busy ? 'One moment…' : on ? 'Turn notifications off' : 'Turn notifications on'}</Button>
          {on ? <T mute size={12.5}>On for this device. Set alerts on any card’s page (Price alert).</T> : null}
          {on && prefs ? <View style={{ gap: 10, marginTop: 6 }}>
            {[['pick', 'New top pick', 'The moment a new deal goes live, before it sells'], ['moves', 'Big moves on cards you own', 'English cards worth A$10+: up or down 20% in a week, or a new highest price'], ['weekly', 'Monday collection report', 'Your week: value, movers and new highs']].filter(([k]) => prefs[k] !== undefined && (k !== 'pick' || tester)).map(([k, label, sub]) => (
              <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><T w="semi" size={14}>{label}</T>{locked ? <ProTag /> : null}</View>
                  <T mute size={12.5}>{locked ? 'Part of Pro. ' + sub : sub}</T>
                </View>
                <Switch value={!locked && prefs[k]} disabled={locked} onValueChange={v => flip(k, v)} accessibilityLabel={label}
                  trackColor={{ true: c.accent, false: c.raise }} thumbColor={!locked && prefs[k] ? c.onAccent : '#ccc'} />
              </View>))}
          </View> : null}
        </View>}
      {err ? <Note tone="warn">{err}</Note> : null}
    </Section>
  );
}

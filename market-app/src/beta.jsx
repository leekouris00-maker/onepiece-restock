// Testers (17 Dec 2026, supabase/2026-12-17-testers.sql): tools still being tested show only to the accounts the
// owner picks in Owner stats › Testers, with or without Pro. Everyone else doesn't see them at all: no lock, no
// "coming soon". The owner is always a tester, also before that SQL has been run.
// Tools on it today: the Deal Checker (app/check.jsx), market signals (src/signals.jsx), the top pick and deals
// board (src/toppick.jsx). To open one to every Pro member again, stop asking useTester() there.
import React, { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { supabase } from './data';
import { useTheme } from './theme';
import { T } from './ui';
import { emit } from './bus';
import { ownerNow, usePlan } from './earn';

let tester = null, testerUid = null, testerP = null;
const listeners = new Set();
export function loadTester(uid, force) {
  if (!supabase || !uid) { tester = null; testerUid = null; listeners.forEach(f => f(false)); return Promise.resolve(false); }
  if (!force && testerUid === uid && tester != null) return Promise.resolve(tester);
  if (!force && testerP) return testerP;
  testerP = supabase.rpc('am_tester').then(r => {
    tester = !r.error && r.data === true; testerUid = uid; listeners.forEach(f => f(tester)); return tester;
  }, () => false).finally(() => { testerP = null; });
  return testerP;
}
// true = this account gets the tools being tested
export function useTester(session) {
  const uid = session?.user?.id || null;
  const plan = usePlan(session);
  const [t, setT] = useState(testerUid === uid ? !!tester : false);
  useEffect(() => { let on = true; listeners.add(setT); loadTester(uid).then(v => { if (on) setT(!!v); }); return () => { on = false; listeners.delete(setT); }; }, [uid]);
  return !!uid && (t || plan.owner);
}
// for code outside components (keyboard commands, menus)
export const testerNow = () => !!tester || ownerNow();

export function BetaTag() {
  const c = useTheme();
  return <View accessibilityLabel="Beta: being tested" style={{ paddingHorizontal: 6, paddingVertical: 1, borderRadius: 4, borderWidth: 1, borderColor: c.line }}><T w="medium" size={11} mute style={{ letterSpacing: 0.6 }}>BETA</T></View>;
}
// one line under a tool being tested, with the way to tell us it got something wrong
export function BetaNote({ what = 'This', style }) {
  const c = useTheme();
  return (
    <View testID="beta-note" style={[{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8, rowGap: 2 }, style]}>
      <T mute size={12} style={{ flexShrink: 1 }}>{`${what} is being tested, and only testers can see it. It can be wrong: check before you buy.`}</T>
      <Pressable onPress={() => emit('feedback')} accessibilityRole="button" hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
        <T w="medium" size={12} style={{ color: c.accent }}>Report a wrong result</T><Ionicons name="chevron-forward" size={12} color={c.accent} />
      </Pressable>
    </View>
  );
}

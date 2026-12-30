// Settings (26 Nov 2026): moved out of Profile. Currency, phone notifications, feedback button, owner stats, reset.
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { PushSection } from '../src/pushui';
import { usePref, resetPrefs, restorePrefs } from '../src/prefs';
import { supabase, useData } from '../src/data';
import { Choice, MenuItem, Section, T } from '../src/ui';
import { Screen } from '../src/screen';
import { useWide } from '../src/layout';
import { toast } from '../src/toast';

export default function Settings() {
  const wide = useWide();
  const d = useData();
  const [fbBtn, setFbBtn] = usePref('fbButton', true);
  const [slabs, setSlabs] = usePref('slabs', true);
  const [owner, setOwner] = useState(null);
  useEffect(() => { setOwner(null); if (supabase && d.session) supabase.rpc('am_owner').then(r => setOwner(r.error ? null : r.data), () => {}); }, [d.session]);
  const reset = async () => {
    const before = await resetPrefs();
    toast(before.length ? `Reset ${before.length} saved ${before.length === 1 ? 'setting' : 'settings'} on this device` : 'Nothing to reset',
      before.length ? { action: { label: 'Undo', onPress: () => restorePrefs(before) } } : {});
  };
  return (
    <Screen max={720}><View style={{ gap: 2, marginTop: -14 }}>
      <Section title="Prices">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          <Choice label="Currency" value={d.cur} onChange={d.setCur} options={d.currencies.map(([k, , label]) => [k, label])} />
        </View>
        <T mute size={12.5}>Card prices, your collection’s value and price alerts are shown in this currency, converted at about today’s exchange rate. The OneMate store, Pro, trades and eBay deals stay in A$, because that’s what you’d pay.</T>
      </Section>
      <PushSection />
      <Section title="This device">
        {wide ? <MenuItem icon="eye-outline" label={fbBtn ? 'Hide the feedback button' : 'Show the feedback button'} sub="The small round button in the corner" onPress={() => setFbBtn(!fbBtn)} /> : null}
        <MenuItem icon="albums-outline" label={slabs ? 'Show graded cards as plain cards' : 'Show graded cards in their slabs'} sub="PSA, BGS, CGC… cards in your collection drawn in a case with their grade label" onPress={() => setSlabs(!slabs)} />
        <MenuItem icon="refresh-circle-outline" label="Reset this device’s settings" sub="Sort orders, views, recent searches, calculator setups. Your collection isn’t touched; Undo for a few seconds." onPress={reset} />
      </Section>
      {owner && (owner.owner || owner.claimable) ? <Section title="Owner">
        <MenuItem icon="stats-chart-outline" label="Owner stats" sub={owner.owner ? 'Sign-ups, who comes back, points owed, swaps to send' : 'No owner yet: open to make this account the owner'} onPress={() => router.push('/stats')} />
      </Section> : null}
    </View></Screen>
  );
}

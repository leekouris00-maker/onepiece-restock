// Find traders (2 Dec 2026): everyone who switched on "Let people find my trade list", newest first, with a state
// filter. Tap one to see their whole trade list, pick cards and send a trade request.
// 18 Dec 2026: each row shows the person's trust line (src/trust.jsx); sighted binders come first.
import React, { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Stack, router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useData, useTrack } from '../src/data';
import { useTheme } from '../src/theme';
import { Button, CardArt, Chip, Empty, Loading, Note, Panel, T } from '../src/ui';
import { ChipRow, Screen } from '../src/screen';
import { usePref } from '../src/prefs';
import { STATES, findTraders, placeText, useBlocks } from '../src/traders';
import { TrustLine } from '../src/trust';

export default function Traders() {
  useTrack('traders');
  const d = useData(), c = useTheme();
  const [st, setSt] = usePref('tradersState', '');
  const blocks = useBlocks();
  const [list, setList] = useState(null), [err, setErr] = useState('');
  useEffect(() => { setList(null); findTraders(st).then(x => { setList(x); setErr(''); }, e => setErr(e.message)); }, [st, blocks]);
  const others = (list || []).filter(x => !x.mine);
  return (
    <Screen max={820}>
      <Stack.Screen options={{ title: 'Find traders' }} />
      <T mute size={13.5}>Collectors who share their trade list. Open one to see their cards, pick what you want and send a trade request.</T>
      <ChipRow style={{ marginTop: 12 }}>
        <Chip on={!st} onPress={() => setSt('')}>Everywhere</Chip>
        {STATES.map(x => <Chip key={x} on={st === x} onPress={() => setSt(x)}>{x}</Chip>)}
      </ChipRow>
      {err ? <Note tone="warn" title="Not switched on yet" style={{ marginTop: 14 }}>{err}</Note> : null}
      {!list && !err ? <Loading rows={4} style={{ marginTop: 14 }} /> : null}
      {list && !others.length ? <Empty>{st ? `No one in ${st} is sharing a trade list yet.` : 'No one is sharing a trade list yet. Be the first.'}</Empty> : null}
      <View style={{ gap: 10, marginTop: 14 }}>
        {others.map(x => (
          <Pressable key={x.id} onPress={() => router.push({ pathname: '/t/[id]', params: { id: x.id } })} accessibilityRole="button"
            style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
            <Panel style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={{ flex: 1, gap: 3 }}>
                <T w="bold" size={15.5} numberOfLines={1}>{x.name}</T>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  {placeText(x) ? <><Ionicons name="location-outline" size={13} color={c.mute} /><T mute size={12.5}>{placeText(x)}</T><T mute size={12.5}> · </T></> : null}
                  <T mute size={12.5}>{`${x.count} ${x.count === 1 ? 'card' : 'cards'}`}</T>
                </View>
                <TrustLine trust={x.trust} style={{ marginTop: 2 }} />
              </View>
              <View style={{ flexDirection: 'row' }}>
                {(x.cards || []).slice(0, 4).map((k, i) => <View key={k + i} style={{ marginLeft: i ? -14 : 0 }}><CardArt k={k} width={34} /></View>)}
              </View>
              <Ionicons name="chevron-forward" size={18} color={c.mute} />
            </Panel>
          </Pressable>
        ))}
      </View>
      <Button ghost icon="qr-code-outline" onPress={() => router.push('/tradeqr')} style={{ marginTop: 16 }}>Share your own trade list</Button>
    </Screen>
  );
}

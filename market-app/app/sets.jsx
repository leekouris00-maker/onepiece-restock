// Every set you've started, with how close you are to finishing it
import React, { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { useData, useTrack } from '../src/data';
import { useTheme } from '../src/theme';
import { Chip, Empty, EmptyState, Info, Loading, Panel, SignInFirst, T } from '../src/ui';
import { Lead, MoreRows } from '../src/lead';
import { Screen } from '../src/screen';
import { setProgress, startedSets } from '../src/sets';
import { usePref } from '../src/prefs';
import { Progress } from '../src/progress';
import { TcgCredit } from '../src/credit';

export default function Sets() {
  useTrack('sets');
  const d = useData(), c = useTheme();
  const [master, setMaster] = usePref('masterSet', false);
  const list = useMemo(() => (d.cat ? startedSets(d).map(s => ({ s, p: setProgress(d, s.id, master) })).filter(x => x.p.total)
    .sort((a, b) => b.p.have / b.p.total - a.p.have / a.p.total) : []), [d.cat, d.owned, master]);
  const [every, setEvery] = useState(false);
  const open = s => router.push({ pathname: '/set/[id]', params: { id: s.id } });
  // "closest" has to mean it: two cards out of 119 isn't close to anything (30 Dec 2026)
  const near = list.find(x => x.p.missing.length && x.p.have / x.p.total >= 0.1);
  const plain = s => String(s.name || s.code).replace(/^[A-Z]{2,4}-?\d{2}(-[A-Z]{2}\d{2})?:\s*/, '');
  return (
    <Screen max={820}>
      {near ? <Lead icon="albums-outline" title={`${plain(near.s)} is your closest set`} sub={`${near.p.missing.length} card${near.p.missing.length === 1 ? '' : 's'} to go, about ${d.money(near.p.cost)} to finish.`} action="See what’s missing" onPress={() => open(near.s)} style={{ marginBottom: 14 }} /> : null}
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <Chip on={!master} onPress={() => setMaster(false)}>Each card once</Chip>
        <Chip on={!!master} onPress={() => setMaster(true)}>Every version</Chip>
        <Info title="How sets are counted">Each card once: a card number counts whichever version you have. Every version: each alt art, SP and manga counts separately.</Info>
      </View>
      {!list.length ? (!d.cat ? <Loading rows={6} style={{ marginTop: 14 }} />
        : d.configured && d.authReady && !d.session ? <SignInFirst icon="albums-outline" title="Sign in to track your sets">Add the cards you own and each set shows how many you have, what’s missing and what it would cost to finish.</SignInFirst>
        : <EmptyState icon="albums-outline" title="No sets started yet" action="Scan a card" actionIcon="scan" onAction={() => router.push('/scan')}>Add some cards to your collection and your sets show up here.</EmptyState>) : <Panel style={{ marginTop: 14, gap: 4 }}>
        {list.slice(0, every ? list.length : 8).map(({ s, p }) => (
          <Pressable key={s.id} onPress={() => open(s)} accessibilityRole="button"
            style={({ pressed }) => ({ paddingVertical: 10, gap: 6, opacity: pressed ? 0.6 : 1 })}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{ minWidth: 54, height: 28, paddingHorizontal: 7, borderRadius: 6, backgroundColor: c.soft, alignItems: 'center', justifyContent: 'center' }}>
                <T mono size={11} numberOfLines={1}>{s.code}</T>
              </View>
              <T w="semi" size={14.5} style={{ flex: 1 }} numberOfLines={1}>{plain(s)}</T>
              <T w="bold" size={14}>{p.have}/{p.total}</T>
            </View>
            <Progress v={p.have / p.total} />
            <T mute size={12}>{p.missing.length ? `${p.missing.length} to go · about ${d.money(p.cost)}` : 'Complete!'}</T>
          </Pressable>
        ))}
        {list.length > 8 ? <MoreRows open={every} onPress={() => setEvery(!every)}>{`Show all ${list.length} sets`}</MoreRows> : null}
      </Panel>}
      <TcgCredit />
    </Screen>
  );
}

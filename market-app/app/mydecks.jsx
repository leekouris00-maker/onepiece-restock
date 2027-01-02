// Your decks (2 Dec 2026): Collection → Decks. Each deck shows its leader, what it's worth and how much of it you own.
import React, { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { useData, useTrack } from '../src/data';
import { useTheme } from '../src/theme';
import { Button, CardArt, Empty, EmptyState, Loading, Panel, T } from '../src/ui';
import { Screen } from '../src/screen';
import { Progress } from '../src/progress';
import { deckRows } from '../src/game';
import { useActiveDeck, useDecks } from '../src/decks';
import { toast } from '../src/toast';
import { forOwner } from '../src/setup';

export default function MyDecks() {
  useTrack('decks');
  const d = useData(), c = useTheme(), ds = useDecks(), act = useActiveDeck();
  const [busy, setBusy] = useState(false);
  const priced = useMemo(() => new Map(ds.decks.map(x => [x.id, deckRows(d, x)])), [ds.decks, d.cat, d.owned]);
  const make = async () => {
    if (busy) return; setBusy(true);
    try { const x = await ds.create(); router.push({ pathname: '/mydeck/[id]', params: { id: x.id, edit: '1' } }); }
    catch (e) { toast(e.message || String(e)); } finally { setBusy(false); }
  };
  return (
    <Screen max={900}>
      <Stack.Screen options={{ title: 'Decks' }} />
      <T mute size={14} style={{ marginBottom: 12 }}>The decks you play: every card, what the deck is worth, and what you still need.</T>
      {ds.local && d.session ? <T mute size={12} style={{ marginBottom: 10 }}>{forOwner('Decks are on this device until the decks database update (supabase/2026-12-02-decks.sql) is run.', 'Decks are saved on this device for now.')}</T> : null}
      {!ds.ready ? <Loading rows={3} art /> : null}
      {ds.ready && !ds.decks.length ? <EmptyState icon="layers-outline" title="No decks yet">Make one and paste its list, or save a winning deck from Market → Decks.</EmptyState> : null}
      <View style={{ gap: 12 }}>
        {ds.decks.map(x => {
          const p = priced.get(x.id), lead = p?.leader?.card;
          return (
            <Pressable key={x.id} onPress={() => router.push({ pathname: '/mydeck/[id]', params: { id: x.id } })} accessibilityRole="button"
              style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
              <Panel style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                <CardArt k={lead?.k} photo={lead ? d.photoOf(lead.k) : null} num={p?.leader?.num} width={62} />
                <View style={{ flex: 1, gap: 4 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <T w="bold" size={17} numberOfLines={1} style={{ flexShrink: 1 }}>{x.name}</T>
                    {act.id === x.id ? <View style={{ paddingHorizontal: 6, paddingVertical: 1, borderRadius: 4, backgroundColor: c.accentDim }}><T w="medium" size={11} style={{ color: c.accent, letterSpacing: 0.6 }}>ACTIVE</T></View> : null}
                  </View>
                  <T mute size={13} numberOfLines={1}>{[lead ? lead.n.replace(/\s*\(.*$/, '') : null, `${p?.count || 0} cards`].filter(Boolean).join(' · ')}</T>
                  {p && p.count ? <>
                    <T size={13}>{`Worth ${d.money(p.total)}`}{d.session ? <T mute size={13}>{` · you have ${p.have}/${p.count}`}</T> : null}</T>
                    {d.session ? <Progress v={p.have / p.count} h={5} /> : null}
                  </> : <T mute size={13}>No cards yet</T>}
                </View>
              </Panel>
            </Pressable>
          );
        })}
      </View>
      <Button icon="add" disabled={busy} onPress={make} style={{ marginTop: 16 }}>New deck</Button>
    </Screen>
  );
}

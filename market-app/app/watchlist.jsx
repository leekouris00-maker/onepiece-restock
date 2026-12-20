// Cards you follow without owning them, and the price alerts you set on them
import React from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { clean, useData, useTrack } from '../src/data';
import { useTheme } from '../src/theme';
import { Button, CardArt, Change, Empty, Note, Panel, T } from '../src/ui';
import { Screen } from '../src/screen';
import { versionTag } from '../src/find';
import { toast } from '../src/toast';
import { AlertList } from '../src/alerts';
import { PersonalDeals } from '../src/personalDeals';
import { DealHunter } from '../src/DealHunter';
import { deckStats, useGame } from '../src/game';
import { TcgCredit } from '../src/credit';

export default function Watchlist() {
  useTrack('watchlist');
  const d = useData(), c = useTheme();
  const { meta } = useGame();
  const ds = deckStats(meta);
  const list = d.favs.map(f => ({ f, card: d.card(f.card) })).filter(x => x.card)
    .sort((a, b) => (d.refPrice(b.card).usd ?? -1) - (d.refPrice(a.card).usd ?? -1));
  return (
    <Screen max={820}>
      <T mute size={13.5}>Cards you’re keeping an eye on. Star any card on its page, or a whole deck in Market → Decks; set a price alert on the card’s page.</T>
      {d.favLocal && d.session ? <Note style={{ marginTop: 12 }}>Your watchlist is saved on this device only for now. Once supabase/watchlist.sql has been run in Supabase, it saves to your account.</Note> : null}
      <View style={{ marginTop: 14, gap: 14 }}>
        <AlertList />
        <DealHunter />
        <PersonalDeals watched={list} />
        {!list.length ? <View style={{ gap: 12 }}>
          <Empty>Nothing on your watchlist yet.</Empty>
          <Button ghost icon="search" onPress={() => router.push('/search')}>Find a card</Button>
        </View> : <Panel style={{ gap: 4 }}>
          {list.map(({ f, card }) => {
            const r = d.refPrice(card), mv = d.move(card);
            return (
              <View key={f.card} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 }}>
                <Pressable onPress={() => router.push({ pathname: '/card/[k]', params: { k: card.k } })} accessibilityRole="button"
                  style={({ pressed }) => ({ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, opacity: pressed ? 0.6 : 1 })}>
                  <CardArt k={card.k} photo={d.photoOf(card.k)} num={card.num} width={40} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <T w="semi" size={14.5} numberOfLines={1}>{clean(card.n)}</T>
                    <T size={12.5} mute numberOfLines={1}>{[card.num, versionTag(d.cat, card)].filter(Boolean).join(' · ')}</T>
                    {ds.map.get(String(card.num || '').toUpperCase()) ? (() => { const st = ds.map.get(String(card.num).toUpperCase()); return (
                      <T size={12} style={{ color: c.up }} onPress={() => router.navigate({ pathname: '/market', params: { tab: 'decks', card: String(card.num).toUpperCase() } })}>
                        {`In ${st.decks} of ${ds.total} decklists${st.wins ? ` · ${st.wins} win${st.wins === 1 ? '' : 's'}` : ''}`}</T>); })() : null}
                    {f.below != null || f.above != null || f.deal_below != null ? <T size={12} style={{ color: c.accent }}>{[f.below != null && `alert below ${d.aud(Number(f.below))}`, f.above != null && `above ${d.aud(Number(f.above))}`, f.deal_below != null && `up to A$${Number(f.deal_below)} incl. postage · ${f.deal_nm ? "NM stated" : "raw"}`].filter(Boolean).join(' · ')}</T> : null}
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 2 }}>
                    <T w="bold" size={14.5}>{d.money(r.usd)}</T>
                    {mv != null ? <Change now={card.m} then={card.m / (1 + mv / 100)} aud={d.aud} size={12} pctOnly /> : <T size={11.5} mute>{r.src}</T>}
                  </View>
                </Pressable>
                <Pressable onPress={() => d.unFav(card.k).then(() => toast('Removed from watchlist', { action: { label: 'Undo', onPress: () => d.setFav(card.k, f) } }), e => toast(e.message))}
                  hitSlop={8} accessibilityLabel="Remove from watchlist" style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name="star" size={20} color={c.accent} />
                </Pressable>
              </View>
            );
          })}
        </Panel>}
        <TcgCredit style={{ marginTop: 0 }} />
        <T mute size={12}>Market price alerts use daily prices. eBay alerts use separate listing checks. Enable phone notifications in Profile on supported devices.</T>
      </View>
    </Screen>
  );
}

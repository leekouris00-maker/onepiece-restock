// Cards you follow without owning them, and the price alerts you set on them
import React from 'react';
import { Pressable, View } from 'react-native';
import { nameParts } from '../src/insight';
import { Lead } from '../src/lead';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { clean, useData, useTrack } from '../src/data';
import { useTheme } from '../src/theme';
import { Button, CardArt, Change, EmptyState, Info, Note, Panel, T } from '../src/ui';
import { Screen } from '../src/screen';
import { versionTag } from '../src/find';
import { toast } from '../src/toast';
import { AlertList } from '../src/alerts';
import { PersonalDeals } from '../src/personalDeals';
import { DealHunter } from '../src/DealHunter';
import { deckStats, useGame } from '../src/game';
import { TcgCredit } from '../src/credit';
import { priceOf } from '../src/shown';
export default function Watchlist() {
  useTrack('watchlist');
  const d = useData(), c = useTheme();
  const { meta } = useGame();
  const ds = deckStats(meta);
  const list = d.favs.map(f => ({ f, card: d.card(f.card) })).filter(x => x.card)
    .sort((a, b) => (d.refPrice(b.card).usd ?? -1) - (d.refPrice(a.card).usd ?? -1));
  const fell = list.filter(x => x.card.m != null && (d.move(x.card) ?? 0) <= -3).sort((a, b) => d.move(a.card) - d.move(b.card));
  return (
    <Screen max={820}>
      {/* what changed on the cards you want: the biggest drop of 3% or more this week (30 Dec 2026) */}
      {fell.length ? <Lead card={fell[0].card} title={`${fell.length === 1 ? 'A card you want is' : `${fell.length} cards you want are`} cheaper this week`}
        sub={`${nameParts(clean(fell[0].card.n))[0]} is down ${Math.abs(d.move(fell[0].card)).toFixed(0)}% to ${d.money(priceOf(fell[0].card))}.`} action="See the card" onPress={() => router.push({ pathname: '/card/[k]', params: { k: fell[0].card.k } })} /> : null}
      {d.favLocal && d.session ? <Note style={{ marginTop: 12 }}>Your watchlist is saved on this device only for now.</Note> : null}
      <View style={{ marginTop: 14, gap: 14 }}>
        <AlertList />
        <DealHunter />
        <PersonalDeals watched={list} />
        {!list.length ? <EmptyState icon="star-outline" title="Nothing on your watchlist yet" action="Find a card" actionIcon="search" onAction={() => router.push('/search')}>Star a card on its page and we’ll track its price here. Set a price and we’ll tell you when it gets there.</EmptyState> : <Panel style={{ gap: 4 }}>
          {list.map(({ f, card }) => {
            const r = d.refPrice(card), mv = d.move(card);
            return (
              <View key={f.card} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 }}>
                <Pressable onPress={() => router.push({ pathname: '/card/[k]', params: { k: card.k } })} accessibilityRole="button"
                  style={({ pressed }) => ({ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, opacity: pressed ? 0.6 : 1 })}>
                  <CardArt k={card.k} photo={d.photoOf(card.k)} num={card.num} width={40} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <T w="semi" size={14.5} numberOfLines={1}>{nameParts(clean(card.n))[0]}</T>
                    <T size={12.5} mute numberOfLines={2}>{[card.num, versionTag(d.cat, card)].filter(Boolean).join(' · ')}</T>
                    {ds.map.get(String(card.num || '').toUpperCase()) ? (() => { const st = ds.map.get(String(card.num).toUpperCase()); return (
                      <T size={12} style={{ color: c.up }} onPress={() => router.navigate({ pathname: '/market', params: { tab: 'decks', card: String(card.num).toUpperCase() } })}>
                        {`In ${st.decks} of ${ds.total} decklists${st.wins ? ` · ${st.wins} win${st.wins === 1 ? '' : 's'}` : ''}`}</T>); })() : null}
                    {f.below != null || f.above != null || f.deal_below != null ? <T size={12} style={{ color: c.accent }}>{[f.below != null && `alert below ${d.aud(Number(f.below))}`, f.above != null && `above ${d.aud(Number(f.above))}`, f.deal_below != null && `up to A$${Number(f.deal_below)} incl. postage · ${f.deal_nm ? "NM stated" : "raw"}`].filter(Boolean).join(' · ')}</T> : null}
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 2 }}>
                    <T w="bold" size={14.5}>{d.money(r.usd)}</T>
                    {mv != null ? <Change now={priceOf(card)} then={priceOf(card) / (1 + mv / 100)} aud={d.aud} size={12} pctOnly /> : r.src && !/^TCGplayer/.test(r.src) ? <T size={11.5} mute>{r.src}</T> : null}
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
        <Info label="How alerts work">Price alerts check the daily prices each morning. eBay deal alerts check new listings through the day. Turn phone notifications on in Profile, Settings.</Info>
      </View>
    </Screen>
  );
}

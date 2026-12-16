// One tournament decklist (from Market → Decks): the cards at today's prices, what you already own,
// and a star on each card to watch it. "Watch the deck" stars every card you aren't watching yet.
import React, { useState } from 'react';
import { Linking, Platform, Pressable, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { clean, useData, useTrack } from '../../src/data';
import { useTheme } from '../../src/theme';
import { Button, CardArt, Empty, Panel, T } from '../../src/ui';
import { Screen } from '../../src/screen';
import { Progress } from '../../src/progress';
import { setPref } from '../../src/prefs';
import { toast } from '../../src/toast';
import { haptic } from '../../src/haptic';
import { banInfo, deckDecks, deckRows, deckStats, deckText, deckWon, placeText, useGame, watchedNum } from '../../src/game';
import { eventName } from '../../src/decksview';
import { useDecks } from '../../src/decks';
import { TcgCredit } from '../../src/credit';
<<<<<<< HEAD
import { copyText } from '../../src/device';
=======
import { DeckShops } from '../../src/deckshops';
>>>>>>> origin/master

const pct = v => `${Math.round((v || 0) * 100)}%`;

export default function TopDeck() {
  useTrack('topdeck');
  const { id } = useLocalSearchParams();
  const d = useData(), c = useTheme();
  const { meta, game, ready, checking } = useGame();
  const [busy, setBusy] = useState(false);
  const ds = useDecks();
  const dk = deckDecks(meta).find(x => x.id === id);
  if (!ready || !d.cat || (!dk && checking)) return <Screen><T mute>Loading…</T></Screen>;
  if (!dk) return <Screen><Empty>This decklist has rolled off the list (we keep the last four weeks).</Empty>
    <Button ghost icon="layers-outline" onPress={() => router.replace({ pathname: '/market', params: { tab: 'decks' } })} style={{ marginTop: 12 }}>See the current top decks</Button></Screen>;

  const p = deckRows(d, dk), stats = deckStats(meta);
  const unwatched = p.rows.filter(r => r.card && !watchedNum(d, r.num));
  const lead = p.leader?.card;

  const toggle = async r => {
    const w = watchedNum(d, r.num);
    try {
      if (w) { await d.unFav(w.card); toast('Removed from watchlist', { action: { label: 'Undo', onPress: () => d.setFav(w.card, w).catch(e => toast(e.message)) } }); }
      else if (r.card) { await d.setFav(r.card.k, {}); haptic(); toast(`Watching ${clean(r.card.n).replace(/\s*\(.*$/, '')}`); }
    } catch (e) { toast(e.message || String(e)); }
  };
  const watchAll = async () => {
    setBusy(true);
    try {
      const added = await d.favMany(unwatched.map(r => r.card.k));
      haptic('success');
      toast(`Watching ${added.length} card${added.length === 1 ? '' : 's'} from this deck`, { action: { label: 'Undo', onPress: () => d.unFavMany(added).catch(e => toast(e.message)) } });
    } catch (e) { toast(e.message || String(e)); }
    setBusy(false);
  };
  const copy = async () => {
    try { await copyText(deckText(dk)); toast('Decklist copied (works in OPTCGSim)'); }
    catch { toast('Couldn’t copy on this device'); }
  };
  const toDeckPrice = () => { setPref('deckText', deckText(dk)); router.push('/deck'); };

  return (
    <Screen max={900}>
      <Stack.Screen options={{ title: dk.leader }} />
      <View style={{ flexDirection: 'row', gap: 16, alignItems: 'center' }}>
        <CardArt k={lead?.k} photo={lead ? d.photoOf(lead.k) : null} num={p.leader?.num} width={84} />
        <View style={{ flex: 1, gap: 4 }}>
          {deckWon(meta, dk) ? <View style={{ alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6, backgroundColor: c.accentDim }}><T size={11.5} w="bold" style={{ color: c.accent }}>WINNING DECK</T></View> : null}
          <T serif size={22}>{dk.leader}</T>
          <T mute size={13}>{`${placeText(dk.place)} of ${dk.players} · ${eventName(dk.event)}`}</T>
          <T mute size={12.5}>{[new Date(dk.date + 'T12:00:00').toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' }), dk.record ? `record ${dk.record}` : null, dk.player ? `by ${dk.player}` : null, dk.format].filter(Boolean).join(' · ')}</T>
        </View>
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 16 }}>
        <Box label={`Whole deck (${p.count} cards)`} value={d.money(p.total)} />
        {d.session ? <Box label="To finish it" value={d.money(p.finish)} strong /> : null}
      </View>
      {d.session ? <View style={{ gap: 6, marginTop: 12 }}>
        <T size={13} w="semi">{`You have ${p.have} of ${p.count} cards`}</T>
        <Progress v={p.count ? p.have / p.count : 0} />
      </View> : null}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 16 }}>
        <Button icon="star-outline" disabled={busy || !unwatched.length} onPress={watchAll} style={{ flexGrow: 1 }}>
          {unwatched.length ? `Watch the deck (${unwatched.length} card${unwatched.length === 1 ? '' : 's'})` : 'Watching every card'}
        </Button>
        <Button ghost icon="layers-outline" onPress={toDeckPrice} style={{ flexGrow: 1 }}>Open in Deck price</Button>
      </View>

      <Panel style={{ marginTop: 14, gap: 2 }}>
        {p.rows.map(r => {
          const w = !!watchedNum(d, r.num), s = stats.map.get(r.num), mv = r.card ? d.move(r.card) : null, ban = banInfo(game, r.num);
          return (
            <View key={r.num} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 }}>
              <Pressable onPress={() => r.card && router.push({ pathname: '/card/[k]', params: { k: r.card.k } })} accessibilityRole="button"
                style={({ pressed }) => ({ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, opacity: pressed ? 0.6 : 1, minWidth: 0 })}>
                <CardArt k={r.card?.k} photo={r.card ? d.photoOf(r.card.k) : null} num={r.num} width={34} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <T w="semi" size={14} numberOfLines={1}>{`${r.n}× ${r.card ? clean(r.card.n).replace(/\s*\(.*$/, '') : r.num}`}</T>
                  <T mute size={12} numberOfLines={1}>{[r.num, r.leader ? 'Leader' : null, r.n > 1 && r.each != null ? `${d.money(r.each)} each` : null, !r.leader && s && stats.total > 1 ? `in ${pct(s.rate)} of decks` : null].filter(Boolean).join(' · ')}</T>
                  {d.session && r.miss ? <T size={11.5} style={{ color: c.down }}>{`need ${r.miss}`}</T> : null}
                  {ban ? <T size={11.5} style={{ color: c.down }}>On the ban list</T> : null}
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <T w="bold" size={14}>{r.each == null ? '–' : d.money(r.each * r.n)}</T>
                  {mv != null ? <T size={11.5} style={{ color: mv >= 0 ? c.up : c.down }}>{`${mv >= 0 ? '▲' : '▼'}${Math.abs(mv).toFixed(0)}% 7d`}</T> : null}
                </View>
              </Pressable>
              <Pressable onPress={() => toggle(r)} disabled={!r.card} hitSlop={6} accessibilityRole="button"
                accessibilityLabel={w ? `Stop watching ${r.num}` : `Watch ${r.num}`} accessibilityState={{ selected: w }}
                style={{ width: 38, height: 38, alignItems: 'center', justifyContent: 'center', opacity: r.card ? 1 : 0.3 }}>
                <Ionicons name={w ? 'star' : 'star-outline'} size={20} color={w ? c.gold : c.mute} />
              </Pressable>
            </View>
          );
        })}
      </Panel>

      <DeckShops rows={p.rows} signedIn={!!d.session} />

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 14 }}>
        <Button ghost icon="add-circle-outline" onPress={async () => { try { const x = await ds.create({ name: `${dk.leader} (${eventName(dk.event)})`.slice(0, 60), cards: dk.cards }); toast('Saved to your decks', { action: { label: 'Open', onPress: () => router.push({ pathname: '/mydeck/[id]', params: { id: x.id } }) } }); } catch (e) { toast(e.message || String(e)); } }} style={{ flexGrow: 1 }}>Save to my decks</Button>
        <Button ghost icon="copy-outline" onPress={copy} style={{ flexGrow: 1 }}>Copy decklist</Button>
        <Button ghost icon="open-outline" onPress={() => Linking.openURL(dk.url)} style={{ flexGrow: 1 }}>Event on Limitless</Button>
      </View>
      <T mute size={11.5} style={{ marginTop: 12 }}>Priced at the cheapest English print of each card (TCGplayer market), times the copies played. Stars add that print to your watchlist; any version of the number counts as watched.</T>
      <TcgCredit />
    </Screen>
  );
}

function Box({ label, value, strong }) {
  const c = useTheme();
  return (
    <View style={{ flexGrow: 1, flexBasis: 140, borderRadius: 12, padding: 14, backgroundColor: strong ? c.accentDim : c.panel }}>
      <T size={12.5} mute>{label}</T>
      <T w="bold" size={20} style={[{ marginTop: 3 }, strong ? { color: c.accent } : null]}>{value}</T>
    </View>
  );
}

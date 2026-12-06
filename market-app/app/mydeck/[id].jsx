// One of your decks (2 Dec 2026): the leader, every card with how many the deck runs and how many you own,
// what it's worth and costs to finish. Edit by pasting a list (OPTCGSim, Limitless, "4x OP17-118"…).
import React, { useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { clean, useData, useTrack } from '../../src/data';
import { useTheme } from '../../src/theme';
import { Button, CardArt, Empty, Field, MenuItem, Sheet, T } from '../../src/ui';
import { Screen } from '../../src/screen';
import { useLayout } from '../../src/layout';
import { Progress } from '../../src/progress';
import { setPref } from '../../src/prefs';
import { banInfo, deckRows, deckText, useGame, watchedNum } from '../../src/game';
import { cardsFromText, deckCount, useDecks } from '../../src/decks';
import { deckNames } from '../../src/deckparse';
import { toast } from '../../src/toast';
import { haptic } from '../../src/haptic';

export default function MyDeck() {
  useTrack('deck_view');
  const { id, edit } = useLocalSearchParams();
  const d = useData(), c = useTheme(), ds = useDecks(), { game } = useGame();
  const x = ds.decks.find(y => y.id === id);
  const [editing, setEditing] = useState(false), [menu, setMenu] = useState(false);
  useEffect(() => { if (edit && x) setEditing(true); }, [edit, !!x]);
  const p = useMemo(() => (x ? deckRows(d, x) : null), [x, d.cat, d.owned]);
  const { inner } = useLayout(900), gap = 10, cols = Math.max(4, Math.min(8, Math.floor((inner + gap) / (104 + gap)))), w = Math.floor((inner - gap * (cols - 1)) / cols);

  if (!ds.ready) return <Screen><T mute>Loading…</T></Screen>;
  if (!x) return <Screen><Empty>This deck isn’t here any more.</Empty><Button ghost onPress={() => router.replace('/mydecks')} style={{ marginTop: 12 }}>Your decks</Button></Screen>;

  const lead = p.leader?.card, rest = p.rows.filter(r => !r.leader);
  const unwatched = p.rows.filter(r => r.card && !watchedNum(d, r.num));
  const copy = async () => { try { await navigator.clipboard.writeText(deckText(x)); toast(d.game === 'rb' ? 'Decklist copied' : 'Decklist copied (works in OPTCGSim)'); } catch { toast('Couldn’t copy on this device'); } };
  const watchAll = async () => {
    try { const added = await d.favMany(unwatched.map(r => r.card.k)); haptic('success'); toast(`Watching ${added.length} cards from ${x.name}`, { action: { label: 'Undo', onPress: () => d.unFavMany(added).catch(e => toast(e.message)) } }); }
    catch (e) { toast(e.message || String(e)); }
  };
  const del = async () => {
    try { const gone = await ds.remove(x.id); haptic('warn'); router.back(); toast(`Deleted “${gone.name}”. Your collection isn’t changed.`, { action: { label: 'Undo', onPress: () => ds.save(gone).catch(e => toast(e.message)) } }); }
    catch (e) { toast(e.message || String(e)); }
  };

  return (
    <Screen max={900}>
      <Stack.Screen options={{ title: x.name }} />
      <View style={{ flexDirection: 'row', gap: 16, alignItems: 'center' }}>
        <CardArt k={lead?.k} photo={lead ? d.photoOf(lead.k) : null} num={p.leader?.num} width={96} big />
        <View style={{ flex: 1, gap: 4 }}>
          <T serif size={24}>{x.name}</T>
          <T mute size={13.5}>{[lead ? clean(lead.n).replace(/\s*\(.*$/, '') : `No ${d.G.deck.lead.toLowerCase()} yet`, `${p.count} cards`].join(' · ')}</T>
          {p.count && (p.count < d.G.deck.size || p.count > (d.G.deck.max || d.G.deck.size)) ? <T size={12.5} style={{ color: c.gold }}>{p.count < d.G.deck.size ? `${d.G.deck.size - p.count} short of a full deck (${d.G.deck.whole})` : `${p.count - (d.G.deck.max || d.G.deck.size)} over a full deck (${d.G.deck.whole}${d.G.deck.max ? ', plus sideboard' : ''})`}</T> : null}
          {x.note ? <T mute size={13}>{x.note}</T> : null}
        </View>
      </View>

      {p.count ? <>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 16 }}>
          <Box label="Deck is worth" value={d.money(p.total)} />
          {d.session ? <Box label="To finish it" value={d.money(p.finish)} strong={p.finish > 0} /> : null}
        </View>
        {d.session ? <View style={{ gap: 6, marginTop: 12 }}>
          <T size={13} w="semi">{p.have >= p.count ? 'You own every card in this deck' : `You have ${p.have} of ${p.count} cards`}</T>
          <Progress v={p.count ? p.have / p.count : 0} />
        </View> : null}
      </> : null}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 16 }}>
        <Button icon="create-outline" onPress={() => setEditing(true)} style={{ flexGrow: 1 }}>{p.count ? 'Edit cards' : 'Add cards'}</Button>
        <Button ghost icon="ellipsis-horizontal" onPress={() => setMenu(true)} style={{ flexGrow: 1 }}>More</Button>
      </View>

      {rest.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap, rowGap: 14, marginTop: 18 }}>
        {rest.map(r => (
          <Pressable key={r.num} onPress={() => r.card && router.push({ pathname: '/card/[k]', params: { k: r.card.k } })} accessibilityRole="button"
            accessibilityLabel={`${r.n} × ${r.card ? clean(r.card.n) : r.num}${d.session && r.miss ? `, need ${r.miss} more` : ''}`} style={{ width: w, gap: 3 }}>
            <View style={{ opacity: d.session && r.have === 0 ? 0.45 : 1 }}>
              <CardArt k={r.card?.k} photo={r.card ? d.photoOf(r.card.k) : null} num={r.num} width={w} qty={r.n} />
            </View>
            <T size={12} w="semi" numberOfLines={1}>{r.card ? clean(r.card.n).replace(/\s*\(.*$/, '') : r.num}</T>
            <T size={11.5} mute numberOfLines={1}>{r.each == null ? r.num : `${d.money(r.each)} each`}</T>
            {d.session && r.miss ? <T size={11.5} w="semi" style={{ color: c.down }}>{`need ${r.miss}`}</T> : null}
            {banInfo(game, r.num) ? <T size={11} style={{ color: c.down }}>Ban list</T> : null}
          </Pressable>
        ))}
      </View> : !p.count ? <Empty>No cards yet. Tap Add cards and paste the list.</Empty> : null}

      {d.session && p.count ? <T mute size={11.5} style={{ marginTop: 14 }}>Faded cards are ones you don’t own yet. Any version of a card number in your collection counts.</T> : null}

      <EditSheet open={editing} x={x} onClose={() => { setEditing(false); if (edit) router.setParams({ edit: '' }); }} save={ds.save} />
      <Sheet open={menu} onClose={() => setMenu(false)} title={x.name}>
        {Platform.OS === 'web' ? <MenuItem icon="copy-outline" label="Copy decklist" sub="Pastes straight into OPTCGSim" onPress={() => { setMenu(false); copy(); }} /> : null}
        <MenuItem icon="layers-outline" label="Open in Deck price" sub="Cheapest way to finish it" onPress={() => { setMenu(false); setPref('deckText', deckText(x)); router.push('/deck'); }} />
        {unwatched.length ? <MenuItem icon="star-outline" label={`Watch every card (${unwatched.length})`} sub="Adds them to your watchlist" onPress={() => { setMenu(false); watchAll(); }} /> : null}
        <MenuItem icon="trash-outline" label="Delete deck" sub="Your collection isn’t changed" danger onPress={() => { setMenu(false); del(); }} />
      </Sheet>
    </Screen>
  );
}

function EditSheet({ open, x, onClose, save }) {
  const d = useData();
  const [name, setName] = useState(x.name), [text, setText] = useState(deckText(x)), [note, setNote] = useState(x.note || ''), [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setName(x.name); setText(deckText(x)); setNote(x.note || ''); } }, [open]);
  const cards = cardsFromText(text, d.byNum, d.game === 'rb' ? deckNames(d.cat) : null);
  const go = async () => {
    setBusy(true);
    try { await save({ ...x, name: name.trim() || 'My deck', cards, note: note.trim() }); haptic('success'); toast('Deck saved'); onClose(); }
    catch (e) { toast(e.message || String(e)); }
    setBusy(false);
  };
  return (
    <Sheet open={open} onClose={onClose} title="Edit deck"
      footer={<Button disabled={busy} onPress={go}>{busy ? 'Saving…' : `Save · ${deckCount(cards)} cards`}</Button>}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        <Field label="Name" value={name} onChangeText={setName} maxLength={60} style={{ flexBasis: '100%' }} />
        <Field label={d.game === 'rb' ? 'Cards (paste from Piltover Archive, TCG Arena or a chat)' : 'Cards (paste from OPTCGSim, Limitless or a chat)'} value={text} onChangeText={setText} multiline numberOfLines={10}
          placeholder={d.G.deck.eg} style={{ flexBasis: '100%' }} />
        <Field label="Notes (optional)" value={note} onChangeText={setNote} multiline maxLength={2000} style={{ flexBasis: '100%' }} placeholder="Tech choices, matchups…" />
      </View>
      <T mute size={12}>{`${cards.length} different cards, ${deckCount(cards)} in total. ${d.game === 'rb' ? 'Lines like “3 OGN-030”, “OGN-030 x3” or “3 Jinx, Demolitionist” all work.' : 'Lines like “4xOP17-118”, “4 OP17-118 Xebec” or “OP17-118 x4” all work.'}`}</T>
    </Sheet>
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

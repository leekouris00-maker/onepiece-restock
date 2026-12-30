// One of your decks (2 Dec 2026): the leader, every card with how many the deck runs and how many you own,
// what it's worth and costs to finish. Edit by pasting a list (OPTCGSim, Limitless, "4x OP17-118"…).
import React, { useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { clean, useData, useTrack } from '../../src/data';
import { useTheme } from '../../src/theme';
import { Button, CardArt, Empty, Field, Loading, MenuItem, Sheet, T } from '../../src/ui';
import { Screen } from '../../src/screen';
import { useLayout } from '../../src/layout';
import { Progress } from '../../src/progress';
import { setPref } from '../../src/prefs';
import { banInfo, deckRows, deckText, useGame, watchedNum } from '../../src/game';
import { cardsFromText, deckCount, useActiveDeck, useDecks } from '../../src/decks';
import { useUpgrades } from '../../src/yourdeck';
import { toast } from '../../src/toast';
import { haptic } from '../../src/haptic';
import { DeckShops } from '../../src/deckshops';

export default function MyDeck() {
  useTrack('deck_view');
  const { id, edit } = useLocalSearchParams();
  const d = useData(), c = useTheme(), ds = useDecks(), { game, meta } = useGame(), act = useActiveDeck();
  const x = ds.decks.find(y => y.id === id);
  const [editing, setEditing] = useState(false), [menu, setMenu] = useState(false);
  useEffect(() => { if (edit && x) setEditing(true); }, [edit, !!x]);
  const p = useMemo(() => (x ? deckRows(d, x) : null), [x, d.cat, d.owned]);
  // 19 Dec 2026: one deck can be your active deck; Market › Meta flags possible upgrades for it
  const isActive = !!x && act.id === x.id;
  const up = useUpgrades(isActive ? x : null, meta, game);
  const { inner } = useLayout(900), gap = 10, cols = Math.max(4, Math.min(8, Math.floor((inner + gap) / (104 + gap)))), w = Math.floor((inner - gap * (cols - 1)) / cols);

  if (!ds.ready) return <Screen><Loading rows={8} art /></Screen>;
  if (!x) return <Screen><Empty>This deck isn’t here any more.</Empty><Button ghost onPress={() => router.replace('/mydecks')} style={{ marginTop: 12 }}>Your decks</Button></Screen>;

  const lead = p.leader?.card, rest = p.rows.filter(r => !r.leader);
  const unwatched = p.rows.filter(r => r.card && !watchedNum(d, r.num));
  const copy = async () => { try { await navigator.clipboard.writeText(deckText(x)); toast('Decklist copied (works in OPTCGSim)'); } catch { toast('Couldn’t copy on this device'); } };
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
          <T mute size={13.5}>{[lead ? clean(lead.n).replace(/\s*\(.*$/, '') : 'No leader yet', `${p.count} cards`].join(' · ')}</T>
          {p.count && p.count !== 51 ? <T size={12.5} style={{ color: c.gold }}>{p.count < 51 ? `${51 - p.count} short of a full deck (1 leader + 50)` : `${p.count - 51} over a full deck (1 leader + 50)`}</T> : null}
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

      {d.session && p.count ? (isActive ? <Pressable onPress={() => router.navigate({ pathname: '/market', params: { tab: 'meta' } })} accessibilityRole="button" accessibilityLabel="Your active deck: see possible upgrades in Meta"
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 12, padding: 12, borderRadius: 8, backgroundColor: c.accentDim, opacity: pressed ? 0.8 : 1 })}>
        <T w="medium" size={11} style={{ color: c.accent, letterSpacing: 0.6 }}>ACTIVE</T>
        <T size={13.5} style={{ flex: 1 }}>{up && up.status === 'ok' && up.ups.length ? `${up.ups.length} possible upgrade${up.ups.length === 1 ? '' : 's'} from the meta` : 'Your active deck. Meta checks it for upgrades'}</T>
        <T size={13} w="semi" style={{ color: c.accent }}>See ›</T>
      </Pressable> : <Button ghost icon="radio-button-off" onPress={() => { act.set(x.id); haptic('success'); toast(`${x.name} is your active deck. Meta will flag possible upgrades`); }} style={{ marginTop: 12 }}>Set as active deck</Button>) : null}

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

      {p.count ? <DeckShops rows={p.rows} signedIn={!!d.session} style={{ marginTop: 18 }} /> : null}

      {d.session && p.count ? <T mute size={11.5} style={{ marginTop: 14 }}>Faded cards are ones you don’t own yet. Any version of a card number in your collection counts.</T> : null}

      <EditSheet open={editing} x={x} onClose={() => { setEditing(false); if (edit) router.setParams({ edit: '' }); }} save={ds.save} />
      <Sheet open={menu} onClose={() => setMenu(false)} title={x.name}>
        {Platform.OS === 'web' ? <MenuItem icon="copy-outline" label="Copy decklist" sub="Pastes straight into OPTCGSim" onPress={() => { setMenu(false); copy(); }} /> : null}
        <MenuItem icon="layers-outline" label="Open in Deck price" sub="Cheapest way to finish it" onPress={() => { setMenu(false); setPref('deckText', deckText(x)); router.push('/deck'); }} />
        {unwatched.length ? <MenuItem icon="star-outline" label={`Watch every card (${unwatched.length})`} sub="Adds them to your watchlist" onPress={() => { setMenu(false); watchAll(); }} /> : null}
        {isActive ? <MenuItem icon="close-circle-outline" label="Stop using as active deck" sub="Meta stops flagging upgrades for it" onPress={() => { setMenu(false); act.set(''); toast('No active deck now'); }} /> : null}
        <MenuItem icon="trash-outline" label="Delete deck" sub="Your collection isn’t changed" danger onPress={() => { setMenu(false); del(); }} />
      </Sheet>
    </Screen>
  );
}

function EditSheet({ open, x, onClose, save }) {
  const d = useData();
  const [name, setName] = useState(x.name), [text, setText] = useState(deckText(x)), [note, setNote] = useState(x.note || ''), [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setName(x.name); setText(deckText(x)); setNote(x.note || ''); } }, [open]);
  const cards = cardsFromText(text, d.byNum);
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
        <Field label="Cards (paste from OPTCGSim, Limitless or a chat)" value={text} onChangeText={setText} multiline numberOfLines={10}
          placeholder={'1xOP17-039\n4xOP17-118\n4xOP17-046\n…'} style={{ flexBasis: '100%' }} />
        <Field label="Notes (optional)" value={note} onChangeText={setNote} multiline maxLength={2000} style={{ flexBasis: '100%' }} placeholder="Tech choices, matchups…" />
      </View>
      <T mute size={12}>{`${cards.length} different cards, ${deckCount(cards)} in total. Lines like “4xOP17-118”, “4 OP17-118 Xebec” or “OP17-118 x4” all work.`}</T>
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

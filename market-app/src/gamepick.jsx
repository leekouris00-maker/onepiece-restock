// Game switcher (7 Dec 2026): One Piece or Riftbound. Picking one switches the whole app to that game: prices,
// sets, search, your collection, watchlist and sales. Nothing is deleted: each game keeps its own rows.
// GameSwitch is the small "One Piece ▾" pill (Home top bar, the computer sidebar, Market); GameSheet the chooser.
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { GAMES, gameOfKey, useData } from './data';
import { useTheme } from './theme';
import { Sheet, T } from './ui';
import { haptic } from './haptic';
import { toast } from './toast';

const ABOUT = {
  op: 'Every English and Japanese set and promo, the scanner, decks, the meta, restocks and eBay deals',
  rb: 'League of Legends TCG: every set, promo and sealed product with TCGplayer prices, your collection and watchlist',
};
// a plain two-letter mark for each game (no game artwork)
function Mark({ id, size = 38 }) {
  const c = useTheme();
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.26, alignItems: 'center', justifyContent: 'center',
      backgroundColor: id === 'rb' ? '#1b2a3a' : '#2e2414', borderWidth: 1, borderColor: id === 'rb' ? '#3d6b8f' : '#7a5a24' }}>
      <T w="semi" size={size * 0.36} style={{ color: id === 'rb' ? '#9fd3ff' : c.brand, letterSpacing: -0.3 }}>{id === 'rb' ? 'RB' : 'OP'}</T>
    </View>
  );
}

export function GameSheet({ open, onClose }) {
  const d = useData(), c = useTheme();
  const pick = id => {
    onClose();
    if (id === d.game) return;
    haptic('success');
    d.setGame(id);
    toast(`Switched to ${GAMES[id].name}`);
  };
  return (
    <Sheet open={open} onClose={onClose} title="Which game?" maxWidth={460}>
      {['op', 'rb'].map(id => {
        const sel = d.game === id;
        return (
          <Pressable key={id} onPress={() => pick(id)} accessibilityRole="radio" accessibilityState={{ selected: sel }} accessibilityLabel={GAMES[id].name}
            style={({ pressed, hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14, borderRadius: 12, borderWidth: 1,
              borderColor: sel ? c.edge : c.line, backgroundColor: sel ? c.soft : pressed || hovered ? c.soft : 'transparent' })}>
            <Mark id={id} />
            <View style={{ flex: 1, gap: 3 }}>
              <T w="semi" size={16}>{GAMES[id].name}</T>
              <T mute size={12.5}>{ABOUT[id]}</T>
            </View>
            <Ionicons name={sel ? 'checkmark-circle' : 'ellipse-outline'} size={22} color={sel ? c.ink : c.edge} />
          </Pressable>
        );
      })}
      <T mute size={12.5} style={{ marginTop: 2, marginBottom: 14 }}>Each game keeps its own collection, watchlist and sales. Switching back brings them straight back.</T>
    </Sheet>
  );
}

// "One Piece ▾": opens the chooser. small = the phone top bar.
export function GameSwitch({ small, style }) {
  const d = useData(), c = useTheme();
  const [open, setOpen] = useState(false);
  return <>
    <Pressable onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={`Game: ${d.G.name}. Change game`} hitSlop={6}
      style={({ pressed, hovered }) => [{ flexDirection: 'row', alignItems: 'center', gap: 6, height: small ? 30 : 34, paddingLeft: 4, paddingRight: 10, borderRadius: 17,
        borderWidth: 1, borderColor: c.edge, backgroundColor: pressed || hovered ? c.soft : 'transparent' }, style]}>
      <Mark id={d.game} size={small ? 22 : 26} />
      <T w="medium" size={small ? 13 : 13.5}>{d.G.short}</T>
      <Ionicons name="chevron-down" size={14} color={c.mute} />
    </Pressable>
    <GameSheet open={open} onClose={() => setOpen(false)} />
  </>;
}

// Pages that show someone else's cards (a shared group, a trade list, a store): their cards may be One Piece,
// Riftbound or both. If none are in the game you're in, the page switches to theirs; if both, a note offers it.
export function useFollowGame(keys) {
  const d = useData();
  const n = { op: 0, rb: 0 };
  for (const k of keys || []) n[gameOfKey(k)]++;
  const other = d.game === 'rb' ? 'op' : 'rb';
  const ready = !!keys;
  React.useEffect(() => {
    if (ready && !n[d.game] && n[other]) { d.setGame(other); toast(`Showing ${GAMES[other].name} cards`); }
  }, [ready, n.op, n.rb]);
  return { other, otherCount: n[d.game] ? n[other] : 0 };
}
export function OtherGameNote({ other, count, style }) {
  const d = useData(), c = useTheme();
  if (!count) return null;
  return (
    <Pressable onPress={() => { haptic(); d.setGame(other); }} accessibilityRole="button"
      style={[{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: c.edge }, style]}>
      <Mark id={other} size={26} />
      <T size={13.5} style={{ flex: 1 }}>Also {count} {GAMES[other].name} {count === 1 ? 'item' : 'items'}</T>
      <T w="semi" size={13.5}>Show ›</T>
    </Pressable>
  );
}

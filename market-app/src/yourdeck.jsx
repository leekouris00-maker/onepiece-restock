// Market › Meta → Your deck (19 Dec 2026): pick the deck you're playing as your active deck, and see the cards the
// published lists for its leader run that yours doesn't, each with the card of yours it could replace.
// The rules are in src/upgrades.js. Free accounts see the first FREE_UPS while Pro is on.
import React, { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { clean, useData } from './data';
import { useTheme } from './theme';
import { Button, CardArt, Chip, MenuItem, Panel, Sheet, Skel, T } from './ui';
import { ChipRow } from './screen';
import { usePlan } from './earn';
import { ProNote, lockedFor } from './buy';
import { banInfo, copiesText, deckRows, playableOf, shortLeader } from './game';
import { useActiveDeck } from './decks';
import { deckUpgrades } from './upgrades';
import { toast } from './toast';
import { priceOf } from './shown';
export const FREE_UPS = 2;
// the card's plain name: no "(Alternate Art)" or "[Finalist]" tail
const plain = (d, num) => { const x = playableOf(d, num); return x ? clean(x.n).replace(/\s*[([].*$/, '') || num : num; };

// the active deck's possible upgrades, or null when there's no active deck (also used by the deck page)
export function useUpgrades(deck, meta, game) {
  const d = useData();
  return useMemo(() => {
    if (!deck || !meta) return null;
    const leader = deckRows(d, deck).leader;
    return deckUpgrades(meta, deck.cards, leader ? leader.num : '', num => !!(banInfo(game, num) || {}).banned);
  }, [deck, meta, game, d.cat]);
}

export function YourDeck({ meta, game, onCard }) {
  const d = useData(), c = useTheme();
  const act = useActiveDeck();
  const up = useUpgrades(act.deck, meta, game);
  const locked = lockedFor(usePlan(d.session));
  const [picking, setPicking] = useState(false);
  if (!act.ready) return <Skel h={176} r={12} />;          // holds its place, so what's under it doesn't move
  const withCards = act.decks.filter(x => x.cards.length);
  const pick = x => { act.set(x.id); setPicking(false); toast(`${x.name} is your active deck`); };

  if (!act.deck) return (
    <Panel title="Your deck">
      {!withCards.length ? <>
        <T mute size={13.5}>Add the deck you play and set it as active. We’ll tell you when the lists doing well with your leader run a card yours doesn’t, and which of your cards it could replace.</T>
        <Button ghost icon="add" onPress={() => router.push('/mydecks')}>Add your deck</Button>
      </> : <>
        <T mute size={13.5}>Which deck are you playing? Set it as active and we’ll flag possible upgrades for it.</T>
        <ChipRow>{withCards.map(x => <Chip key={x.id} onPress={() => pick(x)}>{x.name}</Chip>)}</ChipRow>
      </>}
    </Panel>
  );

  const x = act.deck, lead = deckRows(d, x).leader, who = up && up.leader ? shortLeader(up.leader.name) : '';
  const shown = up ? up.ups.slice(0, locked ? FREE_UPS : up.ups.length) : [], more = up ? up.ups.length - shown.length : 0;
  const lists = n => `${n} of ${up.leader.lists} ${who} lists`;
  return (
    <Panel title="Your deck" right={<Pressable onPress={() => setPicking(true)} accessibilityRole="button" accessibilityLabel="Change your active deck" hitSlop={8}><T size={12.5} w="semi" style={{ color: c.accent }}>Change</T></Pressable>}>
      <Pressable onPress={() => router.push({ pathname: '/mydeck/[id]', params: { id: x.id } })} accessibilityRole="button" accessibilityLabel={`Open ${x.name}`}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, opacity: pressed ? 0.6 : 1 })}>
        <CardArt k={lead?.card?.k} num={lead?.num} width={38} noZoom />
        <View style={{ flex: 1, minWidth: 0 }}>
          <T w="semi" size={15} numberOfLines={1}>{x.name}</T>
          <T mute size={12} numberOfLines={1}>{['Active', up && up.status === 'ok' && up.core.all ? `${up.core.have} of ${up.core.all} core ${who} cards` : null].filter(Boolean).join(' · ')}</T>
        </View>
        <Ionicons name="chevron-forward" size={14} color={c.mute} />
      </Pressable>

      {!up ? null
        : up.status === 'noleader' ? <T mute size={13.5}>This deck has no leader card yet, so there’s nothing to compare it with. Open it and add the leader.</T>
        : up.status === 'nolists' ? <T mute size={13.5}>No decklists for this leader have been published in online events in the last {Math.round(up.days / 7)} weeks, so there’s nothing to compare yours with yet.</T>
        : up.status === 'few' ? <T mute size={13.5}>{`Only ${up.leader.lists} ${who} decklist${up.leader.lists === 1 ? ' has' : 's have'} been published in the last ${Math.round(up.days / 7)} weeks. That’s too few to call any card an upgrade; we’ll flag them once there are 5.`}</T>
        : !up.ups.length ? <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}><Ionicons name="checkmark-circle" size={20} color={c.accent} /><T size={14} style={{ flex: 1 }}>{`No upgrades to flag: your list already runs what most ${who} lists run.`}</T></View>
        : <>
          <T w="semi" size={14.5} style={{ marginTop: 4 }}>{`${up.ups.length} possible upgrade${up.ups.length === 1 ? '' : 's'}`}</T>
          {shown.map(u => { const card = playableOf(d, u.num); return (
            <Pressable key={u.num} onPress={() => onCard(u.num)} accessibilityRole="button" accessibilityLabel={`Possible upgrade: ${plain(d, u.num)}`}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, opacity: pressed ? 0.6 : 1 })}>
              <CardArt k={card?.k} num={u.num} width={38} noZoom />
              <View style={{ flex: 1, minWidth: 0 }}>
                <T size={14} w="semi" numberOfLines={1}>{plain(d, u.num)}</T>
                <T mute size={11.5} numberOfLines={2}>{[`In ${lists(u.inLists)}`, copiesText(u.copies) ? `usually ${copiesText(u.copies)}` : null, u.rising ? 'showing up more' : null].filter(Boolean).join(' · ')}</T>
                {u.out ? <T size={12} numberOfLines={2}><T size={12} style={{ color: c.accent }}>In place of </T>{`${plain(d, u.out.num)} `}<T mute size={11.5}>{u.out.banned ? '(banned)' : `(you run ${u.out.n} · ${u.out.inLists ? `in ${lists(u.out.inLists)}` : `rarely in ${who} lists`})`}</T></T>
                  : <T size={12} style={{ color: c.accent }}>{`Your deck is ${up.short} short of 51, so there’s room for it`}</T>}
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <T size={13} w="semi">{card && priceOf(card) != null ? d.money(priceOf(card)) : ''}</T>
                <Ionicons name="chevron-forward" size={14} color={c.mute} />
              </View>
            </Pressable>
          ); })}
          {more > 0 ? <ProNote>{`${more} more possible upgrade${more === 1 ? '' : 's'} for this deck, with Pro`}</ProNote> : null}
        </>}
      {up && up.status === 'ok' ? <T mute size={11.5}>{`Compared with ${up.leader.lists} published ${who} decklists from online events over the last ${Math.round(up.days / 7)} weeks. A suggestion from what others run, not a rule: your tech choices are yours.`}</T> : null}

      <Sheet open={picking} onClose={() => setPicking(false)} title="Active deck">
        {withCards.map(y => <MenuItem key={y.id} icon={y.id === x.id ? 'radio-button-on' : 'radio-button-off'} label={y.name} sub={`${y.cards.reduce((s, r) => s + r[1], 0)} cards`} onPress={() => pick(y)} />)}
        <MenuItem icon="close-circle-outline" label="No active deck" sub="Stops the upgrade suggestions" onPress={() => { act.set(''); setPicking(false); }} />
        <MenuItem icon="layers-outline" label="Your decks" sub="Add or edit a deck" onPress={() => { setPicking(false); router.push('/mydecks'); }} />
      </Sheet>
    </Panel>
  );
}

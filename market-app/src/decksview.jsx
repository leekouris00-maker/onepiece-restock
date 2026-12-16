// Top decks (Dec 2026): the decklists that topped recent tournaments in the current format, newest first,
// with the leaders that are climbing. Market → Decks. Data: meta.json "decks" (meta_radar.py, daily, Limitless TCG).
import React, { useEffect, useMemo, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { clean, useData, useTrack } from './data';
import { useTheme } from './theme';
import { CardArt, Chip, Empty, EmptyState, Panel, T } from './ui';
import { ChipRow } from './screen';
import { cardsFor, deckDecks, deckRows, deckWon, nameFor, placeText, retryMeta, useGame, watchedNum } from './game';

const pct = v => `${Math.round((v || 0) * 100)}%`;
const shortDate = iso => new Date(iso + 'T12:00:00').toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });
// "[OP18] ChinoizeCup #142 MONDAY" → "ChinoizeCup #142"
export const eventName = s => String(s || '').replace(/^\s*\[[^\]]*\]\s*/, '').replace(/\s+(MONDAY|TUESDAY|WEDNESDAY|THURSDAY|FRIDAY|SATURDAY|SUNDAY)$/i, '');

export function DecksView({ cardFilter, clearCard, leadFilter }) {
  const d = useData(), c = useTheme();
  const { meta, metaFailed, checking, ready } = useGame();
  useTrack('decks');
  const [lead, setLead] = useState(leadFilter ? String(leadFilter) : '');
  useEffect(() => { if (leadFilter) { setLead(String(leadFilter)); setShow('all'); } }, [leadFilter]);
  // 15 Dec 2026: meta.json keeps every published list of the last 4 weeks; "Placed well" = top 8 of a 16+ player
  // event, top 4 of 8-15, the winner of anything smaller. Opens on that when there are any.
  const all = deckDecks(meta);
  const anyTop = all.some(x => x.top);
  const [show, setShow] = useState(cardFilter || leadFilter ? 'all' : '');
  const mode = show || (anyTop ? 'top' : 'all');
  const leaders = (meta?.leaders || []).filter(l => l.lists > 0 || l.top8 > 0);
  const byLead = useMemo(() => { const m = new Map(); for (const x of all) m.set(x.leader, (m.get(x.leader) || 0) + 1); return [...m.entries()].sort((a, b) => b[1] - a[1]); }, [all]);
  const climbing = leaders.filter(l => l.share > l.prev + 0.02).sort((a, b) => (b.share - b.prev) - (a.share - a.prev)).slice(0, 4);
  const cf = cardFilter ? String(cardFilter).toUpperCase() : '';
  const shown = all.filter(x => (!lead || x.leader === lead) && (mode === 'all' || (mode === 'won' ? deckWon(meta, x) : x.top !== false)) && (!cf || x.cards.some(([n]) => n === cf)));
  const [more, setMore] = useState(40);
  const priced = useMemo(() => new Map(all.map(x => [x.id, deckRows(d, x)])), [all, d.cat, d.owned]);

  if (!ready || (!all.length && checking)) return <T mute style={{ marginTop: 14 }}>Loading…</T>;
  if (!all.length) return (
    <View style={{ gap: 12, marginTop: 14 }}>
      {metaFailed ? <EmptyState icon="cloud-offline-outline" title="Decklists didn’t load" action="Try again" actionIcon="refresh" onAction={retryMeta}>Check your connection and try again.</EmptyState>
        : <EmptyState icon="layers-outline" title="No decklists right now">No online tournament has published a decklist in the last four weeks. We check every morning.</EmptyState>}
    </View>
  );

  return (
    <View style={{ gap: 14, marginTop: 14 }}>
      <T mute size={13.5}>{`Every public decklist from online tournaments${meta.format ? ` in the ${meta.format} format` : ''} over the last four weeks, newest first. Tap one for the full list and star the cards you want to watch.`}</T>

      {climbing.length ? <Panel title="Climbing" right={<T mute size={12}>vs the 2 weeks before</T>}>
        {climbing.map(l => (
          <Pressable key={l.name} onPress={() => setLead(lead === l.name ? '' : l.name)} accessibilityRole="button"
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, opacity: pressed ? 0.6 : 1 })}>
            <T size={14} w="semi" style={{ flex: 1 }} numberOfLines={1}>{l.name}</T>
            <T mute size={12.5}>{[l.wins ? `${l.wins} win${l.wins === 1 ? '' : 's'}` : null, `${l.top8} top ${meta.top}`].filter(Boolean).join(' · ')}</T>
            <T size={13} w="semi" style={{ width: 92, textAlign: 'right', color: c.up }}>{`${pct(l.prev)} → ${pct(l.share)}`}</T>
          </Pressable>
        ))}
      </Panel> : null}

      {cf ? <Pressable onPress={clearCard} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: 10, backgroundColor: c.soft }}>
        <CardArt k={cardsFor(d, cf)[0]?.k} num={cf} width={24} />
        <T size={13.5} style={{ flex: 1 }}>{`Decks playing ${nameFor(d, cf)} (${cf})`}</T>
        <Ionicons name="close" size={18} color={c.mute} />
      </Pressable> : null}

      <ChipRow>
        {anyTop ? <Chip on={mode === 'top'} onPress={() => setShow('top')}>Placed well</Chip> : null}
        {all.some(x => deckWon(meta, x)) ? <Chip on={mode === 'won'} onPress={() => setShow('won')}>Winners</Chip> : null}
        <Chip on={mode === 'all'} onPress={() => setShow('all')}>{`All ${all.length}`}</Chip>
        <View style={{ width: 1, backgroundColor: c.line, marginHorizontal: 2 }} />
        {byLead.slice(0, 12).map(([name, n]) => (
          <Chip key={name} on={lead === name} onPress={() => setLead(lead === name ? '' : name)}>{`${name} ${n}`}</Chip>
        ))}
      </ChipRow>

      {!shown.length ? <Empty>No decklists match.</Empty> : <Panel style={{ gap: 2 }}>
        {shown.slice(0, more).map(x => <DeckRow key={x.id} dk={x} p={priced.get(x.id)} />)}
        {shown.length > more ? <Pressable onPress={() => setMore(more + 40)} style={{ paddingVertical: 8 }}><T size={13} w="semi" style={{ color: c.accent }}>{`Show more (${shown.length - more} left)`}</T></Pressable> : null}
      </Panel>}

      <Pressable onPress={() => Linking.openURL(meta.source_url)}>
        <T mute size={11.5}>{`Data: Limitless TCG, ${meta.events} online events. Only public decklists are shown (most big cups publish each player’s leader but not the list), so some winners are missing; official paper events aren’t included. Updated ${new Date(meta.updated).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })}.`}</T>
      </Pressable>
    </View>
  );
}

function DeckRow({ dk, p }) {
  const d = useData(), c = useTheme();
  const { meta } = useGame();
  const watching = dk.cards.filter(([n]) => watchedNum(d, n)).length;
  const lk = p?.leader?.card;
  return (
    <Pressable onPress={() => router.push({ pathname: '/topdeck/[id]', params: { id: dk.id } })} accessibilityRole="button"
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 9, opacity: pressed ? 0.6 : 1 })}>
      <CardArt k={lk?.k} photo={lk ? d.photoOf(lk.k) : null} num={p?.leader?.num} width={40} />
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          {deckWon(meta, dk) ? <View style={{ paddingHorizontal: 7, paddingVertical: 1, borderRadius: 6, backgroundColor: c.accentDim }}><T size={11} w="bold" style={{ color: c.accent }}>WON</T></View> : null}
          <T w="semi" size={14.5} numberOfLines={1} style={{ flexShrink: 1 }}>{dk.leader}</T>
        </View>
        <T mute size={12.5} numberOfLines={1}>{`${placeText(dk.place)} of ${dk.players} · ${eventName(dk.event)} · ${shortDate(dk.date)}`}</T>
        {watching ? <T size={12} style={{ color: c.gold }}>{`${watching} card${watching === 1 ? '' : 's'} you watch`}</T> : null}
      </View>
      <View style={{ alignItems: 'flex-end', gap: 2 }}>
        <T w="bold" size={14.5}>{p && p.total ? d.money(p.total) : '–'}</T>
        {p && d.session ? <T mute size={11.5}>{`have ${p.have}/${p.count}`}</T> : null}
      </View>
    </Pressable>
  );
}

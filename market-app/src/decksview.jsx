// Top decks (Dec 2026): the decklists that topped recent tournaments in the current format, newest first,
// with the leaders that are climbing. Market → Decks. Data: meta.json "decks" (meta_radar.py, daily, Limitless TCG).
import React, { useEffect, useMemo, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { clean, useData, useTrack } from './data';
import { useTheme } from './theme';
import { CardArt, Chip, Empty, EmptyState, Info, Loading, Panel, T } from './ui';
import { ChipRow } from './screen';
import { cardsFor, deckDecks, deckRows, deckWon, nameFor, placeText, retryMeta, useGame, watchedNum } from './game';
import { Lead } from './lead';
import { deckLead, leaderRows } from './insight';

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
  // 30 Dec 2026: opens on one row per leader. It used to open on every list, so the same deck filled the page.
  const mode = show || (anyTop ? 'leaders' : 'all');
  const byLead = useMemo(() => (meta && d.cat ? leaderRows(d, meta) : []), [meta, d.cat, d.owned]);
  const best = useMemo(() => deckLead(byLead), [byLead]);
  const cf = cardFilter ? String(cardFilter).toUpperCase() : '';
  const shown = all.filter(x => (!lead || x.leader === lead) && (mode === 'all' || (mode === 'won' ? deckWon(meta, x) : x.top !== false)) && (!cf || x.cards.some(([n]) => n === cf)));
  const [more, setMore] = useState(15);
  const pick = name => { setLead(name); setShow('top'); setMore(15); };
  const priced = useMemo(() => new Map(all.map(x => [x.id, deckRows(d, x)])), [all, d.cat, d.owned]);

  if (!ready || (!all.length && checking)) return <Loading rows={6} art style={{ marginTop: 14 }} />;
  if (!all.length) return (
    <View style={{ gap: 12, marginTop: 14 }}>
      {metaFailed ? <EmptyState icon="cloud-offline-outline" title="Decklists didn’t load" action="Try again" actionIcon="refresh" onAction={retryMeta}>Check your connection and try again.</EmptyState>
        : <EmptyState icon="layers-outline" title="No decklists right now">No online tournament has published a decklist in the last four weeks. We check every morning.</EmptyState>}
    </View>
  );

  return (
    <View style={{ gap: 14, marginTop: 14 }}>
      {/* the one deck worth a look for you: the closest to finished, else the cheapest that placed (src/insight.js) */}
      {best && !cf && !lead ? <Lead card={cardsFor(d, best.dk.deck_id || best.dk.key)[0]}
        title={best.kind === 'have' ? `You own every card in a ${best.name} deck that placed` : best.kind === 'near' ? `You’re ${d.money(best.finish)} from a ${best.name} deck that placed` : `${best.name} is the cheapest deck that’s placing`}
        sub={best.kind === 'cheap' ? `${d.money(best.total)} for all ${best.dk.cards.reduce((n, x) => n + x[1], 0)} cards, cheapest prints. ${placeText(best.dk.place)} of ${best.dk.players} at ${eventName(best.dk.event)}.`
          : `You own ${best.have} of its ${best.count} cards. ${placeText(best.dk.place)} of ${best.dk.players} at ${eventName(best.dk.event)}, ${shortDate(best.dk.date)}.`}
        action="See the list" onPress={() => router.push({ pathname: '/topdeck/[id]', params: { id: best.dk.id } })} /> : null}

      {cf ? <Pressable onPress={clearCard} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: 8, backgroundColor: c.soft }}>
        <CardArt k={cardsFor(d, cf)[0]?.k} num={cf} width={24} />
        <T size={13.5} style={{ flex: 1 }}>{`Decks playing ${nameFor(d, cf)} (${cf})`}</T>
        <Ionicons name="close" size={18} color={c.mute} />
      </Pressable> : null}

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ flex: 1, minWidth: 0 }}><ChipRow>
          {anyTop && !lead && !cf ? <Chip on={mode === 'leaders'} onPress={() => setShow('leaders')}>By leader</Chip> : null}
          {lead ? <Chip on onPress={() => { setLead(''); setShow(''); }}>{`${lead}  ×`}</Chip> : null}
          {anyTop ? <Chip on={mode === 'top' || (mode === 'leaders' && !!(lead || cf))} onPress={() => setShow('top')}>Placed well</Chip> : null}
          {all.some(x => deckWon(meta, x)) ? <Chip on={mode === 'won'} onPress={() => setShow('won')}>Winners</Chip> : null}
          <Chip on={mode === 'all'} onPress={() => setShow('all')}>{`All ${all.length}`}</Chip>
        </ChipRow></View>
        <Info title="About these decks">{`Every public decklist from online tournaments${meta.format ? ` in the ${meta.format} format` : ''} over the last four weeks. “Placed well” is top 8 of an event with 16 or more players. Prices use the cheapest print of each card. The share is how often a leader reached the top ${meta.top} in the last ${meta.window_days} days, against the ${meta.window_days} days before.`}</Info>
      </View>

      {mode === 'leaders' && !lead && !cf ? <Panel style={{ gap: 0, paddingVertical: 6 }}>
        {byLead.map((r, i) => <LeaderRow key={r.name} r={r} first={!i} signed={!!d.session} onPress={() => pick(r.name)} />)}
      </Panel>
      : !shown.length ? <Empty>No decklists match.</Empty> : <Panel style={{ gap: 2 }}>
        {shown.slice(0, more).map(x => <DeckRow key={x.id} dk={x} p={priced.get(x.id)} />)}
        {shown.length > more ? <Pressable onPress={() => setMore(more + 40)} style={{ paddingVertical: 8 }}><T size={13} w="semi" style={{ color: c.accent }}>{`Show more (${shown.length - more} left)`}</T></Pressable> : null}
      </Panel>}

      <Pressable onPress={() => Linking.openURL(meta.source_url)}>
        <T mute size={11.5}>{`Limitless TCG, ${meta.events} online events. Only public lists, so some winners are missing. Updated ${new Date(meta.updated).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })}.`}</T>
      </Pressable>
    </View>
  );
}

// One leader: how often it places now against two weeks ago, how much a list costs, how much of one you have
function LeaderRow({ r, first, signed, onPress }) {
  const d = useData(), c = useTheme();
  const up = r.share != null && r.prev != null ? Math.round(r.share * 100) - Math.round(r.prev * 100) : null;
  const some = signed && r.near && r.near.have > 1 && r.near.share >= 0.1;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${r.name}, ${r.lists} lists that placed well`}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 72, paddingVertical: 8, borderTopWidth: first ? 0 : 1, borderTopColor: c.line, opacity: pressed ? 0.6 : 1 })}>
      <CardArt k={r.art?.card?.k} num={r.art?.num} width={40} noZoom />
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <T w="semi" size={15} numberOfLines={1}>{r.name}</T>
        <T mute size={12.5} numberOfLines={1}>{[r.share != null ? `${pct(r.share)} of top 8s` : null, r.wins ? `${r.wins} win${r.wins === 1 ? '' : 's'}` : `${r.lists} list${r.lists === 1 ? '' : 's'}`].filter(Boolean).join(' · ')}</T>
        {some ? <T size={12.5} w="medium">{`You own ${r.near.have} of ${r.near.count}`}</T> : null}
      </View>
      <View style={{ alignItems: 'flex-end', gap: 2 }}>
        <T w="semi" size={15}>{r.cheap ? `from ${d.whole(r.cheap.total)}` : '–'}</T>
        {up ? <T size={12} w="medium" style={{ color: up > 0 ? c.up : c.down }}>{`${up > 0 ? 'up' : 'down'} from ${pct(r.prev)}`}</T> : null}
      </View>
      <Ionicons name="chevron-forward" size={14} color={c.mute} />
    </Pressable>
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
        {p && d.session ? <T mute size={11.5}>{p.have === p.count ? 'you own it all' : p.have ? `${d.whole(p.finish)} to finish` : `${p.count} cards`}</T> : null}
      </View>
    </Pressable>
  );
}

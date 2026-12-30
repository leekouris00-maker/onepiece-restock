// Ban & Meta Radar (26 Nov 2026): what changed in the game and what it means for YOUR cards.
// Shown as the Meta tab of Market. Ban list + news from game.json (Bandai), winning decks from meta.json (Limitless TCG, weekly).
import React, { useEffect, useMemo, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { clean, useData, useTrack } from './data';
import { useTheme } from './theme';
import { Button, CardArt, Chip, Info, Panel, T } from './ui';
import { ChipRow } from './screen';
import { usePlan } from './earn';
import { ProNote, ProTag, lockedFor } from './buy';
import { usePref } from './prefs';
import { affected, banText, basisText, beforeSpike, cardsFor, deckText as textOf, deckWord, fieldBasis, foundIn, leaderIdFor, matchupsFor, myNums, nameFor, newsWithin, niceDate, profilesOf, retryMeta, shortLeader, todayIso, useGame } from './game';
import { useMetaSheet } from './metasheets';
import { useActiveDeck } from './decks';
import { YourDeck } from './yourdeck';
import { Lead, MoreRows } from './lead';
import { metaMoves, nameParts } from './insight';

const pct = v => `${Math.round((v || 0) * 100)}%`;

// 30 Dec 2026: five short parts instead of one page of nine panels. "For you" opens first.
const PARTS = [['you', 'For you'], ['leaders', 'Leaders'], ['cards', 'Cards'], ['matchups', 'Matchups'], ['bans', 'Ban list']];

export function MetaView({ part: partParam }) {
  const [part, setPart] = useState(PARTS.some(p => p[0] === partParam) ? partParam : 'you');
  useEffect(() => { if (PARTS.some(p => p[0] === partParam)) setPart(partParam); }, [partParam]);
  const d = useData(), c = useTheme();
  const { game, meta, metaFailed, checking, ready } = useGame();
  const [pasted] = usePref('deckText', '');
  // 19 Dec 2026: the active deck (Your deck, below) is the deck the ban list is checked against; else the one pasted into Deck price
  const active = useActiveDeck().deck;
  const deckText = active ? textOf(active) : pasted;
  useTrack('meta');
  const { own, deck } = useMemo(() => myNums(d, deckText), [d.owned, d.cat, deckText]);
  const hits = useMemo(() => affected(game, own, deck), [game, own, deck]);
  const news = newsWithin(game, 60);
  const moves = useMemo(() => metaMoves(meta, own), [meta, own]);
  const [allRising, setAllRising] = useState(false), [allNews, setAllNews] = useState(false);
  const open = num => { const x = cardsFor(d, num)[0]; if (x) router.push({ pathname: '/card/[k]', params: { k: x.k } }); };
  const price = num => { const x = cardsFor(d, num)[0]; return x && x.m ? d.money(x.m) : ''; };
  const move = num => { const x = cardsFor(d, num)[0]; return x ? d.move(x) : null; };
  const spikes = useMemo(() => beforeSpike(d, meta, game), [d.cat, meta, game]);
  const locked = lockedFor(usePlan(d.session));
  const [muPick, setMuPick] = usePref('muLeader', '');
  const muLeaders = (meta && meta.matchups && meta.matchups.leaders) || [];
  const muLeader = muLeaders.includes(muPick) ? muPick : muLeaders[0] || '';
  const mu = useMemo(() => matchupsFor(meta, muLeader), [meta, muLeader]);
  // 15 Dec 2026: tap a card → which decks it's found in; tap a leader → what its decks run (src/metasheets.jsx)
  const sheet = useMetaSheet();
  const [morePlayed, setMorePlayed] = useState(false);
  const played = (meta && meta.played) || [];
  const fieldOf = name => ((meta && meta.field_leaders) || []).find(l => l.name === name) || null;
  const inDecks = num => { const f = foundIn(meta, num).leaders; return f.length ? `${f.slice(0, 2).map(l => shortLeader(l.name)).join(', ')}${f.length > 2 ? ` +${f.length - 2}` : ''}` : ''; };

  return (
    <View style={{ gap: 14, marginTop: 14 }}>
      <ChipRow>{PARTS.map(([v, l]) => <Chip key={v} on={part === v} onPress={() => setPart(v)}>{l}</Chip>)}</ChipRow>
      {!ready ? <T mute>Loading…</T> : null}
      {part === 'you' && ready ? <ForYou d={d} meta={meta} moves={moves} own={own} onCard={num => sheet.card(num)} setPart={setPart} /> : null}

      {/* your active deck and the cards its leader's published lists run that it doesn't (src/yourdeck.jsx) */}
      {part === 'you' && meta && d.session ? <YourDeck meta={meta} game={game} onCard={num => sheet.card(num)} /> : null}

      {/* affects you */}
      {part === 'you' && game ? <Panel title="Your cards and the ban list">
        {!d.session ? <T mute size={13.5}>Sign in and add cards to see which of yours are affected.</T>
          : !hits.length ? <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}><Ionicons name="checkmark-circle" size={20} color={c.accent} /><T size={14}>{active ? 'None of your cards or your active deck are on the ban list.' : 'None of your cards or your saved deck are on the ban list.'}</T></View>
          : hits.map(h => (
            <Pressable key={h.num} onPress={() => open(h.num)} style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
              <CardArt k={cardsFor(d, h.num)[0]?.k} num={h.num} width={34} />
              <View style={{ flex: 1 }}>
                <T w="semi" size={14}>{`${nameFor(d, h.num)} · ${h.num}`}</T>
                <T size={12.5} style={{ color: h.clash ? c.down : c.mute }}>{banText(h.info)}</T>
                <T mute size={11.5}>{[h.owned ? 'In your collection' : null, h.inDeck ? (active ? 'In your active deck' : 'In your saved deck') : null, h.clash ? 'Your deck breaks this rule' : null].filter(Boolean).join(' · ')}</T>
              </View>
              <T size={13} w="semi">{price(h.num)}</T>
            </Pressable>
          ))}
        {deck.size === 0 && d.session ? <Pressable onPress={() => router.push('/deck')}><T size={12.5} style={{ color: c.accent }}>Paste your deck into Deck price to check it too ›</T></Pressable> : null}
      </Panel> : null}

      {/* news */}
      {part === 'you' && news.length ? <Panel title="Latest rule change">
        {(allNews ? news : news.slice(0, 1)).map(n => (
          <View key={n.id} style={{ gap: 4, paddingVertical: 4 }}>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, backgroundColor: n.effective > todayIso() ? c.accentDim : c.soft }}>
                <T size={11.5} w="bold" style={{ color: n.effective > todayIso() ? c.accent : c.mute }}>{n.effective > todayIso() ? `FROM ${niceDate(n.effective).toUpperCase()}` : `SINCE ${niceDate(n.effective).toUpperCase()}`}</T>
              </View>
              <T mute size={11.5}>{`Announced ${niceDate(n.announced)}`}</T>
            </View>
            <T w="semi" size={14.5}>{n.title}</T>
            <T mute size={13}>{n.body}</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 2 }}>
              {(n.cards || []).map(num => (
                <Pressable key={num} onPress={() => open(num)} style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: c.soft }}>
                  <T size={12.5}>{`${num} ${price(num)}`}{move(num) != null ? <T size={12} style={{ color: move(num) >= 0 ? c.up : c.down }}>{` ${move(num) >= 0 ? '▲' : '▼'}${Math.abs(move(num)).toFixed(0)}%`}</T> : null}</T>
                </Pressable>
              ))}
            </View>
            {n.url ? <Pressable onPress={() => Linking.openURL(n.url)}><T size={12.5} style={{ color: c.accent }}>Bandai’s notice ›</T></Pressable> : null}
          </View>
        ))}
        {news.length > 1 ? <MoreRows open={allNews} onPress={() => setAllNews(!allNews)}>{`Show all ${news.length}`}</MoreRows> : null}
      </Panel> : null}

      {/* meta */}
      {part === 'leaders' || (part !== 'bans' && ready && !meta) ? <Panel title="What’s winning" right={meta ? <Info title="What’s winning">{`How often each leader reached the top ${meta.top} of online tournaments in the last ${meta.window_days} days (${meta.finishes_now ?? meta.decks_now} finishes), and the change in points from the ${meta.window_days} days before. From Limitless TCG; official paper events aren’t included. Updated ${new Date(meta.updated).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })}.`}</Info> : null}>
        {!meta ? (checking ? <T mute size={13.5}>Loading…</T> : <>
          <T mute size={13.5}>{metaFailed ? 'Tournament results didn’t load. Check your connection and try again.' : 'Tournament results aren’t available right now. We check every morning.'}</T>
          {metaFailed ? <Button ghost icon="refresh" onPress={retryMeta}>Try again</Button> : null}
        </>) : <>
          <T mute size={13}>Share of top 8 finishes. Tap a leader to see what its decks run.</T>
          {meta.leaders.slice(0, 8).map(l => { const fl = fieldOf(l.name), g = fl ? (fl.w || 0) + (fl.l || 0) + (fl.t || 0) : 0; return (
            <Pressable key={l.name} onPress={() => sheet.leader(leaderIdFor(meta, l.name))} accessibilityRole="button" accessibilityLabel={`${l.name}: what its decks run`}
              style={({ pressed }) => ({ gap: 4, opacity: pressed ? 0.6 : 1 })}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
                <T size={13.5} style={{ flex: 1 }} numberOfLines={1}>{l.name}</T>
                <T w="semi" size={13.5}>{pct(l.share)}</T>
                <T size={12} style={{ width: 56, textAlign: 'right', color: l.share >= l.prev ? c.up : c.down }}>{`${l.share >= l.prev ? '▲' : '▼'}${Math.abs(Math.round((l.share - l.prev) * 100))}`}</T>
                <Ionicons name="chevron-forward" size={14} color={c.mute} />
              </View>
              <View style={{ height: 5, borderRadius: 3, backgroundColor: c.soft }}><View style={{ width: pct(l.share), height: 5, borderRadius: 3, backgroundColor: c.accent }} /></View>
              {fl ? <T mute size={11.5}>{[`${pct(fl.share)} of all players`, g >= 10 ? `${pct(((fl.w || 0) + (fl.t || 0) / 2) / g)} win rate` : null, l.wins ? `${l.wins} win${l.wins === 1 ? '' : 's'}` : null].filter(Boolean).join(' · ')}</T> : null}
            </Pressable>
          ); })}
          {(meta.decks || []).length ? <Pressable onPress={() => router.navigate({ pathname: '/market', params: { tab: 'decks' } })} style={{ marginTop: 4 }}>
            <T size={13} w="semi" style={{ color: c.accent }}>{`See the ${meta.decks.length} decklists ›`}</T>
          </Pressable> : null}
          <Pressable onPress={() => Linking.openURL(meta.source_url)} accessibilityRole="link"><T mute size={11.5}>Data: Limitless TCG</T></Pressable>
        </>}
      </Panel> : null}

      {/* before it spikes: climbing the meta, price hasn't caught up (src/game.js beforeSpike) */}
      {part === 'cards' && meta ? <Panel title="Before it spikes" right={<View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}><ProTag /><Info title="Before it spikes">{`Compared over the same ${meta.window_days} days, ${basisText(meta)}. Online events only, and a small sample: a price check, not financial advice.`}</Info></View>}>
        <T mute size={13}>More decks are playing these, but the price hasn’t moved yet.</T>
        {!spikes.before.length ? <T size={13.5}>Nothing right now: every card climbing the meta has already gone up in price.</T> : null}
        {spikes.before.slice(0, locked ? 2 : 12).map(r => (
          <Pressable key={r.num} onPress={() => sheet.card(r.num, r.watch.x.k)} accessibilityRole="button"
            style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <CardArt k={r.watch.x.k} num={r.num} width={34} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <T size={13.5} w="semi" numberOfLines={1}>{nameParts(clean(r.watch.x.n))[0]}</T>
              <T mute size={11.5}>{`${nameParts(clean(r.watch.x.n))[1] ? nameParts(clean(r.watch.x.n))[1] + ' · ' : ''}${r.num} · ${fieldBasis(meta) ? `in ${pct(r.rate)} of decks` : `in ${r.inLists} of ${r.lists} top lists`} (was ${pct(r.prev)})${own.has(r.num) ? ' · you own it' : ''}`}</T>
              {r.play && r.play.k !== r.watch.x.k && r.play.m != null ? <T mute size={11.5}>{`To play: ${d.money(r.play.m)}${r.more ? ` · ${r.more} more version${r.more === 1 ? '' : 's'} still flat` : ''}`}</T> : null}
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <T size={13.5} w="semi">{d.money(r.watch.x.m)}</T>
              <T size={11.5} style={{ color: r.watch.chg < -0.5 ? c.down : c.mute }}>{`${r.watch.chg >= 0.5 ? '+' : r.watch.chg <= -0.5 ? '−' : ''}${Math.abs(r.watch.chg).toFixed(0)}% ${meta.window_days}d`}</T>
            </View>
          </Pressable>
        ))}
        {locked && spikes.before.length > 2 ? <ProNote>{`${spikes.before.length - 2} more card${spikes.before.length - 2 === 1 ? '' : 's'} before they spike, with Pro`}</ProNote> : null}
        {spikes.moving.length ? <T mute size={12}>{`Already moving: ${spikes.moving.slice(0, 4).map(r => `${clean(r.watch.x.n).replace(/\s*\(.*\)\s*$/, '')} +${r.watch.chg.toFixed(0)}%`).join(' · ')}`}</T> : null}
      </Panel> : null}

      {/* cards more decks run than two weeks ago */}
      {part === 'cards' && meta && meta.rising.length ? <Panel title="In more decks lately" right={<Info title="In more decks lately">{`The share of ${deckWord(meta)} playing each card in the last ${meta.window_days} days against the ${meta.window_days} days before (${basisText(meta)}). Prices often follow, but not always.`}</Info>}>
            {meta.rising.slice(0, allRising ? 15 : 5).map(r => (
              <Pressable key={r.num} onPress={() => sheet.card(r.num)} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <CardArt k={cardsFor(d, r.num)[0]?.k} num={r.num} width={30} />
                <View style={{ flex: 1 }}>
                  <T size={13.5} numberOfLines={1}>{nameFor(d, r.num)}</T>
                  <T mute size={11.5}>{`${r.num} · in ${pct(r.rate)} of ${deckWord(meta)} (was ${pct(r.prev)})`}{own.has(r.num) ? ' · you own it' : ''}</T>
                  {inDecks(r.num) ? <T size={11.5} style={{ color: c.accent }} numberOfLines={1}>{`Found in ${inDecks(r.num)}`}</T> : null}
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <T size={13} w="semi">{price(r.num)}</T>
                  {move(r.num) != null ? <T size={11.5} style={{ color: move(r.num) >= 0 ? c.up : c.down }}>{`${move(r.num) >= 0 ? '▲' : '▼'}${Math.abs(move(r.num)).toFixed(1)}% 7d`}</T> : null}
                </View>
              </Pressable>
            ))}
        {meta.rising.length > 5 ? <MoreRows open={allRising} onPress={() => setAllRising(!allRising)}>{`Show all ${Math.min(15, meta.rising.length)}`}</MoreRows> : null}
      </Panel> : null}

      {/* most played cards right now (meta.json "played"): tap one for the decks it's found in */}
      {part === 'cards' && meta && played.length ? <Panel title="Most played cards" right={<Info title="Most played cards">{`Share of all decks, ${basisText(meta)}. ${profilesOf(meta).length} leaders, ${meta.lists_pool || 0} lists.`}</Info>}>
        <T mute size={12.5}>The cards that fit the most decks. Tap one to see which decks it’s found in.</T>
        {played.slice(0, morePlayed ? 30 : 5).map((r, i) => (
          <Pressable key={r.num} onPress={() => sheet.card(r.num)} accessibilityRole="button" accessibilityLabel={`${nameFor(d, r.num)}: which decks play it`}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, opacity: pressed ? 0.6 : 1 })}>
            <T mute mono size={11.5} style={{ width: 18, textAlign: 'right' }}>{i + 1}</T>
            <CardArt k={cardsFor(d, r.num)[0]?.k} num={r.num} width={30} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <T size={13.5} numberOfLines={1}>{nameFor(d, r.num)}</T>
              <T mute size={11.5} numberOfLines={1}>{`${r.num} · ${inDecks(r.num) ? `found in ${inDecks(r.num)}` : `in ${pct(r.rate)} of decks`}`}{own.has(r.num) ? ' · you own it' : ''}</T>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <T size={13} w="semi">{pct(r.rate)}</T>
              {Math.abs(r.rate - r.prev) >= 0.01 ? <T size={11.5} style={{ color: r.rate >= r.prev ? c.up : c.down }}>{`${r.rate >= r.prev ? '▲' : '▼'}${Math.abs(Math.round((r.rate - r.prev) * 100))}`}</T> : <T mute size={11.5}>of decks</T>}
            </View>
            <Ionicons name="chevron-forward" size={14} color={c.mute} />
          </Pressable>
        ))}
        {played.length > 5 ? <Pressable onPress={() => setMorePlayed(v => !v)}><T size={13} w="semi" style={{ color: c.accent }}>{morePlayed ? 'Show fewer' : `Show the top ${Math.min(30, played.length)}`}</T></Pressable> : null}
      </Panel> : null}

      {/* matchups: leader vs leader from every round (meta_radar.py) */}
      {part === 'matchups' && meta && meta.matchups && muLeaders.length ? <Panel title="Matchups" right={<Info title="Matchups">{`Win rate from ${muLeader}’s side over ${meta.matchups.games.toLocaleString()} games in ${meta.matchups.days} days, ties count as half. “—” = fewer than ${mu ? mu.min : 5} games so far. Every round of online events, all players, mirrors left out.`}</Info>}>
        <T mute size={13}>Pick your leader to see who it beats and who to watch for.</T>
        <ChipRow>{muLeaders.map(l => <Chip key={l} on={l === muLeader} onPress={() => setMuPick(l)}>{l.replace(/^(Monkey|Portgas|Rocks|Trafalgar|Roronoa|Charlotte|Vinsmoke|Nefeltari)\.?\s?D?\.?\s?/, '')}</Chip>)}</ChipRow>
        {mu && mu.overall ? <T size={13.5}>{`${muLeader}: `}<T w="semi" size={13.5}>{pct(mu.overall.pct)}</T>{` overall (${mu.overall.w}–${mu.overall.l}${mu.overall.t ? `–${mu.overall.t}` : ''})`}</T> : null}
        {mu && !mu.rows.length ? <T mute size={13}>No games against the other top leaders yet.</T> : null}
        {mu ? mu.rows.map(r => (
          <View key={r.vs} style={{ gap: 4 }}>
            <View style={{ flexDirection: 'row', gap: 10, alignItems: 'baseline' }}>
              <T size={13.5} style={{ flex: 1 }} numberOfLines={1}>{`vs ${r.vs}`}</T>
              <T mute size={12}>{`${r.w}–${r.l}${r.t ? `–${r.t}` : ''}`}</T>
              <T w="semi" size={13.5} style={{ width: 48, textAlign: 'right', color: !r.enough ? c.mute : r.pct >= 0.55 ? c.up : r.pct <= 0.45 ? c.down : c.ink }}>{r.enough ? pct(r.pct) : '—'}</T>
            </View>
            <View style={{ height: 5, borderRadius: 3, backgroundColor: c.soft, overflow: 'hidden' }}>
              {r.enough ? <View style={{ width: pct(r.pct), height: 5, backgroundColor: r.pct >= 0.55 ? c.up : r.pct <= 0.45 ? c.down : c.mute }} /> : null}
            </View>
          </View>
        )) : null}
        {muLeader ? <Pressable onPress={() => sheet.leader(leaderIdFor(meta, muLeader))}><T size={13} w="semi" style={{ color: c.accent }}>{`What ${shortLeader(muLeader)} decks run ›`}</T></Pressable> : null}
      </Panel> : null}

      {/* the list */}
      {part === 'bans' && game ? <Panel title="Current ban list">
        <T w="semi" size={13.5}>Banned (can’t be in any deck)</T>
        {(game.banned || []).map(b => (
          <Pressable key={b.num} onPress={() => open(b.num)} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
            <T size={13.5} style={{ flex: 1 }}>{`${b.name} · ${b.num}`}{own.has(b.num) ? <T size={12} style={{ color: c.gold }}>  you own it</T> : null}</T>
            <T mute size={12.5}>{b.since ? `since ${niceDate(b.since)}` : ''}</T>
          </Pressable>
        ))}
        <T w="semi" size={13.5} style={{ marginTop: 6 }}>Banned pairs (can’t be in the same deck)</T>
        {(game.pairs || []).map((p, i) => (
          <T key={i} size={13.5}>{`${p.a.name} (${p.a.num}) + ${p.b.map(b => `${b.name} (${b.num})`).join(' or ')}`}{p.since && p.since > todayIso() ? <T size={12} style={{ color: c.accent }}>{`  from ${niceDate(p.since)}`}</T> : null}</T>
        ))}
        <T mute size={12.5}>{(game.restricted || []).length ? '' : 'Restricted cards: none right now.'}</T>
        <Pressable onPress={() => Linking.openURL(game.banlist_url)}><T size={12.5} style={{ color: c.accent }}>{`Bandai’s official list ›  (checked ${niceDate(game.updated)})`}</T></Pressable>
      </Panel> : null}

      {sheet.node}
    </View>
  );
}

// "For you": are the cards you own being played more or less than two weeks ago? That is what usually moves a playable
// card's price, so it goes first. Nothing to say about yours (or signed out) -> the leader to beat right now.
function ForYou({ d, meta, moves, own, onCard, setPart }) {
  const c = useTheme();
  if (!meta) return null;
  const top = meta.leaders[0];
  if (!moves.up.length && !moves.down.length) return (
    <Lead card={top ? cardsFor(d, leaderIdFor(meta, top.name))[0] : null} title={top ? `${shortLeader(top.name)} is the deck to beat` : 'What’s winning right now'}
      sub={`${top ? `${pct(top.share)} of top 8 finishes in the last ${meta.window_days} days. ` : ''}${own.size ? 'None of your cards are moving in or out of decks.' : 'Add your cards and this page tells you when more decks start playing them.'}`}
      action="See every leader" onPress={() => setPart('leaders')} />
  );
  const n = moves.up.length, m = moves.down.length;
  const row = (r, good) => { const x = cardsFor(d, r.num)[0]; return (
    <Pressable key={r.num} onPress={() => onCard(r.num)} accessibilityRole="button" style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, opacity: pressed ? 0.6 : 1 })}>
      <CardArt k={x?.k} num={r.num} width={34} noZoom />
      <View style={{ flex: 1, minWidth: 0 }}><T w="medium" size={14} numberOfLines={1}>{nameFor(d, r.num)}</T><T mute size={12}>{r.num}</T></View>
      <View style={{ alignItems: 'flex-end' }}><T size={13} w="semi" style={{ color: good ? c.up : c.down }}>{`${pct(r.prev)} → ${pct(r.rate)}`}</T><T mute size={11.5}>{`of ${deckWord(meta)}`}</T></View>
    </Pressable>); };
  return (
    <Panel style={{ gap: 6 }}>
      <T w="semi" size={17} style={{ lineHeight: 23 }}>{n ? `${n} of your cards ${n === 1 ? 'is' : 'are'} in more decks than two weeks ago` : `${m} of your cards ${m === 1 ? 'is' : 'are'} in fewer decks than two weeks ago`}</T>
      <T mute size={13}>{n ? 'Prices often follow play. Worth knowing before you trade or sell one.' : 'Demand from players is easing on these.'}</T>
      {moves.up.slice(0, 4).map(r => row(r, true))}
      {moves.down.slice(0, n ? 2 : 4).map(r => row(r, false))}
    </Panel>
  );
}

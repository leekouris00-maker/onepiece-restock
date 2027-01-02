// Meta pull-ups (15 Dec 2026): tap a card anywhere in the meta and a sheet says which decks it's found in
// ("Found in Franky decks: 11 of 12 lists, usually 4 copies") and the decklists that play it; tap a leader and
// a sheet shows its share of the field, record, the cards its lists run (core / often / sometimes) and what the
// core costs. One sheet with a back arrow, so you can hop card → leader → card without losing your place.
// Data: meta.json "profiles", "played", "field_leaders", "decks" (meta_radar.py, Limitless TCG, daily).
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { clean, useData } from './data';
import { useTheme } from './theme';
import { Button, CardArt, Sheet, Stat, T } from './ui';
import { toast } from './toast';
import { haptic } from './haptic';
import { ZoomHost, openZoom } from './zoom';
import { cardsFor, copiesText, deckWon, foundIn, leaderInfo, nameFor, placeText, playableOf, shortLeader, useGame, watchedNum } from './game';
import { priceOf } from './shown';
const pct = v => `${Math.round((v || 0) * 100)}%`;
const U = v => String(v || '').toUpperCase();
const shortDate = iso => new Date(iso + 'T12:00:00').toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });
const eventName = s => String(s || '').replace(/^\s*\[[^\]]*\]\s*/, '').replace(/\s+(MONDAY|TUESDAY|WEDNESDAY|THURSDAY|FRIDAY|SATURDAY|SUNDAY)$/i, '');
const names = list => (list.length <= 1 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`);

// const meta = useMetaSheet();  …  onPress={() => meta.card('OP18-061')} / meta.leader('OP18-021')  …  {meta.node}
export function useMetaSheet() {
  const [stack, setStack] = useState([]);
  const card = useCallback((num, k) => { if (num) setStack([{ t: 'card', num: U(num), k: k || null }]); }, []);
  const leader = useCallback(id => { if (id) setStack([{ t: 'leader', id }]); }, []);
  const push = useCallback(x => setStack(s => [...s, x]), []);
  const back = useCallback(() => setStack(s => s.slice(0, -1)), []);
  const close = useCallback(() => setStack([]), []);
  const top = stack[stack.length - 1] || null;
  const last = useRef(null);
  if (top) last.current = top;                 // keeps the words on the sheet while it slides away
  const show = top || last.current;
  // leave the sheet, then go to a page
  const go = useCallback(href => { setStack([]); setTimeout(() => router.push(href), 60); }, []);
  const node = (
    <Sheet open={!!top} onClose={close}
      header={show ? <Head show={show} depth={stack.length} back={back} close={close} /> : null}
      footer={show ? <Foot show={show} go={go} /> : null}>
      {show && show.t === 'card' ? <CardBody key={show.num} num={show.num} push={push} go={go} /> : null}
      {show && show.t === 'leader' ? <LeaderBody key={show.id} id={show.id} push={push} go={go} /> : null}
    </Sheet>
  );
  return { node, card, leader, open: !!top };
}

function Head({ show, depth, back, close }) {
  const d = useData(), c = useTheme();
  const { meta } = useGame();
  const isCard = show.t === 'card';
  const info = isCard ? null : leaderInfo(meta, show.id);
  const num = isCard ? show.num : info ? info.id : show.id;
  const art = isCard && show.k ? d.card(show.k) : playableOf(d, num);
  const title = isCard ? nameFor(d, num) : info ? info.name : String(show.id);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      {depth > 1 ? <Pressable onPress={back} hitSlop={10} accessibilityRole="button" accessibilityLabel="Back"
        style={{ width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: c.soft }}>
        <Ionicons name="chevron-back" size={18} color={c.ink} /></Pressable> : null}
      {/* 18 Dec 2026: tap the picture to see it full size. The sheet is its own layer, so it carries its own
          picture host (one owned by the page underneath can't show over it in the iPhone app). */}
      <Pressable onPress={() => { if (art) { haptic(); openZoom({ k: art.k, photo: d.photoOf(art.k), num }); } }} disabled={!art}
        accessibilityRole="button" accessibilityLabel="See the picture full size" hitSlop={6}
        style={({ pressed }) => ({ opacity: pressed ? 0.75 : 1, cursor: art ? 'zoom-in' : 'auto' })}>
        <CardArt k={art?.k} photo={art ? d.photoOf(art.k) : null} num={num} width={52} />
      </Pressable>
      <ZoomHost render={(z, w) => <CardArt {...z} width={w} big noZoom tilt="drag" />} />
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <T mute size={11.5} caps>{isCard ? 'Found in' : 'Leader'}</T>
        <T w="semi" size={17} numberOfLines={2}>{title}</T>
        <T mute size={12.5} numberOfLines={1}>{isCard ? [num, art && priceOf(art) != null ? `from ${d.money(priceOf(playableOf(d, num)) ?? priceOf(art))}` : null].filter(Boolean).join(' · ') : /^[A-Z0-9]+-\d+$/.test(U(num)) ? U(num) : 'Leader deck'}</T>
      </View>
      <Pressable onPress={close} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close"
        style={{ width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: c.soft }}>
        <Ionicons name="close" size={18} color={c.mute} /></Pressable>
    </View>
  );
}

function Foot({ show, go }) {
  const d = useData();
  const { meta } = useGame();
  if (show.t === 'card') {
    const card = (show.k && d.card(show.k)) || cardsFor(d, show.num)[0];
    const w = watchedNum(d, show.num), play = playableOf(d, show.num);
    const star = async () => {
      try {
        if (w) { await d.unFav(w.card); toast('Removed from watchlist'); }
        else if (play || card) { await d.setFav((play || card).k, {}); haptic(); toast(`Watching ${nameFor(d, show.num)}`); }
      } catch (e) { toast(e.message || String(e)); }
    };
    return (
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button icon="pricetag-outline" disabled={!card} onPress={() => card && go({ pathname: '/card/[k]', params: { k: card.k } })} style={{ flex: 1 }}>Prices and versions</Button>
        <Button ghost icon={w ? 'star' : 'star-outline'} disabled={!card} onPress={star}>{w ? 'Watching' : 'Watch'}</Button>
      </View>
    );
  }
  const info = leaderInfo(meta, show.id);
  const n = info ? info.decks.length : 0;
  return <Button icon="layers-outline" disabled={!n} onPress={() => go({ pathname: '/market', params: { tab: 'decks', lead: info.name } })}>
    {n ? `See ${n} ${shortLeader(info.name)} decklist${n === 1 ? '' : 's'}` : 'No decklists published yet'}</Button>;
}

function Bar({ v, color }) {
  const c = useTheme();
  return <View style={{ height: 4, borderRadius: 2, backgroundColor: c.soft, overflow: 'hidden' }}><View style={{ width: pct(Math.min(1, v)), height: 4, backgroundColor: color || c.accent }} /></View>;
}
const Label = ({ children, right }) => (
  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 10, marginTop: 6 }}>
    <T w="semi" size={14}>{children}</T>{right ? <T mute size={12}>{right}</T> : null}
  </View>
);

// ---- a card: which decks it's found in ----
function CardBody({ num, push, go }) {
  const d = useData(), c = useTheme();
  const { meta } = useGame();
  const f = useMemo(() => foundIn(meta, num), [meta, num]);
  const [all, setAll] = useState(false);
  const shown = all ? f.leaders : f.leaders.slice(0, 6);
  const up = f.rate != null && f.prev != null ? f.rate - f.prev : 0;
  return (
    <>
      {f.asLeader ? <Pressable onPress={() => push({ t: 'leader', id: f.asLeader.id })} accessibilityRole="button"
        style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 8, backgroundColor: c.soft }}>
        <Ionicons name="flag-outline" size={18} color={c.accent} />
        <T size={13.5} style={{ flex: 1 }}>{`This is a leader${f.asLeader.share ? `, used by ${pct(f.asLeader.share)} of players` : ''}. See what its decks run`}</T>
        <Ionicons name="chevron-forward" size={16} color={c.mute} />
      </Pressable> : null}

      {f.leaders.length ? <>
        <T size={14.5}>{'Found in '}<T w="semi" size={14.5}>{`${f.leaders.length} deck${f.leaders.length === 1 ? '' : 's'}`}</T>{`: ${names(f.leaders.slice(0, 4).map(l => shortLeader(l.name)))}${f.leaders.length > 4 ? ` and ${f.leaders.length - 4} more` : ''}.`}</T>
        {f.rate != null ? <T size={12.5} style={{ color: up >= 0.02 ? c.up : up <= -0.02 ? c.down : c.mute }}>
          {`In about ${pct(f.rate)} of all decks right now${f.prev != null && Math.abs(up) >= 0.01 ? ` (was ${pct(f.prev)})` : ''}`}</T> : null}
        <View style={{ gap: 2 }}>
          {shown.map(l => {
            const lc = playableOf(d, l.id);
            return (
              <Pressable key={l.id} onPress={() => push({ t: 'leader', id: l.id })} accessibilityRole="button" accessibilityLabel={`${l.name} decks: in ${l.inLists} of ${l.lists} lists`}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, opacity: pressed ? 0.6 : 1 })}>
                <CardArt k={lc?.k} num={l.id} width={36} noZoom />
                <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                  <T w="semi" size={14} numberOfLines={1}>{`${l.name} decks`}</T>
                  <T mute size={12} numberOfLines={1}>{[`${l.inLists} of ${l.lists} list${l.lists === 1 ? '' : 's'}`, l.copies ? `usually ${copiesText(l.copies)}` : null].filter(Boolean).join(' · ')}</T>
                  <Bar v={l.share} color={l.share >= 0.8 ? c.accent : c.mute} />
                </View>
                <View style={{ alignItems: 'flex-end', width: 46 }}>
                  <T w="semi" size={14}>{pct(l.share)}</T>
                  <T mute size={10.5}>{l.share >= 0.8 ? 'core' : l.share >= 0.3 ? 'often' : 'sometimes'}</T>
                </View>
                <Ionicons name="chevron-forward" size={16} color={c.mute} />
              </Pressable>
            );
          })}
        </View>
        {f.leaders.length > shown.length ? <Pressable onPress={() => setAll(true)}><T size={13} w="semi" style={{ color: c.accent }}>{`Show ${f.leaders.length - shown.length} more`}</T></Pressable> : null}
      </> : !f.asLeader ? <T size={14}>{f.pool ? `Not in any published decklist from the last ${Math.round(f.days / 7)} weeks.` : 'Tournament decklists arrive with the next daily update.'}</T> : null}

      {f.decks.length ? <>
        <Label right={`last ${Math.round(((meta && meta.deck_days) || 28) / 7)} weeks`}>{`Decklists playing it (${f.decks.length})`}</Label>
        {f.decks.slice(0, 3).map(dk => {
          const n = (dk.cards.find(([x]) => x === num) || [])[1];
          return (
            <Pressable key={dk.id} onPress={() => go({ pathname: '/topdeck/[id]', params: { id: dk.id } })} accessibilityRole="button"
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6, opacity: pressed ? 0.6 : 1 })}>
              {deckWon(meta, dk) ? <View style={{ paddingHorizontal: 7, paddingVertical: 1, borderRadius: 6, backgroundColor: c.accentDim }}><T size={11} w="bold" style={{ color: c.accent }}>WON</T></View> : null}
              <View style={{ flex: 1, minWidth: 0 }}>
                <T size={13.5} w="semi" numberOfLines={1}>{dk.leader}</T>
                <T mute size={12} numberOfLines={1}>{`${placeText(dk.place)} of ${dk.players} · ${eventName(dk.event)} · ${shortDate(dk.date)}`}</T>
              </View>
              {n ? <T mute size={12.5}>{`${n}×`}</T> : null}
              <Ionicons name="chevron-forward" size={16} color={c.mute} />
            </Pressable>
          );
        })}
        {f.decks.length > 3 ? <Pressable onPress={() => go({ pathname: '/market', params: { tab: 'decks', card: num } })}><T size={13} w="semi" style={{ color: c.accent }}>{`See all ${f.decks.length} decklists ›`}</T></Pressable> : null}
      </> : null}

      {f.pool ? <T mute size={11.5}>{`From ${f.pool} published decklists in online events over the last ${Math.round(f.days / 7)} weeks (Limitless TCG). Most big cups only publish each player’s leader, so this is a sample.`}</T> : null}
    </>
  );
}

// ---- a leader: what its decks run ----
function CardRows({ list, lists, push, limit }) {
  const d = useData(), c = useTheme();
  const [all, setAll] = useState(false);
  const shown = all || !limit ? list : list.slice(0, limit);
  return (
    <View style={{ gap: 2 }}>
      {shown.map(x => {
        const card = playableOf(d, x.num);
        return (
          <Pressable key={x.num} onPress={() => push({ t: 'card', num: x.num, k: null })} accessibilityRole="button"
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 5, opacity: pressed ? 0.6 : 1 })}>
            <CardArt k={card?.k} num={x.num} width={30} noZoom />
            <View style={{ flex: 1, minWidth: 0 }}>
              <T size={13.5} numberOfLines={1}>{card ? clean(card.n).replace(/\s*\(.*$/, '') : x.num}</T>
              <T mute size={11.5} numberOfLines={1}>{[x.num, `${x.n} of ${lists} list${lists === 1 ? '' : 's'}`, copiesText(x.copies)].filter(Boolean).join(' · ')}</T>
            </View>
            <T size={13} w="semi">{card && priceOf(card) != null ? d.money(priceOf(card)) : '–'}</T>
            <Ionicons name="chevron-forward" size={14} color={c.mute} />
          </Pressable>
        );
      })}
      {list.length > shown.length ? <Pressable onPress={() => setAll(true)}><T size={13} w="semi" style={{ color: c.accent }}>{`Show ${list.length - shown.length} more`}</T></Pressable> : null}
    </View>
  );
}

function LeaderBody({ id, push }) {
  const d = useData(), c = useTheme();
  const { meta } = useGame();
  const L = useMemo(() => leaderInfo(meta, id), [meta, id]);
  if (!L) return <T mute>No data for this leader yet.</T>;
  const coreCost = L.core.reduce((s, x) => { const card = playableOf(d, x.num); return s + (card && card.m != null ? card.m * Math.max(1, Math.round(x.copies)) : 0); }, 0);
  const coreN = L.core.reduce((s, x) => s + Math.max(1, Math.round(x.copies)), 0);
  const mu = L.mu ? L.mu.rows.filter(r => r.enough) : [];
  const good = mu.filter(r => r.pct >= 0.55).slice(0, 3), bad = mu.filter(r => r.pct <= 0.45).slice(-3).reverse();
  const f = L.field;
  return (
    <>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Stat label="Of all players" value={f ? pct(f.share) : '–'} tone={f && f.share > f.prev + 0.01 ? c.up : f && f.share < f.prev - 0.01 ? c.down : null} />
        <Stat label="Win rate" value={L.record && L.record.n >= 10 ? pct(L.record.pct) : '–'} />
        <Stat label={`Top ${meta.top} finishes`} value={L.top ? String(L.top.top8) : '0'} />
      </View>
      <T mute size={12}>{[f ? `${f.players} of ${meta.field_now} players in the last ${meta.window_days} days${f.prev ? ` (was ${pct(f.prev)})` : ''}` : null,
        L.record ? `${L.record.w}–${L.record.l}${L.record.t ? `–${L.record.t}` : ''} over ${meta.matchups ? meta.matchups.days : 28} days` : null,
        L.top && L.top.wins ? `${L.top.wins} event win${L.top.wins === 1 ? '' : 's'}` : null].filter(Boolean).join(' · ')}</T>

      {good.length || bad.length ? <View style={{ gap: 3 }}>
        {good.length ? <T size={13}><T mute size={13}>Good into: </T>{good.map(r => `${shortLeader(r.vs)} ${pct(r.pct)}`).join(' · ')}</T> : null}
        {bad.length ? <T size={13}><T mute size={13}>Struggles with: </T>{bad.map(r => `${shortLeader(r.vs)} ${pct(r.pct)}`).join(' · ')}</T> : null}
      </View> : null}

      {!L.lists ? <T size={14}>No decklist for this leader has been published in the last {Math.round(L.days / 7)} weeks, so its cards can’t be shown yet.</T> : <>
        {L.core.length ? <>
          <Label right={coreCost ? `${coreN} cards · about ${d.money(coreCost)}` : null}>Core cards</Label>
          <T mute size={11.5} style={{ marginTop: -6 }}>{`In 80%+ of its ${L.lists} published list${L.lists === 1 ? '' : 's'}. Tap a card to see every deck it’s found in.`}</T>
          <CardRows list={L.core} lists={L.lists} push={push} limit={12} />
        </> : null}
        {L.flex.length ? <><Label>Often played</Label><CardRows list={L.flex} lists={L.lists} push={push} limit={8} /></> : null}
        {L.tech.length ? <><Label>Sometimes</Label><CardRows list={L.tech} lists={L.lists} push={push} limit={5} /></> : null}
        <T mute size={11.5}>{`From ${L.lists} published decklist${L.lists === 1 ? '' : 's'} in online events over the last ${Math.round(L.days / 7)} weeks (Limitless TCG)${L.lists < 5 ? '. A small sample: treat it as a rough guide' : ''}. Prices are the cheapest English print.`}</T>
      </>}
    </>
  );
}

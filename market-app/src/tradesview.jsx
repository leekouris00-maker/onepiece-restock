// Market › Trades (18 Dec 2026). Trading used to sit behind two tiles in Tools; it now has its own Market tab:
//   1. the way in to everything trading (find traders, your requests, your trade QR, verified trades)
//   2. Matches for you: people whose trade lists hold cards you're after (your watchlist + the empty pockets of your
//      set binders), and people after cards on your trade list. Found for you; no list-by-list browsing.
//   3. Wanted by you: up to 12 cards you say you're after. The only "I want this" other people can see.
//   4. Latest: lists put up for trade, wanted cards, verified trades finished, new cards in the OneMate store.
// Everything a row shows about a person is what they already chose to show (trade name, place, their trade list).
// Database side: supabase/2026-12-18c-trades-hub.sql. Until it has been run the tab still has the links.
import { dollars } from './desk';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { nameParts } from './insight';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { clean, useData } from './data';
import { useTheme } from './theme';
import { Button, CardArt, Note, Panel, SearchBar, Sheet, Skel, T } from './ui';
import { Heading } from './screen';
import { useBinders } from './binders';
import { useListings } from './store';
import { testerNow, useTester } from './beta';
import { setPick } from './ships';
import { placeText, useBlocks } from './traders';
import { searchCards, versionTag } from './find';
import { HUB_SQL, MAX_WANTS, SIGHTED_MEANS, loadHub, setWant, wantKeys } from './tradehub';
import { TrustLine } from './trust';
import { Harbour } from './harbour';
import { usePlan } from './earn';
import { toast } from './toast';
import { haptic } from './haptic';

const ago = iso => {
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (m < 60) return m < 2 ? 'just now' : `${m} min ago`;
  if (m < 60 * 24) return `${Math.round(m / 60)} h ago`;
  const dd = Math.round(m / 1440);
  return dd === 1 ? 'yesterday' : dd < 14 ? `${dd} days ago` : new Date(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });
};
const n = (x, one, many) => `${x} ${x === 1 ? one : many || one + 's'}`;
// 28 Dec 2026: testers step aboard the ship instead of the flat list, with the matched cards already picked
const openList = (id, pick) => {
  if (testerNow()) { for (const k of pick || []) setPick(id, k, 1); router.push({ pathname: '/ship/[id]', params: { id } }); return; }
  router.push({ pathname: '/t/[id]', params: pick && pick.length ? { id, pick: pick.join(',') } : { id } });
};

// a few overlapping card pictures
function Thumbs({ keys, width = 34, max = 4 }) {
  const ks = (keys || []).filter(Boolean).slice(0, max);
  if (!ks.length) return null;
  return <View style={{ flexDirection: 'row' }} dataSet={{ nozoom: '' }}>{ks.map((k, i) => <View key={k + i} style={{ marginLeft: i ? -width * 0.4 : 0 }}><CardArt k={k} width={width} noZoom /></View>)}</View>;
}

function Way({ icon, label, count, onPress }) {
  const c = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={count ? `${label}: ${count} waiting` : label}
      style={({ pressed }) => ({ flexGrow: 1, flexBasis: 96, minHeight: 64, borderRadius: 10, borderWidth: 1, borderColor: c.edge, backgroundColor: pressed ? c.raise : c.soft, paddingHorizontal: 12, paddingVertical: 10, gap: 6 })}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Ionicons name={icon} size={18} color={c.ink} />
        {count ? <View style={{ minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 6, backgroundColor: c.brand, alignItems: 'center', justifyContent: 'center' }}><T w="bold" size={11.5} style={{ color: c.onBrand }}>{count}</T></View> : null}
      </View>
      <T w="medium" size={13} numberOfLines={1}>{label}</T>
    </Pressable>
  );
}

function Who({ x, right }) {
  const c = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <T w="semi" size={15} numberOfLines={1}>{x.name}</T>
        {placeText(x) ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}><Ionicons name="location-outline" size={12} color={c.mute} /><T mute size={12} numberOfLines={1}>{placeText(x)}</T></View> : null}
      </View>
      {right}
    </View>
  );
}

function Match({ x }) {
  const c = useTheme();
  const both = x.has_n > 0 && x.wants_n > 0;
  const label = [x.has_n ? `has ${n(x.has_n, 'card')} you’re after` : null, x.wants_n ? `is after ${n(x.wants_n, 'card')} on your trade list` : null].filter(Boolean).join(', and ');
  return (
    <Pressable onPress={() => openList(x.id, (x.has || []).map(h => h.id))} accessibilityRole="button" accessibilityLabel={`${x.name} ${label}`} testID="match-row"
      style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
      <Panel lit={both} style={{ gap: 10 }}>
        <Who x={x} right={<Ionicons name="chevron-forward" size={18} color={c.mute} />} />
        <TrustLine trust={x.trust} />
        {x.has_n ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Thumbs keys={(x.has || []).map(h => h.card)} />
          <T size={13.5} style={{ flex: 1 }}>{`Has `}<T w="bold" size={13.5}>{n(x.has_n, 'card')}</T>{` you’re after`}</T>
        </View> : null}
        {x.wants_n ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Thumbs keys={x.wants} />
          <T size={13.5} style={{ flex: 1 }}>{`Is after `}<T w="bold" size={13.5}>{n(x.wants_n, 'card')}</T>{` on your trade list`}</T>
        </View> : null}
        {both ? <T w="medium" size={12.5} style={{ color: c.brand }}>You each have something the other wants</T> : null}
      </Panel>
    </Pressable>
  );
}

function FeedRow({ x }) {
  const c = useTheme(), d = useData();
  const line = { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderTopWidth: 1, borderTopColor: c.line };
  if (x.t === 'done') return (
    <View style={line} testID="feed-done">
      <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: c.brandTint, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="checkmark-done" size={17} color={c.brand} /></View>
      <View style={{ flex: 1 }}>
        <T w="semi" size={14}>A verified trade was completed</T>
        <T mute size={12}>{`${n(x.n, 'card')} checked by OneMate and sent on · ${ago(x.at)}`}</T>
      </View>
    </View>
  );
  if (x.t === 'store') return (
    <Pressable onPress={() => router.push({ pathname: '/listing/[id]', params: { id: x.id } })} accessibilityRole="button" style={({ pressed }) => [line, { opacity: pressed ? 0.7 : 1 }]} testID="feed-store">
      {x.k ? <CardArt k={x.k} width={34} noZoom /> : <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: c.soft, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="pricetag-outline" size={16} color={c.ink} /></View>}
      <View style={{ flex: 1, minWidth: 0 }}>
        <T w="semi" size={14} numberOfLines={1}>{x.title}</T>
        <T mute size={12}>{`New in the OneMate store · ${dollars(x.price)} · ${ago(x.at)}`}</T>
      </View>
      <Ionicons name="chevron-forward" size={16} color={c.mute} />
    </Pressable>
  );
  const want = x.t === 'want', cards = x.cards || [];
  return (
    <Pressable onPress={() => openList(x.id)} accessibilityRole="button" testID={want ? 'feed-want' : 'feed-list'}
      accessibilityLabel={want ? `${x.name} is after ${n(cards.length, 'card')}` : `${x.name} has ${n(x.count, 'card')} up for trade`}
      style={({ pressed }) => [line, { opacity: pressed ? 0.7 : 1, alignItems: 'flex-start' }]}>
      <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
        <T size={14} numberOfLines={2}><T w="semi" size={14}>{x.name}</T>{want ? ` is after ${n(cards.length, 'card')}` : ` has ${n(x.count, 'card')} up for trade`}</T>
        <T mute size={12} numberOfLines={1}>{[placeText(x), ago(x.at)].filter(Boolean).join(' · ')}</T>
        <TrustLine trust={x.trust} size={11.5} />
        {want && x.yours > 0 ? <T w="medium" size={12.5} style={{ color: c.brand }}>{`You have ${x.yours === 1 ? 'one' : x.yours} of them on your trade list`}</T> : null}
        {want && cards.length ? <T mute size={12} numberOfLines={1}>{cards.slice(0, 3).map(k => { const cd = d.card(k); return cd ? `${clean(cd.n).replace(/\s*\(.*$/, '')} ${cd.num || ''}`.trim() : null; }).filter(Boolean).join(', ')}</T> : null}
      </View>
      <Thumbs keys={cards} />
      <Ionicons name="chevron-forward" size={16} color={c.mute} style={{ marginTop: 10 }} />
    </Pressable>
  );
}

// pick a card to post as wanted: search the catalogue, or tap one from your watchlist
function WantSheet({ open, onClose, wants, onAdd }) {
  const d = useData(), c = useTheme();
  const [q, setQ] = useState('');
  useEffect(() => { if (!open) setQ(''); }, [open]);
  const have = new Set(wants);
  const hits = useMemo(() => {
    if (!open || !d.cat) return [];
    const s = q.trim();
    if (s.length >= 2) return searchCards(d.index, s, 40).filter(x => /^[tj]:/.test(x.k)).slice(0, 25);
    return (d.favs || []).map(f => d.card(f.card)).filter(x => x && /^[tj]:/.test(x.k)).slice(0, 25);
  }, [open, q, d.cat, d.favs]);
  return (
    <Sheet open={open} onClose={onClose} title="Add a wanted card">
      <SearchBar value={q} onChangeText={setQ} placeholder="Card name or number" autoFocus={false} />
      <T mute size={12}>{q.trim().length >= 2 ? `${hits.length ? 'Tap a card to post it' : 'No cards found'}` : hits.length ? 'From your watchlist. Or search for any card.' : 'Search for the card you’re after.'}</T>
      <View style={{ gap: 2, minHeight: 160 }}>
        {hits.map(x => {
          const on = have.has(x.k);
          return (
            <Pressable key={x.k} onPress={() => !on && onAdd(x.k)} disabled={on} accessibilityRole="button" accessibilityLabel={`${clean(x.n)}${on ? ', already wanted' : ''}`}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6, opacity: on ? 0.45 : pressed ? 0.6 : 1 })}>
              <CardArt k={x.k} num={x.num} width={34} noZoom />
              <View style={{ flex: 1, minWidth: 0 }}>
                <T size={14} numberOfLines={1}>{nameParts(clean(x.n))[0]}</T>
                <T mute size={12} numberOfLines={1}>{[x.num, versionTag(d.cat, x)].filter(Boolean).join(' · ')}</T>
              </View>
              <Ionicons name={on ? 'checkmark' : 'add'} size={18} color={on ? c.mute : c.ink} />
            </Pressable>
          );
        })}
      </View>
    </Sheet>
  );
}

// tick: bumped by the page's pull-to-refresh
export function TradesView({ tick }) {
  const d = useData(), c = useTheme();
  const uid = d.session?.user?.id || null;
  const bs = useBinders(), store = useListings(), tester = useTester(d.session), plan = usePlan(d.session);
  const [hub, setHub] = useState(null);
  const [adding, setAdding] = useState(false), [more, setMore] = useState(false), [allFeed, setAllFeed] = useState(false);
  const keys = useMemo(() => (uid && d.cat ? wantKeys(d, bs.binders) : []), [uid, d.cat, d.favs, d.owned, bs.binders]);
  const keysRef = useRef(keys); keysRef.current = keys;
  const load = useCallback(() => loadHub(keysRef.current).then(setHub), []);
  // the first load waits a moment for the watchlist and binders, so matches aren't asked for twice
  useEffect(() => { const t = setTimeout(load, uid && !keys.length ? 500 : 0); return () => clearTimeout(t); }, [uid, keys.length, tick]);
  // blocked or unblocked someone: clear what's on screen, then load again without them
  const blocks = useBlocks(), seenBlocks = useRef(blocks);
  useEffect(() => { if (seenBlocks.current === blocks) return; seenBlocks.current = blocks; setHub(null); load(); }, [blocks]);

  const me = hub?.me || null, wants = me?.wants || [];
  const addWant = async k => {
    haptic();
    try { const list = await setWant(k, true); setHub(h => (h && h.me ? { ...h, me: { ...h.me, wants: list } } : h)); setAdding(false); toast(me?.listed ? 'Posted: people with it on their trade list will see you’re after it' : 'Saved. It shows to others once your trade list is findable'); }
    catch (e) { toast(e.message); }
  };
  const dropWant = async k => {
    haptic();
    try { const list = await setWant(k, false); setHub(h => (h && h.me ? { ...h, me: { ...h.me, wants: list } } : h)); toast('Taken off your wanted cards', { action: { label: 'Undo', onPress: () => addWant(k) } }); }
    catch (e) { toast(e.message); }
  };

  // the feed: what the database sent, plus cards put in the OneMate store in the last 14 days
  const feed = useMemo(() => {
    const since = Date.now() - 14 * 86400000;
    const shop = (store.live || []).filter(l => l.created_at && new Date(l.created_at).getTime() > since).slice(0, 6)
      .map(l => ({ t: 'store', at: l.created_at, id: l.id, k: l.k, title: l.title, price: l.price }));
    return [...(hub?.feed || []), ...shop].sort((a, b) => String(b.at).localeCompare(String(a.at)));
  }, [hub, store.live]);
  const matches = hub?.matches || [];
  const shownMatches = more ? matches : matches.slice(0, 4), shownFeed = allFeed ? feed : feed.slice(0, 12);

  return (
    <View style={{ gap: 12, marginTop: 12 }}>
      {tester && uid ? <Harbour keys={keys} tick={tick} owner={plan.owner} /> : null}
      {hub?.status === 'ok' && hub.people ? <T mute size={13} testID="trade-stats">{`${n(hub.people, 'collector')} sharing ${n(hub.cards, 'card')} for trade`}</T> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Way icon="people-outline" label="Find traders" onPress={() => router.push('/traders')} />
        <Way icon="paper-plane-outline" label="Requests" count={me?.waiting || 0} onPress={() => router.push(uid ? '/trades' : { pathname: '/account', params: { back: '1' } })} />
        <Way icon="qr-code-outline" label="My trade list" onPress={() => router.push('/tradeqr')} />
        {tester ? <Way icon="shield-checkmark-outline" label="Verified trades" onPress={() => router.push('/verified')} /> : null}
      </View>

      {hub?.status === 'missing' && plan.owner ? <Note tone="warn" title="One database step first">{`Matches, wanted cards and the feed switch on once ${HUB_SQL} has been run in Supabase › SQL Editor. Until then people only see the buttons above.`}</Note> : null}
      {hub?.status === 'error' ? <Note title="Couldn’t load trades" action="Try again" onAction={load}>Check your connection.</Note> : null}
      {!hub ? <View style={{ gap: 10 }}><Skel h={22} w={160} /><Skel h={96} r={12} /><Skel h={96} r={12} /></View> : null}

      {hub?.status === 'ok' ? <>
        {!uid ? <Panel style={{ gap: 10 }}>
          <T w="semi" size={15}>See who has the cards you’re after</T>
          <T mute size={13}>Sign in and OneMate checks every trade list against your watchlist and the empty pockets in your binders.</T>
          <Button onPress={() => router.push({ pathname: '/account', params: { back: '1' } })}>Sign in</Button>
        </Panel> : null}
        {uid && !me?.listed ? <Note title={me?.live ? 'People can’t find your cards yet' : 'Put cards up for trade'} action="Set up" onAction={() => router.push('/tradeqr')}>
          {me?.live ? 'Your trade list is on, but hidden from search. Switch on “Let people find my trade list” to be matched with people who want your cards.'
            : 'Switch your trade list on and pick a binder or group. It goes live straight away, and people after your cards get matched with you.'}</Note> : null}

        {uid ? <>
          <Heading style={{ marginTop: 10 }} right={matches.length ? <T mute size={13}>{matches.length}</T> : null}>Matches for you</Heading>
          {!matches.length ? <Panel testID="no-matches"><T mute size={13.5}>{keys.length || (me?.on_list || 0) > 0
            ? 'No one has a card you’re after right now, and no one has posted a wanted card that’s on your trade list. New trade lists are checked every time you open this tab.'
            : 'Nothing to match yet. Watch a few cards, start a set binder, or put cards up for trade, and OneMate finds the people for you.'}</T></Panel> : null}
          {shownMatches.map(x => <Match key={x.id} x={x} />)}
          {matches.length > shownMatches.length ? <Pressable onPress={() => setMore(true)} hitSlop={8} accessibilityRole="button"><T w="semi" size={13} style={{ color: c.ink }}>{`Show ${matches.length - shownMatches.length} more`}</T></Pressable> : null}
          {matches.length || keys.length ? <T mute size={12}>Matched from your watchlist and the empty pockets in your set binders. Nobody else sees those.</T> : null}

          <Heading style={{ marginTop: 14 }} right={wants.length < MAX_WANTS ? <Pressable onPress={() => setAdding(true)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Add a wanted card"
            style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}><Ionicons name="add" size={16} color={c.ink} /><T w="semi" size={13}>Add</T></Pressable> : <T mute size={12.5}>{`${MAX_WANTS} of ${MAX_WANTS}`}</T>}>Wanted by you</Heading>
          {!wants.length ? <T mute size={13}>Post a card you’re after. Anyone with it on their trade list sees your name beside it and can send you a trade request.</T>
            : <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }} testID="my-wants">
              {wants.map(k => {
                const cd = d.card(k);
                return (
                  <View key={k} style={{ width: 62, gap: 4 }}>
                    <Pressable onPress={() => cd && router.push({ pathname: '/card/[k]', params: { k } })} accessibilityRole="button" accessibilityLabel={cd ? clean(cd.n) : 'Card'} dataSet={{ nozoom: '' }}>
                      <CardArt k={k} num={cd?.num} width={62} noZoom /></Pressable>
                    <Pressable onPress={() => dropWant(k)} hitSlop={6} accessibilityRole="button" accessibilityLabel={`Take ${cd ? clean(cd.n) : 'this card'} off your wanted cards`}
                      style={{ alignItems: 'center' }}><T mute size={11.5}>Remove</T></Pressable>
                  </View>
                );
              })}
            </View>}
          {wants.length && !me?.listed ? <T mute size={12}>Only you can see these until your trade list is findable.</T> : null}
        </> : null}

        <Heading style={{ marginTop: 14 }}>Latest</Heading>
        {!feed.length ? <Panel testID="no-feed"><T mute size={13.5}>Nothing here yet. Be the first: put a binder up for trade and it shows here straight away.</T></Panel>
          : <View style={{ borderBottomWidth: 1, borderBottomColor: c.line }} testID="trade-feed">{shownFeed.map((x, i) => <FeedRow key={x.t + (x.id || '') + i} x={x} />)}</View>}
        {feed.length > shownFeed.length ? <Pressable onPress={() => setAllFeed(true)} hitSlop={8} accessibilityRole="button"><T w="semi" size={13}>{`Show ${feed.length - shownFeed.length} more`}</T></Pressable> : null}

        <View style={{ gap: 6, marginTop: 6 }}>
          <T mute size={12}>{SIGHTED_MEANS}</T>
          {uid && !me?.trust?.sighted ? <Pressable onPress={() => router.push('/tradeqr')} hitSlop={8} accessibilityRole="link"><T w="semi" size={13}>Get “Binder sighted” for your list ›</T></Pressable> : null}
        </View>
      </> : null}
      <WantSheet open={adding} onClose={() => setAdding(false)} wants={wants} onAdd={addWant} />
    </View>
  );
}

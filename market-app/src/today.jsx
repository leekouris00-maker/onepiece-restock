// "Today" on Home (6 Dec 2026): what's new since you last looked, in one swipeable row of small tiles, above your
// collection value. It replaces the stack that used to sit there (rewards card, price alerts panel, eBay deals panel),
// so the top of Home changes every day without pushing your value down the screen.
// A tile only shows when it has something to say. Tap a tile to open the full page.
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { clean, supabase, useData } from './data';
import { useTheme } from './theme';
import { CardArt, Change, T } from './ui';
import { useWide } from './layout';
import { usePref } from './prefs';
import { usePoints, berries, rankOf, CHECKIN, withPro, comebackReady, voyageReady } from './points';
import { Bar, nextReward } from './bounty';
import { useDeals } from './deals';
import { usePick, pickTile, since as sinceSec } from './toppick';
import { leftWords, usePlan } from './earn';
import { ProTag, lockedFor } from './buy';
import { useTester } from './beta';
import { RESTOCKS_LIVE } from './soon';
import { HScroll } from './hscroll';

const W = 212;                                         // tile width on a phone: one and a bit show, so it reads as a row you swipe
const since = t => {
  const m = Math.max(0, Math.round((Date.now() - new Date(t).getTime()) / 60000));
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 24 * 60 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
};

function Tile({ icon, art, kicker, title, children, onPress, a11y, strong, wide, full }) {
  const c = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={a11y || `${kicker}: ${title}`}
      style={({ pressed, hovered }) => ({ width: full ? '100%' : wide ? undefined : W, flexGrow: wide ? 1 : 0, flexBasis: wide ? 220 : undefined, maxWidth: wide ? 340 : undefined,
        minHeight: 84, padding: 12, gap: 6, borderRadius: 12, borderWidth: 1, borderColor: strong ? c.accentDim : c.line,
        backgroundColor: pressed || hovered ? c.raise : c.panel })}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Ionicons name={icon} size={13} color={c.mute} />
        <T size={11.5} w="semi" mute style={{ flex: 1, letterSpacing: 0.3 }} numberOfLines={1}>{kicker.toUpperCase()}</T>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        {art}
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <T w="semi" size={14} numberOfLines={1}>{title}</T>
          {children}
        </View>
      </View>
    </Pressable>
  );
}

// the item in your collection whose value moved the most (in dollars): today if prices moved today, else this week
function useMover() {
  const d = useData();
  return useMemo(() => {
    if (!d.cat) return null;
    const live = d.owned.filter(o => o.status !== 'sold');
    for (const [days, word] of [[1, 'today'], [7, 'this week']]) {
      let best = null;
      for (const o of live) {
        const a = d.unitAt(o, 0), b = d.unitAt(o, days), q = Number(o.qty) || 1;
        if (!a || !b || a === b || Math.abs(a - b) / b < 0.005) continue;
        const diff = Math.abs(a - b) * q;
        if (diff >= 0.5 && (!best || diff > best.diff)) best = { o, now: a * q, then: b * q, diff, word };
      }
      if (best) return best;
    }
    return null;
  }, [d.owned, d.cat, d.comps, d.sales]);
}

// newest restock posts for your state (the same feed as Market › Restocks), checked when Home opens, at most once a minute
function useLatestRestock(tester) {
  const [state] = usePref('restockState', 'ALL');
  const [post, setPost] = useState(null);
  const last = useRef(0);
  useFocusEffect(useCallback(() => {
    if (!(RESTOCKS_LIVE || tester) || !supabase || Date.now() - last.current < 60000) return;   // switched off at launch (src/soon.js)
    last.current = Date.now();
    supabase.rpc('restock_feed', { st: state === 'ALL' ? null : state, lim: 5 }).then(r => {
      const p = !r.error && (r.data || []).find(x => x && x.created_at && Date.now() - new Date(x.created_at).getTime() < 2 * 864e5);
      setPost(p || null);
    }, () => {});
  }, [state, tester]));
  return post;
}

export function TodayStrip({ style }) {
  const d = useData(), c = useTheme(), wide = useWide();
  const pts = usePoints();
  const mover = useMover();
  const { list: deals } = useDeals();
  const { pick: dealPick, board, suggest, queue, suggestQueue, approval } = usePick();
  // 14 Dec 2026: the suggested pick shows when there's no deal; 15 Dec: the best solid value listing comes before it
  const pick = dealPick || board[0] || suggest;      // 15 Dec (late): the best row of the deals board
  const waiting = [...queue, ...suggestQueue], pending = waiting[0];
  const plan = usePlan(d.session), locked = lockedFor(plan);
  const tester = useTester(d.session), restock = useLatestRestock(tester);      // 17 Dec 2026: picks and the Deal Checker are for testers only (src/beta.jsx)
  const newDeals = (deals || []).filter(x => Date.now() - new Date(x.found_at).getTime() < 3 * 864e5);

  const tiles = [];
  // Owner only (13 Dec 2026; several since 14 Dec): picks waiting for review come first, so they're seen before they go stale
  if (plan.owner && approval && pending) {
    const sug = pending.kind === 'suggest', more = waiting.length - 1;
    const img = sug ? pending.listing_image || pending.image : pending.image;
    tiles.push(
      <Tile key="approve" icon="shield-checkmark-outline" kicker={waiting.length > 1 ? `${waiting.length} picks to review` : sug ? 'Suggested pick to review' : 'Top pick to review'}
        title={sug ? pending.name : pending.title} strong wide={wide}
        a11y={`${waiting.length} ${waiting.length === 1 ? 'pick' : 'picks'} waiting for you to post or skip: ${sug ? pending.name : pending.title}`}
        art={img ? <Image alt="" source={{ uri: img }} style={{ width: 30, height: 42, borderRadius: 4 }} contentFit="cover" /> : null}
        onPress={() => router.push('/pick')}>
        <T size={12.5} numberOfLines={1} style={{ color: c.accent }}>{`A$${Number(pending.total).toFixed(2)} · ${sug ? `sells for A$${Math.round(pending.worth)}` : `${Math.round(pending.pct)}% under`}${more ? ` · +${more} more` : ''} · Tap to post or skip`}</T>
      </Tile>
    );
  }
  // rewards: first when there's something to do (Morning Log not read yet, a bounty to claim), otherwise last
  let rewards = null, rewardsFirst = false;
  if (pts.mode === 'server' || pts.mode === 'device') {
    const nr = nextReward(pts.pts, pts), r = pts.bounty != null ? rankOf(pts.bounty) : null;
    const ready = (pts.quests || []).filter(q => q.done && !q.claimed).length;
    const left = (pts.quests || []).filter(q => !q.claimed).length;
    const back = pts.comeback && !pts.comeback.claimed ? pts.comeback : null, stops = voyageReady(pts).length;   // 15 Dec 2026
    rewardsFirst = !pts.checkedIn || ready > 0 || comebackReady(pts) || stops > 0;
    const title = back && (!pts.checkedIn || comebackReady(pts)) ? (comebackReady(pts) ? 'Welcome back: claim your bonus' : `Welcome back · day ${Math.min(back.need, back.days + 1)} of ${back.need}`)
      : !pts.checkedIn ? 'Today’s Morning Log' : stops && !ready ? 'Voyage bounty to claim' : ready ? `${ready} ${ready === 1 ? 'bounty' : 'bounties'} to claim` : r ? `${r.label} · ${berries(pts.bounty, true)}` : 'Rewards';
    const sub = !pts.checkedIn ? `${pts.streak ? `${pts.streak}-day streak · ` : ''}+${pts.e(CHECKIN)} points${withPro(pts, CHECKIN)}`
      : left ? `${left} weekly ${left === 1 ? 'bounty' : 'bounties'} left` : nr.next ? `${nr.toGo.toLocaleString()} points to ${nr.next.label}` : 'All done this week';
    rewards = (
      <Tile key="rewards" icon={pts.checkedIn ? 'gift-outline' : 'newspaper-outline'} kicker={pts.checkedIn ? 'Rewards' : 'Daily check-in'} title={title}
        strong={rewardsFirst} wide={wide} onPress={() => router.push('/rewards')}>
        <T mute size={12.5} numberOfLines={1} style={ready && pts.checkedIn ? { color: c.accent } : null}>{sub}</T>
        {nr.next ? <View style={{ marginTop: 3 }}><Bar frac={nr.frac} h={4} /></View> : null}
      </Tile>
    );
  }
  // free Pro trial running: say how long is left, first in the row for the last 3 days
  const trialTile = plan.live && plan.trial ? (
    <Tile key="trial" icon="sparkles-outline" kicker="Free Pro trial" title={leftWords(plan.trialLeft).replace(/^./, x => x.toUpperCase())} strong={plan.trialLeft <= 3} wide={wide}
      onPress={() => router.push('/pro')}>
      <T mute size={12.5} numberOfLines={1}>{plan.trialLeft <= 3 ? 'Keep Pro: see the plans' : 'Unlimited scans, alerts, weekly report'}</T>
    </Tile>) : null;
  if (trialTile && plan.trialLeft <= 3) tiles.push(trialTile);
  if (rewards && rewardsFirst) tiles.push(rewards);
  // Pro Vault (12 Dec 2026): free accounts see the points this month's rewards would have paid with Pro
  const missed = pts.mode === 'server' && pts.rate && pts.rate.live && pts.rate.pct < pts.rate.pro && pts.month ? pts.month.missed || 0 : 0;
  if (missed > 0) tiles.push(
    <Tile key="vault" icon="lock-closed-outline" kicker="Pro Vault" title={`${missed.toLocaleString()} points left on the table`} wide={wide}
      onPress={() => router.push('/rewards')} a11y={`Pro Vault: ${missed} points left on the table this month`}>
      <T mute size={12.5} numberOfLines={1}>{`This month, about ${berries(missed, true)} bounty · Unlock my vault`}</T>
    </Tile>);

  // Our top pick (Pro): the best eBay deal right now; free accounts see how good it is, not what it is
  const pt = tester ? pickTile(pick, false) : null;
  if (pt) {
    tiles.push(
      <Tile key="pick" icon={pick.kind === 'suggest' ? 'star-outline' : 'trophy-outline'} kicker={`${pick.kind === 'suggest' ? 'Our suggested pick' : pt.label} · checked ${sinceSec(pick.checked || pick.picked)}`} title={pt.title} strong wide={wide}
        a11y={`${pick.kind === 'suggest' ? 'Our suggested pick' : pt.label}: ${pt.title}, ${pt.sub}`}
        art={pick.image ? <Image alt="" source={{ uri: pick.image }} style={{ width: 30, height: 42, borderRadius: 4 }} contentFit="cover" /> : null}
        onPress={() => router.push('/pick')}>
        <T size={12.5} numberOfLines={1} style={{ color: c.up }}>{pt.sub}</T>
      </Tile>
    );
  }

  // Deal Checker (16 Dec 2026): always there, next to the deals it belongs with
  if (tester) tiles.push(
    <Tile key="check" icon="shield-checkmark-outline" kicker="Deal Checker · beta" title="Found a card on eBay?" wide={wide}
      a11y="Deal Checker: paste a listing and see if it's a good buy" onPress={() => router.push('/check')}>
      <T mute size={12.5} numberOfLines={1}>Paste the link: good buy or overpriced</T>
    </Tile>);

  if (d.alerts.length) {
    const { f, c: card, a, dir } = d.alerts[0], more = d.alerts.length - 1;
    tiles.push(
      <Tile key="alert" icon="notifications-outline" kicker={more ? `Price alerts · ${d.alerts.length}` : 'Price alert'} title={clean(card.n)} strong wide={wide}
        art={<CardArt k={card.k} photo={d.photoOf(card.k)} num={card.num} width={30} noZoom />}
        onPress={() => (more ? router.push('/watchlist') : router.push({ pathname: '/card/[k]', params: { k: f.card } }))}>
        <T size={12.5} numberOfLines={1} style={{ color: dir === 'below' ? c.down : c.up }}>{`${dir === 'below' ? 'Dropped to' : 'Rose to'} ${d.aud(a)}`}</T>
      </Tile>
    );
  }

  if (mover) {
    const card = d.card(mover.o.card);
    tiles.push(
      <Tile key="mover" icon={mover.now > mover.then ? 'trending-up' : 'trending-down'} kicker={`Top mover ${mover.word}`} a11y={`Your top mover ${mover.word}: ${card ? clean(card.n) : mover.o.name || 'Item'}`} wide={wide}
        title={card ? clean(card.n) : mover.o.name || 'Item'}
        art={card ? <CardArt k={card.k} photo={d.photoOf(card.k)} num={card.num} width={30} noZoom /> : null}
        onPress={() => router.push({ pathname: '/item/[id]', params: { id: mover.o.id } })}>
        <Change now={mover.now} then={mover.then} aud={d.aud} size={12.5} />
      </Tile>
    );
  }

  if (restock) {
    tiles.push(
      <Tile key="restock" icon="radio-outline" kicker={`Restock · ${since(restock.created_at)}`} title={restock.title || 'Restock'} wide={wide}
        onPress={() => router.navigate({ pathname: '/market', params: { tab: 'restocks', part: 'live' } })}>
        <T mute size={12.5} numberOfLines={1}>{[restock.store, restock.suburb, restock.state === 'ONLINE' ? 'Online' : restock.state].filter(Boolean).join(' · ') || 'See Restocks'}</T>
      </Tile>
    );
  }

  if (newDeals.length) {
    const x = newDeals[0];
    tiles.push(
      <Tile key="deals" icon="pricetag-outline" kicker="eBay deals" title={`${newDeals.length} new ${newDeals.length === 1 ? 'deal' : 'deals'}`} wide={wide}
        onPress={() => router.push('/deals')}>
        <T mute size={12.5} numberOfLines={1}>{`${clean(x.title || '')} · A$${Number(x.price).toLocaleString('en-AU', { maximumFractionDigits: 0 })}`}</T>
      </Tile>
    );
  }

  if (trialTile && plan.trialLeft > 3) tiles.push(trialTile);
  if (rewards && !rewardsFirst) tiles.push(rewards);
  if (!tiles.length) return null;

  return (
    <View style={[{ marginTop: 14, gap: 8 }, style]} accessibilityLabel="Today">
      <T w="semi" size={14}>Today</T>
      {wide
        ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{tiles}</View>
        : tiles.length === 1 ? React.cloneElement(tiles[0], { full: true })      /* one thing today: it gets the full width, not a lone small tile */
        : <HScroll contentContainerStyle={{ gap: 8, paddingHorizontal: 18 }} style={{ marginHorizontal: -18 }}>{tiles}</HScroll>}
    </View>
  );
}

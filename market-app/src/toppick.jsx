// Our top pick (6 Dec 2026), for Pro: the single best eBay deal right now. Chosen every 30 minutes by top_pick.py
// (inside ebay_value.py) and saved as "pick" in ebay_value.json. A listing only becomes the pick if it's well under
// what the card is worth, not suspiciously cheap, under eBay sold prices where we have them, from a strong seller,
// language confirmed, nothing in the title saying fake/graded/damaged, and the card's price is holding up.
// The listing is looked at again right before it's shown. Free accounts (while Pro is on) see how good it is, not what it is.
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Image } from 'expo-image';
import Ionicons from '@expo/vector-icons/Ionicons';
import { loadJSON, supabase, track, useData } from './data';
import { toast } from './toast';
import { useTheme } from './theme';
import { Button, Panel, Skel, T } from './ui';
import { openBuy, usePlan } from './earn';
import { ProTag, goPro, lockedFor } from './buy';

const aud = n => 'A$' + Number(n).toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const whole = n => 'A$' + Math.round(Number(n)).toLocaleString('en-AU');
export const since = t => {
  const m = Math.max(1, Math.round((Date.now() / 1000 - t) / 60));
  return m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
};

// one copy of ebay_value.json for Home, the pick page and Market › eBay deals. Fresh at most every 10 minutes, except
// (13 Dec 2026) where Pro sees the whole pick: there it's at most a minute old, and it reloads whenever the page or the
// app comes back to the front, so a pick notification opens on that pick. (The file is ~550 KB, so not for everyone.)
let cache = null, cacheAt = 0, cacheQuick = false, inflight = null, inflightQuick = false;
const subs = new Set();
function load(force, quick) {
  // a copy fetched the hourly way can be ~10 minutes old (browser + GitHub caches), so a quick reader wants its own
  if (!force && cache && (cacheQuick || !quick) && Date.now() - cacheAt < (quick ? 60000 : 10 * 60000)) return Promise.resolve(cache);
  if (inflight) return inflightQuick || !quick ? inflight : inflight.then(() => load(force, quick));
  inflightQuick = !!quick;
  inflight = loadJSON('ebay_value.json', true, quick ? 60000 : undefined).then(([j]) => {
    if (j) { cache = j; cacheAt = Date.now(); cacheQuick = !!quick; subs.forEach(f => f(j)); }
    return cache;
  }).finally(() => { inflight = null; });
  return inflight;
}
// { ready, pick } — pick is null when nothing is good enough right now
export function usePick(quick) {
  const [data, setData] = useState(cache);
  useEffect(() => { subs.add(setData); load(false, quick); return () => subs.delete(setData); }, [quick]);
  useFocusEffect(useCallback(() => { if (quick) load(false, true); }, [quick]));
  useEffect(() => {
    if (!quick || typeof document === 'undefined') return;
    const back = () => { if (document.visibilityState === 'visible') load(false, true); };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [quick]);
  return { ready: !!data, pick: data ? data.pick || null : null, pending: data ? data.pending || null : null,
    approval: !!(data && data.approval), updated: data ? data.updated : null, reload: () => load(true) };
}

function Why({ lines }) {
  const c = useTheme();
  return (
    <View style={{ gap: 7 }}>
      {lines.map(l => (
        <View key={l} style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
          {/check it yourself|No other copies/.test(l)
            ? <Ionicons name="alert-circle" size={16} color={c.gold || c.accent} style={{ marginTop: 1 }} />
            : <Ionicons name="checkmark-circle" size={16} color={c.up} style={{ marginTop: 1 }} />}
          <T size={13.5} style={{ flex: 1 }}>{l}</T>
        </View>
      ))}
    </View>
  );
}

// One number in the strip under the Pro card (13 Dec 2026: Pro now sees the dollar figures the free teaser hints at)
function Stat({ label, value, sub, good }) {
  const c = useTheme();
  return (
    <View style={{ flex: 1, alignItems: 'center', paddingHorizontal: 4, gap: 1 }}>
      <T mute size={11} w="semi" style={{ letterSpacing: 0.3 }}>{label.toUpperCase()}</T>
      <T w="bold" size={17} style={good ? { color: c.up } : null}>{value}</T>
      <T mute size={11} numberOfLines={1}>{sub}</T>
    </View>
  );
}

// The full card: on the pick page and at the top of Market › eBay deals
export function TopPickCard({ style, more }) {
  const d = useData(), c = useTheme(), plan = usePlan(d.session);
  const locked = lockedFor(plan);
  const { ready, pick: p, updated } = usePick(!locked && plan.member);   // fresh copy only once we know it's Pro
  const head = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Ionicons name="trophy" size={15} color={c.gold || c.accent} />
      <T size={12} w="semi" mute style={{ letterSpacing: 0.4, flex: 1 }}>{`OUR TOP PICK${p && p.tier === 2 ? ' · BEST RIGHT NOW' : ''}`}</T>
      <ProTag />
    </View>
  );
  if (!ready) return <Panel style={style}>{head}<Skel h={120} /></Panel>;
  if (!p) return (
    <Panel style={style}>{head}
      <T w="semi" size={15}>Nothing good enough right now</T>
      <T mute size={13.5}>{`We only pick a listing that passes every check, so sometimes there isn’t one. New eBay listings are checked every 30 minutes${typeof updated === 'number' ? ` (last check ${since(updated)})` : ''}.`}</T>
    </Panel>
  );
  const ja = p.lang === 'ja';
  const post = p.price != null ? p.total - p.price : 0, saved = p.under ?? p.worth - p.total;
  if (locked) return (
    <Panel style={style}>{head}
      <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
        <View style={{ width: 64, height: 89, borderRadius: 7, backgroundColor: c.raise, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="lock-closed" size={22} color={c.mute} />
        </View>
        <View style={{ flex: 1, gap: 3 }}>
          <T w="bold" size={20} style={{ color: c.up }}>{`${Math.round(p.pct)}% under`}</T>
          <T size={14}>{`${ja ? 'A Japanese' : 'An English'} card worth about ${whole(p.worth)}, listed on eBay for ${whole(p.total)} delivered.`}</T>
          <T mute size={12.5}>{`${p.resale ? `About ${whole(p.gain)} profit if resold, after fees and postage` : `${whole(p.under ?? p.worth - p.total)} below ${p.base === 'sold' && (p.worth_from || 'sold') === 'sold' ? 'recent sales' : 'what it’s worth'}`} · picked ${since(p.picked)}`}</T>
        </View>
      </View>
      <Button onPress={() => { track('pick_locked'); goPro('pick'); }}>See today’s pick with Pro</Button>
    </Panel>
  );
  return (
    <Panel style={style}>{head}
      <View style={{ flexDirection: 'row', gap: 14 }}>
        <Pressable onPress={() => (p.card ? router.push({ pathname: '/card/[k]', params: { k: p.card } }) : null)} disabled={!p.card} accessibilityLabel="Card prices">
          <View style={{ width: 96, height: 134, borderRadius: 8, overflow: 'hidden', backgroundColor: c.raise }}>
            {p.image ? <Image source={{ uri: p.image.replace('s-l225', 's-l500') }} style={{ width: 96, height: 134 }} contentFit="cover" /> : null}
          </View>
        </Pressable>
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View style={{ paddingHorizontal: 6, paddingVertical: 1, borderRadius: 999, borderWidth: 1, borderColor: c.edge }}><T size={10.5} w="semi">{ja ? 'JP' : 'EN'}</T></View>
            <T mono size={12} mute>{p.num}</T>
          </View>
          <T w="semi" size={14.5} numberOfLines={3}>{p.title}</T>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
            <T w="bold" size={22}>{aud(p.total)}</T>
            <T w="semi" size={14} style={{ color: c.up }}>{`${Math.round(p.pct)}% under`}</T>
          </View>
          {p.price != null ? <T mute size={12.5}>{post > 0.5 ? `Card ${aud(p.price)} + ${aud(post)} postage${p.gst ? '/GST' : ''}, delivered to you` : 'Free postage to Australia'}</T> : null}
          {p.offers ? <View style={{ alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, backgroundColor: c.raise }}>
            <T size={11.5} w="semi">{`Takes offers · try ${whole((p.price ?? p.total) * 0.9)}${post > 0.5 ? ' + post' : ''}`}</T>
          </View> : null}
        </View>
      </View>
      <View style={{ flexDirection: 'row', borderRadius: 10, backgroundColor: c.raise, paddingVertical: 10 }}>
        <Stat label={p.base === 'sold' ? 'Sells for' : ja ? 'Other copies' : 'TCGplayer'} value={whole(p.worth)}
          sub={p.base === 'sold' && p.sold_n ? `median of ${p.sold_n} sales` : p.ref_n ? `median of ${p.ref_n}` : 'market price'} />
        <Stat label="You save" value={whole(saved)} sub={p.base === 'sold' ? 'vs what it sells for' : 'vs what it’s worth'} good />
        {p.resale && p.gain != null ? <Stat label="If you resell" value={whole(p.gain)} sub="after fees, post" good={p.gain > 0} />
          : <Stat label="Listed" value={since(p.listed || p.picked)} sub={p.where ? `from ${p.where}` : 'on eBay'} />}
      </View>
      <Why lines={p.why || []} />
      <Button icon="open-outline" onPress={() => { track('pick_open'); openBuy(p.url, 'pick:' + (p.card || p.num)); }}>{`Open on eBay · ${aud(p.total)}`}</Button>
      <T mute size={11.5}>{[`Picked ${since(p.picked)}`, `listing checked ${since(p.checked)}`, p.where ? `from ${p.where}` : null].filter(Boolean).join(' · ')}. Always look at the photos before you buy.</T>
      {more ? <Pressable onPress={() => router.push('/pick')} accessibilityRole="link" style={{ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start' }}>
        <T size={13} w="medium" style={{ color: c.accent }}>How we pick</T><Ionicons name="chevron-forward" size={14} color={c.accent} />
      </Pressable> : null}
    </Panel>
  );
}

// Owner only (12 Dec 2026): every pick waits for the owner's approval. ebay_value.py puts the best listing that
// passed every check (photo, seller, next-cheapest copy, sold prices) and isn't reviewed yet in "pending", and sends
// the owner a notification. Approve -> it becomes the live pick; Reject -> never picked again, and that seller is out.
// review_pick() (supabase/2026-12-12c-pick-reviews.sql) also starts the eBay job, so it shows in a minute or two.
export function PendingPick({ style }) {
  const d = useData(), c = useTheme(), plan = usePlan(d.session);
  const { pending: q, approval, pick, reload } = usePick();
  const [busy, setBusy] = useState(null);
  const [done, setDone] = useState({});
  if (!plan.owner || !approval) return null;
  if (!q) return (
    <Panel style={style}>
      <T size={12} w="semi" mute style={{ letterSpacing: 0.4 }}>WAITING FOR YOUR APPROVAL</T>
      <T mute size={13.5}>{pick ? 'Nothing new to review. The live pick is one you approved.' : 'Nothing to review right now. When a listing passes every check you’ll get a notification.'}</T>
    </Panel>
  );
  const decided = done[q.id];
  const review = async decision => {
    if (!supabase || busy) return;
    setBusy(decision);
    const { error } = await supabase.rpc('review_pick', { p_id: q.id, p_decision: decision, p_seller: q.seller_id || null,
      p_card: q.card || q.num, p_title: q.title, p_total: q.total });
    setBusy(null);
    if (error) { toast(error.message || 'Couldn’t save that'); return; }
    track('pick_' + decision);
    setDone(m => ({ ...m, [q.id]: decision }));
    toast(decision === 'approved' ? 'Approved: it goes live in a minute or two' : 'Rejected: that listing and seller won’t be picked');
    setTimeout(() => reload(), 90000);
  };
  return (
    <Panel style={[{ borderColor: c.gold || c.accent, borderWidth: 1 }, style]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Ionicons name="shield-checkmark" size={15} color={c.gold || c.accent} />
        <T size={12} w="semi" mute style={{ letterSpacing: 0.4, flex: 1 }}>{`WAITING FOR YOUR APPROVAL${q.tier === 2 ? ' · BEST RIGHT NOW' : ' · TOP PICK'}`}</T>
      </View>
      <View style={{ flexDirection: 'row', gap: 14 }}>
        <Pressable onPress={() => openBuy(q.url, 'review:' + (q.card || q.num))} accessibilityLabel="Open the listing on eBay">
          <View style={{ width: 96, height: 134, borderRadius: 8, overflow: 'hidden', backgroundColor: c.raise }}>
            {q.image ? <Image source={{ uri: q.image.replace('s-l225', 's-l500') }} style={{ width: 96, height: 134 }} contentFit="cover" /> : null}
          </View>
        </Pressable>
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <T mono size={12} mute>{`${q.lang === 'ja' ? 'JP' : 'EN'} · ${q.num}${q.seller_id ? ` · seller ${q.seller_id}` : ''}`}</T>
          <T w="semi" size={14.5} numberOfLines={3}>{q.title}</T>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
            <T w="bold" size={20}>{aud(q.total)}</T>
            <T w="semi" size={14} style={{ color: c.up }}>{`${Math.round(q.pct)}% under`}</T>
          </View>
          <T mute size={12.5}>{`Recent eBay sales: median ${aud(q.sold)} (${q.sold_n})${q.price != null && q.total - q.price > 0.5 ? ` · card ${aud(q.price)} + postage/GST` : ''}`}</T>
        </View>
      </View>
      <Why lines={q.why || []} />
      <Button ghost icon="open-outline" onPress={() => openBuy(q.url, 'review:' + (q.card || q.num))}>Check the photos on eBay</Button>
      {decided ? <T w="semi" size={14} style={{ color: decided === 'approved' ? c.up : c.down }}>{decided === 'approved' ? 'Approved. It goes live in a minute or two.' : 'Rejected. The next listing that passes will come to you.'}</T> : (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button icon="checkmark" style={{ flex: 1 }} disabled={!!busy} onPress={() => review('approved')}>{busy === 'approved' ? 'Saving…' : 'Approve'}</Button>
          <Button danger icon="close" style={{ flex: 1 }} disabled={!!busy} onPress={() => review('rejected')}>{busy === 'rejected' ? 'Saving…' : 'Reject and ban seller'}</Button>
        </View>
      )}
      <T mute size={11.5}>{`Found ${since(q.checked)}. Only you see this. Rejecting also stops this seller’s listings being picked.`}</T>
    </Panel>
  );
}

// small tile for Home's Today row (src/today.jsx draws the tile; this gives it the words)
export function pickTile(p, locked) {
  if (!p) return null;
  return {
    title: locked ? `${Math.round(p.pct)}% under · ${p.lang === 'ja' ? 'Japanese' : 'English'} card` : p.title,
    sub: locked ? `Worth ~${whole(p.worth)} · join Pro to see it` : `${aud(p.total)} · ${Math.round(p.pct)}% under`,
  };
}

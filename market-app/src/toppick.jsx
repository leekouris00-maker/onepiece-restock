// Our top pick (6 Dec 2026), for Pro: the single best eBay deal right now. Chosen every 30 minutes by top_pick.py
// (inside ebay_value.py) and saved as "pick" in ebay_value.json. A listing only becomes the pick if it's well under
// what the card is worth, not suspiciously cheap, under eBay sold prices where we have them, from a strong seller,
// language confirmed, nothing in the title saying fake/graded/damaged, and the card's price is holding up.
// The listing is looked at again right before it's shown. Free accounts (while Pro is on) see how good it is, not what it is.
import { decided as isDecided, remember } from './pickdone';
import { askWith, withPrivate } from './privatedeals';
import { usePref } from './prefs';
import React, { useCallback, useEffect, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Image } from 'expo-image';
import Ionicons from '@expo/vector-icons/Ionicons';
import { loadJSON, supabase, track, useData } from './data';
import { toast } from './toast';
import { useTheme } from './theme';
import { Button, LiveDot, Panel, Sheet, Skel, T } from './ui';
import { CardRow } from './rows';
import { Unfold, Pulse } from './fx';
import { openBuy, usePlan } from './earn';
import { useWide } from './layout';
import { ProTag, goPro, lockedFor } from './buy';
import { BetaTag, useTester } from './beta';

const aud = n => 'A$' + Number(n).toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const whole = n => 'A$' + Math.round(Number(n)).toLocaleString('en-AU');
export const since = t => {
  const m = Math.max(1, Math.round((Date.now() / 1000 - t) / 60));
  return m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
};
// "6m", "3h", "2d": for the short "Verified 6m ago" stamp
const sinceShort = t => {
  const m = Math.max(1, Math.round((Date.now() / 1000 - t) / 60));
  return m < 60 ? `${m}m` : m < 1440 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`;
};
// re-draw every half minute, so "6m ago" keeps counting while the page stays open
function useTick(ms = 30000) {
  const [, set] = useState(0);
  useEffect(() => { const t = setInterval(() => set(x => x + 1), ms); return () => clearInterval(t); }, [ms]);
}

// one copy of ebay_value.json for Home, the pick page and Market › eBay deals. Fresh at most every 10 minutes, except
// (13 Dec 2026) where Pro sees the whole pick: there it's at most a minute old, and it reloads whenever the page or the
// app comes back to the front, so a pick notification opens on that pick. (The file is ~550 KB, so not for everyone.)
let cache = null, cacheAt = 0, cacheQuick = false, inflight = null, inflightQuick = false;
const subs = new Set();
function load(force, quick, now) {
  // a copy fetched the hourly way can be ~10 minutes old (browser + GitHub caches), so a quick reader wants its own
  if (!force && cache && (cacheQuick || !quick) && Date.now() - cacheAt < (quick ? 60000 : 10 * 60000)) return Promise.resolve(cache);
  if (inflight) return inflightQuick || !quick ? inflight : inflight.then(() => load(force, quick));
  inflightQuick = !!quick;
  inflight = loadJSON('ebay_value.json', true, now ? 15000 : quick ? 60000 : undefined).then(([f]) => withPrivate(f, askWith(supabase))).then(j => {
    if (j) { cache = j; cacheAt = Date.now(); cacheQuick = !!quick; subs.forEach(f => f(j)); }
    return cache;
  }).finally(() => { inflight = null; });
  return inflight;
}
// The deals board (15 Dec 2026): up to 10 rows, best first, each with a "kind": top / solid / checked / fair.
// A file from before the board has the pick and the solid value list, which is the same thing without the fill rows.
export const BOARD_KIND = { top: 'Top pick', solid: 'Solid value', checked: 'Checked', fair: 'Fair price' };
export const BOARD_FREE_FROM = 7;       // free accounts see rows 8-10 in full; the rest are Pro's
export function boardOf(data) {
  if (!data) return [];
  if (data.board) return data.board;
  return [data.pick ? { ...data.pick, kind: 'top' } : null, ...(data.solid || []).map(p => ({ ...p, kind: 'solid' }))].filter(Boolean);
}
// the listing ids a free account doesn't get: left out of the free eBay deals list too
export const boardProIds = data => boardOf(data).slice(0, BOARD_FREE_FROM).map(p => p.id);

const refresh = () => (Date.now() - cacheAt > 15000 ? load(true, true, true) : Promise.resolve(cache));
// { ready, pick } — pick is null when nothing is good enough right now
export function usePick(quick) {
  const [data, setData] = useState(cache);
  // 15 Dec 2026: the file could arrive after this component first drew but before it was listening (subs), and then
  // nothing ever handed it over: the card sat on its loading shimmer until the page was reopened. So take whatever
  // load() gives back as well.
  useEffect(() => {
    let on = true;
    subs.add(setData);
    load(false, quick).then(j => { if (on && j) setData(j); });
    return () => { on = false; subs.delete(setData); };
  }, [quick]);
  // 15 Dec 2026: for Pro, coming back to the page (or the app) always asks for a new copy, not the one from up to a
  // minute ago; at most once every 15 seconds, so flicking between tabs doesn't download it over and over
  useFocusEffect(useCallback(() => { if (quick) refresh(); }, [quick]));
  useEffect(() => {
    if (!quick || typeof document === 'undefined') return;
    const back = () => { if (document.visibilityState === 'visible') refresh(); };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [quick]);
  // 14 Dec 2026: queue = deal picks waiting for the owner (older files only had one, "pending"); suggest = the posted
  // suggested pick (suggest_pick.py); suggestQueue = suggestions waiting for the owner
  const [done, setDone] = usePref('pickDone', {});       // decided here, not in the file yet (src/pickdone.js)
  const left = l => l.filter(q => !isDecided(q, done, data.updated));
  const queue = data ? left(data.queue || (data.pending ? [data.pending] : [])) : [];
  // 15 Dec 2026: solid = "Solid value", the list under the top pick (ebay_value.py solid_now), live without a Post
  // 15 Dec 2026 (late): board = the deals board (ebay_value.py board_now): the pick, solid value, then more
  return { board: boardOf(data), ready: !!data, pick: data ? data.pick || null : null, pending: data ? data.pending || null : null, queue,
    solid: data ? data.solid || [] : [],
    suggest: data ? data.suggest || null : null, suggestQueue: data ? left(data.suggest_queue || []) : [],
    decide: (id, how) => setDone(m => remember(m, id, how)),
    approval: !!(data && data.approval), updated: data ? data.updated : null, counts: data ? data.counts || null : null, reload: () => load(true, true, true) };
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

// The locked picture for free accounts (14 Dec 2026; bigger and card-shaped 15 Dec): the real listing photo, blurred
// past recognising, so what shows is the silhouette of a card, inside a 1px warm-gold line with a frosted lock on it.
// It shows a real deal is waiting without giving away which card it is.
const GOLD_LINE = 'rgba(232,184,92,0.62)';
function LockedArt({ image, width = 84 }) {
  const c = useTheme();
  const h = Math.round((width * 88) / 63);
  return (
    <View style={{ width, height: h, borderRadius: 8, overflow: 'hidden', backgroundColor: c.raise, borderWidth: 1, borderColor: GOLD_LINE,
      alignItems: 'center', justifyContent: 'center' }}>
      {image ? <Image source={{ uri: image }} blurRadius={18} style={{ position: 'absolute', left: -10, top: -10, right: -10, bottom: -10 }} contentFit="cover" alt="" accessible={false} />
        // no photo: the outline of a card (frame, art box, name bar)
        : <View style={{ position: 'absolute', left: 6, top: 6, right: 6, bottom: 6, borderRadius: 4, borderWidth: 1, borderColor: c.edge, padding: 6, justifyContent: 'space-between' }}>
          <View style={{ flex: 1, borderRadius: 3, backgroundColor: c.soft }} /><View style={{ height: 6, marginTop: 6, borderRadius: 3, width: '70%', backgroundColor: c.soft }} /></View>}
      <View style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, backgroundColor: 'rgba(10,10,9,0.42)' }} />
      {/* light across the top, as on a sleeved card */}
      <View style={{ position: 'absolute', left: 0, top: 0, right: 0, height: 1, backgroundColor: 'rgba(255,240,205,0.28)' }} />
      <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(24,24,22,0.62)', borderWidth: 1, borderColor: GOLD_LINE,
        alignItems: 'center', justifyContent: 'center', ...(Platform.OS === 'web' ? { backdropFilter: 'blur(8px) saturate(1.3)', WebkitBackdropFilter: 'blur(8px) saturate(1.3)' } : null) }}>
        <Ionicons name="lock-closed" size={15} color={c.gold || c.brand} />
      </View>
    </View>
  );
}

// "● Still listed · checked 6 min ago": when we last looked at the listing itself
function Checked({ t }) {
  useTick();
  if (typeof t !== 'number') return null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <LiveDot />
      <T mute size={12}>{`Still listed · checked ${since(t)}`}</T>
    </View>
  );
}
// "● Verified 6m ago": the same time, as the short stamp on a locked card
function Verified({ t }) {
  const c = useTheme();
  useTick();
  if (typeof t !== 'number') return null;
  return (
    <View accessibilityLabel={`Listing verified ${since(t)}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingHorizontal: 8, height: 22, borderRadius: 11,
      backgroundColor: c.soft, borderWidth: 1, borderColor: c.hair }}>
      <LiveDot size={6} />
      <T size={11} w="medium" mono>{`Verified ${sinceShort(t)} ago`}</T>
    </View>
  );
}

// The eBay job runs at :11 and :41 past each hour and takes a few minutes, so the next new look is due soon after
function nextCheck() {
  const m = new Date().getMinutes();
  const next = [11, 41, 71].find(x => x + 4 > m);
  return Math.max(1, next + 4 - m);
}

// A status dot with a ring that breathes out of it while the scanner is running (still and grey when it isn't)
function StatusDot({ live }) {
  const c = useTheme();
  return (
    <View style={{ width: 16, height: 16, alignItems: 'center', justifyContent: 'center' }}>
      {live ? <Pulse x={8} y={8} color={c.up} size={8} /> : null}
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: live ? c.up : c.off }} />
    </View>
  );
}

// "Nothing good enough right now": what the job is actually doing, from the real numbers in ebay_value.json, so it's
// plain the scanner is running and when it looks next
function Telemetry({ updated, counts }) {
  const c = useTheme();
  useTick();
  const fresh = typeof updated === 'number' && Date.now() / 1000 - updated < 75 * 60;
  const n = counts ? (counts.en || 0) + (counts.ja || 0) : 0;
  const cells = [
    ['Last check', typeof updated === 'number' ? since(updated) : '–'],
    ['Next check', fresh ? `~${nextCheck()} min` : 'Waiting'],
    ['Scanned', n ? n.toLocaleString('en-AU') : '–'],
  ];
  return (
    <View style={{ borderRadius: 8, backgroundColor: c.soft, borderWidth: 1, borderColor: c.hair }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: c.hair }}>
        <StatusDot live={fresh} />
        <T size={13} w="medium" style={{ flex: 1 }}>{fresh ? 'Scanner running' : 'Scanner hasn’t reported in'}</T>
        <T mute size={11} mono>{fresh ? 'LIVE' : 'DELAYED'}</T>
      </View>
      <View style={{ flexDirection: 'row', paddingVertical: 9 }}>
        {cells.map(([k, v], i) => (
          <View key={k} style={{ flex: 1, minWidth: 0, paddingHorizontal: 12, gap: 2, borderLeftWidth: i ? 1 : 0, borderLeftColor: c.hair }}>
            <T mute size={11} w="medium" numberOfLines={1} style={{ letterSpacing: 0.4 }}>{k.toUpperCase()}</T>
            <T size={13} w="medium" mono numberOfLines={1}>{v}</T>
          </View>
        ))}
      </View>
    </View>
  );
}

// One column of the three-number strip (15 Dec 2026: left-aligned columns with hairlines between them, so the three
// figures read across in one glance)
function Stat({ label, value, sub, good, first }) {
  const c = useTheme();
  return (
    <View style={{ flex: 1, minWidth: 0, paddingHorizontal: 12, gap: 2, borderLeftWidth: first ? 0 : 1, borderLeftColor: c.hair }}>
      <T mute size={11} w="medium" numberOfLines={1} style={{ letterSpacing: 0.4 }}>{label.toUpperCase()}</T>
      <T w="bold" size={17} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={[{ fontVariant: ['tabular-nums'] }, good ? { color: c.up } : null]}>{value}</T>
      <T mute size={11} numberOfLines={1}>{sub}</T>
    </View>
  );
}
const STRIP = c => ({ flexDirection: 'row', borderRadius: 8, backgroundColor: c.soft, borderWidth: 1, borderColor: c.hair, paddingVertical: 10 });

// "Landed  Card A$296.29 + A$29.63 postage/GST": how the delivered price is made up
function Landed({ p }) {
  const c = useTheme();
  if (p.price == null) return null;
  const extra = p.total - p.price;
  const what = p.post == null && p.gst == null ? (p.gst ? 'postage/GST' : 'postage') : [p.post > 0.005 || p.post_guess ? 'postage' : null, p.gst > 0.005 ? 'GST' : null].filter(Boolean).join('/') || 'postage';
  return (
    <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
      <T mute size={11} w="medium" style={{ letterSpacing: 0.4 }}>LANDED</T>
      <T size={13} style={{ flex: 1, minWidth: 180, fontVariant: ['tabular-nums'] }}>
        {extra > 0.5 ? <>{`Card ${aud(p.price)} `}<T mute size={13}>+</T>{` ${aud(extra)} ${what}${p.post_guess ? ' (est.)' : ''}`}</> : `Card ${aud(p.price)}, free postage to Australia`}
      </T>
    </View>
  );
}

// The full card: on the pick page and at the top of Market › eBay deals
export function TopPickCard({ style, more, quiet }) {
  const d = useData(), c = useTheme(), plan = usePlan(d.session), wide = useWide();
  // 17 Dec 2026: the top pick, the deals board and the suggested pick are for testers only while they're being
  // tested (src/beta.jsx): nobody else sees a card, a lock or a Pro tag. Was: locked = lockedFor(plan).
  const tester = useTester(d.session), locked = false;
  const { ready, pick: p, board, suggest, updated, counts } = usePick(tester);   // fresh copy only for testers
  const head = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Ionicons name="trophy" size={15} color={c.gold || c.accent} />
      <T size={12} w="semi" mute style={{ letterSpacing: 0.4, flex: 1 }}>{`OUR TOP PICK${p && p.tier === 2 ? ' · BEST RIGHT NOW' : ''}`}</T>
      <BetaTag />
    </View>
  );
  if (!tester) return null;
  if (!ready) return quiet ? <Panel style={style}>{head}<Skel h={120} /></Panel> : null;     // no shimmer for a card that may not come
  // 15 Dec 2026: no top pick -> the deals board; nothing on it either -> the suggested pick
  if (!p && board.length) return <DealsBoard style={style} more={more} />;
  if (!p && suggest) return <SuggestedPickCard s={suggest} locked={locked} style={style} more={more} />;
  // 16 Dec 2026: nothing to show -> no card at all on Home or at the top of Market › eBay deals (an empty Pro card
  // says Pro is empty). Only the Deals page itself (quiet) says so, plainly and without the Pro badge.
  if (!p && !quiet) return null;
  if (!p) return (
    <Panel style={style}>
      <T w="semi" size={15}>No deals on the board right now</T>
      <T mute size={13.5}>A listing only goes up when it’s under what the exact card sells for and passes every check, so some hours there isn’t one. New eBay listings are checked every 30 minutes.</T>
      <Telemetry updated={updated} counts={counts} />
    </Panel>
  );
  const ja = p.lang === 'ja';
  const saved = p.under ?? p.worth - p.total;
  const comps = p.base === 'sold' && (p.worth_from || 'sold') === 'sold';      // valued on recent sales of the exact card
  const margin = p.resale && p.gain != null && p.gain > 0;
  if (locked) return (
    <Panel lit style={[{ borderColor: c.brandHair }, style]}>{head}
      <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
        <LockedArt image={p.image} />
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <T w="bold" size={20} style={{ color: c.up }}>{`${Math.round(p.pct)}% ${comps ? 'below comps' : 'under'}`}</T>
          <T size={14}>{`${ja ? 'A Japanese' : 'An English'} card worth about ${whole(p.worth)}, listed on eBay for ${whole(p.total)} delivered.`}</T>
          <T mute size={12.5}>{margin ? `About ${whole(p.gain)} margin if resold, after fees and postage` : `${whole(saved)} below ${comps ? 'recent sales' : 'what it’s worth'}`}</T>
          <Verified t={p.checked} />
        </View>
      </View>
      <Button onPress={() => { track('pick_locked'); goPro('pick'); }}>See today’s pick with Pro</Button>
    </Panel>
  );
  return (
    <Panel lit style={style}>{head}
      <View style={{ flexDirection: 'row', gap: 14 }}>
        <Pressable onPress={() => (p.card ? router.push({ pathname: '/card/[k]', params: { k: p.card } }) : null)} disabled={!p.card} accessibilityLabel="Card prices">
          <View style={{ width: 84, height: 117, borderRadius: 8, overflow: 'hidden', backgroundColor: c.raise }}>
            {p.image ? <Image alt="" source={{ uri: p.image.replace('s-l225', 's-l500') }} style={{ width: 84, height: 117 }} contentFit="cover" /> : null}
          </View>
        </Pressable>
        <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View style={{ paddingHorizontal: 6, paddingVertical: 1, borderRadius: 999, borderWidth: 1, borderColor: c.edge }}><T size={10.5} w="semi">{ja ? 'JP' : 'EN'}</T></View>
            <T mono size={12} mute>{p.num}</T>
          </View>
          <T w="semi" size={14.5} numberOfLines={3}>{p.title}</T>
          {p.offers ? <View style={{ alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, backgroundColor: c.raise }}>
            <T size={11.5} w="semi">{`Takes offers · try ${whole((p.price ?? p.total) * 0.9)}${p.price != null && p.total - p.price > 0.5 ? ' + post' : ''}`}</T>
          </View> : null}
          <Checked t={p.checked} />
        </View>
      </View>
      {/* 15 Dec 2026: the three figures that decide it, side by side: what it costs at your door, what it sells for,
          and the gap (as resale margin when that's worth showing) */}
      <View style={STRIP(c)}>
        <Stat first label={wide ? 'Delivered AUD' : 'Delivered'} value={aud(p.total)} sub={p.where ? `from ${p.where}` : 'to your door'} />
        <Stat label={p.sold != null ? 'Median sold' : ja ? 'Other copies' : 'TCGplayer'} value={whole(p.sold ?? p.worth)}
          sub={p.sold_n ? `${p.sold_n} recent sales` : p.ref_n ? `median of ${p.ref_n}` : 'market price'} />
        {margin ? <Stat label="Est. margin" value={whole(p.gain)} sub={`${Math.round(p.pct)}% below`} good />
          : <Stat label={comps ? 'Below comps' : 'Below value'} value={`${Math.round(p.pct)}%`} sub={`${whole(saved)} under`} good />}
      </View>
      <Landed p={p} />
      <Why lines={p.why || []} />
      <Button icon="open-outline" onPress={() => { track('pick_open'); openBuy(p.url, 'pick:' + (p.card || p.num)); }}>{`Open on eBay · ${aud(p.total)}`}</Button>
      <OurPrice p={p} />
      <T mute size={11.5}>{[`Picked ${since(p.picked)}`, `listed ${since(p.listed || p.picked)}`].filter(Boolean).join(' · ')}. {margin ? 'Margin is after eBay fees and tracked postage. ' : ''}Always look at the photos before you buy.</T>
      {more ? <Pressable onPress={() => router.push('/pick')} accessibilityRole="link" style={{ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start' }}>
        <T size={13} w="medium" style={{ color: c.accent }}>How we pick</T><Ionicons name="chevron-forward" size={14} color={c.accent} />
      </Pressable> : null}
    </Panel>
  );
}

// "Our price for this card" (16 Dec 2026, Lee: preview the card page from a deal to check our price). A sheet over
// the deal with every version of that card number in the listing's language, each with our price; tap one for its
// full page. A listing only knows its number and language for sure, so all versions are shown rather than guessing.
export function OurPrice({ p }) {
  const d = useData();
  const [open, setOpen] = useState(false);
  const ja = p.lang === 'ja', num = String(p.num || '').toUpperCase();
  const exact = p.card && d.cat ? d.cat.byKey[p.card] : null;
  const pool = l => (l || []).filter(x => String(x.num || '').toUpperCase() === num && x.k !== (exact && exact.k));
  const same = d.cat && num ? pool(ja ? d.cat.jpList : d.cat.list) : [];
  const other = d.cat && num && !same.length && !exact ? pool(ja ? d.cat.list : d.cat.jpList) : [];
  const rows = [...(exact ? [exact] : []), ...same, ...other];
  if (!rows.length || (ja && !exact && !d.cat.jpMeta)) return null;       // the Japanese list is still loading: don't offer the English card by mistake
  return (
    <>
      <Button ghost icon="pricetag-outline" onPress={() => { track('pick_ourprice'); setOpen(true); }}>Our price for this card</Button>
      <Sheet open={open} onClose={() => setOpen(false)} title={`${num} in OneMate`}>
        <T mute size={13} style={{ paddingHorizontal: 18, paddingBottom: 6 }}>
          {other.length ? `We don’t have the ${ja ? 'Japanese' : 'English'} card yet. Here’s the ${ja ? 'English' : 'Japanese'} one.`
            : rows.length === 1 ? `Our ${ja ? 'Japanese' : 'English'} price. Tap for the full page: sold prices, history and listings.`
            : `Every ${ja ? 'Japanese' : 'English'} version of this card, with our price. Check which one the listing is, then tap it for the full page.`}
        </T>
        {rows.map(x => <CardRow key={x.k} card={x} active={!!exact && x.k === exact.k} onOpen={() => setOpen(false)} />)}
      </Sheet>
    </>
  );
}

// Solid value (15 Dec 2026, ebay_value.py solid_now): up to 6 listings 10%+ under what the exact card sells for, each
// given the same close look as a top pick (still for sale, seller, other copies, photo). They go live on their own, so
// there's something here on most days; the top pick above them is the one the OneMate team posts by hand.
// The owner can take one down (and ban its seller) with the same review_pick() the picks use.
function KindTag({ kind }) {
  const c = useTheme();
  const strong = kind === 'top' || kind === 'solid';
  return (
    <View style={{ paddingHorizontal: 6, paddingVertical: 1, borderRadius: 999, borderWidth: 1, borderColor: strong ? GOLD_LINE : c.edge }}>
      <T size={10.5} w="semi" style={strong ? { color: c.gold || c.accent } : null}>{BOARD_KIND[kind] || 'Solid value'}</T>
    </View>
  );
}
const Rank = ({ n }) => (n ? <T mono mute size={12} w="semi" style={{ width: 18, textAlign: 'center' }}>{n}</T> : null);

// 25 Dec 2026: on the board less than a day, so a member can see at a glance what's changed since they last looked
export const isNew = (p, now = Date.now()) => typeof p.picked === 'number' && now / 1000 - p.picked < 86400;
function NewTag() {
  const c = useTheme();
  return <View style={{ paddingHorizontal: 6, paddingVertical: 1, borderRadius: 999, backgroundColor: c.soft, borderWidth: 1, borderColor: c.up }}><T size={10.5} w="semi" style={{ color: c.up }}>New</T></View>;
}

function SolidRow({ p, first, owner, onRemove, gone, rank }) {
  const c = useTheme();
  const [open, setOpen] = useState(first);
  const ja = p.lang === 'ja';
  const days = p.listed ? Math.floor((Date.now() / 1000 - p.listed) / 86400) : 0;
  if (gone) return <T mute size={13} style={{ paddingTop: 12, borderTopWidth: first ? 0 : 1, borderTopColor: c.edge }}>{gone === 'banned' ? 'Removed, and that seller is out.' : 'Removed.'}</T>;
  return (
    <View style={{ gap: 9, paddingTop: first ? 0 : 12, borderTopWidth: first ? 0 : 1, borderTopColor: c.edge }}>
      <Pressable onPress={() => setOpen(o => !o)} accessibilityRole="button" accessibilityLabel={`${p.title}, ${Math.round(p.pct)}% under. ${open ? 'Hide' : 'Show'} the checks`}
        style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        <Rank n={rank} />
        <View style={{ width: 54, height: 75, borderRadius: 6, overflow: 'hidden', backgroundColor: c.raise }}>
          {p.image ? <Image alt="" source={{ uri: p.image.replace('s-l225', 's-l500') }} style={{ width: 54, height: 75 }} contentFit="cover" /> : null}
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            {rank ? <KindTag kind={p.kind} /> : null}
            {isNew(p) ? <NewTag /> : null}
            <View style={{ paddingHorizontal: 6, paddingVertical: 1, borderRadius: 999, borderWidth: 1, borderColor: c.edge }}><T size={10.5} w="semi">{ja ? 'JP' : 'EN'}</T></View>
            <T mono size={12} mute>{p.num}</T>
          </View>
          <T w="semi" size={13.5} numberOfLines={2}>{p.title}</T>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
            <T w="bold" size={17}>{aud(p.total)}</T>
            <T w="semi" size={13} style={{ color: c.up }}>{`${Math.round(p.pct)}% under`}</T>
            <T mute size={12}>{`sells for ${whole(p.worth)}${p.under > 0.5 ? ` · save ${whole(p.under)}` : ''}`}</T>
          </View>
          {days >= 3 ? <T mute size={11.5}>{`Listed ${days} days ago · still for sale ${since(p.checked)}`}</T> : null}
        </View>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={c.mute} />
      </Pressable>
      <Unfold style={{ gap: 12 }}>{open ? <>
        <Why lines={p.why || []} />
        <Button icon="open-outline" onPress={() => { track('solid_open'); openBuy(p.url, 'solid:' + (p.card || p.num)); }}>{`Open on eBay · ${aud(p.total)}`}</Button>
        <OurPrice p={p} />
        {owner ? <View style={{ flexDirection: 'row', gap: 16 }}>
          <Pressable onPress={() => onRemove(p, 'rejected')} accessibilityRole="button"><T size={12.5} w="medium" style={{ color: c.accent }}>Remove (only you see this)</T></Pressable>
          <Pressable onPress={() => onRemove(p, 'banned')} accessibilityRole="button"><T size={12.5} w="medium" style={{ color: c.down || c.accent }}>Remove and ban seller</T></Pressable>
        </View> : null}
      </> : null}</Unfold>
    </View>
  );
}

// A row a free account can't open: how good it is and which kind, not which card
function LockedRow({ p, first, rank }) {
  const c = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center', paddingTop: first ? 0 : 12, borderTopWidth: first ? 0 : 1, borderTopColor: c.edge }}
      accessibilityLabel={`Number ${rank}: ${BOARD_KIND[p.kind] || 'Solid value'}, ${Math.round(p.pct)}% under. Pro only`}>
      <Rank n={rank} />
      <LockedArt image={p.image} width={54} />
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><KindTag kind={p.kind} /></View>
        <T w="bold" size={16} style={{ color: c.up }}>{`${Math.round(p.pct)}% under`}</T>
        <T mute size={12.5}>{`${p.lang === 'ja' ? 'A Japanese' : 'An English'} card that sells for about ${whole(p.worth)}, ${whole(p.total)} delivered`}</T>
      </View>
    </View>
  );
}

// The deals board (15 Dec 2026, ebay_value.py board_now): one ranked list of up to 10 eBay listings, one per card:
// the top pick the OneMate team posted, the solid value listings, then more that pass the same checks with lower
// numbers ("Checked" / "Fair price"). Every row is valued on eBay sales of the exact card and was looked at closely
// (still for sale, seller, other copies, photo). Free accounts open rows 8-10; the rest are Pro's.
// more: at the top of Market › eBay deals, the first 3 rows and a link to the rest.
// skipTop: on the pick page the top pick has its own card above, so the list starts at number 2.
// The owner can take a row down (and ban its seller) with the same review_pick() the picks use.
export function DealsBoard({ style, more, skipTop }) {
  const d = useData(), c = useTheme(), plan = usePlan(d.session);
  const tester = useTester(d.session), locked = false;      // 17 Dec 2026: testers only, see TopPickCard
  const { board, reload } = usePick(tester);
  const [gone, setGone] = useState({});
  if (!tester) return null;
  // more: the short version at the top of Market › eBay deals: the first 3 rows and a link to the whole board
  const all = board.map((p, i) => ({ p, rank: i + 1 })).filter(r => !(skipTop && r.p.kind === 'top'));
  const rows = more ? all.slice(0, 3) : all;
  if (!rows.length) return null;
  const n = board.length, fresh = board.filter(p => isNew(p)).length;
  const head = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Ionicons name="podium" size={15} color={c.gold || c.accent} />
      <T size={12} w="semi" mute style={{ letterSpacing: 0.4, flex: 1 }}>{`DEALS BOARD · ${n} WORTH A LOOK${fresh ? ` · ${fresh} NEW` : ''}`}</T>
      <BetaTag />
    </View>
  );
  const remove = async (p, how) => {
    if (!supabase) return;
    const { error } = await supabase.rpc('review_pick', { p_id: p.id, p_decision: 'rejected', p_seller: how === 'banned' ? p.seller_id || null : null,
      p_card: p.card || p.num, p_title: p.title, p_total: p.total });
    if (error) { toast(error.message || 'Couldn’t save that'); return; }
    track('board_' + how);
    setGone(m => ({ ...m, [p.id]: how }));
    setTimeout(() => reload(), 90000);
  };
  const closed = locked ? rows.filter(r => r.rank <= BOARD_FREE_FROM) : [];
  const best = closed.length ? Math.round(Math.max(...closed.map(r => r.p.pct))) : 0;
  return (
    <Panel lit style={[locked && closed.length ? { borderColor: c.brandHair } : null, style]}>{head}
      <T mute size={13}>{`The best eBay listings right now, ranked. Each one is under what the exact card sells for, delivered to Australia, and has been checked: recent sales, the seller, other copies and the photo.${locked ? '' : ' Tap one for the checks.'}`}</T>
      {rows.map(({ p, rank }, i) => (locked && rank <= BOARD_FREE_FROM
        ? <LockedRow key={p.id} p={p} rank={rank} first={i === 0} />
        : <SolidRow key={p.id} p={p} rank={rank} first={i === 0} owner={plan.owner} onRemove={remove} gone={gone[p.id]} />))}
      {closed.length ? <Button onPress={() => { track('board_locked'); goPro('pick'); }}>{`See the top ${closed.length === 1 ? 'deal' : closed.length + ' deals'} with Pro · up to ${best}% under`}</Button> : null}
      <T mute size={11.5}>A price check, not financial advice. Always look at the photos before you buy.</T>
      {more ? <Pressable onPress={() => router.push('/pick')} accessibilityRole="link" style={{ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start' }}>
        <T size={13} w="medium" style={{ color: c.accent }}>{all.length > rows.length ? `See all ${all.length} on the board` : 'How the board works'}</T><Ionicons name="chevron-forward" size={14} color={c.accent} />
      </Pressable> : null}
    </Panel>
  );
}

// Our suggested pick (14 Dec 2026, suggest_pick.py): when there's no deal pick, Pro sees a card the owner posted: one that
// sells steadily, is down from its high and no longer falling, and has a clean copy on eBay at or under what it sells
// for. Every reason shown is a rule the job checked, not an opinion.
export function SuggestedPickCard({ s, locked, style, more }) {
  const c = useTheme();
  const head = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Ionicons name="star" size={15} color={c.gold || c.accent} />
      <T size={12} w="semi" mute style={{ letterSpacing: 0.4, flex: 1 }}>OUR SUGGESTED PICK</T>
      <BetaTag />
    </View>
  );
  const post = s.price != null ? s.total - s.price : 0;
  if (locked) return (
    <Panel lit style={[{ borderColor: c.brandHair }, style]}>{head}
      <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
        <LockedArt image={s.listing_image || s.image} />
        <View style={{ flex: 1, gap: 3 }}>
          <T w="bold" size={18}>{`A card that sells ${s.n30} times a month`}</T>
          <T size={14}>{`Sells for about ${whole(s.worth)}. A clean copy is on eBay now for ${whole(s.total)} delivered.`}</T>
          <T mute size={12.5}>{`Down from its high and no longer falling · posted ${since(s.picked)}`}</T>
          <Verified t={s.checked} />
        </View>
      </View>
      <Button onPress={() => { track('suggest_locked'); goPro('pick'); }}>See our suggested pick with Pro</Button>
    </Panel>
  );
  return (
    <Panel lit style={style}>{head}
      <View style={{ flexDirection: 'row', gap: 14 }}>
        <Pressable onPress={() => router.push({ pathname: '/card/[k]', params: { k: s.card } })} accessibilityLabel="Card prices">
          <View style={{ width: 96, height: 134, borderRadius: 8, overflow: 'hidden', backgroundColor: c.raise }}>
            {s.image ? <Image alt="" source={{ uri: s.image }} style={{ width: 96, height: 134 }} contentFit="cover" /> : null}
          </View>
        </Pressable>
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View style={{ paddingHorizontal: 6, paddingVertical: 1, borderRadius: 999, borderWidth: 1, borderColor: c.edge }}><T size={10.5} w="semi">EN</T></View>
            <T mono size={12} mute>{s.num}</T>
          </View>
          <T w="semi" size={15} numberOfLines={2}>{s.name}</T>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
            <T w="bold" size={22}>{aud(s.total)}</T>
            <T mute size={13}>cheapest clean copy</T>
          </View>
          {s.price != null ? <T mute size={12.5}>{post > 0.5 ? `Card ${aud(s.price)} + ${aud(post)} postage${s.gst ? '/GST' : ''}, delivered to you` : 'Free postage to Australia'}</T> : null}
        </View>
      </View>
      <View style={STRIP(c)}>
        <Stat first label="Sells for" value={whole(s.worth)} sub="recent sales median" />
        <Stat label="Sales" value={`${s.n30}`} sub="in the last 30 days" />
        <Stat label="This copy" value={s.under > 0.5 ? `${whole(s.under)} under` : 'At market'} sub="vs recent sales" good={s.under > 0.5} />
      </View>
      <Why lines={s.why || []} />
      <Button icon="open-outline" onPress={() => { track('suggest_open'); openBuy(s.url, 'suggest:' + s.card); }}>{`Open on eBay · ${aud(s.total)}`}</Button>
      <T mute size={11.5}>{[`Posted ${since(s.picked)}`, `listing checked ${since(s.checked)}`, s.where ? `from ${s.where}` : null].filter(Boolean).join(' · ')}. Our pick and our reasons, not financial advice: prices can go down as well as up.</T>
      {more ? <Pressable onPress={() => router.push('/pick')} accessibilityRole="link" style={{ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start' }}>
        <T size={13} w="medium" style={{ color: c.accent }}>How we pick</T><Ionicons name="chevron-forward" size={14} color={c.accent} />
      </Pressable> : null}
    </Panel>
  );
}

// Owner only (12 Dec 2026; a list with Post / Skip since 14 Dec 2026): every pick waits for the owner. ebay_value.py
// puts up to 3 deal picks that passed every check (photo, seller, next-cheapest copy, sold prices) in "queue", and
// suggest_pick.py up to 3 suggested picks in "suggest_queue", and sends the owner a notification. Post -> it goes
// live for Pro; Skip -> never shown again (a skipped suggestion can come back after 30 days); Ban seller -> skipped
// and that seller's listings are out. review_pick() (supabase/2026-12-12c-pick-reviews.sql) also starts the eBay
// job, so a decision shows in a minute or two.
function ReviewItem({ q, busy, onReview }) {
  const c = useTheme();
  const sug = q.kind === 'suggest';
  const img = sug ? q.listing_image || q.image : q.image;
  return (
    <View style={{ gap: 10, paddingTop: 12, borderTopWidth: 1, borderTopColor: c.edge }}>
      <T size={11.5} w="semi" mute style={{ letterSpacing: 0.4 }}>{sug ? 'SUGGESTED PICK' : q.tier === 2 ? 'DEAL · BEST RIGHT NOW' : 'DEAL · TOP PICK'}</T>
      <View style={{ flexDirection: 'row', gap: 14 }}>
        <Pressable onPress={() => openBuy(q.url, 'review:' + (q.card || q.num))} accessibilityLabel="Open the listing on eBay">
          <View style={{ width: 80, height: 112, borderRadius: 8, overflow: 'hidden', backgroundColor: c.raise }}>
            {img ? <Image alt="" source={{ uri: img.replace('s-l225', 's-l500') }} style={{ width: 80, height: 112 }} contentFit="cover" /> : null}
          </View>
        </Pressable>
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <T mono size={12} mute>{`${q.lang === 'ja' ? 'JP' : 'EN'} · ${q.num}${q.seller_id ? ` · seller ${q.seller_id}` : ''}`}</T>
          <T w="semi" size={14} numberOfLines={3}>{sug ? `${q.name} · ${q.title}` : q.title}</T>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
            <T w="bold" size={19}>{aud(q.total)}</T>
            <T w="semi" size={13.5} style={{ color: c.up }}>{sug ? `sells for ${whole(q.worth)}` : `${Math.round(q.pct)}% under`}</T>
          </View>
          {sug ? <T mute size={12.5}>{`${q.n30} sales in 30 days${q.next ? ` · next clean copy ${whole(q.next)}` : ''}`}</T>
            : <T mute size={12.5}>{`Recent eBay sales: median ${aud(q.sold)} (${q.sold_n})${q.price != null && q.total - q.price > 0.5 ? ' · card ' + aud(q.price) + ' + postage/GST' : ''}`}</T>}
        </View>
      </View>
      <Why lines={q.why || []} />
      <Button ghost icon="open-outline" onPress={() => openBuy(q.url, 'review:' + (q.card || q.num))}>Check the photos on eBay</Button>
        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button icon="send" style={{ flex: 1 }} disabled={!!busy} onPress={() => onReview(q, 'approved')}>{busy === q.id + 'approved' ? 'Posting…' : 'Post'}</Button>
            <Button ghost icon="close" style={{ flex: 1 }} disabled={!!busy} onPress={() => onReview(q, 'skip')}>{busy === q.id + 'skip' ? 'Saving…' : 'Skip'}</Button>
          </View>
          {!sug && q.seller_id ? <Pressable onPress={() => onReview(q, 'banned')} disabled={!!busy} accessibilityRole="button" style={{ alignSelf: 'flex-start' }}>
            <T size={12.5} w="medium" style={{ color: c.down }}>{busy === q.id + 'banned' ? 'Saving…' : 'Skip and ban this seller'}</T>
          </Pressable> : null}
        </View>
      <T mute size={11.5}>{`Found ${since(q.checked)}.`}</T>
    </View>
  );
}

export function ReviewPicks({ style }) {
  const d = useData(), c = useTheme(), plan = usePlan(d.session);
  const { queue, suggestQueue, approval, pick, suggest, reload, decide } = usePick();
  const [busy, setBusy] = useState(null);
  const [done, setDone] = useState([]);                  // decided on this visit: [{ id, name, how }]
  if (!plan.owner || !approval) return null;
  const all = [...queue, ...suggestQueue];
  const head = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Ionicons name="shield-checkmark" size={15} color={c.gold || c.accent} />
      <T size={12} w="semi" mute style={{ letterSpacing: 0.4, flex: 1 }}>{`PICKS TO REVIEW${all.length ? ` · ${all.length}` : ''}`}</T>
    </View>
  );
  const doneLines = done.map(x => (
    <View key={x.id} style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
      <Ionicons name="checkmark-circle" size={16} color={c.up} />
      <T size={13.5} style={{ flex: 1 }} numberOfLines={2}>{`${x.how === 'approved' ? 'Posted. Pro members see it in a few minutes' : x.how === 'banned' ? 'Skipped, and that seller is out' : 'Skipped.'} · ${x.name}`}</T>
    </View>
  ));
  if (!all.length) return (
    <Panel style={style}>{head}{doneLines}
      <T mute size={13.5}>{done.length ? 'All done. You’ll get a notification when another pick passes every check.' : pick || suggest ? 'Nothing new to review. What Pro sees now is what you posted.' : 'Nothing to review right now. When a pick passes every check you’ll get a notification.'}</T>
    </Panel>
  );
  const review = async (q, how) => {
    if (!supabase || busy) return;
    setBusy(q.id + how);
    // Skip = rejected with no seller recorded (nobody banned); Ban = rejected with the seller
    const { error } = await supabase.rpc('review_pick', { p_id: q.id, p_decision: how === 'approved' ? 'approved' : 'rejected',
      p_seller: how === 'banned' ? q.seller_id || null : null, p_card: q.card || q.num, p_title: q.title, p_total: q.total });
    setBusy(null);
    if (error) { toast(error.message || 'Couldn’t save that'); return; }
    track('pick_' + how + (q.kind === 'suggest' ? '_suggest' : ''));
    setDone(l => [...l.filter(x => x.id !== q.id), { id: q.id, name: q.kind === 'suggest' ? q.name : q.title, how }]);
    decide(q.id, how);
    toast(how === 'approved' ? 'Posted: Pro members see it in a minute or two' : how === 'banned' ? 'Skipped, and that seller is out' : 'Skipped');
    [120000, 240000].forEach(ms => setTimeout(() => reload(), ms));     // the eBay job takes 2 to 4 minutes
  };
  return (
    <Panel style={[{ borderColor: c.gold || c.accent, borderWidth: 1 }, style]}>{head}
      <T mute size={12.5}>Only you see this. Check each one, then Post it for Pro members or Skip it. A deal you post shows while it passes every check; a suggestion shows for up to a week.</T>
      {doneLines}
      {all.map(q => <ReviewItem key={q.id} q={q} busy={busy} onReview={review} />)}
    </Panel>
  );
}

// small tile for Home's Today row (src/today.jsx draws the tile; this gives it the words)
export function pickTile(p, locked) {
  if (!p) return null;
  if (p.kind === 'suggest') return {
    title: locked ? `A card that sells ${p.n30} times a month` : p.name,
    sub: locked ? `Sells for ~${whole(p.worth)} · join Pro to see it` : `${aud(p.total)} · sells for ${whole(p.worth)}`,
  };
  return {
    solid: p.tier === 3,
    label: p.kind && p.kind !== 'top' ? `Deals board · ${BOARD_KIND[p.kind] || 'Solid value'}` : p.tier === 3 ? 'Solid value' : 'Our top pick',
    title: locked ? `${Math.round(p.pct)}% under · ${p.lang === 'ja' ? 'Japanese' : 'English'} card` : p.title,
    sub: locked ? `Worth ~${whole(p.worth)} · join Pro to see it` : `${aud(p.total)} · ${Math.round(p.pct)}% under`,
  };
}

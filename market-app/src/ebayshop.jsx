// eBay shop (8 Dec 2026): Collectr-style rows of live eBay listings in Market › Shop › eBay.
// ebay_shop.py (every 30 minutes) saves each row to the ebay_shop table: auctions ending soon (graded, sealed),
// Buy It Now (graded, sealed) and new listings from the newest set, all posting to Australia, prices in A$.
// Auction clocks count down here on the phone and ended auctions drop off, so the 15-minute gap only makes the
// bid counts a little old. Tapping a listing opens eBay through openBuy (eBay Partner Network link once set).
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Image } from 'expo-image';
import Ionicons from '@expo/vector-icons/Ionicons';
import { supabase } from './data';
import { useTheme } from './theme';
import { Chip, Empty, Panel, SearchBar, Skel, T } from './ui';
import { ChipRow, Heading, TileRail } from './screen';
import { useTiles } from './layout';
import { usePref } from './prefs';
import { earns, ebaySearch, openBuy, useSettings } from './earn';

const aud = n => 'A$' + Number(n).toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const COUNTRY = { AU: 'AU', US: 'US', JP: 'JP', GB: 'UK', CN: 'CN', HK: 'HK', TW: 'TW', KR: 'KR', SG: 'SG', CA: 'CA', NZ: 'NZ' };

// ---------- data: one copy for the whole app, refreshed when older than 5 minutes
let rowsCache = null, loadedAt = 0, inflight = null;
const listeners = new Set();
export function loadEbayShop(force) {
  if (!supabase) return Promise.resolve([]);
  if (!force && rowsCache && Date.now() - loadedAt < 5 * 60e3) return Promise.resolve(rowsCache);
  if (inflight) return inflight;
  inflight = supabase.from('ebay_shop').select('id,title,sort,kind,items,updated_at').order('sort').then(r => {
    inflight = null;
    if (r.error) { if (!rowsCache) rowsCache = []; return rowsCache; }   // table not set up yet: an empty shop, not an error
    rowsCache = r.data || []; loadedAt = Date.now();
    listeners.forEach(f => f(rowsCache));
    return rowsCache;
  }, () => { inflight = null; return rowsCache || []; });
  return inflight;
}
export function useEbayShop() {
  const [rows, setRows] = useState(rowsCache), [failed, setFailed] = useState(!supabase);
  const reload = useCallback(force => loadEbayShop(force).then(r => { setRows(r); setFailed(false); }, () => setFailed(true)), []);
  useEffect(() => { listeners.add(setRows); return () => listeners.delete(setRows); }, []);
  useFocusEffect(useCallback(() => { reload(); }, [reload]));
  return { rows, failed, reload };
}

// the clock the countdowns read: ticks every 20 seconds while something is on screen
export function useNow(every = 20e3) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), every); return () => clearInterval(t); }, [every]);
  return now;
}
export const endsAt = x => (x.end ? Date.parse(x.end) : null);
export function left(ms) {
  const m = Math.max(0, Math.floor(ms / 60e3));
  if (m < 60) return `${Math.max(1, Math.ceil(ms / 60e3))} min`;
  const h = Math.floor(m / 60);
  if (h < 3) return `${h} h ${m % 60} min`;
  if (h < 48) return `${h} hrs`;
  return `${Math.floor(h / 24)} days`;
}
// what a row shows right now: no ended auctions, optionally only listings posted from Australia
export function visible(items, now, auOnly) {
  return (items || []).filter(x => (x.kind !== 'auction' || (endsAt(x) || 0) > now) && (!auOnly || x.loc === 'AU'))
    .sort((a, b) => (a.kind === 'auction' && b.kind === 'auction' ? endsAt(a) - endsAt(b) : 0));
}

// ---------- is the price good? (ebay_shop.py value_rows: x.v = {r, by: 'tcg'|'ask', n, s: good|fair|high, pct})
// A running auction nearly always looks cheap: the bids come at the end. So "good" and "fair" only show in its last
// hour (30 Dec 2026: a PSA 10 with six hours left said "Good · 79% under"). "High" shows any time: bids only go up.
export const JUDGE_MS = 60 * 60e3;
export function priceSays(x, now = Date.now()) {
  const v = x.v;
  if (!v || !v.s) return null;
  if (x.kind === 'auction' && v.s !== 'high' && !((endsAt(x) || 0) - now <= JUDGE_MS)) return null;
  const sofar = x.kind === 'auction' ? ' so far' : '';
  const word = v.s === 'good' ? `Good price${sofar}` : v.s === 'fair' ? `Fair price${sofar}` : `High price${sofar}`;
  const by = v.pct <= -1 ? `${-v.pct}% under` : v.pct >= 1 ? `${v.pct}% over` : 'at value';
  const vs = v.by === 'tcg' ? 'the TCGplayer price' : `${v.n} other ${x.grade ? x.grade + ' ' : ''}listings`;
  return { word, by, long: `${word}: ${by} ${vs} (${aud(v.r)})`, s: v.s };
}
export function PriceDot({ x, now, size = 11.5 }) {
  const c = useTheme(), p = priceSays(x, now);
  if (!p) return <View style={{ height: 16 }} />;
  const col = p.s === 'good' ? c.up : p.s === 'fair' ? c.gold : c.down;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, height: 16 }}>
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: col }} />
      <T size={size} w="semi" numberOfLines={1} style={{ color: col, flexShrink: 1 }}>{p.word.replace(/ price/, '')} · {p.by}</T>
    </View>
  );
}

// ---------- one listing
export function EbayTile({ x, width, now, tag }) {
  const c = useTheme();
  const auction = x.kind === 'auction', ms = auction ? endsAt(x) - now : null, soon = auction && ms < 60 * 60e3;
  const where = [auction ? 'Auction' : x.offers ? 'Buy now or offer' : 'Buy now', COUNTRY[x.loc] || x.loc].filter(Boolean).join(' · ');
  const post = x.post == null ? null : x.post === 0 ? 'Free post' : `+${aud(x.post)} post`;
  const says = priceSays(x, now);
  return (
    <Pressable onPress={() => openBuy(x.url, tag)} accessibilityRole="link"
      accessibilityLabel={`${x.t}. ${where}. ${aud(x.p)}${auction ? `, ${x.bids || 0} ${x.bids === 1 ? 'bid' : 'bids'}, ends in ${left(ms)}` : ''}.${says ? ' ' + says.long + '.' : ''} Opens eBay`}
      style={({ pressed }) => ({ width, borderRadius: 12, borderWidth: 1, borderColor: c.edge, backgroundColor: c.panel, padding: 10, gap: 6, opacity: pressed ? 0.7 : 1 })}>
      <View style={{ height: Math.round((width - 20) * 0.95), borderRadius: 8, overflow: 'hidden', backgroundColor: c.soft, alignItems: 'center', justifyContent: 'center' }}>
        {x.img ? <Image alt="" source={{ uri: x.img }} style={{ width: '100%', height: '100%' }} contentFit="contain" transition={120} recyclingKey={x.id} />
          : <Ionicons name="image-outline" size={26} color={c.mute} />}
        {x.grade ? <View style={{ position: 'absolute', top: 6, left: 6, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, backgroundColor: 'rgba(12,12,13,0.82)' }}>
          <T size={10.5} w="bold">{x.grade}</T></View> : null}
      </View>
      <T w="semi" size={13} numberOfLines={3} style={{ minHeight: 51, lineHeight: 17 }}>{x.t}</T>
      <T mute size={11.5} numberOfLines={1}>{where}</T>
      <PriceDot x={x} now={now} />
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 6, marginTop: 'auto' }}>
        <View style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, borderWidth: 1, borderColor: c.edge, marginBottom: 2 }}>
          <T size={10.5} w="semi" mute>eBay</T>
        </View>
        <View style={{ alignItems: 'flex-end', flexShrink: 1 }}>
          {auction ? <T size={11} mute>Ends <T size={11} w="semi" style={{ color: soon ? c.down : c.up }}>{left(ms)}</T></T> : null}
          <T w="bold" size={16}>{aud(x.p)}</T>
          <T size={10.5} mute numberOfLines={1}>{auction ? `${x.bids || 0} bid${x.bids === 1 ? '' : 's'}` : post || ' '}</T>
        </View>
      </View>
    </Pressable>
  );
}

// ---------- the eBay rows: Market › Prices, between the price rails and Sets (8 Dec 2026).
// inline: a section of a longer page (heading, no search box, nothing at all until the rows exist)
export function EbayShopView({ inline = false, style }) {
  const c = useTheme(), t = useTiles(1100, 168, 14), s = useSettings();
  const { rows, failed } = useEbayShop();
  const now = useNow();
  const [auOnly, setAuOnly] = usePref('ebayAuOnly', false);
  const [q, setQ] = useState('');
  const w = t.wide ? t.width : 168;
  const shown = useMemo(() => (rows || []).map(r => ({ ...r, list: visible(r.items, now, auOnly) })), [rows, now, auOnly]);
  const newest = (rows || []).reduce((m, r) => (r.updated_at > m ? r.updated_at : m), '');
  const search = () => { const v = q.trim(); if (v) openBuy(ebaySearch(/one\s*piece/i.test(v) ? v : 'one piece ' + v), 'shop-search'); };
  if (inline && !(rows && rows.some(r => (r.items || []).length))) return null;
  return (
    <View style={[{ gap: 4 }, style]}>
      {inline ? <Heading>Live on eBay</Heading> : null}
      {inline ? null : <SearchBar value={q} onChangeText={setQ} onSubmitEditing={search} placeholder="Search eBay for One Piece…"
        right={q.trim() ? <Pressable onPress={search} accessibilityRole="button" hitSlop={6} style={{ minHeight: 46, justifyContent: 'center' }}><T w="semi" size={14}>Search</T></Pressable> : null} />}
      <ChipRow style={{ marginTop: inline ? 4 : 10 }}>
        <Chip on={!auOnly} onPress={() => setAuOnly(false)}>Posts to Australia</Chip>
        <Chip on={auOnly} onPress={() => setAuOnly(true)}>From Australia only</Chip>
      </ChipRow>

      {rows == null && !failed ? [0, 1].map(i => <View key={i} style={{ gap: 10, marginTop: 20 }}><Skel w={200} h={16} />
        <View style={{ flexDirection: 'row', gap: 14 }}>{[0, 1, 2].map(j => <Skel key={j} w={168} h={280} r={12} />)}</View></View>) : null}
      {failed ? <Empty>Couldn’t load eBay listings. Pull down to try again.</Empty> : null}
      {rows && !rows.length ? <Panel style={{ marginTop: 14 }}>
        <T w="semi" size={15}>eBay listings are on their way</T>
        <T mute size={13.5}>Auctions ending soon and the newest Buy It Now listings show up here. They refresh every 30 minutes.</T>
      </Panel> : null}

      {shown.map(r => (
        <View key={r.id}>
          <Heading style={{ marginTop: inline ? 16 : t.wide ? 26 : 20 }} onMore={r.list.length > (t.wide ? t.cols : 4) ? () => router.push({ pathname: '/ebay/[row]', params: { row: r.id } }) : null}>{r.title}</Heading>
          {r.list.length ? <TileRail>{(t.wide ? r.list.slice(0, t.cols) : r.list.slice(0, 12)).map(x => <EbayTile key={x.id} x={x} width={w} now={now} tag={'shop-' + r.id} />)}</TileRail>
            : <T mute size={13} style={{ paddingVertical: 14 }}>{auOnly ? 'Nothing from Australia in this row right now.' : 'Nothing right now. Check back soon.'}</T>}
        </View>
      ))}

      {rows && rows.length ? <T mute size={11.5} style={{ marginTop: 12 }}>
        Live eBay listings that post to Australia, prices in A$ (overseas listings may add GST at checkout). Sellers with 97%+ feedback.
        {' '}Price dots compare against the same card, version and grade: other Buy It Now listings for graded and Japanese cards (price with post), the TCGplayer price for raw English cards. Green is 10%+ under, yellow within 10%, red over. Auctions are judged on the current bid, and only in their last hour: before that nearly all of them look cheap.
        {newest ? ` Updated ${left(now - Date.parse(newest))} ago.` : ''}{earns(s) ? ' Tapping a listing opens eBay; OneMate may earn a commission if you buy.' : ' Tapping a listing opens eBay.'} Always check the photos.
      </T> : null}
    </View>
  );
}

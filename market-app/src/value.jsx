// eBay good value (5 Dec 2026): listings well under what the card is worth, from ebay_value.py (every 2 hours,
// ebay_value.json read from raw GitHub). English cards are measured against TCGplayer; Japanese cards against
// other Japanese listings of the same card, never against English prices. Shown in Market > Restocks while
// restocks are quiet; the restock board is one tap away.
import { Unfold } from './fx';
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import Ionicons from '@expo/vector-icons/Ionicons';
import { loadJSON, useData } from './data';
import { useTheme } from './theme';
import { Button, Chip, Empty, Info, Panel, Select, SkelRows, T, ago } from './ui';
import { ChipRow } from './screen';
import { usePref } from './prefs';
import { openBuy, usePlan } from './earn';
import { lockedFor } from './buy';
import { TcgCredit } from './credit';
import { MorePicks } from './morepicks';
import { TopPickCard, boardProIds } from './toppick';
import { CheckDealRow } from './checkrow';
import { Lead } from './lead';
import { dealEvidence, watchedDeals } from './insight';

const aud = n => 'A$' + Number(n).toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const since = t => { const m = Math.max(1, Math.round((Date.now() / 1000 - t) / 60)); return m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : ago(new Date(t * 1000).toISOString().slice(0, 10)); };

export function useValue() {
  const [data, setData] = useState(null), [failed, setFailed] = useState(false);
  // always ask for a fresh copy (falls back to the saved one offline); the background-refresh path is for prices only
  const load = () => loadJSON('ebay_value.json', true).then(([j, f]) => { setData(j || { items: [] }); setFailed(f && !j); });
  useEffect(() => { load(); }, []);
  return { data, failed, reload: load };
}

// How far a listing can be trusted (15 Dec 2026, ebay_value.py trust_pass -> x.tr), for everyone:
// "Checked" = under real sales of the exact card, photo matched, language on the listing, established seller.
const whole = n => 'A$' + Math.round(Number(n)).toLocaleString('en-AU');
const GRADE = { A: ['Checked', 'shield-checkmark'], B: ['Fair', 'shield-half-outline'], C: ['Caution', 'alert-circle'] };
function Trust({ x }) {
  const c = useTheme();
  const tr = x.tr;
  if (!tr) return null;
  const w = tr.w || [], col = tr.g === 'A' ? c.up : tr.g === 'C' ? '#f2c94c' : c.mute;
  const sold = tr.s != null ? (w.includes('cheap') ? `Recent sales (${whole(tr.s)}) look like another version of this card: check the photos`
    : tr.u > 0.5 ? `Sells for ${whole(tr.s)} (${tr.n} sales): this is ${Math.round(tr.u)}% under`
    : tr.u < -0.5 ? `Sells for ${whole(tr.s)} (${tr.n} sales): this is ${Math.round(-tr.u)}% over` : `Sells for about this: ${whole(tr.s)} (${tr.n} sales)`)
    : 'No recent sales of this exact card to compare';
  const quiet = tr.s != null && tr.n >= 3 && !w.includes('cheap') && tr.u > 0.5;      // the row's headline already says it
  const seller = x.seller && x.seller[0] != null ? `Seller ${Number(x.seller[0]).toFixed(Number(x.seller[0]) % 1 ? 1 : 0)}% (${Number(x.seller[1] || 0).toLocaleString('en-AU')})${w.includes('seller') ? ': not yet established' : ''}` : null;
  const other = tr.o ? `${tr.o[0]} other established seller${tr.o[0] === 1 ? '' : 's'} from ${whole(tr.o[1])}` : null;
  return (
    <View style={{ gap: 2, marginTop: 2 }}>
      {quiet ? null : <T size={11.5} style={{ color: tr.s != null && tr.u < -0.5 ? '#f2c94c' : tr.s != null ? c.ink : c.mute }}>{sold}</T>}
      {seller || other ? <T mute size={11.5}>{[seller, other].filter(Boolean).join(' · ')}</T> : null}
    </View>
  );
}

// the trust grade on its own, for the row's first look
function Grade({ tr }) {
  const c = useTheme();
  if (!tr) return null;
  const col = tr.g === 'A' ? c.up : tr.g === 'C' ? '#f2c94c' : c.mute;
  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999, borderWidth: 1, borderColor: col + '66' }}>
        <Ionicons name={GRADE[tr.g][1]} size={12} color={col} />
        <T size={11.5} w="semi" style={{ color: col }}>{GRADE[tr.g][0]}</T>
      </View>
    </>
  );
}

// 30 Dec 2026: a row was up to nine lines. Now: what it is, what it costs, how far under and on what evidence, how far
// to trust it, and any warning. Warnings are never folded away; everything else is behind Details.
function ValueRow({ x, last }) {
  const [open, setOpen] = useState(false);
  const ev = dealEvidence(x), r = Math.round(ev.pct);
  const c = useTheme();
  const ja = x.lang === 'ja';
  // 15 Dec 2026: the language is read off the card in the photo too (ebay_value.py lang_pass). 'photo' = it was read;
  // a guess that couldn't be read keeps its warning and its chip says "EN?" (a Japanese Luffy showed as "EN")
  const guess = x.lang_by === 'guess';
  const langLine = x.lang_by === 'ebay' ? `✓ ${ja ? 'Japanese' : 'English'} (eBay listing)`
    : x.lang_by === 'photo' ? `✓ ${ja ? 'Japanese' : 'English'} (read from the photo)`
    : guess ? (x.lread ? '⚠ Language not stated and the photo couldn’t be read: check the photos' : '⚠ Language not stated: check the photos')
    : `${ja ? 'Japanese' : 'English'} (${x.lang_by === 'seller' ? 'seller in Japan' : 'from the title'})`;
  return (
    <Pressable onPress={() => openBuy(x.url, x.card || x.num)} accessibilityRole="link" accessibilityLabel={`${x.title}, ${aud(x.total)}, ${r > 0 ? `${r} percent under` : `${-r} percent over`}`}
      style={({ pressed }) => ({ flexDirection: 'row', gap: 12, paddingVertical: 12, borderBottomWidth: last ? 0 : 1, borderBottomColor: c.line, opacity: pressed ? 0.6 : 1 })}>
      <View style={{ width: 54, height: 72, borderRadius: 6, overflow: 'hidden', backgroundColor: c.raise }}>
        {x.image ? <Image alt="" source={{ uri: x.image }} style={{ width: 54, height: 72 }} contentFit="cover" /> : null}
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View style={{ paddingHorizontal: 6, paddingVertical: 1, borderRadius: 999, borderWidth: 1, borderColor: c.edge }}><T size={10.5} w="semi" style={guess ? { color: '#f2c94c' } : null}>{ja ? 'JP' : guess ? 'EN?' : 'EN'}</T></View>
          <T mono size={12} mute>{x.num}</T>
          <T mute size={12} style={{ marginLeft: 'auto' }}>{since(x.found)}</T>
        </View>
        <T w="semi" size={13.5} numberOfLines={2}>{x.title}</T>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
          <T w="bold" size={16}>{aud(x.total)}</T>
          <T w="semi" size={13} style={{ color: r <= 0 ? '#f2c94c' : x.tr && x.tr.g === 'C' ? c.mute : c.up }}>{r > 0 ? `${r}% under` : r < 0 ? `${-r}% over` : 'About the going price'}</T>
        </View>
        <T size={12.5}>{ev.by === 'sold' ? `Sells for ${whole(ev.at)} on eBay${ev.n ? ` (${ev.n} sales)` : ''}` : ev.by === 'tcgplayer' ? `TCGplayer price ${whole(ev.at)}` : `Other Japanese listings: ${whole(ev.at)} median${ev.n ? ` (${ev.n})` : ''}`}</T>
        {/* anything to be careful about always shows */}
        {guess ? <T size={12} style={{ color: '#f2c94c' }}>{langLine}</T> : null}
        {x.pcheck && x.pcheck.v !== 'match' ? <T size={12} style={{ color: '#f2c94c' }}>{`⚠ Photo not matched to the official ${x.pcheck.name || 'picture'}: check it's that version`}</T> : null}
        {x.warn ? <T size={12} style={{ color: '#f2c94c' }}>Very cheap for this card: check it's the right version and real</T> : null}
        {x.post_guess ? <T size={12} style={{ color: '#f2c94c' }}>Postage not shown on the listing: A$8 added</T> : null}
        {x.tr && x.tr.s != null && (x.tr.w || []).includes('cheap') ? <T size={12} style={{ color: '#f2c94c' }}>{`Recent sales (${whole(x.tr.s)}) look like another version of this card: check the photos`}</T> : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, minHeight: 32 }}>
          <Grade tr={x.tr} />
          <Pressable onPress={e => { e.stopPropagation && e.stopPropagation(); e.preventDefault && e.preventDefault(); setOpen(!open); }} accessibilityRole="button" accessibilityLabel={open ? 'Hide details' : 'Details of this listing'} hitSlop={10}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 32 }}>
            <T mute size={12.5} w="medium">Details</T><Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={13} color={c.mute} />
          </Pressable>
        </View>
        <Unfold>{open ? <View style={{ gap: 2 }}>
          <T mute size={12}>{x.ref_kind === 'tcgplayer' ? `TCGplayer ${aud(x.ref)}${x.profit > 0 ? ` · resale ~${aud(x.profit)} after fees` : ''}` : x.ref_kind === 'sold' ? `Recent eBay sales: median ${aud(x.ref)}${x.sold_n ? ` (${x.sold_n})` : ''}` : `Other Japanese listings: median ${aud(x.ref)} (${x.ref_n})`}</T>
          <T mute size={11.5}>{[x.post_guess ? 'A$8 postage added' : x.gst ? 'incl. GST' : 'delivered', `from ${x.where}`, x.offers ? 'offers' : null].filter(Boolean).join(' · ')}</T>
          {guess ? null : <T mute size={11.5}>{langLine}</T>}
          {x.pcheck && x.pcheck.v === 'match' ? <T mute size={11.5}>{`✓ Photo matches the official ${x.pcheck.name || 'picture'}${x.pcheck.relabel ? ' (valued as that, not as the title says)' : ''}`}</T> : null}
          <Trust x={x} />
        </View> : null}</Unfold>
      </View>
    </Pressable>
  );
}

export function ValueView() {
  const c = useTheme();
  const { data, failed } = useValue();
  const d = useData(), locked = lockedFor(usePlan(d.session));
  const [lang, setLang] = usePref('valueLang', 'en');
  const [sort, setSort] = usePref('valueSort', 'new');
  // 13 Dec 2026: every listing's photo is compared with the official picture of each version (ebay_value.py photo_pass);
  // listings wait off the list until theirs has been checked, so a plain card titled "alt art" never shows as a deal
  // 15 Dec 2026: a listing that established sellers match or beat is the going price, not a deal: left out
  // 15 Dec 2026: the deals board's Pro rows (the top pick, solid value and the rest of the top 7) are Pro's; a free
  // account doesn't find them in this list
  const pros = new Set(locked && data ? boardProIds(data) : []);
  const items = data ? (data.items || []).filter(x => (!data.photo_checks || x.pcheck) && !(data.lang_checks && x.lang === 'en' && x.lang_by === 'guess' && !x.lread) && !(x.tr && (x.tr.w || []).includes('going')) && !pros.has(x.id)) : null;
  const [only, setOnly] = usePref('valueChecked', false);
  const rank = { A: 0, B: 1, C: 2 };
  const n = { en: 0, ja: 0 };
  (items || []).forEach(x => { n[x.lang] = (n[x.lang] || 0) + 1; });
  const nChecked = (items || []).filter(x => x.lang === lang && x.tr && x.tr.g === 'A').length;
  const shown = useMemo(() => (items || []).filter(x => x.lang === lang && (!only || (x.tr && x.tr.g === 'A')))
    .sort((a, b) => (sort === 'pct' ? dealEvidence(b).pct - dealEvidence(a).pct : sort === 'trust' ? (rank[a.tr?.g] ?? 1) - (rank[b.tr?.g] ?? 1) || (b.tr?.u ?? -99) - (a.tr?.u ?? -99) : b.found - a.found)), [items, lang, sort, only]);
  const [more, setMore] = useState(10);
  const best = useMemo(() => {
    const mine = watchedDeals(d, items).map(x => ({ x, ev: dealEvidence(x) })).filter(r => r.ev.pct >= 5 && !(r.x.tr && r.x.tr.g === 'C')).sort((a, b) => b.ev.pct - a.ev.pct);
    return mine;
  }, [items, d.favs]);
  return (
    <View style={{ gap: 12 }}>
      {/* what this page is for: a card you already want, under what it sells for. No match yet -> how to get one */}
      {items && best.length ? <Lead card={d.card(best[0].x.card || best[0].x.pcheck?.k)} title={`${best.length} card${best.length === 1 ? '' : 's'} on your watchlist ${best.length === 1 ? 'is' : 'are'} under value on eBay`}
          sub={`${whole(best[0].x.total)} delivered, ${Math.round(best[0].ev.pct)}% under ${best[0].ev.by === 'sold' ? 'what it sells for' : 'its price'}.`} action="Open the listing" onPress={() => openBuy(best[0].x.url, best[0].x.card || best[0].x.num)} />
        : items ? <Lead icon="pricetag-outline" title="eBay listings under what the card sells for"
          sub={d.favs.length ? 'None match your watchlist right now. New listings are checked every 30 minutes.' : 'Delivered to Australia, GST counted. Star the cards you want and matches show up here first.'}
          action={d.favs.length ? null : 'Find cards to watch'} onPress={d.favs.length ? null : () => router.push('/search')} /> : null}
      <TopPickCard more />
      {/* 16 Dec 2026: a listing found anywhere else goes through the Deal Checker */}
      <CheckDealRow />
      <ChipRow>
        <Chip on={lang === 'en'} onPress={() => setLang('en')}>{`English ${n.en}`}</Chip>
        <Chip on={lang === 'ja'} onPress={() => setLang('ja')}>{`Japanese ${n.ja}`}</Chip>
        {data && data.items && data.items.some(x => x.tr) ? <Chip on={!!only} onPress={() => setOnly(!only)}>{`Checked ${nChecked}`}</Chip> : null}
        <Select label="Sort by" value={sort} onChange={setSort} options={[['new', 'Newest'], ['trust', 'Most reliable'], ['pct', 'Most under']]} />
      </ChipRow>
      {!items ? <SkelRows n={4} art={54} /> : null}
      {failed ? <Empty>Couldn’t load eBay deals. Pull down to try again.</Empty> : null}
      {items && !failed && !shown.length ? <Panel>
        <T w="semi" size={15}>{only ? `No fully checked ${lang === 'ja' ? 'Japanese' : 'English'} deals right now` : `No ${lang === 'ja' ? 'Japanese' : 'English'} deals right now`}</T>
        <T mute size={13.5}>New eBay listings are checked every 30 minutes. Good ones show up here.</T>
      </Panel> : null}
      {shown.length ? <Panel style={{ gap: 0, paddingVertical: 4 }}>{shown.slice(0, more).map((x, i, l) => <ValueRow key={x.id} x={x} last={i === l.length - 1} />)}</Panel> : null}
      {shown.length > more ? <Button ghost onPress={() => setMore(more + 20)}>{`Show more (${shown.length - more} left)`}</Button> : null}
      <MorePicks />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <Info label="How deals are checked">{lang === 'ja'
        ? 'Japanese cards are compared with other Japanese copies listed on eBay (median of 4 or more), never with English prices. '
        : 'English cards are compared with TCGplayer’s market price for the same version. '}
        Each listing’s photo is compared with the official picture of every version of the card, so a plain card titled “alt art” is left out. The words on the card are read from the photo as well, so a Japanese card with no language on its listing isn’t priced as the English one. 
        “Checked” means it’s under recent eBay sales of the exact card, the photo matched, the language is on the listing and the seller has 99%+ from 100 or more ratings; listings that established sellers match or beat are left out.
        Prices include postage (and GST from overseas). Buy It Now listings that post to Australia, sellers with 97%+ feedback. Always check the photos.</Info>
        {data && data.updated ? <T mute size={12}>{`Checked ${since(data.updated)}`}</T> : null}
      </View>
      <T mute size={12}>Prices include postage. Always check the photos before you buy.</T>
      {lang !== 'ja' ? <TcgCredit style={{ marginTop: 0 }} size={11.5} /> : null}
    </View>
  );
}

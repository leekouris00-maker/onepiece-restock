// eBay good value (5 Dec 2026): listings well under what the card is worth, from ebay_value.py (every 2 hours,
// ebay_value.json read from raw GitHub). English cards are measured against TCGplayer; Japanese cards against
// other Japanese listings of the same card, never against English prices. Shown in Market > Restocks while
// restocks are quiet; the restock board is one tap away.
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import Ionicons from '@expo/vector-icons/Ionicons';
import { loadJSON, useData } from './data';
import { useTheme } from './theme';
import { Chip, Empty, Panel, SkelRows, T, ago } from './ui';
import { ChipRow } from './screen';
import { usePref } from './prefs';
import { openBuy, usePlan } from './earn';
import { lockedFor } from './buy';
import { TcgCredit } from './credit';
import { MorePicks } from './morepicks';
import { TopPickCard, boardProIds } from './toppick';
import { CheckDealRow } from './checkrow';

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
  const seller = x.seller && x.seller[0] != null ? `Seller ${Number(x.seller[0]).toFixed(Number(x.seller[0]) % 1 ? 1 : 0)}% (${Number(x.seller[1] || 0).toLocaleString('en-AU')})${w.includes('seller') ? ': not yet established' : ''}` : null;
  const other = tr.o ? `${tr.o[0]} other established seller${tr.o[0] === 1 ? '' : 's'} from ${whole(tr.o[1])}` : null;
  return (
    <View style={{ gap: 2, marginTop: 2 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999, borderWidth: 1, borderColor: col + '66' }}>
        <Ionicons name={GRADE[tr.g][1]} size={12} color={col} />
        <T size={11.5} w="semi" style={{ color: col }}>{GRADE[tr.g][0]}</T>
      </View>
      <T size={11.5} style={{ color: tr.s != null && tr.u < -0.5 ? '#f2c94c' : tr.s != null ? c.ink : c.mute }}>{sold}</T>
      {seller || other ? <T mute size={11.5}>{[seller, other].filter(Boolean).join(' · ')}</T> : null}
    </View>
  );
}

function ValueRow({ x }) {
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
    <Pressable onPress={() => openBuy(x.url, x.card || x.num)} accessibilityRole="link" accessibilityLabel={`${x.title}, ${aud(x.total)}, ${Math.round(x.pct)} percent under`}
      style={({ pressed }) => ({ flexDirection: 'row', gap: 12, paddingVertical: 10, opacity: pressed ? 0.6 : 1 })}>
      <View style={{ width: 54, height: 72, borderRadius: 6, overflow: 'hidden', backgroundColor: c.raise }}>
        {x.image ? <Image source={{ uri: x.image }} style={{ width: 54, height: 72 }} contentFit="cover" /> : null}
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
          <T w="semi" size={13} style={{ color: c.up }}>{Math.round(x.pct)}% under</T>
        </View>
        <T mute size={12}>{x.ref_kind === 'tcgplayer' ? `TCGplayer ${aud(x.ref)}${x.profit > 0 ? ` · resale ~${aud(x.profit)} after fees` : ''}` : x.ref_kind === 'sold' ? `Recent eBay sales: median ${aud(x.ref)}${x.sold_n ? ` (${x.sold_n})` : ''}` : `Other Japanese listings: median ${aud(x.ref)} (${x.ref_n})`}</T>
        <T mute size={11.5}>{[x.post_guess ? 'postage not shown (A$8 added)' : x.gst ? 'incl. GST' : 'delivered', `from ${x.where}`, x.offers ? 'offers' : null].filter(Boolean).join(' · ')}</T>
        <T size={11.5} style={{ color: guess ? '#f2c94c' : c.mute }}>{langLine}</T>
        {x.pcheck ? <T size={11.5} style={{ color: x.pcheck.v === 'match' ? c.mute : '#f2c94c' }}>{x.pcheck.v === 'match'
          ? `✓ Photo matches the official ${x.pcheck.name || 'picture'}${x.pcheck.relabel ? ' (valued as that, not as the title says)' : ''}`
          : `⚠ Photo not matched to the official ${x.pcheck.name || 'picture'}: check it's that version`}</T> : null}
        {x.warn ? <T size={11.5} style={{ color: '#f2c94c' }}>Very cheap for this card: check it's the right version and real</T> : null}
        <Trust x={x} />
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
    .sort((a, b) => (sort === 'pct' ? b.pct - a.pct : sort === 'trust' ? (rank[a.tr?.g] ?? 1) - (rank[b.tr?.g] ?? 1) || (b.tr?.u ?? -99) - (a.tr?.u ?? -99) : b.found - a.found)), [items, lang, sort, only]);
  return (
    <View style={{ gap: 12 }}>
      <TopPickCard more />
      {/* 16 Dec 2026: a listing found anywhere else goes through the Deal Checker */}
      <CheckDealRow />
      <MorePicks />
      <ChipRow>
        <Chip on={lang === 'en'} onPress={() => setLang('en')}>{`English ${n.en}`}</Chip>
        <Chip on={lang === 'ja'} onPress={() => setLang('ja')}>{`Japanese ${n.ja}`}</Chip>
        {data && data.items && data.items.some(x => x.tr) ? <Chip on={!!only} onPress={() => setOnly(!only)}>{`Checked ${nChecked}`}</Chip> : null}
        <Pressable onPress={() => setSort(sort === 'new' ? 'trust' : sort === 'trust' ? 'pct' : 'new')} accessibilityRole="button" hitSlop={6}
          style={{ marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 36 }}>
          <Ionicons name="swap-vertical" size={14} color={c.mute} /><T size={13} mute w="medium">{sort === 'pct' ? 'Most under' : sort === 'trust' ? 'Most reliable' : 'Newest'}</T>
        </Pressable>
      </ChipRow>
      {!items ? <SkelRows n={4} art={54} /> : null}
      {failed ? <Empty>Couldn’t load eBay deals. Pull down to try again.</Empty> : null}
      {items && !failed && !shown.length ? <Panel>
        <T w="semi" size={15}>{only ? `No fully checked ${lang === 'ja' ? 'Japanese' : 'English'} deals right now` : `No ${lang === 'ja' ? 'Japanese' : 'English'} deals right now`}</T>
        <T mute size={13.5}>New eBay listings are checked every 30 minutes. Good ones show up here.</T>
      </Panel> : null}
      {shown.length ? <Panel style={{ gap: 0, paddingVertical: 4 }}>{shown.map(x => <ValueRow key={x.id} x={x} />)}</Panel> : null}
      <T mute size={11.5}>{lang === 'ja'
        ? 'Japanese cards are compared with other Japanese copies listed on eBay (median of 4 or more), never with English prices. '
        : 'English cards are compared with TCGplayer’s market price for the same version. '}
        Each listing’s photo is compared with the official picture of every version of the card, so a plain card titled “alt art” is left out. The words on the card are read from the photo as well, so a Japanese card with no language on its listing isn’t priced as the English one. 
        “Checked” means it’s under recent eBay sales of the exact card, the photo matched, the language is on the listing and the seller has 99%+ from 100 or more ratings; listings that established sellers match or beat are left out.
        Prices include postage (and GST from overseas). Buy It Now listings that post to Australia, sellers with 97%+ feedback. Always check the photos.
        {data && data.updated ? ` Checked ${since(data.updated)}.` : ''}</T>
      {lang !== 'ja' ? <TcgCredit style={{ marginTop: 0 }} size={11.5} /> : null}
    </View>
  );
}

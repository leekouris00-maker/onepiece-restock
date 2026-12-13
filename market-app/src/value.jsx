// eBay good value (5 Dec 2026): listings well under what the card is worth, from ebay_value.py (every 2 hours,
// ebay_value.json read from raw GitHub). English cards are measured against TCGplayer; Japanese cards against
// other Japanese listings of the same card, never against English prices. Shown in Market > Restocks while
// restocks are quiet; the restock board is one tap away.
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import Ionicons from '@expo/vector-icons/Ionicons';
import { loadJSON } from './data';
import { useTheme } from './theme';
import { Chip, Empty, Panel, SkelRows, T, ago } from './ui';
import { ChipRow } from './screen';
import { usePref } from './prefs';
import { openBuy } from './earn';
import { TcgCredit } from './credit';
import { MorePicks } from './morepicks';
import { TopPickCard } from './toppick';

const aud = n => 'A$' + Number(n).toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const since = t => { const m = Math.max(1, Math.round((Date.now() / 1000 - t) / 60)); return m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : ago(new Date(t * 1000).toISOString().slice(0, 10)); };

export function useValue() {
  const [data, setData] = useState(null), [failed, setFailed] = useState(false);
  // always ask for a fresh copy (falls back to the saved one offline); the background-refresh path is for prices only
  const load = () => loadJSON('ebay_value.json', true).then(([j, f]) => { setData(j || { items: [] }); setFailed(f && !j); });
  useEffect(() => { load(); }, []);
  return { data, failed, reload: load };
}

function ValueRow({ x }) {
  const c = useTheme();
  const ja = x.lang === 'ja';
  const langLine = x.lang_by === 'ebay' ? `✓ ${ja ? 'Japanese' : 'English'} (eBay listing)` : x.lang_by === 'guess' ? '⚠ Language not stated: check the photos'
    : `${ja ? 'Japanese' : 'English'} (${x.lang_by === 'seller' ? 'seller in Japan' : 'from the title'})`;
  return (
    <Pressable onPress={() => openBuy(x.url, x.card || x.num)} accessibilityRole="link" accessibilityLabel={`${x.title}, ${aud(x.total)}, ${Math.round(x.pct)} percent under`}
      style={({ pressed }) => ({ flexDirection: 'row', gap: 12, paddingVertical: 10, opacity: pressed ? 0.6 : 1 })}>
      <View style={{ width: 54, height: 72, borderRadius: 6, overflow: 'hidden', backgroundColor: c.raise }}>
        {x.image ? <Image source={{ uri: x.image }} style={{ width: 54, height: 72 }} contentFit="cover" /> : null}
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View style={{ paddingHorizontal: 6, paddingVertical: 1, borderRadius: 999, borderWidth: 1, borderColor: c.edge }}><T size={10.5} w="semi">{ja ? 'JP' : 'EN'}</T></View>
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
        <T size={11.5} style={{ color: x.lang_by === 'guess' ? '#f2c94c' : c.mute }}>{langLine}</T>
        {x.pcheck ? <T size={11.5} style={{ color: x.pcheck.v === 'match' ? c.mute : '#f2c94c' }}>{x.pcheck.v === 'match'
          ? `✓ Photo matches the official ${x.pcheck.name || 'picture'}${x.pcheck.relabel ? ' (valued as that, not as the title says)' : ''}`
          : `⚠ Photo not matched to the official ${x.pcheck.name || 'picture'}: check it's that version`}</T> : null}
        {x.warn ? <T size={11.5} style={{ color: '#f2c94c' }}>Very cheap for this card: check it's the right version and real</T> : null}
      </View>
    </Pressable>
  );
}

export function ValueView() {
  const c = useTheme();
  const { data, failed } = useValue();
  const [lang, setLang] = usePref('valueLang', 'en');
  const [sort, setSort] = usePref('valueSort', 'new');
  // 13 Dec 2026: every listing's photo is compared with the official picture of each version (ebay_value.py photo_pass);
  // listings wait off the list until theirs has been checked, so a plain card titled "alt art" never shows as a deal
  const items = data ? (data.items || []).filter(x => !data.photo_checks || x.pcheck) : null;
  const n = { en: 0, ja: 0 };
  (items || []).forEach(x => { n[x.lang] = (n[x.lang] || 0) + 1; });
  const shown = useMemo(() => (items || []).filter(x => x.lang === lang).sort((a, b) => (sort === 'pct' ? b.pct - a.pct : b.found - a.found)), [items, lang, sort]);
  return (
    <View style={{ gap: 12 }}>
      <TopPickCard more />
      <MorePicks />
      <ChipRow>
        <Chip on={lang === 'en'} onPress={() => setLang('en')}>{`English ${n.en}`}</Chip>
        <Chip on={lang === 'ja'} onPress={() => setLang('ja')}>{`Japanese ${n.ja}`}</Chip>
        <Pressable onPress={() => setSort(sort === 'pct' ? 'new' : 'pct')} accessibilityRole="button" hitSlop={6}
          style={{ marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 36 }}>
          <Ionicons name="swap-vertical" size={14} color={c.mute} /><T size={13} mute w="medium">{sort === 'pct' ? 'Most under' : 'Newest'}</T>
        </Pressable>
      </ChipRow>
      {!items ? <SkelRows n={4} art={54} /> : null}
      {failed ? <Empty>Couldn’t load eBay deals. Pull down to try again.</Empty> : null}
      {items && !failed && !shown.length ? <Panel>
        <T w="semi" size={15}>No {lang === 'ja' ? 'Japanese' : 'English'} deals right now</T>
        <T mute size={13.5}>New eBay listings are checked every 2 hours. Good ones show up here.</T>
      </Panel> : null}
      {shown.length ? <Panel style={{ gap: 0, paddingVertical: 4 }}>{shown.map(x => <ValueRow key={x.id} x={x} />)}</Panel> : null}
      <T mute size={11.5}>{lang === 'ja'
        ? 'Japanese cards are compared with other Japanese copies listed on eBay (median of 4 or more), never with English prices. '
        : 'English cards are compared with TCGplayer’s market price for the same version. '}
        Each listing’s photo is compared with the official picture of every version of the card, so a plain card titled “alt art” is left out. 
        Prices include postage (and GST from overseas). Buy It Now listings that post to Australia, sellers with 97%+ feedback. Always check the photos.
        {data && data.updated ? ` Checked ${since(data.updated)}.` : ''}</T>
      {lang !== 'ja' ? <TcgCredit style={{ marginTop: 0 }} size={11.5} /> : null}
    </View>
  );
}

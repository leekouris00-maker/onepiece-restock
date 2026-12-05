// "Last sold on eBay" box for a collection item (5 Dec 2026): the most recent eBay sale large, with when and
// in what grade, the 90-day median and how many sales it rests on, and the last few sales as chips.
// Uses the same eBay sold prices as the card's value (ebay_comps.py): the grade's own lookup for a slab
// ('<card>|PSA 10'), Japanese-only listings for a Japanese copy that's tracked that way, else the card's.
import React from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { gradeKey, useData } from './data';
import { useTheme } from './theme';
import { Confidence, T, ago } from './ui';
import { openBuy } from './earn';

export function compForItem(d, card, cond, lang) {
  if (!card) return { cp: null, label: '' };
  const g = gradeKey(cond);
  if (g) { const cg = d.comps[card.k + '|' + g]; return { cp: cg && !cg.none && cg.sales && cg.sales.length ? cg : null, label: g }; }
  const cp = d.comps[card.k];
  if (!cp || cp.none || !cp.sales || !cp.sales.length) return { cp: null, label: '' };
  if (card.x) return { cp, label: card.lang === 'JP' ? 'Japanese' : '' };     // Nike DON!! etc.: each language is its own card
  const w = d.watchOf(card.k), jp = !card.jp && (lang || 'EN') !== 'EN', jpSearch = w?.lang === 'ja';
  if (!card.jp && jp !== jpSearch) return { cp: null, label: '' };      // a Japanese copy never shows English sales, and the other way round
  return { cp, label: card.jp || jp ? 'Japanese' : '' };
}

export function EbaySoldBox({ card, cond, lang }) {
  const d = useData(), c = useTheme();
  if (!card) return null;
  const { cp, label } = compForItem(d, card, cond, lang);
  const q = encodeURIComponent(`one piece ${card.num || ''} ${String(card.n || '').replace(/\s*\(.*?\)\s*/g, ' ')}${label && label !== 'Japanese' ? ' ' + label : ''}${label === 'Japanese' ? ' japanese' : ''}`.replace(/\s+/g, ' ').trim());
  const soldUrl = `https://www.ebay.com.au/sch/i.html?_nkw=${q}&LH_Sold=1&LH_Complete=1`;
  const last = cp ? [...cp.sales].sort((a, b) => String(b.sold).localeCompare(String(a.sold)))[0] : null;
  return (
    <View style={{ borderRadius: 16, borderWidth: 1, borderColor: c.edge, backgroundColor: c.panel, overflow: 'hidden' }}>
      <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 3, backgroundColor: cp ? c.brand : c.edge }} />
      <View style={{ padding: 16, paddingLeft: 18, gap: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: cp ? c.brand : c.mute }} />
          <T w="semi" size={12} style={{ letterSpacing: 1, color: cp ? c.ink : c.mute }}>{`LAST SOLD ON EBAY${label ? ' · ' + label.toUpperCase() : ''}`}</T>
        </View>
        {last ? <>
          <Pressable onPress={() => last.url && openBuy(last.url, card.k)} accessibilityRole="link" accessibilityLabel={`Last sold for ${d.money(last.price)}, ${ago(last.sold)}`}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12, opacity: pressed ? 0.7 : 1 })}>
            <View style={{ flexShrink: 1 }}>
              <T w="bold" mono size={34} style={{ lineHeight: 38 }}>{d.money(last.price)}</T>
              <T mute size={13}>{[`sold ${ago(last.sold)}`, last.grade && last.grade !== 'Raw' ? last.grade : null, last.offer ? 'best offer' : null].filter(Boolean).join(' · ')}</T>
            </View>
            <View style={{ alignItems: 'flex-end', gap: 4 }}>
              <T mute size={12}>90-day median</T>
              <T w="semi" mono size={17}>{d.money(cp.median)}</T>
              <Confidence n={cp.count} />
            </View>
          </Pressable>
          {cp.sales.length > 1 ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {[...cp.sales].sort((a, b) => String(b.sold).localeCompare(String(a.sold))).slice(1, 5).map((x, i) => (
              <Pressable key={i} onPress={() => x.url && openBuy(x.url, card.k)} accessibilityRole="link"
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'baseline', gap: 5, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: pressed ? c.raise : c.soft })}>
                <T w="semi" mono size={13}>{d.money(x.price)}</T><T mute size={11.5}>{ago(x.sold)}</T>
              </Pressable>
            ))}
          </View> : null}
        </> : <T mute size={13.5}>No eBay sales for this {label ? label + ' ' : ''}card yet. Cards you own are looked up automatically each morning.</T>}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 18, alignItems: 'center' }}>
          <Pressable onPress={() => openBuy(soldUrl, card.k)} accessibilityRole="link" hitSlop={6} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <T w="semi" size={13.5} style={{ color: c.link }}>See sold on eBay</T><Ionicons name="open-outline" size={14} color={c.link} />
          </Pressable>
          <Pressable onPress={() => router.push({ pathname: '/card/[k]', params: { k: card.k } })} accessibilityRole="link" hitSlop={6}>
            <T w="semi" size={13.5} style={{ color: c.link }}>All prices ›</T>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

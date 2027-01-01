// Where to buy a card (card pages), the store rail on Home, and the small Pro prompts (29 Nov 2026).
import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import Ionicons from '@expo/vector-icons/Ionicons';
import { clean, useData } from './data';
import { useTheme } from './theme';
import { CardArt, T } from './ui';
import { Heading } from './screen';
import { earns, ebaySearch, openBuy, tcgProduct, useSettings } from './earn';
import { storePhoto, useListings } from './store';
import { HScroll } from './hscroll';
import { useTester } from './beta';

const aud = n => 'A$' + Number(n).toLocaleString('en-AU', { minimumFractionDigits: Number(n) % 1 ? 2 : 0, maximumFractionDigits: 2 });
export const listingPrice = aud;

function BuyRow({ icon, label, sub, price, onPress, lead }) {
  const c = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="link" accessibilityLabel={label}
      style={({ pressed, hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 54, paddingHorizontal: lead ? 12 : 0,
        // ruled rows, not filled boxes inside the outlined box (15 Dec 2026); our own store's copy keeps a soft tint
        borderRadius: lead ? 8 : 0, borderTopWidth: lead ? 0 : 1, borderTopColor: c.line, backgroundColor: lead ? c.accentDim : 'transparent', opacity: pressed ? 0.6 : hovered ? 0.85 : 1 })}>
      <Ionicons name={icon} size={19} color={lead ? c.accent : c.ink} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <T w="semi" size={14.5} numberOfLines={1} style={lead ? { color: c.accent } : null}>{label}</T>
        {sub ? <T mute size={12} numberOfLines={1}>{sub}</T> : null}
      </View>
      {price ? <T w="bold" size={15}>{price}</T> : null}
      <Ionicons name="chevron-forward" size={16} color={c.mute} />
    </Pressable>
  );
}

// Card page: this store's copies first, then TCGplayer and eBay
export function BuyBox({ card, search }) {
  const d = useData(), c = useTheme(), s = useSettings();
  const tester = useTester(d.session);      // the Deal Checker is testers only (28 Dec 2026: its row showed to everyone)
  const { byCard } = useListings();
  const mine = byCard.get(card.k) || [];
  const tcg = tcgProduct(card.k);
  const q = decodeURIComponent(search);
  return (
    <View style={{ marginTop: 14, borderRadius: 12, padding: 16, paddingBottom: 6, gap: 0, borderWidth: 1, borderColor: c.hair, backgroundColor: c.panel }}>
      <T w="bold" size={16} style={{ marginBottom: 10 }}>Buy this card</T>
      {mine.map(x => (
        <BuyRow key={x.id} lead icon="storefront" label={`In our store · ${[x.cond, x.lang, x.grade].filter(Boolean).join(' · ') || 'Ready to send'}`}
          sub={x.qty > 1 ? `${x.qty} available` : 'Only one'} price={aud(x.price)}
          onPress={() => router.push({ pathname: '/listing/[id]', params: { id: x.id } })} />
      ))}
      {tcg ? <BuyRow icon="cart-outline" label="TCGplayer" sub={card.l != null ? `Listings from ${d.money(card.l)} · ships from the US` : 'Ships from the US'}
        onPress={() => openBuy(tcg)} /> : null}
      <BuyRow icon="pricetag-outline" label="eBay Australia" sub="Buy It Now, cheapest first" onPress={() => openBuy(ebaySearch(q), card.k)} />
      {/* 16 Dec 2026: found one? the Deal Checker starts with this card filled in (app/check.jsx) */}
      {/* 1 Jan 2027: it opens on this exact card or sealed product (?k=), so only the price is left to type */}
      {(card.num || card.t === 'sealed') && /^[tj]:/.test(String(card.k || '')) && tester ? <BuyRow icon="shield-checkmark-outline" label="Found one? Check the price" sub="Good buy, fair or overpriced, delivered to Australia"
        onPress={() => router.push({ pathname: '/check', params: { k: card.k } })} /> : card.num && tester ? <BuyRow icon="shield-checkmark-outline" label="Found one? Check the price" sub="Good buy, fair or overpriced, delivered to Australia"
        onPress={() => router.push({ pathname: '/check', params: { q: checkText(card) } })} /> : null}
      {earns(s) ? <T mute size={11.5} style={{ paddingVertical: 8 }}>Buying through these links can earn OneMate a small commission, at no extra cost to you.</T> : null}
    </View>
  );
}

// Home: a short rail of what's for sale in the store (nothing shows until something is listed)
export function StoreRail({ style }) {
  const c = useTheme();
  const { live } = useListings();
  if (!live.length) return null;
  return (
    <View style={[{ marginTop: 22, gap: 10 }, style]}>
      <Heading onMore={() => router.push('/store')}>From our store</Heading>
      <HScroll contentContainerStyle={{ gap: 12 }}>
        {live.slice(0, 12).map(x => <ListingTile key={x.id} x={x} width={128} />)}
      </HScroll>
    </View>
  );
}

export function ListingTile({ x, width = 150 }) {
  const c = useTheme();
  const photo = storePhoto(x.photos?.[0]);
  return (
    <Pressable onPress={() => router.push({ pathname: '/listing/[id]', params: { id: x.id } })} accessibilityRole="button" accessibilityLabel={`${x.title}, ${aud(x.price)}`}
      style={({ pressed }) => ({ width, gap: 6, opacity: pressed ? 0.7 : 1 })}>
      {photo ? <View style={{ width, aspectRatio: 63 / 88, borderRadius: width / 20, overflow: 'hidden', backgroundColor: c.raise }}>
          <Image alt="Photo of the card" source={{ uri: photo }} style={{ width: '100%', height: '100%' }} contentFit="cover" loading="eager" />
        </View>
        : <CardArt k={x.k} num={x.title.slice(0, 18)} width={width} />}
      <T size={13} w="semi" numberOfLines={2}>{clean(x.title)}</T>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <T w="bold" size={15} style={{ color: c.accent }}>{aud(x.price)}</T>
        {x.cond || x.grade ? <T mute size={12} numberOfLines={1}>{x.grade || x.cond}</T> : null}
      </View>
    </Pressable>
  );
}

// the text the Deal Checker starts with for one of our cards: its name, number, language and version words
export const checkText = card => { const ja = String(card.k || '').startsWith('j:'); return [String(card.n || '').replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim(), card.num, ja && /_p\d+$/.test(card.k) ? 'parallel' : '', ja ? 'Japanese' : 'English'].filter(Boolean).join(' '); };

// "Pro" label and a one-line prompt that opens the Pro page
// open the Pro page, saying which locked feature sent them there (see WHY in app/pro.jsx)
export const goPro = why => router.push({ pathname: '/pro', params: why ? { why } : {} });
// true = a free account while Pro is switched on (locked features show a lock and lead to the Pro page)
export const lockedFor = plan => !!(plan && plan.live && !plan.member);

export function ProTag() {
  const c = useTheme();
  // a thin brass outline, not a white block: it was the loudest thing on any screen it appeared on (15 Dec 2026)
  return <View style={{ paddingHorizontal: 6, paddingVertical: 1, borderRadius: 4, borderWidth: 1, borderColor: c.brandHair }}><T w="medium" size={11} style={{ color: c.brand, letterSpacing: 0.6 }}>PRO</T></View>;
}
export function ProNote({ children, style }) {
  const c = useTheme();
  return (
    <Pressable onPress={() => router.push('/pro')} accessibilityRole="button"
      style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 8, backgroundColor: c.accentDim, opacity: pressed ? 0.8 : 1 }, style]}>
      <ProTag />
      <T size={13.5} style={{ flex: 1 }}>{children}</T>
      <Ionicons name="chevron-forward" size={16} color={c.accent} />
    </Pressable>
  );
}

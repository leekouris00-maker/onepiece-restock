// "Buy the cards" on a deck (16 Dec 2026): where to get this deck's cards.
//   eBay Australia  always there: one search per card (Buy It Now, cheapest first), through openBuy, so the eBay
//                   Partner link is used. Lee: "an option to go to eBay listing for cards in that deck".
//   The shops       switched off for everyone but the owner (DECK_SHOPS_LIVE in src/soon.js), and then only while the restock watcher has fresh prices (shop_prices.json, src/shopprices.js): which
//                   Australian card shops have the cards in stock, the cost there, one link that fills the cart.
// rows: the deck's rows from deckRows / Deck price: { num, n, miss, each (US$ market), card | cheap }.
import { Unfold } from './fx';
import React, { useEffect, useMemo, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { clean, useData } from './data';
import { useTheme } from './theme';
import { Button, Chip, Panel, T } from './ui';
import { aud, loadShopPrices, readAgo, shopPlan } from './shopprices';
import { earns, ebaySearch, openBuy, usePlan, useSettings } from './earn';
import { DECK_SHOPS_LIVE } from './soon';
import { BasketComparison } from './personalDeals';

const open = url => Linking.openURL(url).catch(() => {});
const nameOf = r => { const c = r.card || r.cheap; return c ? clean(c.n).replace(/\s*\(.*$/, '') : r.num; };
// what to type into eBay for one card of the deck: "one piece OP17-042 Kaido"
export const ebayQuery = (num, name) => `one piece ${num} ${name && name !== num ? name : ''}`.replace(/\s+/g, ' ').trim();

export function DeckShops({ rows, signedIn, style }) {
  const c = useTheme(), d = useData(), st = useSettings();
  const [data, setData] = useState(null);
  const [need, setNeed] = useState(false), [openShop, setOpenShop] = useState(null), [ebayOpen, setEbayOpen] = useState(false);
  const memberPlan = usePlan(d.session);
  const shopsOn = DECK_SHOPS_LIVE || memberPlan.owner;
  useEffect(() => { if (!shopsOn) { setData(null); return undefined; } let on = true; loadShopPrices().then(j => { if (on) setData(j); }); return () => { on = false; }; }, [shopsOn]);
  const missing = (rows || []).reduce((s, r) => s + (r.miss || 0), 0), count = (rows || []).reduce((s, r) => s + r.n, 0);
  const canNeed = !!signedIn && missing > 0 && missing < count;
  const onlyNeed = canNeed && need;
  const plan = useMemo(() => shopPlan(shopsOn ? data : null, (rows || []).map(r => ({ num: r.num, n: onlyNeed ? (r.miss || 0) : r.n, name: nameOf(r) }))),
    [shopsOn, data, rows, onlyNeed]);
  const wants = (rows || []).map(r => ({ num: r.num, n: onlyNeed ? (r.miss || 0) : r.n, name: nameOf(r), each: r.each })).filter(w => w.n > 0);
  if (!wants.length) return null;
  const copies = wants.reduce((s, w) => s + w.n, 0);

  return (
    <Panel title="Buy the cards" style={[{ marginTop: 14 }, style]}>
      {canNeed ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Chip on={!onlyNeed} onPress={() => setNeed(false)}>Whole deck</Chip>
        <Chip on={onlyNeed} onPress={() => setNeed(true)}>{`Only what I’m missing (${missing})`}</Chip>
      </View> : null}
      <View style={{ gap: 10, paddingTop: 12, borderTopWidth: 1, borderTopColor: c.line }}>
        <View style={{ gap: 2 }}>
          <T w="semi" size={15}>eBay Australia</T>
          <T size={13} mute>{`${wants.length} card${wants.length === 1 ? '' : 's'} to find (${copies} cop${copies === 1 ? 'y' : 'ies'}) · Buy It Now, cheapest first`}</T>
        </View>
        <Button small ghost icon={ebayOpen ? 'chevron-up' : 'chevron-down'} onPress={() => setEbayOpen(!ebayOpen)}>{ebayOpen ? 'Hide the eBay searches' : 'Find each card on eBay'}</Button>
        <Unfold>{ebayOpen ? <View style={{ gap: 2 }}>
          {wants.map(w => (
            <Pressable key={w.num} onPress={() => openBuy(ebaySearch(ebayQuery(w.num, w.name)), 'deck')} accessibilityRole="link" accessibilityLabel={`Find ${w.n} × ${w.name} on eBay`}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 7, opacity: pressed ? 0.6 : 1 })}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <T size={13.5} w="semi" numberOfLines={1}>{`${w.n}× ${w.name}`}</T>
                <T size={12} mute numberOfLines={1}>{[w.num, w.each != null ? `market ${d.money(w.each)} each` : null].filter(Boolean).join(' · ')}</T>
              </View>
              <T size={13} w="medium" mute>eBay</T>
              <Ionicons name="open-outline" size={15} color={c.mute} />
            </Pressable>
          ))}
        </View> : null}</Unfold>
      </View>
      {shopsOn && plan.length ? <BasketComparison plan={plan} /> : null}
      {plan.map(s => {
        const shown = openShop === s.name;
        return (
          <View key={s.name} style={{ gap: 10, paddingTop: 12, borderTopWidth: 1, borderTopColor: c.line }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <T w="semi" size={15} numberOfLines={1}>{s.name}</T>
                <T size={13} mute>{`${s.cards} of ${s.of} cards in stock`}</T>
                <T size={12} style={{ color: s.stale ? c.gold : c.mute }}>{s.stale ? `Prices read ${readAgo(s.read)}. Check the shop before you count on them.` : `Prices read ${readAgo(s.read)}`}</T>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <T w="bold" size={18}>{aud(s.cost)}</T>
                <T size={11.5} mute>plus the shop’s postage</T>
              </View>
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {s.cart ? <Button small ghost icon="cart-outline" onPress={() => open(s.cart)} style={{ flexGrow: 1 }}>{`Fill a cart at ${s.name}`}</Button> : null}
              <Button small ghost icon={shown ? 'chevron-up' : 'chevron-down'} onPress={() => setOpenShop(shown ? null : s.name)} style={{ flexGrow: 1 }}>{shown ? 'Hide the cards' : 'See the cards'}</Button>
            </View>
            <Unfold>{shown ? <View style={{ gap: 2 }}>
              {s.lines.map(l => (
                <Pressable key={l.num} onPress={() => open(l.url)} accessibilityRole="link" accessibilityLabel={`${l.n} × ${l.name} at ${s.name}, ${aud(l.each)} each`}
                  style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 7, opacity: pressed ? 0.6 : 1 })}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <T size={13.5} w="semi" numberOfLines={1}>{`${l.n}× ${l.name}`}</T>
                    <T size={12} mute numberOfLines={1}>{[l.num, l.ver ? `cheapest there: ${l.ver}` : null, l.n > 1 ? `${aud(l.each)} each` : null].filter(Boolean).join(' · ')}</T>
                  </View>
                  <T size={13.5} w="bold">{aud(l.cost)}</T>
                  <Ionicons name="open-outline" size={15} color={c.mute} />
                </Pressable>
              ))}
              {s.missing.length ? <View style={{ paddingTop: 8, gap: 3 }}>
                <T size={12.5} w="semi" style={{ color: c.down }}>{`Not in stock there (${s.missing.reduce((n, m) => n + m.n, 0)} cards)`}</T>
                <T size={12} mute>{s.missing.map(m => `${m.n}× ${m.name}${m.name === m.num ? '' : ` ${m.num}`}`).join(', ')}</T>
              </View> : null}
            </View> : null}</Unfold>
          </View>
        );
      })}
      {earns(st) ? <T mute size={11.5}>Buying through the eBay links can earn OneMate a small commission, at no extra cost to you.</T> : null}
      {plan.length ? <T mute size={11.5}>Shop prices are near-mint, in Australian dollars, read from each shop’s own site. A shop can hold fewer copies than the deck plays; its cart shows what it really has. OneMate isn’t paid by these shops.</T> : null}
    </Panel>
  );
}

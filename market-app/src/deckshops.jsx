// "At the shops" on a deck (16 Dec 2026): which Australian card shops have this deck's cards in stock, what
// they cost there, and one link that fills the shop's cart. The numbers come from shop_prices.json (src/shopprices.js).
// rows: the deck's rows from deckRows / Deck price: { num, n, miss, card | cheap }. Shows nothing until a shop has a card.
import React, { useEffect, useMemo, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { clean } from './data';
import { useTheme } from './theme';
import { Button, Chip, Panel, T } from './ui';
import { aud, loadShopPrices, readAgo, shopPlan } from './shopprices';

const open = url => Linking.openURL(url).catch(() => {});
const nameOf = r => { const c = r.card || r.cheap; return c ? clean(c.n).replace(/\s*\(.*$/, '') : r.num; };

export function DeckShops({ rows, signedIn, style }) {
  const c = useTheme();
  const [data, setData] = useState(null);
  const [need, setNeed] = useState(false), [openShop, setOpenShop] = useState(null);
  useEffect(() => { let on = true; loadShopPrices().then(j => { if (on) setData(j); }); return () => { on = false; }; }, []);
  const missing = (rows || []).reduce((s, r) => s + (r.miss || 0), 0), count = (rows || []).reduce((s, r) => s + r.n, 0);
  const canNeed = !!signedIn && missing > 0 && missing < count;
  const onlyNeed = canNeed && need;
  const plan = useMemo(() => shopPlan(data, (rows || []).map(r => ({ num: r.num, n: onlyNeed ? (r.miss || 0) : r.n, name: nameOf(r) }))),
    [data, rows, onlyNeed]);
  if (!plan.length) return null;

  return (
    <Panel title="At the shops" style={[{ marginTop: 14 }, style]}>
      {canNeed ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Chip on={!onlyNeed} onPress={() => setNeed(false)}>Whole deck</Chip>
        <Chip on={onlyNeed} onPress={() => setNeed(true)}>{`Only what I’m missing (${missing})`}</Chip>
      </View> : null}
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
            {shown ? <View style={{ gap: 2 }}>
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
            </View> : null}
          </View>
        );
      })}
      <T mute size={11.5}>Near-mint prices in Australian dollars, read from each shop’s own site. A shop can hold fewer copies than the deck plays; its cart shows what it really has. OneMate isn’t paid by these shops.</T>
    </Panel>
  );
}

import React, { useEffect, useState } from 'react';
import { Linking, View } from 'react-native';
import { router } from 'expo-router';
import { clean, loadJSON, useData } from './data';
import { Button, CardArt, Chip, Field, Panel, T } from './ui';
import { useTheme } from './theme';
import { openBuy, usePlan } from './earn';
import { lockedFor } from './buy';
import { BetaNote, useTester } from './beta';
import { DECK_SHOPS_LIVE } from './soon';
import { aud, readAgo, shopPlan, loadShopPrices } from './shopprices';
import { baskets, shippingCents, watchOffers } from './watchOffers';
import { toast } from './toast';

const money = cents => aud(cents / 100);
const openShop = url => Linking.openURL(url).catch(() => toast('Could not open this listing'));

function useClock() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

export function PersonalDeals({ watched }) {
  const d = useData(), plan = usePlan(d.session), tester = useTester(d.session);
  const ebay = tester && !lockedFor(plan);
  const shops = DECK_SHOPS_LIVE || plan.owner;
  if (!watched.length || (!ebay && !shops)) return null;
  return <Panel title="Find my cards" style={{ gap: 12 }}>
    {ebay ? <MyListings watched={watched} /> : null}
    {shops ? <ShopLookup watched={watched} /> : null}
  </Panel>;
}

function MyListings({ watched }) {
  const d = useData(), c = useTheme(), now = useClock();
  const [feed, setFeed] = useState(null), [attempt, retry] = useState(0);
  const [targets, setTargets] = useState(false), [missing, setMissing] = useState(false);
  const [limit, setLimit] = useState(4);
  useEffect(() => {
    let active = true;
    setFeed(null);
    loadJSON('ebay_value.json', true, 60000).then(([data, offline]) => {
      if (active) setFeed(offline || !Array.isArray(data?.items) ? false : data);
    }).catch(() => { if (active) setFeed(false); });
    return () => { active = false; };
  }, [attempt]);
  const { rows, stale } = watchOffers(feed, watched, d.cat?.jpList, now);
  const filtered = rows.filter(r => (!targets || r.within) && (!missing || !d.ownCount(r.card.k)));
  return <View style={{ gap: 10 }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <T w="semi" size={16} style={{ flex: 1 }}>Your eBay watchlist</T>
      <Button small ghost disabled={feed === null} onPress={() => retry(n => n+1)}>Refresh</Button>
    </View>
    {feed === null ? <T mute>Checking listings…</T> : stale ?
      <T mute>Fresh listings are unavailable. Refresh to try again.</T> : <>
      <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
        <Chip on={targets} onPress={() => setTargets(v => !v)}>Within my deal limit</Chip>
        <Chip on={missing} onPress={() => setMissing(v => !v)}>Missing from collection</Chip>
      </View>
      <T size={12} mute>Estimated delivered prices in AUD. Check the artwork, condition and checkout total. Your limit is the deal alert on the card page.</T>
      {!filtered.length ? <T mute>{targets || missing ? 'No matches with these filters. Tap a filter to clear it.' : 'No recent matches for your watched printings.'}</T> : null}
      {filtered.slice(0, limit).map(({ x, card, cost, goal, verified, within }) =>
        <View key={card.k} style={{ borderTopWidth: 1, borderTopColor: c.line, paddingTop: 10, gap: 8 }}>
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
            <CardArt k={card.k} num={card.num} width={48} />
            <View style={{ flex: 1, gap: 3 }}>
              <T w="semi" numberOfLines={2}>{clean(card.n)}</T>
              <T size={12} mute>{card.num} · {card.jp ? 'Japanese' : 'English'} · {verified ? 'Top Pick' : 'Possible match'}</T>
              <T size={13} numberOfLines={2}>{x.title}</T>
            </View>
            <T w="bold" size={17}>{money(cost)}</T>
          </View>
          <T size={12} mute>{aud(x.price)} + {aud(x.post)} postage + {aud(x.gst)} estimated GST</T>
          {goal ? <T size={13} style={{ color: within ? c.up : c.mute }}>{cost === goal ? 'At your deal limit' : money(Math.abs(cost-goal)) + (within ? ' below' : ' above') + ' your deal limit'}</T> : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            <Button small ghost onPress={() => router.push({ pathname: '/card/[k]', params: { k: card.k } })}>Card & alerts</Button>
            <Button small ghost onPress={() => router.push({ pathname: '/check', params: { q: x.url } })}>Check printing</Button>
            <Button small onPress={() => openBuy(x.url, card.k)}>View eBay</Button>
          </View>
        </View>)}
      {filtered.length > limit ? <Button small ghost onPress={() => setLimit(n=>n+6)}>Show more</Button> : null}
    </>}
    <BetaNote what="Your eBay watchlist" />
  </View>;
}

function ShopLookup({ watched }) {
  const [open, toggle] = useState(false), [data, setData] = useState(null), [attempt, retry] = useState(0);
  const [limit, setLimit] = useState(4);
  const now = useClock();
  useEffect(() => {
    if (!open) return;
    let active = true;
    setData(null);
    loadShopPrices(attempt > 0).then(v => { if (active) setData(v || false); });
    return () => { active = false; };
  }, [open, attempt]);
  const nums = [...new Set(watched.filter(w => !w.card.mine && !w.card.x && w.card.num).map(w=>w.card.num))];
  const groups = new Map();
  if (open && data) for (const shop of shopPlan(data, nums.map(num => ({ num, n: 1 })), now)) {
    if (shop.stale) continue;
    for (const line of shop.lines) {
      if (!groups.has(line.num)) groups.set(line.num, []);
      groups.get(line.num).push({ shop, line });
    }
  }
  return <View style={{ gap: 8 }}>
    <Button ghost small onPress={() => toggle(v => !v)}>{open ? 'Hide shop prices' : 'Compare Australian shops'}</Button>
    {open ? <>
      <T mute size={13}>Card number only. Language and artwork may differ. Prices exclude postage. Only shops checked within 36 hours appear.</T>
      {data === null ? <T mute>Checking shops…</T> : !groups.size ? <T mute>{data ? 'No recent shop quotes for these numbers.' : 'Shop prices could not be loaded.'}</T> : null}
      {[...groups].slice(0,limit).map(([num, offers]) => <View key={num} style={{ gap: 5 }}>
        <T w="semi">{num} · {offers.length} {offers.length === 1 ? 'shop' : 'shops'}</T>
        {offers.sort((a,b) => a.line.each-b.line.each).map(({shop,line}) => <View key={shop.base} style={{ gap: 2 }}>
          <Button small ghost onPress={() => openShop(line.url)}>{shop.name} · {aud(line.each)}</Button>
          <T size={12} mute>{line.ver || 'Version unspecified'} · checked {readAgo(shop.read,now)}</T>
        </View>)}
      </View>)}
      {groups.size > limit ? <Button small ghost onPress={() => setLimit(n=>n+6)}>More cards</Button> : null}
      <Button small ghost disabled={data === null} onPress={() => retry(n=>n+1)}>Refresh shops</Button>
    </> : null}
  </View>;
}

export function BasketComparison({ plan }) {
  const [post, setPost] = useState({}), [details, setDetails] = useState(false);
  const now = useClock();
  const {shops, covered, winner, delivered, saving} = baskets(plan.filter(s => now/1000 >= s.read && now/1000-s.read <= 36*3600), post);
  if (!shops.length) return null;
  return <View style={{ gap: 8 }}>
    <T size={16} w="semi">Compare one or two shops</T>
    <T size={12.5} mute>Any printing by card number. Check language and quantities at checkout. Estimates cover {covered} of {shops[0].lines.length + shops[0].missing.length} requested numbers with recent quotes.</T>
    {!winner ? <T mute>These cards need more than two shops. Compare individual shops below.</T> : <>
      <T size={18} w="bold">{money(delivered ? winner.total : winner.subtotal)} {delivered ? 'estimated delivered' : 'before postage'}</T>
      <T size={14}>{winner.groups.map(g=>g.shop.name).join(' + ')}</T>
      {saving > 0 ? <T size={13}>{money(saving)} below the lowest single-shop estimate for these numbers.</T> : null}
      <T size={12} mute>Enter each shop’s flat postage to compare delivered totals. Enter 0 for free postage.</T>
      {shops.map(s => <View key={s.base}>
        <Field label={s.name + ' postage (A$)'} keyboardType="decimal-pad" value={post[s.base] || ''} onChangeText={v=>setPost(old=>({...old,[s.base]:v}))} />
        {post[s.base] && shippingCents(post[s.base]) == null ? <T mute size={12}>Enter an amount such as 9.95</T> : null}
      </View>)}
      <Button small ghost onPress={() => setDetails(v=>!v)}>{details ? 'Hide shopping list' : 'Show shopping list'}</Button>
      {details ? winner.groups.map(g => <View key={g.shop.base} style={{ gap: 6 }}>
        <T w="semi">{g.shop.name} · {money(g.subtotal)} before postage</T>
        {g.bought.map(l => <T key={l.num} onPress={() => openShop(l.url)}>{l.n} × {l.num} · {l.ver || 'Version unspecified'} · {aud(l.cost)} ↗</T>)}
      </View>) : null}
    </>}
  </View>;
}

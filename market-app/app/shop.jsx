// Points shop: swap points earned in Rewards for unlocks, store discounts, packs and singles.
// Fixed points prices, no mystery or random items.
// 12 Dec 2026 (supabase/2026-12-12-points-economy.sql): 750 points = A$1 (balances held then were multiplied by 7.5).
//   Unlock now: digital rewards for everyone, straight away, once each (poster frames, holo border, +5 alerts, 7 days of Pro).
//   Pro rewards: store discounts on orders over a minimum, and packs/singles that come with a store order or are posted
//   for a fee. Free accounts can browse them; swapping opens the Pro page.
import React, { useCallback, useEffect, useState } from 'react';
import { Linking, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { supabase, useData, useTrack } from '../src/data';
import { useTheme } from '../src/theme';
import { useWide } from '../src/layout';
import { Button, CardArt, Chip, Panel, Sheet, T } from '../src/ui';
import { SHOP, PRICES_SET, SWAP_WAIT_DAYS, audOf, nextBonus, niceDay, shopRulesLive, shopTerms, swapOpens, usePoints, withPro } from '../src/points';
import { earnRates, proCheckout, timesMore, usePlan, useSettings } from '../src/earn';
import { toast } from '../src/toast';

const ago = t => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`; };
const money = n => `A$${Number(n).toFixed(Number.isInteger(Number(n)) ? 0 : 2)}`;

export default function Shop() {
  const d = useData(), c = useTheme(), wide = useWide(), { width } = useWindowDimensions();
  const pts = usePoints(), plan = usePlan(d.session), s = useSettings();
  useTrack('shop');
  useFocusEffect(useCallback(() => { pts.reload(); }, [pts.reload]));
  const [pick, setPick] = useState(null), [opt, setOpt] = useState('order');
  const [busy, setBusy] = useState(false);
  const can = pts.mode === 'server' || pts.mode === 'device';
  const items = SHOP.map(x => ({ ...x, card: x.k && d.card ? d.card(x.k) : null }));
  const nb = nextBonus(pts.streak);
  const [owner, setOwner] = useState(false);
  useEffect(() => { if (d.session && supabase) supabase.rpc('am_owner').then(r => setOwner(!!r.data?.owner), () => {}); }, [d.session]);
  const opens = owner ? null : swapOpens(d.session);
  const rules = shopRulesLive(pts);                                    // new shop rules from 11 Jan 2027 (30 days' notice)
  const proLocked = rules && plan.live && !plan.member && !plan.owner;   // then Pro rewards are for members
  const have = id => pts.unlocks && pts.unlocks.has(id);
  const cols = wide ? 3 : 2, gap = 10, w = Math.floor((Math.min(width, 760) - 36 - gap * (cols - 1)) / cols);
  const choose = x => { setOpt(x.kind === 'physical' && !x.withOrder ? 'post' : x.kind === 'physical' && x.withOrder ? 'order' : null); setPick(x); };
  const postOk = x => x.postAlone || !rules, feeOf = x => (rules ? x.postFee || 0 : 0);

  const redeem = async x => {
    if (busy) return;
    setBusy(true);
    try {
      const o = x.kind === 'physical' ? opt : null;
      const id = await pts.redeem(x, o);
      setPick(null);
      if (x.kind === 'digital') toast(x.id === 'pass7' ? 'Pro is on for 7 days. Enjoy it.' : `Unlocked: ${x.label}`, x.id.startsWith('frame') || x.id === 'holo' ? { action: { label: 'See poster', onPress: () => router.push('/poster') } } : undefined);
      else toast(`Swapped ${x.cost.toLocaleString()} points for ${x.label}`, { action: { label: 'Undo', onPress: () => pts.cancel(id).catch(e => toast(e.message || String(e))) } });
      if (x.id === 'pass7') plan.reload();
    } catch (e) { toast(e.message || String(e)); } finally { setBusy(false); }
  };
  const payPostage = () => { const u = proCheckout(s.post_link, d.session); if (u) Linking.openURL(u); else toast('We’ll email you a link to pay the postage'); };

  const Tile = ({ x }) => {
    const enough = pts.pts >= x.cost, part = Math.min(1, pts.pts / x.cost), got = x.once && have(x.id), lock = x.pro && proLocked;
    return (
      <Pressable onPress={() => choose(x)} accessibilityRole="button" accessibilityLabel={`${x.label}, ${x.cost} points${lock ? ', Pro' : ''}${got ? ', unlocked' : ''}`}
        style={({ pressed, hovered }) => ({ width: w, padding: 12, gap: 8, borderRadius: 12, backgroundColor: pressed || hovered ? c.raise : c.panel, borderWidth: 1, borderColor: got ? c.up : enough && !lock ? c.accent : c.line })}>
        <View style={{ height: 96, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: c.soft }}>
          {x.card ? <CardArt k={x.card.k} num={x.card.num} width={62} />
            : <View style={{ alignItems: 'center', gap: 4 }}>
                <Ionicons name={x.icon} size={30} color={x.kind === 'digital' ? c.gold : c.accent} />
                {x.kind === 'credit' ? <T w="bold" size={18}>A${x.aud}</T> : null}
              </View>}
          {lock ? <View style={{ position: 'absolute', top: 6, right: 6, flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999, backgroundColor: c.bg }}>
            <Ionicons name="lock-closed" size={11} color={c.gold} /><T size={11} w="semi" style={{ color: c.gold }}>Pro</T>
          </View> : null}
        </View>
        <T w="bold" size={14.5} numberOfLines={2}>{x.label}</T>
        <T mute size={12} numberOfLines={2}>{rules || x.kind === 'digital' ? x.sub : x.kind === 'credit' ? 'Off anything in the store until 11 Jan' : 'Posted free until 11 Jan'}</T>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
          <Ionicons name="sparkles" size={13} color={c.accent} />
          <T w="bold" size={15}>{x.cost.toLocaleString()}</T>
        </View>
        {got ? <T size={12} w="semi" style={{ color: c.up }}>Unlocked</T> : <>
          <View style={{ height: 5, borderRadius: 3, backgroundColor: c.soft, overflow: 'hidden' }}>
            <View style={{ width: `${part * 100}%`, height: 5, backgroundColor: c.accent }} />
          </View>
          <T size={12} style={{ color: enough && !lock ? c.accent : c.mute }}>{lock ? 'Pro members' : enough ? 'You can swap for this' : `${(x.cost - pts.pts).toLocaleString()} more points`}</T>
        </>}
      </Pressable>
    );
  };

  const digital = items.filter(x => x.kind === 'digital'), proItems = items.filter(x => x.kind !== 'digital');
  const p = pick, pLock = p && p.pro && proLocked, pGot = p && p.once && have(p.id), pWait = p && p.kind !== 'digital' && opens;
  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={{ padding: 18, paddingBottom: 60, gap: 16, width: '100%', maxWidth: 760, alignSelf: 'center' }}>
      {pts.mode === 'device' ? <View style={{ alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: c.soft }}>
        <T size={12} w="semi" style={{ color: c.accent }}>PREVIEW · points on this device only · nothing is sent</T>
      </View> : null}
      <View style={{ gap: 4 }}>
        <T w="bold" size={30}>Points shop</T>
        <T mute size={14.5}>Swap the points you earn in Rewards. Points are earned, never bought.</T>
      </View>

      {/* balance */}
      <Panel>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <View style={{ width: 48, height: 48, borderRadius: 15, backgroundColor: c.accentDim, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="sparkles" size={24} color={c.accent} />
          </View>
          <View style={{ flex: 1 }}>
            <T w="bold" size={28}>{pts.pts.toLocaleString()}</T>
            <T mute size={12.5}>{`points · about A$${audOf(pts.pts, pts.ppa).toFixed(2)} in the shop`}</T>
          </View>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Ionicons name="flame-outline" size={17} color={pts.streak ? c.accent : c.mute} />
          <T size={13.5} style={{ flex: 1 }}>{pts.streak ? `${pts.streak}-day streak. ` : 'No streak yet. '}{`${nb.inDays} more ${nb.inDays === 1 ? 'day' : 'days'} in a row for +${pts.e(nb.pts)} points${withPro(pts, nb.pts)}.`}</T>
        </View>
        {opens && can ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 12, backgroundColor: c.soft }}>
          <Ionicons name="time-outline" size={18} color={c.accent} />
          <T size={13} style={{ flex: 1 }}>{`Unlocks are open now. Discounts, packs and singles open on ${niceDay(opens)}: new accounts wait ${SWAP_WAIT_DAYS} days so points stay fair.`}</T>
        </View> : null}
        <Button icon="gift-outline" onPress={() => router.navigate('/rewards')}>{pts.mode === 'signedout' ? 'Sign in to earn points' : 'Earn points'}</Button>
      </Panel>

      {/* the 30 days' notice for the new shop rules */}
      {!rules ? <View style={{ flexDirection: 'row', gap: 10, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: c.gold + '66', backgroundColor: c.panel }}>
        <Ionicons name="megaphone-outline" size={18} color={c.gold} />
        <View style={{ flex: 1, gap: 4 }}>
          <T w="semi" size={14}>Shop changes on 11 Jan 2027</T>
          <T mute size={12.5}>Store discounts, packs and singles become Pro rewards. Discounts will need a minimum order (A$40 for A$5 off), and items posted on their own will pay A$8.50 tracked postage. Until then the current rules apply, so swap now if you’d like to. Points prices moved to 750 = A$1 on 12 Dec, with every balance multiplied by 7.5.</T>
        </View>
      </View> : null}

      {/* unlock now */}
      <View style={{ gap: 2, marginTop: 4 }}>
        <T w="bold" size={18}>Unlock now</T>
        <T mute size={12.5}>For everyone, straight away. Each one once, and it’s yours for good.</T>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap }}>{digital.map(x => <Tile key={x.id} x={x} />)}</View>

      {/* pro rewards */}
      <View style={{ gap: 2, marginTop: 4 }}>
        <T w="bold" size={18}>Pro rewards</T>
        <T mute size={12.5}>{proLocked ? 'Store discounts, packs and singles are for Pro members. Have a look: Pro opens them.' : rules ? 'Store discounts, packs and singles.' : 'Store discounts, packs and singles. Pro members only from 11 Jan 2027.'}</T>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap }}>{proItems.map(x => <Tile key={x.id} x={x} />)}</View>
      <T mute size={12}>{`Fixed prices: ${(pts.ppa || 750).toLocaleString()} points = A$1 of value (set ${PRICES_SET}). Price changes get 30 days’ notice.`}</T>

      {pts.swaps && pts.swaps.length ? <Panel title="Your swaps">
        {pts.swaps.map(x => (
          <View key={x.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <T size={13.5}>{x.label}</T>
              <T mute size={12}>{`${x.cost.toLocaleString()} points · ${x.status === 'requested' ? 'waiting to be sent' : x.status === 'sent' && SHOP.find(y => y.id === x.item)?.kind === 'digital' ? 'unlocked' : x.status}`}</T>
              {x.terms && x.status !== 'cancelled' && SHOP.find(y => y.id === x.item)?.kind !== 'digital' ? <T mute size={12}>{x.terms}</T> : null}
              {x.status === 'requested' && x.opt === 'post' && Number(x.fee) > 0 ? <Pressable onPress={payPostage} hitSlop={6}><T w="semi" size={12.5} style={{ color: c.accent }}>{`Pay ${money(x.fee)} postage ›`}</T></Pressable> : null}
            </View>
            {x.status === 'requested' ? <Pressable onPress={() => pts.cancel(x.id).then(() => toast('Swap undone, points back')).catch(e => toast(e.message || String(e)))} hitSlop={8}><T w="semi" size={13} style={{ color: c.accent }}>Undo</T></Pressable> : null}
          </View>
        ))}
      </Panel> : null}

      {/* history */}
      {pts.log.length ? <Panel title="Your points">
        {pts.log.slice(0, 12).map((e, i) => (
          <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <T size={13.5} style={{ flex: 1 }}>{e.why}</T>
            <T mute size={12}>{ago(new Date(e.at).getTime())}</T>
            <T w="semi" size={14} style={{ width: 70, textAlign: 'right', color: e.delta >= 0 ? c.up : c.down }}>{e.delta >= 0 ? '+' : '−'}{Math.abs(e.delta).toLocaleString()}</T>
          </View>
        ))}
      </Panel> : null}

      <Panel title="How points work">
        <T size={13.5} mute>Earn points with the daily check-in, streak bonuses, milestones and weekly bounties in Rewards. Every reward is fixed: nothing is left to chance. Points can’t be bought, sold or moved to another account, and have no cash value. Pro members earn more points than free accounts (see Rewards).</T>
        <T size={13.5} mute>Unlocks are for everyone, straight away, once each. Store discounts, packs and singles are for Pro members and open once your account is 30 days old. A store discount comes off one store order of at least the amount shown (before postage), one points discount per order. Packs and singles come with a paid store order (a single pack: an order over A$50), or are posted on their own for A$8.50 tracked postage within Australia; packs posted alone come as a 3-pack. The booster box posts free. On 12 Dec 2026 the shop moved to 750 points = A$1 and every balance held then was multiplied by 7.5. Full rules are in the Terms of use.</T>
      </Panel>

      <Sheet open={!!p} onClose={() => setPick(null)} title={p ? p.label : ''}>
        {p ? <View style={{ gap: 12 }}>
          <T size={15}>{p.kind === 'digital' ? `Costs ${p.cost.toLocaleString()} points. You have ${pts.pts.toLocaleString()}.`
            : `Costs ${p.cost.toLocaleString()} points (about A$${p.aud.toFixed(2)} of value). You have ${pts.pts.toLocaleString()}.`}</T>
          <T mute size={13.5}>{p.id === 'pass7' ? 'Every Pro feature for 7 days from the moment you swap. Once per account, and not while you already have Pro.' : shopTerms(p, opt, rules)}</T>
          {p.kind === 'physical' && !pLock ? <View style={{ gap: 6 }}>
            <T size={12.5} mute>How it gets to you</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {p.withOrder ? <Chip on={opt === 'order'} onPress={() => setOpt('order')}>{p.orderOver && rules ? `With an order over A$${p.orderOver}` : 'With a store order'}</Chip> : null}
              {postOk(p) ? <Chip on={opt === 'post'} onPress={() => setOpt('post')}>{feeOf(p) ? `Posted alone · ${money(feeOf(p))}` : 'Posted alone · free'}</Chip> : null}
            </View>
          </View> : null}
          {p.kind !== 'digital' && pts.mode === 'server' ? <T mute size={13}>{`We’ll email ${d.session?.user?.email || 'you'} within 2 days to confirm${p.kind === 'credit' ? ' your discount' : ' where to send it'}. You can undo the swap until it’s used or sent.`}</T> : null}
          {pts.mode === 'device' ? <T mute size={13}>Preview: swapping takes the points off on this device only. Nothing is sent.</T> : null}
          {!can ? <Button ghost onPress={() => { setPick(null); router.push({ pathname: '/account', params: { back: '1' } }); }}>Sign in to swap</Button>
            : pGot ? <Button ghost disabled icon="checkmark-circle">Unlocked</Button>
            : pLock ? <>
                <T size={13.5}>{`This one is for Pro members. Pro also earns ${timesMore(earnRates(s))} the points on every check-in, streak and bounty.`}</T>
                <Button icon="sparkles" onPress={() => { setPick(null); router.push('/pro'); }}>See Pro</Button>
              </>
            : pWait ? <Button ghost disabled>{`Swaps open on ${niceDay(opens)}`}</Button>
            : pts.pts >= p.cost ? <Button icon="swap-horizontal" disabled={busy} onPress={() => redeem(p)}>{p.kind === 'digital' ? `Unlock for ${p.cost.toLocaleString()} points` : `Swap ${p.cost.toLocaleString()} points`}</Button>
            : <Button ghost disabled>{`${(p.cost - pts.pts).toLocaleString()} more points needed`}</Button>}
        </View> : null}
      </Sheet>
    </ScrollView>
  );
}

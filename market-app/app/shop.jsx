// Points shop: swap points earned in Rewards for unlocks, store discounts, packs and singles.
// Fixed points prices, no mystery or random items.
// 12 Dec 2026 (supabase/2026-12-12-points-economy.sql): 750 points = A$1 (balances held then were multiplied by 7.5).
//   Unlock now: digital rewards for everyone, straight away, once each (poster frames, holo border, +5 alerts, 7 days of Pro).
//   12 Dec 2026 (supabase/2026-12-12d-poster-looks.sql): poster looks in three tiers (East Blue, Grand Line, New World for
//   Pro), each drawn as a real thumbnail, with "Try it on" (your own poster with that look) and a free bonus look per tier.
//   Pro rewards: store discounts on orders over a minimum, and packs/singles that come with a store order or are posted
//   for a fee. Free accounts can browse them; swapping opens the Pro page.
// 15 Dec 2026 (supabase/2026-12-15d-looks-quests.sql, bind_v 1): binder looks (cover, hardware, stitching, pages, sleeves,
//   crests) with "try it on" your own binder, a rarity tag on every look (a label for its price, nothing is random),
//   themed bundles at 20% off what you don't own yet, and "Featured this week" at the top.
import React, { useCallback, useEffect, useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { supabase, useData, useTrack } from '../src/data';
import { useTheme } from '../src/theme';
import { useWide } from '../src/layout';
import { Button, CardArt, Chip, Panel, Sheet, T } from '../src/ui';
import { ChipRow, useBarTitle } from '../src/screen';
import { BINDER_SLOT_NAME, BUNDLES, BUNDLE_PCT, bundlePrice, dayKey, featured, mondayOf, rarityOf, SHOP, PRICES_SET, isPass, passDays, repairable, SWAP_WAIT_DAYS, TIERS, audOf, nextBonus, niceDay, shopRulesLive, shopShows, shopTerms, swapOpens, tierOf, tierThings, usePoints, withPro } from '../src/points';
import { slotLooks } from '../src/posterart';
import { PosterCanvas, Swatch, ownsLook, usePoster } from '../src/posterview';
import PosterNative from '../src/posternative';
import { earnRates, proCheckout, timesMore, usePlan, useSettings } from '../src/earn';
import { toast } from '../src/toast';
import { ChestLine } from '../src/bounty';
import { refreshScans, useScans } from '../src/scans';
import { BinderTry, PartArt, partOfItem, wearOnBinder } from '../src/binderstudio';
import { useBinders } from '../src/binders';

const slotName = { frame: 'Frame', paper: 'Paper', pin: 'Pin', stamp: 'Stamp', border: 'Card border', ink: 'Lettering', fx: 'Effect', haki: 'Haki' };
const ago = t => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`; };
const money = n => `A$${Number(n).toFixed(Number.isInteger(Number(n)) ? 0 : 2)}`;

export default function Shop() {
  const d = useData(), c = useTheme(), wide = useWide(), { width } = useWindowDimensions(), bar = useBarTitle('Points shop');
  const pts = usePoints(), plan = usePlan(d.session), s = useSettings();
  useTrack('shop');
  useFocusEffect(useCallback(() => { pts.reload(); }, [pts.reload]));
  const [pick, setPick] = useState(null), [opt, setOpt] = useState('order');
  const [busy, setBusy] = useState(false), [showHow, setShowHow] = useState(false);
  const can = pts.mode === 'server' || pts.mode === 'device';
  const items = SHOP.filter(x => shopShows(x, pts)).map(x => ({ ...x, card: x.k && d.card ? d.card(x.k) : null }));
  const params = useLocalSearchParams();
  const [justGot, setJustGot] = useState(null);   // a look just unlocked: the sheet offers to put it on
  const bs = useBinders();
  const [bun, setBun] = useState(null);           // the bundle whose sheet is open
  useEffect(() => { const x = params.item && items.find(i => i.id === params.item); if (x) setPick(x); }, [params.item, pts.looks]);
  const tryOn = usePoster(pts, pick && pick.slot && !pick.group ? { slot: pick.slot, val: pick.val } : null);
  const member = !plan.live || plan.member || plan.owner;
  const nb = nextBonus(pts.streak);
  const [owner, setOwner] = useState(false);
  useEffect(() => { if (d.session && supabase) supabase.rpc('am_owner').then(r => setOwner(!!r.data?.owner), () => {}); }, [d.session]);
  const opens = owner ? null : swapOpens(d.session);
  const rules = shopRulesLive(pts);                                    // new shop rules from 11 Jan 2027 (30 days' notice)
  const proLocked = rules && plan.live && !plan.member && !plan.owner;   // then Pro rewards are for members
  const have = id => pts.unlocks && pts.unlocks.has(id);
  // 15 Dec 2026: things you can buy again. Why one can't be bought right now (null = it can), and what it does for you.
  const scans = useScans(d.session, plan);
  const fix = repairable(pts.days);
  const againBlock = x => (x.id === 'scans10' && member ? 'You have unlimited scans'
    : x.id === 'pass1' && member ? 'You have Pro right now'
    : x.id === 'alert1' && member ? 'You have unlimited alerts'
    : x.id === 'alert1' && pts.alertsExtra >= x.max ? `All ${x.max} bought`
    : x.id === 'repair' && pts.repairs >= 2 ? '2 used this month'
    : x.id === 'repair' && !fix ? 'Your streak is safe'
    : null);
  const againNote = x => (x.id === 'scans10' ? (scans && !scans.unlimited && scans.left != null ? `${scans.left} of ${scans.limit} scans left this month` : 'On top of your free scans')
    : x.id === 'alert1' ? `${pts.alertsExtra} of ${x.max} bought`
    : x.id === 'repair' ? (fix ? `Brings back your ${fix.streak}-day streak` : `${2 - Math.min(2, pts.repairs)} left this month`)
    : 'Try everything in Pro for a day');
  const cols = wide ? 3 : 2, gap = 10, w = Math.floor((Math.min(width, 760) - 36 - gap * (cols - 1)) / cols);
  const lw = Math.floor((Math.min(width, 760) - 36 - 26 - gap * (cols - 1)) / cols);   // look tiles sit inside a tier's box
  const choose = x => { setJustGot(null); setOpt(x.kind === 'physical' && !x.withOrder ? 'post' : x.kind === 'physical' && x.withOrder ? 'order' : null); setPick(x); };
  const postOk = x => x.postAlone || !rules, feeOf = x => (rules ? x.postFee || 0 : 0);

  const redeem = async x => {
    if (busy) return;
    setBusy(true);
    try {
      const o = x.kind === 'physical' ? opt : null;
      const { id, bonus } = await pts.redeem(x, o);
      if (x.slot) setJustGot(x.id); else setPick(null);
      const bt = bonus ? TIERS.find(t => t.bonus.id === bonus) : null;
      if (bt) toast(`${bt.label} complete! Bonus unlocked: ${bt.bonus.label}`, { action: { label: 'See poster', onPress: () => router.push('/poster') } });
      else if (x.id === 'scans10') { toast('10 more scans added for this month'); refreshScans(d.session?.user?.id || null, plan.live && !plan.member); }
      else if (x.id === 'alert1') toast('One more price alert is yours');
      else if (x.id === 'repair') toast('Streak repaired. Keep it going.');
      else if (x.group === 'binder') toast(`−${x.cost.toLocaleString()} pts · Unlocked: ${x.label}`);
      else if (x.kind === 'digital') toast(isPass(x) ? `Pro is on for ${passDays(x)}. Enjoy it.` : `Unlocked: ${x.label}`, x.slot ? { action: { label: 'See poster', onPress: () => router.push('/poster') } } : undefined);
      else toast(`Swapped ${x.cost.toLocaleString()} points for ${x.label}`, { action: { label: 'Undo', onPress: () => pts.cancel(id).catch(e => toast(e.message || String(e))) } });
      if (isPass(x)) plan.reload();
    } catch (e) { toast(e.message || String(e)); } finally { setBusy(false); }
  };
  // put a look on the poster straight from the shop
  const wear = async x => {
    try {
      if (x.slot === 'frame') await pts.setPoster(pts.poster && pts.poster.item ? pts.poster.item : null, x.val);
      else await pts.setPosterLook(x.slot, x.val);
      setPick(null); setJustGot(null); router.push('/poster');
    } catch (e) { toast(e.message || String(e)); }
  };
  // put a binder look on your first binder straight from the shop, then open that binder
  const wearBinder = async x => {
    try {
      const b = await wearOnBinder(bs, x);
      setPick(null); setJustGot(null);
      if (b) { toast(`${partOfItem(x).ch.label} is on “${b.name}”`); router.push({ pathname: '/binder/[id]', params: { id: b.id } }); } else router.push('/binders');
    } catch (e) { toast(e.message || String(e)); }
  };
  const buyBundle = async b => {
    if (busy) return; setBusy(true);
    try {
      const r = await pts.redeemBundle(b);
      setBun(null);
      toast(`−${r.price.toLocaleString()} pts · ${b.label} unlocked (${r.unlocked.length} looks)`);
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

  // rarity: a small tag for how much a look costs
  const RarityTag = ({ x }) => { const r = rarityOf(x); return <View style={{ paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4, borderWidth: 1, borderColor: r.color + '88' }}><T size={10} w="medium" style={{ color: r.color, letterSpacing: 0.6 }}>{r.label.toUpperCase()}</T></View>; };
  // a look's picture: a poster look's real thumbnail, or a binder part
  const LookArt = ({ x, size }) => { const it = partOfItem(x); return it ? <PartArt part={it.part} ch={it.ch} size={size} /> : <Swatch slot={x.slot} id={x.val} width={Math.round(size * 1.4)} height={size} radius={8} />; };
  // a binder look, or any look on the featured shelf
  const SmallLook = ({ x, width: tw }) => {
    const got = have(x.id), enough = pts.pts >= x.cost, part = Math.min(1, pts.pts / x.cost);
    return (
      <Pressable onPress={() => choose(x)} accessibilityRole="button" accessibilityLabel={`${x.label}, ${rarityOf(x).label}, ${x.cost} points${got ? ', unlocked' : ''}`}
        style={({ pressed, hovered }) => ({ width: tw, padding: 10, gap: 6, borderRadius: 12, backgroundColor: pressed || hovered ? c.raise : c.panel, borderWidth: 1, borderColor: got ? c.up + '88' : enough ? c.strong : c.line })}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <LookArt x={x} size={46} />
          <View style={{ flex: 1, alignItems: 'flex-end', gap: 4 }}>
            <RarityTag x={x} />
            {got ? <T size={12} w="semi" style={{ color: c.up }}>Yours</T>
              : <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}><Ionicons name="sparkles" size={12} color={c.accent} /><T w="bold" size={15}>{x.cost.toLocaleString()}</T></View>}
          </View>
        </View>
        <T w="semi" size={13} numberOfLines={2}>{x.label}</T>
        {got ? null : <>
          <View style={{ height: 4, borderRadius: 2, backgroundColor: c.soft, overflow: 'hidden' }}><View style={{ width: `${part * 100}%`, height: 4, backgroundColor: enough ? c.brand : c.mute }} /></View>
          <T size={12} mute>{enough ? 'Tap to try it on' : `${(x.cost - pts.pts).toLocaleString()} to go · try it on`}</T>
        </>}
      </Pressable>
    );
  };
  // a themed set of looks, 20% off whatever you don't own yet
  const BundleTile = ({ b }) => {
    const bp = bundlePrice(b, SHOP, pts.unlocks), enough = pts.pts >= bp.price;
    return (
      <Pressable onPress={() => setBun(b)} accessibilityRole="button" accessibilityLabel={`${b.label}${bp.done ? ', all unlocked' : `, ${bp.price} points, save ${bp.save}`}`}
        style={({ pressed, hovered }) => ({ flexGrow: 1, flexBasis: 240, padding: 12, gap: 8, borderRadius: 12, backgroundColor: pressed || hovered ? c.raise : c.panel, borderWidth: 1, borderColor: bp.done ? c.up + '88' : enough ? c.brandHair : c.line })}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <T w="bold" size={15} style={{ flex: 1 }} numberOfLines={1}>{b.label}</T>
          {bp.done ? <T size={12} w="semi" style={{ color: c.up }}>All yours</T>
            : <View style={{ paddingHorizontal: 6, paddingVertical: 1, borderRadius: 4, backgroundColor: c.brandTint }}><T size={11} w="medium" style={{ color: c.brand }}>{`−${BUNDLE_PCT}%`}</T></View>}
        </View>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {b.items.map(id => { const x = SHOP.find(i => i.id === id); return x ? <View key={id} style={{ opacity: have(id) ? 0.45 : 1 }}><LookArt x={x} size={40} /></View> : null; })}
        </View>
        <T mute size={12} numberOfLines={2}>{b.sub}</T>
        {bp.done ? null : <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Ionicons name="sparkles" size={13} color={c.accent} />
          <T w="bold" size={15}>{bp.price.toLocaleString()}</T>
          <T mute size={12} style={{ textDecorationLine: 'line-through' }}>{bp.full.toLocaleString()}</T>
          <T mute size={12} style={{ flex: 1, textAlign: 'right' }}>{bp.left.length < b.items.length ? `${bp.left.length} of ${b.items.length} left` : `${b.items.length} looks`}</T>
        </View>}
      </Pressable>
    );
  };

  // something you can buy again: what it does for you right now, and why not if it can't be bought
  const AgainTile = ({ x }) => {
    const block = againBlock(x), enough = pts.pts >= x.cost, ok = enough && !block;
    return (
      <Pressable onPress={() => choose(x)} accessibilityRole="button" accessibilityLabel={`${x.label}, ${x.cost} points${block ? `, ${block}` : ''}`}
        style={({ pressed, hovered }) => ({ width: w, padding: 12, gap: 6, borderRadius: 12, backgroundColor: pressed || hovered ? c.raise : c.panel, borderWidth: 1, borderColor: ok ? c.accent : c.line, opacity: block ? 0.7 : 1 })}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={{ width: 36, height: 36, borderRadius: 8, backgroundColor: c.soft, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={x.icon} size={19} color={block ? c.mute : c.accent} />
          </View>
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 4 }}>
            <Ionicons name="sparkles" size={12} color={c.accent} />
            <T w="bold" size={15}>{x.cost.toLocaleString()}</T>
          </View>
        </View>
        <T w="bold" size={14.5} numberOfLines={2}>{x.label}</T>
        <T mute size={12} numberOfLines={2}>{againNote(x)}</T>
        <T size={12} w="semi" style={{ color: ok ? c.accent : c.mute }}>{block || (enough ? 'Ready to swap' : `${(x.cost - pts.pts).toLocaleString()} more points`)}</T>
      </Pressable>
    );
  };

  // a poster look: its real thumbnail, the tier's colour, and what it takes
  const LookTile = ({ x, t }) => {
    const got = have(x.id), lock = x.pro && !member, enough = pts.pts >= x.cost, part = Math.min(1, pts.pts / x.cost);
    const look = slotLooks(x.slot)[x.val] || {};
    const sw = lw - 18;
    return (
      <Pressable onPress={() => choose(x)} accessibilityRole="button" accessibilityLabel={`${look.label || x.label}, ${t.label}, ${x.cost} points${lock ? ', Pro' : ''}${got ? ', unlocked' : ''}`}
        style={({ pressed, hovered }) => ({ width: lw, padding: 8, gap: 6, borderRadius: 12, backgroundColor: pressed || hovered ? c.raise : c.panel, borderWidth: 1, borderColor: got ? c.up + '88' : enough && !lock ? t.color : c.line })}>
        <View>
          <Swatch slot={x.slot} id={x.val} width={sw} height={Math.round(sw * 0.708)} radius={9} color={t.color} />
          <View style={{ position: 'absolute', left: 6, top: 6, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999, backgroundColor: 'rgba(0,0,0,0.7)' }}>
            <T size={10} w="bold" style={{ color: t.color, letterSpacing: 0.8 }}>{(slotName[x.slot] || x.slot).toUpperCase()}</T>
          </View>
          {got ? <View style={{ position: 'absolute', right: 6, top: 6, width: 22, height: 22, borderRadius: 11, backgroundColor: c.up, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="checkmark" size={14} color="#0c0c0d" /></View>
            : lock ? <View style={{ position: 'absolute', right: 6, top: 6, flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999, backgroundColor: 'rgba(0,0,0,0.7)' }}>
                <Ionicons name="lock-closed" size={10} color={c.gold} /><T size={10.5} w="semi" style={{ color: c.gold }}>Pro</T></View> : null}
          {slotLooks(x.slot)[x.val]?.moving && x.val !== 'holo' ? <View style={{ position: 'absolute', right: 6, bottom: 6, flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 999, backgroundColor: 'rgba(0,0,0,0.7)' }}>
            <Ionicons name="play" size={9} color="#fff" /><T size={10} w="semi" style={{ color: '#fff' }}>Moves</T></View> : null}
        </View>
        <View style={{ paddingHorizontal: 4, gap: 4 }}>
          <T w="bold" size={14} numberOfLines={1}>{look.label || x.label}</T>
          {got ? <T size={12} w="semi" style={{ color: c.up }}>Yours</T> : <>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
              <Ionicons name="sparkles" size={12} color={t.color} />
              <T w="bold" size={14}>{x.cost.toLocaleString()}</T>
              {pts.bindV >= 1 ? <T size={10} w="medium" style={{ color: rarityOf(x).color, letterSpacing: 0.6 }}>{rarityOf(x).short}</T> : null}
              <T mute size={11.5} style={{ flex: 1, textAlign: 'right' }}>{lock ? 'Pro' : enough ? 'Ready' : `${(x.cost - pts.pts).toLocaleString()} to go`}</T>
            </View>
            <View style={{ height: 4, borderRadius: 2, backgroundColor: c.soft, overflow: 'hidden' }}>
              <View style={{ width: `${part * 100}%`, height: 4, backgroundColor: lock ? c.mute : t.color }} />
            </View>
          </>}
        </View>
      </Pressable>
    );
  };
  // one tier: its badge, how much of it you own, its bonus, and its looks
  const TierBlock = ({ t }) => {
    const list = items.filter(x => x.tier === t.id);
    if (!list.length) return null;
    const own = list.filter(x => have(x.id)).length, all = list.length, gotBonus = have(t.bonus.id), full = pts.looks;
    const left = list.filter(x => !have(x.id)).reduce((a, x) => a + x.cost, 0);
    return (
      <View style={{ gap: 10, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: t.color + '55', backgroundColor: c.panel }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ width: 44, height: 44, borderRadius: 22, borderWidth: 2, borderColor: t.color, alignItems: 'center', justifyContent: 'center', backgroundColor: t.color + '1f' }}>
            <T w="bold" size={t.n.length > 2 ? 13 : 15} style={{ color: t.color, fontFamily: Platform.OS === 'web' ? 'Georgia, serif' : undefined }}>{t.n}</T>
          </View>
          <View style={{ flex: 1, gap: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <T w="bold" size={18}>{t.label}</T>
              {t.pro ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999, backgroundColor: c.gold + '22' }}>
                <Ionicons name="sparkles" size={10} color={c.gold} /><T size={10.5} w="bold" style={{ color: c.gold }}>PRO</T></View> : null}
            </View>
            <T mute size={12.5}>{t.blurb}</T>
          </View>
          {full ? <T w="semi" size={13} style={{ color: own === all ? c.up : t.color }}>{`${own}/${all}`}</T> : null}
        </View>
        {full ? <View style={{ height: 6, borderRadius: 3, backgroundColor: c.soft, overflow: 'hidden' }}>
          <View style={{ width: `${(own / all) * 100}%`, height: 6, backgroundColor: own === all ? c.up : t.color }} />
        </View> : null}
        {full ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 8, borderRadius: 12, backgroundColor: c.soft }}>
          <Swatch slot={t.bonus.slot} id={t.bonus.val} width={70} height={50} radius={7} dim={!gotBonus} color={t.color} />
          <View style={{ flex: 1 }}>
            <T size={11} w="bold" style={{ color: t.color, letterSpacing: 0.8 }}>TIER BONUS · CAN’T BE BOUGHT</T>
            <T w="semi" size={14}>{t.bonus.label}</T>
            <T mute size={12}>{gotBonus ? 'Yours. Put it on in Customise on your poster.' : `Own all ${all} ${tierThings(t)} and it’s yours free${left ? ` (${left.toLocaleString()} points to go)` : ''}.`}</T>
          </View>
          <Ionicons name={gotBonus ? 'checkmark-circle' : 'gift-outline'} size={22} color={gotBonus ? c.up : t.color} />
        </View> : null}
        {t.pro && !member ? <Pressable onPress={() => router.push('/pro')} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 12, borderWidth: 1, borderColor: c.gold + '55' }}>
          <Ionicons name="lock-closed" size={16} color={c.gold} />
          <T size={13} style={{ flex: 1 }}>{`${tierThings(t)} are for Pro members, and they stay yours for good. Pro also earns ${timesMore(earnRates(s))} the points, so you get here sooner.`}</T>
          <T w="semi" size={13} style={{ color: c.gold }}>See Pro ›</T>
        </Pressable> : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap }}>{list.map(x => <LookTile key={x.id} x={x} t={t} />)}</View>
      </View>
    );
  };
  const again = items.filter(x => x.again);
  const binderLooks = items.filter(x => x.group === 'binder');
  const feat = pts.bindV >= 1 ? featured(mondayOf(dayKey()), items, pts.unlocks) : [];
  const bundles = pts.bindV >= 1 ? BUNDLES : [];
  const digital = items.filter(x => x.kind === 'digital' && !x.tier && !x.again && !x.group), proItems = items.filter(x => x.kind !== 'digital');
  // 30 Dec 2026: one shelf at a time. The page was over 40 tiles in a single scroll.
  const SHELVES = [['now', 'For you'], ['poster', 'Poster'], ...(binderLooks.length || bundles.length ? [['binder', 'Binder']] : []), ['store', 'Store rewards']];
  const [shelfAt, setShelf] = useState(params.shelf || 'now');       // checked below: the Binder shelf only exists once your points have loaded
  const shelf = SHELVES.some(x => x[0] === shelfAt) ? shelfAt : 'now';
  const within = items.filter(x => x.cost <= pts.pts && (x.kind === 'digital' || !opens) && !(x.once && have(x.id)) && !(x.pro && (x.kind === 'digital' ? !member : proLocked)) && !(x.again && againBlock(x))).length;
  const p = pick, pLock = p && p.pro && (p.kind === 'digital' ? !member : proLocked), pGot = p && p.once && have(p.id), pWait = p && p.kind !== 'digital' && opens;
  return (
    <ScrollView style={{ backgroundColor: c.bg }} scrollEventThrottle={32} onScroll={e => bar(e.nativeEvent.contentOffset.y)} contentContainerStyle={{ padding: 18, paddingTop: 8, paddingBottom: 60, gap: 16, width: '100%', maxWidth: 760, alignSelf: 'center' }}>
      {pts.mode === 'device' ? <View style={{ alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: c.soft }}>
        <T size={12} w="semi" style={{ color: c.accent }}>PREVIEW · points on this device only · nothing is sent</T>
      </View> : null}
      <View style={{ gap: 4 }}>
        <T head size={34} accessibilityRole="header">Points shop</T>
        <T mute size={14.5}>Swap the points you earn in Rewards. Points are earned, never bought.</T>
      </View>

      {/* balance */}
      <Panel>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <View style={{ width: 48, height: 48, borderRadius: 12, backgroundColor: c.accentDim, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="sparkles" size={24} color={c.accent} />
          </View>
          <View style={{ flex: 1 }}>
            <T w="bold" size={28}>{pts.pts.toLocaleString()}</T>
            <T mute size={12.5}>{`points · about A$${audOf(pts.pts, pts.ppa).toFixed(2)} in the shop${can && within ? ` · enough for ${within} thing${within === 1 ? '' : 's'} here` : ''}`}</T>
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
        {pts.mode === 'server' ? <ChestLine pts={pts} /> : null}
        <Button icon="gift-outline" onPress={() => router.navigate('/rewards')}>{pts.mode === 'signedout' ? 'Sign in to earn points' : 'Earn points'}</Button>
      </Panel>

      {/* the 30 days' notice stays on every shelf; its full terms are on the shelf it's about */}
      {!rules && shelf !== 'store' ? <Pressable onPress={() => setShelf('store')} accessibilityRole="button" style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, opacity: pressed ? 0.6 : 1 })}>
        <Ionicons name="megaphone-outline" size={17} color={c.gold} /><T size={13} style={{ flex: 1 }}>Store rewards change on 11 Jan 2027, and become Pro only. <T w="semi" size={13}>See what changes ›</T></T>
      </Pressable> : null}
      <ChipRow>{SHELVES.map(([v, l]) => <Chip key={v} on={shelf === v} onPress={() => setShelf(v)}>{l}</Chip>)}</ChipRow>
      {shelf === 'store' ? <>
      {/* the 30 days' notice for the new shop rules */}
      {!rules ? <View style={{ flexDirection: 'row', gap: 10, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: c.gold + '66', backgroundColor: c.panel }}>
        <Ionicons name="megaphone-outline" size={18} color={c.gold} />
        <View style={{ flex: 1, gap: 4 }}>
          <T w="semi" size={14}>Shop changes on 11 Jan 2027</T>
          <T mute size={12.5}>Store discounts, packs and singles become Pro rewards. Discounts will need a minimum order (A$40 for A$5 off), and items posted on their own will pay A$8.50 tracked postage. Until then the current rules apply, so swap now if you’d like to. Points prices moved to 750 = A$1 on 12 Dec, with every balance multiplied by 7.5.</T>
        </View>
      </View> : null}

      </> : null}

      {/* 15 Dec 2026: four looks you don't own yet, changing every Monday (a highlight: the prices are the usual ones) */}
      {shelf === 'now' && feat.length ? <>
        <View style={{ gap: 2, marginTop: 4 }}>
          <T w="bold" size={20}>Featured this week</T>
          <T mute size={12.5}>Four looks to try on. New ones every Monday.</T>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap }}>{feat.map(x => <SmallLook key={x.id} x={x} width={w} />)}</View>
      </> : null}

      {/* 15 Dec 2026: small things to spend on any week */}
      {shelf === 'now' && again.length ? <>
        <View style={{ gap: 2, marginTop: 4 }}>
          <T w="bold" size={20}>Use them now</T>
          <T mute size={12.5}>Small swaps you can make again and again. They work straight away.</T>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap }}>{again.map(x => <AgainTile key={x.id} x={x} />)}</View>
      </> : null}

      {/* poster looks, in tiers */}
      {shelf === 'poster' ? <>
      <View style={{ gap: 2, marginTop: 4 }}>
        <T w="bold" size={20}>Poster looks</T>
        <T mute size={12.5}>{pts.looks ? `Dress up your wanted poster, from East Blue to the New World${pts.lookLv >= 2 ? ', then give it Haki and a Devil Fruit' : ''}. Each look is yours for good, and every tier has a bonus look you can only get by finishing it. Tap any look to try it on.` : 'Frames and borders for your wanted poster. Each one once, and it’s yours for good.'}</T>
      </View>
      {TIERS.map(t => <TierBlock key={t.id} t={t} />)}
      </> : null}

      {/* binder looks: every part of a binder, tried on your own binder before you unlock it */}
      {shelf === 'binder' && binderLooks.length ? <>
        <View style={{ gap: 2, marginTop: 4 }}>
          <T w="bold" size={20}>Binder looks</T>
          <T mute size={12.5}>Cover materials, hardware, stitching, page backing, sleeves and crests. For everyone, and yours for good. Tap one to try it on your binder.</T>
        </View>
        {Object.keys(BINDER_SLOT_NAME).map(sl => {
          const list = binderLooks.filter(x => x.slot === sl);
          return list.length ? <View key={sl} style={{ gap: 8 }}>
            <T size={12} w="medium" mute caps>{BINDER_SLOT_NAME[sl]}</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap }}>{list.map(x => <SmallLook key={x.id} x={x} width={w} />)}</View>
          </View> : null;
        })}
      </> : null}

      {shelf === 'binder' && bundles.length ? <>
        <View style={{ gap: 2, marginTop: 4 }}>
          <T w="bold" size={20}>Bundles</T>
          <T mute size={12.5}>{`A matching poster and binder set, ${BUNDLE_PCT}% off the looks you don’t own yet.`}</T>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap }}>{bundles.map(b => <BundleTile key={b.id} b={b} />)}</View>
      </> : null}

      {/* handy unlocks */}
      {shelf === 'now' ? <>
      <View style={{ gap: 2, marginTop: 4 }}>
        <T w="bold" size={18}>Handy unlocks</T>
        <T mute size={12.5}>For everyone, straight away. Each one once.</T>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap }}>{digital.map(x => <Tile key={x.id} x={x} />)}</View>
      </> : null}

      {/* pro rewards */}
      {shelf === 'store' ? <>
      <View style={{ gap: 2, marginTop: 4 }}>
        <T w="bold" size={18}>Store rewards</T>
        <T mute size={12.5}>{proLocked ? 'Store discounts, packs and singles are for Pro members. Have a look: Pro opens them.' : rules ? 'Store discounts, packs and singles.' : 'Store discounts, packs and singles. Pro members only from 11 Jan 2027.'}</T>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap }}>{proItems.map(x => <Tile key={x.id} x={x} />)}</View>
      <T mute size={12}>{`Fixed prices: ${(pts.ppa || 750).toLocaleString()} points = A$1 of value (set ${PRICES_SET}). Price changes get 30 days’ notice.`}</T>
      </> : null}

      {pts.swaps && pts.swaps.length ? <Panel title="Your swaps">
        {pts.swaps.map(x => (
          <View key={x.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <T size={13.5}>{x.label}</T>
              <T mute size={12}>{`${x.cost.toLocaleString()} points · ${x.status === 'requested' ? 'waiting to be sent' : x.status === 'sent' && (SHOP.find(y => y.id === x.item)?.kind === 'digital' || BUNDLES.some(y => y.id === x.item)) ? 'unlocked' : x.status}`}</T>
              {x.terms && x.status !== 'cancelled' && SHOP.find(y => y.id === x.item)?.kind !== 'digital' && !BUNDLES.some(y => y.id === x.item) ? <T mute size={12}>{x.terms}</T> : null}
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

      <Pressable onPress={() => setShowHow(!showHow)} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 }}>
        <Ionicons name={showHow ? 'chevron-down' : 'chevron-forward'} size={16} color={c.mute} /><T w="semi" size={14} mute>How points work</T>
      </Pressable>
      {showHow ? <Panel>
        <T size={13.5} mute>Earn points with the daily check-in, streak bonuses, milestones and weekly bounties in Rewards. Every reward is fixed: nothing is left to chance. Points can’t be bought, sold or moved to another account, and have no cash value. Pro members earn more points than free accounts (see Rewards).</T>
        <T size={13.5} mute>{pts.lookLv >= 2 ? 'Poster looks come in tiers. East Blue, Grand Line and Haki are for everyone; New World looks and Devil Fruits are for Pro members, and once unlocked they stay yours even if Pro ends. A poster wears one Devil Fruit (round its edge) and one Haki (round its card) at a time.' : 'Poster looks come in three tiers. East Blue and Grand Line are for everyone; New World looks are for Pro members, and once unlocked they stay yours even if Pro ends.'} {`Own every look in a tier and its bonus look unlocks free. Unlocks are for everyone, straight away, once each.${pts.bindV >= 1 ? ' Binder looks are for everyone too; a look’s tag (Common, Rare, Super Rare, Secret) only says how much it costs. A bundle takes 20% off the looks in it that you don’t own yet.' : ''}${pts.econV >= 1 ? ' Swaps under “Use them now” (extra scans, a price alert, 24 hours of Pro, a streak repair) can be made again and again.' : ''} Store discounts, packs and singles are for Pro members and open once your account is 30 days old. A store discount comes off one store order of at least the amount shown (before postage), one points discount per order. Packs and singles come with a paid store order (a single pack: an order over A$50), or are posted on their own for A$8.50 tracked postage within Australia; packs posted alone come as a 3-pack. The booster box posts free. On 12 Dec 2026 the shop moved to 750 points = A$1 and every balance held then was multiplied by 7.5. Full rules are in the Terms of use.`}</T>
      </Panel> : null}

      <Sheet open={!!p} onClose={() => setPick(null)} title={p ? p.label : ''}>
        {p ? <View style={{ gap: 12 }}>
          {p.group === 'binder' ? <BinderTry item={p} /> : null}
          {p.group === 'binder' ? <View style={{ flexDirection: 'row' }}><RarityTag x={p} /></View> : null}
          {p.slot && !p.group ? <View style={{ alignItems: 'center', gap: 6 }}>
            {PosterNative ? <View style={{ width: '100%', maxWidth: 300 }}>
              <PosterNative data={tryOn.data} urls={tryOn.urls} moving label={`Your poster with ${p.label}`} />
            </View> : Platform.OS === 'web' ? <View style={{ width: '100%', maxWidth: 300 }}>
              <PosterCanvas data={tryOn.data} urls={tryOn.urls} label={`Your poster with ${p.label}`} style={{ borderRadius: 12 }} />
            </View> : <Swatch slot={p.slot} id={p.val} width={260} height={184} radius={12} />}
            <T mute size={12}>{have(p.id) ? 'On your poster' : `Try it on: your poster with ${slotLooks(p.slot)[p.val]?.label || p.label}${slotLooks(p.slot)[p.val]?.moving && p.val !== 'holo' ? ' (it moves on screen)' : ''}`}</T>
          </View> : null}
          {p.tier ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: tierOf(p.tier).color }} />
            <T size={12.5} w="semi" style={{ color: tierOf(p.tier).color }}>{`${tierOf(p.tier).label} · ${slotName[p.slot] || ''}`}</T>
          </View> : null}
          {justGot === p.id ? <>
            <T size={15}>{`Unlocked. ${slotLooks(p.slot)[p.val]?.label || p.label} is yours for good.`}</T>
            {p.group === 'binder' ? <Button icon="book-outline" onPress={() => wearBinder(p)}>{bs.binders[0] ? `Put it on “${bs.binders[0].name}”` : 'Make a binder'}</Button>
              : <Button icon="brush-outline" onPress={() => wear(p)}>Put it on my poster</Button>}
            <Button ghost onPress={() => { setPick(null); setJustGot(null); }}>Keep shopping</Button>
          </> : <>
          <T size={15}>{p.kind === 'digital' ? `Costs ${p.cost.toLocaleString()} points. You have ${pts.pts.toLocaleString()}.`
            : `Costs ${p.cost.toLocaleString()} points (about A$${p.aud.toFixed(2)} of value). You have ${pts.pts.toLocaleString()}.`}</T>
          <T mute size={13.5}>{p.id === 'pass7' ? 'Every Pro feature for 7 days from the moment you swap. Once per account, and not while you already have Pro.'
            : p.id === 'pass1' ? 'Every Pro feature for 24 hours from the moment you swap: unlimited scans, bulk scanning, full price history and the rest. Not while you already have Pro. It doesn’t renew and never charges you.'
            : p.id === 'scans10' ? 'Ten more camera scans on top of your free ones. They last until the month resets, and you can add more whenever you like.'
            : p.id === 'alert1' ? `One more price alert, kept for good. You can buy up to ${p.max} (you have ${pts.alertsExtra}).`
            : p.id === 'repair' ? 'Fills in the most recent day you missed (yesterday or the day before) so your streak carries on towards its next bonus. The repaired day pays no points. Your one free cover a month is always used first, and you can repair twice a month.'
            : p.id === 'pass30' ? 'Every Pro feature for 30 days from the moment you swap. Not while you already have Pro (a trial counts); swap again once it has run out. It doesn’t renew by itself and never charges you.'
            : shopTerms(p, opt, rules)}</T>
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
            : isPass(p) && plan.live && plan.member ? <Button ghost disabled icon="checkmark-circle">You have Pro right now</Button>
            : p.again && againBlock(p) ? <Button ghost disabled>{againBlock(p)}</Button>
            : pLock ? <>
                <T size={13.5}>{`${p.kind === 'digital' ? `${tierThings(tierOf(p.tier))} are for Pro members, and stay yours for good even if Pro ends.` : 'This one is for Pro members.'} Pro also earns ${timesMore(earnRates(s))} the points on every check-in, streak and bounty.`}</T>
                <Button icon="sparkles" onPress={() => { setPick(null); router.push('/pro'); }}>See Pro</Button>
              </>
            : pWait ? <Button ghost disabled>{`Swaps open on ${niceDay(opens)}`}</Button>
            : pts.pts >= p.cost ? <Button icon="swap-horizontal" disabled={busy} onPress={() => redeem(p)}>{p.kind === 'digital' && !p.again ? `Unlock for ${p.cost.toLocaleString()} points` : `Swap ${p.cost.toLocaleString()} points`}</Button>
            : <Button ghost disabled>{`${(p.cost - pts.pts).toLocaleString()} more points needed`}</Button>}
          {pGot && p.slot && !p.group ? <Button ghost icon="brush-outline" onPress={() => wear(p)}>Put it on my poster</Button> : null}
          {pGot && p.group === 'binder' && bs.binders[0] ? <Button ghost icon="book-outline" onPress={() => wearBinder(p)}>{`Put it on “${bs.binders[0].name}”`}</Button> : null}
          </>}
        </View> : null}
      </Sheet>

      <Sheet open={!!bun} onClose={() => setBun(null)} title={bun ? bun.label : ''}>
        {bun ? (() => {
          const bp = bundlePrice(bun, SHOP, pts.unlocks);
          return <View style={{ gap: 12 }}>
            <T mute size={13}>{bun.sub}</T>
            {bun.items.map(id => { const x = SHOP.find(i => i.id === id); if (!x) return null; const got = have(id); return (
              <View key={id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <LookArt x={x} size={40} />
                <T size={13} style={{ flex: 1 }} numberOfLines={1}>{x.label}</T>
                {got ? <T size={12} w="semi" style={{ color: c.up }}>Yours</T> : <T size={13} mute>{x.cost.toLocaleString()}</T>}
              </View>); })}
            {bp.done ? <Button ghost disabled icon="checkmark-circle">You have every look in this set</Button> : <>
              <T size={15}>{`${bp.full.toLocaleString()} points of looks for ${bp.price.toLocaleString()} (you save ${bp.save.toLocaleString()}). You have ${pts.pts.toLocaleString()}.`}</T>
              {!can ? <Button ghost onPress={() => { setBun(null); router.push({ pathname: '/account', params: { back: '1' } }); }}>Sign in to swap</Button>
                : pts.pts >= bp.price ? <Button icon="swap-horizontal" disabled={busy} onPress={() => buyBundle(bun)}>{`Unlock the set for ${bp.price.toLocaleString()} points`}</Button>
                : <Button ghost disabled>{`${(bp.price - pts.pts).toLocaleString()} more points needed`}</Button>}
            </>}
          </View>;
        })() : null}
      </Sheet>
    </ScrollView>
  );
}

// Earn settings (29 Nov 2026, owner only): affiliate IDs, the store's tagline, Pro price and payment links,
// gifting Pro, and the last 30 days of clicks, sales and members. Saved in app_settings (public values only).
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { supabase, useData } from '../src/data';
import { useTheme } from '../src/theme';
import { Button, Chip, Empty, Field, Note, Panel, Stat, T } from '../src/ui';
import { Screen, Title } from '../src/screen';
import { EARN_FREE, EARN_PRO, FREE_ALERTS, earnRates, loadSettings, timesMore, usePlan, useSettings } from '../src/earn';
import { listingPrice } from '../src/buy';
import { toast } from '../src/toast';
import { scanFree } from '../src/scans';

const str = v => (v == null ? '' : typeof v === 'string' ? v : String(v));
const nice = (e, k) => (/Unknown setting/.test(e?.message || '') ? `Needs one database step first: run supabase/${/^(scan_free|pro_link_year|pro_price_year)$/.test(k || '') ? '2026-11-30-pro-tiers.sql' : '2026-11-29-earn-rates.sql'}`
  : /owner_set_setting|schema cache|function public\./i.test(e?.message || '') ? 'Needs one database step first: run supabase/2026-11-29-earn.sql' : e?.message || String(e));

// a Field stacked in a column (not side by side in a row) should only be as tall as its box
const COL = { flexBasis: 'auto', flexGrow: 0 };

export default function Earn() {
  const d = useData(), c = useTheme(), s = useSettings(), plan = usePlan(d.session);
  const [f, setF] = useState({});
  const [stats, setStats] = useState(null), [members, setMembers] = useState([]), [gift, setGift] = useState({ email: '', days: '30' });
  useEffect(() => { setF({ ebay_campid: str(s.ebay_campid), tcg_link: str(s.tcg_link), store_note: str(s.store_note), pro_price: str(s.pro_price), pro_link: str(s.pro_link), pro_portal: str(s.pro_portal), earn_free: str(s.earn_free), earn_pro: str(s.earn_pro),
    pro_price_year: str(s.pro_price_year), pro_link_year: str(s.pro_link_year), scan_free: str(s.scan_free) }); },
    [s.ebay_campid, s.tcg_link, s.store_note, s.pro_price, s.pro_link, s.pro_portal, s.earn_free, s.earn_pro, s.pro_price_year, s.pro_link_year, s.scan_free]);
  const load = () => {
    supabase.rpc('owner_earn_stats').then(r => setStats(r.error ? { error: nice(r.error) } : r.data), () => {});
    supabase.rpc('owner_members').then(r => !r.error && setMembers(r.data || []), () => {});
  };
  useFocusEffect(useCallback(() => { if (d.session) { load(); loadSettings(true); } }, [d.session]));
  // accounts whose email looks like what's typed, so you can tap the right one (supabase/2026-12-06-find-accounts.sql)
  const [found, setFound] = useState(null);
  useEffect(() => {
    const q = gift.email.trim();
    if (!d.session || q.split('@')[0].length < 3) { setFound(null); return; }
    const t = setTimeout(() => supabase.rpc('owner_find_accounts', { q }).then(r => setFound(r.error ? { error: /owner_find_accounts|schema cache/i.test(r.error.message) ? 'To search accounts as you type, run supabase/2026-12-06-find-accounts.sql once.' : nice(r.error) } : { list: r.data || [] }), () => {}), 350);
    return () => clearTimeout(t);
  }, [gift.email, d.session]);
  const exact = found?.list?.some(a => a.email.toLowerCase() === gift.email.trim().toLowerCase());
  const day = t => (t ? new Date(t).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' }) : 'never');
  if (!d.session) return <Screen><Empty>Sign in with the owner account.</Empty></Screen>;
  if (plan.owner === false) return <Screen><Note tone="warn" title="Only the owner can see this" /></Screen>;
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));
  const save = async (keys, ok) => {
    try {
      for (const k of keys) {
        const v = f[k].trim();
        if (v === str(s[k])) continue;
        const num = k === 'earn_free' || k === 'earn_pro' || k === 'scan_free';
        if (num && k !== 'scan_free' && v && !(/^\d+$/.test(v) && +v >= 10 && +v <= 1000)) throw new Error('Points rates are a whole percent from 10 to 1000');
        if (k === 'scan_free' && v && !(/^\d+$/.test(v) && +v <= 1000)) throw new Error('Free scans: a whole number from 0 to 1000');
        const r = await supabase.rpc('owner_set_setting', { k, v: v ? (num ? Number(v) : v) : null });
        if (r.error) { r.error.k = k; throw r.error; }
      }
      await loadSettings(true); toast(ok);
    } catch (e) { toast(nice(e, e?.k)); }
  };
  const proSwitch = async on => {
    const r = await supabase.rpc('owner_set_setting', { k: 'pro_live', v: on });
    if (r.error) toast(nice(r.error)); else { await loadSettings(true); plan.reload(); toast(on ? 'Pro is on' : 'Pro is off: everyone has every feature'); }
  };
  const giftPro = async () => {
    const r = await supabase.rpc('owner_gift_pro', { email: gift.email.trim(), days: parseInt(gift.days, 10) || 0 });
    if (r.error) toast(nice(r.error)); else { toast(r.data?.until ? `Pro gifted until ${new Date(r.data.until).toLocaleDateString('en-AU')}` : 'Gift removed'); setGift({ email: '', days: '30' }); load(); }
  };
  const ck = stats?.clicks || {};

  return (
    <Screen max={760}>
      <Title sub="Only you see this page. Everything here is public on purpose (IDs and links), so never paste a secret key.">Earn settings</Title>
      {stats?.error ? <Note tone="warn" title="Database step needed">{stats.error}</Note> : null}

      {stats && !stats.error ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 6 }}>
        <Stat label="Buy-link clicks, 30 days" value={String((ck.buy_ebay || 0) + (ck.buy_tcg || 0))} />
        <Stat label="Store sales, 30 days" value={`${stats.sold30} · ${listingPrice(stats.sold30_value || 0)}`} />
        <Stat label="New buy requests" value={String(stats.requests_new)} tone={stats.requests_new ? c.accent : null} />
        {stats.paid_to_send ? <Stat label="Paid, to post" value={String(stats.paid_to_send)} tone={c.accent} /> : null}
        <Stat label="Pro members" value={`${stats.members}${stats.paying !== stats.members ? ` (${stats.paying} paying)` : ''}`} />
      </View> : null}
      {stats && !stats.error ? <T mute size={12} style={{ marginTop: 6 }}>{`Store views ${ck.store || 0} · listing views ${ck.listing || 0} · requests ${ck.store_ask || 0} · Buy now taps ${ck.store_pay || 0} · Pro page ${ck.pro || 0} · Start Pro taps ${ck.pro_start || 0}. Signed-in people only.`}</T> : null}

      <Panel title="1 · Buy links" style={{ marginTop: 16 }}>
        <T mute size={13}>Every card page gets “Buy this card” with TCGplayer and eBay. Fill these in and those links (and eBay sold searches, last-sold listings and deal alerts) earn you a commission.</T>
        <Field style={COL} label="eBay Partner Network campaign ID (10 digits)" value={f.ebay_campid || ''} onChangeText={x => set('ebay_campid', x)} keyboardType="number-pad" placeholder="5339xxxxxx" />
        <T mute size={12}>Sign up free at partnernetwork.ebay.com → Campaigns → copy the Campaign ID. Also add it as the EBAY_CAMPAIGN_ID secret on GitHub so deal-alert links earn too.</T>
        <Field style={COL} label="TCGplayer affiliate link, with {url} where the page goes" value={f.tcg_link || ''} onChangeText={x => set('tcg_link', x)} autoCapitalize="none"
          placeholder="https://tcgplayer.pxf.io/c/1234567/1830156/21018?u={url}" />
        <T mute size={12}>Apply at TCGplayer’s affiliate programme (run through Impact). In Impact make a tracking link, then replace the address part after u= with {'{url}'}.</T>
        <Button onPress={() => save(['ebay_campid', 'tcg_link'], 'Buy links saved')}>Save buy links</Button>
      </Panel>

      <Panel title="2 · Your store" style={{ marginTop: 14 }}>
        <T mute size={13}>List cards from any collection item (“Sell this in your store”) or from the Store manager. Live listings show on Home, on matching card pages, and in Our store.</T>
        <Field style={COL} label="Store tagline" value={f.store_note || ''} onChangeText={x => set('store_note', x)} multiline
          placeholder="Cards and sealed from our own collection, shipped tracked from Melbourne. Pickup in the east." />
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          <Button onPress={() => save(['store_note'], 'Saved')} style={{ flexGrow: 1 }}>Save</Button>
          <Button ghost onPress={() => router.push('/selling')} style={{ flexGrow: 1 }}>Store manager</Button>
        </View>
      </Panel>

      <Panel title="3 · Pro membership" style={{ marginTop: 14 }}>
        <T mute size={13}>{s.pro_live ? `Pro is ON. Free accounts get ${scanFree(s)} scans a month, no Stack (bulk scanning), 3 months of price history, no collection export or advanced filters, restocks 10 minutes late, no eBay deal alerts and ${FREE_ALERTS} price alert${FREE_ALERTS === 1 ? '' : 's'}.` : 'Pro is OFF: everyone has every feature, nobody sees a price. Fill in the payment links, then switch it on.'}</T>
        <Field style={COL} label="Monthly price as shown" value={f.pro_price || ''} onChangeText={x => set('pro_price', x)} placeholder="A$7.99 a month" />
        <Field style={COL} label="Stripe payment link (monthly subscription)" value={f.pro_link || ''} onChangeText={x => set('pro_link', x)} autoCapitalize="none" placeholder="https://buy.stripe.com/…" />
        <Field style={COL} label="Yearly price as shown (optional)" value={f.pro_price_year || ''} onChangeText={x => set('pro_price_year', x)} placeholder="A$59.99 a year" />
        <Field style={COL} label="Stripe payment link (yearly subscription, optional)" value={f.pro_link_year || ''} onChangeText={x => set('pro_link_year', x)} autoCapitalize="none" placeholder="https://buy.stripe.com/…" />
        <Field style={COL} label="Stripe customer portal link (manage or cancel)" value={f.pro_portal || ''} onChangeText={x => set('pro_portal', x)} autoCapitalize="none" placeholder="https://billing.stripe.com/p/login/…" />
        <Field style={COL} label="Free scans a month (empty = 30)" value={f.scan_free || ''} onChangeText={x => set('scan_free', x)} keyboardType="number-pad" placeholder="30" />
        <Button onPress={() => save(['pro_price', 'pro_link', 'pro_price_year', 'pro_link_year', 'pro_portal', 'scan_free'], 'Pro details saved')}>Save Pro details</Button>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <T w="semi" style={{ flex: 1 }}>Pro is {s.pro_live ? 'on' : 'off'}</T>
          <Chip on={!!s.pro_live} onPress={() => proSwitch(true)}>On</Chip>
          <Chip on={!s.pro_live} onPress={() => proSwitch(false)}>Off</Chip>
        </View>
        <T mute size={12}>Payments are matched to accounts by the “Stripe sync” job on GitHub every 10 minutes. It needs the STRIPE_SECRET_KEY secret (a restricted key, read-only on Checkout Sessions, Subscriptions and Customers).</T>
      </Panel>

      <Panel title="Points rates" style={{ marginTop: 14 }}>
        <T mute size={13}>{`How much of every check-in, streak bonus, milestone and weekly bounty each plan earns. Only while Pro is on; with Pro off everyone earns 100%. Now: Pro ${earnRates(s).pro}%, free ${earnRates(s).free}% (Pro earns ${timesMore(earnRates(s))}). Bounty and ranks always count the full amount. Points already earned never change.`}</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          <Field label="Free accounts, %" value={f.earn_free || ''} onChangeText={x => set('earn_free', x)} keyboardType="number-pad" placeholder={String(EARN_FREE)} style={{ flexBasis: 140 }} />
          <Field label="Pro members, %" value={f.earn_pro || ''} onChangeText={x => set('earn_pro', x)} keyboardType="number-pad" placeholder={String(EARN_PRO)} style={{ flexBasis: 140 }} />
        </View>
        <T mute size={12}>Leave empty for the defaults. The cost of each rate is on Rewards › What this would cost you. Tell people before you lower a rate (the Rewards terms promise 30 days’ notice).</T>
        <Button onPress={() => save(['earn_free', 'earn_pro'], 'Points rates saved')}>Save points rates</Button>
      </Panel>

      <Panel title="Gift Pro" style={{ marginTop: 14 }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          <Field label="Their account email" value={gift.email} onChangeText={x => setGift(g => ({ ...g, email: x }))} autoCapitalize="none" keyboardType="email-address" />
          <Field label="Days (0 takes it away)" value={gift.days} onChangeText={x => setGift(g => ({ ...g, days: x }))} keyboardType="number-pad" style={{ flexBasis: 100 }} />
        </View>
        {found?.list && !exact ? <View style={{ gap: 2 }}>
          <T mute size={12.5}>{found.list.length ? 'Accounts like that (tap one):' : 'No account looks like that. Ask them which email they signed up with.'}</T>
          {found.list.map(a => (
            <Pressable key={a.email} onPress={() => setGift(g => ({ ...g, email: a.email }))} accessibilityRole="button" accessibilityLabel={`Use ${a.email}`}
              style={({ pressed }) => ({ paddingVertical: 8, paddingHorizontal: 10, borderRadius: 8, backgroundColor: pressed ? c.raise : c.soft })}>
              <T w="semi" size={14}>{a.email}</T>
              <T mute size={12}>{`joined ${day(a.joined)} · last in ${day(a.last_in)}${a.confirmed ? '' : ' · email not confirmed'}${a.member ? ' · has Pro' : ''}`}</T>
            </Pressable>))}
        </View> : null}
        {found?.error ? <T mute size={12.5}>{found.error}</T> : null}
        <Button ghost onPress={giftPro}>Gift Pro</Button>
        {members.length ? <View style={{ gap: 4 }}>{members.map(m => (
          <T key={m.email + m.until} size={13} mute={!m.active}>{`${m.email} · ${m.source === 'gift' ? 'gift' : m.status || 'paid'} · ${m.active ? 'until' : 'ended'} ${new Date(m.until).toLocaleDateString('en-AU')}`}</T>))}</View> : null}
      </Panel>
    </Screen>
  );
}

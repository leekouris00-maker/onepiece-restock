// Pro membership (29 Nov 2026): what it adds, the price, and Start / Manage. Paid through a Stripe payment link;
// stripe_sync.py on GitHub matches the payment to your account (it runs every 10 minutes; GitHub can start it a few minutes late).
import React, { useCallback, useEffect, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { track, useData, useTrack } from '../src/data';
import { useTheme } from '../src/theme';
import { Button, Note, Panel, T } from '../src/ui';
import { Screen, Title } from '../src/screen';
import { RESTOCKS_LIVE } from '../src/soon';
import { PRO_PERKS, earnRates, leftWords, loadPlan, loadSettings, proCheckout, timesMore, usePlan, useSettings } from '../src/earn';
import { ProTag } from '../src/buy';
import { scanFree } from '../src/scans';
import { siteBase } from '../src/ocr';

// why someone was sent here (a locked feature)
const WHY = {
  scans: 'Unlimited scanning is part of Pro',
  stack: 'Stack, scanning a pile of cards in a row, is part of Pro',
  history: 'The full price history is part of Pro',
  export: 'Exporting your collection is part of Pro',
  filters: 'Advanced filters are part of Pro',
  pick: 'The full deals board is part of Pro',
  check: 'Checking a deal is part of Pro',
  signals: 'Market signals on card pages are part of Pro',
  report: 'The full weekly report is part of Pro',
  binders: 'Unlimited binders are part of Pro',
  verified: 'Pro members pay less on every verified trade',
  consign: 'Pro members keep more when we sell their cards: 10% commission, not 15%',
  bindergrid: '4-pocket (slab) and 12-pocket (playset) pages are part of Pro',
  binderstats: 'Binder gain, weekly moves and page totals are part of Pro',
  binderpages: 'Page dividers and moving whole pages are part of Pro',
  bindertags: 'Trade and sale ribbons are part of Pro',
  binderpic: 'Binder pictures are part of Pro',
  binderprint: 'Printable placeholders for missing cards are part of Pro',
};
// features a perk can wait on (PRO_PERKS 4th field); off = not given yet, listed under "Coming to Pro"
const READY = { restocks: RESTOCKS_LIVE };
const ready = p => !p[3] || !!READY[p[3]];
// "A$59.99 a year" vs "A$7.99 a month" -> 37 (% saved), else null
const dollars = t => { const m = String(t || '').replace(/,/g, '').match(/(\d+(?:\.\d+)?)/); return m ? Number(m[1]) : null; };
const saving = (month, year) => { const a = dollars(month), b = dollars(year); return a && b && b < a * 12 ? Math.round((1 - b / (a * 12)) * 100) : null; };

// Pro perks by group (icons from PRO_PERKS); a perk in no group lands in the last one
const GROUPS_BASE = [
  ['Scanning and your collection', ['scan-outline', 'layers-outline', 'images-outline', 'funnel-outline', 'download-outline', 'document-text-outline']],
  ['Binders', ['book-outline', 'grid-outline', 'stats-chart-outline', 'ribbon-outline', 'image-outline', 'albums-outline', 'print-outline']],
  ['Prices and deals', ['trending-up-outline', 'analytics-outline', 'trophy-outline', 'podium-outline', 'shield-checkmark-outline', 'flame-outline', 'pricetag-outline', 'pricetags-outline']],
  [RESTOCKS_LIVE ? 'Points, alerts and restocks' : 'Points and alerts', ['sparkles-outline', 'pulse-outline', 'notifications-outline', 'flash-outline']],
];
const KNOWN = GROUPS_BASE.flatMap(g => g[1]);
const GROUPS = GROUPS_BASE.map((g, i) => (i === GROUPS_BASE.length - 1 ? [g[0], [...g[1], ...PRO_PERKS.map(p => p[0]).filter(x => !KNOWN.includes(x))]] : g));

const day = t => new Date(t).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' });

function Perk({ p: [icon, title, sub], c, dim }) {
  return (
    <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center', opacity: dim ? 0.6 : 1 }}>
      <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: c.accentDim, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={20} color={c.accent} />
      </View>
      <View style={{ flex: 1 }}>
        <T w="semi" size={15}>{title}</T>
        <T mute size={12.5}>{sub}</T>
        {dim ? <T size={10.5} w="bold" style={{ color: c.gold, marginTop: 3, letterSpacing: 0.6 }}>COMING SOON</T> : null}
      </View>
    </View>
  );
}

export default function Pro() {
  const d = useData(), c = useTheme(), plan = usePlan(d.session), s = useSettings(), rates = earnRates(s);
  const { why } = useLocalSearchParams();
  // 26 Dec 2026: until the switches (and a signed-in person's plan) have arrived, say so. The page used to read "not
  // here yet" as "Pro is off" and told every first-time visitor that Pro was coming soon and everything was free, and
  // could show a member the Start buttons.
  const uid = d.session?.user?.id || null;
  const [asked, setAsked] = useState(null), [again, setAgain] = useState(0);   // asked: whose answers are in
  useEffect(() => { let on = true; const done = () => on && setAsked(uid || 'out');
    Promise.all([loadSettings(again > 0), loadPlan(uid, again > 0)]).then(done, done); return () => { on = false; }; }, [uid, again]);
  const known = !d.configured || Object.keys(s).length > 0, answered = d.authReady && asked === (uid || 'out');
  const failed = answered && (!known || (!!uid && !plan.ready));
  const waiting = !answered && (!known || (d.configured && !d.authReady) || (!!uid && !plan.ready));
  const settled = !failed && !waiting;
  const perks = PRO_PERKS.map(p => (p[0] === 'sparkles-outline' ? [p[0], known ? `${timesMore(rates)} the points` : 'More points', !known ? 'You earn more on check-ins, streaks, milestones and weekly bounties than free accounts.' : `You earn ${rates.pro}% on check-ins, streaks, milestones and weekly bounties. Free accounts earn ${rates.free}%.`, p[3]]
    : p[0] === 'scan-outline' ? [p[0], p[1], `Free accounts get ${scanFree(s)} scans a month. Typing a card number is always free.`, p[3]] : p));
  const now = perks.filter(ready), later = perks.filter(p => !ready(p));
  const year = s.pro_link_year ? { link: s.pro_link_year, price: s.pro_price_year || null } : null;
  const off = year ? saving(plan.price, year.price) : null;
  useTrack('pro');
  useFocusEffect(useCallback(() => { plan.reload(); }, [d.session?.user?.id]));
  const start = (link = plan.link) => {
    if (!d.session) { router.push({ pathname: '/account', params: { back: '1' } }); return; }
    track('pro_start');
    Linking.openURL(proCheckout(link, d.session));
  };
  // Yearly leads only when it really is cheaper than 12 months of monthly; otherwise monthly leads
  const yearFirst = !!(year && off);
  const perMonth = year && dollars(year.price) ? `A$${(dollars(year.price) / 12).toFixed(2)} a month` : null;
  const canBuy = settled && plan.live && (!plan.member || plan.trial);
  const buy = canBuy ? <View style={{ gap: 10 }}>
    {year && d.session ? (yearFirst ? <>
        <Button onPress={() => start(year.link)}>{`Yearly${year.price ? ' · ' + year.price : ''}${off ? ` · save ${off}%` : ''}`}</Button>
        {perMonth ? <T mute size={12.5} style={{ textAlign: 'center', marginTop: -4 }}>{`Works out at ${perMonth}`}</T> : null}
        <Button ghost onPress={() => start()}>{`Monthly${plan.price ? ' · ' + plan.price : ''}`}</Button>
      </> : <>
        <Button onPress={() => start()}>{`Monthly${plan.price ? ' · ' + plan.price : ''}`}</Button>
        <Button ghost onPress={() => start(year.link)}>{`Yearly${year.price ? ' · ' + year.price : ''}`}</Button>
      </>)
      : <Button onPress={() => start()}>{d.session ? `Start Pro${plan.price ? ' · ' + plan.price : ''}` : 'Sign in to start Pro'}</Button>}
    <T mute size={12.5} style={{ textAlign: 'center' }}>Paid securely with Stripe. Cancel any time.</T>
  </View> : null;
  return (
    <Screen max={720}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}><Title>OneMate</Title><ProTag /></View>
      <T mute size={14.5} style={{ marginBottom: 14 }}>For collectors and sellers: scan without limits, see every price, and catch eBay deals first. Prices, your collection, binders and trading stay free.</T>
      {why && WHY[why] && plan.live && (!plan.member || plan.trial) ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 14, backgroundColor: c.accentDim, marginBottom: 4 }}>
        <Ionicons name="lock-open-outline" size={18} color={c.accent} /><T w="semi" size={14} style={{ flex: 1 }}>{WHY[why]}</T></View> : null}
      {waiting ? <View style={{ minHeight: 78, alignItems: 'center', justifyContent: 'center' }}><T mute size={13.5}>Loading plans…</T></View> : null}
      {failed ? <Note tone="info" title="Couldn’t load the plans" action="Try again" onAction={() => { setAsked(null); setAgain(n => n + 1); }}>Check your connection. What Pro includes is listed below.</Note> : null}
      {settled && !plan.live ? <Note tone="info" title={plan.owner ? 'Pro is switched off' : 'Pro is coming soon'} action={plan.owner ? 'Set it up' : null} onAction={() => router.push('/earn')}>
        {plan.owner ? 'Everyone has every feature until you switch Pro on in Earn settings.' : 'For now everyone gets every feature free.'}</Note> : null}
      {plan.live && plan.trial ? <Panel>
          <T w="bold" size={18} style={{ color: c.accent }}>{`Your free Pro trial · ${leftWords(plan.trialLeft)}`}</T>
          <T mute size={13.5}>{`Everything below is yours until ${day(plan.until)}. Then your account goes back to free on its own: no card, nothing to cancel. To keep Pro, pick a plan.`}</T>
        </Panel> : null}
      {plan.live && plan.member && !plan.trial ? <Panel>
          <T w="bold" size={18} style={{ color: c.accent }}>{plan.owner && !plan.source ? 'You have Pro (owner)' : 'You have Pro'}</T>
          {plan.until && plan.source ? <T mute size={13.5}>{plan.source === 'gift' ? `Gift, until ${day(plan.until)}` : plan.status === 'canceled' ? `Cancelled: Pro until ${day(plan.until)}` : `Renews ${day(plan.until)}`}</T> : null}
          {plan.portal && plan.source === 'stripe' ? <Button ghost onPress={() => Linking.openURL(plan.portal)}>Manage or cancel</Button> : null}
        </Panel> : null}
      {/* the plans first, so the price isn't hidden under the list (and again at the end) */}
      {buy}
      {/* what Pro gives today, in three groups, so a phone reader can skim to what they care about */}
      <T w="bold" size={13} mute style={{ marginTop: 18, letterSpacing: 0.6 }}>{plan.member ? 'WHAT YOUR PRO INCLUDES' : 'WHAT YOU GET WITH PRO TODAY'}</T>
      {GROUPS.map(([name, icons]) => {
        const list = now.filter(p => icons.includes(p[0]));
        return list.length ? <Panel key={name} title={name} style={{ marginTop: 10, gap: 16 }}>{list.map(p => <Perk key={p[1]} p={p} c={c} />)}</Panel> : null;
      })}
      {/* built but switched off (src/soon.js): kept apart so nobody pays for them; they join the list above when switched on */}
      {later.length ? <Panel title="Coming to Pro" style={{ marginTop: 16, gap: 16 }}>
        <T mute size={12.5}>Not part of Pro yet, and not in the price. Members get them at no extra cost when they’re ready.</T>
        {later.map(p => <Perk key={p[1]} p={p} c={c} dim />)}
      </Panel> : null}
      {canBuy ? <View style={{ marginTop: 16, gap: 10 }}>
        {buy}
        {d.session ? <>
          <T mute size={12.5} style={{ textAlign: 'center' }}>After paying, Pro usually switches on within 15 minutes.</T>
          <Button ghost onPress={() => plan.reload()}>I’ve paid: check again</Button>
        </> : null}
      </View> : null}
      <Note title="OneMate is a work in progress" style={{ marginTop: 20 }}>We’re still building it, so features, limits and prices can change as we go. Pro includes what’s listed under what you get today. If we take something away, we’ll tell you first and you can cancel. Details in the terms.</Note>
      <T mute size={12} style={{ marginTop: 14, textAlign: 'center' }}>The store and shop prices are the same for everyone. Pro earns points faster; points can’t be bought.</T>
      <Pressable onPress={() => Linking.openURL(siteBase() + 'terms.html')} accessibilityRole="link" hitSlop={8} style={{ alignSelf: 'center', marginTop: 6 }}>
        <T mute size={12} style={{ textDecorationLine: 'underline' }}>Terms of use</T>
      </Pressable>
    </Screen>
  );
}

// Pro membership (29 Nov 2026): what it adds, the price, and Start / Manage. Paid through a Stripe payment link;
// stripe_sync.py on GitHub matches the payment to your account (it can take up to 30 minutes).
import React, { useCallback } from 'react';
import { Linking, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { track, useData, useTrack } from '../src/data';
import { useTheme } from '../src/theme';
import { Button, Note, Panel, T } from '../src/ui';
import { Screen, Title } from '../src/screen';
import { PRO_PERKS, earnRates, proCheckout, timesMore, usePlan, useSettings } from '../src/earn';
import { ProTag } from '../src/buy';

const day = t => new Date(t).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' });

export default function Pro() {
  const d = useData(), c = useTheme(), plan = usePlan(d.session), rates = earnRates(useSettings());
  const perks = PRO_PERKS.map(p => (p[0] === 'sparkles-outline' ? [p[0], `${timesMore(rates)} the points`, `You earn ${rates.pro}% on check-ins, streaks, milestones and weekly bounties. Free accounts earn ${rates.free}%.`] : p));
  useTrack('pro');
  useFocusEffect(useCallback(() => { plan.reload(); }, [d.session?.user?.id]));
  const start = () => {
    if (!d.session) { router.push({ pathname: '/account', params: { back: '1' } }); return; }
    track('pro_start');
    Linking.openURL(proCheckout(plan.link, d.session));
  };
  return (
    <Screen max={720}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}><Title>OneMate</Title><ProTag /></View>
      <T mute size={14.5} style={{ marginBottom: 14 }}>For collectors and sellers who want to be first to restocks and deals, and to earn rewards much faster. Everything else in the app stays free.</T>
      {!plan.live ? <Note tone="info" title={plan.owner ? 'Pro is switched off' : 'Pro is coming soon'} action={plan.owner ? 'Set it up' : null} onAction={() => router.push('/earn')}>
        {plan.owner ? 'Everyone has every feature until you switch Pro on in Earn settings.' : 'For now everyone gets every feature free.'}</Note> : null}
      <Panel style={{ marginTop: 12, gap: 16 }}>
        {perks.map(([icon, title, sub]) => (
          <View key={title} style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
            <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: c.accentDim, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name={icon} size={20} color={c.accent} />
            </View>
            <View style={{ flex: 1 }}><T w="semi" size={15}>{title}</T><T mute size={12.5}>{sub}</T></View>
          </View>))}
      </Panel>
      {plan.live ? <View style={{ marginTop: 16, gap: 10 }}>
        {plan.member ? <Panel>
            <T w="bold" size={18} style={{ color: c.accent }}>{plan.owner && !plan.source ? 'You have Pro (owner)' : 'You have Pro'}</T>
            {plan.until && plan.source ? <T mute size={13.5}>{plan.source === 'gift' ? `Gift, until ${day(plan.until)}` : plan.status === 'canceled' ? `Cancelled: Pro until ${day(plan.until)}` : `Renews ${day(plan.until)}`}</T> : null}
            {plan.portal && plan.source === 'stripe' ? <Button ghost onPress={() => Linking.openURL(plan.portal)}>Manage or cancel</Button> : null}
          </Panel>
          : <>
            <Button onPress={start}>{d.session ? `Start Pro${plan.price ? ' · ' + plan.price : ''}` : 'Sign in to start Pro'}</Button>
            <T mute size={12.5} style={{ textAlign: 'center' }}>Paid securely with Stripe. Cancel any time. After paying, Pro switches on within about 30 minutes.</T>
            {d.session ? <Button ghost onPress={() => plan.reload()}>I’ve paid: check again</Button> : null}
          </>}
      </View> : null}
      <T mute size={12} style={{ marginTop: 20, textAlign: 'center' }}>The store and shop prices are the same for everyone. Pro earns points faster; points can’t be bought.</T>
    </Screen>
  );
}

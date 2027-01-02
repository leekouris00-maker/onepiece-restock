// Profile (26 Nov 2026 cleanup): your account, then four rows: Tools, Rewards, Settings, Help and privacy.
// Each row opens its own page (app/tools.jsx, app/rewards.jsx, app/settings.jsx, app/about.jsx).
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { supabase, useData, gated } from '../../src/data';
import { RAISED, sheen, useTheme } from '../../src/theme';
import { berries, rankOf } from '../../src/points';
import { Social } from '../../src/social';
import { Button, Field, FitT, Panel, T } from '../../src/ui';
import { GuestMove } from '../../src/guestui';
import { cardsWord, copies } from '../../src/guest';
import { Screen, Title } from '../../src/screen';
import { toast } from '../../src/toast';
import { usePoints } from '../../src/points';
import { leftWords, usePlan } from '../../src/earn';
import { useListings } from '../../src/store';
import { VERSION } from '../../src/version';
import { useDesk } from '../../src/desk';
import { emit } from '../../src/bus';
import { iapApp } from '../../src/iap';
import { link } from '../../src/link';

function Row({ icon, label, hint, onPress, last, plain, href }) {
  const c = useTheme();
  return (
    <Pressable accessibilityRole="button" {...(href ? link(href, onPress) : { onPress })} accessibilityLabel={label}
      style={({ pressed, hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 60, paddingHorizontal: 18,
        backgroundColor: pressed || hovered ? c.soft : 'transparent', borderBottomWidth: last ? 0 : 1, borderBottomColor: c.line })}>
      <Ionicons name={icon} size={21} color={c.label} />
      <T w="medium" size={15} style={{ flex: 1 }}>{label}</T>
      {hint ? <T mute size={13} numberOfLines={1} style={{ maxWidth: '45%' }}>{hint}</T> : null}
      {plain ? null : <Ionicons name="chevron-forward" size={17} color={c.mute} />}
    </Pressable>
  );
}

function Account() {
  const d = useData(), c = useTheme();
  const { back } = useLocalSearchParams();
  const pts = usePoints();
  const plan = usePlan(d.session), desk = useDesk(d.session);
  const { live } = useListings();
  const [email, setEmail] = useState(''); const [pw, setPw] = useState(''); const [msg, setMsg] = useState(''); const [wait, setWait] = useState(false);
  // Create account has its own page (app/signup.jsx). Sign in checks the fields first: an empty
  // form must never reach Supabase (an empty sign-up there made an anonymous account).
  const signup = () => router.push({ pathname: '/signup', params: { ...(email.trim() ? { email: email.trim() } : {}), ...(back ? { back: '1' } : {}) } });
  const go = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setMsg('Type your email address.'); return; }
    if (!pw) { setMsg('Type your password.'); return; }
    setMsg(''); setWait(true);
    try {
      const r = await supabase.auth.signInWithPassword({ email: email.trim(), password: pw });
      if (r.error) throw r.error;
      if (back && router.canGoBack()) router.back();
    } catch (e) {
      const m = e.message || String(e);
      setMsg(/invalid login credentials/i.test(m) ? 'Wrong email or password. Forgot it? Tap “Forgot password?” below.'
        : /not confirmed/i.test(m) ? 'Confirm your email first: tap the link we sent you, then sign in.' : m);
    } finally { setWait(false); }
  };
  const email0 = d.session?.user?.email || '';
  const live0 = (d.owned || []).filter(o => o.status !== 'sold'), qty = o => Number(o.qty) || 1;
  const figures = [['Collection', d.cat ? d.whole(live0.reduce((a, o) => a + (d.unitAt(o, 0) || 0) * qty(o), 0) / d.fx) : '…'], ['Cards', live0.reduce((a, o) => a + qty(o), 0).toLocaleString()],
    ...(pts.bounty != null ? [[rankOf(pts.bounty)?.label || 'Bounty', berries(pts.bounty, true)]] : [])];
  const ptsHint = pts.mode === 'server' || pts.mode === 'device' ? `${pts.pts.toLocaleString()} pts${pts.checkedIn ? '' : ' · check in'}` : null;

  return (
    <Screen max={720}><View style={{ gap: 14 }}>
      <Title>Profile</Title>
      <GuestMove />

      {!d.configured ? <T mute>Saving isn’t set up in this build: the Supabase address and key haven’t been added yet. Prices still work.</T>
        : d.session ? <Panel>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
              <View style={{ width: 60, height: 60, borderRadius: 30, backgroundColor: c.raise, ...sheen('linear-gradient(160deg, #3b382f 0%, #1c1b18 100%)'), borderWidth: 1, borderColor: plan.live && plan.member ? c.brandHair : c.edge, boxShadow: RAISED, alignItems: 'center', justifyContent: 'center' }}>
                <T head size={24} style={{ color: plan.live && plan.member ? c.brandHi : c.ink }}>{(email0[0] || '?').toUpperCase()}</T>
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <T w="semi" size={17} numberOfLines={1}>{email0}</T>
                <T mute size={12.5}>{d.busy ? 'Loading your collection…' : `${d.owned.length} collection ${d.owned.length === 1 ? 'entry' : 'entries'} · saved to your account`}{d.loadError ? ` · error: ${d.loadError}` : ''}</T>
              </View>
            </View>
            {/* 2 Jan 2027: who you are here, in three figures */}
            {d.loaded && d.owned.length ? <View style={{ flexDirection: 'row', marginTop: 8, paddingTop: 18, borderTopWidth: 1, borderTopColor: c.line }}>
              {figures.map(([l, v], i) => <View key={l} style={{ flex: 1, minWidth: 0, paddingLeft: i ? 14 : 0, borderLeftWidth: i ? 1 : 0, borderLeftColor: c.line }}>
                <FitT w="semi" size={20}>{v}</FitT><T size={12} mute numberOfLines={1} style={{ marginTop: 2 }}>{l}</T></View>)}
            </View> : null}
          </Panel> : <Panel>
            <T w="bold" size={20}>Sign in</T>
            <T mute>Your collection, sales and photos are saved to your account, so they follow you to any device.</T>
            {d.guest && d.owned.length ? <T w="semi" size={14} testID="guest-carry">{`The ${cardsWord(copies(d.owned))} you added on this device ${copies(d.owned) === 1 ? 'comes' : 'come'} with you.`}</T> : null}
            <Social onDone={() => { if (back && router.canGoBack()) router.back(); }} />
            {msg ? <T style={{ color: c.down }}>{msg}</T> : null}
            <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" textContentType="emailAddress" style={{ flexBasis: 'auto' }} />
            <Field label="Password" value={pw} onChangeText={setPw} secureTextEntry autoComplete="current-password" textContentType="password" style={{ flexBasis: 'auto' }}
              onSubmitEditing={go} returnKeyType="go" />
            <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
              <Button disabled={wait} onPress={go}>Sign in</Button>
              <Button disabled={wait} ghost onPress={signup}>Create account</Button>
            </View>
            <Pressable onPress={() => router.push({ pathname: '/reset', params: email.trim() ? { email: email.trim() } : {} })} accessibilityRole="link" hitSlop={8} style={{ alignSelf: 'flex-start' }}>
              <T size={14} style={{ color: c.accent }}>Forgot password?</T>
            </Pressable>
          </Panel>}

      <Panel style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
        <Row icon="construct-outline" label="Tools" hint="Trade, deck, sets, sales" href="/tools" />
        <Row icon="gift-outline" label="Rewards" hint={ptsHint} href="/rewards" />
        {d.session ? <Row icon="qr-code-outline" label="My trade QR" hint="Your trade list" href="/tradeqr" /> : null}
        {desk.can ? <Row icon="shield-checkmark-outline" label="Verified trades" hint="We check both sides, then send the cards on" href="/verified" /> : null}
        {live.length || plan.owner ? <Row icon="storefront-outline" label="Our store" hint={live.length ? `${live.length} for sale` : 'Nothing listed yet'} href="/store" /> : null}
        {plan.live || plan.owner ? <Row icon="flash-outline" label="Pro" hint={plan.trial ? `Free trial · ${leftWords(plan.trialLeft)}` : plan.member ? 'You have Pro' : plan.live ? (iapApp ? null : plan.price) || 'See what’s in it' : 'Off for now'} href="/pro" /> : null}
        {plan.owner ? <Row icon="cash-outline" label="Earn settings" hint="Owner" href="/earn" /> : null}
        {plan.owner ? <Row icon="megaphone-outline" label="Featured shops" hint="Owner · ads" href="/sponsors" /> : null}
        {plan.owner ? <Row icon="create-outline" label="Store manager" hint="Owner" href="/selling" /> : null}
        <Row icon="settings-outline" label="Settings" hint="Currency, alerts" href="/settings" />
        <Row icon="chatbubble-ellipses-outline" label="Report a problem or idea" onPress={() => emit('feedback')} />
        <Row icon="help-circle-outline" label="Help and privacy" href="/about" last />
      </Panel>
      {/* 30 Dec 2026: these were three big buttons at the top of the page, above everything you come here for */}
      {d.configured && d.session ? <Panel style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
        <Row icon="refresh" label="Reload" plain onPress={() => { d.refresh(); d.loadCatalog(true); toast('Reloading…'); }} />
        <Row icon="key-outline" label="Change password" onPress={() => router.push('/reset')} />
        <Row icon="log-out-outline" label="Sign out" plain onPress={() => supabase.auth.signOut()} last />
      </Panel> : null}
      {d.favLocal && d.session ? <T mute size={12}>Your watchlist is saved on this device only for now.</T> : null}
      <T mute size={11.5} style={{ textAlign: 'center', marginTop: 10 }}>Version {VERSION}</T>
    </View></Screen>
  );
}

// hidden behind other tabs: not redrawn by data changes until you come back (src/data.js DataGate)
export default gated(Account);

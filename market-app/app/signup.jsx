// Create account (8 Dec 2026). Its own page, opened from Profile › Create account.
// Email, password twice, checked here first: an empty sign-up used to reach Supabase, which made an
// anonymous account with no email (src/data.js now signs those out).
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { supabase, useData } from '../src/data';
import { trialDays, useSettings } from '../src/earn';
import { useTheme } from '../src/theme';
import { Button, Field, Panel, T } from '../src/ui';
import { Screen, Title } from '../src/screen';
import { toast } from '../src/toast';
import { Social } from '../src/social';
import { siteBase } from '../src/ocr';
import { cardsWord, copies } from '../src/guest';

const MIN = 6;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function home() {
  const b = siteBase();
  return (/^https?:/.test(b) ? b : 'https://onemate.au/') + 'account';
}

export default function Signup() {
  const s = useSettings();
  const d = useData(), c = useTheme();
  const p = useLocalSearchParams();
  const back = p.back === '1';
  const [email, setEmail] = useState(typeof p.email === 'string' ? p.email : '');
  const [pw, setPw] = useState(''); const [pw2, setPw2] = useState('');
  const [msg, setMsg] = useState(''); const [wait, setWait] = useState(false);
  const [sent, setSent] = useState('');

  const toSignIn = () => router.replace({ pathname: '/account', params: back ? { back: '1' } : {} });

  const make = async () => {
    const e = email.trim();
    if (!EMAIL.test(e)) { setMsg('Type your email address.'); return; }
    if (pw.length < MIN) { setMsg(`Use a password of at least ${MIN} characters.`); return; }
    if (pw !== pw2) { setMsg('The two passwords don’t match.'); return; }
    setMsg(''); setWait(true);
    try {
      const { data, error } = await supabase.auth.signUp({ email: e, password: pw, options: { emailRedirectTo: home() } });
      if (error) throw error;
      // Supabase hides "already signed up" when Confirm email is on: it answers with a user that has no identities
      if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        setMsg('There’s already an account with that email. Sign in, or use “Forgot password?” on the sign-in page.');
        return;
      }
      setPw(''); setPw2('');
      if (data?.session) {
        toast('Account made. You’re signed in.');
        if (back && router.canGoBack()) router.back(); else router.replace('/account');
      } else setSent(e);
    } catch (err) {
      const m = err?.message || String(err);
      setMsg(/already registered|already exists/i.test(m) ? 'There’s already an account with that email. Sign in instead.'
        : /rate|seconds|too many/i.test(m) ? 'Too many tries just now. Wait a minute and try again.'
        : /anonymous/i.test(m) ? 'Type your email and a password to make an account.'
        : m);
    } finally { setWait(false); }
  };

  return (
    <Screen max={560}><View style={{ gap: 14 }}>
      <Title>Create account</Title>
      {!supabase ? <T mute>Accounts aren’t set up in this build.</T>
        : d.session ? <Panel>
            <T>You’re signed in as {d.session.user?.email}.</T>
            <Button ghost onPress={() => router.replace('/account')}>Go to Profile</Button>
          </Panel>
        : sent ? <Panel>
            <T w="semi" size={16}>Check your email</T>
            <T mute>We sent a confirmation link to {sent}. Tap it to finish making your account, then sign in. It can take a minute, so check spam too.</T>
            <Button onPress={toSignIn}>Back to sign in</Button>
          </Panel>
        : <Panel>
            <T mute>Your collection, sales and photos are saved to your account, so they follow you to any device.</T>
            {d.guest && d.owned.length ? <T w="semi" size={14} testID="guest-carry">{`The ${cardsWord(copies(d.owned))} you added on this device ${copies(d.owned) === 1 ? 'moves' : 'move'} into your new account.`}</T> : null}
            {s.pro_live && trialDays(s) ? <T w="semi" size={14} style={{ color: c.accent }}>{`New accounts get ${trialDays(s)} days of Pro free. No card needed.`}</T> : null}
            <Social onDone={() => { if (back && router.canGoBack()) router.back(); else router.replace('/account'); }} />
            {msg ? <T style={{ color: c.down }}>{msg}</T> : null}
            <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" textContentType="emailAddress" style={{ flexBasis: 'auto' }} />
            <Field label={`Password (at least ${MIN} characters)`} value={pw} onChangeText={setPw} secureTextEntry autoComplete="new-password" textContentType="newPassword" style={{ flexBasis: 'auto' }} />
            <Field label="Type it again" value={pw2} onChangeText={setPw2} secureTextEntry autoComplete="new-password" textContentType="newPassword" style={{ flexBasis: 'auto' }}
              onSubmitEditing={make} returnKeyType="go" />
            <Button disabled={wait || !email.trim() || !pw || !pw2} onPress={make}>{wait ? 'Making your account…' : 'Create account'}</Button>
            <Pressable onPress={toSignIn} accessibilityRole="link" hitSlop={8} style={{ alignSelf: 'flex-start' }}>
              <T size={14} style={{ color: c.accent }}>Already have an account? Sign in</T>
            </Pressable>
          </Panel>}
    </View></Screen>
  );
}

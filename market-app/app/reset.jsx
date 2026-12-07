// Reset or change your password (8 Dec 2026).
// Signed out: type your email, Supabase emails a reset link (sent through Resend as hello@onemate.au).
// The link opens this page (src/recovery.js keeps its keys), signs you in for the reset, and asks for a new password.
// Signed in (Profile › Change password): the same new-password form.
import React, { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { supabase, useData } from '../src/data';
import { useTheme } from '../src/theme';
import { Button, Field, Panel, T } from '../src/ui';
import { Screen, Title } from '../src/screen';
import { toast } from '../src/toast';
import { siteBase } from '../src/ocr';
import { clearHash, takeRecovery } from '../src/recovery';

const MIN = 6;   // Supabase's own minimum; its error message shows if the project asks for more

function resetLink() {
  const b = siteBase();
  return (/^https?:/.test(b) ? b : 'https://onemate.au/') + 'reset';
}

export default function Reset() {
  const d = useData(), c = useTheme();
  const p = useLocalSearchParams();
  const [mode, setMode] = useState('checking');       // checking | ask | sent | new
  const [fromLink, setFromLink] = useState(false);
  const [email, setEmail] = useState(typeof p.email === 'string' ? p.email : '');
  const [pw, setPw] = useState(''); const [pw2, setPw2] = useState('');
  const [msg, setMsg] = useState(''); const [wait, setWait] = useState(false);
  const once = useRef(false);

  useEffect(() => {
    if (once.current || !supabase) return;
    once.current = true;
    const r = takeRecovery();
    if (r) { clearHash(); setTimeout(clearHash, 300); setTimeout(clearHash, 1500); }
    if (r?.error) {
      setMsg(r.error === 'expired' ? 'That reset link has expired or was already used. Ask for a new one below.' : 'That reset link didn’t work. Ask for a new one below.');
      setMode('ask');
    } else if (r) {
      supabase.auth.setSession(r).then(({ error }) => {
        if (error) { setMsg('That reset link didn’t work. Ask for a new one below.'); setMode('ask'); }
        else { setFromLink(true); setMode('new'); }
      }, () => { setMsg('Couldn’t check the reset link. Check your signal and open the link again.'); setMode('ask'); });
    } else {
      supabase.auth.getSession().then(({ data }) => setMode(data?.session ? 'new' : 'ask'), () => setMode('ask'));
    }
  }, []);

  const send = async () => {
    const e = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) { setMsg('Type the email address you signed up with.'); return; }
    setMsg(''); setWait(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(e, { redirectTo: resetLink() });
      if (error) throw error;
      setMode('sent');
    } catch (err) {
      const m = err?.message || String(err);
      setMsg(/rate|seconds|too many/i.test(m) ? 'A link was just sent. Wait a minute before asking for another.' : m);
    } finally { setWait(false); }
  };

  const save = async () => {
    if (pw.length < MIN) { setMsg(`Use at least ${MIN} characters.`); return; }
    if (pw !== pw2) { setMsg('The two passwords don’t match.'); return; }
    setMsg(''); setWait(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: pw });
      if (error) throw error;
      toast(fromLink ? 'Password changed. You’re signed in.' : 'Password changed.');
      setPw(''); setPw2('');
      router.replace('/account');
    } catch (err) {
      const m = err?.message || String(err);
      setMsg(/session|jwt|expired/i.test(m) ? 'Your reset has timed out. Ask for a new link below.' : m);
      if (/session|jwt|expired/i.test(m)) setMode('ask');
    } finally { setWait(false); }
  };

  const who = d.session?.user?.email;
  return (
    <Screen max={560}><View style={{ gap: 14 }}>
      <Title>{mode === 'new' ? (fromLink ? 'Choose a new password' : 'Change password') : 'Reset password'}</Title>
      {!supabase ? <T mute>Accounts aren’t set up in this build.</T>
        : mode === 'checking' ? <T mute>Checking…</T>
        : mode === 'new' ? <Panel>
            {who ? <T mute>For {who}</T> : null}
            {msg ? <T style={{ color: c.down }}>{msg}</T> : null}
            <Field label="New password" value={pw} onChangeText={setPw} secureTextEntry autoComplete="new-password" textContentType="newPassword" style={{ flexBasis: 'auto' }} />
            <Field label="Type it again" value={pw2} onChangeText={setPw2} secureTextEntry autoComplete="new-password" textContentType="newPassword" style={{ flexBasis: 'auto' }}
              onSubmitEditing={save} returnKeyType="go" />
            <Button disabled={wait || !pw || !pw2} onPress={save}>Save new password</Button>
          </Panel>
        : mode === 'sent' ? <Panel>
            <T w="semi" size={16}>Check your email</T>
            <T mute>If there’s an account for {email.trim()}, a reset link from OneMate is on its way. It can take a minute, so check spam too. The link works once and only for a short time.</T>
            <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
              <Button ghost onPress={() => { setMode('ask'); setMsg(''); }}>Use a different email</Button>
              <Button ghost onPress={() => router.replace('/account')}>Back to sign in</Button>
            </View>
          </Panel>
        : <Panel>
            <T mute>Type the email you signed up with and we’ll send you a link to choose a new password.</T>
            {msg ? <T style={{ color: c.down }}>{msg}</T> : null}
            <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" textContentType="emailAddress" style={{ flexBasis: 'auto' }}
              onSubmitEditing={send} returnKeyType="send" />
            <Button disabled={wait} onPress={send}>Email me a reset link</Button>
          </Panel>}
    </View></Screen>
  );
}

// Cards saved before signing up (1 Jan 2027): what a signed-out visitor sees of their own cards, and the one
// question asked when they sign in to an account that already has cards. The rules are in src/guest.js and the
// saving in src/data.js (guest…). Wording says "this device": the same pages run on a phone and a computer.
import React, { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useData } from './data';
import { useTheme } from './theme';
import { BigMoney, Button, Note, Panel, T } from './ui';
import { Screen, Title } from './screen';
import { OwnedRow } from './tiles';
import { toast } from './toast';
import { cardsWord, copies } from './guest';

export const toSignup = () => router.push({ pathname: '/signup', params: { back: '1' } });
const tot = (d, o) => (d.unitAt(o, 0) || 0) * (Number(o.qty) || 1);

// "Saved on this device only", with the one button that keeps them. Says so when the device's list is full.
export function GuestNote({ style }) {
  const d = useData();
  if (!d.guest || !d.owned.length) return null;
  const n = copies(d.owned), full = d.guestLeft === 0;
  return (
    <View testID="guest-note" style={style}>
      <Note title={full ? `You’ve saved ${d.guestMax} cards on this device` : 'Saved on this device only'} action="Create account" onAction={toSignup}>
        {full ? 'Create a free account to keep them and add as many as you like. Your cards move into it.'
          : `${n} of ${d.guestMax} cards. Create a free account to keep them: clearing this browser or app removes them.`}
      </Note>
    </View>
  );
}

// Collection tab, signed out, with cards on the device
export function GuestCollection() {
  const d = useData();
  const live = useMemo(() => d.owned.filter(o => o.status !== 'sold').sort((a, b) => tot(d, b) - tot(d, a)), [d.owned, d.cat, d.comps]);
  const sold = d.owned.filter(o => o.status === 'sold');
  const worth = live.reduce((a, o) => a + tot(d, o), 0), n = copies(d.owned), full = d.guestLeft === 0;
  return (
    <Screen><Title>Collection</Title>
      <View style={{ marginTop: 2 }} testID="guest-collection">
        <T head size={32} style={{ letterSpacing: -1 }}>{d.cat ? d.aud(worth) : '…'}</T>
        <T mute size={13}>{cardsWord(n)}{full ? '' : ` · room for ${d.guestLeft} more without an account`}</T>
      </View>
      <GuestNote style={{ marginTop: 14 }} />
      <View style={{ marginTop: 12 }}>
        {[...live, ...sold].map(o => <OwnedRow key={o.id} o={o} />)}
      </View>
      <View style={{ gap: 10, marginTop: 16, maxWidth: 520 }}>
        {full ? <Button icon="person-outline" onPress={toSignup}>Create a free account to add more</Button>
          : <Button icon="add" onPress={() => router.push('/item/new')}>Add a card</Button>}
        <Button ghost icon="scan" onPress={() => router.push('/scan')}>Scan a card</Button>
        <Button ghost onPress={() => router.push('/account')}>I already have an account</Button>
      </View>
    </Screen>
  );
}

// Home, signed out, with cards on the device: what they're worth, above the usual welcome
export function GuestHome({ style }) {
  const d = useData();
  if (!d.guest || !d.owned.length) return null;
  const live = d.owned.filter(o => o.status !== 'sold');
  const worth = live.reduce((a, o) => a + tot(d, o), 0);
  return (
    <Panel style={[{ alignSelf: 'stretch', gap: 10 }, style]}>
      <View testID="guest-home">
        <T size={13} mute>Your cards on this device</T>
        <View style={{ marginTop: 4 }}><BigMoney text={d.cat ? d.aud(worth) : '…'} size={34} /></View>
        <T size={13} mute style={{ marginTop: 4 }}>{cardsWord(copies(d.owned))}</T>
      </View>
      <Button ghost onPress={() => router.push('/portfolio')}>See your cards</Button>
      <GuestNote />
    </Panel>
  );
}

// Signed in. Says once that the device's cards moved into the account; shown nowhere (app/_layout.jsx).
export function GuestMoved() {
  const d = useData();
  useEffect(() => {
    if (!d.guestMoved) return;
    toast(`${cardsWord(d.guestMoved)} from this device ${d.guestMoved === 1 ? 'is' : 'are'} now saved to your account`);
    d.clearGuestMoved();
  }, [d.guestMoved]);
  return null;
}

// Signed in to an account that already had cards, with cards still on the device: asked once, never added unasked
export function GuestMove({ style }) {
  const d = useData(), c = useTheme();
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState('');
  const n = copies(d.guestWaiting);
  if (!d.session || !d.guestWaiting.length) return null;
  const run = fn => async () => { setBusy(true); setMsg(''); try { await fn(); } catch (e) { setMsg(e.message || String(e)); } finally { setBusy(false); } };
  return (
    <Panel style={[{ gap: 10 }, style]}>
      <View testID="guest-move">
        <T w="semi" size={15}>{`You added ${cardsWord(n)} on this device before signing in`}</T>
        <T mute size={13} style={{ marginTop: 2 }}>Add them to your collection, or remove them from this device.</T>
      </View>
      {msg ? <T size={13} style={{ color: c.down }}>{msg}</T> : null}
      <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
        <Button small disabled={busy} onPress={run(() => d.moveGuest())}>{busy ? 'Adding…' : 'Add them'}</Button>
        <Button small ghost disabled={busy} onPress={run(() => d.dropGuest())}>Remove them</Button>
      </View>
    </Panel>
  );
}

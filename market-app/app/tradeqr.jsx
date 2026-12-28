// My trade QR (30 Nov 2026): show a QR code at a trade night; the other person scans it with their phone camera
// and sees the cards you're happy to trade, with today's prices, and can send their picks to the trade calculator.
// You choose which collection groups and binders are on it. Off until you switch it on.
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, Switch, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { clean, useData, useTrack } from '../src/data';
import { useTheme } from '../src/theme';
import { Button, Chip, Field, Note, Panel, T } from '../src/ui';
import { STATES } from '../src/traders';
import { Screen, Title } from '../src/screen';
import { useBinders, colorOf } from '../src/binders';
import { newLinkId, onList, tradeUrl, useTradeList } from '../src/tradelist';
import { sendLink } from '../src/share';
import { QR } from '../src/qr';
import { usePref } from '../src/prefs';
import { toast } from '../src/toast';
import { haptic } from '../src/haptic';
import { pickWholePhoto } from '../src/photo';
import { useTester } from '../src/beta';
import { forgetShips } from '../src/ships';
import { SIGHTED_MEANS, myProof, sendProof } from '../src/tradehub';

export default function TradeQR() {
  useTrack('trade_qr');
  const d = useData(), c = useTheme(), { width } = useWindowDimensions();
  const tl = useTradeList(), bs = useBinders();
  const [poster] = usePref('posterName', '');
  const [name, setName] = useState(null), [place, setPlace] = useState(null);
  const row = tl.row, tester = useTester(d.session);
  const binders = (bs.binders || []).filter(b => b.source?.kind === 'group' || b.source?.kind === 'pick');
  const live = d.owned.filter(o => o.status !== 'sold');
  const groups = useMemo(() => {
    const m = new Map();
    for (const o of live) { const g = o.group || 'Other'; m.set(g, (m.get(g) || 0) + (Number(o.qty) || 1)); }
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [d.owned]);
  const items = useMemo(() => onList(d, row, bs.binders), [d.owned, row, bs.binders]);
  const value = items.reduce((n, o) => n + (d.unitAt(o, 0) || 0) * (Number(o.qty) || 1), 0);
  const hiddenItems = row ? row.hidden.map(id => d.owned.find(o => o.id === id)).filter(Boolean) : [];

  const run = async (patch, ok) => { try { await tl.save(patch); if (ok) toast(ok); } catch (e) { toast(e.message); } };
  const flip = (key, id, on) => { haptic(); run({ [key]: on ? [...new Set([...(row?.[key] || []), id])] : (row?.[key] || []).filter(x => x !== id) }); };
  const newLink = () => {
    const old = row.id;
    run({ id: newLinkId() }).then(() => toast('New link made: old QR codes and links stop working', { action: { label: 'Undo', onPress: () => run({ id: old }, 'Old link back on') } }));
  };

  if (!d.session) return <Screen max={720}><Title>My trade QR</Title>
    <Panel><T mute>Sign in to make a trade list people can scan.</T><Button onPress={() => router.push({ pathname: '/account', params: { back: '1' } })}>Sign in</Button></Panel></Screen>;
  if (tl.status === 'missing') return <Screen max={720}><Title>My trade QR</Title>
    <Note tone="warn" title="One database step first">Run supabase/2026-11-30-trade-list.sql in Supabase › SQL Editor, then come back.</Note></Screen>;

  const size = Math.min(300, width - 90);
  const url = row?.id ? tradeUrl(row.id) : null;
  const shown = name ?? row?.name ?? '';
  return (
    <Screen max={720}>
      <Title sub="People scan this with their phone camera to see the cards you’ll trade, at today’s prices, and send what they want to their trade calculator.">My trade QR</Title>

      <Panel style={{ alignItems: 'center', gap: 12 }}>
        {row?.live && url ? <>
            <QR value={url} size={size} />
            <T w="bold" size={18}>{shown || poster || 'Your trade list'}</T>
            <T mute size={13}>{`${items.reduce((n, o) => n + (Number(o.qty) || 1), 0)} cards · about ${d.aud(value)}`}</T>
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', alignSelf: 'stretch' }}>
              <Button icon="share-outline" style={{ flexGrow: 1 }} onPress={() => sendLink(url, 'My trade list')}>Share link</Button>
              <Button ghost icon="eye-outline" style={{ flexGrow: 1 }} onPress={() => router.push({ pathname: '/t/[id]', params: { id: row.id } })}>See it as they do</Button>
            </View>
          </> : <>
            <View style={{ width: size, height: size, borderRadius: 12, backgroundColor: c.soft, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="qr-code-outline" size={size / 3} color={c.mute} />
            </View>
            <T w="semi" size={15}>{tl.status === 'loading' ? 'Loading…' : 'Your trade list is off'}</T>
            <T mute size={13} style={{ textAlign: 'center' }}>Pick what goes on it below, then switch it on.</T>
          </>}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, alignSelf: 'stretch', minHeight: 44 }}>
          <T w="semi" size={15} style={{ flex: 1 }}>Trade list on</T>
          <Switch value={!!row?.live} disabled={tl.status !== 'ok'} accessibilityLabel="Trade list on"
            onValueChange={v => { haptic(); run({ live: v }, v ? (items.length ? 'Trade list on: show the QR to trade' : 'On, but nothing’s on it yet: switch on a group or binder') : 'Trade list off: the QR and link show nothing'); }}
            trackColor={{ true: c.accent, false: c.raise }} thumbColor={row?.live ? c.onAccent : '#ccc'} />
        </View>
      </Panel>

      {tester && row?.id ? <Button ghost icon="boat-outline" style={{ marginTop: 14 }} onPress={() => { forgetShips(); router.push({ pathname: '/ship/[id]', params: { id: row.id } }); }}>Your ship: name, sails and trunks</Button> : null}

      <Panel title="Your name on it" style={{ marginTop: 14 }}>
        <Field label="Shown at the top of your list" value={shown} onChangeText={setName} placeholder={poster || 'e.g. Lee’s trade binder'} maxLength={40}
          onBlur={() => { if (name != null && name !== (row?.name || '')) run({ name: name.trim() }, 'Name saved'); }} />
        <T mute size={12}>Leave it empty to show “A OneMate collector”.</T>
      </Panel>

      <Panel title="Show in search" style={{ marginTop: 14 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 }}>
          <View style={{ flex: 1 }}>
            <T w="semi" size={14.5}>Let people find my trade list</T>
            <T mute size={12}>Your cards show up when someone looks up a card, and in Find traders. They can send you a trade request; nothing else about you is shown.</T>
          </View>
          <Switch value={!!row?.listed} disabled={tl.status !== 'ok' || !row} accessibilityLabel="Let people find my trade list"
            onValueChange={v => { haptic(); run({ listed: v }, v ? (row?.live ? 'Your list now shows in search' : 'Saved: it shows once your trade list is on') : 'Hidden from search (the QR still works)'); }}
            trackColor={{ true: c.accent, false: c.raise }} thumbColor={row?.listed ? c.onAccent : '#ccc'} />
        </View>
        {row?.listed ? <>
          <Field label="Where you are (suburb or city)" value={place ?? row?.place ?? ''} onChangeText={setPlace} placeholder="e.g. Clayton" maxLength={40}
            onBlur={() => { if (place != null && place !== (row?.place || '')) run({ place: place.trim() }, 'Saved'); }} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {STATES.map(st => <Chip key={st} on={row?.state === st} onPress={() => run({ state: row?.state === st ? '' : st })}>{st}</Chip>)}
          </View>
          <T mute size={12}>Shown next to your name so people nearby can trade in person. Leave it empty to show none.</T>
        </> : null}
        <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
          <Button ghost icon="paper-plane-outline" onPress={() => router.push('/trades')} style={{ flexGrow: 1 }}>Trade requests</Button>
          <Button ghost icon="people-outline" onPress={() => router.push('/traders')} style={{ flexGrow: 1 }}>Find traders</Button>
        </View>
      </Panel>

      <Sighted session={d.session} live={!!row?.live} name={shown || poster || ''} />

      <Panel title="What’s on it" style={{ marginTop: 14 }}>
        <T mute size={12.5}>Switch on the groups and binders you’re happy to trade from. Cards you add to them later show up by themselves.</T>
        <T w="semi" size={13} mute style={{ marginTop: 6 }}>COLLECTION GROUPS</T>
        {groups.length ? groups.map(([g, n]) => (
          <Toggle key={'g' + g} label={g} sub={`${n} ${n === 1 ? 'card' : 'cards'}`} on={!!row?.groups.includes(g)} disabled={tl.status !== 'ok'} onChange={v => flip('groups', g, v)} />
        )) : <T mute size={13.5}>Add cards to your collection first.</T>}
        {binders.length ? <>
          <T w="semi" size={13} mute style={{ marginTop: 10 }}>BINDERS</T>
          {binders.map(b => <Toggle key={'b' + b.id} label={b.name} dot={colorOf(b.color)} sub={b.source.kind === 'group' ? `Fills from ${b.source.group}` : 'Cards you picked'}
            on={!!row?.binders.includes(b.id)} disabled={tl.status !== 'ok'} onChange={v => flip('binders', b.id, v)} />)}
          {(bs.binders || []).some(b => b.source?.kind === 'set') ? <T mute size={12}>Whole-set binders can’t go on the list (they include cards you don’t own). Switch on their collection group instead.</T> : null}
        </> : null}
      </Panel>

      {hiddenItems.length ? <Panel title={`Hidden from your list (${hiddenItems.length})`} style={{ marginTop: 14 }}>
        {hiddenItems.map(o => (
          <View key={o.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 40 }}>
            <T size={13.5} style={{ flex: 1 }} numberOfLines={1}>{clean(o.name)}</T>
            <Pressable onPress={() => run({ hidden: row.hidden.filter(x => x !== o.id) }, 'Back on your list')} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Show ${clean(o.name)} again`}>
              <T w="semi" size={13.5} style={{ color: c.accent }}>Show</T>
            </Pressable>
          </View>))}
      </Panel> : row?.live ? <T mute size={12.5} style={{ marginTop: 10 }}>To keep a card off the list, open “See it as they do” and tap the eye on it.</T> : null}

      <Panel title="What people can see" style={{ marginTop: 14 }}>
        <T mute size={13}>Anyone with the QR code or link sees your display name and the cards on the list: picture, version, condition, language, quantity and today’s price. With “Let people find my trade list” on, they can also find it by card and see the place you entered. Never your email, what you paid, your notes, your photos or anything else in your collection. Switch it off and the QR shows nothing.</T>
        {row?.id ? <Button ghost danger onPress={newLink}>Make a new link (old QR codes stop working)</Button> : null}
      </Panel>
    </Screen>
  );
}

// "Binder sighted" (18 Dec 2026, src/tradehub.js): one photo of a page of your trade binder beside a handwritten note
// of your trade name and the date. OneMate's owner looks at it; yes puts "Binder sighted · date" beside your name in
// Market › Trades, Find traders and on your list, and lists with it come first. Your list is live either way.
const day = iso => new Date(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });
function Sighted({ session, live, name }) {
  const c = useTheme();
  const [p, setP] = useState(undefined), [busy, setBusy] = useState(false);
  useEffect(() => { let on = true; myProof().then(x => { if (on) setP(x || null); }); return () => { on = false; }; }, [session?.user?.id]);
  const send = () => pickWholePhoto(async uri => {
    setBusy(true);
    try { setP(await sendProof(uri, session)); haptic('success'); toast('Photo sent. We’ll take a look and your badge shows once it’s been seen.'); }
    catch (e) { toast(e.message); }
    setBusy(false);
  }, 'Photo of your binder page');
  const st = p?.status;
  return (
    <Panel title="Binder sighted" style={{ marginTop: 14 }} right={p?.sighted_at ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      <Ionicons name="shield-checkmark" size={14} color={c.brand} /><T w="medium" size={12.5}>{day(p.sighted_at)}</T></View> : null}>
      {p?.sighted_at ? <T size={13.5}>{`People see “Binder sighted · ${day(p.sighted_at)}” beside your name, and your list comes ahead of lists without it.`}</T>
        : <T mute size={13}>Your list is already live. This adds a badge beside your name so people know the binder is real, and puts your list ahead of lists without it.</T>}
      {st === 'new' ? <T size={13.5} testID="proof-waiting">{`Photo sent ${day(p.sent_at)}. We’ll take a look soon${p.sighted_at ? '; your badge stays in the meantime' : ''}.`}</T> : null}
      {st === 'no' ? <T size={13.5} style={{ color: c.down }}>{`That photo didn’t pass${p.note ? `: ${p.note}` : '.'} Send another when you’re ready.`}</T> : null}
      {st !== 'new' ? <View style={{ gap: 3 }}>
        <T mute size={13}>1. Open your trade binder to any page.</T>
        <T mute size={13}>{`2. Put a handwritten note beside it with your trade name${name ? ` (“${name}”)` : ''} and today’s date.`}</T>
        <T mute size={13}>3. Take one photo with the page and the note both in it.</T>
      </View> : null}
      <Button ghost icon="camera-outline" disabled={!live || busy || p === undefined} onPress={send}>{busy ? 'Sending…' : st === 'new' ? 'Send a different photo' : p?.sighted_at ? 'Send a new photo (updates the date)' : 'Send a photo'}</Button>
      {!live ? <T mute size={12}>Switch your trade list on first.</T> : null}
      <T mute size={12}>{`Only you and OneMate can open the photo. ${SIGHTED_MEANS}`}</T>
    </Panel>
  );
}

function Toggle({ label, sub, on, onChange, disabled, dot }) {
  const c = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 }}>
      {dot ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: dot }} /> : null}
      <View style={{ flex: 1 }}><T w="semi" size={14.5} numberOfLines={1}>{label}</T><T mute size={12}>{sub}</T></View>
      <Switch value={on} disabled={disabled} onValueChange={onChange} accessibilityLabel={label}
        trackColor={{ true: c.accent, false: c.raise }} thumbColor={on ? c.onAccent : '#ccc'} />
    </View>
  );
}

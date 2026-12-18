// Sell through our store (18 Dec 2026): consignment. A member posts us a card, we check it, list it in Our store
// and pay them the sale price minus our commission (15%, Pro 10%). The buyer always pays OneMate, never the owner.
// Opened from a collection item ("Sell it through our store"), Our store, or Tools. /consign?owned=<id> starts
// the form with that card. Being tested: only testers and the owner see it until the desk is opened (src/desk.js).
import React, { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { Stack, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { clean, useData, useTrack } from '../src/data';
import { useTheme } from '../src/theme';
import { Button, CardArt, Empty, Field, Note, Panel, T } from '../src/ui';
import { Screen, Title } from '../src/screen';
import { BetaTag } from '../src/beta';
import { CAP, CONSIGN_MIN, CS_STATUS, CS_STEPS, consignAsk, consignCut, consignFloor, consignPayout, consignPosted, consignWithdraw, csOpen, csStep, dollars, myConsignments, useDesk } from '../src/desk';
import { ConsignRules, DeskBeta, PackingSlip, PickCards, Steps, Tick } from '../src/deskui';
import { toast } from '../src/toast';
import { haptic } from '../src/haptic';

const num = v => (v === '' || v == null ? null : Number(String(v).replace(',', '.').replace(/[^0-9.]/g, '')));

export default function Consign() {
  useTrack('consign');
  const d = useData(), c = useTheme(), desk = useDesk(d.session);
  const { owned: ownedId } = useLocalSearchParams();
  const [list, setList] = useState(null), [err, setErr] = useState('');
  const [oid, setOid] = useState(ownedId || null), [pick, setPick] = useState(false);
  const [floor, setFloor] = useState(''), [note, setNote] = useState(''), [agree, setAgree] = useState(false), [busy, setBusy] = useState(false), [msg, setMsg] = useState('');
  const load = useCallback(() => myConsignments().then(x => { setList(x); setErr(''); }, e => { setErr(e.message); setList([]); }), []);
  useFocusEffect(useCallback(() => { if (d.session && desk.can) load(); }, [d.session?.user?.id, desk.can]));
  useEffect(() => { if (ownedId) setOid(ownedId); }, [ownedId]);

  const o = oid ? d.owned.find(x => x.id === oid && x.status !== 'sold') : null;
  const est = o ? d.unitAt(o, 0) || 0 : 0;
  useEffect(() => { setFloor(o && est ? String(Math.round(est * 0.9)) : ''); setMsg(''); }, [oid, !!o]);

  if (!d.session) return <Screen max={760}><Stack.Screen options={{ title: 'Sell through our store' }} />
    <Panel><T mute>Sign in to sell a card through our store.</T><Button onPress={() => router.push({ pathname: '/account', params: { back: '1' } })}>Sign in</Button></Panel></Screen>;
  if (desk.ready && !desk.can) return <Screen max={760}><Stack.Screen options={{ title: 'Sell through our store' }} />
    <Empty>Selling through our store isn’t open yet. We’re testing it with a few accounts first.</Empty></Screen>;

  const f = num(floor);
  const tooLow = o && est < CONSIGN_MIN, tooHigh = o && est > CAP;
  const already = o && (list || []).some(x => x.owned_id === o.id && csOpen(x.status));
  const send = async () => {
    setMsg('');
    if (!f || f <= 0) return setMsg('Set the lowest price you’d accept, in A$');
    setBusy(true);
    try {
      await consignAsk(o.id, f, est, note.trim());
      haptic('success'); toast('Sent. We’ll answer within a couple of days.');
      setOid(null); setNote(''); setAgree(false); await load();
    } catch (e) { setMsg(e.message || String(e)); }
    setBusy(false);
  };
  const open = (list || []).filter(x => csOpen(x.status)), past = (list || []).filter(x => !csOpen(x.status));

  return (
    <Screen max={760} onRefresh={load}>
      <Stack.Screen options={{ title: 'Sell through our store' }} />
      <Title right={desk.open ? null : <BetaTag />} sub="Post us a card and we sell it in Our store for you: checked, photographed, shipped tracked. You get the sale price minus our commission.">Sell through our store</Title>
      {!desk.open ? <DeskBeta what="Selling through our store is" style={{ marginBottom: 12 }} /> : null}
      {err ? <Note tone="warn" title="Couldn’t load" style={{ marginBottom: 12 }}>{err}</Note> : null}

      <Panel title={o ? 'Ask us to sell this card' : 'Sell a card'}>
        {!o ? <>
          <T mute size={13.5}>{`Pick a card from your collection worth ${dollars(CONSIGN_MIN)} to ${dollars(CAP)}.`}</T>
          <Button icon="albums-outline" onPress={() => setPick(true)}>Pick a card</Button>
        </> : <>
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
            <CardArt k={o.card} photo={d.ownPhoto(o)} num={o.num} width={64} noZoom />
            <View style={{ flex: 1, gap: 2 }}>
              <T w="semi" size={15} numberOfLines={2}>{clean(o.name)}</T>
              <T mute size={12.5}>{[o.num || d.card(o.card)?.num, o.cond, o.lang && o.lang !== 'EN' ? o.lang : null].filter(Boolean).join(' · ')}</T>
              <T size={13}>{`Worth about ${d.aud(est)} today`}</T>
            </View>
            <Button small ghost onPress={() => setPick(true)}>Change</Button>
          </View>
          {tooLow ? <Note tone="warn" title={`Under ${dollars(CONSIGN_MIN)}`}>{`We take cards worth ${dollars(CONSIGN_MIN)} or more, so each one is worth the postage and handling.`}</Note>
            : tooHigh ? <Note tone="warn" title={`Over ${dollars(CAP)}`}>{`Consignment is capped at ${dollars(CAP)} a card for now.`}</Note>
            : already ? <Note title="Already with us">You’ve already asked us to sell this one. It’s in your list below.</Note>
            : <>
              <Field label="Lowest price you’ll accept (A$)" value={floor} onChangeText={setFloor} keyboardType="decimal-pad" style={{ flexBasis: 'auto' }} />
              {f ? <View testID="payout" style={{ padding: 12, borderRadius: 10, backgroundColor: c.soft, gap: 3 }}>
                <T size={13.5}>{`If it sells at ${dollars(f)}, you get `}<T w="bold" size={15}>{dollars(consignPayout(f, desk.pro))}</T></T>
                <T mute size={12.5}>{`Our commission: ${dollars(consignCut(f, desk.pro))} (${desk.pro ? '10%, member rate' : '15%'}). We list at or above your price, never under it.`}</T>
                {!desk.pro ? <T mute size={12.5} onPress={() => router.push({ pathname: '/pro', params: { why: 'consign' } })}>{`Pro members keep ${dollars(consignPayout(f, true))} of that ›`}</T> : null}
              </View> : null}
              <Field label="Anything we should know (optional)" value={note} onChangeText={setNote} multiline maxLength={400} placeholder="Condition notes, where it came from" style={{ flexBasis: 'auto' }} />
              <Tick on={agree} onChange={setAgree}>I’ve read the rules below, this card is mine to sell, and I’ve described it honestly.</Tick>
              {msg ? <T size={13.5} style={{ color: c.down }}>{msg}</T> : null}
              <Button disabled={busy || !agree || !f} onPress={send}>Ask us to sell it</Button>
            </>}
        </>}
      </Panel>

      {open.length ? <View style={{ gap: 12, marginTop: 14 }}>
        <T w="semi" size={13} mute>YOUR CARDS WITH US</T>
        {open.map(x => <Item key={x.id} x={x} desk={desk} onChange={load} />)}
      </View> : null}

      <Panel title="How it works" style={{ marginTop: 14 }}>
        <ConsignRules pro={desk.pro} />
      </Panel>

      {past.length ? <View style={{ gap: 10, marginTop: 18 }}>
        <T w="semi" size={13} mute>FINISHED</T>
        {past.map(x => <Item key={x.id} x={x} desk={desk} onChange={load} />)}
      </View> : null}
      <PickCards open={pick} single minValue={CONSIGN_MIN} title="Which card?" onClose={() => setPick(false)} onDone={ids => { setPick(false); setOid(ids[0]); }} />
    </Screen>
  );
}

const Line = ({ icon, tone, children }) => {
  const c = useTheme();
  return <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}><Ionicons name={icon} size={16} color={tone || c.mute} /><T size={13.5} style={{ flex: 1 }}>{children}</T></View>;
};

function Item({ x, desk, onChange }) {
  const d = useData(), c = useTheme();
  const [busy, setBusy] = useState(false), [track, setTrack] = useState(''), [floor, setFloor] = useState(null);
  const act = async (f, ok) => { setBusy(true); try { await f(); haptic('success'); if (ok) toast(ok); await onChange(); } catch (e) { toast(e.message || String(e)); } setBusy(false); };
  const done = !csOpen(x.status);
  const stopped = ['declined', 'withdrawn', 'return', 'returned'].includes(x.status) ? CS_STATUS[x.status] : null;
  const canFloor = ['asked', 'accepted', 'posted', 'here', 'listed'].includes(x.status);
  const canWithdraw = ['asked', 'accepted', 'here', 'listed'].includes(x.status);
  const nf = num(floor);
  return (
    <View testID={'cs-' + x.id}><Panel style={{ gap: 12, opacity: done ? 0.75 : 1 }}>
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        <CardArt k={x.card} num={x.num} width={46} noZoom />
        <View style={{ flex: 1, gap: 2 }}>
          <T w="bold" size={15} numberOfLines={1}>{clean(x.name)}</T>
          <T mute size={12.5}>{CS_STATUS[x.status] || x.status}</T>
        </View>
        <T mono mute size={12.5}>{x.id}</T>
      </View>
      <Steps steps={CS_STEPS} at={csStep(x.status)} stopped={stopped} />
      {x.owner_note ? <Note title="From OneMate">{x.owner_note}</Note> : null}

      {x.status === 'asked' ? <Line icon="time-outline">We’ll look at it and answer within a couple of days. Don’t post anything yet.</Line> : null}
      {x.status === 'accepted' ? <>
        <PackingSlip id={x.id} address={x.address} items={[{ id: x.id, name: x.name, num: x.num, cond: x.cond, lang: x.lang, qty: 1 }]} />
        <Field label="Tracking number, once you’ve posted" value={track} onChangeText={setTrack} autoCapitalize="characters" placeholder="From your Australia Post receipt" style={{ flexBasis: 'auto' }} />
        <Button disabled={busy || track.trim().length < 6} icon="checkmark" onPress={() => act(() => consignPosted(x.id, track), 'Marked as posted')}>I’ve posted it</Button>
      </> : null}
      {x.status === 'posted' ? <Line icon="cube-outline">{`Posted${x.track ? ` · ${x.track}` : ''}. We’ll check it when it arrives.`}</Line> : null}
      {x.status === 'here' ? <Line icon="search-outline">It’s with us. We’re checking and photographing it before it goes on sale.</Line> : null}
      {x.status === 'listed' ? <>
        <Line icon="storefront-outline" tone={c.up}>On sale in Our store.</Line>
        {x.listing_id ? <Button small ghost onPress={() => router.push({ pathname: '/listing/[id]', params: { id: x.listing_id } })} style={{ alignSelf: 'flex-start' }}>See the listing</Button> : null}
      </> : null}
      {x.status === 'sold' || x.status === 'paid' ? <View testID="sold" style={{ padding: 12, borderRadius: 10, backgroundColor: c.soft, gap: 3 }}>
        <T size={13.5}>{`Sold for ${dollars(x.sale_price)} · you get `}<T w="bold" size={15}>{dollars(x.payout)}</T></T>
        <T mute size={12.5}>{`Our commission: ${dollars(x.cut)}${x.pro ? ' (10%, member rate)' : ''}. ${x.status === 'paid' ? 'Paid to your bank account.' : 'We pay about 7 days after the buyer gets it, and email you for your bank details.'}`}</T>
      </View> : null}
      {x.status === 'return' ? <Line icon="return-up-back-outline">We’re posting it back to you. We’ll email you about return postage.</Line> : null}

      {!done && x.status !== 'sold' ? <T mute size={12.5}>{`Your lowest price: ${dollars(x.floor)}${x.floor ? ` · you’d get ${dollars(consignPayout(x.floor, desk.pro))} at that price` : ''}`}</T> : null}
      {floor != null ? <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-end' }}>
        <Field label="New lowest price (A$)" value={floor} onChangeText={setFloor} keyboardType="decimal-pad" autoFocus />
        <Button disabled={busy || !nf} onPress={() => act(() => consignFloor(x.id, nf).then(() => setFloor(null)), 'Lowest price changed')}>Save</Button>
      </View> : null}
      {(canFloor || canWithdraw) && floor == null ? <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        {canFloor ? <Button small ghost disabled={busy} onPress={() => setFloor(String(x.floor))}>Change lowest price</Button> : null}
        {canWithdraw ? <Button small ghost danger disabled={busy} onPress={() => act(() => consignWithdraw(x.id), ['here', 'listed'].includes(x.status) ? 'We’ll post it back to you' : 'Withdrawn')}>{['here', 'listed'].includes(x.status) ? 'Take it back' : 'Withdraw'}</Button> : null}
      </View> : null}
    </Panel></View>
  );
}

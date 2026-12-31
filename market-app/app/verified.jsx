// Verified trades (18 Dec 2026): a card swap that goes through OneMate. Both traders post their cards to us, we
// check every card, then send each side on. This screen is each trader's tracker: agree the cards, pay the fee,
// post, wait for the check, receive. A verified trade starts from an accepted trade request (Trade requests).
// Being tested: only testers and the owner see it until the desk is opened (src/desk.js, Trade desk › Setup).
import React, { useCallback, useState } from 'react';
import { Linking, View } from 'react-native';
import { Stack, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { clean, useData, useTrack } from '../src/data';
import { useTheme } from '../src/theme';
import { Button, Empty, Field, Loading, Note, Panel, T } from '../src/ui';
import { Screen, Title } from '../src/screen';
import { BetaTag } from '../src/beta';
import { CAP, VT_STATUS, VT_STEPS, dollars, myVts, needPhotos, photosLeft, tradeFee, useDesk, vtAccept, vtCancel, vtChoose, vtGot, vtPayLink, vtPosted, vtSetCards, vtSides, vtStep, vtTotal } from '../src/desk';
import { vtPhoto } from '../src/deskphotos';
import { CardPhotos, CardStrip, DeskBeta, FeeTable, PackingSlip, PickCards, Steps, Tick, TradeRules } from '../src/deskui';
import { pickWholePhoto } from '../src/photo';
import { toast } from '../src/toast';
import { haptic } from '../src/haptic';

export default function Verified() {
  useTrack('verified');
  const d = useData(), desk = useDesk(d.session);
  const { open } = useLocalSearchParams();       // a trade id to show first (from Trade requests)
  const [list, setList] = useState(null), [err, setErr] = useState('');
  const load = useCallback(() => myVts().then(x => { setList(x); setErr(''); }, e => { setErr(e.message); setList([]); }), []);
  useFocusEffect(useCallback(() => { if (d.session && desk.can) load(); }, [d.session?.user?.id, desk.can]));

  if (!d.session) return <Screen max={760}><Stack.Screen options={{ title: 'Verified trades' }} />
    <Panel><T mute>Sign in to see your verified trades.</T><Button onPress={() => router.push({ pathname: '/account', params: { back: '1' } })}>Sign in</Button></Panel></Screen>;
  if (desk.ready && !desk.can) return <Screen max={760}><Stack.Screen options={{ title: 'Verified trades' }} />
    <Empty>Verified trades aren’t open yet. We’re testing them with a few accounts first.</Empty></Screen>;

  const mine = [...(list || [])].sort((a, b) => (b.id === open) - (a.id === open));
  const live = mine.filter(v => !['done', 'cancelled'].includes(v.status)), past = mine.filter(v => ['done', 'cancelled'].includes(v.status));
  return (
    <Screen max={760} onRefresh={load}>
      <Stack.Screen options={{ title: 'Verified trades' }} />
      <Title right={desk.open ? null : <BetaTag />} sub="Swap cards with someone you’ve never met. You both post to OneMate, we check every card, then send each side on.">Verified trades</Title>
      {!desk.open ? <DeskBeta what="Verified trades are" style={{ marginBottom: 12 }} /> : null}
      {err ? <Note tone="warn" title="Couldn’t load your trades" style={{ marginBottom: 12 }}>{err}</Note> : null}
      {!list && !err ? <Loading rows={3} /> : null}
      <View style={{ gap: 14 }}>
        {live.map(v => <Trade key={v.id} v={v} desk={desk} onChange={load} />)}
      </View>
      {list && !live.length ? <Panel>
        <T w="bold" size={15}>How to start one</T>
        <How n="1">Find the cards you want: a card’s “Up for trade” list, or Find traders.</How>
        <How n="2">Send a trade request. When it’s accepted, tap “Make it a verified trade”.</How>
        <How n="3">You each pick the cards you’re sending, accept, pay the fee and post.</How>
        <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
          <Button icon="people-outline" onPress={() => router.push('/traders')} style={{ flexGrow: 1 }}>Find traders</Button>
          <Button ghost icon="paper-plane-outline" onPress={() => router.push('/trades')} style={{ flexGrow: 1 }}>Trade requests</Button>
        </View>
      </Panel> : null}
      <Panel title="What it costs" style={{ marginTop: 14 }}>
        <FeeTable pro={desk.pro} postFee={desk.postFee} />
      </Panel>
      <Panel title="The rules in short" style={{ marginTop: 14 }}>
        <TradeRules />
      </Panel>
      {past.length ? <View style={{ gap: 10, marginTop: 18 }}>
        <T w="semi" size={13} mute>FINISHED</T>
        {past.map(v => <Trade key={v.id} v={v} desk={desk} onChange={load} />)}
      </View> : null}
    </Screen>
  );
}

function How({ n, children }) {
  const c = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
      <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: c.soft, alignItems: 'center', justifyContent: 'center' }}><T w="bold" size={12}>{n}</T></View>
      <T size={13.5} style={{ flex: 1, lineHeight: 20 }}>{children}</T>
    </View>
  );
}

const Line = ({ icon, tone, children }) => {
  const c = useTheme();
  return <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}><Ionicons name={icon} size={16} color={tone || c.mute} /><T size={13.5} style={{ flex: 1 }}>{children}</T></View>;
};

function Trade({ v, desk, onChange }) {
  const d = useData(), c = useTheme();
  const s = vtSides(v);
  const [busy, setBusy] = useState(false), [pick, setPick] = useState(false), [agree, setAgree] = useState(false), [track, setTrack] = useState('');
  const act = async (f, ok) => { setBusy(true); try { await f(); haptic('success'); if (ok) toast(ok); } catch (e) { toast(e.message || String(e)); } await onChange(); setBusy(false); };
  // both values come from the database, so both phones (and the fee) agree. Cards it can't price are valued by us.
  const myVal = Number(s.myValue) || 0, theirVal = Number(s.theirValue) || 0;
  const over = myVal > CAP || theirVal > CAP;
  const myLeft = photosLeft(v, s.me), theirLeft = photosLeft(v, s.them), byUs = s.myUnpriced + s.theirUnpriced;
  const addPhoto = item => face => pickWholePhoto(uri => act(() => vtPhoto(v, item.id, face, uri, d.session), 'Photo added'), `${clean(item.name)}: ${face}`);
  const stopped = v.status === 'cancelled' || v.status === 'return' ? VT_STATUS[v.status] : null;
  const fee = v.status === 'lines' ? tradeFee(myVal, desk.pro) : v['' + s.me + '_fee'];
  const closed = v.status === 'done' || v.status === 'cancelled';
  const canCancel = ['lines', 'value', 'pay', 'post'].includes(v.status) && !v.a_posted && !v.b_posted;
  const cancel = () => act(() => vtCancel(v.id), 'Trade cancelled');

  return (
    <View testID={'vt-' + v.id}><Panel style={{ gap: 12, opacity: closed ? 0.75 : 1 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <T w="bold" size={15.5} numberOfLines={1}>{`Trade with ${s.theirName}`}</T>
          <T mute size={12.5}>{VT_STATUS[v.status] || v.status}</T>
        </View>
        <T mono mute size={12.5}>{v.id}</T>
      </View>
      <Steps steps={VT_STEPS} at={vtStep(v.status)} stopped={stopped} />

      {!closed ? <>
        <Side title="You send" items={s.mine} value={s.myValue} byUs={s.myUnpriced} money={d.aud}
          action={v.status === 'lines' ? <Button small ghost disabled={busy} onPress={() => setPick(true)}>{s.mine.length ? 'Change' : 'Pick your cards'}</Button> : null}
          empty="Pick the cards you’re sending from your collection." />
        <Side title={`${s.theirName} sends`} items={s.theirs} value={s.theirValue} byUs={s.theirUnpriced} money={d.aud}
          empty={`${s.theirName} hasn’t picked their cards yet.`} />
      </> : null}
      {!closed && v.status === 'lines' && needPhotos(v, s.me).length ? <View style={{ gap: 10 }} testID="my-photos">
        <T w="semi" size={13.5}>Photos of your cards</T>
        <T mute size={12.5}>{`Put a note with ${v.id} written on it in each front photo. Out of the sleeve if that’s safe, no glare, all four corners showing.`}</T>
        {needPhotos(v, s.me).map(x => <PhotoRow key={x.id} v={v} side={s.me} item={x} busy={busy} onAdd={addPhoto(x)} />)}
      </View> : null}
      {!closed && needPhotos(v, s.them).some(x => (v.photos || []).some(p => p.side === s.them && p.item === x.id)) ? <View style={{ gap: 10 }} testID="their-photos">
        <T w="semi" size={13.5}>{`${s.theirName}’s photos`}</T>
        {needPhotos(v, s.them).map(x => <PhotoRow key={x.id} v={v} side={s.them} item={x} />)}
      </View> : null}
      {v.apart && !closed ? <Note tone="warn" title="This trade can’t go ahead">{v.status === 'post' ? 'Don’t post anything. Cancel it below, or email hello@onemate.au if your cards are already in the post.' : 'One of you has blocked the other, or can’t trade right now. You can cancel it.'}</Note> : null}
      {v.note ? <Note title="From OneMate">{v.note}</Note> : null}

      {v.status === 'lines' ? (
        !s.mine.length || !s.theirs.length || v.apart ? null
        : over ? <Note tone="warn" title={`Over ${dollars(CAP)} a side`}>{`Verified trades are capped at ${dollars(CAP)} a side for now. Take a card out to go ahead.`}</Note>
        : myLeft ? <Line icon="camera-outline">{`${myLeft} ${myLeft === 1 ? 'photo' : 'photos'} to add before you can accept.`}</Line>
        : theirLeft ? <Line icon="time-outline">{`Waiting for ${s.theirName} to add photos of their cards.`}</Line>
        : s.myOk ? <Line icon="checkmark-circle" tone={c.up}>{`You’ve accepted. Waiting for ${s.theirName}.`}</Line>
        : <>
            {byUs ? <Note title={byUs === 1 ? 'We’ll value one card' : `We’ll value ${byUs} cards`}>We don’t have a price for graded cards and a few others. After you both accept we set the value, then you see your fee. You can still cancel before paying.</Note>
            : <T size={13.5}>{`Your fee: `}<T w="bold" size={13.5}>{dollars(fee)}</T>{desk.postFee ? ` + ${dollars(desk.postFee)} return postage` : ' + return postage'}{desk.pro ? ' (member price)' : ''}</T>}
            {!desk.pro && !byUs ? <T mute size={12.5} onPress={() => router.push({ pathname: '/pro', params: { why: 'verified' } })}>{`Pro members pay ${dollars(tradeFee(myVal, true))} for this one ›`}</T> : null}
            {s.theirOk ? <Line icon="checkmark-circle" tone={c.up}>{`${s.theirName} has accepted these cards.`}</Line> : null}
            <Tick on={agree} onChange={setAgree}>I’ve read the rules below, these are the cards I’m sending, they’re genuine as far as I know, and I’ve described their condition honestly.</Tick>
            <Button disabled={busy || !agree} onPress={() => act(() => vtAccept(v.id, v.rev), s.theirOk ? (byUs ? 'Both accepted: next, we value the cards' : 'Both accepted: next, pay the fee') : 'Accepted')}>Accept these cards</Button>
          </>
      ) : null}

      {v.status === 'value' ? <Line icon="pricetag-outline">You’ve both accepted. We’re setting a value for the cards we have no price for, then you’ll see your fee here.</Line> : null}

      {v.status === 'pay' && !v.apart ? (s.myPaid
        ? <Line icon="checkmark-circle" tone={c.up}>{s.theirPaid ? 'Both paid.' : `Your payment is confirmed. Waiting for ${s.theirName} to pay.`}</Line>
        : <>
            <T size={14}>{`To pay: `}<T w="bold" size={15}>{dollars(vtTotal(s.myFee, v.post_fee))}</T></T>
            <T mute size={12.5}>{`${dollars(s.myFee)} fee${s.myPro ? ' (member price)' : ''}${Number(v.post_fee) ? ` + ${dollars(v.post_fee)} tracked postage back to you` : ''}. Enter your postal address at checkout: that’s where your cards are sent.`}</T>
            {v.pay_link
              ? <Button icon="card-outline" onPress={() => Linking.openURL(vtPayLink(v.pay_link, v, d.session))}>{`Pay ${dollars(vtTotal(s.myFee, v.post_fee))}`}</Button>
              : <Note title="We’ll email you a payment link">It goes to your account’s email address, usually within a day.</Note>}
            <T mute size={12}>We confirm payments by hand, usually within a day. You post once you’ve both paid.</T>
          </>) : null}

      {v.status === 'post' && !(v.apart && !s.myPosted) ? (s.myHere ? <Line icon="checkmark-circle" tone={c.up}>{s.theirHere ? 'Both parcels are with us.' : `Your parcel has arrived. Waiting for ${s.theirName}’s.`}</Line>
        : s.myPosted ? <>
            <Line icon="cube-outline">{`Posted${v.my_track ? ` · ${v.my_track}` : ''}. We’ll mark it when it arrives.`}</Line>
            <Line icon={s.theirPosted ? 'cube-outline' : 'time-outline'}>{s.theirPosted ? `${s.theirName} has posted too.` : `${s.theirName} hasn’t posted yet.`}</Line>
          </>
        : <>
            <PackingSlip id={v.id} address={v.address} items={s.mine} by={v.post_by} />
            <Field label="Tracking number, once you’ve posted" value={track} onChangeText={setTrack} autoCapitalize="characters" placeholder="From your Australia Post receipt" style={{ flexBasis: 'auto' }} />
            <Button disabled={busy || track.trim().length < 6} icon="checkmark" onPress={() => act(() => vtPosted(v.id, track), 'Marked as posted')}>I’ve posted it</Button>
          </>) : null}

      {v.status === 'check' ? <Line icon="search-outline">Both parcels are here. We’re checking every card against its listing.</Line> : null}
      {v.status === 'problem' ? <>
        <Note tone="warn" title={s.myProblem ? 'The condition of your card isn’t as listed' : `The condition of ${s.theirName}’s card isn’t as listed`}>{v.problem}</Note>
        {s.iChoose ? <>
          <T size={13.5}>Your call: go ahead with the trade as it is, or cancel and everything goes back to its owner.</T>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button disabled={busy || v.apart} onPress={() => act(() => vtChoose(v.id, 'go'), 'Going ahead')} style={{ flex: 1 }}>Go ahead</Button>
            <Button ghost danger disabled={busy} onPress={() => act(() => vtChoose(v.id, 'cancel'), 'Cancelled: cards going back')} style={{ flex: 1 }}>Cancel trade</Button>
          </View>
        </> : <Line icon="time-outline">{`Waiting for ${s.theirName} to choose: go ahead anyway, or cancel and everything goes back.`}</Line>}
      </> : null}
      {v.status === 'ship' ? <Line icon="shield-checkmark" tone={c.up}>The check is finished. We’re packing your parcel.</Line> : null}
      {v.status === 'sent' ? (s.myGot ? <Line icon="checkmark-circle" tone={c.up}>{`You’ve got your cards. Waiting for ${s.theirName} to confirm theirs.`}</Line> : <>
        <Line icon="cube-outline">{`Your cards are on the way${v.my_out ? ` · tracking ${v.my_out}` : ''}.`}</Line>
        <Button disabled={busy} icon="checkmark" onPress={() => act(() => vtGot(v.id), 'Trade done')}>My cards arrived</Button>
        <T mute size={12}>Something not right? Tell us within 3 days of delivery: hello@onemate.au, with photos.</T>
      </>) : null}
      {v.status === 'done' ? <Line icon="checkmark-done" tone={c.up}>Done. Remember to update your collection: add what you received, remove what you sent.</Line> : null}
      {(v.status === 'return' || v.status === 'cancelled') && v.problem ? <Note tone="warn" title="Why the trade stopped">{v.problem}</Note> : null}
      {v.status === 'return' ? <Line icon="return-up-back-outline">This trade was cancelled. We’re posting the cards back to their owners.</Line> : null}

      {canCancel ? <Button small ghost danger disabled={busy} onPress={cancel} style={{ alignSelf: 'flex-start' }}>Cancel this trade</Button> : null}
      <PickCards open={pick} onClose={() => setPick(false)} picked={s.mine.map(x => x.id)} title="The cards you’re sending"
        onDone={ids => { setPick(false); act(() => vtSetCards(v.id, ids.map(id => ({ id }))), 'Cards saved: you both accept again'); }} />
    </Panel></View>
  );
}

function PhotoRow({ v, side, item, onAdd, busy }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <T size={13} style={{ flex: 1 }} numberOfLines={2}>{`${clean(item.name)}${item.num ? ' · ' + item.num : ''}`}</T>
      <CardPhotos v={v} side={side} item={item} onAdd={onAdd} busy={busy} />
    </View>
  );
}

function Side({ title, items, value, byUs, money, action, empty }) {
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 36 }}>
        <T w="semi" size={13.5} style={{ flex: 1 }} numberOfLines={1}>{title}{items.length && value != null ? <T mute size={12.5}>{byUs ? (Number(value) ? `  ${money(value)} + ${byUs} we’ll value` : '  we’ll value') : `  about ${money(value)}`}</T> : null}</T>
        {action}
      </View>
      {items.length ? <CardStrip items={items} /> : <T mute size={13}>{empty}</T>}
    </View>
  );
}

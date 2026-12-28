// Finishing a trade in person (28 Dec 2026, testers only): the plan, the card check, and the two codes. Sits on an
// accepted request in Trade requests. See src/meets.js.
import React, { useEffect, useRef, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { clean, useData } from './data';
import { useTheme } from './theme';
import { Button, Chip, Field, Note, Select, Sheet, T } from './ui';
import { HScroll } from './hscroll';
import { BetaTag } from './beta';
import { Tick } from './deskui';
import { QR } from './qr';
import { QrScan, canScan } from './qrscan';
import { myTrades } from './traders';
import { TIMES, clock, codeIn, dayChoices, lacking, looksLikeHome, meetAgree, meetCode, meetConfirm, meetMove, meetOff, meetPlan, momentOf, mySide, qrText, spaced, whenText, whyText } from './meets';
import { SwapFinish } from './swapscene';
import { toast } from './toast';
import { haptic } from './haptic';

const SAFER = 'https://www.police.vic.gov.au/online-marketplace-safe-exchange-sites';
const names = xs => xs.slice(0, 3).map(x => clean(x.name)).join(', ') + (xs.length > 3 ? ` and ${xs.length - 3} more` : '');

export function MeetPanel({ r, got, onChange, onPhotos }) {
  const c = useTheme(), m = r.meet || {}, who = r.name && r.name !== 'A OneMate collector' ? r.name : 'them';
  const { mine, theirs } = mySide(r, got);
  const [planning, setPlanning] = useState(false), [finishing, setFinishing] = useState(false), [busy, setBusy] = useState(false);
  const act = async (f, ok) => { setBusy(true); try { await f(); haptic('success'); if (ok) toast(ok); onChange(); } catch (e) { toast(e.message || String(e)); onChange(); } setBusy(false); };
  if (m.done_at) return <Done r={r} m={m} who={who} mine={mine} theirs={theirs} act={act} busy={busy} />;
  const myGap = lacking(mine, r.proofs, r.need), theirGap = lacking(theirs, r.proofs, r.need), cap = who === 'them' ? 'They' : who;
  return (
    <View style={{ gap: 10, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: c.edge }} testID="meet-panel">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Ionicons name="people-outline" size={18} color={c.ink} /><T w="semi" size={15} style={{ flex: 1 }}>Trade in person</T><BetaTag /></View>
      {m.place ? <View style={{ gap: 2 }} testID="meet-plan">
        <T w="semi" size={14.5}>{m.place}</T>
        <T size={13.5}>{whenText(m.at)}</T>
        <T size={12.5} style={{ color: m.agreed ? c.up : c.gold }}>{m.agreed ? 'You’ve both agreed' : m.mine ? `Waiting for ${who} to agree` : `${cap} suggested this`}</T>
      </View> : null}
      {!m.place && myGap.length ? <View style={{ gap: 6 }} testID="my-gap"><T size={13}>{`Before you plan to meet, add photos of ${names(myGap)}.`}</T>
        <Button ghost icon="camera-outline" onPress={() => onPhotos(myGap[0])}>Add photos</Button></View> : null}
      {!m.place && !myGap.length && theirGap.length ? <T mute size={13} testID="their-gap">{`${cap} still ${who === 'them' ? 'need' : 'needs'} to add photos of ${names(theirGap)}. You can plan a time once ${who === 'them' ? 'they have' : 'that’s done'}.`}</T> : null}
      {m.place && !m.agreed && !m.mine ? <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button disabled={busy} icon="checkmark" style={{ flex: 1 }} onPress={() => act(() => meetAgree(r.id, m.rev), 'Agreed: they’ll be told')}>That works</Button>
        <Button ghost disabled={busy} style={{ flex: 1 }} onPress={() => setPlanning(true)}>Suggest another</Button></View>
        : m.place ? <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button ghost disabled={busy} style={{ flex: 1 }} onPress={() => setPlanning(true)}>Change it</Button>
          <Button ghost danger disabled={busy} style={{ flex: 1 }} onPress={() => act(() => meetOff(r.id), 'Called off: they’ll be told')}>Can’t make it</Button></View>
        : !myGap.length && !theirGap.length ? <Button ghost icon="calendar-outline" disabled={busy} onPress={() => setPlanning(true)}>Plan where and when</Button> : null}
      <Button ghost={!m.agreed} icon="phone-portrait-outline" disabled={busy} onPress={() => setFinishing(true)}>We’re together now</Button>
      <T mute size={12}>Free. You check each other’s cards, then each type the code on the other’s phone. OneMate doesn’t see or check cards traded this way.</T>
      {planning ? <PlanSheet r={r} m={m} onClose={() => setPlanning(false)} onSent={() => { setPlanning(false); onChange(); }} /> : null}
      {finishing ? <FinishSheet r={r} who={who} mine={mine} theirs={theirs} onClose={() => { setFinishing(false); onChange(); }} /> : null}
    </View>
  );
}

function PlanSheet({ r, m, onClose, onSent }) {
  const c = useTheme();
  const [place, setPlace] = useState(m.place || ''), [day, setDay] = useState(1), [mins, setMins] = useState(780), [busy, setBusy] = useState(false);
  const at = momentOf(day, mins), past = at.getTime() < Date.now();
  const send = async () => { setBusy(true); try { await meetPlan(r.id, place.trim(), at.toISOString()); haptic('success'); onSent(); setTimeout(() => toast('Sent: they’ll be asked to agree'), 80); } catch (e) { toast(e.message || String(e)); setBusy(false); } };
  return (
    <Sheet open onClose={onClose} title="Where and when" footer={<Button icon="paper-plane-outline" disabled={busy || !place.trim() || past} onPress={send}>{busy ? 'Sending…' : 'Suggest this'}</Button>}>
      <Field label="A public place" value={place} onChangeText={setPlace} maxLength={80} placeholder="Card shop, library, shopping centre food court" style={{ flexBasis: 'auto' }} />
      {looksLikeHome(place) ? <T size={12.5} style={{ color: c.gold }} testID="home-warning">Is that a home address? Pick somewhere public instead. A shop’s address is fine.</T> : null}
      <T mute size={12.5}>Day</T>
      <HScroll contentContainerStyle={{ gap: 8 }}>{dayChoices().map(([i, l]) => <Chip key={i} on={day === i} onPress={() => setDay(i)}>{l}</Chip>)}</HScroll>
      <Select label="Time" value={mins} options={TIMES} onChange={setMins} />
      {past ? <T size={12.5} style={{ color: c.gold }}>That time has already gone.</T> : null}
      <Safe />
    </Sheet>
  );
}
function Safe() {
  const c = useTheme();
  return (
    <View style={{ gap: 6, padding: 12, borderRadius: 10, backgroundColor: c.soft }}>
      <T w="semi" size={13.5}>Meeting safely</T>
      {['Meet somewhere busy, in daylight. Never at a home.', 'Tell someone where you’re going, or bring a friend.', 'Under 18? Bring a parent or guardian.', 'If anything feels off, leave. You can report them afterwards.'].map(x => <View key={x} style={{ flexDirection: 'row', gap: 8 }}><T mute size={13}>•</T><T size={13} style={{ flex: 1 }}>{x}</T></View>)}
      <Pressable onPress={() => Linking.openURL(SAFER)} accessibilityRole="link" hitSlop={6} style={{ minHeight: 36, justifyContent: 'center' }}><T size={13} w="medium" style={{ textDecorationLine: 'underline' }}>In Victoria: police Safer Exchange Sites</T></Pressable>
    </View>
  );
}

// step 1: look over their cards. step 2: your code for them, their code from them.
function FinishSheet({ r, who, mine, theirs, onClose }) {
  const c = useTheme();
  const money = r.cash || r.cash_want;
  const asks = [theirs.length ? `These are the cards we agreed: ${names(theirs)}.` : null, theirs.length ? 'I’ve looked at each one next to a real card and I’m happy it’s genuine and in the condition I expected.' : null,
    money ? `The A$${Number(money).toLocaleString('en-AU')} has been counted and handed over.` : null, `${theirs.length ? 'We’ve swapped, and I' : 'I'} have everything I agreed to get.`].filter(Boolean);
  const [ticks, setTicks] = useState({}), [step, setStep] = useState(1), [code, setCode] = useState(null), [typed, setTyped] = useState(''), [say, setSay] = useState('');
  const [iOk, setIOk] = useState(!!r.meet?.i_ok), [busy, setBusy] = useState(false), [scan, setScan] = useState(false), [done, setDone] = useState(false);
  const live = useRef(true); useEffect(() => () => { live.current = false; }, []);
  const fetchCode = async () => { try { const x = await meetCode(r.id); if (live.current) setCode({ code: x.code, until: Date.now() + x.left * 1000 }); return true; } catch (e) { if (live.current) setSay(e.message || String(e)); return false; } };
  const next = async () => { setBusy(true); setSay(''); if (await fetchCode()) setStep(2); setBusy(false); };
  // the countdown, a fresh code when it runs out, and whether they've typed ours yet
  const [, beat] = useState(0), asked = useRef(0);
  useEffect(() => {
    if (step !== 2 || done) return undefined;
    const t = setInterval(async () => {
      beat(x => x + 1);
      if (code && Date.now() > code.until && Date.now() - asked.current > 4000) { asked.current = Date.now(); fetchCode(); }
      if (iOk && Date.now() - asked.current > 3000) {
        asked.current = Date.now();
        try { const x = await myTrades(), me = [...(x.got || []), ...(x.sent || [])].find(y => y.id === r.id); if (live.current && me?.meet?.done_at) { setDone(true); haptic('success'); } } catch { /* next time */ }
      }
    }, 1000);
    return () => clearInterval(t);
  }, [step, done, code, iOk]);
  const confirm = async text => {
    const v = String(text).replace(/\D/g, ''); if (v.length !== 6 || busy) return;
    setBusy(true); setSay('');
    try { const x = await meetConfirm(r.id, v); if (!live.current) return; if (x.ok) { haptic('success'); setIOk(true); setScan(false); setTyped(''); if (x.done) setDone(true); } else { haptic(); setSay(whyText(x)); setTyped(''); } }
    catch (e) { if (live.current) setSay(e.message || String(e)); }
    if (live.current) setBusy(false);
  };
  if (done) return (
    <Sheet open onClose={onClose} title="Trade finished" footer={<Button onPress={onClose}>Done</Button>}>
      <View style={{ alignItems: 'center', gap: 10, paddingVertical: 14 }} testID="meet-done">
        <View style={{ alignSelf: 'stretch' }}><SwapFinish r={r} mine={mine} theirs={theirs} at={Date.now()} /></View>
        <T w="semi" size={16}>Both phones confirmed it</T>
        <T mute size={13.5} style={{ textAlign: 'center' }}>It now counts on both of your ships. You can update your collection from this trade.</T>
      </View>
    </Sheet>
  );
  if (step === 1) return (
    <Sheet open onClose={onClose} title="Check their cards first" footer={<Button disabled={busy || asks.some((_, i) => !ticks[i])} onPress={next}>{busy ? 'One moment…' : 'Get my code'}</Button>}>
      <T mute size={13}>Take your time, and don’t tick anything you haven’t done. Once both codes are in, the trade is finished.</T>
      {asks.map((x, i) => <Tick key={i} on={ticks[i]} onChange={v => setTicks(t => ({ ...t, [i]: v }))}>{x}</Tick>)}
      <Pressable onPress={() => { onClose(); router.push('/fakes'); }} accessibilityRole="link" hitSlop={8} style={{ minHeight: 40, justifyContent: 'center' }}><T w="semi" size={13.5}>How to spot a fake ›</T></Pressable>
      {say ? <Note tone="warn" title="Couldn’t get your code">{say}</Note> : null}
    </Sheet>
  );
  const left = code ? Math.ceil((code.until - Date.now()) / 1000) : 0;
  return (
    <Sheet open onClose={onClose} title="Swap codes">
      <View style={{ alignItems: 'center', gap: 8 }}>
        <T mute size={13}>{`Show this to ${who}`}</T>
        {code ? <QR value={qrText(code.code)} size={168} /> : null}
        <T w="bold" size={34} testID="my-code" selectable={false} style={{ letterSpacing: 3, fontVariant: ['tabular-nums'] }}>{code ? spaced(code.code) : '··· ···'}</T>
        <T mute size={12}>{left > 0 ? `New code in ${clock(left)}` : 'Getting a new code…'}</T>
      </View>
      <View style={{ height: 1, backgroundColor: c.line, marginVertical: 6 }} />
      {iOk ? <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }} testID="i-ok"><Ionicons name="checkmark-circle" size={18} color={c.up} /><T size={14} style={{ flex: 1 }}>{`Your side is confirmed. Waiting for ${who} to enter your code.`}</T></View> : <>
        <T w="semi" size={14.5}>{`Now enter the code on ${who === 'them' ? 'their' : `${who}’s`} phone`}</T>
        {scan ? <QrScan onRead={t => { const v = codeIn(t); if (!v) return false; confirm(v); setScan(false); return true; }} /> : null}
        <Field label="Their 6-digit code" value={typed} onChangeText={v => { setTyped(v); setSay(''); if (v.replace(/\D/g, '').length === 6) confirm(v); }} keyboardType="number-pad" maxLength={7} style={{ flexBasis: 'auto' }} />
        {canScan() ? <Button ghost icon={scan ? 'keypad-outline' : 'qr-code-outline'} onPress={() => setScan(s => !s)}>{scan ? 'Type it instead' : 'Scan it'}</Button> : null}
        {busy ? <T mute size={13}>Checking…</T> : null}
      </>}
      {say ? <T size={13.5} style={{ color: c.down }} testID="code-say">{say}</T> : null}
      <T mute size={12}>Only do this face to face. Never send your code in a message: it says you’re happy with their cards.</T>
    </Sheet>
  );
}

function Done({ r, m, who, mine, theirs, act, busy }) {
  const d = useData(), c = useTheme(), [sure, setSure] = useState(false), [seen, setSeen] = useState(false);
  const count = xs => xs.reduce((n, x) => n + (Number(x.qty) || 1), 0), cards = n => `${n} ${n === 1 ? 'card' : 'cards'}`;
  const move = () => act(async () => { await meetMove(r.id); setSure(false); d.refresh(); }, 'Collection updated');
  return (
    <View style={{ gap: 10, padding: 12, borderRadius: 12, backgroundColor: c.brandTint }} testID="meet-finished">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Ionicons name="checkmark-done" size={18} color={c.brand} />
        <T w="semi" size={14.5} style={{ flex: 1 }}>{`Traded in person${who === 'them' ? '' : ` with ${who}`} · ${new Date(m.done_at).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })}`}</T></View>
      {m.moved ? <T mute size={13}>Your collection is up to date. New cards are in the group “Traded for”.</T>
        : sure ? <><T size={13.5}>{[mine.length ? `This takes ${cards(count(mine))} out of your collection` : null, theirs.length ? `${mine.length ? 'and' : 'This'} adds ${cards(count(theirs))} to the group “Traded for”` : null].filter(Boolean).join(' ')}.</T>
            <View style={{ flexDirection: 'row', gap: 10 }}><Button disabled={busy} style={{ flex: 1 }} onPress={move}>Update it</Button><Button ghost disabled={busy} style={{ flex: 1 }} onPress={() => setSure(false)}>Not now</Button></View></>
        : <Button ghost icon="albums-outline" onPress={() => setSure(true)}>Update my collection</Button>}
      <Pressable onPress={() => setSeen(true)} accessibilityRole="button" hitSlop={8} style={{ minHeight: 36, justifyContent: 'center' }}><T w="semi" size={13.5}>See the swap again ›</T></Pressable>
      {seen ? <Sheet open onClose={() => setSeen(false)} title="Your swap" footer={<Button onPress={() => setSeen(false)}>Close</Button>}><SwapFinish r={r} mine={mine} theirs={theirs} at={m.done_at} /></Sheet> : null}
      <T mute size={12}>Something wrong with a card? Use Report or block below. We keep this trade’s photos for 90 days.</T>
    </View>
  );
}

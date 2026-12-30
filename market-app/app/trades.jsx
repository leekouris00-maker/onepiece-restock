// Trade requests (2 Dec 2026): what people asked you for (accept or decline with a reply), and what you asked for.
// Phone notifications for both come from restock_alerts.py. Database: supabase/2026-12-02-traders.sql.
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { nameParts } from '../src/insight';
import { Stack, router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { clean, useData, useTrack } from '../src/data';
import { useTheme } from '../src/theme';
import { Button, CardArt, Empty, Field, Note, Panel, T } from '../src/ui';
import { Screen } from '../src/screen';
import { answerTrade, cancelTrade, myTrades, placeText, useBlocks } from '../src/traders';
import { BlockedPeople, ReportLink } from '../src/tradesafety';
import { myVts, useDesk, vtStart, VT_STATUS } from '../src/desk';
import { BetaTag, useTester } from '../src/beta';
import { OfferSheet } from '../src/offersheet';
import { answerOffer, forgetShips, getShip, side } from '../src/ships';
import { MeetPanel } from '../src/meetview';
import { MyPhotos, ProofTag, TheirPhotos } from '../src/proofview';
import { fullProof, lacking } from '../src/meets';
import { useTradeList } from '../src/tradelist';
import { toast } from '../src/toast';
import { haptic } from '../src/haptic';

const when = iso => new Date(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });
const STATUS = { new: 'Waiting for an answer', accepted: 'Accepted', declined: 'Declined', cancelled: 'Cancelled' };

export default function Trades() {
  useTrack('trades');
  const d = useData(), c = useTheme();
  const [tab, setTab] = useState('got');
  const [data, setData] = useState(null), [err, setErr] = useState('');
  // 18 Dec 2026: verified trades (src/desk.js). byReq = the verified trade made from each request, if any.
  const desk = useDesk(d.session);
  const [vts, setVts] = useState([]);
  const load = useCallback(() => { myTrades().then(x => { setData(x); setErr(''); }, e => setErr(e.message)); }, []);
  const blocks = useBlocks();
  useEffect(() => { if (d.session) load(); }, [d.session?.user?.id, blocks]);
  useEffect(() => { if (d.session && desk.can) myVts().then(setVts, () => setVts([])); }, [d.session?.user?.id, desk.can]);
  const byReq = new Map(vts.filter(v => v.request_id).map(v => [v.request_id, v]));

  if (!d.session) return <Screen max={760}><Stack.Screen options={{ title: 'Trade requests' }} />
    <Panel><T mute>Sign in to send and answer trade requests.</T><Button onPress={() => router.push({ pathname: '/account', params: { back: '1' } })}>Sign in</Button></Panel></Screen>;

  const got = data?.got || [], sent = data?.sent || [];
  const waiting = got.filter(r => r.status === 'new').length;
  const list = tab === 'got' ? got : sent;
  return (
    <Screen max={760} onRefresh={load}>
      <Stack.Screen options={{ title: 'Trade requests' }} />
      <View style={{ flexDirection: 'row', gap: 22, borderBottomWidth: 1, borderBottomColor: c.line }} accessibilityRole="tablist">
        {[['got', `Received${waiting ? ` (${waiting})` : ''}`], ['sent', 'Sent']].map(([v, l]) => (
          <Pressable key={v} onPress={() => setTab(v)} accessibilityRole="tab" accessibilityState={{ selected: tab === v }}
            style={{ minHeight: 44, justifyContent: 'center', marginBottom: -1, borderBottomWidth: 2, borderBottomColor: tab === v ? c.ink : 'transparent' }}>
            <T w="medium" size={15} style={{ color: tab === v ? c.ink : c.mute }}>{l}</T>
          </Pressable>
        ))}
      </View>
      {err ? <Note tone="warn" title="Couldn’t load trade requests" style={{ marginTop: 14 }}>{err}</Note> : null}
      {!data && !err ? <T mute style={{ marginTop: 14 }}>Loading…</T> : null}
      {data && !list.length ? <View style={{ gap: 12, marginTop: 14 }}>
        <Empty>{tab === 'got' ? 'No trade requests yet. Turn on “Let people find my trade list” in My trade QR so people can find your cards.' : 'You haven’t asked anyone yet. Look up a card and check “Up for trade”, or browse Find traders.'}</Empty>
        <Button ghost icon={tab === 'got' ? 'qr-code-outline' : 'people-outline'} onPress={() => router.push(tab === 'got' ? '/tradeqr' : '/traders')}>{tab === 'got' ? 'My trade QR' : 'Find traders'}</Button>
      </View> : null}
      <View style={{ gap: 12, marginTop: 14 }}>
        {list.map(r => <Request key={r.id} r={r} got={tab === 'got'} onChange={load} desk={desk} vt={byReq.get(r.id)} />)}
      </View>
      <BlockedPeople bump={data} onChange={load} />
    </Screen>
  );
}

function Request({ r, got, onChange, desk, vt }) {
  const d = useData(), c = useTheme();
  const [reply, setReply] = useState(r.reply || ''), [busy, setBusy] = useState(false);
  const tester = useTester(d.session), offer = r.offer || [], swap = offer.length > 0;
  const [counter, setCounter] = useState(null);           // { theirs, get }: a counter-offer being put together
  // accepting says which version of the offer you were looking at; a database without that step answers the old way
  const answer = status => answerOffer(r, status, reply).catch(e => { if (e.missing) return answerTrade(r.id, status, reply); onChange(); throw e; });
  const startCounter = async () => {
    setBusy(true);
    let aboard = [];
    if (r.their_list) { try { const s = await getShip(r.their_list, true); aboard = (s?.trunks || []).flatMap(t => t.cards); } catch { /* their offer alone will do */ } }
    const have = new Set(aboard.map(x => x.id));
    setCounter({ theirs: [...aboard, ...offer.filter(x => !have.has(x.id))], get: new Map(offer.map(x => [x.id, x.qty || 1])) });
    setBusy(false);
  };
  // photos of the actual cards (src/proofview.jsx): add to mine, look at theirs
  const [proofs, setProofs] = useState(r.proofs || {}), [photo, setPhoto] = useState(null), tl = useTradeList();
  useEffect(() => setProofs(r.proofs || {}), [r]);
  const mineIds = new Set((got ? r.items : offer || []).map(x => x.id)), need = r.need || [];
  const theirGap = r.status === 'new' && r.can_meet ? lacking(got ? offer : r.items, proofs, need).length : 0;
  const done = !!r.meet?.done_at, strip = { proofs, need, on: tester && !!r.can_meet, mine: mineIds, onPhoto: setPhoto };
  const act = async (f, ok) => { setBusy(true); try { await f(); haptic('success'); toast(ok); onChange(); } catch (e) { toast(e.message || String(e)); } setBusy(false); };
  const label = r.meet?.done_at ? 'Done' : r.countered && r.status === 'declined' ? (got ? 'You countered' : 'They countered') : r.counters && r.status === 'new' ? 'Counter-offer' : STATUS[r.status] || r.status;
  const tone = r.status === 'accepted' ? c.up : r.status === 'declined' || r.status === 'cancelled' ? c.mute : c.gold;
  return (
    <Panel style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <T w="bold" size={15.5}>{got ? `${r.name || 'A OneMate collector'} wants` : `You asked ${r.name || 'a collector'}`}</T>
          <T mute size={12.5}>{[when(r.created_at), !got ? placeText(r) : null].filter(Boolean).join(' · ')}</T>
        </View>
        <T size={12.5} w="semi" style={{ color: tone }}>{label}</T>
      </View>
      <OfferCards items={r.items || []} {...strip} />
      <T size={13}>{`${sideText(d, r.items || [])}${r.cash ? ` · plus A$${Number(r.cash).toLocaleString()} cash` : ''}`}</T>
      {swap || r.cash_want ? <View style={{ gap: 8 }} testID="offered">
        <T w="semi" size={14}>{got ? 'They’re offering' : 'You offered'}</T>
        {swap ? <OfferCards items={offer} {...strip} /> : null}
        <T size={13}>{[swap ? sideText(d, offer) : 'No cards', r.cash_want ? `${got ? 'they’d like' : 'and you’d like'} A$${Number(r.cash_want).toLocaleString()} cash on top` : null].filter(Boolean).join(' · ')}</T>
      </View> : null}
      {theirGap && tester ? <T size={12.5} style={{ color: c.gold }} testID="no-photos">{`${theirGap} of their dearer cards ${theirGap === 1 ? 'has' : 'have'} no photos yet. You can’t plan to meet until ${theirGap === 1 ? 'it does' : 'they do'}.`}</T> : null}
      {r.message ? <View style={{ padding: 10, borderRadius: 10, backgroundColor: c.soft }}><T size={13.5}>{r.message}</T></View> : null}
      {got && r.their_list ? <Pressable onPress={() => router.push({ pathname: tester ? '/ship/[id]' : '/t/[id]', params: { id: r.their_list } })} accessibilityRole="link">
        <T size={13} w="semi" style={{ color: c.accent }}>{tester ? 'Step aboard their ship' : 'See their trade list'} ›</T></Pressable> : null}
      {!got && r.reply ? <View style={{ padding: 10, borderRadius: 10, backgroundColor: c.accentDim }}><T size={12} mute>Their reply</T><T size={13.5}>{r.reply}</T></View> : null}
      {got && r.status !== 'cancelled' && !r.countered && !done ? <>
        <Field label={r.status === 'new' ? 'Reply (optional): how to meet or post, or a counter-offer' : 'Your reply'} value={reply} onChangeText={setReply} multiline maxLength={600} style={{ flexBasis: 'auto' }} />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button ghost={r.status === 'accepted'} disabled={busy} icon="checkmark" onPress={() => act(() => answer('accepted'), 'Accepted: they’ll get a notification')} style={{ flex: 1 }}>{r.status === 'accepted' ? 'Update reply' : 'Accept'}</Button>
          {r.status !== 'declined' ? <Button ghost disabled={busy} onPress={() => act(() => answer('declined'), 'Declined')} style={{ flex: 1 }}>Decline</Button> : null}
        </View>
        {tester && r.status === 'new' ? <Button ghost icon="swap-horizontal" disabled={busy} onPress={startCounter}>Make a counter-offer</Button> : null}
      </> : null}
      {!got && !done && (r.status === 'new' || r.status === 'accepted') ? <View style={{ flexDirection: 'row', gap: 10 }}>
        {r.list_id ? <Button ghost icon="albums-outline" onPress={() => router.push({ pathname: '/t/[id]', params: { id: r.list_id } })} style={{ flex: 1 }}>Their list</Button> : null}
        <Button ghost danger disabled={busy} onPress={() => act(() => cancelTrade(r.id), 'Request cancelled')} style={{ flex: 1 }}>Cancel request</Button>
      </View> : null}
      {tester && r.status === 'accepted' && r.can_meet && !(vt && vt.status !== 'cancelled') ? <MeetPanel r={{ ...r, proofs }} got={got} onChange={onChange} onPhotos={setPhoto} /> : null}
      {/* an accepted request can go through OneMate: both post to us, we check every card, then send each side on */}
      {r.status === 'accepted' && desk?.can && !done ? (vt
        ? <Pressable onPress={() => router.push({ pathname: '/verified', params: { open: vt.id } })} accessibilityRole="button"
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 10, backgroundColor: pressed ? c.raise : c.soft })}>
            <Ionicons name="shield-checkmark-outline" size={18} color={c.brand} />
            <View style={{ flex: 1 }}><T w="semi" size={14}>{`Verified trade ${vt.id}`}</T><T mute size={12.5}>{VT_STATUS[vt.status] || vt.status}</T></View>
            <Ionicons name="chevron-forward" size={18} color={c.mute} />
          </Pressable>
        : <View style={{ gap: 6 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Button ghost disabled={busy} icon="shield-checkmark-outline" style={{ flex: 1 }}
                onPress={async () => { setBusy(true); try { const x = await vtStart(r.id); haptic('success'); router.push({ pathname: '/verified', params: { open: x.id } }); } catch (e) { toast(e.message || String(e)); } setBusy(false); }}>Make it a verified trade</Button>
              {!desk.open ? <BetaTag /> : null}
            </View>
            <T mute size={12}>You both post your cards to OneMate. We check every card, then send each side on. From A$8 each (Pro A$5), plus return postage.</T>
          </View>) : null}
      {got && r.status === 'accepted' && !done && !(tester && r.can_meet) ? <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
        <Ionicons name="information-circle-outline" size={15} color={c.mute} />
        <T mute size={12} style={{ flex: 1 }}>When the trade’s done, mark the cards sold or remove them in your collection so they leave your list.</T>
      </View> : null}
      {counter ? <OfferSheet open onClose={() => setCounter(null)} counter={r.id} name={r.name === 'A OneMate collector' ? null : r.name} theirs={counter.theirs}
        get={counter.get} setGet={m => setCounter(x => ({ ...x, get: m }))} giveStart={(r.items || []).map(x => [x.id, x.qty || 1])} onSent={() => { setCounter(null); onChange(); }} /> : null}
      {photo && mineIds.has(photo.id) ? <MyPhotos item={photo} proof={proofs[photo.id]} need={need.includes(photo.id)} shipName={tl.row?.ship || tl.row?.name || ''} onClose={() => { setPhoto(null); onChange(); }}
        onChange={(id, p) => { forgetShips(); setProofs(m => ({ ...m, [id]: p || undefined })); }} /> : photo ? <TheirPhotos item={photo} proof={proofs[photo.id]} onClose={() => setPhoto(null)} /> : null}
      <ReportLink target={{ rid: r.id }} name={r.name} session={d.session} onDone={onChange} />
    </Panel>
  );
}

// "3 cards · about A$120 · 1 with no price": a card nobody can price is never quietly left out
const sideText = (d, xs) => { const t = side(d, xs); return `${t.n} ${t.n === 1 ? 'card' : 'cards'} · about ${d.aud(t.value)}${t.unpriced ? ` · ${t.unpriced} with no price` : ''}`; };
function OfferCards({ items, proofs = {}, need = [], on, mine, onPhoto }) {
  const c = useTheme();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {items.slice(0, 12).map(x => (
        <Pressable key={x.id} onPress={() => x.card && router.push({ pathname: '/card/[k]', params: { k: x.card } })} style={{ width: 64, gap: 2 }}>
          <CardArt k={x.card} num={x.num} width={64} qty={x.qty > 1 ? x.qty : undefined} />
          {on ? <ProofTag proof={proofs[x.id]} need={need.includes(x.id)} mine={mine.has(x.id)} name={clean(x.name)} onPress={() => onPhoto(x)} style={{ position: 'absolute', top: 60, left: 3 }} /> : null}
          <T size={11} numberOfLines={1}>{nameParts(clean(x.name))[0]}</T>
          {on && need.includes(x.id) && !fullProof(proofs[x.id]) ? <T size={10.5} style={{ color: c.gold }}>{mine.has(x.id) ? 'Add photos' : 'No photos'}</T> : null}
        </Pressable>
      ))}
    </View>
  );
}

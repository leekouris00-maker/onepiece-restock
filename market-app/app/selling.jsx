// Store manager (29 Nov 2026, owner only): buy requests to answer, and every listing (on sale, drafts, sold).
import React, { useCallback, useEffect, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Image } from 'expo-image';
import { clean, useData } from '../src/data';
import { useTheme } from '../src/theme';
import { Button, CardArt, Chip, Empty, Loading, Note, Panel, T, ago } from '../src/ui';
import { ChipRow, Screen, Title } from '../src/screen';
import { ownerPayments, ownerRequests, setListingStatus, setPaymentStatus, setRequestStatus, storePhoto, useListings, storeReady } from '../src/store';
import { listingPrice } from '../src/buy';
import { usePlan } from '../src/earn';
import { toast } from '../src/toast';

export default function Selling() {
  const d = useData(), c = useTheme(), plan = usePlan(d.session);
  const { all, reload } = useListings();
  const [tab, setTab] = useState('requests');
  const [reqs, setReqs] = useState(null), [err, setErr] = useState('');
  const [paid, setPaid] = useState([]);
  const load = () => {
    ownerRequests().then(r => { setReqs(r); setErr(''); }, e => { setErr(e.message); setReqs([]); });
    ownerPayments().then(setPaid, () => setPaid([]));
  };
  useFocusEffect(useCallback(() => { if (d.session) { load(); reload(); } }, [d.session]));
  if (!d.session) return <Screen><Empty>Sign in with the owner account.</Empty></Screen>;
  if (plan.owner === false) return <Screen><Note tone="warn" title="Only the owner can see this" /></Screen>;
  const open = (reqs || []).filter(r => r.status === 'new');
  const toSend = paid.filter(p => p.status === 'paid');
  const addr = a => (a ? [a.line1, a.line2, [a.city, a.state, a.postal_code].filter(Boolean).join(' '), a.country !== 'AU' ? a.country : null].filter(Boolean).join(', ') : '');
  const lists = { live: all.filter(x => x.status === 'live'), hidden: all.filter(x => x.status === 'hidden'), sold: all.filter(x => x.status === 'sold') };
  const reqAct = (r, status, label) => setRequestStatus(r.id, status).then(() => { load(); toast(label, { action: { label: 'Undo', onPress: () => setRequestStatus(r.id, r.status).then(load) } }); }, e => toast(e.message));
  const reply = r => {
    const sub = encodeURIComponent(`Your request: ${clean(r.title)}`);
    const body = encodeURIComponent(`Hi,\n\nThanks for your ${r.offer ? `offer of ${listingPrice(r.offer)}` : 'message'} about ${clean(r.title)} (${listingPrice(r.price)}).\n\n`);
    Linking.openURL(`mailto:${r.email}?subject=${sub}&body=${body}`);
    if (r.status === 'new') setRequestStatus(r.id, 'replied').then(load, () => {});
  };

  return (
    <Screen onRefresh={() => { load(); reload(); }} max={900}>
      <Title right={<Chip on onPress={() => router.push({ pathname: '/sell', params: { id: 'new' } })}>New listing</Chip>}
        sub={`${lists.live.length} on sale · ${open.length} new ${open.length === 1 ? 'request' : 'requests'}${toSend.length ? ` · ${toSend.length} to post` : ''}`}>Store manager</Title>
      {err ? <Note tone="warn" title="Couldn’t load requests">{err}</Note> : null}
      <ChipRow style={{ marginVertical: 10 }}>
        {[['requests', `Requests ${open.length || ''}`], ...(paid.length ? [['paid', `Paid ${toSend.length || ''}`]] : []), ['live', `On sale ${lists.live.length}`], ['hidden', `Drafts ${lists.hidden.length}`], ['sold', `Sold ${lists.sold.length}`]]
          .map(([v, l]) => <Chip key={v} on={tab === v} onPress={() => setTab(v)}>{l.trim()}</Chip>)}
      </ChipRow>
      {tab === 'paid' ? <View style={{ gap: 10 }}>{paid.map(p => (
          <Panel key={p.session_id} style={{ opacity: p.status === 'paid' ? 1 : 0.6 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
              <T w="semi" size={14.5} style={{ flex: 1 }} numberOfLines={2}>{clean(p.title || 'Listing')}</T>
              <T w="bold" size={15} style={{ color: c.accent }}>{listingPrice(p.amount || 0)}</T>
            </View>
            <T size={14}>{p.name || 'No name given'}</T>
            {p.address ? <T size={13.5}>{addr(p.address)}</T> : <T mute size={13}>No address collected: turn on shipping address in the Stripe payment link.</T>}
            <T mute size={12.5}>{`${p.email || ''} · paid ${ago(String(p.paid_at).slice(0, 10))} · ${p.status === 'paid' ? 'to post' : p.status}`}</T>
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              {p.status === 'paid' ? <Chip on onPress={() => setPaymentStatus(p.session_id, 'sent').then(() => { load(); toast('Marked posted', { action: { label: 'Undo', onPress: () => setPaymentStatus(p.session_id, 'paid').then(load) } }); }, e => toast(e.message))}>Posted</Chip>
                : <Chip onPress={() => setPaymentStatus(p.session_id, 'paid').then(load, e => toast(e.message))}>Not posted yet</Chip>}
              {p.email ? <Chip onPress={() => Linking.openURL(`mailto:${p.email}?subject=${encodeURIComponent('Your order: ' + clean(p.title || ''))}`)}>Email buyer</Chip> : null}
            </View>
          </Panel>))}</View>
        : tab === 'requests' ? (reqs == null ? <Loading rows={3} /> : !reqs.length ? <Empty>No requests yet. When someone asks about a listing you get a phone notification (if notifications are on) and it shows here.</Empty>
        : <View style={{ gap: 10 }}>{reqs.map(r => (
            <Panel key={r.id} style={{ opacity: r.status === 'new' ? 1 : 0.65 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
                <T w="semi" size={14.5} style={{ flex: 1 }} numberOfLines={2}>{clean(r.title)}</T>
                <T mute size={12.5}>{ago(String(r.created_at).slice(0, 10))}</T>
              </View>
              <T size={14}>{r.offer ? <T w="bold" size={14} style={{ color: c.accent }}>{`Offer ${listingPrice(r.offer)}`}</T> : null}{r.offer ? ` (asking ${listingPrice(r.price)})` : `Asking ${listingPrice(r.price)}`}{r.qty > 1 ? ` · wants ${r.qty}` : ''}</T>
              {r.message ? <T size={14} style={{ lineHeight: 20 }}>“{r.message}”</T> : null}
              <T mute size={12.5}>{r.email}</T>
              <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                <Chip on onPress={() => reply(r)}>Reply by email</Chip>
                {r.status !== 'done' ? <Chip onPress={() => reqAct(r, 'done', 'Marked done')}>Done</Chip> : null}
                {r.status === 'new' ? <Chip onPress={() => reqAct(r, 'declined', 'Declined')}>Decline</Chip> : null}
                <Chip onPress={() => router.push({ pathname: '/listing/[id]', params: { id: r.listing_id } })}>Listing</Chip>
              </View>
            </Panel>))}</View>)
        : !lists[tab].length ? <Empty>{tab === 'live' ? 'Nothing on sale. Open an item in your collection and tap “Sell this in your store”, or press New listing.' : 'Nothing here.'}</Empty>
        : <View style={{ gap: 6 }}>{lists[tab].map(x => (
            <Pressable key={x.id} onPress={() => router.push({ pathname: '/sell', params: { id: x.id } })} accessibilityRole="button"
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, borderRadius: 8, backgroundColor: pressed ? c.raise : c.panel })}>
              {x.photos?.[0] ? <View style={{ width: 40, aspectRatio: 63 / 88, borderRadius: 4, overflow: 'hidden', backgroundColor: c.raise }}>
                  <Image alt="Photo of the card" source={{ uri: storePhoto(x.photos[0]) }} style={{ width: '100%', height: '100%' }} contentFit="cover" loading="eager" /></View>
                : <CardArt k={x.k} width={40} />}
              <View style={{ flex: 1, minWidth: 0 }}>
                <T w="semi" size={14} numberOfLines={1}>{clean(x.title)}</T>
                <T mute size={12.5}>{[x.grade || x.cond, x.lang, `×${x.qty}`, x.pay_link ? 'Buy now on' : 'Requests only'].filter(Boolean).join(' · ')}</T>
              </View>
              <T w="bold" size={15}>{listingPrice(x.price)}</T>
              {tab === 'live' ? <Chip onPress={() => setListingStatus(x.id, 'sold').then(() => toast('Marked sold', { action: { label: 'Undo', onPress: () => setListingStatus(x.id, 'live') } }), e => toast(e.message))}>Sold</Chip>
                : <Chip onPress={() => setListingStatus(x.id, 'live').then(() => toast('On sale'), e => toast(e.message))}>Sell</Chip>}
            </Pressable>))}</View>}
      {!storeReady() && reqs != null && err ? <Note tone="warn" title="One database step" style={{ marginTop: 14 }}>Run market-app/supabase/2026-11-29-earn.sql in Supabase › SQL Editor.</Note> : null}
      <Button ghost icon="file-tray-full-outline" onPress={() => router.push('/desk')} style={{ marginTop: 18 }}>Trade desk: verified trades and consignments</Button>
      <Button ghost onPress={() => router.push('/store')} style={{ marginTop: 10 }}>See the store as buyers do</Button>
    </Screen>
  );
}

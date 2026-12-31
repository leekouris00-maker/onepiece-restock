// One thing for sale in our store (29 Nov 2026): photos, price against the market, Buy now or Ask to buy.
import React, { useEffect, useState } from 'react';
import { Linking, ScrollView, View, useWindowDimensions } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import { clean, track, useData, useTrack } from '../../src/data';
import { useTheme } from '../../src/theme';
import { Button, CardArt, Chip, Empty, Field, Loading, Note, Panel, Stat, T } from '../../src/ui';
import { askToBuy, myRequests, payLink, setListingStatus, storePhoto, useListings, KIND_NAMES } from '../../src/store';
import { listingPrice } from '../../src/buy';
import { usePlan } from '../../src/earn';
import { toast } from '../../src/toast';
import { haptic } from '../../src/haptic';
import { TcgCredit } from '../../src/credit';
import { HScroll } from '../../src/hscroll';

const STATUS = { new: 'Sent, waiting for a reply', replied: 'Replied: check your email', done: 'Done', declined: 'Not this time' };

export default function Listing() {
  const { id } = useLocalSearchParams();
  const d = useData(), c = useTheme(), plan = usePlan(d.session);
  const { width } = useWindowDimensions();
  const { all, loaded } = useListings();
  useTrack('listing');
  const x = all.find(y => y.id === id);
  const [ask, setAsk] = useState(false), [msg, setMsg] = useState(''), [offer, setOffer] = useState(''), [qty, setQty] = useState('1');
  const [busy, setBusy] = useState(false), [err, setErr] = useState(''), [mine, setMine] = useState(null);
  useEffect(() => { if (d.session && x) myRequests().then(l => setMine(l.find(r => r.listing_id === x.id) || null)); }, [d.session, x?.id]);
  if (!x) return loaded ? <Empty>This one isn’t for sale any more.</Empty> : <Loading rows={4} style={{ padding: 18 }} />;
  const card = d.card(x.k), market = card?.m != null ? card.m * d.fx : null;
  const w = Math.min(width, 820) - 40, photoW = Math.min(w, 320);
  const sold = x.status !== 'live' || x.qty < 1;
  const pay = payLink(x);
  const send = async () => {
    setErr('');
    const o = offer.trim() ? Number(offer.replace(/[^0-9.]/g, '')) : null;
    if (offer.trim() && (!o || o <= 0)) return setErr('Check the offer');
    if (!msg.trim() && !o) return setErr('Write a message or make an offer');
    setBusy(true);
    try {
      await askToBuy(x.id, msg.trim(), o, Math.max(1, parseInt(qty, 10) || 1));
      track('store_ask'); haptic('success');
      setAsk(false); setMine({ status: 'new', offer: o, message: msg.trim() });
      toast('Sent. You’ll get a reply by email.');
    } catch (e) { setErr(e.message || String(e)); } finally { setBusy(false); }
  };
  const ownerAct = (status, done) => setListingStatus(x.id, status).then(() => toast(done, { action: { label: 'Undo', onPress: () => setListingStatus(x.id, x.status).catch(e => toast(e.message)) } }), e => toast(e.message));

  return (
    <ScrollView contentContainerStyle={{ padding: 18, paddingTop: 8, paddingBottom: 60, maxWidth: 820, width: '100%', alignSelf: 'center', gap: 14 }} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: 'Our store' }} />
      {x.photos?.length ? <HScroll contentContainerStyle={{ gap: 12 }}>
          {x.photos.map(p => (
            <View key={p} style={{ width: photoW, aspectRatio: 63 / 88, borderRadius: 8, overflow: 'hidden', backgroundColor: c.raise }}>
              <Image alt="Photo of the card" source={{ uri: storePhoto(p) }} style={{ width: '100%', height: '100%' }} contentFit="cover" loading="eager" priority="high" />
            </View>))}
        </HScroll>
        : <View style={{ alignItems: 'center' }}><CardArt k={x.k} num={x.title.slice(0, 18)} width={Math.min(photoW, 240)} big /></View>}
      <View style={{ gap: 4 }}>
        <T mute size={13}>{[KIND_NAMES[x.kind], x.grade || x.cond, x.lang, card?.num].filter(Boolean).join(' · ')}</T>
        <T serif size={clean(x.title).length > 40 ? 22 : 27}>{clean(x.title)}</T>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 10, marginTop: 4 }}>
          <T head size={32} style={{ color: sold ? c.mute : c.accent }}>{listingPrice(x.price)}</T>
          <T mute size={13}>{sold ? 'Sold' : x.qty > 1 ? `${x.qty} available` : 'Only one'}</T>
        </View>
      </View>
      {market ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        <Stat label="TCGplayer market" value={'A$' + Math.round(market).toLocaleString()} />
        <Stat label="Ours" value={market > x.price ? `${Math.round((1 - x.price / market) * 100)}% under` : market < x.price * 0.97 ? `${Math.round((x.price / market - 1) * 100)}% over` : 'At market'}
          tone={market > x.price ? c.up : null} />
      </View> : null}
      {market ? <TcgCredit style={{ marginTop: 0 }} /> : null}
      {x.note ? <Panel><T size={14.5} style={{ lineHeight: 21 }}>{x.note}</T></Panel> : null}
      {card ? <Chip onPress={() => router.push({ pathname: '/card/[k]', params: { k: card.k } })} style={{ alignSelf: 'flex-start' }}>Price history and eBay sales</Chip> : null}

      {sold ? <Note title="Sold">Have a look at what else is in the store.</Note>
        : <View style={{ gap: 10 }}>
            {pay ? <Button icon="card-outline" onPress={() => { track('store_pay'); Linking.openURL(pay); }}>{`Buy now · ${listingPrice(x.price)}`}</Button> : null}
            {mine && mine.status === 'new' && !ask ? <Note tone="info" title={STATUS.new} action="Change" onAction={() => { setMsg(mine.message || ''); setOffer(mine.offer ? String(mine.offer) : ''); setAsk(true); }}>
                {mine.offer ? `Your offer: ${listingPrice(mine.offer)}. ` : ''}You’ll get a reply at {d.session?.user?.email}.</Note>
              : mine && !ask ? <Note title={STATUS[mine.status] || mine.status} /> : null}
            {!ask && !(mine && mine.status === 'new') ? <Button ghost={!!pay} onPress={() => (d.session ? setAsk(true) : router.push({ pathname: '/account', params: { back: '1' } }))}>
              {d.session ? (pay ? 'Ask a question or make an offer' : 'Ask to buy or make an offer') : 'Sign in to ask about this'}</Button> : null}
            {ask ? <Panel title="Ask about this">
              <T mute size={13}>Goes straight to the seller. The reply comes to {d.session?.user?.email}.</T>
              {err ? <T size={14} style={{ color: c.down }}>{err}</T> : null}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
                <Field label="Message" value={msg} onChangeText={setMsg} multiline style={{ flexBasis: '100%' }}
                  placeholder={`Hi, is this still available? I can pick up / I'm in …`} />
                <Field label="Your offer, A$ (optional)" value={offer} onChangeText={setOffer} keyboardType="decimal-pad" placeholder={String(Math.round(x.price))} />
                {x.qty > 1 ? <Field label="How many" value={qty} onChangeText={setQty} keyboardType="number-pad" /> : null}
              </View>
              <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
                <Button disabled={busy} onPress={send} style={{ flexGrow: 1 }}>{busy ? 'Sending…' : 'Send'}</Button>
                <Button ghost onPress={() => setAsk(false)}>Cancel</Button>
              </View>
            </Panel> : null}
          </View>}

      {plan.owner ? <Panel title="Owner">
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          <Chip on onPress={() => router.push({ pathname: '/sell', params: { id: x.id } })}>Edit</Chip>
          {x.status === 'live' ? <Chip onPress={() => ownerAct('sold', 'Marked sold')}>Mark sold</Chip> : <Chip onPress={() => ownerAct('live', 'Back on sale')}>Put on sale</Chip>}
          {x.status === 'live' ? <Chip onPress={() => ownerAct('hidden', 'Hidden from the store')}>Hide</Chip> : null}
          <Chip onPress={() => router.push('/selling')}>Requests</Chip>
        </View>
      </Panel> : null}
    </ScrollView>
  );
}

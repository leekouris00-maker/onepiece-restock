// Sell in your store (29 Nov 2026): make or edit one listing. Owner only (the database checks too).
// Opened from a collection item ("Sell this in your store"), a card page, or Store manager > New listing.
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import Ionicons from '@expo/vector-icons/Ionicons';
import { clean, useData } from '../src/data';
import { useTheme } from '../src/theme';
import { Button, CardArt, Choice, Empty, Field, Note, T } from '../src/ui';
import { pickPhoto } from '../src/photo';
import { saveListing, setListingStatus, storePhoto, uploadListingPhoto, useListings } from '../src/store';
import { usePlan } from '../src/earn';
import { toast } from '../src/toast';
import { haptic } from '../src/haptic';

const num = v => (v === '' || v == null ? null : Number(String(v).replace(',', '.').replace(/[^0-9.]/g, '')));
const GRADED = /^(PSA|BGS|CGC|TAG|SGC|Other graded)/;

export default function Sell() {
  const { id, owned: ownedId, card: cardKey } = useLocalSearchParams();
  const d = useData(), c = useTheme(), plan = usePlan(d.session);
  const { all } = useListings();
  const existing = id && id !== 'new' ? all.find(x => x.id === id) : null;
  const o = ownedId ? d.owned.find(x => x.id === ownedId) : null;
  const card = d.card(existing?.k || o?.card || cardKey);
  const start = useMemo(() => {
    if (existing) return { ...existing, price: String(existing.price), qty: String(existing.qty), photos: existing.photos || [], note: existing.note || '', pay_link: existing.pay_link || '' };
    const v = o ? d.ownVal(o).a : card?.m != null ? card.m * d.fx : null;
    const graded = o && GRADED.test(o.cond || '');
    return { title: o?.name || (card ? clean(card.n) : ''), k: card?.k || null, owned_id: o?.id || null,
      kind: graded ? 'graded' : o?.kind === 'Sealed' || card?.t === 'sealed' ? 'sealed' : card || o ? 'single' : 'other',
      cond: graded ? '' : o?.cond === 'Sealed' || card?.t === 'sealed' ? 'Sealed' : 'Near mint', grade: graded ? o.cond : '',
      lang: o?.lang || card?.lang || 'EN', price: v ? String(Math.round(v)) : '', qty: String(o?.qty || 1), photos: [], note: '', pay_link: '', status: 'live' };
  }, [existing?.id, o?.id, card?.k]);
  const [f, setF] = useState(start);
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState('');
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));
  if (!d.session) return <Empty>Sign in with the owner account to sell here.</Empty>;
  if (id && id !== 'new' && !existing) return <Empty>Loading…</Empty>;
  const market = card?.m != null ? card.m * d.fx : o ? d.ownVal(o).a : null;

  const addPhoto = () => pickPhoto(async uri => {
    if (f.photos.length >= 4) { toast('Four photos at most'); return; }
    setBusy(true); setMsg('');
    try { const p = await uploadListingPhoto(uri); setF(x => ({ ...x, photos: [...x.photos, p] })); } catch (e) { setMsg(e.message || String(e)); } finally { setBusy(false); }
  });
  const save = async status => {
    setMsg('');
    const price = num(f.price), qty = parseInt(f.qty, 10);
    if (!f.title.trim()) return setMsg('Give it a title');
    if (!price || price <= 0) return setMsg('Set a price in A$');
    if (f.pay_link && !/^https:\/\//.test(f.pay_link.trim())) return setMsg('The payment link should start with https://');
    setBusy(true);
    try {
      const was = existing ? { ...existing } : null;
      const lid = await saveListing({ id: existing?.id || null, k: f.k || card?.k || null, owned_id: f.owned_id || null, title: f.title.trim(), kind: f.kind,
        cond: f.kind === 'graded' ? null : f.cond || null, grade: f.kind === 'graded' ? f.grade || null : null, lang: f.lang || null, price,
        qty: isNaN(qty) ? 1 : Math.max(0, qty), photos: f.photos, note: f.note.trim() || null, pay_link: f.pay_link.trim() || null, status: status || f.status || 'live' });
      haptic('success');
      toast(existing ? 'Listing saved' : status === 'hidden' ? 'Saved as a draft' : 'Listed in your store', {
        action: { label: 'Undo', onPress: () => (was ? saveListing(was) : setListingStatus(lid, 'deleted')).then(() => toast('Undone'), e => toast(e.message)) } });
      if (router.canGoBack()) router.back(); else router.replace('/selling');
    } catch (e) { setMsg(e.message || String(e)); } finally { setBusy(false); }
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 60, maxWidth: 820, width: '100%', alignSelf: 'center', gap: 14 }} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: existing ? 'Edit listing' : 'Sell in your store' }} />
      {plan.owner === false ? <Note tone="warn" title="Only the owner can sell here">Sign in with the owner account (Profile › Settings › Owner stats sets who that is).</Note> : null}
      <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
        {f.photos.map(p => (
          <View key={p} style={{ width: 96 }}>
            <View style={{ width: 96, aspectRatio: 63 / 88, borderRadius: 8, overflow: 'hidden', backgroundColor: c.raise }}>
              <Image source={{ uri: storePhoto(p) }} style={{ width: '100%', height: '100%' }} contentFit="cover" loading="eager" />
            </View>
            <Pressable onPress={() => set('photos', f.photos.filter(x => x !== p))} hitSlop={6} accessibilityLabel="Remove photo"
              style={{ position: 'absolute', top: 4, right: 4, width: 24, height: 24, borderRadius: 12, backgroundColor: 'rgba(10,13,11,0.85)', alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="close" size={15} color={c.ink} />
            </Pressable>
          </View>
        ))}
        {!f.photos.length && card ? <CardArt k={card.k} num={card.num} width={96} /> : null}
        {f.photos.length < 4 ? <Pressable onPress={addPhoto} disabled={busy} accessibilityRole="button" accessibilityLabel="Add a photo"
          style={({ pressed }) => ({ width: 96, aspectRatio: 63 / 88, borderRadius: 8, borderWidth: 1, borderStyle: 'dashed', borderColor: c.mute, alignItems: 'center', justifyContent: 'center', gap: 4, opacity: pressed || busy ? 0.6 : 1 })}>
          <Ionicons name="camera-outline" size={22} color={c.mute} />
          <T mute size={12}>{busy ? 'Adding…' : 'Add photo'}</T>
        </Pressable> : null}
      </View>
      <T mute size={12.5}>{f.photos.length ? 'Your photos show to buyers, first one on the tile.' : card ? 'No photo yet: buyers see the TCGplayer picture. Real photos sell better, front and back.' : 'Add a photo so buyers can see it.'}</T>
      {msg ? <T size={14} style={{ color: c.down }}>{msg}</T> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        <Field label="Title" value={f.title} onChangeText={x => set('title', x)} style={{ flexBasis: '100%' }} />
        <Field label="Price each (A$)" value={f.price} onChangeText={x => set('price', x)} keyboardType="decimal-pad"
          placeholder={market ? String(Math.round(market)) : ''} />
        <Field label="How many" value={f.qty} onChangeText={x => set('qty', x)} keyboardType="number-pad" />
        {market ? <T mute size={12.5} style={{ flexBasis: '100%' }}>{`Market about A$${Math.round(market).toLocaleString()} each`}{num(f.price) ? ` · you're asking ${Math.round((num(f.price) / market) * 100)}%` : ''}</T> : null}
        <Choice label="Kind" value={f.kind} onChange={x => set('kind', x)} options={[['single', 'Single'], ['graded', 'Graded'], ['sealed', 'Sealed'], ['other', 'Other']]} />
        {f.kind === 'graded'
          ? <Field label="Grade" value={f.grade} onChangeText={x => set('grade', x)} placeholder="PSA 10, BGS 9.5…" />
          : <Choice label="Condition" value={f.cond} onChange={x => set('cond', x)} options={f.kind === 'sealed' ? ['Sealed', 'Damaged box'] : ['Near mint', 'Lightly played', 'Played', 'Damaged']} />}
        <Choice label="Language" value={f.lang} onChange={x => set('lang', x)} options={['EN', 'JP', 'CN', 'KR']} />
        <Field label="Notes for buyers" value={f.note} onChangeText={x => set('note', x)} style={{ flexBasis: '100%' }} multiline
          placeholder="Pulled from a fresh pack, sleeved straight away. Ships tracked from Melbourne." />
        <Field label="Stripe payment link (optional)" value={f.pay_link} onChangeText={x => set('pay_link', x)} autoCapitalize="none" style={{ flexBasis: '100%' }}
          placeholder="https://buy.stripe.com/…" />
        <T mute size={12} style={{ flexBasis: '100%' }}>With a payment link, buyers see “Buy now” and pay straight away. Without one they send you a request and you sort payment together.</T>
      </View>
      <Button disabled={busy} onPress={() => save('live')}>{existing ? (existing.status === 'live' ? 'Save' : 'Save and put on sale') : 'List it for sale'}</Button>
      {!existing || existing.status !== 'live' ? <Button ghost disabled={busy} onPress={() => save('hidden')}>Save as a draft</Button> : null}
      {existing && existing.status === 'live' ? <Button ghost disabled={busy} onPress={() => save('sold')}>Mark sold</Button> : null}
    </ScrollView>
  );
}

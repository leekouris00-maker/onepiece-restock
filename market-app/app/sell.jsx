// Sell in your store (29 Nov 2026): make or edit one listing. Owner only (the database checks too).
// Opened from a collection item ("Sell this in your store"), a card page, or Store manager > New listing.
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import Ionicons from '@expo/vector-icons/Ionicons';
import { clean, useData } from '../src/data';
import { useTheme } from '../src/theme';
import { Button, CardArt, Chip, Choice, Empty, Field, Loading, Note, SearchBar, Sheet, T } from '../src/ui';
import { pickPhoto } from '../src/photo';
import { saveListing, setListingStatus, storePhoto, uploadListingPhoto, useListings } from '../src/store';
import { usePlan } from '../src/earn';
import { ownerConsign } from '../src/desk';
import { toast } from '../src/toast';
import { haptic } from '../src/haptic';
import { HScroll } from '../src/hscroll';
import { pressed } from '../src/a11y';
import { priceOf } from '../src/shown';
const num = v => (v === '' || v == null ? null : Number(String(v).replace(',', '.').replace(/[^0-9.]/g, '')));
const GRADED = /^(PSA|BGS|CGC|TAG|SGC|Other graded)/;

export default function Sell() {
  // consign…: opened from Trade desk for a consigned card (18 Dec 2026): the form starts from that card, and the
  // consignment is marked "listed" with this listing once it's saved
  const { id, owned: ownedId, card: cardKey, consign, ctitle, ck, cprice, ccond, clang } = useLocalSearchParams();
  const d = useData(), c = useTheme(), plan = usePlan(d.session);
  const { all } = useListings();
  const existing = id && id !== 'new' ? all.find(x => x.id === id) : null;
  const o = ownedId ? d.owned.find(x => x.id === ownedId) : null;
  const card = d.card(existing?.k || o?.card || cardKey || ck);
  // the form filled from a collection item and/or a catalogue card
  const blank = (o, card) => {
    const v = o ? d.ownVal(o).a : priceOf(card) != null ? priceOf(card) * d.fx : null;
    const graded = o && GRADED.test(o.cond || '');
    return { title: o ? clean(o.name) : card ? clean(card.n) : '', k: card?.k || null, owned_id: o?.id || null,
      kind: graded ? 'graded' : o?.kind === 'Sealed' || card?.t === 'sealed' ? 'sealed' : card || o ? 'single' : 'other',
      cond: graded ? '' : o?.cond === 'Sealed' || card?.t === 'sealed' ? 'Sealed' : 'Near mint', grade: graded ? o.cond : '',
      lang: o?.lang || card?.lang || 'EN', price: v ? String(Math.round(v)) : '', qty: String(o?.qty || 1), photos: [], note: '', pay_link: '', status: 'live' };
  };
  const start = useMemo(() => {
    if (existing) return { ...existing, price: String(existing.price), qty: String(existing.qty), photos: existing.photos || [], note: existing.note || '', pay_link: existing.pay_link || '' };
    if (consign) {
      const graded = GRADED.test(ccond || '');
      return { ...blank(null, card), title: ctitle || (card ? clean(card.n) : ''), k: card?.k || null, kind: graded ? 'graded' : 'single', cond: graded ? '' : 'Near mint', grade: graded ? ccond : '',
        lang: clang || card?.lang || 'EN', price: cprice || '', qty: '1', note: `Sold on consignment for a OneMate member. Checked by us. Ref ${consign}.` };
    }
    return blank(o, card);
  }, [existing?.id, o?.id, card?.k, consign]);
  const [f, setF] = useState(start);
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState('');
  const [touched, setTouched] = useState(false), [picking, setPicking] = useState(false);
  const set = (k, v) => { setTouched(true); setF(x => ({ ...x, [k]: v })); };
  // the collection / listings often arrive after the page opens: fill the form then, unless you've started typing
  useEffect(() => { if (!touched) setF(start); }, [start]);
  const pick = item => {
    const ic = item.card ? d.card(item.card) : null;
    setF(x => ({ ...blank(item, ic), photos: x.photos, note: x.note, pay_link: x.pay_link }));
    setTouched(true); setPicking(false); setMsg(''); haptic();
  };
  const linked = f.owned_id ? d.owned.find(x => x.id === f.owned_id) : null;
  const shown = d.card(f.k) || card;
  if (!d.session) return <Empty>Sign in with the owner account to sell here.</Empty>;
  if (plan.ready && !plan.owner) return <Empty>Only the owner can sell here.</Empty>;
  if (id && id !== 'new' && !existing) return <Loading rows={4} style={{ padding: 18 }} />;
  const market = priceOf(shown) != null ? priceOf(shown) * d.fx : linked ? d.ownVal(linked).a : null;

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
      const lid = await saveListing({ id: existing?.id || null, k: f.owned_id ? f.k : f.k || card?.k || null, owned_id: f.owned_id || null, title: f.title.trim(), kind: f.kind,
        cond: f.kind === 'graded' ? null : f.cond || null, grade: f.kind === 'graded' ? f.grade || null : null, lang: f.lang || null, price,
        qty: isNaN(qty) ? 1 : Math.max(0, qty), photos: f.photos, note: f.note.trim() || null, pay_link: f.pay_link.trim() || null, status: status || f.status || 'live' });
      if (consign && !existing) await ownerConsign(consign, 'list', lid).catch(e => toast(`Listed, but the consignment wasn’t updated: ${e.message}`));
      haptic('success');
      toast(existing ? 'Listing saved' : status === 'hidden' ? 'Saved as a draft' : 'Listed in your store', {
        action: { label: 'Undo', onPress: () => (was ? saveListing(was) : setListingStatus(lid, 'deleted')).then(() => toast('Undone'), e => toast(e.message)) } });
      if (router.canGoBack()) router.back(); else router.replace('/selling');
    } catch (e) { setMsg(e.message || String(e)); } finally { setBusy(false); }
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 18, paddingTop: 8, paddingBottom: 60, maxWidth: 820, width: '100%', alignSelf: 'center', gap: 14 }} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: existing ? 'Edit listing' : 'Sell in your store' }} />
      {consign && !existing ? <Note title={`Consignment ${consign}`}>Add your own photos of the card (front and back). Saving this marks the consignment as on sale.</Note> : null}
      {!existing && !consign ? (
        <Pressable onPress={() => setPicking(true)} accessibilityRole="button" accessibilityLabel={linked ? 'Change the collection item' : 'Pick from your collection'}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 50, paddingHorizontal: 14, borderRadius: 12, backgroundColor: pressed ? c.raise : c.soft })}>
          <Ionicons name={linked ? 'link-outline' : 'albums-outline'} size={19} color={c.accent} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <T w="semi" size={14} numberOfLines={1}>{linked ? `From your collection: ${clean(linked.name)}` : 'Pick from your collection'}</T>
            <T mute size={12} numberOfLines={1}>{linked ? 'Tap to pick something else' : 'Fills in the title, price, condition and how many'}</T>
          </View>
          <Ionicons name="chevron-forward" size={18} color={c.mute} />
        </Pressable>
      ) : null}
      <PickOwned open={picking} onClose={() => setPicking(false)} onPick={pick} current={f.owned_id} listed={all} />
      <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
        {f.photos.map(p => (
          <View key={p} style={{ width: 96 }}>
            <View style={{ width: 96, aspectRatio: 63 / 88, borderRadius: 8, overflow: 'hidden', backgroundColor: c.raise }}>
              <Image alt="Photo of the card" source={{ uri: storePhoto(p) }} style={{ width: '100%', height: '100%' }} contentFit="cover" loading="eager" />
            </View>
            <Pressable onPress={() => set('photos', f.photos.filter(x => x !== p))} hitSlop={6} accessibilityLabel="Remove photo"
              style={{ position: 'absolute', top: 4, right: 4, width: 24, height: 24, borderRadius: 12, backgroundColor: 'rgba(10,13,11,0.85)', alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="close" size={15} color={c.ink} />
            </Pressable>
          </View>
        ))}
        {!f.photos.length && (shown || linked) ? <CardArt k={shown?.k || linked?.card} photo={linked ? d.ownPhoto(linked) : null} num={shown?.num || linked?.num} width={96} /> : null}
        {f.photos.length < 4 ? <Pressable onPress={addPhoto} disabled={busy} accessibilityRole="button" accessibilityLabel="Add a photo"
          style={({ pressed }) => ({ width: 96, aspectRatio: 63 / 88, borderRadius: 8, borderWidth: 1, borderStyle: 'dashed', borderColor: c.mute, alignItems: 'center', justifyContent: 'center', gap: 4, opacity: pressed || busy ? 0.6 : 1 })}>
          <Ionicons name="camera-outline" size={22} color={c.mute} />
          <T mute size={12}>{busy ? 'Adding…' : 'Add photo'}</T>
        </Pressable> : null}
      </View>
      <T mute size={12.5}>{f.photos.length ? 'Your photos show to buyers, first one on the tile.' : shown ? 'No photo yet: buyers see the TCGplayer picture. Real photos sell better, front and back.' : 'Add a photo so buyers can see it.'}</T>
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

// Choose one collection item to sell: search, group chips, most valuable first. Items already in the store say so.
function PickOwned({ open, onClose, onPick, current, listed }) {
  const d = useData(), c = useTheme();
  const { width } = useWindowDimensions();
  const [q, setQ] = useState(''), [group, setGroup] = useState(null);
  const live = useMemo(() => (d.owned || []).filter(o => o.status !== 'sold')
    .sort((a, b) => (d.unitAt(b, 0) || 0) - (d.unitAt(a, 0) || 0)), [d.owned]);
  const groups = useMemo(() => [...new Set(live.map(o => o.group || 'Other'))], [live]);
  const onSale = useMemo(() => new Map((listed || []).filter(x => x.owned_id && (x.status === 'live' || x.status === 'hidden')).map(x => [x.owned_id, x.status])), [listed]);
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return live.filter(o => (!group || (o.group || 'Other') === group)
      && (!s || `${clean(o.name)} ${o.num || d.card(o.card)?.num || ''} ${o.group || ''}`.toLowerCase().includes(s))).slice(0, 120);
  }, [live, q, group]);
  const close = () => { setQ(''); onClose(); };
  const [gridW, setGridW] = useState(0);
  const inner = gridW || Math.min(width, 560) - 36, gap = 10, cw = Math.floor((inner - gap * 2) / 3);
  return (
    <Sheet open={open} onClose={close} title="Pick from your collection"
      header={<>
        <SearchBar value={q} onChangeText={setQ} placeholder="Name or card number" />
        {groups.length > 1 ? (
          <HScroll keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8 }}>
            <Chip on={!group} onPress={() => setGroup(null)}>All</Chip>
            {groups.map(g => <Chip key={g} on={group === g} onPress={() => setGroup(group === g ? null : g)}>{g}</Chip>)}
          </HScroll>
        ) : null}
      </>}>
      {!d.session ? <T mute size={13.5}>Sign in to see your collection.</T>
        : !live.length ? <T mute size={13.5}>Nothing in your collection yet. Add cards first, then sell them from here.</T>
        : !list.length ? <T mute size={13.5}>Nothing matches.</T> : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap }} onLayout={e => setGridW(Math.round(e.nativeEvent.layout.width))}>
          {list.map(o => {
            const x = o.card ? d.card(o.card) : null, on = o.id === current, st = onSale.get(o.id);
            return (
              <Pressable key={o.id} onPress={() => onPick(o)} accessibilityRole="button" {...pressed(on)}
                accessibilityLabel={`${clean(o.name)}${st ? (st === 'live' ? ', already on sale' : ', draft listing') : ''}`} style={{ width: cw, gap: 4 }}>
                <View style={{ borderRadius: 8, borderWidth: 2, borderColor: on ? c.accent : 'transparent', padding: 2, opacity: st ? 0.55 : 1 }}>
                  <CardArt k={o.card} photo={d.ownPhoto(o)} num={o.num || x?.num} width={cw - 8} qty={Number(o.qty) || 1} />
                </View>
                <T size={12} w="semi" numberOfLines={1}>{clean(o.name)}</T>
                <T mute size={11.5} numberOfLines={1}>{st ? (st === 'live' ? 'Already on sale' : 'In drafts') : [o.num || x?.num, d.aud(d.unitAt(o, 0))].filter(Boolean).join(' · ')}</T>
              </Pressable>
            );
          })}
        </View>
      )}
    </Sheet>
  );
}

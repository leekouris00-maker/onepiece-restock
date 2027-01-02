import React, { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { clean, newId, today, useData } from '../../src/data';
import { ArtLight } from '../../src/light';
import { dropIntoCollection } from '../../src/drop';
import { back, quietBack, useBackMorph } from '../../src/morph';
import { useTheme } from '../../src/theme';
import { pickPhoto } from '../../src/photo';
import { Button, CardArt, Chip, Choice, Confidence, Empty, Field, Loading, Note, Sheet, T, ago } from '../../src/ui';
import { getPref, setPref } from '../../src/prefs';
import { useOwnedActions } from '../../src/ownact';
import { SellCalc } from '../../src/money';
import { PL, plOf } from '../../src/tiles';
import { haptic } from '../../src/haptic';
import { tiltDrag } from '../../src/fx';
import { toast } from '../../src/toast';
import { toSignup } from '../../src/guestui';
import { searchCards, versionTag } from '../../src/find';
import { useKeys, mac } from '../../src/keys';
import { usePlan } from '../../src/earn';
import { useListings } from '../../src/store';
import { listingPrice } from '../../src/buy';
import { GRADERS, OwnedArt, gradeText, gradesFor, parseGrade } from '../../src/slab';
import { EbaySoldBox } from '../../src/soldbox';
import { usePoints } from '../../src/points';
import { CONSIGN_MIN, useDesk } from '../../src/desk';
import { priceOf } from '../../src/shown';
const num = v => (v === '' || v == null ? null : Number(String(v).replace(',', '.')));

export default function ItemScreen() {
  const { id, card: cardKey, lang: langParam } = useLocalSearchParams();
  const d = useData(), c = useTheme();
  const { width } = useWindowDimensions();
  const existing = id !== 'new' ? d.owned.find(o => o.id === id) : null;
  // new item with no card picked: the Name box searches the catalogue, and picking a result links it
  const [picked, setPicked] = useState(null);
  const card = d.card(existing?.card || picked || cardKey);
  const canPick = !existing && !cardKey;
  const groups = [...new Set(d.owned.map(o => o.group || 'Other'))];
  const [f, setF] = useState(() => {
    const o = existing || {};
    return {
      name: o.name || (card ? clean(card.n) : ''), qty: String(o.qty || 1),
      kind: o.kind || (card ? (card.t === 'sealed' ? 'Sealed' : card.t === 'don' ? 'DON!!' : 'Card') : 'Sealed'),
      cond: o.cond || (card && card.t !== 'sealed' ? 'Raw' : 'Sealed'), lang: o.lang || langParam || card?.lang || 'EN', group: o.group || '',
      paid: o.paid ?? '', value: o.value ?? '', notes: o.notes || '', status: o.status || 'owned', soldFor: o.soldFor ?? '',
    };
  });
  const [msg, setMsg] = useState('');
  const act = useOwnedActions();
  const plan = usePlan(d.session), desk = useDesk(d.session);
  const { all: listings } = useListings();
  const listed = existing ? listings.find(x => x.owned_id === existing.id && x.status !== 'sold') : null;
  // new items start from your last choices (group, condition, language)
  useEffect(() => {
    if (existing) return;
    getPref('lastAdd', null).then(l => {
      if (!l) return;
      setF(x => ({ ...x, group: x.group || l.group || '', lang: langParam || card?.lang || l.lang || x.lang,
        cond: card ? (card.t === 'sealed' ? 'Sealed' : l.cond && !['Sealed', 'Opened'].includes(l.cond) ? l.cond : x.cond) : x.cond }));
    });
  }, []);
  const saveRef = useRef(null);
  useBackMorph(card?.k);
  const lastGrade = useRef('PSA 10');
  const [zoom, setZoom] = useState(false);
  useKeys([{ keys: ['mod+s', 'mod+enter'], label: 'Save', typing: true, when: () => !!saveRef.current, run: () => saveRef.current() }]);
  if (id !== 'new' && !existing) return d.busy ? <Loading rows={5} style={{ padding: 18 }} /> : <Empty>This item isn’t in your collection any more.</Empty>;
  const set = (k, v) => setF(x => ({ ...x, [k]: String(v) }));
  const hits = canPick && !picked && f.name.trim().length >= 2 && d.cat ? searchCards(d.index, f.name, 6) : [];
  const pick = x => {
    setPicked(x.k);
    setF(o => ({ ...o, name: clean(x.n), kind: x.t === 'sealed' ? 'Sealed' : x.t === 'don' ? 'DON!!' : 'Card',
      cond: x.t === 'sealed' ? 'Sealed' : ['Sealed', 'Opened'].includes(o.cond) ? 'Raw' : o.cond, lang: x.jp ? 'JP' : o.lang === 'JP' ? 'EN' : o.lang }));
  };
  const unpick = () => { setPicked(null); setF(o => ({ ...o, name: '' })); };
  const g = parseGrade(f.cond);
  if (g) lastGrade.current = f.cond;
  const draft = { ...(existing || {}), card: card?.k || null, value: num(f.value), lang: f.lang };
  const v = d.ownVal(draft), photo = existing ? d.ownPhoto(existing) : card ? d.photoOf(card.k) : null, artW = Math.min(170, width * 0.36);   // the same picture size as the card page (app/card/[k].jsx), so "All prices" opens it with the picture staying put
  const run = async (fn, ok) => { try { setMsg(''); await fn(); if (ok) setMsg(ok); } catch (e) { setMsg(e.message || String(e)); } };
  const save = () => run(async () => {
    if (!f.name.trim()) throw new Error('Give it a name');
    const was = existing ? { ...existing } : null, id = existing?.id || newId();
    // the language decides which printing it is: JP on an English card saves it as the Japanese card (its own
    // picture and Japanese prices), EN on a Japanese card as its English card
    let k = card?.k || existing?.card || null, name = f.name.trim();
    const to = card && f.lang === 'JP' && !card.jp ? d.jpOf(card) : card && f.lang === 'EN' && card.jp && card.en ? d.card(card.en) : null;
    if (to) { if (name === clean(card.n)) name = clean(to.n); k = to.k; }
    await d.saveOwned({ ...(existing || {}), id, card: k, name, qty: Math.max(1, parseInt(f.qty, 10) || 1),
      kind: f.kind, cond: f.cond, lang: f.lang, group: f.group.trim() || 'Other', paid: num(f.paid), value: num(f.value), notes: f.notes.trim(),
      status: f.status, soldFor: num(f.soldFor), added: existing?.added || today() });
    if (!existing) setPref('lastAdd', { group: f.group.trim(), cond: f.cond, lang: f.lang });
    haptic('success');
    if (!existing && f.status !== 'sold') { dropIntoCollection(); quietBack(); }
    toast(existing ? (to ? `Saved as the ${f.lang === 'JP' ? 'Japanese' : 'English'} card` : 'Saved') : `Added ${f.name.trim()}${parseInt(f.qty, 10) > 1 ? ' ×' + parseInt(f.qty, 10) : ''}`,
      { action: { label: 'Undo', onPress: () => (was ? d.saveOwned(was) : d.removeOwned(id)).catch(e => toast(e.message || String(e))) } });
    if (router.canGoBack()) back(); else router.replace('/portfolio');
  });
  saveRef.current = save;
  return (
    <ScrollView contentContainerStyle={{ padding: 18, paddingTop: 8, paddingBottom: 60, maxWidth: 820, width: '100%', alignSelf: 'center', gap: 14 }} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: existing ? 'Edit item' : 'Add to collection' }} />
      <View style={{ flexDirection: 'row', gap: 20, paddingBottom: 8 }}>
        {card ? <ArtLight k={card.k} photo={photo} height={artW * 1.4 + 130} strength={0.6} at="26%" style={{ left: -18, right: -18, top: -8 }} /> : null}
        <View style={{ gap: 10, width: artW }}>
          <Pressable onPress={() => setZoom(true)} accessibilityRole="button" accessibilityLabel="See it bigger" style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}>
            <OwnedArt o={{ ...(existing || {}), name: f.name, kind: f.kind, lang: existing ? existing.lang : card?.lang || 'EN' }} cond={f.cond} d={d} card={card} k={card?.k} photo={photo}
              num={card?.num || existing?.num || (f.kind === 'Sealed' ? 'Sealed' : '')} width={artW} fit={false} big hero />
          </Pressable>
          {d.guest ? null : existing || card ? <Chip onPress={() => pickPhoto(uri => run(() => d.addPhoto(card ? { card: card.k } : { owned: existing.id }, uri), 'Photo saved'))}>{photo ? 'Change photo' : 'Add photo'}</Chip>
            : <T mute size={12.5}>Save first, then add a photo</T>}
        </View>
        <View style={{ flex: 1, gap: 6 }}>
          <T mute size={13}>{existing ? 'In your collection' : 'Add to my collection'}</T>
          <T serif size={f.name.length > 38 ? 20 : 25} style={{ lineHeight: f.name.length > 38 ? 24 : 29 }}>{f.name || 'New item'}</T>
          {card ? <T size={12.5} mute>{[card.num, versionTag(d.cat, card)].filter(Boolean).join(' · ')}</T> : null}
          <T size={13.5} mute>Worth <T w="semi" size={13.5}>{d.aud(v.a)}</T> each · {v.src}</T>
          {existing ? <Confidence n={d.valCount(draft)} /> : null}
          <T size={13} mute>{['×' + (Math.max(1, parseInt(f.qty, 10) || 1)), f.cond, f.lang, f.group.trim() || null].filter(Boolean).join(' · ')}</T>
          {existing?.added ? <T size={12.5} mute>{`Added ${ago(existing.added)}`}</T> : null}
          {existing && plOf(d, existing) ? <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}><T size={13} mute>Since you bought it</T><PL v={plOf(d, existing)} size={13} /></View> : null}
        </View>
      </View>
      <Sheet open={zoom} onClose={() => setZoom(false)} title={f.cond && parseGrade(f.cond) ? f.cond : f.name} maxWidth={460}>
        {/* 16 Dec 2026: drag across the big picture and it leans under your finger (the mouse on a computer); a tap still closes */}
        <Pressable onPress={() => { if (Date.now() - tiltDrag.at > 400) setZoom(false); }} style={{ alignItems: 'center', paddingTop: 22, paddingBottom: 34 }}>{/* room for the picture to lean and lift without being cut off */}
          <OwnedArt o={{ ...(existing || {}), name: f.name, kind: f.kind, lang: existing ? existing.lang : card?.lang || 'EN' }} cond={f.cond} d={d} card={card} k={card?.k} photo={photo}
            num={card?.num || existing?.num || ''} width={Math.min(320, width - 96)} fit={false} big tilt="drag" noZoom />
        </Pressable>
      </Sheet>
      {msg ? <T size={14} style={{ color: c.down }}>{msg}</T> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        <View style={{ flexBasis: '100%', gap: 6 }}>
          <Field label={canPick && !picked ? 'Search or type a name' : 'Name'} value={f.name} onChangeText={x => set('name', x)} style={{ flexBasis: 'auto', flexGrow: 0 }}
            placeholder={canPick && !picked ? 'op13 120, Sabo alt, OP18 booster box…' : undefined} autoFocus={canPick && !f.name} />
          {picked ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <T size={12.5} mute style={{ flex: 1 }} numberOfLines={1}>{`Linked to ${[card?.num, d.cat?.byId[card?.g]?.code || d.cat?.byId[card?.g]?.name].filter(Boolean).join(' · ')}: price and picture are automatic`}</T>
              <Pressable onPress={unpick} hitSlop={8} accessibilityRole="button"><T size={13} w="semi" style={{ color: c.accent }}>Change</T></Pressable>
            </View>
            : hits.length ? <View style={{ borderWidth: 1, borderColor: c.line, borderRadius: 12, overflow: 'hidden' }}>
              {hits.map((x, i) => (
                <Pressable key={x.k} onPress={() => pick(x)} accessibilityRole="button" accessibilityLabel={`Add ${clean(x.n)} ${x.num || ''}`}
                  style={({ pressed, hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 8,
                    borderTopWidth: i ? 1 : 0, borderTopColor: c.line, backgroundColor: pressed ? c.raise : hovered ? c.soft : 'transparent' })}>
                  <CardArt k={x.k} num={x.num} width={30} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <T w="semi" size={14} numberOfLines={1}>{clean(x.n)}</T>
                    <T mute size={12} numberOfLines={1}>{[x.num, versionTag(d.cat, x), x.jp ? 'Japanese' : null, d.cat?.byId[x.g]?.code].filter(Boolean).join(' · ')}</T>
                  </View>
                  {priceOf(x) != null ? <T w="semi" size={13.5}>{d.money(priceOf(x))}</T> : null}
                </Pressable>
              ))}
              <T mute size={12} style={{ paddingHorizontal: 12, paddingVertical: 8, borderTopWidth: 1, borderTopColor: c.line }}>Not here? Keep typing to add it under your own name.</T>
            </View>
            : canPick && f.name.trim().length >= 2 && d.cat ? <T mute size={12}>No match in the card list: it’ll be added under this name, with your own value.</T> : null}
        </View>
        <Field label="Quantity" value={f.qty} onChangeText={x => set('qty', x)} keyboardType="number-pad" />
        <Field label="Group" value={f.group} onChangeText={x => set('group', x)} placeholder="Binder, Sabo deck…" />
        {groups.length ? <Choice label="Your groups" value={f.group} onChange={x => set('group', x)} options={groups} /> : null}
        <Choice label="Kind" value={f.kind} onChange={x => set('kind', x)} options={['Card', 'Promo', 'DON!!', 'Sealed', 'Other']} />
        <Choice label="Condition" value={g ? 'Graded' : f.cond} options={['Raw', 'Sealed', 'Graded', 'Opened']}
          onChange={x => set('cond', x !== 'Graded' ? x : g ? f.cond : lastGrade.current)} />
        {g ? <>
          <Choice label="Graded by" value={g.by} options={GRADERS} onChange={by => set('cond', gradeText(by, gradesFor(by).includes(g.g) ? g.g : '10'))} />
          <Choice label="Grade" value={g.g} options={gradesFor(g.by)} onChange={x => set('cond', gradeText(g.by, x))} />
        </> : null}
        <Choice label="Language" value={f.lang} onChange={x => set('lang', x)} options={['EN', 'JP', 'CN', 'KR']} />
        <Field label="Paid each (A$)" value={String(f.paid)} onChangeText={x => set('paid', x)} keyboardType="decimal-pad" />
        <Field label="Your value each (A$)" value={String(f.value)} onChangeText={x => set('value', x)} keyboardType="decimal-pad" placeholder={card ? 'blank = automatic' : 'needed for a value'} />
        <Field label="Notes" value={f.notes} onChangeText={x => set('notes', x)} style={{ flexBasis: '100%' }} multiline />
        <Choice label="Status" value={f.status} onChange={x => set('status', x)} options={[['owned', 'Own it'], ['sold', 'Sold']]} />
        {f.status === 'sold' ? <Field label="Sold for each (A$)" value={String(f.soldFor)} onChangeText={x => set('soldFor', x)} keyboardType="decimal-pad" /> : null}
      </View>
      {/* 1 Jan 2027: signed out, the first 10 cards are kept on this device (src/guest.js); the 11th asks for an account */}
      {d.guest && !existing && d.guestLeft === 0
        ? <View testID="guest-full"><Note tone="info" title={`You’ve saved ${d.guestMax} cards on this device`} action="Create account" onAction={toSignup}>Create a free account to keep them and add this one. Your cards move into it, and your details here stay filled in.</Note></View>
        : <Button onPress={save}>{(existing ? 'Save' : 'Add to my collection') + (width >= 1000 ? (mac ? '  ⌘S' : '  Ctrl S') : '')}</Button>}
      {d.guest && !(!existing && d.guestLeft === 0) ? <T mute size={12.5} testID="guest-line">{`Saved on this device only (${d.guestMax} cards at most) until you create a free account.`}</T> : null}
      {existing && existing.status !== 'sold' && existing.card && /^[tj]:/.test(existing.card) ? <PosterToggle id={existing.id} /> : null}
      {existing && existing.status !== 'sold' && plan.owner ? (listed
        ? <Note tone="info" title={`${listed.status === 'live' ? 'On sale' : 'Draft'} in your store · ${listingPrice(listed.price)}`} action="Edit" onAction={() => router.push({ pathname: '/sell', params: { id: listed.id } })} />
        : <Button ghost icon="storefront-outline" onPress={() => router.push({ pathname: '/sell', params: { id: 'new', owned: existing.id } })}>Sell this in your store</Button>) : null}
      {/* 18 Dec 2026: consignment (app/consign.jsx), for cards worth A$50+ while it's being tested with a few accounts */}
      {existing && existing.status !== 'sold' && !plan.owner && desk.can && existing.card && v.a != null && v.a >= CONSIGN_MIN
        ? <Button ghost icon="storefront-outline" onPress={() => router.push({ pathname: '/consign', params: { owned: existing.id } })}>Sell it through our store</Button> : null}
      {/* 16 Dec 2026: the eBay sales sit under the fields and Save (they were above, so "Edit item" opened on a screen with nothing to edit) */}
      {card ? <EbaySoldBox card={card} cond={f.cond} lang={f.lang} /> : null}
      {existing && existing.status !== 'sold' && v.a != null ? <SellCalc value={v.a} paid={existing.paid} qty={existing.qty} /> : null}
      {existing ? <Button ghost onPress={() => { if (router.canGoBack()) router.back(); else router.replace('/portfolio'); act.remove(existing); }}>Remove from collection</Button> : null}
    </ScrollView>
  );
}

// 12 Dec 2026: "Showcase on poster": this card becomes the picture on your wanted poster (instead of your most valuable)
function PosterToggle({ id }) {
  const pts = usePoints();
  if (pts.mode !== 'server') return null;
  const on = pts.poster && pts.poster.item === id;
  const flip = () => pts.setPoster(on ? null : id, pts.poster ? pts.poster.frame : null)
    .then(() => toast(on ? 'Your poster shows your most valuable card again' : 'This card is on your wanted poster now', on ? null : { action: { label: 'See it', onPress: () => router.push('/poster') } }))
    .catch(e => toast(/set_poster|schema cache|does not exist/i.test(e.message) ? 'Needs the 12 Dec database update' : e.message));
  return <Button ghost icon={on ? 'checkmark-circle' : 'document-text-outline'} onPress={flip}>{on ? 'On your poster · tap to undo' : 'Showcase on my poster'}</Button>;
}

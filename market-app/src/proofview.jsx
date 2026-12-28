// Card photos on screen (28 Dec 2026): the sheet where you add your own, the sheet where you look at theirs, and the small
// tag a card wears when it has them. See src/proofs.js.
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { clean, useData } from './data';
import { useTheme } from './theme';
import { Button, Note, Sheet, T } from './ui';
import { versionTag } from './find';
import { pickWholePhoto } from './photo';
import { fullProof } from './meets';
import { PROOFS, addProof, looksLike, proofPhotoUrl, removeProofs } from './proofs';
import { toast } from './toast';
import { haptic } from './haptic';

const day = iso => new Date(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });
function useUrl(path) {
  const [url, setUrl] = useState(null);
  useEffect(() => { let on = true; setUrl(null); if (path) proofPhotoUrl(path).then(u => { if (on) setUrl(u || false); }); return () => { on = false; }; }, [path]);
  return url;
}

// "3 photos" / "Needs photos", small enough for the corner of a card
export function ProofTag({ proof, need, mine, onPress, name, size = 26, style }) {
  const c = useTheme(), full = fullProof(proof);
  if (!proof && !mine) return null;
  return (
    <Pressable onPress={onPress} hitSlop={6} accessibilityRole="button" testID="proof-tag"
      accessibilityLabel={mine ? `${full ? 'Photos of' : need ? 'Add photos of' : 'Photos of'} ${name}` : `See photos of ${name}`}
      style={[{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: mine && need && !full ? c.brand : 'rgba(10,10,9,0.85)' }, style]}>
      <Ionicons name={full || !mine ? 'camera' : 'camera-outline'} size={size * 0.56} color={mine && need && !full ? c.onBrand : full ? c.brand : c.ink} />
    </Pressable>
  );
}

// ---------- your own card ----------
export function MyPhotos({ item, proof, need, shipName, onClose, onChange }) {
  const d = useData(), c = useTheme();
  const [p, setP] = useState(proof || null), [busy, setBusy] = useState(null), [look, setLook] = useState(null);
  useEffect(() => { setP(proof || null); setLook(null); }, [item?.id]);
  if (!item) return null;
  const nm = clean(item.name), set = x => { setP(x); onChange(item.id, x); };
  const add = face => !busy && pickWholePhoto(async uri => {
    setBusy(face);
    try {
      set(await addProof(item.id, face, uri, d.session, p?.[face])); haptic('success');
      if (face === 'front') { setLook({ is: 'busy' }); looksLike(d, item, uri).then(setLook); }
    } catch (e) { toast(e.message || String(e)); }
    setBusy(null);
  }, 'Photo of your card');
  const clear = async () => {
    setBusy('all');
    try { await removeProofs(item.id, PROOFS.map(([f]) => p?.[f]).filter(Boolean)); set(null); setLook(null); toast('Photos removed'); } catch (e) { toast(e.message || String(e)); }
    setBusy(null);
  };
  const full = fullProof(p);
  return (
    <Sheet open onClose={onClose} title={`Photos of ${nm}`} footer={<Button onPress={onClose}>{full ? 'Done' : 'Finish later'}</Button>}>
      <T mute size={13}>{full ? `People you trade with can see these (added ${day(p.at)}).` : need ? 'Cards worth A$50 or more need the first three before you can plan to meet.' : 'Optional for this card, but people trust a card they can see.'}</T>
      {PROOFS.map(([face, label, hint]) => <Face key={face} face={face} label={label} hint={face === 'note' && shipName ? `The card beside a piece of paper with “${shipName}” and today’s date, handwritten.` : hint} path={p?.[face]} busy={busy === face} off={!!busy} onAdd={() => add(face)} name={nm} />)}
      {look?.is === 'busy' ? <T mute size={12.5}>Comparing it with the card on your list…</T> : null}
      {look?.is === 'same' ? <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }} testID="look-same"><Ionicons name="checkmark-circle" size={16} color={c.up} /><T size={12.5}>The picture matches the card you listed.</T></View> : null}
      {look?.is === 'other' && look.card ? <Note tone="warn" title="This looks like a different card">{`The photo looks more like ${clean(look.card.n)}${versionTag(d.cat, look.card) ? ` (${versionTag(d.cat, look.card)})` : ''}. If so, change the version in your collection first; that clears these photos.`}</Note> : null}
      <T mute size={12}>The picture check only spots a wrong listing. It can’t tell a fake from a real card. Keep your address, face and anything private out of the photos.</T>
      {p ? <Pressable onPress={clear} disabled={!!busy} hitSlop={8} accessibilityRole="button" style={{ minHeight: 40, justifyContent: 'center' }}><T w="semi" size={13} style={{ color: c.down }}>Remove these photos</T></Pressable> : null}
    </Sheet>
  );
}
function Face({ label, hint, path, busy, off, onAdd, name }) {
  const c = useTheme(), url = useUrl(path);
  return (
    <Pressable onPress={onAdd} disabled={off} accessibilityRole="button" accessibilityLabel={`${path ? 'Change' : 'Add'} photo: ${label}, ${name}`}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, opacity: off && !busy ? 0.5 : pressed ? 0.7 : 1 })}>
      <View style={{ width: 66, height: 86, borderRadius: 8, overflow: 'hidden', borderWidth: 1, borderStyle: path ? 'solid' : 'dashed', borderColor: path ? c.edge : c.mute, backgroundColor: c.soft, alignItems: 'center', justifyContent: 'center' }}>
        {busy ? <ActivityIndicator color={c.ink} /> : url ? <Image source={{ uri: url }} style={{ width: '100%', height: '100%' }} resizeMode="cover" /> : <Ionicons name={path ? 'image-outline' : 'camera-outline'} size={22} color={c.ink} />}
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><T w="semi" size={14.5}>{label}</T>{path && !busy ? <Ionicons name="checkmark-circle" size={16} color={c.up} /> : null}</View>
        <T mute size={12.5}>{busy ? 'Saving…' : path ? 'Tap to take it again' : hint}</T>
      </View>
    </Pressable>
  );
}

// ---------- someone else's card ----------
export function TheirPhotos({ item, proof, onClose }) {
  const d = useData(), c = useTheme();
  const faces = PROOFS.filter(([f]) => proof?.[f]);
  const [at, setAt] = useState(0), { height } = useWindowDimensions();
  useEffect(() => setAt(0), [item?.id]);
  const url = useUrl(item && faces[at] ? proof[faces[at][0]] : null);
  if (!item || !faces.length) return null;
  const card = item.card ? d.card(item.card) : null;
  return (
    <Sheet open onClose={onClose} title={clean(item.name)}>
      <T mute size={13}>{[item.num || card?.num, `Photos added ${day(proof.at)}`].filter(Boolean).join(' · ')}</T>
      <View style={{ height: Math.min(520, height * 0.52), borderRadius: 12, overflow: 'hidden', backgroundColor: c.inset, alignItems: 'center', justifyContent: 'center' }}>
        {url ? <Image source={{ uri: url }} style={{ width: '100%', height: '100%' }} resizeMode="contain" accessibilityLabel={`${faces[at][1]} of ${clean(item.name)}`} /> : url === false ? <T mute>Couldn’t load the photo.</T> : <ActivityIndicator color={c.ink} />}
      </View>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>{faces.map(([f, label], i) => (
        <Pressable key={f} onPress={() => setAt(i)} accessibilityRole="tab" accessibilityState={{ selected: at === i }} style={{ minHeight: 40, paddingHorizontal: 14, borderRadius: 20, justifyContent: 'center', borderWidth: 1, borderColor: at === i ? c.ink : c.edge, backgroundColor: at === i ? c.raise : 'transparent' }}><T w="medium" size={13}>{label}</T></Pressable>))}</View>
      <T mute size={12.5}>Check the name and date on the note, and that the same marks show in every photo. Photos show the card exists; they don’t prove it’s genuine.</T>
      <Pressable onPress={() => { onClose(); router.push('/fakes'); }} accessibilityRole="link" hitSlop={8} style={{ minHeight: 40, justifyContent: 'center' }}><T w="semi" size={13.5}>How to spot a fake ›</T></Pressable>
    </Sheet>
  );
}

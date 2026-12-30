// Photos of the actual card you're putting up (28 Dec 2026, testers only): front, back, one beside a handwritten ship name
// and date, and a corner close-up if you like. Files sit in the private bucket 'cardproofs' as <person>/<card>/<name>.jpg.
// They show a real card in that person's hands on a day. They can't show it's genuine, and nothing here says so.
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { newId, supabase } from './data';
import { MEET_SQL, meetCall, readMatch } from './meets';
import { canMatch, matchCard } from './artmatchweb';
import { needs } from './setup';

export const PROOFS = [['front', 'Front', 'The whole card, out of its sleeve if that’s safe. No glare.'], ['back', 'Back', 'The whole back, same light.'],
  ['note', 'With a note', 'The card beside a piece of paper with your ship name and today’s date, handwritten.'], ['corners', 'Corners', 'Optional: close up on the corners and the card number.']];

export const myProofs = ids => meetCall('my_card_proofs', { ids });
export async function addProof(oid, face, uri, session, old) {
  if (!supabase || !session) throw new Error('Sign in first');
  const small = await manipulateAsync(uri, [{ resize: { width: 1800 } }], { compress: 0.85, format: SaveFormat.JPEG });
  const body = await (await fetch(small.uri)).arrayBuffer();
  const path = `${session.user.id}/${oid}/${newId()}.jpg`, store = supabase.storage.from('cardproofs');
  const up = await store.upload(path, body, { contentType: 'image/jpeg', upsert: false });
  if (up.error) throw new Error(/bucket/i.test(up.error.message || '') ? needs(MEET_SQL, 'Meeting in person') : 'The photo didn’t upload. Check your connection and try again.');
  let saved;
  try { saved = await meetCall('card_proof_saved', { oid, p_face: face, p_path: path }); } catch (e) { store.remove([path]).catch(() => {}); throw e; }
  if (old) store.remove([old]).catch(() => {});
  return saved;
}
export async function removeProofs(oid, paths) {
  await meetCall('card_proof_remove', { oid });
  if (paths.length) supabase.storage.from('cardproofs').remove(paths).catch(() => {});
}
export async function proofPhotoUrl(path) {
  try { const r = await supabase.storage.from('cardproofs').createSignedUrl(path, 3600); return r.data ? r.data.signedUrl : null; } catch { return null; }
}

// Does the front photo look like the card on the entry? For the person adding it only: it catches a wrong version or a
// slip, not a fake. -> 'same' | 'other' (then card = the one it looks like) | 'unsure'
export async function looksLike(d, item, uri) {
  try {
    const me = item.card ? d.card(item.card) : null;
    if (!me || !canMatch()) return { is: 'unsure' };
    const num = String(me.num || '').toUpperCase(), all = (me.jp ? d.jpByNum : d.byNum).get(num) || [];
    const image = await new Promise((ok, no) => { const im = new window.Image(); im.onload = () => ok(im); im.onerror = no; im.src = uri; });
    return readMatch(await matchCard({ image }, [me, ...all.filter(x => x.k !== me.k)]), me.k, k => d.card(k));
  } catch { return { is: 'unsure' }; }
}

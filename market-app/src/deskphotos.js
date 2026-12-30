// Photos of the cards in a verified trade (28 Dec 2026): private, seen by the two traders and OneMate's owner only.
// Files sit in the 'deskphotos' bucket as <person>/<trade>/<name>.jpg; supabase/2026-12-28-desk-gaps.sql has the rules.
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { newId, supabase } from './data';
import { needsDesk, photoOf, vtPhotoSaved } from './desk';

// item = the card's id in the collection, face = 'front' | 'back'. A new photo replaces the old one.
export async function vtPhoto(v, item, face, uri, session) {
  if (!supabase || !session) throw new Error('Sign in first');
  const small = await manipulateAsync(uri, [{ resize: { width: 1800 } }], { compress: 0.85, format: SaveFormat.JPEG });
  const body = await (await fetch(small.uri)).arrayBuffer();
  const path = `${session.user.id}/${v.id}/${newId()}.jpg`;
  const up = await supabase.storage.from('deskphotos').upload(path, body, { contentType: 'image/jpeg', upsert: false });
  if (up.error) throw new Error(/bucket/i.test(up.error.message || '') ? needsDesk() : 'The photo didn’t upload. Check your connection and try again.');
  const old = photoOf(v, v.side, item, face);
  await vtPhotoSaved(v.id, item, face, path);
  if (old) supabase.storage.from('deskphotos').remove([old.path]).catch(() => {});
}
export async function deskPhotoUrl(path) {
  try { const r = await supabase.storage.from('deskphotos').createSignedUrl(path, 3600); return r.data ? r.data.signedUrl : null; } catch { return null; }
}

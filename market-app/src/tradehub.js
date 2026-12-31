// Market › Trades (18 Dec 2026). Database side: supabase/2026-12-18c-trades-hub.sql.
//   loadHub(keys)   one call for the whole tab: matches (people with cards you're after / after cards on your trade
//                   list), the feed (lists put up, wanted cards, verified trades finished) and your own bits.
//   wantKeys(d, binders)  what "you're after" means: your watchlist + the empty pockets of your set binders, minus
//                   cards you already own. It never leaves your phone as a list about you: the database only uses
//                   it to pick which of other people's trade cards to send back.
//   setWant         your public wanted cards (12 at most): the only "I want this" other people can see.
//   sendProof       the "binder sighted" photo. The owner looks at it; yes puts "Binder sighted · date" by your name.
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { newId, supabase } from './data';
import { binderPockets } from './binders';
import { needs } from './setup';

export const HUB_SQL = 'supabase/2026-12-18c-trades-hub.sql';
export const MAX_WANTS = 12;
const missing = e => e && (e.code === 'PGRST202' || e.code === 'PGRST205' || e.code === '42P01' || e.code === '42883' || /could not find|does not exist|schema cache/i.test(e.message || ''));

// { status: 'ok' | 'missing' | 'error', matches, feed, people, cards, me }
export async function loadHub(keys) {
  if (!supabase) return { status: 'error', error: 'Not available in this build.' };
  const r = await supabase.rpc('trade_hub', { keys: (keys || []).slice(0, 6000) });
  if (r.error) return { status: missing(r.error) ? 'missing' : 'error', error: r.error.message };
  const x = r.data || {};
  return { status: 'ok', matches: x.matches || [], feed: x.feed || [], people: x.people || 0, cards: x.cards || 0, me: x.me || null };
}
const call = async (fn, args) => {
  if (!supabase) throw new Error('Not available in this build.');
  const r = await supabase.rpc(fn, args);
  if (r.error) throw new Error(missing(r.error) ? needs(HUB_SQL, 'The trades hub') : r.error.message);
  return r.data;
};
export const setWant = (card, on) => call('set_want', { p_card: card, p_on: on !== false }).then(x => x || []);

// Card keys you're after. Only catalogue cards (t: English, j: Japanese); 6,000 at most.
export function wantKeys(d, binders) {
  const out = new Set();
  const add = k => { if (k && /^[tj]:/.test(k) && !d.ownCount(k)) out.add(k); };
  for (const f of d.favs || []) add(f.card);
  let versions = null;              // set + number -> every version's key (built once, only if a set binder needs it)
  for (const b of binders || []) {
    if (!b || !b.source || b.source.kind !== 'set' || !d.cat) continue;
    for (const p of binderPockets(d, b)) {
      if (!p || p.have !== false || !p.card) continue;
      // a master set wants that exact version; a normal set binder is happy with any version of the number
      if (b.source.master) { add(p.card.k); continue; }
      if (!versions) {
        versions = new Map();
        for (const x of d.cat.list) if (x.t === 'card') { const id = x.g + '|' + x.num; (versions.get(id) || versions.set(id, []).get(id)).push(x.k); }
      }
      for (const k of versions.get(p.card.g + '|' + p.card.num) || [p.card.k]) add(k);
    }
    if (out.size > 6000) break;
  }
  return [...out].slice(0, 6000);
}

// "Binder sighted · 18 Dec", "2 verified trades", "Met 3 traders". 28 Dec 2026: "trades agreed" is gone: an accepted request
// isn't a trade that happened. Met = different people, each trade confirmed on both phones (src/meets.js).
const day = iso => new Date(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });
export function trustBits(t) {
  if (!t) return [];
  const out = [];
  if (t.sighted) out.push({ key: 'sighted', icon: 'shield-checkmark', text: `Binder sighted · ${day(t.sighted)}` });
  if (Number(t.verified) > 0) out.push({ key: 'verified', icon: 'checkmark-done', text: `${t.verified} verified ${Number(t.verified) === 1 ? 'trade' : 'trades'}` });
  if (Number(t.met) > 0) out.push({ key: 'met', icon: 'people', text: `Met ${t.met} ${Number(t.met) === 1 ? 'trader' : 'traders'}` });
  return out;
}
export const SIGHTED_MEANS = 'Binder sighted means OneMate saw a photo of a page of that binder, with their name and the date written beside it, on that day. It isn’t a check of any card’s authenticity or condition.';

// The photo: shrunk to 1600 px, saved privately (only you and OneMate's owner can open it), then sent for a look.
export async function sendProof(uri, session) {
  if (!supabase || !session) throw new Error('Sign in first');
  const small = await manipulateAsync(uri, [{ resize: { width: 1600 } }], { compress: 0.8, format: SaveFormat.JPEG });
  const body = await (await fetch(small.uri)).arrayBuffer();
  const path = `${session.user.id}/${newId()}.jpg`;
  const up = await supabase.storage.from('proofs').upload(path, body, { contentType: 'image/jpeg', upsert: false });
  if (up.error) throw new Error(/bucket|not found/i.test(up.error.message || '') ? needs(HUB_SQL, 'The trades hub') : 'The photo didn’t upload. Check your connection and try again.');
  return call('send_proof', { p_path: path });
}
export async function myProof() { try { return await call('my_proof', {}); } catch { return null; } }
// owner
export async function ownerProofs() {
  if (!supabase) return { status: 'error', list: [] };
  const r = await supabase.rpc('owner_proofs');
  if (r.error) return { status: missing(r.error) ? 'missing' : 'error', error: r.error.message, list: [] };
  return { status: 'ok', list: r.data || [] };
}
export const ownerProofSet = (user, ok, note) => call('owner_proof_set', { p_user: user, p_ok: !!ok, p_note: note || null });
export async function proofUrl(path) {
  try { const r = await supabase.storage.from('proofs').createSignedUrl(path, 600); return r.data ? r.data.signedUrl : null; } catch { return null; }
}

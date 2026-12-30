// Trading in person (28 Dec 2026, testers only). Database side: supabase/2026-12-28d-meet-in-person.sql.
// An accepted request can be finished face to face: agree a place and time (or swap on the spot), check each other's
// cards, then each person types or scans the code on the OTHER phone. Only when both have is it a finished trade.
// The screens are src/meetview.jsx; card photos are src/proofs.js and src/proofview.jsx.
import { supabase } from './data';
import { needs } from './setup';

export const MEET_SQL = 'supabase/2026-12-28d-meet-in-person.sql';
const missing = e => e && (e.code === 'PGRST202' || e.code === 'PGRST205' || e.code === '42883' || /could not find|does not exist|schema cache/i.test(e.message || ''));
export const meetCall = async (fn, args) => {
  if (!supabase) throw new Error('Not available in this build.');
  const r = await supabase.rpc(fn, args);
  if (r.error) throw new Error(missing(r.error) ? needs(MEET_SQL, 'Meeting in person') : r.error.message);
  return r.data;
};
export const meetPlan = (rid, place, at) => meetCall('meet_plan', { p_rid: rid, p_place: place, p_at: at });
export const meetAgree = (rid, rev) => meetCall('meet_agree', { p_rid: rid, p_rev: rev });
export const meetOff = rid => meetCall('meet_off', { p_rid: rid });
export const meetCode = rid => meetCall('meet_code', { p_rid: rid, p_checked: true });        // { code, left: seconds }
export const meetConfirm = (rid, code) => meetCall('meet_confirm', { p_rid: rid, p_code: code });
export const meetMove = rid => meetCall('meet_move', { p_rid: rid });

export const WHY = { own: 'That’s your own code. Type the one on their phone.', wait: 'They need to check your cards first, then their code appears.',
  old: 'That code has run out. Ask them for the new one.', wrong: 'That’s not the code on their phone.' };
export const whyText = x => (x.why === 'wrong' && x.left != null ? `${WHY.wrong} ${x.left} ${x.left === 1 ? 'try' : 'tries'} left.` : WHY[x.why] || 'That didn’t work. Try again.');

// the QR holds the code with a tag, so another QR lying around isn't mistaken for it
export const qrText = code => `onemate-meet:${code}`;
export const codeIn = text => { const m = /^onemate-meet:(\d{6})$/.exec(String(text || '').trim()); return m ? m[1] : null; };
export const spaced = code => String(code || '').replace(/^(\d{3})(\d{3})$/, '$1 $2');
export const clock = s => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.max(0, s) % 60).padStart(2, '0')}`;

// ---------- when ----------
export const DAYS_AHEAD = 14;
export function dayChoices(now = new Date()) {
  return Array.from({ length: DAYS_AHEAD }, (_, i) => {
    const x = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    return [i, i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : x.toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' })];
  });
}
// half hours, 9 am to 8 pm: [minutes after midnight, label]
export const TIMES = Array.from({ length: 23 }, (_, i) => { const m = 540 + i * 30, h = Math.floor(m / 60); return [m, `${h % 12 || 12}:${m % 60 ? '30' : '00'} ${h < 12 ? 'am' : 'pm'}`]; });
export const momentOf = (day, mins, now = new Date()) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + day, Math.floor(mins / 60), mins % 60);
export const whenText = iso => { const x = new Date(iso); return `${x.toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long' })}, ${x.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' })}`; };
// "12 Smith St", "Unit 4/9 Hill Road": might be somebody's home, so the page asks them to think again (a shop's address is fine)
export const looksLikeHome = p => /(^|\s)(unit|apt|flat)\s*\d|(^|[\s,])\d+[a-z]?(\/\d+)?\s+\S.*\b(st|street|rd|road|ave|avenue|ct|court|cres|crescent|dr|drive|pl|place|cl|close|way|pde|parade|tce|terrace|gr|grove|lane|ln)\b/i.test(String(p || ''));

// ---------- whose cards ----------
// got = the request came to me, so its items are my cards and the offer is theirs
export const mySide = (r, got) => ({ mine: (got ? r.items : r.offer) || [], theirs: (got ? r.offer : r.items) || [] });
export const PROOF_FACES = ['front', 'back', 'note'];
export const fullProof = p => !!p && PROOF_FACES.every(f => p[f]);
// cards in a list that need photos and don't have the three yet
export const lacking = (items, proofs, need) => (items || []).filter(x => (need || []).includes(x.id) && !fullProof((proofs || {})[x.id]));

// the picture matcher's answer about a front photo (src/artmatchweb.js) for a card listed as k: is it the same card, plainly another, or can't say
export function readMatch(m, k, cardOf) {
  if (!m || m.status !== 'match' || !m.k) return { is: 'unsure' };
  if (m.k === k || (m.group || []).includes(k)) return { is: 'same' };
  return { is: 'other', card: cardOf(m.k) };
}

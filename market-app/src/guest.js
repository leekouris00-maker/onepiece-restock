// Cards saved before signing up (1 Jan 2027). A visitor's first cards are kept on their own device
// (AsyncStorage, GUEST_KEY) and move into their account when they sign up or sign in (src/data.js).
// Guest cards earn no points and count no scans towards milestones: those only run for an account.
export const GUEST_MAX = 10;
export const GUEST_KEY = 'guest:owned';

// how many cards a list holds: copies, not entries (one entry of ×3 is three cards)
export const copies = list => (list || []).reduce((a, o) => a + Math.max(1, Math.round(Number(o && o.qty) || 1)), 0);
export const guestLeft = list => Math.max(0, GUEST_MAX - copies(list));
// May a guest's cards go from `was` to `next`? The same number or fewer always may (edits, Undo, removing),
// so a list that is already over (the limit was lowered) can still be changed.
export const guestRoom = (was, next) => copies(next) <= Math.max(GUEST_MAX, copies(was));
export const GUEST_FULL = `You can keep ${GUEST_MAX} cards on this device without an account. Create a free account to keep them and add more.`;
export function guestFull() { const e = new Error(GUEST_FULL); e.guestFull = true; return e; }

// The guest cards still to move into an account. They keep their own ids, so moving twice changes nothing:
// one whose id is already in the account was moved before (the device's copy just wasn't cleared).
export function guestToMove(account, guest) {
  const have = new Set((account || []).map(o => o.id));
  return (guest || []).filter(o => o && o.id && !have.has(o.id));
}

// what was read from the device, as a clean list (a broken or old value is an empty list, never an error)
export function readGuestText(t) {
  try { const a = JSON.parse(t || '[]'); return Array.isArray(a) ? a.filter(o => o && typeof o === 'object' && o.id && o.name) : []; } catch { return []; }
}

export const cardsWord = n => `${n} ${n === 1 ? 'card' : 'cards'}`;

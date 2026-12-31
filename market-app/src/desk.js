// The trade desk (18 Dec 2026): verified trades and consignment. Database side: supabase/2026-12-18-verified-consign.sql,
// then 2026-12-28-desk-gaps.sql (values worked out there, card photos, saved checks, one card in one trade).
//   Verified trade: two members swap cards through OneMate. Both post to us, we check every card, then send each
//     side on. Cards for cards only: no money between the traders. Each pays a fee by the value they send.
//   Consignment: a member posts us a card, we sell it in Our store and pay them the sale price minus our commission.
// Both are being tested: until the owner opens the desk (Trade desk › Setup) only testers and the owner see them.
import { useEffect, useState } from 'react';
import { supabase } from './data';
import { usePlan } from './earn';
import { needs } from './setup';

// ---------- the numbers (the same tables are in the SQL: _vt_fee, _consign_cut) ----------
export const CAP = 1000;              // A$ a side per trade, and per consigned card
export const CONSIGN_MIN = 50;        // we take cards worth this or more
export const POST_DAYS = 5;           // days to post after both have paid
export const UNSOLD_DAYS = 60;        // then: lower the price or have it back
// [under this value, fee, member fee]
export const FEE_TIERS = [[100, 8, 5], [500, 12, 7], [Infinity, 18, 11]];
export const tradeFee = (value, pro) => { const t = FEE_TIERS.find(x => (Number(value) || 0) < x[0]); return pro ? t[2] : t[1]; };
export const CUT = 0.15, CUT_PRO = 0.10, CUT_MIN = 5;
export const consignCut = (price, pro) => Math.max(CUT_MIN, Math.round((Number(price) || 0) * (pro ? CUT_PRO : CUT) * 100) / 100);
export const consignPayout = (price, pro) => Math.round(((Number(price) || 0) - consignCut(price, pro)) * 100) / 100;
export const tierWords = t => (t[0] === 100 ? 'Under A$100' : t[0] === 500 ? 'A$100 to A$500' : `A$500 to A$${CAP.toLocaleString('en-AU')}`);

export const dollars = n => 'A$' + (Number.isInteger(Number(n)) ? Number(n).toLocaleString('en-AU') : Number(n).toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

// ---------- a verified trade, step by step ----------
export const VT_STEPS = [['lines', 'Agree'], ['pay', 'Pay'], ['post', 'Post'], ['check', 'Check'], ['sent', 'Sent'], ['done', 'Done']];
// which step of the tracker a status sits on
export const vtStep = s => ({ lines: 0, value: 0, pay: 1, post: 2, check: 3, problem: 3, ship: 3, sent: 4, done: 5 }[s] ?? -1);
export const VT_STATUS = { lines: 'Agreeing the cards', value: 'We’re valuing the cards', pay: 'Waiting for payment', post: 'Post your cards', check: 'We’re checking the cards', problem: 'A card didn’t pass',
  ship: 'Passed: we’re posting them on', sent: 'On the way to you', done: 'Done', return: 'Cancelled: cards going back', cancelled: 'Cancelled' };
// me / them for the person looking: { mine, theirs, myOk, theirOk, myFee, myPaid, theirPaid, ... }
export function vtSides(v) {
  const a = v.side === 'a', me = a ? 'a' : 'b', them = a ? 'b' : 'a';
  const g = (who, k) => v[`${who}_${k}`];
  return { me, them, theirName: g(them, 'name') || 'A OneMate collector',
    mine: g(me, 'items') || [], theirs: g(them, 'items') || [], myValue: g(me, 'value'), theirValue: g(them, 'value'),
    myUnpriced: Number(g(me, 'unpriced')) || 0, theirUnpriced: Number(g(them, 'unpriced')) || 0,
    myOk: !!g(me, 'ok'), theirOk: !!g(them, 'ok'), myFee: g(me, 'fee'), myPro: !!g(me, 'pro'),
    myPaid: !!g(me, 'paid'), theirPaid: !!g(them, 'paid'), myPosted: !!g(me, 'posted'), theirPosted: !!g(them, 'posted'),
    myHere: !!g(me, 'here'), theirHere: !!g(them, 'here'), myGot: !!g(me, 'got'), theirGot: !!g(them, 'got'),
    // the condition of a card differs: the side whose cards passed chooses what happens
    iChoose: v.status === 'problem' && v.problem_side === them, myProblem: v.problem_side === me || v.problem_side === 'both' };
}
// Card photos: which of a side's cards need them (A$50+ each or no price: the database says) and what's still missing.
export const FACES = [['front', 'Front'], ['back', 'Back']];
export const photoOf = (v, side, item, face) => (v.photos || []).find(p => p.side === side && p.item === item && p.face === face) || null;
export const needPhotos = (v, side) => (v[side + '_items'] || []).filter(x => (v.need || []).includes(x.id));
export const photosLeft = (v, side) => needPhotos(v, side).reduce((n, x) => n + FACES.filter(([f]) => !photoOf(v, side, x.id, f)).length, 0);
// What we found on each card. Only 'condition' leaves the other trader a choice; the last three stop the trade.
export const CHECKS = [['pass', 'Pass'], ['condition', 'Condition differs'], ['fake', 'Not genuine'], ['swapped', 'Not the listed card'], ['unsure', 'Can’t confirm']];
export const checkOf = (v, side, item) => (v.checks || []).find(k => k.side === side && k.item === item) || null;
// where the owner's check stands: { left, total, next } with next = null (not finished) | 'ship' | 'choose' | 'return'
export function checkState(v) {
  const all = ['a', 'b'].flatMap(s => (v[s + '_items'] || []).map(x => ({ s, k: checkOf(v, s, x.id) })));
  const left = all.filter(x => !x.k).length, bad = all.filter(x => x.k && x.k.result !== 'pass');
  const next = bad.some(x => x.k.result !== 'condition') ? 'return' : left ? null : new Set(bad.map(x => x.s)).size === 2 ? 'return' : bad.length ? 'choose' : 'ship';
  return { left, total: all.length, next };
}
export const vtTotal = (fee, post) => Math.round(((Number(fee) || 0) + (Number(post) || 0)) * 100) / 100;
// the payment link with the trade and side attached, so the payment says what it's for
export function vtPayLink(link, v, session) {
  if (!link) return null;
  try {
    const u = new URL(link);
    u.searchParams.set('client_reference_id', `vt-${v.id}-${v.side}`);
    if (session?.user?.email) u.searchParams.set('prefilled_email', session.user.email);
    return u.toString();
  } catch { return link; }
}

// ---------- consignment ----------
export const CS_STEPS = [['asked', 'Asked'], ['accepted', 'Post'], ['here', 'Check'], ['listed', 'On sale'], ['sold', 'Sold'], ['paid', 'Paid']];
export const csStep = s => ({ asked: 0, accepted: 1, posted: 1, here: 2, listed: 3, sold: 4, paid: 5 }[s] ?? -1);
export const CS_STATUS = { asked: 'Waiting for our answer', accepted: 'Accepted: post it to us', posted: 'In the post to us', here: 'With us, being checked', listed: 'On sale in Our store',
  sold: 'Sold: payout on its way', paid: 'Paid', declined: 'Not taken', withdrawn: 'Withdrawn', return: 'Coming back to you', returned: 'Returned' };
export const csOpen = s => !['paid', 'declined', 'withdrawn', 'returned'].includes(s);

// Closing an account with deals open (28 Dec 2026, supabase/2026-12-28b-account-delete.sql): what to say first, as
// [sentence], or [] when there's nothing open. The database does the rest; deleting is never refused.
export function leavingWords(vts, cons) {
  const open = (vts || []).filter(v => !['done', 'cancelled'].includes(v.status)), cs = (cons || []).filter(x => csOpen(x.status));
  const early = v => ['lines', 'value', 'pay'].includes(v.status) || (v.status === 'post' && !v.a_posted && !v.b_posted && !v.a_here && !v.b_here);
  const kept = open.filter(v => !early(v)).length, gone = open.filter(early).length;
  const held = cs.filter(x => ['posted', 'here', 'listed', 'return'].includes(x.status)).length, owed = cs.filter(x => x.status === 'sold').length;
  const n = (k, one, many) => (k === 1 ? `1 ${one}` : `${k} ${many}`);
  return [
    gone ? `${n(gone, 'verified trade', 'verified trades')} will be cancelled. We refund any fee you’ve paid.` : null,
    kept ? `${n(kept, 'verified trade has', 'verified trades have')} cards on the way or with us. We finish it by email.` : null,
    held ? `${n(held, 'card is', 'cards are')} with our store or on the way to us. We email you about getting it back or paying you.` : null,
    owed ? `We still owe you for ${n(owed, 'card', 'cards')} we sold. We email you to pay it.` : null,
    kept || held || owed ? 'We keep your email and the record of these until 90 days after they’re settled. Wait until they’re finished if you’d rather follow them here.' : null].filter(Boolean);
}

// ---------- the database ----------
export const needsDesk = () => needs('2026-12-28-desk-gaps.sql', 'Verified trades');
const missing = e => e && (e.code === 'PGRST202' || e.code === 'PGRST205' || e.code === '42P01' || e.code === '42883' || /could not find|does not exist|schema cache/i.test(e.message || ''));
const call = async (fn, args) => {
  if (!supabase) throw new Error('Not available in this build.');
  const r = await supabase.rpc(fn, args);
  if (r.error) throw new Error(missing(r.error) ? needsDesk() : r.error.message);
  return r.data;
};
export const WHY = { beta: 'Verified trades and consignment are being tested with a few accounts first.', them: 'The other trader isn’t part of the test yet, so this one can’t be verified.' };
const okOr = r => { if (r && r.ok === false) throw new Error(WHY[r.why] || 'Not available yet'); return r; };

export const vtStart = rid => call('vt_start', { rid }).then(okOr);
export const vtSetCards = (vid, items) => call('vt_set_cards', { vid, items });
// rev = the version of the trade on screen: if the cards or photos changed since, the database says to look again
export const vtAccept = (vid, rev) => call('vt_accept', { vid, p_rev: rev ?? null, agree: true });
export const vtPhotoSaved = (vid, item, face, path) => call('vt_photo', { vid, item, face, path });
export const vtPosted = (vid, tracking) => call('vt_posted', { vid, tracking });
export const vtChoose = (vid, choice) => call('vt_choose', { vid, choice });
export const vtGot = vid => call('vt_got', { vid });
export const vtCancel = vid => call('vt_cancel', { vid });
export const myVts = () => call('my_vts', {}).then(x => x || []);
export const consignAsk = (oid, floor, est, note) => call('consign_ask', { oid, p_floor: floor, p_est: Math.round(est * 100) / 100, p_note: note || null, agree: true }).then(okOr);
export const consignPosted = (cid, tracking) => call('consign_posted', { cid, tracking });
export const consignFloor = (cid, floor) => call('consign_floor', { cid, p_floor: floor });
export const consignWithdraw = cid => call('consign_withdraw', { cid });
export const myConsignments = () => call('my_consignments', {}).then(x => x || []);
export const ownerDesk = () => call('owner_desk', {});
export const ownerSetDesk = cfg => call('owner_set_desk', { cfg });
export const ownerVt = (vid, act, side, val) => call('owner_vt', { vid, act, side: side || null, val: val == null ? null : String(val) });
export const ownerCheck = (vid, side, item, result, note) => call('owner_check', { p_vid: vid, p_side: side, p_item: item, p_result: result, p_note: note || null });
export const ownerConsign = (cid, act, val) => call('owner_consign', { cid, act, val: val == null ? null : String(val) });

// May this account use the desk? { can, open, postFee, pro, ready }. The owner always can, also before the SQL is run.
let info = null, infoUid = null, infoP = null;
const listeners = new Set();
export function loadDesk(uid, force) {
  if (!supabase || !uid) { info = null; infoUid = null; listeners.forEach(f => f(null)); return Promise.resolve(null); }
  if (!force && infoUid === uid && info) return Promise.resolve(info);
  if (!force && infoP) return infoP;
  infoP = supabase.rpc('desk_info').then(r => {
    info = r.error || !r.data ? { can: false, missing: true } : r.data; infoUid = uid; listeners.forEach(f => f(info)); return info;
  }, () => ({ can: false })).finally(() => { infoP = null; });
  return infoP;
}
export function useDesk(session) {
  const uid = session?.user?.id || null;
  const plan = usePlan(session);
  const [i, setI] = useState(infoUid === uid ? info : null);
  useEffect(() => { let on = true; listeners.add(setI); loadDesk(uid).then(v => { if (on) setI(v); }); return () => { on = false; listeners.delete(setI); }; }, [uid]);
  return { can: !!uid && (!!i?.can || plan.owner), open: !!i?.open, postFee: Number(i?.post_fee) || 0, pro: i ? !!i.pro : plan.member, ready: !!i, missing: !!i?.missing, owner: plan.owner };
}
export const deskNow = () => !!(info && info.can);

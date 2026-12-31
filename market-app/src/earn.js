// Making money (29 Nov 2026): the owner's public switches and IDs (app_settings), buy links that earn a
// commission, and whether you have Pro. Database side: supabase/2026-11-29-earn.sql.
// Everything here is harmless when nothing is set up: links open normally and Pro stays hidden.
import { useEffect, useState } from 'react';
import { Linking } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase, track } from './data';
import { setOwnerCheck } from './setup';

// ---------- settings (anyone can read them) ----------
let settings = null, settingsAt = 0, settingsP = null;
const listeners = new Set();
const tell = () => listeners.forEach(f => f(settings));
AsyncStorage.getItem('earn:settings').then(t => { if (t && !settings) { try { settings = JSON.parse(t); tell(); } catch {} } }).catch(() => {});

export function loadSettings(force) {
  if (!supabase) return Promise.resolve({});
  if (!force && settingsP) return settingsP;
  if (!force && settings && Date.now() - settingsAt < 10 * 60000) return Promise.resolve(settings);
  settingsP = supabase.from('app_settings').select('key,value').then(r => {
    if (r.error) return settings || {};                    // not set up in the database yet: nothing switched on
    settings = Object.fromEntries((r.data || []).map(x => [x.key, x.value])); settingsAt = Date.now();
    AsyncStorage.setItem('earn:settings', JSON.stringify(settings)).catch(() => {});
    tell(); return settings;
  }, () => settings || {}).finally(() => { settingsP = null; });
  return settingsP;
}
export function useSettings() {
  const [s, setS] = useState(settings || {});
  // 15 Dec 2026: the answer could land between this component's first draw and it starting to listen, and then it
  // never heard (a member's page stayed locked, or a free one open). So take what loadSettings() gives back as well.
  useEffect(() => { let on = true; listeners.add(setS); loadSettings().then(v => { if (on && v) setS(v); }); return () => { on = false; listeners.delete(setS); }; }, []);
  return s || {};
}
export const getSettings = () => settings || {};

// ---------- buy links ----------
// eBay Partner Network: adds the tracking to any eBay AU / US address (listings, searches, sold searches)
const EPN = { 'www.ebay.com.au': ['705-53470-19255-0', '15'], 'www.ebay.com': ['711-53200-19255-0', '0'] };
export function ebayLink(url, s = getSettings(), tag = '') {
  const camp = s.ebay_campid;
  if (!camp || !url) return url;
  try {
    const u = new URL(url), site = EPN[u.hostname];
    if (!site || u.searchParams.has('campid')) return url;
    u.searchParams.set('mkcid', '1'); u.searchParams.set('mkrid', site[0]); u.searchParams.set('siteid', site[1]);
    u.searchParams.set('campid', String(camp)); if (tag) u.searchParams.set('customid', tag.slice(0, 256));
    u.searchParams.set('toolid', '10001'); u.searchParams.set('mkevt', '1');
    return u.toString();
  } catch { return url; }
}
// TCGplayer (through Impact): the owner pastes their link with {url} where the page goes
export function tcgLink(url, s = getSettings()) {
  const t = s.tcg_link;
  if (!t || !url || !/^https:\/\/(www\.)?tcgplayer\.com\//.test(url)) return url;
  return String(t).replace('{url}', encodeURIComponent(url));
}
export const earns = (s = getSettings()) => !!(s.ebay_campid || s.tcg_link);
export const tcgProduct = k => (k && k.startsWith('t:') && !k.startsWith('t:x-') ? `https://www.tcgplayer.com/product/${k.slice(2)}` : null);
export const ebaySearch = (q, { sold, us } = {}) =>
  `https://www.ebay.${us ? 'com' : 'com.au'}/sch/i.html?_nkw=${encodeURIComponent(q)}${sold ? '&LH_Sold=1&LH_Complete=1' : '&LH_BIN=1&_sop=15'}`;

// open a shop page through the right affiliate link and count the click
export function openBuy(url, tag) {
  if (!url) return;
  const s = getSettings();
  const isEbay = /\/\/www\.ebay\.com(\.au)?\//.test(url), isTcg = /\/\/(www\.)?tcgplayer\.com\//.test(url);
  if (isEbay) track('buy_ebay'); else if (isTcg) track('buy_tcg');
  Linking.openURL(isEbay ? ebayLink(url, s, tag) : isTcg ? tcgLink(url, s) : url);
}

// ---------- Pro ----------
let plan = null, planUid = null, planP = null;
export const ownerNow = () => !!(plan && plan.owner);   // for menus that only the owner should see
setOwnerCheck(ownerNow);            // src/setup.js: only the owner is told which database file to run
// a free account while Pro is switched on (for code outside components, e.g. keyboard commands)
export const lockedNow = () => !!getSettings().pro_live && !(plan && (plan.member || plan.owner));
const planListeners = new Set();
export function loadPlan(uid, force) {
  if (!supabase || !uid) { plan = null; planUid = null; planListeners.forEach(f => f(null)); return Promise.resolve(null); }
  if (!force && planUid === uid && plan) return Promise.resolve(plan);
  if (!force && planP) return planP;
  planP = supabase.rpc('my_plan').then(r => {
    plan = r.error ? null : r.data; planUid = uid; planListeners.forEach(f => f(plan)); return plan;
  }, () => null).finally(() => { planP = null; });
  return planP;
}
// { live, pro, member, owner, until, source } — pro = gets Pro features (always true while Pro is switched off)
export function usePlan(session) {
  const uid = session?.user?.id || null;
  const s = useSettings();
  const [p, setP] = useState(planUid === uid ? plan : null);
  // (the same for the plan: see useSettings)
  useEffect(() => { let on = true; planListeners.add(setP); loadPlan(uid).then(v => { if (on) setP(v); }); return () => { on = false; planListeners.delete(setP); }; }, [uid]);
  const live = !!s.pro_live;
  const member = !!(p && (p.member || p.owner));
  const trial = !!(member && p?.source === 'trial' && !p?.owner);
  return { ready: !!p, live, member, trial, trialLeft: trial ? daysLeft(p.until) : null, pro: !live || member, owner: !!p?.owner, until: p?.until || null, source: p?.source || null, status: p?.status || null,
    price: s.pro_price || null, link: s.pro_link || null, portal: s.pro_portal || null, reload: () => loadPlan(uid, true) };
}
// The day a paid plan renews (30 Dec 2026). A web subscription's `until` carries STRIPE_GRACE_DAYS extra, so a late
// payment doesn't switch Pro off (stripe_sync.py GRACE_DAYS: keep the two the same), and the page showed that date.
export const STRIPE_GRACE_DAYS = 3;
export const renewsOn = ({ until, source }) => (source === 'stripe' ? new Date(new Date(until).getTime() - STRIPE_GRACE_DAYS * 864e5) : new Date(until));
// whole days left until a date (rounded up: 6.2 days → 7, last few hours → 1); 0 once it's passed
export const daysLeft = until => Math.max(0, Math.ceil((new Date(until).getTime() - Date.now()) / 864e5));
// Free Pro trial for new accounts (supabase/2026-12-08e-pro-trial.sql): its length, 0 = off
export const trialDays = (s = getSettings()) => { const n = Number(s.trial_days); return Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0; };
export const leftWords = n => (n <= 1 ? 'ends today' : n === 2 ? 'ends tomorrow' : `${n} days left`);

// Stripe payment link with your account attached, so the payment is matched to you (stripe_sync.py)
export function proCheckout(link, session) {
  if (!link) return null;
  try {
    const u = new URL(link);
    if (session?.user?.id) u.searchParams.set('client_reference_id', session.user.id);
    if (session?.user?.email) u.searchParams.set('prefilled_email', session.user.email);
    return u.toString();
  } catch { return link; }
}
// Points earn rates (29 Nov 2026, supabase/2026-11-29-earn-rates.sql). Only while Pro is on: Pro members earn
// earn_pro % of every check-in, streak bonus, milestone and weekly bounty, free accounts earn_free %. Pro off = 100% for all.
export const EARN_FREE = 25, EARN_PRO = 150;
export const earnRates = (s = getSettings()) => ({ free: Number(s.earn_free) || EARN_FREE, pro: Number(s.earn_pro) || EARN_PRO });
export const timesMore = r => { const x = r.pro / r.free; return (x >= 10 || Number.isInteger(x) ? Math.round(x) : x.toFixed(1)) + '×'; };
export const FREE_ALERTS = 1;              // price alerts without Pro (only while Pro is switched on)
// Collectr-style Pro (30 Nov 2026): scanning, bulk scanning, full price history, export and filters, plus the earlier perks.
// 'scan-outline' and 'sparkles-outline' get their numbers filled in on the Pro page.
export const PRO_PERKS = [
  ['scan-outline', 'Unlimited scanning', 'Free accounts get 30 scans a month'],
  ['layers-outline', 'Bulk scanning', 'Stack: scan a pile of cards one after another, then add them all at once'],
  ['trending-up-outline', 'Full price history', 'Every price back to the start. Free accounts see the last 3 months'],
  ['funnel-outline', 'Advanced filters', 'Filter your collection by language, condition, value and gain or loss'],
  ['download-outline', 'Export your collection', 'A CSV file for Excel or Google Sheets, any time'],
  ['document-text-outline', 'Weekly collection report', 'Every Monday: what your collection did, your biggest movers, new highs and cards near their highest price'],
  // 17 Dec 2026: market signals and the Deal Checker are off this list while only testers have them (src/beta.jsx).
  // Lee: sell Pro on what works every time. Put each line back when its tool is opened to every Pro member:
  // ['analytics-outline', 'Market signals on card pages', 'How fast a card sells, how many are listed, Australian vs imported cost and whether it’s worth grading, on the cards we have that data for'],
  // 16 Dec 2026: the deals board is off this list while it's often empty (Lee: don't promise what Pro can't show).
  // Put it back once the board holds 3+ rows most of the day for a week:
  // ['podium-outline', 'The deals board', 'The best eBay listings right now, ranked: our top pick first, each one under recent sales of the exact card and checked every 30 minutes'],
  // 16 Dec 2026: app/check.jsx. Pro only (Lee): free accounts get no checks.
  // ['shield-checkmark-outline', 'Deal Checker', 'Paste any eBay link, or a listing’s title and price from anywhere else: good buy, fair or overpriced against what that exact card sells for, delivered to Australia. 30 checks a day'],
  // 30 Dec 2026: "Before it spikes" came off this list. Of the 27 cards it had flagged with two weeks behind them, none
  // rose 5% and 16 fell 5% or more (similar cards: -3%). The list is free in Meta now, with no claim about the price.
  ['sparkles-outline', 'More points on everything', 'Check-ins, streaks, milestones and weekly bounties all pay more'],
  ['pricetag-outline', 'eBay deal alerts', 'A phone alert when an Australian eBay seller lists your card under the price you set, postage included'],
  ['pulse-outline', 'Alerts on cards you own', 'A phone alert when an English card you own, worth A$10 or more, jumps or drops 20% in a week or hits its highest price ever'],
  ['notifications-outline', 'Unlimited price alerts', `Free accounts get ${FREE_ALERTS}`],
  ['pricetags-outline', 'eBay sold prices first', 'Your tracked cards go to the front of the daily lookups'],
  // Binders (14 Dec 2026): src/binders.js FREE_BINDERS / PRO_GRIDS, app/binder/[id].jsx
  ['book-outline', 'Unlimited binders', 'Free accounts keep 1'],
  ['grid-outline', 'Slab and playset pages', '4-pocket pages for slabs and 12-pocket pages for playsets (free binders use 9)'],
  ['stats-chart-outline', 'Binder value tracking', 'Gain on what you paid, this week’s move, the top mover, page totals, and missing cards that are cheap on eBay right now'],
  ['ribbon-outline', 'Trade and sale ribbons', 'Mark cards in a binder for trade, for sale with your price, or hold'],
  ['image-outline', 'Binder pictures', 'A clean picture of your pages with prices, ready for trade groups and Discord'],
  ['albums-outline', 'Page dividers', 'Name pages, move whole pages, add a blank page'],
  ['print-outline', 'Print missing cards', 'Real-size placeholders (63 × 88 mm) for the empty pockets of a set binder'],
  // 18 Dec 2026: verified trades and consignment (src/desk.js) are off this list while only testers have them.
  // Put both back when the desk is opened to everyone (Trade desk › Setup):
  // ['shield-checkmark-outline', 'Cheaper verified trades', 'We check both sides of a swap and send the cards on. Members pay A$5, A$7 or A$11 a trade, not A$8, A$12 or A$18'],
  // ['storefront-outline', 'Keep more when we sell your cards', 'Sell through our store at 10% commission, not 15%'],
  // 4th field = the feature switch in src/soon.js it waits on. While that switch is off the perk is NOT part of what
  // Pro gives: the Pro page lists it under "Coming to Pro", apart from (and after) what members get today.
  ['flash-outline', 'Restocks 10 minutes sooner', 'Shop and watcher restocks reach you first, on the feed and as phone alerts', 'restocks'],
];

// Pro in the iPhone / Android app (8 Dec 2026). Apple and Google require subscriptions sold inside an app to go
// through them, so the app sells Pro with in-app purchase through RevenueCat (react-native-purchases); the website
// keeps Stripe (src/earn.js). After a purchase or restore, the iap-check Edge Function writes the membership into
// the database, so Pro is on everywhere straight away. Setup steps: market-app/APP-STORE.md.
//
// RevenueCat: entitlement "pro"; the current offering's Monthly and Annual packages
// (App Store products onemate_pro_monthly and onemate_pro_year).
import { Platform } from 'react-native';
import Purchases from 'react-native-purchases';
import { supabase } from './data';

const KEY = Platform.OS === 'ios' ? process.env.EXPO_PUBLIC_RC_IOS_KEY : process.env.EXPO_PUBLIC_RC_ANDROID_KEY;
export const iapApp = true;                       // Pro is sold by the phone's store here, never by Stripe
export const iapReady = !!KEY;
export const storeName = Platform.OS === 'ios' ? 'Apple' : 'Google Play';
export const manageUrl = Platform.OS === 'ios' ? 'https://apps.apple.com/account/subscriptions' : 'https://play.google.com/store/account/subscriptions';

let configured = false, who = null;
async function ready(uid) {
  if (!KEY) throw new Error('Pro isn’t on sale in the app yet.');
  if (!uid) throw new Error('Sign in first.');
  if (!configured) { Purchases.configure({ apiKey: KEY, appUserID: uid }); configured = true; who = uid; }
  else if (who !== uid) { await Purchases.logIn(uid); who = uid; }
}

// { monthly, yearly }: each { pkg, price: 'A$4.99', perMonth: 'A$3.33' (yearly) } or null
export async function loadPlans(uid) {
  await ready(uid);
  const o = (await Purchases.getOfferings()).current;
  const one = p => (p ? { pkg: p, price: p.product.priceString, perMonth: p.product.pricePerMonthString || null, title: p.product.title } : null);
  return { monthly: one(o?.monthly), yearly: one(o?.annual) };
}

// the database's view after the store's answer: { member, until, source, status }
async function check() {
  const r = await supabase.functions.invoke('iap-check', { method: 'POST' });
  if (r.error) throw new Error('Your purchase went through, but Pro didn’t switch on yet. Tap “Restore purchases” in a minute.');
  return r.data;
}

// buy a plan; null if the person closed the store's sheet
export async function buy(plan, uid) {
  await ready(uid);
  try { await Purchases.purchasePackage(plan.pkg); } catch (e) { if (e && e.userCancelled) return null; throw new Error(e?.message || String(e)); }
  return check();
}

export async function restore(uid) {
  await ready(uid);
  await Purchases.restorePurchases();
  return check();
}

// The owner's store (29 Nov 2026): live listings anyone can see, buy requests, and the owner's tools.
// Database: store_listings / store_requests and the public 'store' photo bucket (supabase/2026-11-29-earn.sql).
import { useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { gameOfKey, useData, supabase } from './data';

const SB_URL = process.env.EXPO_PUBLIC_SUPABASE_URL;
export const storePhoto = path => (path && SB_URL ? `${SB_URL}/storage/v1/object/public/store/${path}` : null);
export const KIND_NAMES = { single: 'Single', sealed: 'Sealed', graded: 'Graded', other: 'Other' };

let listings = null, at = 0, loadP = null, ready = false;   // ready = the store tables exist
const subs = new Set();
const tell = () => subs.forEach(f => f(listings));
AsyncStorage.getItem('store:listings').then(t => { if (t && !listings) { try { listings = JSON.parse(t); tell(); } catch {} } }).catch(() => {});

export function loadListings(force) {
  if (!supabase) return Promise.resolve([]);
  if (loadP) return loadP;
  if (!force && listings && Date.now() - at < 5 * 60000) return Promise.resolve(listings);
  loadP = supabase.from('store_listings').select('*').order('created_at', { ascending: false }).limit(500).then(r => {
    if (r.error) { ready = false; listings = listings || []; return listings; }
    ready = true; listings = r.data || []; at = Date.now();
    AsyncStorage.setItem('store:listings', JSON.stringify(listings.filter(x => x.status === 'live'))).catch(() => {});
    tell(); return listings;
  }, () => listings || []).finally(() => { loadP = null; });
  return loadP;
}
export const storeReady = () => ready;

// { all, live, byCard: Map(card key -> live listings), reload }
export function useListings() {
  const game = useData()?.game || 'op';               // the store shows the game you're in (all: every listing, for the owner)
  const [l, setL] = useState(listings);
  useEffect(() => { subs.add(setL); loadListings(); return () => subs.delete(setL); }, []);
  return useMemo(() => {
    const all = l || [], live = all.filter(x => x.status === 'live' && x.qty > 0 && gameOfKey(x.k) === game), byCard = new Map();
    for (const x of live) if (x.k) (byCard.get(x.k) || byCard.set(x.k, []).get(x.k)).push(x);
    return { all, live, byCard, loaded: l != null, reload: () => loadListings(true) };
  }, [l, game]);
}

const err = (r, fallback) => {
  if (!r.error) return r;
  const m = r.error.message || fallback;
  throw new Error(/schema cache|does not exist|function public\./i.test(m) ? 'The store needs one database step first (supabase/2026-11-29-earn.sql).' : m);
};

export async function saveListing(l) {
  const r = err(await supabase.rpc('owner_save_listing', { l }));
  await loadListings(true);
  return r.data;
}
export async function setListingStatus(id, status) {
  err(await supabase.rpc('owner_listing_status', { lid: id, new_status: status }));
  await loadListings(true);
}
// a photo for a listing: made smaller on the phone, then put in the public store folder
export async function uploadListingPhoto(uri) {
  const small = await manipulateAsync(uri, [{ resize: { width: 1200 } }], { compress: 0.85, format: SaveFormat.JPEG });
  const body = await (await fetch(small.uri)).arrayBuffer();
  const path = `l/${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}.jpg`;
  err(await supabase.storage.from('store').upload(path, body, { contentType: 'image/jpeg', upsert: false, cacheControl: '31536000' }));
  return path;
}
export async function askToBuy(id, message, offer, qty) {
  return err(await supabase.rpc('ask_listing', { lid: id, msg: message || '', offer: offer || null, qty: qty || 1 })).data;
}
export async function myRequests() {
  const r = await supabase.from('store_requests').select('id,listing_id,offer,qty,message,status,created_at');
  return r.error ? [] : r.data || [];
}
export async function ownerRequests() { return err(await supabase.rpc('owner_requests')).data || []; }
export async function ownerPayments() { return err(await supabase.rpc('owner_payments')).data || []; }
export async function setPaymentStatus(id, status) { err(await supabase.rpc('owner_payment_status', { sid: id, new_status: status })); }
export async function setRequestStatus(id, status) { err(await supabase.rpc('owner_request_status', { rid: id, new_status: status })); }

// Stripe payment link for one listing, with the listing attached so the payment says what was bought
export function payLink(x) {
  if (!x?.pay_link) return null;
  try { const u = new URL(x.pay_link); u.searchParams.set('client_reference_id', 'listing-' + x.id); return u.toString(); } catch { return x.pay_link; }
}

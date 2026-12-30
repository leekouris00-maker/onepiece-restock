// Featured shops (8 Dec 2026): paid ad spots (supabase/2026-12-08f-featured-shops.sql). One advertiser shows per place
// (home, market, deals, card), rotating by day. Always labelled "Ad". Views count once per device per place per day,
// clicks every time (a few seconds apart); no account or personal details are sent, only the advertiser and place.
import React, { useEffect, useMemo, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { Image } from 'expo-image';
import Ionicons from '@expo/vector-icons/Ionicons';
import { supabase } from './data';
import { useTheme } from './theme';
import { T } from './ui';
import { storePhoto } from './store';
import { getPref, setPref } from './prefs';

export const PLACES = [['home', 'Home'], ['market', 'Market prices'], ['deals', 'eBay deals'], ['card', 'Card pages']];
const COLS = 'id,name,tagline,url,logo,places,active,starts,ends';
let cache = null, at = 0, loading = null;
const subs = new Set();

export function loadSponsors(force) {
  if (!supabase) return Promise.resolve([]);
  if (!force && cache && Date.now() - at < 10 * 60e3) return Promise.resolve(cache);
  if (loading) return loading;
  loading = supabase.from('sponsors').select(COLS).then(r => {
    cache = r.error ? [] : (r.data || []); at = Date.now(); subs.forEach(f => f(cache)); return cache;
  }, () => []).finally(() => { loading = null; });
  return loading;
}
export const logoUrl = l => (!l ? null : /^https:\/\//.test(l) ? l : storePhoto(l));
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Australia/Melbourne' });
const running = (s, day) => s.active && (!s.starts || s.starts <= day) && (!s.ends || s.ends >= day);

// the advertiser for a place today (several advertisers on one place take turns, a different one each day)
export function useSponsor(place) {
  const [list, setList] = useState(cache || []);
  useEffect(() => { subs.add(setList); loadSponsors(); return () => subs.delete(setList); }, []);
  return useMemo(() => {
    const day = today(), here = list.filter(s => running(s, day) && (s.places || []).includes(place));
    if (!here.length) return null;
    const n = Math.floor(Date.parse(day) / 864e5);
    return here.sort((a, b) => a.id.localeCompare(b.id))[n % here.length];
  }, [list, place]);
}

const lastClick = {};
export function sponsorHit(s, place, what) {
  if (!supabase || !s) return;
  const go = () => supabase.rpc('sponsor_hit', { sid: s.id, spot: place, what }).then(() => {}, () => {});
  if (what === 'click') {
    const k = s.id + place;
    if (lastClick[k] && Date.now() - lastClick[k] < 5000) return;
    lastClick[k] = Date.now(); go(); return;
  }
  const key = `adSeen:${s.id}:${place}`;
  getPref(key, '').then(d => { const t = today(); if (d !== t) { setPref(key, t); go(); } });
}
export function sponsorLink(url, place) {
  try {
    const u = new URL(url);
    if (!u.searchParams.has('utm_source')) { u.searchParams.set('utm_source', 'onemate'); u.searchParams.set('utm_medium', 'featured'); u.searchParams.set('utm_campaign', place); }
    return u.toString();
  } catch { return url; }
}

// the ad itself: a slim card, clearly marked
export function FeaturedShop({ place, style }) {
  const c = useTheme(), s = useSponsor(place);
  useEffect(() => { if (s) sponsorHit(s, place, 'view'); }, [s?.id, place]);
  if (!s) return null;
  const logo = logoUrl(s.logo);
  const open = () => { sponsorHit(s, place, 'click'); Linking.openURL(sponsorLink(s.url, place)); };
  return <SponsorCard s={s} logo={logo} onPress={open} style={style} c={c} />;
}

export function SponsorCard({ s, logo, onPress, style, c }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="link" accessibilityLabel={`Advertisement: ${s.name}${s.tagline ? `, ${s.tagline}` : ''}. Opens their website`}
      style={({ pressed, hovered }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: c.line,
        backgroundColor: pressed || hovered ? c.raise : c.panel }, style]}>
      <View style={{ width: 48, height: 48, borderRadius: 10, overflow: 'hidden', backgroundColor: c.soft, alignItems: 'center', justifyContent: 'center' }}>
        {logo ? <Image alt="" source={{ uri: logo }} style={{ width: 48, height: 48 }} contentFit="cover" /> : <T w="bold" size={20}>{s.name.slice(0, 1).toUpperCase()}</T>}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <T size={10.5} w="bold" mute style={{ letterSpacing: 0.8 }}>FEATURED SHOP</T>
          <View style={{ paddingHorizontal: 5, borderRadius: 4, borderWidth: 1, borderColor: c.line }}><T size={10} mute w="semi">Ad</T></View>
        </View>
        <T w="semi" size={15} numberOfLines={1}>{s.name}</T>
        {s.tagline ? <T mute size={12.5} numberOfLines={1}>{s.tagline}</T> : null}
      </View>
      <Ionicons name="open-outline" size={17} color={c.mute} />
    </Pressable>
  );
}

// ---------- owner ----------
export async function ownerSponsors() { const r = await supabase.rpc('owner_sponsors'); if (r.error) throw new Error(r.error.message); return r.data || []; }
export async function saveSponsor(s) { const r = await supabase.rpc('owner_save_sponsor', { s }); if (r.error) throw new Error(r.error.message); await loadSponsors(true); return r.data; }
export async function deleteSponsor(id) { const r = await supabase.rpc('owner_delete_sponsor', { sid: id }); if (r.error) throw new Error(r.error.message); await loadSponsors(true); }
export async function sponsorDays(id, month) { const r = await supabase.rpc('owner_sponsor_days', { sid: id, month }); if (r.error) throw new Error(r.error.message); return r.data || []; }

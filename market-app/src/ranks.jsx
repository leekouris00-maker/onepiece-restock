// The bounty ranks on screen (27 Dec 2026):
//   RankPanel    your rank, how far to the next, and the ladder: your own poster at each of the six ranks (poster page)
//   RankSheet    one rank close up: your poster as it will look there, what it needs and its rank-up points
//   RankUpHost   the full-screen moment when your bounty first passes a rank (kept per account on this device)
import React, { useEffect, useRef, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import Svg, { G, Path } from 'react-native-svg';
import { useData } from './data';
import { useTheme } from './theme';
import { Button, FitT, Panel, Sheet, T } from './ui';
import { Bar, BountyBreakdown } from './bounty';
import { Medal } from './medal';
import { celebrate } from './fxkit';
import { haptic } from './haptic';
import { getPref, setPref } from './prefs';
import { DEFAULTS, FRAMES, RANK_FRAME } from './posterart';
import { PosterCanvas } from './posterview';
import { LookPoster } from './lookposter';
import { RANKS, berries, rankOf } from './points';
import { pressed } from './a11y';

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI'];
export const rankNo = i => `Rank ${ROMAN[i]} of ${ROMAN[RANKS.length - 1]}`;
const frameOf = id => FRAMES[RANK_FRAME[id]]?.label || '';
// the colour behind each rank's rank-up screen, and its progress bar in the sheet
const TINT = {
  rookie: ['#1d140b', '#a86a3b'], supernova: ['#13243a', '#d59a4e'], worstgen: ['#1d2731', '#a9b5c0'],
  warlord: ['#152740', '#d9a536'], emperor: ['#3c0b10', '#c8323c'], king: ['#221a52', '#8f7cf0'],
};

const STEP = 128;      // one rung of the ladder: a poster and the gap after it
export function RankPanel({ pts, poster, d, open, setOpen }) {
  const c = useTheme(), rail = useRef(null), [w, setW] = useState(0);
  const b = pts.bounty || 0, r = rankOf(b), card = poster ? poster.top : null;
  // opens with the rank you're on at the left and the next one beside it
  useEffect(() => { if (w && rail.current) rail.current.scrollTo({ x: Math.max(0, Math.min(r.i * STEP - 20, RANKS.length * STEP - w)), animated: false }); }, [w, r.i]);
  return (
    <Panel>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Medal id={r.id} size={84} style={{ marginVertical: -4, marginLeft: -6 }} />
        <View style={{ flex: 1, gap: 1 }}>
          <T mute size={13}>{rankNo(r.i)}</T>
          <FitT w="bold" size={24} min={15}>{r.label}</FitT>
        </View>
        <View style={{ alignItems: 'flex-end', gap: 1 }}>
          <T mute size={13}>Bounty</T>
          <T w="bold" size={20}>{berries(b, true)}</T>
        </View>
      </View>
      {r.next ? <View style={{ gap: 7 }}>
        <Bar frac={r.frac} h={10} color={c.gold} />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <T mute size={13}>{`${berries(r.toNext, true)} to ${r.next.label}`}</T>
          <T mute size={13}>{berries(r.next.at, true)}</T>
        </View>
      </View> : <T mute size={13}>Top rank. Your bounty keeps growing.</T>}
      {/* your poster at every rank: what you've reached in full light, what's ahead waiting in the dark */}
      <View onLayout={e => setW(Math.round(e.nativeEvent.layout.width))} style={{ marginHorizontal: -16, marginTop: 4 }} testID="rank-ladder">
        <ScrollView ref={rail} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 6, gap: 12 }}>
          {RANKS.map((x, i) => {
            const got = b >= x.at, on = i === r.i, next = i === r.i + 1;
            return (
              <Pressable key={x.id} onPress={() => setOpen(x.id)} accessibilityRole="button" style={({ pressed: p }) => ({ width: STEP - 12, gap: 7, opacity: p ? 0.75 : 1 })}
                accessibilityLabel={`Your poster as ${x.label}, ${x.at ? berries(x.at, true) : 'starting rank'}. ${on ? 'You’re here' : got ? 'Reached' : 'Not reached yet'}. ${frameOf(x.id)}`}>
                <View style={{ borderRadius: 10, borderWidth: 2, borderColor: on ? c.brand : 'transparent', padding: 2, margin: -4, alignSelf: 'flex-start' }}>
                  <LookPoster slot="rank" val={x.id} card={card} d={d} width={STEP - 12} dim={got ? 0 : next ? 0.3 : 0.62} locked={!got} color={next ? c.brandHi : c.label} />
                </View>
                <View>
                  <T w={on || next ? 'semi' : 'medium'} size={13} numberOfLines={1} style={{ color: got || next ? c.ink : c.label }}>{x.label}</T>
                  <T size={12} mute numberOfLines={1} style={next ? { color: c.brandHi } : null}>{on ? 'You’re here' : got ? 'Reached' : next ? `${berries(x.at - b, true)} to go` : berries(x.at, true)}</T>
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
      <BountyBreakdown pts={pts} />
      <T mute size={12}>Spending points never lowers your bounty, and you keep every poster you reach.</T>
      <RankSheet pts={pts} poster={poster} d={d} id={open} onPick={setOpen} onClose={() => setOpen(null)} />
    </Panel>
  );
}

function Row({ label, value, last }) {
  const c = useTheme();
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 16, paddingVertical: 11, borderTopWidth: 1, borderBottomWidth: last ? 1 : 0, borderColor: c.edge }}>
      <T mute size={15}>{label}</T>
      <T w="semi" size={15} style={{ flexShrink: 1, textAlign: 'right' }}>{value}</T>
    </View>
  );
}

export function RankSheet({ pts, poster, d, id, onPick, onClose }) {
  const c = useTheme();
  // keep the last rank while the sheet closes, so it doesn't jump
  const [last, setLast] = useState(id);
  useEffect(() => { if (id) setLast(id); }, [id]);
  const i = Math.max(0, RANKS.findIndex(x => x.id === (id || last))), x = RANKS[i];
  const b = pts.bounty || 0, r = rankOf(b), got = b >= x.at, prev = RANKS[i - 1];
  const pays = pts.rankV >= 1 && pts.act != null && x.reward;
  const claimed = pays && pts.ranks.has(x.id), ready = pays && !claimed && pts.act >= x.at;
  const status = x.id === r.id ? 'You’re here' : got ? 'Reached' : `${berries(x.at - b, true)} to go`;
  const go = () => { onClose(); if (ready || !got) router.push({ pathname: '/rewards', params: { tab: 'bounties' } }); };
  return (
    <Sheet open={!!id} onClose={onClose}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        {RANKS.map(y => {
          const on = y.id === x.id;
          return (
            <Pressable key={y.id} onPress={() => onPick(y.id)} accessibilityRole="button" {...pressed(on)} accessibilityLabel={y.label}
              style={{ width: 52, height: 52, borderRadius: 8, borderWidth: 1, borderColor: on ? c.faint : 'transparent', backgroundColor: on ? c.raise : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
              <Medal id={y.id} size={44} locked={b < y.at} />
            </Pressable>
          );
        })}
      </View>
      <View style={{ alignItems: 'center', gap: 2, paddingTop: 6 }}>
        {/* your own poster, as it is the day you get there */}
        {poster && Platform.OS === 'web' ? <View style={{ width: '100%', maxWidth: 290 }}>
          <PosterCanvas key={x.id} data={{ ...poster.data, ...DEFAULTS, border: poster.data.border, haki: poster.data.haki, frame: RANK_FRAME[x.id], rank: x.label, rankId: x.id, bounty: berries(Math.max(x.at, got ? b : x.at)) }}
            urls={poster.urls} label={`Your poster as ${x.label}`} style={{ borderRadius: 12 }} />
        </View> : poster ? <LookPoster slot="rank" val={x.id} card={poster.top} d={d} width={250} radius={12} /> : <Medal id={x.id} size={190} label={`${x.label} medal`} />}
        <T mute size={13} style={{ marginTop: 10 }}>{rankNo(i)}</T>
        <T w="bold" size={24}>{x.label}</T>
        <T size={15} style={{ color: c.label }}>{status}</T>
      </View>
      {!got ? <Bar frac={prev && b > prev.at ? (b - prev.at) / (x.at - prev.at) : 0} h={10} color={TINT[x.id][1]} /> : null}
      <View style={{ marginTop: 4 }}>
        <Row label="Bounty needed" value={x.at ? berries(x.at, true) : 'None'} />
        <Row label="Poster design" value={frameOf(x.id)} last={!pays} />
        {pays ? <Row label="Rank-up points" value={`+${x.reward.toLocaleString()}${claimed ? ' (claimed)' : ready ? ' (ready to claim)' : ''}`} last /> : null}
      </View>
      {pays && !claimed ? <T mute size={13}>{`Rank-up points count your activity bounty: check-ins, streaks, milestones and weekly bounties. Yours is ${berries(pts.act, true)}.`}</T> : null}
      <View style={{ paddingTop: 6 }}>
        <Button ghost={got && !ready} onPress={go}>{ready ? `Claim ${x.reward.toLocaleString()} points` : got ? 'Close' : 'See ways to earn'}</Button>
      </View>
    </Sheet>
  );
}

// 24 thin rays, fading into the dark: the light behind a new medal
const RAYS = Array.from({ length: 24 }, (_, k) => k * 15);
function RankUp({ rank, bounty, onClose, onPoster }) {
  const c = useTheme(), [bg, hue] = TINT[rank.id];
  useEffect(() => { celebrate(); haptic('success'); }, []);
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: bg, overflow: 'hidden' }}>
        <View pointerEvents="none" style={{ position: 'absolute', left: '50%', top: 230, marginLeft: -1400, marginTop: -1400 }}>
          <Svg width={2800} height={2800} viewBox="-1400 -1400 2800 2800"><G fill={hue} opacity={0.1}>{RAYS.map(a => <Path key={a} d="M0 0L1700 -50L1700 50Z" transform={`rotate(${a})`} />)}</G></Svg>
        </View>
        <ScrollView contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, paddingVertical: 48, gap: 4 }}>
          <Medal id={rank.id} size={280} label={`${rank.label} medal`} />
          <T size={15} style={{ color: c.label, marginTop: 14 }}>New rank</T>
          <T w="bold" size={42} accessibilityRole="header" style={{ textAlign: 'center' }}>{rank.label}</T>
          <T size={17} style={{ textAlign: 'center' }}>{`Your bounty is ${berries(bounty)}`}</T>
          <T size={15} style={{ color: c.label, textAlign: 'center', marginTop: 18, maxWidth: 320 }}>{`Your wanted poster has been made again: ${frameOf(rank.id)}.`}</T>
          <View style={{ width: '100%', maxWidth: 360, gap: 8, marginTop: 26 }}>
            <Button onPress={onPoster}>See my poster</Button>
            <Button ghost onPress={onClose}>Not now</Button>
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}

// Watches your bounty on the pages where it's earned and shown. The first time an account is seen on a device its rank
// is only noted, so nobody is congratulated for a rank they've had for weeks.
export function RankUpHost({ pts, onPosterPage }) {
  const d = useData(), uid = d.session?.user?.id;
  const [up, setUp] = useState(null);
  const b = pts.mode === 'server' ? pts.bounty : null;
  useEffect(() => {
    if (!uid || b == null) return undefined;
    let alive = true;
    const key = `rankSeen:${uid}`, now = rankOf(b);
    getPref(key, null).then(seen => {
      if (!alive || (seen != null && now.i <= seen)) return;
      setPref(key, now.i);
      if (seen != null) setUp({ rank: now, bounty: b });
    });
    return () => { alive = false; };
  }, [uid, b]);
  if (!up) return null;
  return <RankUp {...up} onClose={() => setUp(null)} onPoster={() => { setUp(null); if (!onPosterPage) router.push('/poster'); }} />;
}

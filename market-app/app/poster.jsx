// Your wanted poster (27 Nov 2026): bounty, rank and collection at a glance, shareable as a picture.
// The design is our own (no One Piece artwork); the "photo" is your most valuable card.
// 8 Dec 2026: on the web the poster is drawn on a canvas (src/posterart.js), so the screen shows exactly what's shared.
import React, { useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { clean, track, useData, useTrack } from '../src/data';
import { FRAMES, RANK_FRAME, SLOTS, paintPoster, posterBlob } from '../src/posterart';
import { PosterCanvas, Swatch, ownsLook, usePoster } from '../src/posterview';
import { useTheme } from '../src/theme';
import { Button, CardArt, Chip, Panel, T } from '../src/ui';
import { usePref } from '../src/prefs';
import { toast } from '../src/toast';
import { RANKS, berries, lookShows, rankOf, tierOf, unlockFor, usePoints } from '../src/points';
import { Bar, BountyBreakdown, RankBadge } from '../src/bounty';
import { refUrl, useMyReferral } from '../src/referral';
import { ChipRow } from '../src/screen';

const INK = '#3b2a1a', PAPER = '#ead7aa', PAPER2 = '#d9c08a';
const SERIF = Platform.OS === 'web' ? 'Georgia, "Times New Roman", serif' : undefined;

export default function Poster() {
  const d = useData(), c = useTheme(), pts = usePoints();
  useTrack('poster');
  const email = d.session?.user?.email || '';
  const [name, setName] = usePref('posterName', '');
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const P = usePoster(pts);
  const { shown, top, chosen, ranked, topName, looks } = P;
  const b = P.bounty, r = rankOf(b);
  const [pickCard, setPickCard] = useState(false);
  const [slot, setSlot] = useState('frame');
  const save = (item, fr) => pts.setPoster(item, fr).catch(e => toast(/set_poster|schema cache|does not exist/i.test(e.message) ? 'Needs the 12 Dec database update' : e.message));
  // 12 Dec 2026: every slot of the poster (frames keep their own call, with the card)
  const applyLook = (sl, id) => {
    if (sl === 'frame') return save(top && chosen ? top.id : null, id === RANK_FRAME[r.id] ? null : id);
    return pts.setPosterLook(sl, id).catch(e => toast(/set_poster_look|schema cache|does not exist/i.test(e.message) ? 'Needs the poster looks database update' : e.message));
  };
  const { r: myRef } = useMyReferral(!!d.session);
  const posterData = P.data;

  // web: the poster canvas (drawn below by PosterCanvas); share exactly that picture (moving parts as a still)
  const canvasRef = useRef(null), clean_ = useRef(true), picRef = useRef(null);
  const share = async () => {
    if (Platform.OS !== 'web' || !canvasRef.current) { toast('Sharing the poster works in the web app for now'); return; }
    setBusy(true);
    try {
      let blob = clean_.current ? await posterBlob(paintPoster(document.createElement('canvas'), { ...posterData, pic: picRef.current, still: true })) : null;
      if (!blob) {          // the card picture's server didn't allow it into a saved picture: share without it
        const tmp = paintPoster(document.createElement('canvas'), { ...posterData, pic: null, still: true });
        blob = await posterBlob(tmp);
        toast('Shared without the card picture (its server wouldn’t allow it)');
      }
      const file = new File([blob], 'my-bounty.png', { type: 'image/png' });
      track('share');          // counts for the daily quest "Share your poster or a binder page"
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        // 12 Dec 2026: the shared poster carries your invite link (?ref=), so anyone who joins from it counts as your referral
        const text = myRef && myRef.code ? `My OneMate bounty. Track your One Piece cards: ${refUrl(myRef.code)}` : undefined;
        try { await navigator.share({ files: [file], title: 'My bounty', text }); } catch (e) { if (e?.name !== 'AbortError') throw e; }
      } else {
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'my-bounty.png'; a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        toast('Poster saved as a picture');
      }
    } catch (e) { toast(e.message || String(e)); } finally { setBusy(false); }
  };
  const stats = posterData.stats;
  void clean; void RANKS;

  if (pts.mode === 'signedout') return (
    <View style={{ flex: 1, backgroundColor: c.bg, padding: 18, gap: 12 }}>
      <T w="bold" size={22}>Sign in to get a bounty</T>
      <Button onPress={() => router.push({ pathname: '/account', params: { back: '1' } })}>Sign in</Button>
    </View>
  );

  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={{ padding: 18, paddingBottom: 60, gap: 16, width: '100%', maxWidth: 520, alignSelf: 'center' }}>
      {/* the poster */}
      {Platform.OS === 'web' ? <PosterCanvas data={posterData} urls={P.urls} canvasRef={canvasRef} cleanRef={clean_} picRef={picRef} label={`Wanted poster: ${shown}, ${berries(b)}, ${r.label}`} /> : <View accessibilityLabel={`Wanted poster: ${shown}, ${berries(b)}, ${r.label}`}
        style={{ backgroundColor: PAPER, borderRadius: 6, padding: 18, gap: 10, alignItems: 'center', borderWidth: 6, borderColor: PAPER2 }}>
        <T style={{ fontFamily: SERIF, fontSize: 56, lineHeight: 62, fontWeight: '900', color: INK, letterSpacing: 4 }}>WANTED</T>
        <View style={{ width: '100%', aspectRatio: 1.25, backgroundColor: '#5b4630', borderWidth: 3, borderColor: INK, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
          {top ? <CardArt k={top.card} num={top.num} width={150} big /> : <Ionicons name="help" size={90} color={PAPER} />}
        </View>
        <T style={{ fontFamily: SERIF, fontSize: 30, fontWeight: '800', color: INK, textTransform: 'uppercase', letterSpacing: 1 }} numberOfLines={1} adjustsFontSizeToFit>{shown}</T>
        <T style={{ fontFamily: SERIF, fontSize: 30, fontWeight: '900', color: INK }} numberOfLines={1} adjustsFontSizeToFit>{berries(b)}</T>
        <View style={{ height: 2, alignSelf: 'stretch', backgroundColor: INK, opacity: 0.5 }} />
        <T style={{ fontFamily: SERIF, fontSize: 18, fontWeight: '800', color: INK, letterSpacing: 3 }}>{r.label.toUpperCase()}</T>
        <T style={{ fontSize: 12.5, color: INK, opacity: 0.8, textAlign: 'center' }}>{stats}</T>
        <T style={{ fontSize: 10.5, color: INK, opacity: 0.6 }}>OneMate</T>
      </View>}

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}><Button icon="share-outline" disabled={busy} onPress={share}>{busy ? 'Making the picture…' : 'Share poster'}</Button></View>
        <Button ghost icon="create-outline" onPress={() => setEditing(e => !e)}>Name</Button>
      </View>
      {/* 12 Dec 2026: every look on the poster, slot by slot. Locked looks show what they cost and where they come from. */}
      {pts.mode === 'server' ? <Panel title="Customise" right={<Pressable onPress={() => router.push('/shop')} hitSlop={8}><T w="semi" size={13} style={{ color: c.accent }}>Points shop ›</T></Pressable>}>
        <ChipRow>
          {SLOTS.filter(x => x.id === 'frame' || (pts.looks && (x.id !== 'haki' || pts.lookLv >= 2))).map(x => <Chip key={x.id} on={slot === x.id} onPress={() => setSlot(x.id)}>{x.label}</Chip>)}
        </ChipRow>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {Object.entries(SLOTS.find(x => x.id === slot).looks).filter(([id, f]) => {
            if (slot === 'frame' && f.rank) return true;
            return lookShows(pts, slot, id);
          }).map(([id, f]) => {
            const mine = ownsLook(pts, slot, id, b), on = looks[slot] === id;
            const u = unlockFor(slot, id), t = u ? tierOf(u.tier) : null;
            const why = mine ? (on ? 'On your poster' : 'Tap to use')
              : slot === 'frame' && f.rank ? `Reach ${RANKS.find(x => x.id === f.rank)?.label}`
              : u && u.bonus ? `${t.label} bonus` : u ? `${u.item.cost.toLocaleString()} pts · ${t ? t.label : 'Shop'}` : '';
            return (
              <Pressable key={id} accessibilityRole="button" accessibilityLabel={`${f.label}. ${why}`}
                onPress={() => (mine ? (on ? null : applyLook(slot, id)) : router.push({ pathname: '/shop', params: u && !u.bonus ? { item: u.id } : {} }))}
                style={{ width: 104, gap: 4 }}>
                <View style={{ borderRadius: 10, borderWidth: 2, borderColor: on ? c.accent : 'transparent', padding: 1 }}>
                  <Swatch slot={slot} id={id} width={98} height={69} dim={!mine} color={t ? t.color : c.gold} />
                  {!mine ? <View style={{ position: 'absolute', top: 5, right: 5, width: 22, height: 22, borderRadius: 11, backgroundColor: 'rgba(0,0,0,0.65)', alignItems: 'center', justifyContent: 'center' }}>
                    <Ionicons name="lock-closed" size={12} color={t ? t.color : c.mute} />
                  </View> : null}
                </View>
                <T size={12} w={on ? 'bold' : 'semi'} numberOfLines={1}>{f.label}</T>
                <T size={11} mute numberOfLines={1} style={!mine && t ? { color: t.color } : null}>{why}</T>
              </Pressable>
            );
          })}
        </View>
        <T mute size={12}>{slot === 'frame' ? `Each rank has its own frame. ${r.next ? `${r.next.label} unlocks ${FRAMES[RANK_FRAME[r.next.id]]?.label}.` : 'You have every rank frame.'}` : 'Moving looks move on screen; the picture you share is a still of them.'}</T>
      </Panel> : null}
      {pts.mode === 'server' && ranked.length > 1 ? <Panel title="Card on your poster" right={<Pressable onPress={() => setPickCard(p => !p)} hitSlop={8}><T w="semi" size={13} style={{ color: c.accent }}>{pickCard ? 'Done' : 'Change'}</T></Pressable>}>
        <T mute size={12.5}>{chosen ? `You picked ${topName}.` : `Your most valuable card, ${topName}. Pick another here or with “Showcase on my poster” on any card in your collection.`}</T>
        {pickCard ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {ranked.slice(0, 8).map(o => (
            <Pressable key={o.id} onPress={() => save(o.id === ranked[0].id ? null : o.id, pts.poster ? pts.poster.frame : null)} accessibilityRole="button"
              accessibilityLabel={`Put ${clean(d.card(o.card)?.name || o.name)} on the poster`}
              style={{ borderRadius: 8, borderWidth: 2, borderColor: o.id === top?.id ? c.accent : 'transparent', padding: 2 }}>
              <CardArt k={o.card} num={o.num} width={58} />
            </Pressable>))}
        </View> : null}
      </Panel> : null}

      {editing ? <Panel>
        <T mute size={12.5}>The name on your poster (only you see it unless you share it).</T>
        <TextInput value={name} onChangeText={setName} placeholder={email.split('@')[0] || 'Your name'} placeholderTextColor={c.mute} maxLength={22} autoFocus
          onSubmitEditing={() => setEditing(false)} accessibilityLabel="Poster name"
          style={{ color: c.ink, backgroundColor: c.soft, borderRadius: 12, paddingHorizontal: 14, minHeight: 46, fontSize: 16 }} />
      </Panel> : null}

      {/* ranks */}
      <Panel title="Ranks">
        {r.next ? <View style={{ gap: 6 }}>
          <Bar frac={r.frac} />
          <T mute size={12.5}>{`${berries(r.toNext, true)} more bounty to ${r.next.label}`}</T>
        </View> : null}
        <BountyBreakdown pts={pts} />
        {RANKS.map(x => {
          const on = x.id === r.id, got = b >= x.at;
          return (
            <View key={x.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44, opacity: got ? 1 : 0.6 }}>
              <RankBadge rank={x} size={34} />
              <T w={on ? 'bold' : 'semi'} size={14.5} style={{ flex: 1, color: on ? c.accent : c.ink }}>{x.label}</T>
              <T mute size={13}>{x.at ? berries(x.at, true) : 'Start'}</T>
              {got ? <Ionicons name="checkmark-circle" size={18} color={c.accent} /> : <View style={{ width: 18 }} />}
            </View>
          );
        })}
        <T mute size={12}>Your bounty = activity (every point you’ve earned, at the full amount, ×฿1,000,000) + collection (set-completion bounty). Spending points never lowers it.</T>
      </Panel>
      <Pressable onPress={() => router.push('/rewards')} style={{ alignSelf: 'center', minHeight: 44, justifyContent: 'center' }}>
        <T w="semi" style={{ color: c.accent }}>Earn more bounty ›</T>
      </Pressable>
    </ScrollView>
  );
}

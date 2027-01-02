// Your wanted poster (27 Nov 2026): bounty, rank and collection at a glance, shareable as a picture.
// The design is our own (no One Piece artwork); the "photo" is your most valuable card.
// 8 Dec 2026: on the web the poster is drawn on a canvas (src/posterart.js), so the screen shows exactly what's shared.
import React, { useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, TextInput, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { clean, track, useData, useTrack } from '../src/data';
import { BORDERS, EFFECTS, FRAMES, HAKIS, INKS, PAPERS, PINS, RANK_FRAME, STAMPS, designOf, loadPlate, loadRankArt, paintPoster, posterBlob } from '../src/posterart';
import { PosterCanvas, ownsLook, usePoster } from '../src/posterview';
import { LookPoster } from '../src/lookposter';
import { useTheme } from '../src/theme';
import { Button, CardArt, Chip, Panel, T } from '../src/ui';
import { usePref } from '../src/prefs';
import { toast } from '../src/toast';
import { RANKS, berries, lookShows, rankOf, tierOf, unlockFor, usePoints } from '../src/points';
import { RankPanel, RankUpHost } from '../src/ranks';
import { refUrl, useMyReferral } from '../src/referral';
import { ChipRow } from '../src/screen';

// 3 Jan 2027: what you can change, four things instead of eight. A design is the whole poster: it lives in the frame slot,
// except the two that began as papers. Extras only shows for people who own something from before.
const of = (slot, looks, keep = () => true) => Object.entries(looks).filter(([id, f]) => keep(id, f)).map(([id, f]) => ({ slot, id, f }));
const CHOICES = [
  { id: 'design', label: 'Design', list: [...of('frame', FRAMES), ...of('paper', PAPERS, id => id === 'scorch' || id === 'black')] },
  { id: 'border', label: 'Card edge', list: of('border', BORDERS) },
  { id: 'haki', label: 'Haki', list: of('haki', HAKIS) },
  { id: 'fx', label: 'Devil Fruit', list: of('fx', EFFECTS, id => id !== 'embers') },
  { id: 'extra', label: 'Extras', list: [...of('pin', PINS, id => id !== 'tack'), ...of('stamp', STAMPS, id => id !== 'verified'), ...of('ink', INKS, id => id !== 'ink'), ...of('paper', PAPERS, id => id === 'salt'), ...of('fx', EFFECTS, id => id === 'embers')] },
];
const INK = '#3b2a1a', PAPER = '#ead7aa', PAPER2 = '#d9c08a';
const SERIF = Platform.OS === 'web' ? 'Georgia, "Times New Roman", serif' : undefined;

export default function Poster() {
  const d = useData(), c = useTheme(), pts = usePoints();
  useTrack('poster');
  const [name, setName] = usePref('posterName', '');
  const [editing, setEditing] = useState(false);
  const [looksOpen, setLooksOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const P = usePoster(pts);
  const { shown, top, chosen, ranked, topName, looks } = P;
  const b = P.bounty, r = rankOf(b);
  const [pickCard, setPickCard] = useState(false), [rankOpen, setRankOpen] = useState(null);
  const [slot, setSlot] = useState('design');
  const { width: winW } = useWindowDimensions(), tile = Math.floor((Math.min(winW, 520) - 36 - 40 - 20) / 3);
  const save = (item, fr) => pts.setPoster(item, fr).catch(e => toast(/set_poster|schema cache|does not exist/i.test(e.message) ? 'Needs the 12 Dec database update' : e.message));
  const design = designOf(looks);
  const wearing = x => (x.slot === 'frame' ? designOf({ frame: x.id }) === design : looks[x.slot] === x.id);
  const applyLook = async x => {
    try {
      if (x.slot === 'frame') {
        if (looks.paper !== 'parchment') await pts.setPosterLook('paper', 'parchment');
        await save(top && chosen ? top.id : null, x.id === RANK_FRAME[r.id] ? null : x.id);
      } else if (slot === 'extra' && looks[x.slot] === x.id) await pts.setPosterLook(x.slot, { pin: 'tack', stamp: 'verified', ink: 'ink', paper: 'parchment', fx: 'none' }[x.slot]);      // tap an extra again to take it off
      else await pts.setPosterLook(x.slot, x.id);
    } catch (e) { toast(/set_poster_look|schema cache|does not exist/i.test(e.message) ? 'Needs the poster looks database update' : e.message); }
  };
  const mine = x => ownsLook(pts, x.slot, x.id, b);
  const choices = CHOICES.map(x => ({ ...x, list: x.list.filter(y => (x.id === 'extra' ? mine(y) : (y.slot === 'frame' && y.f.rank) || lookShows(pts, y.slot, y.id))) }))
    .filter(x => (x.id === 'extra' ? x.list.length : x.id === 'design' || (pts.looks && (x.id !== 'haki' || pts.lookLv >= 2))));
  const choice = choices.find(x => x.id === slot) || choices[0];
  const { r: myRef } = useMyReferral(!!d.session);
  const posterData = P.data;

  // web: the poster canvas (drawn below by PosterCanvas); share exactly that picture (moving parts as a still)
  const canvasRef = useRef(null), clean_ = useRef(true), picRef = useRef(null);
  const share = async () => {
    if (Platform.OS !== 'web' || !canvasRef.current) { toast('Sharing the poster works in the web app for now'); return; }
    setBusy(true);
    try {
      await Promise.all([loadPlate(designOf(posterData)), loadRankArt(posterData.rankId)]);      // the design, medal and name plate belong on the shared picture too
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
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={{ padding: 18, paddingTop: 8, paddingBottom: 60, gap: 16, width: '100%', maxWidth: 520, alignSelf: 'center' }}>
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

      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}><Button disabled={busy} onPress={share} style={{ paddingHorizontal: 10 }}>{busy ? 'Making it…' : 'Share poster'}</Button></View>
        <Button ghost onPress={() => { setLooksOpen(false); setEditing(e => !e); }} style={{ paddingHorizontal: 16 }}>Name</Button>
        {pts.mode === 'server' ? <Button ghost onPress={() => { setEditing(false); setLooksOpen(o => !o); }} style={{ paddingHorizontal: 16 }}>{looksOpen ? 'Done' : 'Customise'}</Button> : null}
      </View>
      {editing ? <Panel>
        <T mute size={12.5}>The name on your poster (only you see it unless you share it).</T>
        <TextInput value={name} onChangeText={setName} placeholder="Your name" placeholderTextColor={c.mute} maxLength={22} autoFocus
          onSubmitEditing={() => setEditing(false)} accessibilityLabel="Poster name"
          style={{ color: c.ink, backgroundColor: c.soft, borderRadius: 12, paddingHorizontal: 14, minHeight: 46, fontSize: 16 }} />
      </Panel> : null}

      {looksOpen && pts.mode === 'server' ? <Panel title="Customise" right={<Pressable onPress={() => router.push({ pathname: '/shop', params: { shelf: 'poster' } })} hitSlop={8}><T w="semi" size={13} style={{ color: c.accent }}>Points shop ›</T></Pressable>}>
        <ChipRow>{choices.map(x => <Chip key={x.id} on={choice.id === x.id} onPress={() => setSlot(x.id)}>{x.label}</Chip>)}</ChipRow>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {choice.list.map(x => {
            const own = mine(x), on = wearing(x), u = unlockFor(x.slot, x.id), t = u ? tierOf(u.tier) : null;
            const why = own ? (on ? 'On your poster' : 'Tap to use')
              : x.slot === 'frame' && x.f.rank ? RANKS.find(y => y.id === x.f.rank)?.label
              : u && u.bonus ? `${t.label} bonus` : u ? `${u.item.cost.toLocaleString()} pts` : '';
            return (
              <Pressable key={x.slot + x.id} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${x.f.label}. ${why}`}
                onPress={() => (own ? (on && choice.id !== 'extra' ? null : applyLook(x)) : x.slot === 'frame' && x.f.rank ? setRankOpen(x.f.rank) : router.push({ pathname: '/shop', params: u && !u.bonus ? { item: u.id } : { shelf: 'poster' } }))}
                style={{ width: tile, gap: 5 }}>
                <View style={{ borderRadius: 10, borderWidth: 2, borderColor: on ? c.brand : 'transparent', padding: 1, marginHorizontal: -3 }}>
                  <LookPoster slot={x.slot} val={x.id} base={design} card={top} d={d} width={tile} locked={!own} dim={!own ? 0.28 : 0} color={t ? t.color : c.label} />
                </View>
                <View><T size={12.5} w={on ? 'bold' : 'medium'} numberOfLines={1}>{x.f.label}</T>
                  <T size={11.5} mute numberOfLines={1}>{why}</T></View>
              </Pressable>
            );
          })}
        </View>
        {choice.id === 'extra' ? <T mute size={12}>Yours from before. Tap one to put it on, and again to take it off.</T> : choice.id === 'design' ? null : <T mute size={12}>These move on screen. The picture you share is a still.</T>}
      </Panel> : null}
      {looksOpen && pts.mode === 'server' && ranked.length > 1 ? <Panel title="Card on your poster" right={<Pressable onPress={() => setPickCard(p => !p)} hitSlop={8}><T w="semi" size={13} style={{ color: c.accent }}>{pickCard ? 'Done' : 'Change'}</T></Pressable>}>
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

      {/* the ranks sit straight under the poster, each as your own poster at that rank; the looks open from Customise */}
      {pts.bounty != null ? <RankPanel pts={pts} poster={P} d={d} open={rankOpen} setOpen={setRankOpen} /> : null}
      <RankUpHost pts={pts} onPosterPage />
      <Pressable onPress={() => router.push('/rewards')} style={{ alignSelf: 'center', minHeight: 44, justifyContent: 'center' }}>
        <T w="semi" style={{ color: c.accent }}>Earn more bounty ›</T>
      </Pressable>
    </ScrollView>
  );
}

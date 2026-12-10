// Your wanted poster (27 Nov 2026): bounty, rank and collection at a glance, shareable as a picture.
// The design is our own (no One Piece artwork); the "photo" is your most valuable card.
// 8 Dec 2026: on the web the poster is drawn on a canvas (src/posterart.js), so the screen shows exactly what's shared.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { clean, ownImage, tcgImage, useData, useTrack } from '../src/data';
import { loadCardPicture, loadPosterFonts, paintPoster, posterBlob } from '../src/posterart';
import { useTheme } from '../src/theme';
import { Button, CardArt, Panel, T } from '../src/ui';
import { usePref } from '../src/prefs';
import { toast } from '../src/toast';
import { RANKS, berries, rankOf, usePoints } from '../src/points';
import { Bar, RankBadge } from '../src/bounty';
import { isApp, shareView } from '../src/device';

const INK = '#3b2a1a', PAPER = '#ead7aa', PAPER2 = '#d9c08a';
const SERIF = Platform.OS === 'web' ? 'Georgia, "Times New Roman", serif' : undefined;

export default function Poster() {
  const d = useData(), c = useTheme(), pts = usePoints();
  useTrack('poster');
  const email = d.session?.user?.email || '';
  const [name, setName] = usePref('posterName', '');
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const posterRef = useRef(null);
  const shown = (name || email.split('@')[0] || 'Collector').slice(0, 22);
  const b = pts.bounty || 0, r = rankOf(b);
  const live = d.owned.filter(o => o.status !== 'sold');
  const value = live.reduce((s, o) => s + (d.unitAt(o, 0) || 0) * (Number(o.qty) || 1), 0);
  const count = live.reduce((s, o) => s + (Number(o.qty) || 1), 0);
  const top = useMemo(() => live.filter(o => o.card && /^[tj]:/.test(o.card) && !o.card.startsWith('t:x-')).sort((x, y) => (d.unitAt(y, 0) || 0) - (d.unitAt(x, 0) || 0))[0] || null, [d.owned, d.cat]);
  const topName = top ? clean(d.card(top.card)?.name || top.name || '') : '';
  const topValue = top && d.unitAt(top, 0) ? d.aud(d.unitAt(top, 0)) : '';
  const done = [...(pts.sets || [])].filter(k => k.endsWith(':100')).length;
  const stats = `${d.aud(value)} collection · ${count.toLocaleString()} ${count === 1 ? 'card' : 'cards'}${done ? ` · ${done} ${done === 1 ? 'set' : 'sets'} complete` : ''}`;

  // web: the poster canvas (drawn below by PosterCanvas); share exactly that picture
  const canvasRef = useRef(null), clean_ = useRef(true);
  const share = async () => {
    if (isApp) {                       // the phone app: a picture of the poster on screen, then the share sheet
      setBusy(true);
      try { await shareView(posterRef, 'my-bounty.png'); } catch (e) { toast(e.message || String(e)); } finally { setBusy(false); }
      return;
    }
    if (Platform.OS !== 'web' || !canvasRef.current) { toast('Sharing the poster works in the web app for now'); return; }
    setBusy(true);
    try {
      let blob = clean_.current ? await posterBlob(canvasRef.current) : null;
      if (!blob) {          // the card picture's server didn't allow it into a saved picture: share without it
        const tmp = paintPoster(document.createElement('canvas'), { ...posterData, pic: null });
        blob = await posterBlob(tmp);
        toast('Shared without the card picture (its server wouldn’t allow it)');
      }
      const file = new File([blob], 'my-bounty.png', { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try { await navigator.share({ files: [file], title: 'My bounty' }); } catch (e) { if (e?.name !== 'AbortError') throw e; }
      } else {
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'my-bounty.png'; a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        toast('Poster saved as a picture');
      }
    } catch (e) { toast(e.message || String(e)); } finally { setBusy(false); }
  };
  const posterData = { hasCard: !!top, name: shown, bounty: berries(b), rank: r.label, stats, cardName: topName, cardValue: topValue,
    date: new Date().toLocaleDateString('en-AU', { month: 'short', year: 'numeric' }).toUpperCase() };
  const picUrls = top ? [ownImage(top.card, true), top.card.startsWith('t:') ? `https://wsrv.nl/?url=${encodeURIComponent(`tcgplayer-cdn.tcgplayer.com/product/${top.card.slice(2)}_400w.jpg`)}&w=600` : null, tcgImage(top.card, 400)] : [];

  if (pts.mode === 'signedout') return (
    <View style={{ flex: 1, backgroundColor: c.bg, padding: 18, gap: 12 }}>
      <T w="bold" size={22}>Sign in to get a bounty</T>
      <Button onPress={() => router.push({ pathname: '/account', params: { back: '1' } })}>Sign in</Button>
    </View>
  );

  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={{ padding: 18, paddingBottom: 60, gap: 16, width: '100%', maxWidth: 520, alignSelf: 'center' }}>
      {/* the poster */}
      {Platform.OS === 'web' ? <PosterCanvas data={posterData} urls={picUrls} canvasRef={canvasRef} cleanRef={clean_} label={`Wanted poster: ${shown}, ${berries(b)}, ${r.label}`} /> : <View ref={posterRef} collapsable={false} accessibilityLabel={`Wanted poster: ${shown}, ${berries(b)}, ${r.label}`}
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
        <T mute size={12}>Your bounty is every point you’ve earned plus set-completion bounty. Spending points never lowers it.</T>
      </Panel>
      <Pressable onPress={() => router.push('/rewards')} style={{ alignSelf: 'center', minHeight: 44, justifyContent: 'center' }}>
        <T w="semi" style={{ color: c.accent }}>Earn more bounty ›</T>
      </Pressable>
    </ScrollView>
  );
}

// the poster on screen (web): one canvas, redrawn when anything on it changes
function PosterCanvas({ data, urls, canvasRef, cleanRef, label }) {
  const [pic, setPic] = useState(null), [ready, setReady] = useState(false);
  const key = urls.filter(Boolean).join('|');
  useEffect(() => { let alive = true; loadPosterFonts().then(() => alive && setReady(true)); return () => { alive = false; }; }, []);
  useEffect(() => {
    let alive = true; setPic(null);
    if (!key) { cleanRef.current = true; return; }
    loadCardPicture(urls).then(p => { if (alive) { cleanRef.current = p.clean; setPic(p.img); } });
    return () => { alive = false; };
  }, [key]);
  const sig = JSON.stringify(data);
  useEffect(() => { if (ready && canvasRef.current) paintPoster(canvasRef.current, { ...data, pic }); }, [ready, pic, sig]);
  return (
    <View accessibilityRole="image" accessibilityLabel={label} style={{ width: '100%', aspectRatio: 1080 / 1560, borderRadius: 10, overflow: 'hidden', backgroundColor: '#0b0908' }}>
      {React.createElement('canvas', { ref: canvasRef, width: 1080, height: 1560, style: { width: '100%', height: '100%', display: 'block' } })}
    </View>
  );
}

// Your wanted poster (27 Nov 2026): bounty, rank and collection at a glance, shareable as a picture.
// The design is our own (no One Piece artwork); the "photo" is your most valuable card.
// 8 Dec 2026: on the web the poster is drawn on a canvas (src/posterart.js), so the screen shows exactly what's shared.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { clean, ownImage, tcgImage, useData, useTrack } from '../src/data';
import { FRAMES, RANK_FRAME, loadCardPicture, loadPosterFonts, paintPoster, posterBlob } from '../src/posterart';
import { useTheme } from '../src/theme';
import { Button, CardArt, Chip, Panel, T } from '../src/ui';
import { usePref } from '../src/prefs';
import { toast } from '../src/toast';
import { RANKS, berries, rankOf, usePoints } from '../src/points';
import { Bar, BountyBreakdown, RankBadge } from '../src/bounty';
import { isApp, shareView } from '../src/device';
import { refUrl, useMyReferral } from '../src/referral';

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
  // 12 Dec 2026: the card you picked ("Showcase on my poster"), else your most valuable card
  const ranked = useMemo(() => live.filter(o => o.card && /^[tj]:/.test(o.card) && !o.card.startsWith('t:x-')).sort((x, y) => (d.unitAt(y, 0) || 0) - (d.unitAt(x, 0) || 0)), [d.owned, d.cat]);
  const chosen = pts.poster && pts.poster.item ? ranked.find(o => o.id === pts.poster.item) : null;
  const top = chosen || ranked[0] || null;
  // frames: one for every rank you've reached, plus any unlocked in the points shop
  const frames = Object.entries(FRAMES).filter(([, f]) => (f.rank ? b >= (RANKS.find(x => x.id === f.rank)?.at ?? Infinity) : (pts.unlocks || new Set()).has(f.unlock)));
  const want = pts.poster && pts.poster.frame;
  const frame = want && frames.some(([id]) => id === want) ? want : RANK_FRAME[r.id] || 'parchment';
  const holo = !!(pts.unlocks && pts.unlocks.has('holo'));
  const [pickCard, setPickCard] = useState(false);
  const save = (item, fr) => pts.setPoster(item, fr).catch(e => toast(/set_poster|schema cache|does not exist/i.test(e.message) ? 'Needs the 12 Dec database update' : e.message));
  const { r: myRef } = useMyReferral(!!d.session);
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
  const posterData = { hasCard: !!top, name: shown, bounty: berries(b), rank: r.label, stats, cardName: topName, cardValue: topValue, frame, holo,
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
      {Platform.OS === 'web' ? <PosterCanvas data={posterData} urls={picUrls} canvasRef={canvasRef} cleanRef={clean_} moving={!!FRAMES[frame]?.moving} label={`Wanted poster: ${shown}, ${berries(b)}, ${r.label}`} /> : <View ref={posterRef} collapsable={false} accessibilityLabel={`Wanted poster: ${shown}, ${berries(b)}, ${r.label}`}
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
      {/* 12 Dec 2026: frame and card */}
      {pts.mode === 'server' && Platform.OS === 'web' ? <Panel title="Frame" right={<Pressable onPress={() => router.push('/shop')} hitSlop={8}><T w="semi" size={13} style={{ color: c.accent }}>More in the shop ›</T></Pressable>}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {frames.map(([id, f]) => <Chip key={id} on={id === frame} onPress={() => save(top && chosen ? top.id : null, id === RANK_FRAME[r.id] ? null : id)}>{f.label}</Chip>)}
        </View>
        <T mute size={12}>{`Each rank has its own frame. ${r.next ? `${r.next.label} unlocks ${FRAMES[RANK_FRAME[r.next.id]]?.label}.` : 'You have every rank frame.'}`}</T>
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

// the poster on screen (web): one canvas, redrawn when anything on it changes
function PosterCanvas({ data, urls, canvasRef, cleanRef, label, moving }) {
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
      {moving ? <Shimmer /> : null}
    </View>
  );
}

// Pirate King's frame: a band of light that moves round the gold (screen only; the shared picture is a still)
function Shimmer() {
  useEffect(() => {
    if (typeof document === 'undefined' || document.getElementById('om-shimmer')) return;
    const st = document.createElement('style'); st.id = 'om-shimmer';
    st.textContent = '@keyframes omShimmer{0%{background-position:0% 50%}100%{background-position:200% 50%}}'
      + '@media (prefers-reduced-motion: reduce){.om-shimmer{animation:none!important}}';
    document.head.appendChild(st);
  }, []);
  const band = '3.15%';
  return React.createElement('div', { className: 'om-shimmer', 'aria-hidden': true, style: {
    position: 'absolute', inset: 0, pointerEvents: 'none', mixBlendMode: 'screen', opacity: 0.75, padding: band, boxSizing: 'border-box',
    background: 'linear-gradient(115deg, rgba(255,255,255,0) 30%, rgba(255,240,190,0.9) 45%, rgba(255,140,220,0.55) 50%, rgba(140,220,255,0.55) 55%, rgba(255,255,255,0) 70%)',
    backgroundSize: '200% 100%', animation: 'omShimmer 3.2s linear infinite',
    WebkitMask: 'linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)', WebkitMaskComposite: 'xor',
    mask: 'linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0)' } });
}

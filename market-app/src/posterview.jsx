// The wanted poster on screen, shared by the poster page and the points shop's "Try it on" (12 Dec 2026).
//   usePoster(pts, tryOn)  everything the poster shows (name, bounty, card, looks), optionally with one look swapped in
//   PosterCanvas           the canvas (web), with the moving parts (storm, scales, prism, embers, aura, Devil Fruits, Haki)
//                          drawn over it
//   Swatch                 a small picture of one look, for the shop and the poster's pickers
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Image, Platform, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { clean, ownImage, tcgImage, useData } from './data';
import { DEFAULTS, FRAMES, RANK_FRAME, loadCardPicture, loadFrameArt, loadPosterFonts, loadRankArt, makeFx, paintPoster, paintSwatch } from './posterart';
import { RANKS, berries, rankOf, unlockFor } from './points';
import { T } from './ui';
import { usePref } from './prefs';
import THUMBS from './lookthumbs';
import { Medal } from './medal';

const reduceMotion = () => typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// The looks this account has on its poster right now. Anything it doesn't own (or no longer can use) falls back to the default.
export function posterLooks(pts, bounty) {
  const unlocks = (pts && pts.unlocks) || new Set();
  const st = (pts && pts.poster && pts.poster.style) || {};
  const r = rankOf(bounty || 0);
  const owns = (slot, val) => { const u = unlockFor(slot, val); return !u || unlocks.has(u.id); };
  const frames = Object.entries(FRAMES).filter(([, f]) => (f.rank ? (bounty || 0) >= (RANKS.find(x => x.id === f.rank)?.at ?? Infinity) : unlocks.has(f.unlock)));
  const want = pts && pts.poster && pts.poster.frame;
  const out = { frame: want && frames.some(([id]) => id === want) ? want : RANK_FRAME[r.id] || 'parchment' };
  for (const slot of Object.keys(DEFAULTS)) {
    const v = st[slot];
    out[slot] = v && owns(slot, v) ? v : DEFAULTS[slot];
  }
  // before slots, owning the holographic border meant it was always on
  if (st.border === undefined && unlocks.has('holo')) out.border = 'holo';
  return { looks: out, frames, rank: r };
}
// can this account use this look? (rank frames by bounty; everything else by unlock)
export function ownsLook(pts, slot, val, bounty) {
  if (slot === 'frame' && FRAMES[val] && FRAMES[val].rank) return (bounty || 0) >= (RANKS.find(x => x.id === FRAMES[val].rank)?.at ?? Infinity);
  const u = unlockFor(slot, val);
  return !u || !!(pts && pts.unlocks && pts.unlocks.has(u.id));
}

// everything the poster shows. tryOn: { slot, val } to see a look you don't have yet
export function usePoster(pts, tryOn) {
  const d = useData();
  const email = d.session?.user?.email || '';
  const [name] = usePref('posterName', '');
  const shown = (name || email.split('@')[0] || 'Collector').slice(0, 22);
  const b = pts.bounty || 0;
  const live = d.owned.filter(o => o.status !== 'sold');
  const value = live.reduce((s, o) => s + (d.unitAt(o, 0) || 0) * (Number(o.qty) || 1), 0);
  const count = live.reduce((s, o) => s + (Number(o.qty) || 1), 0);
  const ranked = useMemo(() => live.filter(o => o.card && /^[tj]:/.test(o.card) && !o.card.startsWith('t:x-')).sort((x, y) => (d.unitAt(y, 0) || 0) - (d.unitAt(x, 0) || 0)), [d.owned, d.cat]);
  const chosen = pts.poster && pts.poster.item ? ranked.find(o => o.id === pts.poster.item) : null;
  const top = chosen || ranked[0] || null;
  const { looks, frames, rank } = posterLooks(pts, b);
  const use = tryOn ? { ...looks, [tryOn.slot]: tryOn.val } : looks;
  const topName = top ? clean(d.card(top.card)?.name || top.name || '') : '';
  const topValue = top && d.unitAt(top, 0) ? d.aud(d.unitAt(top, 0)) : '';
  const done = [...(pts.sets || [])].filter(k => k.endsWith(':100')).length;
  const stats = `${d.aud(value)} collection · ${count.toLocaleString()} ${count === 1 ? 'card' : 'cards'}${done ? ` · ${done} ${done === 1 ? 'set' : 'sets'} complete` : ''}`;
  const data = { hasCard: !!top, preview: !!tryOn, name: shown, bounty: berries(b), rank: rank.label, rankId: rank.id, stats, cardName: topName, cardValue: topValue, ...use,
    date: new Date().toLocaleDateString('en-AU', { month: 'short', year: 'numeric' }).toUpperCase() };
  const urls = top ? cardUrls(top.card) : [];
  return { data, urls, looks, frames, rank, top, chosen, ranked, topName, shown, bounty: b };
}

// where the poster's card picture can come from, best first
export const cardUrls = k => (k ? [ownImage(k, true), k.startsWith('t:') ? `https://wsrv.nl/?url=${encodeURIComponent(`tcgplayer-cdn.tcgplayer.com/product/${k.slice(2)}_400w.jpg`)}&w=600` : null, tcgImage(k, 400)] : []);

// Someone's wanted poster on their trade list (14 Dec 2026, supabase/2026-12-14-rank-rewards.sql): their bounty, rank,
// chosen card and every look they've unlocked and put on (frames, Haki, Devil Fruits…), the same as on their poster page.
// poster = get_trade_list's poster; items = the list's cards [{ r, card, each }]. Web draws the real poster; the
// iPhone app shows a short rank line for now.
export function ListPoster({ poster, name, items, width = 280 }) {
  const d = useData();
  const P = useMemo(() => {
    if (!poster) return null;
    const b = Number(poster.bounty) || 0;
    const fake = { unlocks: new Set(poster.unlocks || []), poster: { frame: poster.frame || null, style: poster.style || {} } };
    const { looks, rank } = posterLooks(fake, b);
    const best = [...(items || [])].filter(x => x.card && /^[tj]:/.test(x.card.k) && !x.card.k.startsWith('t:x-')).sort((a, b2) => (b2.each || 0) - (a.each || 0))[0];
    const k = (poster.card && poster.card.card) || (best && best.card.k) || null;
    const card = k ? d.card(k) : null;
    const usd = card ? d.refPrice(card).usd : null;
    const count = (items || []).reduce((n, x) => n + (Number(x.r.qty) || 1), 0);
    const data = { hasCard: !!k, preview: false, name: (name || 'Collector').slice(0, 22), bounty: berries(b), rank: rank.label, rankId: rank.id,
      stats: `${count.toLocaleString()} ${count === 1 ? 'card' : 'cards'} up for trade`,
      cardName: k ? clean((card && (card.n || card.name)) || (poster.card && poster.card.name) || '') : '', cardValue: usd != null ? d.aud(usd * d.fx) : '',
      ...looks, date: new Date().toLocaleDateString('en-AU', { month: 'short', year: 'numeric' }).toUpperCase() };
    return { data, urls: cardUrls(k), rank, b };
  }, [poster, name, items, d.cat]);
  if (!P) return null;
  const label = `Wanted poster: ${P.data.name}, ${berries(P.b)}, ${P.rank.label}`;
  if (Platform.OS !== 'web') return (
    <View accessibilityLabel={label} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 }}>
      <Medal id={P.rank.id} size={34} />
      <T w="semi" size={13.5} style={{ color: '#c9a45c' }}>{`${P.rank.label} · ${berries(P.b, true)}`}</T>
    </View>
  );
  return <View style={{ width: '100%', maxWidth: width, alignSelf: 'center' }}><PosterCanvas data={P.data} urls={P.urls} label={label} /></View>;
}

// the poster on screen (web): one canvas, redrawn when anything on it changes, with the moving parts over it
export function PosterCanvas({ data, urls, canvasRef, cleanRef, picRef, label, style }) {
  const own = useRef(null), cv = canvasRef || own;
  const [pic, setPic] = useState(null), [ready, setReady] = useState(false), [card, setCard] = useState(null), [geo, setGeo] = useState(null);
  const key = urls.filter(Boolean).join('|');
  const still = reduceMotion();
  useEffect(() => { let alive = true; loadPosterFonts().then(() => alive && setReady(true)); return () => { alive = false; }; }, []);
  useEffect(() => {
    let alive = true; setPic(null); if (picRef) picRef.current = null;
    if (!key) { if (cleanRef) cleanRef.current = true; return; }
    loadCardPicture(urls).then(p => { if (alive) { if (cleanRef) cleanRef.current = p.clean; if (picRef) picRef.current = p.img; setPic(p.img); } });
    return () => { alive = false; };
  }, [key]);
  const sig = JSON.stringify(data);
  // the frame's rendered picture: drawn the old way until it has loaded, then once more with it
  const [art, setArt] = useState(0);
  useEffect(() => { let alive = true; loadFrameArt(data.frame).then(im => { if (alive && im) setArt(n => n + 1); }); return () => { alive = false; }; }, [data.frame]);
  useEffect(() => { let alive = true; loadRankArt(data.rankId).then(a => { if (alive && a) setArt(n => n + 1); }); return () => { alive = false; }; }, [data.rankId]);   // the rank's medal and plate, the same way
  useEffect(() => {
    if (!ready || !cv.current) return;
    paintPoster(cv.current, { ...data, pic, still });
    setCard(cv.current.__omCard ? [...cv.current.__omCard] : null);
    setGeo(cv.current.__omGeo || null);
  }, [ready, pic, sig, art]);
  const moving = !still && (FRAMES[data.frame]?.moving === 'shimmer');
  return (
    <View accessibilityRole="image" accessibilityLabel={label} style={[{ width: '100%', aspectRatio: 1080 / 1560, borderRadius: 10, overflow: 'hidden', backgroundColor: '#0b0908' }, style]}>
      {React.createElement('canvas', { ref: cv, width: 1080, height: 1560, style: { width: '100%', height: '100%', display: 'block' } })}
      {ready && !still ? <FxLayer data={data} card={card} geo={geo} /> : null}
      {moving ? <Shimmer /> : null}
    </View>
  );
}

// the moving parts, at half size and about 30 frames a second; paused when the page is hidden
function FxLayer({ data, card, geo }) {
  const ref = useRef(null);
  const sig = JSON.stringify([data.frame, data.border, data.fx, data.haki, data.name, card, geo]);
  const on = !!makeFx(data, card, geo);
  useEffect(() => {
    const cv = ref.current; if (!cv) return;
    const fx = makeFx(data, card, geo); if (!fx) return;
    const g = cv.getContext('2d'); let raf = 0, t0 = performance.now(), last = 0;
    const tick = now => {
      raf = requestAnimationFrame(tick);
      if (document.hidden || now - last < 32) return;
      last = now;
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height); g.setTransform(0.5, 0, 0, 0.5, 0, 0);
      fx(g, now - t0);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [sig]);
  if (!on) return null;
  return React.createElement('canvas', { ref, width: 540, height: 780, 'aria-hidden': true, style: { position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' } });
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

// one look, drawn small (web); an icon elsewhere
const SLOT_ICON = { frame: 'image-outline', paper: 'document-outline', pin: 'pin-outline', stamp: 'document-text-outline', border: 'color-palette-outline', ink: 'text-outline', fx: 'sparkles-outline', haki: 'flash-outline' };
export function Swatch({ slot, id, width = 120, height = 85, radius = 8, color = '#e8b85c', dim }) {
  const ref = useRef(null);
  const [ready, setReady] = useState(false);
  useEffect(() => { let alive = true; loadPosterFonts().then(() => alive && setReady(true)); return () => { alive = false; }; }, []);
  const [art, setArt] = useState(0);
  useEffect(() => { let alive = true; if (slot === 'frame') loadFrameArt(id).then(im => { if (alive && im) setArt(n => n + 1); }); return () => { alive = false; }; }, [slot, id]);
  useEffect(() => { if (ready && ref.current) paintSwatch(ref.current, slot, id); }, [ready, slot, id, art]);
  if (Platform.OS !== 'web' && THUMBS[`${slot}-${id}`]) return (
    <View style={{ width, height, borderRadius: radius, overflow: 'hidden', backgroundColor: '#0d0b09', opacity: dim ? 0.55 : 1 }}>
      <Image source={THUMBS[`${slot}-${id}`]} style={{ width: '100%', height: '100%' }} resizeMode="cover" accessibilityIgnoresInvertColors />
    </View>
  );
  if (Platform.OS !== 'web') return (
    <View style={{ width, height, borderRadius: radius, backgroundColor: '#17120d', alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={SLOT_ICON[slot] || 'image-outline'} size={28} color={color} />
    </View>
  );
  return (
    <View style={{ width, height, borderRadius: radius, overflow: 'hidden', backgroundColor: '#0d0b09', opacity: dim ? 0.55 : 1 }}>
      {React.createElement('canvas', { ref, width: 240, height: 170, 'aria-hidden': true, style: { width: '100%', height: '100%', display: 'block' } })}
    </View>
  );
}

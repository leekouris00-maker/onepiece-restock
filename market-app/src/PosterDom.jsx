'use dom';
// The bounty poster inside the iPhone/Android app (12 Dec 2026). An Expo DOM component: this file runs in a web view,
// so the app draws the exact same canvas poster as the website (src/posterart.js): parchment, fonts, frames, stamp,
// Pirate King's moving shimmer and (12 Dec 2026) every moving look: storm, scales, prism, embers, aura, Devil Fruits and
// Haki, drawn on a canvas over the poster as on the website. Used only by src/posternative.native.jsx.
//   data   what's written on the poster (same object the website draws)
//   pic    the card picture as a data: address (the app downloads it, so the canvas can always be saved)
//   art    the frame's, medal's and name plate's pictures as data: addresses (see below)
//   moving false = keep it still (the shared picture is always a still)
//   shot   a number; each time it goes up, the finished picture is sent back once with onShot(dataUrl)
import React, { useEffect, useRef, useState } from 'react';
import { FRAMES, loadFrameArt, loadPosterFonts, loadRankArt, makeFx, paintPoster, POSTER_W, POSTER_H } from './posterart';
import FONTS from './posterfonts.data';
import Shimmer from './postershimmer';

export default function PosterDom({ data, pic, art, moving, shot, onShot }) {
  const cv = useRef(null), answered = useRef(0);
  const [ready, setReady] = useState(false);
  const [img, setImg] = useState({ src: null, el: null, state: 'none' });   // none | loading | ok | bad
  const [painted, setPainted] = useState('');
  const [geo, setGeo] = useState(null);
  const still = !moving || (typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  useEffect(() => {
    const s = document.documentElement.style, b = document.body.style;
    s.background = b.background = '#0b0908'; b.margin = '0'; s.overflow = b.overflow = 'hidden';
    let alive = true;
    loadPosterFonts(FONTS).then(() => alive && setReady(true));
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (!pic) { setImg({ src: null, el: null, state: 'none' }); return; }
    let alive = true;
    setImg({ src: pic, el: null, state: 'loading' });
    const i = new Image();
    i.onload = () => alive && setImg({ src: pic, el: i, state: 'ok' });
    i.onerror = () => alive && setImg({ src: pic, el: null, state: 'bad' });
    i.src = pic;
    return () => { alive = false; };
  }, [pic]);

  // the frame's, the medal's and the name plate's pictures (27 Dec 2026) come from the app as data: addresses, like the
  // card's: a picture from the app's own files would stop the canvas from being saved, and Share would fail.
  // art: { key, frame, rank: { medal, plate } }, null until the app has read them
  const [drawn, setDrawn] = useState('');
  const artKey = `${data && data.frame}|${data && data.rankId}`;
  useEffect(() => {
    if (!art || art.key !== artKey) return;
    let alive = true;
    Promise.all([art.frame ? loadFrameArt(data.frame, art.frame) : null, art.rank ? loadRankArt(data.rankId, art.rank) : null]).then(() => alive && setDrawn(artKey));
    return () => { alive = false; };
  }, [art && art.key, artKey]);

  const sig = JSON.stringify(data || {});
  const want = `${sig}|${drawn}|${img.state}|${img.src ? img.src.length : 0}`;
  useEffect(() => {
    if (!ready || !cv.current || !data || img.state === 'loading' || drawn !== artKey) return;
    paintPoster(cv.current, { ...data, pic: img.el, still });
    setGeo({ card: cv.current.__omCard ? [...cv.current.__omCard] : null, geo: cv.current.__omGeo || null });
    setPainted(want);
  }, [ready, want, still]);

  // Share: answer each new shot once the poster on screen is fully drawn
  useEffect(() => {
    if (!shot || shot <= answered.current || painted !== want || !cv.current) return;
    answered.current = shot;
    let url = null;
    try {   // the shared picture: a still of the moving looks, drawn fresh so it has them even while they move on screen
      const out = still ? cv.current : paintPoster(document.createElement('canvas'), { ...data, pic: img.el, still: true });
      url = out.toDataURL('image/png');
    } catch {}
    if (onShot) onShot(url, shot);
  }, [shot, painted, want]);

  return (
    <div role="img" style={{ position: 'relative', width: '100vw', height: '100vh', overflow: 'hidden', background: '#0b0908' }}>
      <canvas ref={cv} width={POSTER_W} height={POSTER_H} style={{ width: '100%', height: '100%', display: 'block' }} />
      {ready && !still && geo ? <FxLayer data={data} card={geo.card} geo={geo.geo} /> : null}
      {!still && FRAMES[data && data.frame]?.moving === 'shimmer' ? <Shimmer /> : null}
    </div>
  );
}

// the moving parts, at half size and about 30 frames a second (same as the website's FxLayer in src/posterview.jsx)
function FxLayer({ data, card, geo }) {
  const ref = useRef(null);
  const sig = JSON.stringify([data.frame, data.border, data.fx, data.haki, data.name, card, geo]);
  const on = !!makeFx(data, card, geo);
  useEffect(() => {
    const cv = ref.current; if (!cv) return;
    const fx = makeFx(data, card, geo); if (!fx) return;
    const g = cv.getContext('2d'); let raf = 0, last = 0;
    const t0 = performance.now();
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
  return <canvas ref={ref} width={POSTER_W / 2} height={POSTER_H / 2} aria-hidden style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }} />;
}

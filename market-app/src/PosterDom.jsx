'use dom';
// The bounty poster inside the iPhone/Android app (12 Dec 2026). An Expo DOM component: this file runs in a web view,
// so the app draws the exact same canvas poster as the website (src/posterart.js): parchment, fonts, frames, stamp,
// and Pirate King's moving shimmer. Used only by src/posternative.native.jsx.
//   data   what's written on the poster (same object the website draws)
//   pic    the card picture as a data: address (the app downloads it, so the canvas can always be saved)
//   shot   a number; each time it goes up, the finished picture is sent back once with onShot(dataUrl)
import React, { useEffect, useRef, useState } from 'react';
import { loadPosterFonts, paintPoster, POSTER_W, POSTER_H } from './posterart';
import FONTS from './posterfonts.data';
import Shimmer from './postershimmer';

export default function PosterDom({ data, pic, moving, shot, onShot }) {
  const cv = useRef(null), answered = useRef(0);
  const [ready, setReady] = useState(false);
  const [img, setImg] = useState({ src: null, el: null, state: 'none' });   // none | loading | ok | bad
  const [painted, setPainted] = useState('');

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

  const sig = JSON.stringify(data || {});
  const want = `${sig}|${img.state}|${img.src ? img.src.length : 0}`;
  useEffect(() => {
    if (!ready || !cv.current || !data || img.state === 'loading') return;
    paintPoster(cv.current, { ...data, pic: img.el });
    setPainted(want);
  }, [ready, want]);

  // Share: answer each new shot once the poster on screen is fully drawn
  useEffect(() => {
    if (!shot || shot <= answered.current || painted !== want || !cv.current) return;
    answered.current = shot;
    let url = null;
    try { url = cv.current.toDataURL('image/png'); } catch {}
    if (onShot) onShot(url, shot);
  }, [shot, painted, want]);

  return (
    <div role="img" style={{ position: 'relative', width: '100vw', height: '100vh', overflow: 'hidden', background: '#0b0908' }}>
      <canvas ref={cv} width={POSTER_W} height={POSTER_H} style={{ width: '100%', height: '100%', display: 'block' }} />
      {moving ? <Shimmer /> : null}
    </div>
  );
}

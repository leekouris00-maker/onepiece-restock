// The bounty poster in the iPhone/Android app (12 Dec 2026): the website's canvas poster, drawn in a web view
// (src/PosterDom.jsx), and shared as that exact picture. The website uses its own canvas (app/poster.jsx);
// src/posternative.jsx is the empty web stand-in for this file.
import React, { forwardRef, memo, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Platform, Share, View } from 'react-native';
import * as Sharing from 'expo-sharing';
import { File, Paths } from 'expo-file-system';
import PosterDom from './PosterDom';
import { POSTER_W, POSTER_H } from './posterart';
import { Asset } from 'expo-asset';
import { RANK_ART } from './rankassets';
import { frameArtModule } from './posterassets';

// one of the app's own pictures as a data: address (null if it can't be read: the poster then draws without it)
async function assetData(mod) {
  if (!mod) return null;
  try {
    const a = Asset.fromModule(mod); await a.downloadAsync();
    return `data:image/webp;base64,${await new File(a.localUri || a.uri).base64()}`;
  } catch { return null; }
}
async function posterArt(frame, rankId) {
  const r = RANK_ART[rankId];
  const [f, medal, plate] = await Promise.all([assetData(frameArtModule(frame)), assetData(r && r.medal), assetData(r && r.plate)]);
  return { key: `${frame}|${rankId}`, frame: f, rank: medal && plate ? { medal, plate } : null };
}

// The first address that gives a picture, as a data: address (no CORS in the app, so the poster can always be saved)
export async function pictureData(urls) {
  for (const u of (urls || []).filter(Boolean)) {
    const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const t = setTimeout(() => ctl && ctl.abort(), 7000);
    try {
      const res = await fetch(u, ctl ? { signal: ctl.signal } : undefined);
      if (!res.ok || !/^image\//.test(res.headers.get('content-type') || 'image/')) continue;
      const blob = await res.blob();
      const url = await new Promise((ok, bad) => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.onerror = bad; fr.readAsDataURL(blob); });
      if (typeof url === 'string' && url.startsWith('data:image')) return url;
    } catch {} finally { clearTimeout(t); }
  }
  return null;
}

// the drawn poster only re-sends to the web view when something on it changes
const Drawn = memo(function Drawn({ data, pic, art, moving, shot, onShot }) {
  return <PosterDom data={data} pic={pic} art={art} moving={moving} shot={shot} onShot={onShot}
    dom={{ style: { flex: 1, backgroundColor: '#0b0908' }, scrollEnabled: false, bounces: false, opaque: false,
      showsVerticalScrollIndicator: false, showsHorizontalScrollIndicator: false }} />;
}, (a, b) => a.pic === b.pic && a.art === b.art && a.moving === b.moving && a.shot === b.shot && JSON.stringify(a.data) === JSON.stringify(b.data));

// ref.share(message): makes the picture and opens the share sheet (with the message: your invite link)
const PosterNative = forwardRef(function PosterNative({ data, urls, moving, label }, ref) {
  const [pic, setPic] = useState(null);
  const [art, setArt] = useState(null), artP = useRef(Promise.resolve());
  const frame = data && data.frame, rankId = data && data.rankId;
  useEffect(() => {
    let alive = true;
    artP.current = posterArt(frame, rankId).then(a => { if (alive) setArt(a); });
    return () => { alive = false; };
  }, [frame, rankId]);
  const [shot, setShot] = useState(0);
  const waiting = useRef(null), picP = useRef(Promise.resolve());
  const key = (urls || []).filter(Boolean).join('|');
  useEffect(() => {
    let alive = true; setPic(null);
    picP.current = key ? pictureData(urls).then(p => { if (alive) setPic(p); }) : Promise.resolve();
    return () => { alive = false; };
  }, [key]);

  const onShot = useCallback(async (url) => { const w = waiting.current; waiting.current = null; if (w) w(url); }, []);

  useImperativeHandle(ref, () => ({
    async share(message) {
      await artP.current;
      await picP.current;                 // still downloading the card picture: wait, so it's on the shared poster
      const url = await new Promise(ok => {
        waiting.current = ok;
        setShot(s => s + 1);
        setTimeout(() => { if (waiting.current === ok) { waiting.current = null; ok(null); } }, 20000);
      });
      if (!url || !url.startsWith('data:image/png;base64,')) throw new Error('Couldn’t make the picture. Try again in a moment.');
      const f = new File(Paths.cache, 'my-bounty.png');
      try { if (f.exists) f.delete(); } catch {}
      await f.write(url.slice(url.indexOf(',') + 1), { encoding: 'base64' });
      if (Platform.OS === 'ios') {          // the picture and the invite link together, like the website
        await Share.share(message ? { url: f.uri, message } : { url: f.uri });
        return true;
      }
      if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing isn’t available on this phone');
      await Sharing.shareAsync(f.uri, { mimeType: 'image/png', UTI: 'public.png', dialogTitle: 'My bounty' });
      return true;
    },
  }), []);

  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label} pointerEvents="none"
      style={{ width: '100%', aspectRatio: POSTER_W / POSTER_H, borderRadius: 10, overflow: 'hidden', backgroundColor: '#0b0908' }}>
      <Drawn data={data} pic={pic} art={art} moving={!!moving} shot={shot} onShot={onShot} />
    </View>
  );
});

export default PosterNative;

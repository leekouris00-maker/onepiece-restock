// The finish (28 Dec 2026): both codes matched, the two ships come alongside and the cards cross over. Then a picture of
// the swap to share. The picture never names the other person or their ship, and leaves out cash and prices.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Image, Platform, View } from 'react-native';
import { useData } from './data';
import { Button, CardArt, T } from './ui';
import { reduceMotion } from './fx';
import { cardUrls } from './posterview';
import { paintSwap, swapPictures } from './swapart';
import { posterBlob } from './posterart';
import { CUT, CUT_ASP, FRONT_ASP, SEA, SEA_ASP, SEA_FRONT } from './shipart';
import { siteBase } from './ocr';
import { toast } from './toast';

const SHIP = 0.55, H = 0.62, CARD = 0.115;               // shares of the width
const spots = n => [0, 1, 2].slice(0, n).map(i => (i - (n - 1) / 2) * CARD * 0.62);

// mine / theirs: { look }. got = cards that cross to my ship (left), gave = to theirs
export function SwapScene({ mine, theirs, got, gave, width }) {
  const calm = reduceMotion(), h = Math.round(width * H), sw = width * SHIP, sh = sw * CUT_ASP, cw = width * CARD, ch = cw * 88 / 63;
  const sail = useRef(new Animated.Value(calm ? 1 : 0)).current, moving = useMemo(() => [...got.slice(0, 3).map((x, i, a) => ({ x, to: 0, off: spots(a.length)[i] * width })), ...gave.slice(0, 3).map((x, i, a) => ({ x, to: 1, off: spots(a.length)[i] * width }))], []);
  const cross = useRef(moving.map(() => new Animated.Value(calm ? 1 : 0))).current;
  useEffect(() => {
    if (calm) return undefined;
    const run = Animated.sequence([Animated.timing(sail, { toValue: 1, duration: 1100, easing: Easing.out(Easing.cubic), useNativeDriver: false }),
      Animated.stagger(150, cross.map(v => Animated.timing(v, { toValue: 1, duration: 850, easing: Easing.inOut(Easing.cubic), useNativeDriver: false })))]);
    run.start(); return () => run.stop();
  }, []);
  const seaTop = h * 0.58, top = h * 0.97 - sh, rest = h * 0.95 - ch, centre = [width * 0.25, width * 0.75];
  return (
    <View testID="swap-scene" accessible accessibilityLabel="Two ships side by side, their cards crossing over" style={{ width, height: h, borderRadius: 14, overflow: 'hidden', backgroundColor: '#0b1620', ...(Platform.OS === 'web' ? { backgroundImage: 'linear-gradient(#070d14, #14242f 62%, #1d3340)' } : null) }}>
      <Image source={SEA} accessible={false} resizeMode="stretch" style={{ position: 'absolute', left: 0, top: seaTop, width, height: width * SEA_ASP }} />
      {[[mine, 0], [theirs, 1]].map(([s, i]) => (
        <Animated.View key={i} style={{ position: 'absolute', top, left: i ? width - sw + width * 0.01 : -width * 0.01, width: sw, height: sh,
          transform: [{ translateX: sail.interpolate({ inputRange: [0, 1], outputRange: [i ? sw : -sw, 0] }) }, { rotate: sail.interpolate({ inputRange: [0, 0.5, 1], outputRange: [i ? '2deg' : '-2deg', i ? '-1deg' : '1deg', '0deg'] }) }] }}>
          <Image source={CUT[s?.look] || CUT.navy} accessible={false} resizeMode="stretch" style={{ width: sw, height: sh, transform: [{ scaleX: i ? -1 : 1 }] }} />
        </Animated.View>))}
      <Image source={SEA_FRONT} accessible={false} resizeMode="stretch" style={{ position: 'absolute', left: 0, bottom: 0, width, height: width * FRONT_ASP }} />
      {moving.map((m, i) => {
        const v = cross[i], from = centre[1 - m.to] + m.off, to = centre[m.to] + m.off;
        return (
          <Animated.View key={m.x.id + m.to} style={{ position: 'absolute', left: -cw / 2, top: 0, opacity: v.interpolate({ inputRange: [0, 0.12, 1], outputRange: [0, 1, 1] }),
            transform: [{ translateX: v.interpolate({ inputRange: [0, 1], outputRange: [from, to] }) }, { translateY: v.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: [rest, h * 0.24, h * (m.to ? 0.13 : 0.05), h * 0.24, rest] }) },
              { rotate: v.interpolate({ inputRange: [0, 0.5, 1], outputRange: ['0deg', m.to ? '14deg' : '-14deg', `${(m.off / width) * 110}deg`] }) }] }}>
            <CardArt k={m.x.card} num={m.x.num} width={cw} noZoom />
          </Animated.View>);
      })}
    </View>
  );
}

// the scene, a line under it, and the picture. The picture is made ahead of the tap: phones only open their share menu straight from one.
export function SwapFinish({ r, mine, theirs, at }) {
  const d = useData(), [w, setW] = useState(0), [blob, setBlob] = useState(null), [busy, setBusy] = useState(false);
  const web = Platform.OS === 'web', me = r.ships?.mine || {}, them = r.ships?.theirs || {};
  useEffect(() => {
    if (!web) return undefined;
    let on = true;
    (async () => {
      try {
        const pics = await swapPictures(me.look, them.look, theirs, mine, x => cardUrls(x.card));
        const b = await posterBlob(paintSwap(document.createElement('canvas'), { ship: me.ship, at, got: theirs, gave: mine, numOf: x => x.num || d.card(x.card)?.num || '', ...pics }));
        if (on) setBlob(b);
      } catch { /* no picture: the button stays away */ }
    })();
    return () => { on = false; };
  }, []);
  const share = async () => {
    setBusy(true);
    try {
      const file = new File([blob], 'onemate-swap.png', { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: 'My card swap', text: `Swapped in person with OneMate: ${siteBase()}` }); } catch (e) { if (e?.name !== 'AbortError') throw e; } }
      else { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'onemate-swap.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); toast('Saved as a picture'); }
    } catch (e) { toast(e.message || String(e)); }
    setBusy(false);
  };
  return (
    <View onLayout={e => setW(Math.round(e.nativeEvent.layout.width))} style={{ gap: 12 }}>
      {w ? <SwapScene mine={me} theirs={them} got={theirs} gave={mine} width={w} /> : <View style={{ height: 210 }} />}
      {blob ? <Button ghost icon="share-outline" disabled={busy} onPress={share}>Share a picture</Button> : null}
      {blob ? <T mute size={12} style={{ textAlign: 'center' }}>It shows the cards and the date. Not who you traded with, or any prices.</T> : null}
    </View>
  );
}

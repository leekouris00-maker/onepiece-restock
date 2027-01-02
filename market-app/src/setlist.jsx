// Set rows with a preview (the set's pack, its top cards and the ones on your watchlist), used by Market › Sets and Search.
import React, { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ownImage, tcgImage, useData } from './data';
import { CARD, R, RAISED, useTheme } from './theme';
import { CardArt, T } from './ui';
import { setLink } from './link';
import { priceOf } from './shown';
// which sealed product shows as the set's picture: its pack, else its box, else a starter deck itself
const coverRank = n => (/case|display|set of|double pack|bonus|dash|sleeved|don!!/i.test(n) ? 9
  : /booster pack$|edition pack$|- booster pack$/i.test(n) ? 0 : /tournament pack|release event pack/i.test(n) ? 1 : /box$/i.test(n) ? 2 : /^starter deck|deck set$/i.test(n) ? 1 : 5);
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// "Nov 2026"; not out yet: "Out 29 Jan"
const setDate = iso => {
  if (!iso) return null;
  const [y, mo, dd] = iso.split('-').map(Number);
  const t = new Date(); const today = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
  return iso > today ? `Out ${dd} ${MON[mo - 1]}${y !== t.getFullYear() ? ' ' + y : ''}` : `${MON[mo - 1]} ${y}`;
};
// "ST-38: Starter Deck 38 Baroque Works" -> "Baroque Works"; "Extra Booster: East Blue" -> "East Blue"; "… (Japanese)" -> "…"
const setTitle = s => String(s.name || '').replace(/^ST-\d+:\s*Starter Deck\s*\d+\s*/i, '').replace(/^Extra Booster:\s*/i, '').replace(/^[A-Z]{2,4}-?\d{2}(-[A-Z]{2}\d{2})?:\s*/, '').replace(/\s*\(Japanese\)\s*$/, '') || s.name;       // the code has its own line above the name

  // per set: its most valuable card (the picture), how many cards it has and how many of them you own
export function useSetInfo() {
  const d = useData();
  return useMemo(() => {
    const m = new Map();
    if (!d.cat) return m;
    const wanted = new Set((d.favs || []).map(f => f.card));          // your watchlist = the cards you want
    const get = g => m.get(g) || m.set(g, { top: [], want: [], n: 0, own: 0, cover: null, rank: 9 }).get(g);
    for (const x of [...d.cat.list, ...d.cat.jpList]) {
      if (x.t === 'sealed') {
        // the set's own pack (or box / deck) as its picture
        const r = coverRank(x.n);
        const e = get(x.g); if (r < e.rank) { e.rank = r; e.cover = x.k; }
        continue;
      }
      if (x.t !== 'card') continue;
      const e = get(x.g);
      e.n++;
      if (d.ownCount(x.k)) e.own++;
      if (wanted.has(x.k)) e.want.push(x);
      if (priceOf(x) != null) { e.top.push(x); if (e.top.length > 8) { e.top.sort((a, b) => priceOf(b) - priceOf(a)); e.top.length = 4; } }
    }
    for (const e of m.values()) {
      e.top.sort((a, b) => priceOf(b) - priceOf(a)); e.top.length = Math.min(e.top.length, 4);
      // the preview strip: wanted cards first (priciest first), then the set's top cards
      e.want.sort((a, b) => (priceOf(b) || 0) - (priceOf(a) || 0));
      const seen = new Set(e.want.map(x => x.k));
      e.strip = [...e.want, ...e.top.filter(x => !seen.has(x.k))].slice(0, 4);
    }
    // Japanese sets: the English set with the same code lends its pack picture (same artwork)
    const enByCode = new Map(d.cat.sets.map(st => [st.code, st.id]));
    for (const st of d.cat.jpSets) { const e = m.get(st.id), en = m.get(enByCode.get(st.code)); if (e && !e.cover && en && en.cover) e.cover = en.cover; }
    return m;
  }, [d.cat, d.owned, d.favs]);
}

// The set's pack/box picture (TCGplayer product photo, white background); its top card if there's none
function SetCover({ info, code, w }) {
  const c = useTheme(), [bad, setBad] = useState(0), [ok, setOk] = useState(false);      // white only once the picture is there: it used to flash as an empty white box
  const srcs = info?.cover ? [ownImage(info.cover, false), tcgImage(info.cover, 200)].filter(Boolean) : [];
  React.useEffect(() => setBad(0), [info?.cover]);
  // nothing to show yet (an unreleased set): its code on a small plaque, not a broken-picture icon
  if (bad >= srcs.length) return info?.top?.[0] ? <CardArt k={info.top[0].k} num={code} width={w} />
    : <View style={{ width: w, height: Math.round(w * 88 / 63), borderRadius: w / 7, backgroundColor: c.soft, borderWidth: 1, borderColor: c.hair, boxShadow: RAISED, alignItems: 'center', justifyContent: 'center' }}>
        <T mono size={11} numberOfLines={2} style={{ color: c.brand, textAlign: 'center' }}>{String(code || '').split(' ')[0]}</T></View>;
  return (
    <View style={{ width: w, height: Math.round(w * 88 / 63), borderRadius: w / 7, overflow: 'hidden', backgroundColor: ok ? '#fff' : c.soft, padding: w > 50 ? 4 : 3 }}>
      <Image alt="" source={{ uri: srcs[bad] }} style={{ width: '100%', height: '100%' }} contentFit="contain" loading="eager" onLoad={() => setOk(true)} onError={() => setBad(b => b + 1)} />
    </View>
  );
}

// One set: its pack, code and date, name, a strip of cards (your watchlist ones first, starred), and how much of it
// you own (else its card count and top price). compact = the smaller version on Search.
export const SetRow = React.memo(function SetRow({ s, info, wide, compact, active }) {
  const d = useData(), c = useTheme();
  const date = setDate(s.date), pct = info && info.n ? info.own / info.n : 0;
  const want = info ? new Set(info.want.map(x => x.k)) : new Set();
  const cw = compact ? 50 : 68, tw = compact ? 22 : 28;
  return (
    <Pressable accessibilityRole="button" {...setLink(s)} accessibilityLabel={`${s.code || ''} ${s.name}${info && info.want.length ? `, ${info.want.length} on your watchlist` : ''}`}
      style={({ pressed, hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: compact ? 12 : 14, ...(compact ? { paddingVertical: 11, paddingHorizontal: 18, borderRadius: R.md } : { ...CARD, padding: 14 }),
        backgroundColor: pressed || active ? c.raise : hovered ? c.soft : compact ? 'transparent' : c.panel, ...(wide && !compact ? { flexBasis: '45%', flexGrow: 1, maxWidth: '50%' } : null) })}>
      {s.code === '★' ? <View style={{ width: cw, height: Math.round(cw * 88 / 63), borderRadius: cw / 7, backgroundColor: c.soft, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="star" size={16} color={c.accent} /></View>
        : <SetCover info={info} code={s.code} w={cw} />}
      <View style={{ flex: 1, gap: compact ? 2 : 3 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          {s.code && s.code !== '★' ? <T mono size={11} w="semi" style={{ color: c.accent }}>{s.code}</T> : null}
          {date ? <T mute size={11}>{date}</T> : null}
          {info && info.want.length ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
            <Ionicons name="star" size={11} color={c.accent} /><T size={11} w="semi" style={{ color: c.accent }}>{`${info.want.length} wanted`}</T>
          </View> : null}
        </View>
        <T w="medium" size={15} numberOfLines={1}>{setTitle(s)}</T>
        {info && info.strip.length > 1 ? <View style={{ flexDirection: 'row', gap: 4, marginTop: compact ? 2 : 3 }}>
          {info.strip.map(x => (
            <View key={x.k}>
              <CardArt k={x.k} num={x.num} width={tw} />
              {want.has(x.k) ? <View style={{ position: 'absolute', top: -3, right: -3, width: 13, height: 13, borderRadius: 7, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="star" size={8} color={c.onAccent} /></View> : null}
            </View>
          ))}
        </View> : null}
        {info && info.own ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 }}>
            <View style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: c.soft, overflow: 'hidden' }}>
              <View style={{ width: `${Math.max(3, Math.round(pct * 100))}%`, height: 4, backgroundColor: c.accent }} />
            </View>
            <T mono mute size={11}>{`${info.own}/${info.n}`}</T>
          </View>
          : info && info.top.length ? <T mute size={compact ? 11.5 : 12}>{`${info.n} cards · top ${d.money(priceOf(info.top[0]))}`}</T>
          : info && info.n ? <T mute size={compact ? 11.5 : 12}>{`${info.n} cards`}</T> : null}
      </View>
      <Ionicons name="chevron-forward" size={16} color={c.mute} />
    </Pressable>
  );
});

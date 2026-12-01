import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { KINDS, ownImage, tcgImage, useData } from '../../src/data';
import { useTheme } from '../../src/theme';
import { CardArt, Chip, Empty, Panel, Skel, T } from '../../src/ui';
import { ChipRow, Heading, Screen, TileRail, Title } from '../../src/screen';
import { useTiles } from '../../src/layout';
import { CardTile } from '../../src/tiles';
import { PromosView } from '../../src/promosview';
import { MetaView } from '../../src/metaview';
import { RestocksView } from '../../src/restocks';
import { usePref } from '../../src/prefs';

const TABS = [['prices', 'Prices'], ['restocks', 'Restocks'], ['promos', 'Promos'], ['meta', 'Meta']];

// Prices | Promos | Meta at the top of Market
function Tabs({ tab, setTab }) {
  const c = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: 22, borderBottomWidth: 1, borderBottomColor: c.line, marginTop: 12 }} accessibilityRole="tablist">
      {TABS.map(([v, l]) => (
        <Pressable key={v} onPress={() => setTab(v)} accessibilityRole="tab" accessibilityState={{ selected: tab === v }}
          style={{ alignItems: 'center', justifyContent: 'center', minHeight: 44, marginBottom: -1, borderBottomWidth: 2, borderBottomColor: tab === v ? c.ink : 'transparent' }}>
          <T w="medium" size={15} style={{ color: tab === v ? c.ink : c.mute }}>{l}</T>
        </Pressable>
      ))}
    </View>
  );
}

function Rail({ title, cards, onMore }) {
  const t = useTiles();
  if (!cards.length) return null;
  // computer: one full row of tiles (See all for more); phone: the sideways carousel
  const shown = t.wide ? cards.slice(0, t.cols) : cards;
  return <>
    <Heading style={{ marginTop: t.wide ? 30 : 24 }} onMore={onMore}>{title}</Heading>
    <TileRail>{shown.map(x => <CardTile key={x.k} card={x} width={t.width} />)}</TileRail>
  </>;
}

const SHORT = { booster: 'Boosters', extra: 'Extra boosters', premium: 'Premium', starter: 'Starter decks', promo: 'Promos', event: 'Release events', 'pre-release': 'Pre-release', other: 'Deck sets', mine: 'My cards' };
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
const setTitle = s => String(s.name || '').replace(/^ST-\d+:\s*Starter Deck\s*\d+\s*/i, '').replace(/^Extra Booster:\s*/i, '').replace(/\s*\(Japanese\)\s*$/, '') || s.name;

// English | Japanese, small and to the right of the Sets heading
function LangSwitch({ value, onChange }) {
  const c = useTheme();
  return (
    <View style={{ flexDirection: 'row', padding: 3, borderRadius: 10, backgroundColor: c.soft }} accessibilityRole="tablist">
      {[['en', 'EN'], ['jp', 'JP']].map(([v, l]) => (
        <Pressable key={v} onPress={() => onChange(v)} accessibilityRole="tab" accessibilityState={{ selected: value === v }} accessibilityLabel={v === 'en' ? 'English sets' : 'Japanese sets'}
          hitSlop={4} style={{ minWidth: 44, minHeight: 30, paddingHorizontal: 10, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: value === v ? c.raise : 'transparent' }}>
          <T w="semi" size={12.5} style={{ color: value === v ? c.ink : c.mute }}>{l}</T>
        </Pressable>
      ))}
    </View>
  );
}

// The set's pack/box picture (TCGplayer product photo, white background); its top card if there's none
function SetCover({ info, code }) {
  const [bad, setBad] = useState(0);
  const srcs = info?.cover ? [ownImage(info.cover, false), tcgImage(info.cover, 200)].filter(Boolean) : [];
  React.useEffect(() => setBad(0), [info?.cover]);
  if (bad >= srcs.length) return <CardArt k={info?.top?.[0]?.k} num={code} width={64} />;
  return (
    <View style={{ width: 64, height: 88, borderRadius: 10, overflow: 'hidden', backgroundColor: '#fff', padding: 4 }}>
      <Image source={{ uri: srcs[bad] }} style={{ width: '100%', height: '100%' }} contentFit="contain" loading="eager" onError={() => setBad(b => b + 1)} />
    </View>
  );
}

// One set: its top card's picture, code and date, name, and how much of it you own (else its top card's price)
function SetRow({ s, info, wide }) {
  const d = useData(), c = useTheme();
  const date = setDate(s.date), pct = info && info.n ? info.own / info.n : 0;
  return (
    <Pressable onPress={() => router.push({ pathname: '/set/[id]', params: { id: s.id } })} accessibilityRole="button" accessibilityLabel={`${s.code || ''} ${s.name}`}
      style={({ pressed, hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 10, borderRadius: 14, borderWidth: 1, borderColor: c.line,
        backgroundColor: pressed ? c.raise : hovered ? c.soft : c.panel, ...(wide ? { flexBasis: '45%', flexGrow: 1, maxWidth: '50%' } : null) })}>
      <SetCover info={info} code={s.code} />
      <View style={{ flex: 1, gap: 3 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          {s.code ? <T mono size={11.5} w="semi" style={{ color: c.accent }}>{s.code}</T> : null}
          {date ? <T mute size={11.5}>{date}</T> : null}
        </View>
        <T w="semi" size={15} numberOfLines={1}>{setTitle(s)}</T>
        {info && info.top.length > 1 ? <View style={{ flexDirection: 'row', gap: 4, marginTop: 3 }}>
          {info.top.map(x => <CardArt key={x.k} k={x.k} num={x.num} width={26} />)}
        </View> : null}
        {info && info.own ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 }}>
            <View style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: c.soft, overflow: 'hidden' }}>
              <View style={{ width: `${Math.max(3, Math.round(pct * 100))}%`, height: 4, backgroundColor: c.accent }} />
            </View>
            <T mono mute size={11.5}>{`${info.own}/${info.n}`}</T>
          </View>
          : info && info.top.length ? <T mute size={12}>{`${info.n} cards · top ${d.money(info.top[0].m)}`}</T>
          : info && info.n ? <T mute size={12}>{`${info.n} cards`}</T> : null}
      </View>
      <Ionicons name="chevron-forward" size={16} color={c.mute} />
    </Pressable>
  );
}

export default function Market() {
  const d = useData(), c = useTheme(), wide = useTiles().wide;
  const { tab: tabParam } = useLocalSearchParams();
  const [tab, setTabState] = useState(TABS.some(([v]) => v === tabParam) ? tabParam : 'prices');
  React.useEffect(() => { if (TABS.some(([v]) => v === tabParam)) setTabState(tabParam); }, [tabParam]);
  const setTab = v => { setTabState(v); router.setParams({ tab: v }); };
  const [kind, setKind] = useState('booster');
  const [lang, setLang] = usePref('marketLang', 'en');           // which sets the Sets list shows: English or Japanese
  const jpOn = lang === 'jp' && !!d.cat?.jpSets?.length;
  const langSets = d.cat ? (jpOn ? d.cat.jpSets : d.cat.sets) : [];
  const r = useMemo(() => {
    if (!d.cat) return null;
    const cards = d.cat.list.filter(x => x.t === 'card' && x.m != null);
    const promoSets = new Set(d.cat.sets.filter(s => s.kind === 'promo' || s.kind === 'event').map(s => s.id));
    // skip moves over 75%: those are nearly always a bad TCGplayer data point, not a real swing
    const moving = cards.filter(x => x.m >= 5 && d.move(x) != null && Math.abs(d.move(x)) <= 75);
    const newest = d.cat.sets.filter(s => s.kind === 'booster' && s.date).sort((a, b) => b.date.localeCompare(a.date))[0];
    return {
      promos: cards.filter(x => promoSets.has(x.g)).sort((a, b) => b.m - a.m).slice(0, 15),
      up: moving.filter(x => d.move(x) > 0).sort((a, b) => d.move(b) - d.move(a)).slice(0, 15),
      down: moving.filter(x => d.move(x) < 0).sort((a, b) => d.move(a) - d.move(b)).slice(0, 15),
      newest, newestTop: newest ? cards.filter(x => x.g === newest.id).sort((a, b) => b.m - a.m).slice(0, 15) : [],
    };
  }, [d.cat]);
  const kinds = useMemo(() => {
    const order = ['booster', 'extra', 'premium', 'starter', 'promo', 'event', 'pre-release', 'other'];
    const k = d.cat ? KINDS.filter(([v]) => langSets.some(s => s.kind === v)).sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0])) : [];
    return d.custom.length ? [...k, ['mine', 'My cards']] : k;
  }, [d.cat, d.custom, jpOn]);
  const counts = useMemo(() => {
    const n = {};
    for (const st of langSets) n[st.kind] = (n[st.kind] || 0) + 1;
    n.mine = new Set(d.custom.map(x => x.setName || 'Other')).size;
    return n;
  }, [d.cat, d.custom, jpOn]);
  const sets = !d.cat ? [] : kind === 'mine'
    ? [...new Set(d.custom.map(x => x.setName || 'Other'))].sort().map(n => ({ id: 'mine:' + n, code: '★', name: n }))
    : langSets.filter(s => s.kind === kind).sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));

  // per set: its most valuable card (the picture), how many cards it has and how many of them you own
  const setInfo = useMemo(() => {
    const m = new Map();
    if (!d.cat) return m;
    const get = g => m.get(g) || m.set(g, { top: [], n: 0, own: 0, cover: null, rank: 9 }).get(g);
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
      if (x.m != null) { e.top.push(x); if (e.top.length > 8) { e.top.sort((a, b) => b.m - a.m); e.top.length = 4; } }
    }
    for (const e of m.values()) { e.top.sort((a, b) => b.m - a.m); e.top.length = Math.min(e.top.length, 4); }
    // Japanese sets: the English set with the same code lends its pack picture (same artwork)
    const enByCode = new Map(d.cat.sets.map(st => [st.code, st.id]));
    for (const st of d.cat.jpSets) { const e = m.get(st.id), en = m.get(enByCode.get(st.code)); if (e && !e.cover && en && en.cover) e.cover = en.cover; }
    return m;
  }, [d.cat, d.owned]);

  if (!d.cat) return <Screen><Title>Market</Title>{d.catError ? <Empty>{d.catError}</Empty> : <View style={{ gap: 14, marginTop: 10 }}>
    <Skel h={48} r={14} />{[0, 1].map(i => <View key={i} style={{ gap: 10, marginTop: 14 }}><Skel w={140} h={16} />
      <View style={{ flexDirection: 'row', gap: 14 }}>{[0, 1, 2].map(j => <Skel key={j} w={120} h={168} r={8} />)}</View></View>)}</View>}</Screen>;
  const favCards = d.favs.map(f => d.card(f.card)).filter(Boolean);
  return (
    <Screen onRefresh={() => d.loadCatalog(true)}>
      <Title sub={tab === 'prices' ? `TCGplayer prices of ${d.cat.meta.updated} · US$1 = A$${d.cat.meta.fx}` : tab === 'promos' ? 'Prize events and every promo card' : tab === 'restocks' ? 'Live retail restocks across Australia' : 'Ban list and what’s winning'}>Market</Title>
      <Tabs tab={tab} setTab={setTab} />
      {tab === 'promos' ? <PromosView /> : tab === 'meta' ? <MetaView /> : tab === 'restocks' ? <RestocksView /> : <>
      <Pressable onPress={() => router.push('/search')} accessibilityRole="search"
        style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, borderRadius: 10, backgroundColor: c.soft, paddingHorizontal: 14, marginTop: 10 }}>
        <Ionicons name="search" size={19} color={c.mute} />
        <T mute size={15.5} w="medium">Search {(d.cat.list.length + d.cat.jpList.length).toLocaleString()} cards</T>
      </Pressable>

      <Rail title="Your watchlist" cards={favCards} onMore={() => router.push('/watchlist')} />
      <Rail title="Top promos" cards={r.promos} onMore={() => setTab('promos')} />
      <Rail title="Rising this week" cards={r.up} onMore={() => router.push('/movers')} />
      <Rail title="Falling this week" cards={r.down} onMore={() => router.push('/movers')} />
      {r.newest ? <Rail title={`Newest: ${r.newest.code || r.newest.name}`} cards={r.newestTop} onMore={() => router.push({ pathname: '/set/[id]', params: { id: r.newest.id } })} /> : null}

      <Heading style={{ marginTop: 28 }} right={d.cat.jpSets.length ? <LangSwitch value={jpOn ? 'jp' : 'en'} onChange={v => { setLang(v); if (kind !== 'mine' && !(v === 'jp' ? d.cat.jpSets : d.cat.sets).some(st => st.kind === kind)) setKind('booster'); }} /> : null}>Sets</Heading>
      <ChipRow pad={wide ? 0 : 18} style={wide ? { marginVertical: 12 } : { marginHorizontal: -18, paddingVertical: 12 }}>
        {kinds.map(([v]) => <Chip key={v} on={kind === v} onPress={() => setKind(v)}>{SHORT[v] || v}</Chip>)}
      </ChipRow>
      <View style={wide ? { flexDirection: 'row', flexWrap: 'wrap', gap: 10 } : { gap: 8 }}>
        {sets.map(s => <SetRow key={s.id} s={s} info={setInfo.get(s.id)} wide={wide} />)}
      </View>
      </>}
    </Screen>
  );
}

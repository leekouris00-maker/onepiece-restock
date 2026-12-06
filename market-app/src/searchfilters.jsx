// Search filters: one Filters button + a sheet, so the page stays simple until you want more.
// Rarity, version (regular / alt art / SP / manga / reprint), price band, meta (tournament decks), your cards, and sort.
// With a filter on and nothing typed, Search browses every card that fits (e.g. all SEC alt arts under A$50).
import React from 'react';
import { Pressable, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme } from './theme';
import { useData } from './data';
import { Button, Chip, Sheet, T } from './ui';

export const NO_FILT = { rar: [], ver: [], price: 'any', mine: 'all', meta: 'any', lead: '', sort: 'best' };
const RARITIES = [['L', 'Leader'], ['SEC', 'Secret'], ['SR', 'Super rare'], ['SP', 'SP'], ['R', 'Rare'], ['UC', 'Uncommon'], ['C', 'Common'], ['P', 'Promo'], ['TR', 'Treasure']];
const VERSIONS = [['regular', 'Regular'], ['alt', 'Alt art / parallel'], ['sp', 'SP'], ['manga', 'Manga'], ['reprint', 'Reprint']];
// Riftbound's rarities (TCGplayer's words) and versions
const RARITIES_RB = ['Common', 'Uncommon', 'Rare', 'Epic', 'Showcase', 'Promo'].map(r => [r, r]);
const VERSIONS_RB = [['regular', 'Regular'], ['alt', 'Alternate art'], ['over', 'Overnumbered'], ['sig', 'Signature']];
const PRICES = [['any', 'Any price'], ['u5', 'Under A$5'], ['5-50', 'A$5–50'], ['50-200', 'A$50–200'], ['200', 'A$200+']];
const MINE = [['all', 'All cards'], ['own', 'In my collection'], ['not', 'Not in my collection'], ['watch', 'On my watchlist'], ['traded', 'Up for trade by others']];
const SORTS = [['best', 'Best match'], ['high', 'Price: high to low'], ['low', 'Price: low to high'], ['played', 'Most played']];
// Meta (from the daily tournament results, meta.json): cards in the top decks, in winning decks, or rising
const METAS = [['any', 'Any'], ['top', 'In top decks'], ['won', 'In winning decks'], ['rising', 'Rising in the meta']];

export const filtCount = f => f.rar.length + f.ver.length + (f.price !== 'any' ? 1 : 0) + (f.mine !== 'all' ? 1 : 0) + ((f.meta || 'any') !== 'any' ? 1 : 0) + (f.lead ? 1 : 0);
export const filtOn = f => filtCount(f) > 0 || f.sort !== 'best';

// which version a card is, from its name (English: "(Alternate Art)", "(SP)"…) or Japanese version label
function versionOf(x) {
  const v = x.jp ? String(x.ver || '') : (String(x.n || '').match(/\(([^)]*)\)/g) || []).join(' ');
  if (/signature/i.test(v)) return 'sig';
  if (/overnumbered/i.test(v)) return 'over';
  if (/manga/i.test(v)) return 'manga';
  if (/\bSP\b/.test(v) || x.r === 'SP') return 'sp';
  if (/alternate art|parallel|full art|foil|textured/i.test(v)) return 'alt';
  if (/reprint/i.test(v)) return 'reprint';
  return 'regular';
}
const rarOf = x => (x.r === 'PR' ? 'P' : x.r);
const U = v => String(v || '').toUpperCase();

// card number -> { decks, wins, rate } over the top decklists, the rising numbers, and the numbers each leader's decks play
export function metaInfo(meta) {
  const decks = (meta && meta.decks) || [], stats = new Map(), byLead = new Map();
  for (const dk of decks) {
    const lead = byLead.get(dk.leader) || byLead.set(dk.leader, new Set()).get(dk.leader);
    for (const [num] of dk.cards) {
      const n = U(num), st = stats.get(n) || { decks: 0, wins: 0 };
      st.decks += 1; if (dk.place === 1) st.wins += 1;
      stats.set(n, st); lead.add(n);
    }
  }
  for (const st of stats.values()) st.rate = decks.length ? st.decks / decks.length : 0;
  const rising = new Set(((meta && meta.rising) || []).map(r => U(r.num)));
  // leaders with lists, most finishes first
  const leaders = [...byLead.keys()].sort((a, b) => ((meta.leaders || []).find(l => l.name === b)?.share || 0) - ((meta.leaders || []).find(l => l.name === a)?.share || 0));
  return { stats, rising, byLead, leaders, total: decks.length };
}

export function applyFilters(list, f, d, mi, traded) {
  if (!filtOn(f)) return list;
  const meta = f.meta || 'any', lead = f.lead && mi ? mi.byLead.get(f.lead) : null;
  const played = x => (mi ? mi.stats.get(U(x.num)) : null);
  const fx = d.fx || 1.5, watch = f.mine === 'watch' ? new Set((d.favs || []).map(w => w.card)) : null;
  const rar = new Set(f.rar), ver = new Set(f.ver);
  const out = list.filter(x => {
    if (x.t && x.t !== 'card') return !rar.size && !ver.size && f.price === 'any' && f.mine === 'all' && meta === 'any' && !f.lead;
    if (meta !== 'any' || f.lead) {
      if (!mi) return false;
      const st = played(x);
      if (meta === 'top' && !st) return false;
      if (meta === 'won' && !(st && st.wins)) return false;
      if (meta === 'rising' && !mi.rising.has(U(x.num))) return false;
      if (f.lead && !(lead && lead.has(U(x.num)))) return false;
    }
    if (rar.size && !rar.has(rarOf(x))) return false;
    if (ver.size && !ver.has(versionOf(x))) return false;
    if (f.price !== 'any') {
      const a = x.m != null ? x.m * fx : null;
      if (a == null) return false;
      if (f.price === 'u5' && !(a < 5)) return false;
      if (f.price === '5-50' && !(a >= 5 && a < 50)) return false;
      if (f.price === '50-200' && !(a >= 50 && a < 200)) return false;
      if (f.price === '200' && !(a >= 200)) return false;
    }
    if (f.mine === 'own' && !d.ownCount(x.k)) return false;
    if (f.mine === 'not' && d.ownCount(x.k)) return false;
    if (watch && !watch.has(x.k)) return false;
    if (f.mine === 'traded' && !(traded && (traded.keys.has(x.k) || traded.nums.has(U(x.num))))) return false;
    return true;
  });
  if (f.sort === 'high') out.sort((a, b) => (b.m ?? -1) - (a.m ?? -1));
  else if (f.sort === 'low') out.sort((a, b) => (a.m ?? Infinity) - (b.m ?? Infinity));
  else if (f.sort === 'played') out.sort((a, b) => (played(b)?.decks || 0) - (played(a)?.decks || 0) || (b.m ?? -1) - (a.m ?? -1));
  return out;
}

// the Filters button at the start of the chip row
export function FilterButton({ f, onPress }) {
  const c = useTheme(), n = filtCount(f) + (f.sort !== 'best' ? 1 : 0);
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={n ? `Filters, ${n} on` : 'Filters'} hitSlop={4}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1,
        borderColor: n ? c.accent : c.edge, backgroundColor: pressed ? c.raise : 'transparent' })}>
      <Ionicons name="options-outline" size={16} color={n ? c.accent : c.ink} />
      <T w="medium" size={13} style={{ color: n ? c.accent : c.ink }}>{n ? `Filters · ${n}` : 'Filters'}</T>
    </Pressable>
  );
}

// what's on, as small pills you can tap to take off
export function FilterPills({ f, set }) {
  const c = useTheme();
  const pills = [
    ...f.rar.map(r => [`rar:${r}`, r, () => set({ ...f, rar: f.rar.filter(x => x !== r) })]),
    ...f.ver.map(v => [`ver:${v}`, VERSIONS.find(x => x[0] === v)[1], () => set({ ...f, ver: f.ver.filter(x => x !== v) })]),
    ...(f.price !== 'any' ? [['price', PRICES.find(x => x[0] === f.price)[1], () => set({ ...f, price: 'any' })]] : []),
    ...(f.mine !== 'all' ? [['mine', MINE.find(x => x[0] === f.mine)[1], () => set({ ...f, mine: 'all' })]] : []),
    ...((f.meta || 'any') !== 'any' ? [['meta', METAS.find(x => x[0] === f.meta)[1], () => set({ ...f, meta: 'any' })]] : []),
    ...(f.lead ? [['lead', `${f.lead} decks`, () => set({ ...f, lead: '' })]] : []),
    ...(f.sort !== 'best' ? [['sort', SORTS.find(x => x[0] === f.sort)[1], () => set({ ...f, sort: 'best' })]] : []),
  ];
  if (!pills.length) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
      {pills.map(([k, l, off]) => (
        <Pressable key={k} onPress={off} accessibilityRole="button" accessibilityLabel={`Remove ${l}`} hitSlop={4}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: 10, paddingRight: 6, minHeight: 28, borderRadius: 999, backgroundColor: c.soft }}>
          <T size={12.5}>{l}</T><Ionicons name="close" size={14} color={c.mute} />
        </Pressable>
      ))}
      <Pressable onPress={() => set(NO_FILT)} hitSlop={6}><T size={12.5} mute>Clear</T></Pressable>
    </View>
  );
}

function Group({ title, children }) {
  return <View style={{ gap: 8, marginTop: 6 }}><T w="semi" size={13.5} mute>{title}</T><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{children}</View></View>;
}

export function FilterSheet({ open, onClose, f, set, count, mi }) {
  const rb = useData()?.game === 'rb';
  const tog = (key, v) => set({ ...f, [key]: f[key].includes(v) ? f[key].filter(x => x !== v) : [...f[key], v] });
  return (
    <Sheet open={open} onClose={onClose} title="Filters"
      footer={<View style={{ flexDirection: 'row', gap: 10 }}>
        <Button ghost onPress={() => set(NO_FILT)} style={{ flex: 1 }}>Clear all</Button>
        <Button onPress={onClose} style={{ flex: 2 }}>{count == null ? 'Done' : `Show ${count >= 300 ? '300+' : count} ${count === 1 ? 'card' : 'cards'}`}</Button>
      </View>}>
      <Group title="Sort">{SORTS.map(([v, l]) => <Chip key={v} on={f.sort === v} onPress={() => set({ ...f, sort: v })}>{l}</Chip>)}</Group>
      <Group title="Meta">{METAS.map(([v, l]) => <Chip key={v} on={(f.meta || 'any') === v} onPress={() => set({ ...f, meta: v, sort: v !== 'any' && f.sort === 'best' ? 'played' : f.sort })}>{l}</Chip>)}</Group>
      {mi && mi.leaders.length ? <Group title="Played in decks of">{mi.leaders.slice(0, 10).map(l => <Chip key={l} on={f.lead === l} onPress={() => set({ ...f, lead: f.lead === l ? '' : l, sort: f.lead !== l && f.sort === 'best' ? 'played' : f.sort })}>{l}</Chip>)}</Group> : null}
      {mi && !mi.total ? <T mute size={12}>Tournament decklists arrive with the daily update.</T> : mi ? <T mute size={12}>{`From the last two weeks’ top ${mi.total} decklists (online tournaments, Market → Decks).`}</T> : null}
      <Group title="Rarity">{(rb ? RARITIES_RB : RARITIES).map(([v, l]) => <Chip key={v} on={f.rar.includes(v)} onPress={() => tog('rar', v)}>{v === l ? v : `${v} · ${l}`}</Chip>)}</Group>
      <Group title="Version">{(rb ? VERSIONS_RB : VERSIONS).map(([v, l]) => <Chip key={v} on={f.ver.includes(v)} onPress={() => tog('ver', v)}>{l}</Chip>)}</Group>
      <Group title="Price">{PRICES.map(([v, l]) => <Chip key={v} on={f.price === v} onPress={() => set({ ...f, price: v })}>{l}</Chip>)}</Group>
      <Group title="Your cards">{MINE.map(([v, l]) => <Chip key={v} on={f.mine === v} onPress={() => set({ ...f, mine: v })}>{l}</Chip>)}</Group>
    </Sheet>
  );
}

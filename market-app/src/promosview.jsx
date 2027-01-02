// Promos (26 Nov 2026): shown as the Promos tab of Market.
// Official events on now / coming up as one line each (tap for the prizes), then every promo card by price.
// Events from game.json (kept from Bandai's event pages).
import { Unfold } from './fx';
import React, { useMemo, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { clean, useData, useTrack } from './data';
import { useTheme } from './theme';
import { CardArt, Info, Loading, Panel, SearchBar, Select, T } from './ui';
import { ChipRow } from './screen';
import { CardRow } from './rows';
import { cardsFor, eventsSoon, myNums, niceDate, useGame } from './game';
import { Lead } from './lead';
import { daysTo, endsText, eventsLeft, forEveryone, nameParts, promosOwned } from './insight';
import { priceOf } from './shown';
const prizeCard = (d, e) => (e.prizes || []).flatMap(p => p.cards || []).map(num => cardsFor(d, num)[0]).filter(Boolean)[0];

function EventRow({ e, d, c, own, soon, last }) {
  const [open, setOpen] = useState(false);
  const top = prizeCard(d, e), gets = forEveryone(e);
  // 30 Dec 2026: how long is left and what you get for turning up, before anything has to be opened
  const when = soon ? `Starts ${niceDate(e.start)}` : endsText(e.end) || `Until ${niceDate(e.end)}`;
  const hot = !soon && daysTo(e.end) <= 3;
  const go = num => { const x = cardsFor(d, num)[0]; if (x) router.push({ pathname: '/card/[k]', params: { k: x.k } }); };
  return (
    <View style={{ borderBottomWidth: last ? 0 : 1, borderBottomColor: c.line }}>
      <Pressable onPress={() => setOpen(o => !o)} accessibilityRole="button" accessibilityLabel={e.name}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56, paddingVertical: 8 }}>
        {top ? <CardArt k={top.k} num={top.num} width={34} noZoom /> : null}
        <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
          <T w="semi" size={14.5} numberOfLines={1}>{e.name}</T>
          <T size={12.5} mute numberOfLines={2}><T size={12.5} w="medium" style={{ color: hot ? c.gold : c.ink }}>{when}</T>{gets && !/^participation prize$/i.test(gets) ? ` · Everyone gets ${gets}` : ''}</T>
        </View>
        {top && priceOf(top) ? <View style={{ alignItems: 'flex-end' }}><T w="semi" size={14}>{d.money(priceOf(top))}</T><T mute size={11.5}>top prize</T></View> : null}
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={17} color={c.mute} />
      </Pressable>
      <Unfold>{open ? <View style={{ gap: 8, paddingBottom: 12 }}>
        <T mute size={12.5}>{e.where}</T>
        {e.prizes.map((p, i) => (
          <View key={i} style={{ gap: 4 }}>
            <T size={13.5}><T w="semi" size={13.5}>{p.who}: </T>{p.what}</T>
            {(p.cards || []).map(num => { const l = cardsFor(d, num); return /winner|champion|top/i.test(p.who) ? l[0] : l[l.length - 1]; }).filter(Boolean).map(x => (
              <Pressable key={x.k} onPress={() => go(x.num)} style={{ flexDirection: 'row', gap: 10, paddingLeft: 10 }}>
                <T size={13} style={{ flex: 1 }} numberOfLines={1}>{clean(x.n)}</T>
                {own.has(String(x.num).toUpperCase()) ? <T size={11.5} style={{ color: c.gold }}>you own one</T> : null}
                <T w="semi" size={13}>{priceOf(x) ? d.money(priceOf(x)) : '–'}</T>
              </Pressable>
            ))}
          </View>
        ))}
        <Pressable onPress={() => Linking.openURL(e.url)}><T size={13} style={{ color: c.accent }}>Event page and how to enter ›</T></Pressable>
      </View> : null}</Unfold>
    </View>
  );
}

// Quick picks for "where it came from" (most match Japanese promos; English names carry some too)
const FROM = ['BASE SHOP', 'Promotion Pack', 'Standard Battle Pack', 'Flagship Battle', 'Championship', 'Premium Card Collection',
  'V Jump', 'Saikyo Jump', 'Weekly Shonen Jump', 'Meetup event', 'Anniversary', 'FILM RED'];

// Every promo card: English (TCGplayer's promo set + P- numbers) and Japanese (Bandai's promo and limited-product cards,
// each with where it came from). Search matches name, number and where it came from, every word.
export function PromosView({ q0 }) {
  const d = useData(), c = useTheme();
  const { game, ready } = useGame();
  useTrack('promos');
  const [q, setQ] = useState(typeof q0 === 'string' ? q0 : '');
  const [sort, setSort] = useState('price');
  const [lang, setLang] = useState('all');
  const [mine, setMine] = useState(false);
  const [more, setMore] = useState(false);
  const { own } = useMemo(() => myNums(d, ''), [d.owned, d.cat]);
  const now = eventsLeft(game), soon = eventsSoon(game);
  const all = useMemo(() => {
    if (!d.cat) return [];
    const en = d.cat.list.filter(x => x.t !== 'sealed' && (d.cat.byId[x.g]?.kind === 'promo' || /^P-\d{3}$/i.test(String(x.num || ''))))
      .map(x => [x, `${x.n} ${x.num} english en`.toLowerCase()]);
    const jp = (d.cat.jpList || []).filter(x => x.src || x.g === 'jp550901' || x.g === 'jp550801')
      .map(x => [x, `${x.n} ${x.num} ${x.jn || ''} ${x.src || ''} ${x.srcJa || ''} japanese jp`.toLowerCase()]);
    return [...en, ...jp];
  }, [d.cat]);
  const have = useMemo(() => promosOwned(d, all.map(p => p[0])), [all, d.owned]);
  const promos = useMemo(() => {
    const toks = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const l = all.filter(([x, hay]) => (!mine || have.keys.has(x.k)) && (lang === 'all' || (lang === 'jp') === !!x.jp) && toks.every(t => hay.includes(t))).map(p => p[0]);
    return l.sort((a, b) => (sort === 'price' ? (priceOf(b) || 0) - (priceOf(a) || 0) : (d.move(b) ?? -999) - (d.move(a) ?? -999)));
  }, [all, q, sort, lang, mine, have]);
  const shown = promos.slice(0, more ? 300 : 20);
  const from = FROM.find(f => f.toLowerCase() === q.trim().toLowerCase()) || '';
  const set = f => v => { f(v); setMore(false); };
  const events = [...now.map(e => [e, false]), ...soon.map(e => [e, true])];

  return (
    <View style={{ gap: 14, marginTop: 14 }}>
      {/* what this page is for, in terms of your own cards (src/insight.js) */}
      {have.n ? <Lead card={have.top} title={`Your ${have.n === 1 ? 'promo is' : `${have.n} promos are`} worth ${d.whole(have.usd)}`}
          sub={have.n > 1 && have.top ? `${nameParts(have.top.n)[0]} leads at ${d.whole(priceOf(have.top))}. Promos come from events, magazines and shops, so check before you trade one.` : 'Promos come from events, magazines and shops, so check before you trade one.'}
          action={mine ? 'Show every promo' : 'Show only mine'} onPress={() => { setMine(!mine); setQ(''); setLang('all'); setMore(false); }} />
        : <Lead icon="gift-outline" title="Got a promo? Check it before you trade it" sub="Promos come from events, magazines and shops, not booster packs. Two that look alike can be hundreds of dollars apart, so match yours by where it came from." />}
      {!ready ? <Loading rows={3} /> : null}
      {events.length ? <Panel title="Prize events" style={{ gap: 0 }}>
        {events.map(([e, isSoon], i) => <EventRow key={e.id} e={e} d={d} c={c} own={own} soon={isSoon} last={i === events.length - 1} />)}
      </Panel> : null}
      <View style={{ gap: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <T w="bold" size={18}>{mine ? 'Your promo cards' : 'All promo cards'}</T>
          <Info title="Where a promo came from">English promos are named by TCGplayer. Japanese promos say which event, magazine or product they came from, from Bandai’s own card list. Use “Any source” to see one source at a time.</Info>
        </View>
        <SearchBar value={q} onChangeText={t => { setQ(t); setMore(false); }} placeholder="Search promos by name or number" />
        {/* one row of three menus (was three rows of 17 chips) */}
        <ChipRow>
          <Select label="Language" value={lang} onChange={set(setLang)} options={[['all', 'EN + JP'], ['en', 'English'], ['jp', 'Japanese']]} />
          <Select label="Where it came from" value={from} onChange={v => { setQ(v); setMore(false); }} options={[['', 'Any source'], ...FROM.map(f => [f, f])]} />
          <Select label="Sort by" value={sort} onChange={set(setSort)} options={[['price', 'Highest price'], ['move', 'Rose most this week']]} />
        </ChipRow>
        <T mute size={12.5}>{`${promos.length.toLocaleString()} card${promos.length === 1 ? '' : 's'}${q.trim() ? ` matching “${q.trim()}”` : ''}`}</T>
      </View>
      <View style={{ marginHorizontal: -18 }}>{shown.map(x => <CardRow key={x.k} card={x} showSet />)}</View>
      {promos.length > shown.length ? <Pressable onPress={() => setMore(true)} style={{ alignItems: 'center', paddingVertical: 10 }}><T w="semi" style={{ color: c.accent }}>{more ? `Showing ${shown.length} of ${promos.length}: search to narrow` : `Show more (${Math.min(300, promos.length)})`}</T></Pressable> : null}
    </View>
  );
}

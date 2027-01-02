import { fromAud, symbolOf, toAud } from '../../src/currency';
import { saleSummary } from '../../src/printingSafety';
import { soldStatus } from '../../src/pricestatus';
import { bucketMarker } from '../../src/soldlazy';
import React, { useEffect, useRef, useState } from 'react';
import { Linking, Pressable, ScrollView, View, useWindowDimensions, Platform } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { pickPhoto } from '../../src/photo';
import { ZoomHost, openZoom } from '../../src/zoom';
import { clean, cols, jpSoldOk, jpWords, median, today, useData } from '../../src/data';
import { CARD, useTheme } from '../../src/theme';
import { flip, morph, useBackMorph } from '../../src/morph';
import { tiltDrag } from '../../src/fx';
import { ArtLight } from '../../src/light';
import { Button, CardArt, Chip, Choice, Confidence, Delta, Empty, Field, FitT, Section, Skel, Sparkline, Stat, T, ago as agoDay } from '../../src/ui';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ChipRow, Heading, TileRail, useBarTitle } from '../../src/screen';
import { useTiles } from '../../src/layout';
import { CardTile } from '../../src/tiles';
import { versionTag } from '../../src/find';
import { OfferPrices, SellCalc } from '../../src/money';
import { GradeCalc } from '../../src/grade';
import { PriceHistory, PriceMeaning } from '../../src/history';
import { BoxEV } from '../../src/ev';
import { toast } from '../../src/toast';
import { haptic } from '../../src/haptic';
import { usePref } from '../../src/prefs';
import { useKeys } from '../../src/keys';
import { banInfo, banText, deckStats, foundIn, shortLeader, useGame } from '../../src/game';
import { useMetaSheet } from '../../src/metasheets';
import { UpForTrade } from '../../src/upfortrade';
import { on, emit } from '../../src/bus';
import { BuyBox, ProNote } from '../../src/buy';
import { nameCard, usePageTitle } from '../../src/pagetitle';
import { cardHref, cardLink, setHref } from '../../src/link';
import { openBuy, usePlan, FREE_ALERTS } from '../../src/earn';
import { TcgCredit } from '../../src/credit';
import { FeaturedShop } from '../../src/sponsors';
import { useSold } from '../../src/soldlazy';
import { alertsBonus, usePoints } from '../../src/points';
import { CardSignals } from '../../src/signals';
import { MarketIntel } from '../../src/marketintel';
import { OneMatePrice, useOneMatePrice } from '../../src/onemateprice';
import { PRICE_LIVE, canLead, headline } from '../../src/ompview';
import { BetaTag, useTester } from '../../src/beta';
import { priceAge, priceDay } from '../../src/pricedate';
import { nameParts } from '../../src/insight';
import { farOff, newestSale, soldBands, soldFresh, soldNow } from '../../src/recent';
import { collectionEvidence } from '../../src/printingSafety';
import { priceOf } from '../../src/shown';
// Let long names wrap after the dots in "Monkey.D.Luffy" (an invisible break point) instead of mid-word
const breakable = s => s.replace(/\.(?=\S)/g, '.​');

export default function CardScreen() {
  const { k } = useLocalSearchParams();
  const d = useData(), c = useTheme();
  const { width } = useWindowDimensions();
  const wide = width >= 1000;
  const card = d.card(k);
  // a hand-added card the official lists have caught up with (src/extras.js): its page is the official card's
  const nowKey = card && card.gone && d.card(card.gone) ? card.gone : null;
  useEffect(() => { if (nowKey) router.replace({ pathname: '/card/[k]', params: { k: nowKey } }); }, [nowKey]);
  usePageTitle(k ? cardHref(k) : null, card ? nameCard(clean(card.n), card.num, card.mine ? null : d.money(priceOf(card))) : null);
  const [msg, setMsg] = useState('');
  const w = d.watchOf(k), sold = useSold(card, d.comps[k]);
  // a Japanese special version's sales from before 13 Dec 2026 mixed in other versions: not shown until looked up again
  const cp = sold && card && card.jp && card.en && jpWords(d.card(card.en)?.n) && (sold.v || 0) < 3 ? null : sold;
  // 1 Jan 2027 (src/ompview.js): where an English card has a OneMate price, that is the page's one main figure, and the
  // price panel, Market intelligence, the sold box and the tools below are its evidence. Testers only while PRICE_LIVE
  // is false: for everyone else ompOn is false, nothing is downloaded and the page is what it was.
  const tester = useTester(d.session), ompOn = (PRICE_LIVE || tester) && canLead(card);
  const named = !!usePlan(d.session).owner;      // which source each figure is: the owner only (src/ompview.js)
  const omp = useOneMatePrice(card, ompOn);
  const head = ompOn && omp.state === 'ready' ? headline(omp.e, { money: d.money, held: !!(d.withheld && d.withheld.has(card.k)), us: card.m, lowest: card.l, named }) : null;
  const headWait = ompOn && omp.state === 'loading';
  // the same price as the big one on the page
  const bar = useBarTitle(card ? [nameParts(clean(card.n))[0], card.m != null && !card.mine ? d.money(card.jp || card.x ? card.m : head ? head.usd : leadPrice(card, cp) ?? card.m) : null].filter(Boolean).join('  ·  ') : '', 90);
  const [q, setQ] = useState(w?.q || (card ? jpQuery(card, card.en ? d.card(card.en) : null) || `one piece ${card.num} ${clean(card.n).replace(/[\[\]()!]/g, ' ')}`.replace(/\s+/g, ' ').trim() : ''));
  const [lang, setLang] = useState(w ? w.lang || '' : card?.lang === 'JP' ? 'ja' : '');
  const [graded, setGraded] = useState(w ? (w.graded == null ? 'any' : String(w.graded)) : 'false');
  const [ebayOpen, setEbayOpen] = useState(false), [saleOpen, setSaleOpen] = useState(false);
  const [sale, setSale] = useState({ price: '', cur: d.cur === 'USD' ? 'USD' : 'AUD', date: today(), grade: 'Raw', link: '', note: '' });
  const kb = useRef({});
  useBackMorph(card?.k);
  const { game, meta } = useGame();
  const metaSheet = useMetaSheet();
  const call = name => () => kb.current[name] && kb.current[name]();
  useKeys([
    { keys: ['w'], label: 'Watch / unwatch', run: call('star') },
    { keys: ['a'], label: 'Add an English copy', run: call('addEN') },
    { keys: ['j'], label: 'Add a Japanese copy', run: call('addJP') },
    { keys: ['arrowright'], label: 'Next version of this card', run: call('next') },
    { keys: ['arrowleft'], label: 'Previous version', run: call('prev') },
    { keys: [']'], label: 'Next tool (Buying, Selling…)', run: () => emit('card-tool', 1) },
    { keys: ['['], label: 'Previous tool', run: () => emit('card-tool', -1) },
    { keys: ['t'], label: 'Open on TCGplayer', run: call('tcg') },
    { keys: ['e'], label: 'eBay AU sold listings', run: call('ebay') },
  ]);
  if (!card) return d.cat ? <Empty>Card not found.</Empty> : <CardSkel />;
  // English versions first, then Japanese, each most valuable first
  const numU = String(card.num || '').toUpperCase();
  const versions = [...(d.byNum.get(numU) || []), ...(d.jpByNum.get(numU) || [])].filter(x => x.k !== card.k)
    .sort((a, b) => (a.jp ? 1 : 0) - (b.jp ? 1 : 0) || (priceOf(b) ?? -1) - (priceOf(a) ?? -1));
  const enOf = card.jp && card.en ? d.card(card.en) : null;      // the English card this Japanese one is priced from
  const jpTwin = d.jpOf(card);                                    // the Japanese regular print of this English card
  const jpSame = d.jpMatch(card);                                 // the Japanese print of this exact version (alt arts too)
  // what leads the page (30 Dec 2026): recent eBay sales of this exact card when they're good evidence, else TCGplayer
  // the tools (buying, selling, grading, alerts) start from the figure the page leads with
  const lead = leadPrice(card, cp), ref = head ? { usd: head.usd, src: head.src, n: cp ? cp.count : null } : lead ? { usd: lead, src: 'recent eBay sales', n: cp.count } : d.refPrice(card), fav = d.favs.find(f => f.card === card.k);
  const star = () => run(async () => {
    if (fav) { const f = fav; await d.unFav(card.k); toast('Removed from watchlist', { action: { label: 'Undo', onPress: () => d.setFav(card.k, f).catch(e => toast(e.message)) } }); }
    else { await d.setFav(card.k, {}); haptic(); toast('Added to watchlist', { action: { label: 'Undo', onPress: () => d.unFav(card.k).catch(e => toast(e.message)) } }); }
  });

  const set = card.mine ? card.setName : d.cat?.byId[card.g]?.name || '';
  const sl = d.salesOf(card.k), raw = sl.filter(s => (s.grade || 'Raw') === 'Raw').map(s => d.toUsd(s.price, s.cur));
  const mine = d.owned.filter(o => o.card === card.k && o.status !== 'sold'), n = mine.reduce((a, o) => a + (Number(o.qty) || 1), 0);
  // Computer (14 Dec 2026): two columns. Left: the big picture and the price chart, staying in view as you scroll;
  // right: everything else. Phones keep the one column.
  const L = 340;
  const mv = d.move(card), artW = wide ? 320 : Math.round(Math.min(236, width * 0.5));      // phone (2 Jan 2027): the card stands in the middle of the page, lit by its own colours
  // Title size: long names get smaller, and the longest word ("Rocks.D.Xebec") must fit on one line
  // the version has its own line under the name, so the title doesn't repeat it (30 Dec 2026)
  const title = card.mine || card.jp || (card.x && card.t !== 'card') || card.t === 'sealed' ? clean(card.n) : nameParts(clean(card.n))[0], textW = wide ? Math.min(width - 228, 1180) - 36 - L - 40 : Math.min(width, 820) - 36;
  const longest = Math.max(...title.split(/[\s.]+/).map(w => w.length + 1));
  const tSize = Math.max(17, Math.min(title.length > 38 ? 20 : title.length > 24 ? 24 : wide ? 34 : 28, Math.floor(textW / (longest * 0.62))));
  const search = encodeURIComponent(`one piece ${card.num} ${clean(card.n).replace(/\[.*?\]/g, '')} ${card.lang === 'JP' ? 'japanese' : ''}`.replace(/\s+/g, ' ').trim());
  const run = async (f, ok) => { try { setMsg(''); await f(); if (ok) setMsg(ok); } catch (e) { setMsg(e.message || String(e)); } };
  const lab = d.whole;
  // a Japanese copy of an English card goes in as the Japanese card itself when the list has it
  const add = lang => router.push({ pathname: '/item/[id]', params: { id: 'new', card: lang === 'JP' && jpTwin ? jpTwin.k : card.k, ...(card.mine ? {} : { lang: card.jp ? 'JP' : lang }) } });
  const ring = [card, ...versions].sort((a, b) => (priceOf(b) ?? -1) - (priceOf(a) ?? -1));
  const step = by => { if (ring.length < 2) return; const i = ring.findIndex(x => x.k === card.k); const x = ring[(i + by + ring.length) % ring.length]; flip(card.k, x.k, () => router.replace({ pathname: '/card/[k]', params: { k: x.k } })); };
  kb.current = {
    star, addEN: () => add(card.jp ? 'JP' : 'EN'), addJP: () => add('JP'), next: () => step(1), prev: () => step(-1),
    tcg: () => !card.mine && !card.jp && openBuy(`https://www.tcgplayer.com/product/${card.k.slice(2)}`),
    ebay: () => openBuy(`https://www.ebay.com.au/sch/i.html?_nkw=${search}&LH_Sold=1&LH_Complete=1`, card.k),
  };

  const addPhoto = () => pickPhoto(uri => run(() => d.addPhoto({ card: card.k }, uri), 'Photo saved')), photoWord = d.photoOf(card.k) ? 'Change photo' : 'Add photo';
  const artBox = (
    <View style={{ gap: 8, width: artW }}>
      {/* tap the picture to see it full size (holding it does the same, src/zoom.jsx) */}
      <Pressable onPress={() => { if (Date.now() - tiltDrag.at > 400) openZoom({ k: card.k, photo: d.photoOf(card.k), num: card.num }); }} accessibilityRole="button" accessibilityLabel="See the picture full size"
        style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}>
        <CardArt k={card.k} photo={d.photoOf(card.k)} num={card.num} width={artW} big tilt hero />
      </Pressable>
      {wide ? <Chip onPress={addPhoto}>{photoWord}</Chip> : null}
    </View>
  );
  const chart = cw => (!card.mine && !card.jp && !card.x ? <PriceHistory card={card} width={cw} /> : null);
  // has play changed? only a move worth saying (3 points or more either way)
  const pr = [...((meta && meta.rising) || []), ...((meta && meta.falling) || [])].find(r => String(r.num).toUpperCase() === numU);
  const play = pr && Math.abs(pr.rate - pr.prev) >= 0.03 ? { up: pr.rate > pr.prev, now: Math.round(pr.rate * 100), was: Math.round(pr.prev * 100) } : null;

  return (<>
    <ScrollView scrollEventThrottle={32} onScroll={e => bar(e.nativeEvent.contentOffset.y)} contentContainerStyle={{ padding: 18, paddingTop: 8, paddingBottom: 60, maxWidth: wide ? 1180 : 820, width: '100%', alignSelf: 'center' }} keyboardShouldPersistTaps="handled">
      <View style={wide ? { flexDirection: 'row', gap: 40, alignItems: 'flex-start' } : null}>
      {wide ? <View style={[{ width: L, gap: 20 }, Platform.OS === 'web' ? { position: 'sticky', top: 20 } : null]}>
        <ArtLight k={card.k} photo={d.photoOf(card.k)} height={700} strength={0.75} name="card" reach="50%" style={{ left: -120, right: -120, top: -28 }} />
        <View style={{ alignItems: 'center', gap: 10 }}>{artBox}</View>
        {chart(L)}
      </View> : null}
      <View style={wide ? { flex: 1, minWidth: 0 } : null}>
      <View>
        {wide ? null : <View style={{ alignItems: 'center', paddingTop: 4, paddingBottom: 26 }}>
          <ArtLight k={card.k} photo={d.photoOf(card.k)} height={artW * 1.4 + 190} strength={0.9} name="card" style={{ left: -18, right: -18, top: -8 }} />
          {artBox}
          <Pressable onPress={addPhoto} accessibilityRole="button" accessibilityLabel={photoWord} hitSlop={6}
            style={({ pressed }) => ({ position: 'absolute', right: 0, bottom: 26, width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? c.raise : 'rgba(10,10,9,0.45)', borderWidth: 1, borderColor: 'rgba(255,250,240,0.14)' })}>
            <Ionicons name="camera-outline" size={19} color={c.ink} /></Pressable>
        </View>}
        <View style={{ gap: 6 }}>
          <T size={13} style={{ color: c.label }}>{[card.num, set, card.r, card.lang].filter(Boolean).join(' · ')}</T>
          <T serif size={tSize} style={{ lineHeight: Math.round(tSize * 1.16) }} accessibilityRole="header">{breakable(title)}</T>
          {card.jp && card.jn && card.jn !== title ? <T mute size={14}>{card.jn}</T> : null}
          <T size={13} w="semi" style={{ color: c.accent }}>{versionTag(d.cat, card, true)}</T>
          {card.jp && card.src ? <Pressable onPress={() => router.navigate({ pathname: '/market', params: { tab: 'promos', q: card.src.split(' · ')[0] } })}
            accessibilityRole="link" accessibilityLabel={`From ${card.src}. See every promo from it`} style={{ alignSelf: 'flex-start', gap: 1 }}>
            <T size={13}><T mute size={13}>From: </T>{card.src} <T size={13} style={{ color: c.accent }}>›</T></T>
            {card.srcJa ? <T mute size={11.5}>{card.srcJa}</T> : null}
          </Pressable> : null}
          {banInfo(game, card.num) ? <Pressable onPress={() => router.push({ pathname: '/meta', params: { part: 'bans' } })} style={{ alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, backgroundColor: 'rgba(255,91,91,0.12)' }}>
            <T size={12.5} w="semi" style={{ color: c.down }}>{banText(banInfo(game, card.num))} ›</T>
          </Pressable> : null}
          {(() => { const s = deckStats(meta), st = s.map.get(numU), f = foundIn(meta, numU);
            // 15 Dec 2026: "Found in Franky, Xebec decks ›" opens the sheet with every deck that runs the card
            if (f.leaders.length || f.asLeader) return (
              <Pressable onPress={() => (f.leaders.length ? metaSheet.card(numU, card.k) : metaSheet.leader(f.asLeader.id))} accessibilityRole="button" style={{ alignSelf: 'flex-start' }}>
                <T size={12.5} w="semi" style={{ color: c.up }}>{f.leaders.length
                  ? `Found in ${f.leaders.slice(0, 2).map(l => shortLeader(l.name)).join(', ')}${f.leaders.length > 2 ? ` +${f.leaders.length - 2}` : ''} decks${st && st.wins ? ` · ${st.wins} win${st.wins === 1 ? '' : 's'}` : ''} ›`
                  : 'Leader: see what its decks run ›'}</T>
              </Pressable>);
            return st ? (
            <Pressable onPress={() => router.navigate({ pathname: '/market', params: { tab: 'decks', card: numU } })} accessibilityRole="button" style={{ alignSelf: 'flex-start' }}>
              <T size={12.5} w="semi" style={{ color: c.up }}>{`In ${st.decks} of ${s.total} decklists${st.wins ? ` · ${st.wins} win${st.wins === 1 ? '' : 's'}` : ''} ›`}</T>
            </Pressable>) : null; })()}
          {n ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}><Ionicons name="checkmark-circle" size={14} color={c.mute} /><T size={13.5} w="medium">You own {n}</T></View> : null}
        </View>
      </View>
      {msg ? <T size={14} style={{ marginTop: 12, color: c.down }}>{msg}</T> : null}

      {/* the price is the biggest thing on the page, with the eBay sold figures straight under it (15 Dec 2026) */}
      {!card.mine && !card.jp && !card.x ? <PriceHero card={card} mv={mv} cp={cp} updated={d.cat?.meta?.updated} head={head} wait={headWait} /> : null}
      {/* 2 Jan 2027: what you can do about it comes straight after the price */}
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 18 }}>
        <Button lead="add" onPress={() => add(card.jp ? 'JP' : 'EN')} style={wide ? { minWidth: 220 } : { flex: 1 }}>{(n ? 'Add another' : 'Add to collection') + (wide ? '  · A' : '')}</Button>
        <Button ghost lead={fav ? 'star' : 'star-outline'} leadOn={!!fav} onPress={star} accessibilityLabel={fav ? 'On your watchlist' : 'Watch this card'}>{(fav ? 'Watching' : 'Watch') + (wide ? '  · W' : '')}</Button>
      </View>
      {!card.mine && !card.jp && !card.x ? <PriceMeaning card={card} cp={cp} own={n} play={play} us={lead != null || !!head} noGap={!!head || headWait} /> : null}

      {versions.length ? <View style={{ marginTop: 28, gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}><T w="semi" size={20} accessibilityRole="header" accessibilityLabel={`Other versions of ${card.num} (${versions.length})`}>Other versions</T><T mute size={13}>{versions.length}{wide ? '  ·  ← → to flip through' : ''}</T></View>
        <ChipRow>
          {versions.map(x => (
            <Pressable key={x.k} accessibilityRole="button" {...cardLink(x.k, e => morph(e, () => router.replace({ pathname: '/card/[k]', params: { k: x.k } }), true))}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 8, paddingRight: 16, borderRadius: 12, backgroundColor: pressed ? c.fillHi : c.fill, maxWidth: 260 })}>
              <CardArt k={x.k} photo={d.photoOf(x.k)} num={x.num} width={40} />
              <View style={{ flexShrink: 1 }}>
                <T size={14} w="medium" numberOfLines={1}>{versionTag(d.cat, x)}</T>
                <T size={12} mute>{x.mine ? 'Your card' : d.money(priceOf(x)) + (x.jp && x.ms === 'en' ? ' guide' : '')}</T>
              </View>
            </Pressable>
          ))}
        </ChipRow>
      </View> : null}

      {card.jp ? <JpPrices card={card} enOf={enOf} cp={cp} /> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: card.jp ? 10 : 18 }}>
        {!card.mine && !card.jp && !card.x && jpSame ? <JpStat jp={jpSame} /> : null}
        {card.x ? <Stat label="Recent eBay sales" value={d.money(card.m)} /> : null}
        {card.x ? <Stat label="Sales (90 days)" value={card.n90 != null ? String(card.n90) : '–'} /> : null}
        {raw.length || card.mine ? <Stat label="Your logged sales, raw median" value={raw.length ? d.money(median(raw)) : '–'} /> : null}
      </View>
      {!card.mine && !card.jp && !card.x && d.cat ? <TcgCredit k={card.k} style={{ marginTop: 8 }} extra={`updated ${priceAge(d.cat.meta.updated)} · ${d.rateLine}`} /> : null}
      <BuyBox card={card} search={search} />
      <FeaturedShop place="card" style={{ marginTop: 12 }} />
      <UpForTrade card={card} versions={versions} />
      <LastSold key={card.k} card={card} cp={cp} w={w} search={search} head={head}
        onTrack={() => run(() => d.setTrack(card.k, { q: (w?.q || q).trim(), lang: w ? w.lang || null : lang || null, graded: w ? w.graded ?? null : graded === 'any' ? null : graded === 'true' }))} />
      {wide ? null : chart(Math.min(width, 820) - 40)}
      {/* 20 Dec 2026: value, confidence, activity and a buying guide from completed sales of this exact printing */}
      <OneMatePrice card={card} state={ompOn ? omp : null} />
      <MarketIntel card={card} lead={!!head || headWait} head={head} />
      {!card.mine && !card.x ? <CardSignals card={card} /> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 18, marginTop: 12 }}>
        {enOf ? <T style={{ color: c.link }} {...cardLink(enOf.k)}>English version</T> : null}
        {jpSame ? <T style={{ color: c.link }} {...cardLink(jpSame.k)}>Japanese version</T> : null}
      </View>

      <Tools card={card} ref_={ref} fav={fav} run={run} />

      <Section title="My collection">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {mine.map(o => <Chip key={o.id} onPress={() => router.push({ pathname: '/item/[id]', params: { id: o.id } })}>{(o.group || 'Other') + ' ×' + (o.qty || 1) + ' · ' + (o.lang || 'EN')}</Chip>)}
          {card.mine || card.jp || card.x      /* a hand-added card is one language's card: the other language has its own */
            ? <Chip on onPress={() => router.push({ pathname: '/item/[id]', params: { id: 'new', card: card.k, ...(card.jp ? { lang: 'JP' } : card.x ? { lang: card.lang } : {}) } })}>{(n ? 'Add more' : 'Add to my collection') + (card.jp && wide ? '  · A' : '')}</Chip>
            : [['EN', 'English'], ['JP', 'Japanese']].map(([v, l]) => (
              <Chip key={v} on onPress={() => router.push({ pathname: '/item/[id]', params: { id: 'new', card: card.k, lang: v } })}>{`Add ${l} copy${wide ? (v === 'EN' ? '  · A' : '  · J') : ''}`}</Chip>))}
        </View>
      </Section>

      {!w && !ebayOpen ? <FoldRow icon="pricetags-outline" label="Track eBay sold prices" sub="Fetched each morning, then every few days" onPress={() => setEbayOpen(true)} /> : null}
      {w || ebayOpen ? <Section title="eBay sold prices: search settings">
        {!w ? <T mute size={14}>Track this card and its eBay sold prices are fetched in the morning, then refreshed every few days. Cards people own, and every card worth about A$30 or more, are looked up automatically too ({d.watch.length} tracked now).</T>
          : !cp || cp.q !== w.q ? <T mute size={14}>Tracking. Prices arrive with the next morning update.</T>
          : cp.none || cp.median == null ? <T mute size={14}>No eBay sales matched this search in the last 90 days (checked {String(cp.at).slice(0, 10)}). Try fewer words.</T>
          : <>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                <Stat label="Median, last 90 days" value={d.money(cp.median)} />
                <Stat label="Middle half of sales" value={`${d.money(cp.p25)} – ${d.money(cp.p75)}`} />
                <Stat label="Sales found" value={String(cp.count)} />
              </View>
              <T mute size={12.5}>Checked {String(cp.at).slice(0, 10)} · newest sale {cp.newest} · converted from US$</T>
            </>}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
          <Field label="eBay search used" value={q} onChangeText={setQ} autoCapitalize="none" style={{ flexBasis: '100%' }} />
          <Choice label="Language" value={lang} onChange={setLang} options={[['', 'Any'], ['ja', 'Japanese only']]} />
          <Choice label="Condition" value={graded} onChange={setGraded} options={[['false', 'Raw only'], ['true', 'Graded only'], ['any', 'Any']]} />
        </View>
        <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
          <Button onPress={() => run(() => d.setTrack(card.k, { q: q.trim(), lang: lang || null, graded: graded === 'any' ? null : graded === 'true' }), w ? 'Search saved' : 'Tracking this card')}>{w ? 'Save search' : 'Track eBay sold prices'}</Button>
          {w ? <Button ghost onPress={() => run(async () => { const was = w; await d.untrack(card.k); toast('Stopped tracking', { action: { label: 'Undo', onPress: () => d.setTrack(card.k, was).catch(e => toast(e.message)) } }); })}>Stop tracking</Button> : null}
        </View>
      </Section> : null}

      {!sl.length && !saleOpen ? <FoldRow icon="receipt-outline" label="Log a sale" sub="What one actually sold for, to sharpen its value" onPress={() => setSaleOpen(true)} /> : null}
      {sl.length || saleOpen ? <Section title="Sales you logged">
        {!sl.length ? <T mute size={14}>None yet. Check the sold listings above and add what it actually sold for.</T> : sl.map(s => (
          <View key={s.id} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, alignItems: 'center', paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: c.line }}>
            <T serif size={16}>{(s.cur === 'USD' ? 'US$' : 'A$') + Number(s.price).toFixed(2)}</T>
            <T size={13.5}>{s.grade || 'Raw'}</T><T mute size={13}>{String(s.date)}</T>
            {s.link ? <T size={13} style={{ color: c.link }} onPress={() => Linking.openURL(s.link)}>listing</T> : null}
            <View style={{ flex: 1 }} />
            <T mute size={13} onPress={() => run(async () => { await d.removeSale(s.id); const { id, ...rest } = s; toast('Sale deleted', { action: { label: 'Undo', onPress: () => d.addSale(rest).catch(e => toast(e.message)) } }); })}>Delete</T>
          </View>
        ))}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          <Field label="Sold for" value={sale.price} onChangeText={v => setSale({ ...sale, price: v })} keyboardType="decimal-pad" />
          <Field label="Date (YYYY-MM-DD)" value={sale.date} onChangeText={v => setSale({ ...sale, date: v })} />
          <Choice label="Currency" value={sale.cur} onChange={v => setSale({ ...sale, cur: v })} options={['AUD', 'USD']} />
          <Choice label="Condition" value={sale.grade} onChange={v => setSale({ ...sale, grade: v })} options={['Raw', 'PSA 10', 'PSA 9', 'Other graded']} />
          <Field label="Listing link (optional)" value={sale.link} onChangeText={v => setSale({ ...sale, link: v })} autoCapitalize="none" keyboardType="url" style={{ flexBasis: '100%' }} />
        </View>
        <Button onPress={() => run(async () => {
          const p = Number(sale.price); if (!(p > 0)) throw new Error('Enter the price it sold for');
          const row = await d.addSale({ card: card.k, price: p, cur: sale.cur, date: sale.date || today(), grade: sale.grade, link: sale.link.trim() || null, note: sale.note || null });
          setSale({ ...sale, price: '', link: '' });
          toast('Sale added', { action: { label: 'Undo', onPress: () => d.removeSale(row.id).catch(e => toast(e.message)) } });
        })}>Add sale</Button>
      </Section> : null}

      {card.mine ? <Section title="This card">
        {card.note ? <T size={14}>{card.note}</T> : null}
        <Button ghost onPress={() => run(async () => {
          const was = { id: card.id, lang: card.lang, num: card.num, name: card.n, set: card.setName, rar: card.r, note: card.note };
          await d.removeCard(card.id); router.back();
          toast(`Deleted ${was.name}`, { action: { label: 'Undo', onPress: () => d.addCard(was).catch(e => toast(e.message)) } });
        })}>Delete this card</Button>
      </Section> : null}
      {/* the set's most valuable other cards, to keep browsing: last, so this card's own tools come first */}
      {!card.mine && !card.jp && !card.x ? <MoreFromSet card={card} /> : null}
      </View>
      </View>
      {metaSheet.node}
    </ScrollView>
    {/* iPhone app: this page is a sheet, so the big picture has to open from inside it (see src/zoom.jsx) */}
    {Platform.OS !== 'web' ? <ZoomHost render={(z, w) => <CardArt {...z} width={w} big noZoom tilt="drag" />} /> : null}
  </>
  );
}

const ago = day => {
  if (!day) return '';
  const n = Math.round((Date.now() - new Date(day + 'T12:00:00').getTime()) / 864e5);
  return n <= 0 ? 'today' : n === 1 ? 'yesterday' : n < 31 ? `${n} days ago` : new Date(day + 'T12:00:00').toLocaleDateString('en-AU', { day: 'numeric', month: 'short', ...(n > 300 ? { year: 'numeric' } : {}) });
};

// Most recent eBay sales for this card, right under the TCGplayer price. The button is always there:
// get / refresh / queued / sign in. A refresh moves the card to the front of the next morning's lookups.
// head: the page leads with the OneMate price, so this box is evidence for it: its own "now" figure is named as this
// lookup's, and the good / fair / high lines are set around the figure on top.
function LastSold({ card, cp, w, search, onTrack, head }) {
  const d = useData(), c = useTheme();
  const [asked, setAsked] = useState(false), [allSales, setAllSales] = useState(false);
  const has = cp && !cp.none && cp.sales && cp.sales.length;
  const summary = saleSummary(cp);
  // queued = asked for since the last lookup (or a new search not looked up yet)
  const queued = asked || (w && (!cp || cp.q !== w.q || (w.updated_at && cp.at && new Date(w.updated_at) > new Date(cp.at))));
  // 20 Dec 2026 (src/pricestatus.js): why there is no price, in its own words, and a refresh button only when a new
  // lookup could change the answer. marker: this card's price is on hold (printing_identity.py), from the main file,
  // its set's file, or (older) a lookup made before the card's own title check.
  const marker = (d.held && d.held[card.k]) || bucketMarker(card.k) || (!cp && d.withheld && d.withheld.has(card.k) ? { held: 'twins' } : null);
  const st = summary ? null : soldStatus(cp, marker);
  const priced = has && (!st || st.code !== 'few');
  const label = !d.session ? 'Sign in to get eBay sold prices'
    : queued ? 'Queued for the next morning update'
    : has || summary || (cp && cp.none) ? 'Refresh eBay sold prices' : 'Get eBay sold prices';
  const press = async () => {
    if (!d.session) { router.push('/account'); return; }
    if (queued) return;
    await onTrack(); setAsked(true);
  };
  return (
    <View style={{ marginTop: 16, ...CARD, padding: 16, gap: 10 }}>
      <View style={{ gap: 2 }}>
        <T w="semi" size={20} accessibilityRole="header">Last sold on eBay</T>
        {priced && cp.median != null ? <T mute size={12.5} testID="sold-line">{head ? 'The latest lookup: about ' : 'About '}{d.money(soldNow(cp))}{head ? ' lately' : ' now'}, {d.money(cp.median)} over 90 days · checked {agoDay(String(cp.at).slice(0, 10))}</T> : null}
        {priced && cp.median != null ? <View style={{ marginTop: 4 }}><Confidence n={cp.count} /></View> : null}
        {has && cp.xp ? <T mute size={12} testID="sold-proven">Each of these sales was matched to this artwork by its photo.</T> : null}
      </View>
      {summary ? <View style={{ gap: 4 }} testID="sold-summary">
        <T w="bold" size={17}>{d.money(cp.median)} median · {cp.count} sales</T>
        <T mute size={13}>Summary from the Deals board, checked {String(cp.at).slice(0, 10)}. Individual sale links are unavailable.</T>
      </View> : null}
      {st ? <View style={{ gap: 3 }} testID={`sold-status-${st.code}`}>
        <T w="semi" size={14}>{st.title}</T>
        <T mute size={13.5}>{st.body}</T>
      </View> : null}
      {priced ? <PriceGuide cp={cp} money={d.money} head={head} /> : null}
      {has && !card.jp && cp.median != null && card.m != null && card.m >= 3 && (cp.median < card.m / 4 || cp.median > card.m * 4)
        ? <T size={13} style={{ color: c.down }}>Very different from TCGplayer ({d.money(card.m)}): the eBay search may be catching another version of this card. Adjust it under "eBay sold prices: search settings" below.</T> : null}
      {has ? <>
        {cp.sales.slice(0, allSales ? 5 : 3).map((x, i) => (
          <Pressable key={i} onPress={() => x.url && openBuy(x.url, card.k)} accessibilityRole="link"
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, opacity: pressed ? 0.6 : 1 })}>
            <T w="bold" size={16} style={{ width: 96 }}>{d.money(x.price)}</T>
            <View style={{ flex: 1 }}>
              <T size={13} numberOfLines={1}>{x.title || clean(card.n)}</T>
              <T mute size={12}>{[ago(x.sold), x.grade, x.offer && 'best offer'].filter(Boolean).join(' · ')}</T>
            </View>
          </Pressable>
        ))}
        {cp.sales.length > 3 ? <Pressable onPress={() => setAllSales(!allSales)} accessibilityRole="button" hitSlop={8} style={{ alignSelf: 'flex-start', minHeight: 28, justifyContent: 'center' }}><T size={13} w="semi">{allSales ? 'Show fewer' : `Show ${Math.min(5, cp.sales.length)} sales`}</T></Pressable> : null}
      </> : null}
      {!st || st.refresh || queued || !d.session ? <Button onPress={press} ghost disabled={queued && !!d.session} icon={queued ? 'time-outline' : has ? 'refresh' : 'pricetags-outline'} testID="sold-refresh">{label}</Button> : null}
      {queued && d.session ? <T mute size={12}>Looked up each morning (about 9am); cards you asked for go first.</T> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
        <T size={13.5} w="semi" style={{ color: c.link }} onPress={() => openBuy(`https://www.ebay.com.au/sch/i.html?_nkw=${search}&LH_Sold=1&LH_Complete=1`, card.k)}>See sold on eBay AU now</T>
        <T size={13.5} w="semi" style={{ color: c.link }} onPress={() => openBuy(`https://www.ebay.com/sch/i.html?_nkw=${search}&LH_Sold=1&LH_Complete=1`, card.k)}>eBay US</T>
      </View>
    </View>
  );
}

// Price guide (15 Dec 2026): what the card's own recent raw sales say a good, fair and high price is, and which way
// they're heading. Needs 5+ raw sales; the trend needs 3+ in the last 30 days and 3+ before that.
const midOf = a => { const v = [...a].sort((x, y) => x - y), m = v.length >> 1; return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2; };
const quart = (a, q) => { const v = [...a].sort((x, y) => x - y), i = (v.length - 1) * q, lo = Math.floor(i); return v[lo] + (v[Math.min(v.length - 1, lo + 1)] - v[lo]) * (i - lo); };
// at: the page's main figure (US$) when that is a OneMate price built on sales: the spread is placed around it
function priceGuide(cp, now = Date.now(), at = null) {
  const raw = (cp.sales || []).filter(x => x.price != null && (!x.grade || x.grade === 'Raw'));
  // 30 Dec 2026 (src/recent.js): the 90-day spread, placed around what it sells for now. No line at all when the newest
  // sale is over 30 days old
  if (!soldFresh(cp, now)) return null;
  const b0 = soldBands(cp), k = b0 && at > 0 && at / b0.now <= 2.5 && at / b0.now >= 0.4 ? at / b0.now : null;
  const b = k ? { lo: Math.round(b0.lo * k * 100) / 100, hi: Math.round(b0.hi * k * 100) / 100, at: true } : b0;
  if (b) {
    const age0 = x => (now - Date.parse(String(x.sold) + 'T12:00:00')) / 864e5;
    const r = raw.filter(x => age0(x) <= 30).map(x => x.price), o = raw.filter(x => age0(x) > 30).map(x => x.price);
    return { n: cp.count, lo: b.lo, hi: b.hi, at: !!b.at, trend: r.length >= 3 && o.length >= 3 ? (midOf(r) - midOf(o)) / midOf(o) * 100 : null, recent: r.length };
  }
  if (raw.length < 5) return null;
  const prices = raw.map(x => x.price);
  const age = x => (now - Date.parse(String(x.sold) + 'T12:00:00')) / 864e5;
  const recent = raw.filter(x => age(x) <= 30).map(x => x.price), older = raw.filter(x => age(x) > 30).map(x => x.price);
  const trend = recent.length >= 3 && older.length >= 3 ? (midOf(recent) - midOf(older)) / midOf(older) * 100 : null;
  return { n: raw.length, lo: quart(prices, 0.25), hi: quart(prices, 0.75), trend, recent: recent.length };
}
function PriceGuide({ cp, money, head }) {
  const c = useTheme();
  // 2 Jan 2027: no "Good buy under" line against a figure we rate low ourselves
  if (head && !head.firm) return <T mute size={12} testID="guide-off">No “good buy” line for this card: its sales are too few or too far apart to draw one.</T>;
  const g = priceGuide(cp, Date.now(), head && !head.estimate ? head.usd : null);
  if (!g || !(g.hi > g.lo)) return null;
  const Cell = ({ label, value, tone, first }) => (
    <View style={{ flex: 1, paddingVertical: 9, paddingLeft: first ? 0 : 12, borderLeftWidth: first ? 0 : 1, borderLeftColor: c.line }}>
      <T mute size={11.5}>{label}</T><T w="semi" size={14} style={{ marginTop: 2, color: tone || c.ink }}>{value}</T>
    </View>);
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', borderTopWidth: 1, borderBottomWidth: 1, borderColor: c.line }}>
        <Cell first label="Good buy" value={`under ${money(g.lo)}`} tone={c.up} />
        <Cell label="Fair" value={`${money(g.lo)}–${money(g.hi)}`} />
        <Cell label="High" value={`over ${money(g.hi)}`} tone={c.gold} />
      </View>
      <T mute size={12}>{`From ${g.n} sales in 90 days, set around ${g.at ? 'the OneMate price' : 'what it sells for now'}.`}{g.trend != null ? <T size={12} style={{ color: Math.abs(g.trend) < 3 ? c.mute : g.trend > 0 ? c.up : c.down }}>
        {Math.abs(g.trend) < 3 ? ' Steady over the last 30 days.' : ` Last 30 days: ${g.trend > 0 ? 'up' : 'down'} ${Math.abs(g.trend).toFixed(0)}% vs the 60 days before (${g.recent} sales).`}</T> : null}</T>
    </View>
  );
}

// Price alert for this card: tell me when it drops below / rises above an A$ price
function canWatchDeal(card) {
  return !card.x && !card.mine && card.t === 'card' && /^(?:t:\d+|j:.+)$/.test(card.k) &&
    /^(?:(?:OP|EB|ST|PRB)\d{2}|P)-\d{3}$/.test(card.num || '');
}

function AlertBox({ card, fav, refA, src, run }) {
  const pts = usePoints();
  const d = useData(), c = useTheme();
  const [below, setBelow] = useState(fromAud(fav?.below, d.fx, d.rate));
  const [above, setAbove] = useState(fromAud(fav?.above, d.fx, d.rate));
  const [deal, setDeal] = useState(fav?.deal_below != null ? String(fav.deal_below) : '');
  const [nm, setNm] = useState(!!fav?.deal_nm);
  const budget = deal.trim().replace(',', '.');
  const invalid = budget !== '' && (!/^\d{1,7}(?:\.\d{1,2})?$/.test(budget) || Number(budget) <= 0);
  // typed in the currency shown, kept in A$ (src/currency.js)
  const sym = symbolOf(d.cur), num = (v, was) => toAud(v, was, d.fx, d.rate), near = m => ((refA * m * d.rate) / d.fx).toFixed(0);
  const has = fav && (fav.below != null || fav.above != null || fav.deal_below != null);
  // with Pro switched on: deal alerts are Pro, and free accounts keep up to FREE_ALERTS price alerts
  const plan = usePlan(d.session), free = plan.live && !plan.pro;
  const eligible = canWatchDeal(card);
  const dealOk = eligible && cols.deal && cols.dealNm && !d.favLocal && !!d.session && !free;
  const others = d.favs.filter(f => f.card !== card.k && (f.below != null || f.above != null)).length;
  const limit = FREE_ALERTS + alertsBonus(pts.unlocks, pts.alertsExtra);      // +5 from the points shop (12 Dec 2026)
  const full = free && others >= limit && !(fav && (fav.below != null || fav.above != null));
  return (
    <Section title="Price alert" right={<Ionicons name={has ? 'notifications' : 'notifications-outline'} size={18} color={has ? c.accent : c.mute} />}>
      {refA != null ? <><T mute size={13.5}>Now {d.aud(refA)} ({src}). When it passes your price, it shows at the top of Home and in your watchlist.</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        <Field label={`Tell me if it drops to (${sym})`} value={below} onChangeText={setBelow} keyboardType="decimal-pad" placeholder={near(0.85)} />
        <Field label={`Or rises to (${sym})`} value={above} onChangeText={setAbove} keyboardType="decimal-pad" placeholder={near(1.2)} />
      </View>
      {d.cur !== 'AUD' ? <T mute size={12}>Your alert is saved in A$, so it can move a little with the exchange rate. Notifications show A$.</T> : null}</> : null}
      {dealOk ? <>
        <T w="bold">{card.num} · {card.jp ? 'Japanese' : 'English'} · {clean(card.n)}</T>
        <Field label="Maximum including quoted postage (A$)" value={deal} onChangeText={setDeal} keyboardType="decimal-pad" placeholder="e.g. 45.50" />
        {invalid ? <T mute size={12}>Enter a positive amount with up to two decimal places, or leave blank to clear.</T> : null}
        <Choice label="Raw single condition" value={nm} onChange={setNm} options={[[false, 'No stated damage'], [true, 'Near mint stated']]} />
        <T mute size={12}>Checks eBay AU about every two hours. Requires a unique photo match and stated language. Near mint requires NM or near mint in the title. Check the seller’s photos and final delivery charge.</T>
      </> : null}
      {full ? <ProNote>{`You have ${others === 1 ? "a price alert" : `${others} price alerts`} on other cards, the free limit. Pro has unlimited alerts${limit === FREE_ALERTS ? ', or unlock +5 in the points shop' : ''}.`}</ProNote> : null}
      {eligible && free ? <ProNote>eBay deal alerts: get told when someone lists this card under your price.</ProNote> : null}
      {eligible && !free && !dealOk ? <T mute size={12}>Deal alerts need a signed-in account with online watchlist support.</T> : null}
      {!eligible ? <T mute size={12}>Deal alerts support numbered English and Japanese singles only.</T> : null}
      <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
        <Button disabled={(dealOk && invalid) || (refA == null && (!dealOk || !budget)) || (full && (num(below) != null || num(above) != null))} onPress={() => run(async () => { await d.setFav(card.k, { below: full ? null : num(below, fav?.below), above: full ? null : num(above, fav?.above), ...(dealOk ? { deal_below: budget ? Number(budget) : null, deal_nm: !!budget && nm } : {}) }); haptic('success'); toast('Alert saved'); })}>{has ? 'Update alert' : 'Set alert'}</Button>
        {has ? <Button ghost onPress={() => run(async () => {
          const was = { below: fav.below ?? null, above: fav.above ?? null, ...(cols.deal ? { deal_below: fav.deal_below ?? null, deal_nm: !!fav.deal_nm } : {}) };
          await d.setFav(card.k, { below: null, above: null, ...(cols.deal ? { deal_below: null, deal_nm: false } : {}) }); setBelow(''); setAbove(''); setDeal(''); setNm(false);
          toast('Alert removed', { action: { label: 'Undo', onPress: () => d.setFav(card.k, was).then(() => { setBelow(fromAud(was.below, d.fx, d.rate)); setAbove(fromAud(was.above, d.fx, d.rate)); setNm(!!was.deal_nm); setDeal(was.deal_below == null ? '' : String(was.deal_below)); }, e => toast(e.message)) } });
        })}>Remove alert</Button> : null}
      </View>
      {d.favLocal ? <T mute size={12}>Saved on this device only for now.</T> : null}
    </Section>
  );
}

// Buying / selling / grading / opening / alert tools: one at a time so the page stays short
function Tools({ card, ref_: ref, fav, run }) {
  const d = useData(), c = useTheme();
  const box = card.t === 'sealed' && /booster box$/i.test(clean(card.n));
  const list = ref.usd == null ? (canWatchDeal(card) ? [['alert', 'Price alert']] : []) : [['buy', 'Buying'], ['sell', 'Selling'], ...(box ? [['open', 'Open or keep']] : []), ...(card.t === 'card' ? [['grade', 'Grading']] : []), ['alert', 'Price alert']];
  const [tool, setTool] = usePref('cardTool', 'buy');
  const wideT = useWindowDimensions().width >= 1000;
  const t = ref.usd == null ? 'alert' : list.some(([k]) => k === tool) ? tool : box ? 'open' : 'buy';
  const tRef = useRef(null); tRef.current = { list, t };
  useEffect(() => on('card-tool', by => { const { list: l, t: cur } = tRef.current; if (!l.length) return; const i = l.findIndex(([k]) => k === cur); setTool(l[(i + by + l.length) % l.length][0]); }), []);
  if (!list.length) return null;
  const a = ref.usd == null ? null : ref.usd * d.fx;
  return (
    <View style={{ marginTop: 16, gap: 10 }}>
      <ChipRow>{list.map(([k, l]) => <Chip key={k} on={t === k} onPress={() => setTool(k)}>{l}</Chip>)}</ChipRow>
      {wideT ? <T mute size={12}>[ and ] switch tools</T> : null}
      {t === 'buy' ? <OfferPrices a={a} src={ref.src} />
        : t === 'sell' ? <SellCalc value={a} paid={null} title="If you sold one" />
        : t === 'open' ? <BoxEV setId={card.g} />
        : t === 'grade' ? <GradeCalc card={card} raw={a} />
        : <AlertBox key={JSON.stringify([d.cur, card.k, fav?.below, fav?.above, fav?.deal_below, fav?.deal_nm])} card={card} fav={fav} refA={a} src={ref.src} run={run} />}
    </View>
  );
}

// eBay search for a Japanese card: number, English name, "japanese", and its version words (manga, sp gold, super,
// parallel) from the matching English printing; "parallel" for a parallel with no English match
function jpQuery(card, enOf) {
  if (!card.jp) return '';
  const name = clean(card.n).replace(/[\[\]()!]/g, ' ');
  const words = jpWords(enOf && enOf.n) || (/parallel/i.test(card.ver || '') ? 'parallel' : '');
  return `one piece ${card.num} ${name} japanese${words ? ' ' + words : ''}`.replace(/\s+/g, ' ').trim();
}

// Japanese card prices (13 Dec 2026): Cardmarket's 30-day average for Japanese copies of this version first, then
// eBay sold (Japanese listings of this exact version); the English price is a guide for the plain card only
// (special versions sell for a fraction of the English price in Japanese)
const eur = v => (v == null ? '–' : '€' + (v >= 1000 ? Math.round(v).toLocaleString('en-AU') : Number(v).toFixed(2)));
function JpPrices({ card, enOf, cp }) {
  const d = useData(), c = useTheme();
  const special = !!jpWords(enOf && enOf.n) || /^parallel/i.test(card.ver || '');
  const has = jpSoldOk(cp, enOf && enOf.n);
  const cm = card.ms === 'cm' ? card.cm : null;
  const why = card.eg === 2 ? 'matched by price order, so it may be the other version' : card.eg === 1 ? 'the matching English version' : 'the same card in English';
  // 20 Dec 2026: the same reason the "Last sold on eBay" panel gives (src/pricestatus.js), in one line here
  const marker = (d.held && d.held[card.k]) || bucketMarker(card.k);
  const st = has ? null : soldStatus(cp, marker);
  return (
    <View style={{ marginTop: 18, ...CARD, padding: 16, gap: 10 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        <Stat label="Cardmarket, Japanese" value={cm ? d.money(card.m) : '–'} />
        <Stat label="eBay sold, Japanese" value={has ? d.money(soldNow(cp)) : '–'} />
        <Stat label={special ? 'English version (not used)' : 'English price (guide)'} value={enOf && enOf.m != null ? d.money(enOf.m) : '–'} />
      </View>
      {cm ? <T mute size={12.5}>
        {`${cm.avg30 != null ? `30-day average sale of Japanese copies on Cardmarket: ${eur(cm.avg30)}` : `Cardmarket trend price for Japanese copies: ${eur(cm.trend)}`}`
          + `${cm.avg30 != null && cm.trend != null ? `, trend ${eur(cm.trend)}` : ''}${cm.low != null ? `, cheapest listing ${eur(cm.low)}` : ''}. Sales in Europe; euros converted daily. `}
        <T size={12.5} style={{ color: c.link }} onPress={() => openBuy(`https://www.cardmarket.com/en/OnePiece/Products/Search?searchString=${encodeURIComponent(card.num)}`)}>See it on Cardmarket</T></T>
        : <T mute size={12.5}>Not on Cardmarket’s Japanese price guide (promos, reprints and a few cards aren’t matched yet).</T>}
      <T mute size={12.5}>{has
        ? `eBay: recent sales of this exact Japanese version, ${cp.count} in the last 90 days${!cm && cp.count < 3 ? (special ? ' (under 3 sales, so no price is set yet)' : ' (under 3 sales, so the English price is used for value)') : ''}.`
        : st && st.code !== 'none' ? `eBay: ${st.title.charAt(0).toLowerCase() + st.title.slice(1)}. ${st.code === 'pending' ? 'Its sales are on hold until each one is matched to this exact printing; see “Last sold on eBay” below.' : 'See “Last sold on eBay” below.'}`
        : special ? 'eBay: no Japanese sales of this exact version yet. It’s looked up again over the next few days.'
          : 'eBay: no Japanese sold price yet. Tap “Get eBay sold prices” below and it’s looked up in the morning.'}</T>
      {enOf ? <T mute size={12.5} onPress={() => router.push({ pathname: '/card/[k]', params: { k: enOf.k } })}>
        {special ? `English version: ${clean(enOf.n)} (${why}). Japanese copies of special versions usually sell for far less, so its price isn’t used. `
          : `English guide: ${clean(enOf.n)} (${why})${cm || has ? ', for comparison' : '. Japanese copies often sell for less'}. `}<T size={12.5} style={{ color: c.link }}>Open it</T></T>
        : <T mute size={12.5}>No English version to use as a guide.</T>}
      <T mute size={11.5}>{cm ? 'Prices from Cardmarket’s daily price guide. ' : ''}Picture and card list from Bandai’s official Japanese card list.</T>
    </View>
  );
}

// On an English card: the same version's Japanese price beside the English ones; tapping it opens the Japanese card
// (13 Dec 2026). Only a real Japanese price is shown (Cardmarket, or eBay sales of Japanese copies), never the
// English price that a Japanese card borrows as a guide.
function JpStat({ jp }) {
  const d = useData(), c = useTheme();
  const priced = jp.m != null && (jp.ms === 'cm' || jp.ms === 'ebay');
  const src = jp.ms === 'cm' ? 'Cardmarket' : jp.ms === 'ebay' ? 'eBay sold' : 'No price yet';
  const open = () => router.push({ pathname: '/card/[k]', params: { k: jp.k } });
  return (
    <Pressable onPress={open} accessibilityRole="link"
      accessibilityLabel={`Japanese price: ${priced ? d.money(jp.m) + ', from ' + src : 'none yet'}. Opens the Japanese card`}
      style={({ pressed }) => ({ flexGrow: 1, flexBasis: 100, borderRadius: 12, padding: 14, backgroundColor: pressed ? c.fillHi : c.fill })}>
      <T size={12} mute>Japanese price</T>
      <FitT w="medium" size={20} style={{ marginTop: 3, color: c.link }}>{priced ? d.money(jp.m) : '–'}</FitT>
      <T size={11.5} mute numberOfLines={1}>{src} · <T size={11.5} style={{ color: c.link }}>Open the Japanese card ›</T></T>
    </Pressable>
  );
}

// Other cards from the same set, most valuable first; See all opens the set
function MoreFromSet({ card }) {
  const d = useData(), t = useTiles(820, 120);
  const list = React.useMemo(() => (d.cat?.list || []).filter(x => x.g === card.g && x.k !== card.k && x.t === 'card' && x.m != null && x.num !== card.num)
    .sort((a, b) => b.m - a.m).slice(0, t.wide ? Math.max(t.cols, 1) : 12), [d.cat, card.k, t.cols]);
  if (!list.length) return null;
  const name = d.cat?.byId[card.g]?.name || 'this set';
  return <View style={{ marginTop: 22 }}>
    <Heading {...(d.cat?.byId[card.g] ? { href: setHref(d.cat.byId[card.g]) } : null)} onMore={() => router.push({ pathname: '/set/[id]', params: { id: card.g } })}>{`More from ${name.replace(/^[A-Z]{2,4}-?\d{2}:\s*/, '')}`}</Heading>
    <TileRail>{list.map(x => <CardTile key={x.k} card={x} width={t.width} />)}</TileRail>
  </View>;
}

// The price, big, with its 7-day change beside it; under it one ruled strip: what it actually sells for on eBay,
// the cheapest listing, and how many sales that rests on.
const leadPrice = (card, cp) => {
  // 3 Jan 2027: no OneMate price because its sales are too few or don't agree, so they don't lead the page either (testers)
  if (!card || card.mixed || card.mine || card.jp || card.x || !collectionEvidence(cp) || !soldFresh(cp)) return null;
  const now = soldNow(cp);
  return now != null && !farOff(now, card.m) ? now : null;
};
function PriceHero({ card, mv, cp, updated, head, wait }) {
  const d = useData(), c = useTheme(), { width } = useWindowDimensions();
  const has = !!cp && !cp.none && cp.median != null, lead = leadPrice(card, cp);
  const cell = (label, value, first, tone, sub, key) => (
    <View key={key} style={{ flex: 1, minWidth: 0, paddingVertical: 12, paddingLeft: first ? 0 : 12, paddingRight: 8, borderLeftWidth: first ? 0 : 1, borderLeftColor: c.line }}>
      <T size={12} mute numberOfLines={1}>{label}</T>
      <FitT w="medium" size={17} style={[{ marginTop: 2 }, tone ? { color: tone } : null]}>{value}</FitT>
      {sub}
    </View>
  );
  const week = mv != null && Math.abs(mv) >= 0.05;
  // 1 Jan 2027: the OneMate price leads (src/ompview.js headline). One figure; under it each source's own figure.
  if (head || wait) {
    const tone = head && head.confidence ? (head.confidence.tone === 'up' ? c.up : head.confidence.tone === 'warn' ? c.gold : c.mute) : c.mute;
    return (
      <View style={{ marginTop: 20 }} testID="price-hero">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <T size={12} mute style={{ flexShrink: 1 }} testID="hero-label">{head ? head.label : 'OneMate price'}</T>
          {PRICE_LIVE ? null : <BetaTag />}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', columnGap: 12, marginTop: 2, minHeight: 48 }}>
          {head ? <T head size={42} style={{ lineHeight: 48, letterSpacing: -1.4 }} testID="hero-price" accessibilityLabel={`${head.title} ${head.price}`}>{head.price}</T>
            : <View testID="hero-wait" accessibilityLabel="Loading the price" style={{ justifyContent: 'center', height: 48 }}><Skel w={170} h={36} /></View>}
          {head && head.confidence ? <T size={13} testID="hero-confidence" style={{ color: tone }}>{`${head.confidence.label} confidence`}</T> : null}
          {head && head.moved30 != null && Math.abs(head.moved30) >= 0.5 ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }} testID="hero-moved"><Delta pct={head.moved30} size={13} /><T size={12} mute>30 days</T></View> : null}
        </View>
        {head && head.why ? <T size={12.5} mute testID="hero-why" style={{ marginTop: 4 }}>{head.why}</T> : null}
        <View style={{ flexDirection: 'row', marginTop: 14, borderTopWidth: 1, borderColor: c.line, minHeight: 62 }}>
          {head ? head.cells.map((x, i) => cell(x.label, x.value, i === 0, null, x.sub ? <T size={11.5} mute numberOfLines={2} style={{ marginTop: 2 }}>{x.sub}</T> : null, x.key)) : null}
        </View>
        {head ? <T size={12} mute style={{ marginTop: 6 }}>Card only, before postage. How it’s worked out is further down this page.</T> : null}
      </View>
    );
  }
  return (
    <View style={{ marginTop: 20 }} testID="price-hero">
      <T size={12} mute>{lead != null ? `Selling for now on eBay · last sale ${agoDay(newestSale(cp))}` : `US price in ${d.cur === 'AUD' ? 'A$' : d.cur}, from TCGplayer${updated ? ' · ' + priceDay(updated) : ''}`}</T>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', columnGap: 12, marginTop: 2, minHeight: 48 }}>
        <T head size={42} style={{ lineHeight: 48, letterSpacing: -1.4 }} accessibilityLabel={`Price ${d.money(lead ?? card.m)}`}>{d.money(lead ?? card.m)}</T>
        {lead != null ? null : week
          ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Delta pct={mv} size={15} /><T size={13} mute>7 days</T></View>
          : <T size={13} mute>{mv == null ? '' : 'No change in 7 days'}</T>}
      </View>
      <View style={{ flexDirection: 'row', marginTop: 14, borderTopWidth: 1, borderColor: c.line }}>
        {lead != null
          ? cell('US price', d.money(card.m), true, null, week ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 }}><Delta pct={mv} size={12} /><T size={11.5} mute>7 days</T></View> : null)
          : has ? cell('eBay sold lately', d.money(soldNow(cp)), true) : null}
        {cell(width < 375 ? 'Lowest US' : 'Lowest in the US', d.money(card.l), lead == null && !has)}
        {/* no sales on file: say so once, instead of two empty boxes (30 Dec 2026) */}
        {has ? cell('Sales, 90 days', String(cp.count ?? '–')) : cell('eBay sales, 90 days', 'None yet')}
      </View>
    </View>
  );
}

// While the price list is still on its way: the page's own shape, so nothing moves when it lands (30 Dec 2026)
function CardSkel() {
  const { width } = useWindowDimensions(), w = Math.round(Math.min(236, width * 0.5));
  return (
    <View style={{ padding: 18, paddingTop: 8, gap: 22, maxWidth: 820, width: '100%', alignSelf: 'center' }} accessibilityRole="progressbar" accessibilityLabel="Loading…">
      <View style={{ alignItems: 'center', paddingTop: 4, paddingBottom: 4 }}><Skel w={w} h={w * 88 / 63} r={10} /></View>
      <View style={{ gap: 10 }}><Skel w="60%" h={12} /><Skel w="80%" h={28} /><Skel w="40%" h={12} /></View>
      <Skel w={190} h={42} /><Skel h={48} r={10} /><Skel h={140} r={12} />
    </View>
  );
}

// A one-line row that opens a section only when someone wants it
function FoldRow({ icon, label, sub, onPress }) {
  const c = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 14, ...CARD, padding: 16, backgroundColor: pressed ? c.raise : c.panel })}>
      <Ionicons name={icon} size={19} color={c.ink} />
      <View style={{ flex: 1 }}><T w="semi" size={14.5}>{label}</T><T mute size={12.5}>{sub}</T></View>
      <Ionicons name="chevron-forward" size={18} color={c.mute} />
    </Pressable>
  );
}

// The OneMate price on a card page and its record on the owner page (1 Jan 2027).
// onemate_price.py works it out (every rule is at the top of that file); src/ompview.js decides the wording.
// Testers only while PRICE_LIVE is false (src/beta.jsx).
// On an English card's page the price is the page's main figure (app/card/[k].jsx, ompview.headline), and this panel
// is how that figure was worked out: no second figure of its own, the same currency as the one on top. On a Japanese
// card's page, which has no main figure, it is still the panel it was.
import { Unfold } from './fx';
import React, { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { loadJSON, useData } from './data';
import { useTheme } from './theme';
import { Panel, Skel, T } from './ui';
import { BetaNote, BetaTag, useTester } from './beta';
import { usePlan } from './earn';
import { aud, bucketOf } from './marketintel';
import { ESTIMATE_LEADS, PRICE_LIVE, facts, noPrice, priceView, sourceReport } from './ompview';
import { getFile } from './files';

const hour = () => Math.floor(Date.now() / 36e5);
const files = {};
function loadBucket(b) {
  if (!files[b]) files[b] = getFile(`onemate_price/${b}.json?h=` + hour()).then(r => (r.ok ? r.json() : null)).catch(() => null);
  return files[b];
}
// { state: 'loading' | 'ready', e: the card's entry or null, head: the set file }
export function useOneMatePrice(card, on = true) {
  const b = on ? bucketOf(card) : null;
  const [s, setS] = useState({ state: b ? 'loading' : 'ready', e: null, head: null });
  useEffect(() => {
    let alive = true;
    setS({ state: b ? 'loading' : 'ready', e: null, head: null });
    if (b) loadBucket(b).then(j => { if (alive) setS({ state: 'ready', e: (j && j.items && j.items[card.k]) || null, head: j }); });
    return () => { alive = false; };
  }, [b, card?.k]);
  return s;
}

// Puts the OneMate prices on the catalogue's cards for the people who get them (src/shown.js). Draws nothing.
export function OneMatePrices() {
  const d = useData(), tester = useTester(d.session), on = PRICE_LIVE || tester, { setOmp } = d;
  useEffect(() => {
    let alive = true;
    if (!on) { setOmp(null); return undefined; }
    loadJSON('onemate_prices.json').then(([j]) => { if (alive && j && j.items) setOmp(j.items); }).catch(() => {});
    return () => { alive = false; };
  }, [on]);
  return null;
}

const shortDay = d => { const t = new Date(String(d).slice(0, 10) + 'T00:00:00Z'); return isNaN(t) ? String(d) : t.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', timeZone: 'UTC' }); };
// "More about this price": range, Australian and overseas sales, change, closed until someone asks
function PriceFacts({ rows, built }) {
  const c = useTheme(), [open, setOpen] = useState(false);
  if (!rows.length) return null;
  return (
    <View style={{ gap: 8 }}>
      <Pressable testID="omp-more" onPress={() => setOpen(o => !o)} accessibilityRole="button" aria-expanded={open} hitSlop={8}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', minHeight: 44, opacity: pressed ? 0.6 : 1 })}>
        <T w="semi" size={13} style={{ color: c.accent }}>{open ? 'Less about this price' : 'More about this price'}</T>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={14} color={c.accent} />
      </Pressable>
      <Unfold>{open ? <View testID="omp-facts" style={{ gap: 8 }}>
        {rows.map(r => <View key={r.key} testID={`omp-fact-${r.key}`} style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
          <View style={{ flex: 1 }}><T w="semi" size={13.5}>{r.label}</T>{r.sub ? <T mute size={12}>{r.sub}</T> : null}</View>
          <T w="semi" size={14} style={{ textAlign: 'right', flexShrink: 1 }}>{r.value}</T>
        </View>)}
        {built ? <T mute size={12}>{`Worked out ${shortDay(built)}. Card only, before postage.`}</T> : null}
      </View> : null}</Unfold>
    </View>
  );
}

// state: the card page's own useOneMatePrice() result, when the page leads with the price (so the file is asked for once)
export function OneMatePrice({ card, state }) {
  const d = useData(), c = useTheme(), tester = useTester(d.session);
  const show = (PRICE_LIVE || tester) && !!card && card.t === 'card' && !card.mine;
  const own = useOneMatePrice(card, show && !state);
  const named = !!usePlan(d.session).owner;      // source names are for the owner only (src/ompview.js)
  if (!show) return null;
  const s = state || own, lead = !!state;
  const right = PRICE_LIVE ? null : <BetaTag />;
  if (s.state === 'loading') {
    return <Panel title={lead ? 'How this price is worked out' : 'OneMate price'} right={right} style={{ marginTop: 14 }}>
      <View testID="omp-loading" accessibilityLabel="Loading the OneMate price" style={{ gap: 10 }}><Skel h={22} w="50%" /><Skel w="80%" /></View>
    </Panel>;
  }
  // printing safety: a card whose sold prices are on hold gets no blended price either
  const held = !!(d.withheld && d.withheld.has(card.k));
  const fx = (s.head && s.head.fx) || d.fx || 1.5;
  // leading the page: the same money as the figure on top (the currency the person picked), never a second rate
  const money = lead ? d.money : usd => aud(usd * fx);
  const v = held ? null : priceView(s.e, { money, named }), none = held ? null : noPrice(s.e, { money });
  if (!v || (lead && v.estimate && !ESTIMATE_LEADS)) {
    return <Panel title="OneMate price" right={right} style={{ marginTop: 14 }}>
      <T testID="omp-none" mute size={13}>{held ? 'This card’s sales are on hold until each one is checked as this exact printing, so it has no OneMate price.'
        : none ? <><T w="semi" size={13}>{none.title}. </T>{none.text}</> : 'No OneMate price for this card yet: its sources are missing or too far apart to combine. The page shows what it always has.'}</T>
      {none && none.sales.length ? <View testID="omp-observed" style={{ gap: 4 }}>{none.sales.map((x, i) => <View key={i} style={{ flexDirection: 'row', justifyContent: 'space-between' }}><T mute size={13}>{`Sold ${shortDay(x.day)}`}</T><T w="semi" size={14}>{x.price}</T></View>)}</View> : null}
      {PRICE_LIVE ? null : <BetaNote what="The OneMate price" />}
    </Panel>;
  }
  const tone = v.confidence && v.confidence.tone === 'up' ? c.up : v.confidence && v.confidence.tone === 'warn' ? c.gold : c.ink;
  return (
    <Panel title={lead ? (v.estimate ? 'How this estimate is worked out' : 'How this price is worked out') : v.title} right={right} style={{ marginTop: 14 }}>
      <View testID="omp" style={{ gap: 8 }}>
        {lead ? <T size={13.5} testID="omp-price"><T w="semi" size={13.5}>{v.price}</T><T mute size={13.5}>{` · ${v.title}, ${v.from}`}</T></T>
          : <View style={{ flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', columnGap: 10 }}>
            <T w="bold" size={24} testID="omp-price">{v.price}</T>
            <T mute size={13}>{`${v.from} · A$, card only, before postage`}</T>
          </View>}
        {v.confidence && !lead ? <T size={13} testID="omp-confidence"><T mute size={13}>Confidence </T><T w="semi" size={13} style={{ color: tone }}>{v.confidence.label}</T></T> : null}
        <View style={{ gap: 6 }}>
          {v.sources.map(x => (
            <View key={x.key} testID={`omp-src-${x.key}`} style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
              <View style={{ flex: 1 }}><T w="semi" size={14}>{x.label}</T><T mute size={12}>{x.where}</T></View>
              <View style={{ alignItems: 'flex-end', flexShrink: 1 }}>
                <T w="semi" size={14}>{x.own}</T>
                <T mute size={12} style={{ textAlign: 'right' }}>{[x.moved ? `counted as ${x.moved}` : null, x.share ? `${x.share} of the price` : null].filter(Boolean).join(' · ')}</T>
              </View>
            </View>
          ))}
        </View>
        {v.why ? <T size={13} testID="omp-why">{v.why}</T> : null}
        {v.notes.map(n => <T key={n} mute size={12.5}>{n}</T>)}
      </View>
      <PriceFacts rows={facts(s.e, { money })} built={s.head && s.head.built} />
      <T mute size={11.5}>{`A price guide from another market is moved to what cards at that price ${named ? 'sell for on eBay' : 'actually sell for'} before it is counted, and each figure counts by how well it has tracked later sales. Never built from another printing’s sales. Not financial advice.`}</T>
      {named ? <T mute size={11.5} testID="omp-named">Only you, the owner, see which source each figure is. Everyone else sees “Recent sales” and “price guide”.</T> : null}
      {PRICE_LIVE ? null : <BetaNote what="The OneMate price" />}
    </Panel>
  );
}

let modelP = null;
// owner page: the record behind the price (onemate_price_model.json)
export function PriceSources() {
  const c = useTheme();
  const [m, setM] = useState(undefined);
  useEffect(() => {
    let alive = true;
    if (!modelP) modelP = getFile('onemate_price_model.json?h=' + hour()).then(r => (r.ok ? r.json() : null)).catch(() => null);
    modelP.then(j => { if (alive) setM(j); });
    return () => { alive = false; };
  }, []);
  if (m === undefined) return <Panel title="Price sources"><Skel /><Skel w="70%" /></Panel>;
  const rep = sourceReport(m);
  if (!rep) return <Panel title="Price sources"><T mute size={13} testID="owner-sources-empty">The OneMate price hasn’t been built yet. It is built by the daily price job once this update is on master.</T></Panel>;
  const Line = ({ r }) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 30 }}>
      <T size={14} style={{ flex: 1 }}>{r.label}</T>
      <View style={{ alignItems: 'flex-end' }}>
        <T w="bold" size={15}>{`${r.miss}% off`}</T>
        <T mute size={11.5} style={{ textAlign: 'right' }}>{`runs ${r.runs > 0 ? '+' : ''}${r.runs}% · ${r.within20}% within 20% · ${r.n.toLocaleString('en-AU')} checks`}</T>
      </View>
    </View>
  );
  return (<>
    <Panel title="Price sources">
      <T mute size={13} testID="owner-sources">{`Built ${rep.built}. Each source is checked against what the same exact printing sold for on eBay over the next ${rep.horizon} days, using only what was known on the day. “Off” is the typical miss (the middle one, either direction); “runs” is the direction, plus meaning too high.`}</T>
    </Panel>
    {rep.langs.map(l => (
      <Panel key={l.lang} title={`${l.label} cards`}>
        <T size={13.5}><T w="semi" size={13.5}>In the price now: </T>{l.inUse.length ? l.inUse.join(', ') : 'nothing yet'}</T>
        {l.waiting.map(w => <T key={w.source} size={13} style={{ color: c.gold }}>{`${w.source} is measured but not used yet: ${w.why}.`}</T>)}
        <T mute size={13}>{`Cards with a price today: ${l.priced.sales.toLocaleString('en-AU')} from their own sales, ${l.priced.estimate.toLocaleString('en-AU')} estimates. Left without one: ${l.priced.disagree.toLocaleString('en-AU')} whose sources disagree, ${l.priced.none.toLocaleString('en-AU')} with no source in use.`}</T>
        {l.blocks.length ? l.blocks.map(b => (
          <View key={b.title} style={{ gap: 2, marginTop: 6 }}>
            <T w="semi" size={13.5}>{b.title}</T>
            {b.rows.map(r => <Line key={r.key} r={r} />)}
          </View>
        )) : <T mute size={13}>{`Not enough history to check anything yet (${l.checkpoints} checkpoints).`}</T>}
        {l.cardmarket ? <View style={{ gap: 2, marginTop: 6 }}>
          <T w="semi" size={13.5}>Does Cardmarket help?</T>
          {l.cardmarket.rows.length ? <>
            {l.cardmarket.rows.map(r => <Line key={r.key} r={r} />)}
            <T mute size={12}>{`From ${l.cardmarket.n} cards on its logged days, checked over ${l.cardmarket.horizon} days, across cards the model had not seen. Its log is too young for a check through time.`}</T>
          </> : <T mute size={13}>{`Only ${l.cardmarket.n} cards have both a Cardmarket reading and later sales: too few to say.`}</T>}
        </View> : null}
        {l.confidence.length ? <T mute size={12}>{`Confidence words are set from measured misses: ${l.confidence.map(x => `${x.label} ${x.miss}%`).join(', ')} (tightest group first).`}</T> : null}
      </Panel>
    ))}
    <Panel>
      <T mute size={12}>The checks replay history by sale date, so they assume a sale was known the day it happened; in practice a card is looked up every few weeks. Cards with sales are the ones people trade most, so an estimate for a card with none is likely to miss by more than these figures.</T>
    </Panel>
  </>);
}

// Card analytics for Pro (12 Dec 2026): from "what is this worth?" to "should I buy, import, grade or hold?".
// card_signals.py writes card_signals/<set>.json once a day (see that file for where every number comes from);
// a card page loads its set's file. Four modules, matched on the exact card (number, language, version, raw):
//   1. Liquidity & supply   30-day sales, liquidity grade, supply drain, cheapest listing vs sales, 52-week range
//   2. AU vs import          delivered cost bought in Australia, from Japan or from the US (postage + 10% GST)
//   3. AU grading ROI        PSA 9/10 prices, gem rate, Australian middleman fees, expected value, break-even
//   4. Meta & price driver   top-cut use, leaders, single-leader risk, ban watch, set lifecycle
// Free accounts (while Pro is on) see each module's shape with the verdicts and numbers hidden.
// 15 Dec 2026: a lock only shows where this card has the data behind it (lockedParts). A module with nothing to
// unlock shows what it has, or nothing, and never a lock in front of an empty answer.
// 17 Dec 2026: the numbers are for testers only while coverage is thin (src/beta.jsx). Everyone else, Pro or not,
// sees what free accounts always saw (the 52-week bar and the price-driver tag) with no locks and no Pro tag.
import React, { useEffect, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { supabase, track, useData } from './data';
import { useTheme } from './theme';
import { Chip, Panel, T } from './ui';
import { goPro, ProTag } from './buy';
import { usePlan } from './earn';
import { usePref } from './prefs';
import { BetaNote, BetaTag, useTester } from './beta';
import { getFile } from './files';

// ---------- settings (same figures as card_signals.py) ----------
export const MIN_ARBITRAGE_CARD_AUD = 25;
export const AU_POST_TRACKED_AUD = 10.55;
export const JP_IMPORT_SHIPPING_AUD = 25;
export const US_IMPORT_SHIPPING_AUD = 28;
// Grading through an Australian middleman (Dec 2026): PSA Value tiers are paused, so the Standard tier is the floor.
// Return freight, insurance, customs and GST included. A Pro member can put in their own fee.
export const GRADING = {
  floor: 110,          // AU_PSA_FLOOR_COST_AUD: Standard, up to ~A$1,500 insured value (about A$70–75 if Value tiers reopen)
  priority: 170,       // PSA 10 worth A$1,500–2,250
  express: 390,        // PSA 10 worth A$2,250+
  sellFee: 0.135, outPost: 10.55,
  turnaround: { en: '5–6 months', jp: '7–8 months (via PSA Hong Kong)' },
};
export const gradingCost = p10 => (p10 >= 2250 ? GRADING.express : p10 >= 1500 ? GRADING.priority : GRADING.floor);

const files = {};
const bucketOf = card => (card && card.g != null && !card.mine && !card.x ? (card.jp ? 'jp-' : '') + String(card.g).replace(/[^A-Za-z0-9_-]/g, '_') : null);
function loadBucket(b) {
  if (!files[b]) files[b] = getFile(`card_signals/${b}.json?h=` + Math.floor(Date.now() / 36e5)).then(r => (r.ok ? r.json() : null)).catch(() => null);
  return files[b];
}
export function useSignals(card) {
  const b = bucketOf(card);
  const [s, setS] = useState(null);
  useEffect(() => {
    let alive = true; setS(null);
    if (b) loadBucket(b).then(j => { if (alive && j && j.items && j.items[card.k]) setS({ e: j.items[card.k], head: j }); });
    return () => { alive = false; };
  }, [b, card?.k]);
  return s;
}

const A = (v, dp) => (v == null ? '–' : (v < 0 ? '−' : '') + 'A$' + Math.abs(v).toLocaleString('en-AU', { maximumFractionDigits: dp ?? (Math.abs(v) >= 100 ? 0 : 2), minimumFractionDigits: dp ?? 0 }));
const pct = v => `${v > 0 ? '+' : ''}${Math.round(v)}%`;
const LIQ = { high: ['High liquidity', 'up'], moderate: ['Moderate liquidity', null], low: ['Low / thin', 'warn'], illiquid: ['Illiquid', 'down'] };
const DRIVER = {
  meta: ['Meta-driven', 'Tournament play sets this price. A ban, a reprint or a better deck can drop it quickly.'],
  collector: ['Collector-driven', 'Rarity sets this price, not tournament play, so a ban or a new deck rarely moves it.'],
  hybrid: ['Playable chase', 'Collectors and players both want it. It tends to dip when its deck stops winning.'],
};
// What a free account would actually get on this card by joining: the modules with real numbers behind the lock.
export function lockedParts(e, card, fx) {
  const worth = (e.sold || card.m || 0) * fx, L = e.land || {};
  return {
    liq: !!(e.liq || e.supply),
    land: worth >= MIN_ARBITRAGE_CARD_AUD && !!(L.au && (L.jp || L.us)),
    grade: worth >= 20 && !!(e.grade && e.grade.psa10),
    meta: !!e.meta,
  };
}
const LIFE = { upcoming: 'Not out yet', launch: 'Launch volatility (days 1–10)', settling: 'Settling after launch', dip: 'Typical supply-dip window (days 14–35)', mature: 'Post-print maturity (day 90+)' };

// ---------- the modules ----------
export function CardSignals({ card }) {
  const d = useData(), c = useTheme(), s = useSignals(card);
  const tester = useTester(d.session), locked = !tester;
  if (!s || card.t !== 'card') return null;
  const { head } = s, fx = head.fx || d.fx || 1.5;
  // not a tester: only the parts that were never behind a lock
  const e = tester ? s.e : { range: s.e.range, drv: s.e.drv, life: s.e.life, sold: s.e.sold };
  if (!tester && !e.range && !(e.drv && DRIVER[e.drv])) return null;
  const go = () => {};      // no locks while it's testers only (was: track('signals_locked'); goPro(why))
  return (
    <Panel title="Market signals" right={locked ? null : <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><T mute size={12}>{`Updated ${String(head.updated || '').slice(0, 10)}`}</T><BetaTag /></View>} style={{ marginTop: 14 }}>
      <Liquidity e={e} fx={fx} locked={locked} go={go} />
      <Landed e={e} card={card} fx={fx} locked={locked} go={go} head={head} />
      <Grading e={e} card={card} fx={fx} locked={locked} go={go} />
      <Meta e={e} locked={locked} go={go} head={head} />
      {!locked && d.session && !card.jp && !e.supply ? <AskListings card={card} /> : null}
      <T mute size={11.5}>From eBay, TCGplayer and online tournaments. A guide, not financial advice.</T>
      {tester ? <BetaNote what="Market signals" /> : null}
    </Panel>
  );
}

// Pro (15 Dec 2026): eBay listings are counted automatically for cards worth A$25+ (card_signals.py). For any other
// card a member can ask: it joins the next daily run and stays on for 30 days (supabase/2026-12-15b-signal-requests.sql).
// Nothing shows until that table exists, or for a card key the run can't look up.
function AskListings({ card }) {
  const c = useTheme();
  const [st, setSt] = useState(null);   // null = don't show, 'can', 'busy', 'asked', 'limit', 'fail'
  const ok = !!supabase && /^t:\d+$/.test(String(card.k));
  useEffect(() => {
    let alive = true; setSt(null);
    if (ok) supabase.from('signal_requests').select('card').eq('card', card.k).limit(1)
      .then(({ data, error }) => { if (alive && !error) setSt(data && data.length ? 'asked' : 'can'); }, () => {});
    return () => { alive = false; };
  }, [card.k, ok]);
  if (!st) return null;
  const ask = () => {
    setSt('busy');
    supabase.rpc('request_signals', { p_card: card.k }).then(({ data, error }) => setSt(error || !data ? 'fail' : data.ok ? 'asked' : data.why === 'limit' ? 'limit' : 'fail'), () => setSt('fail'));
  };
  return (
    <View style={{ gap: 6, paddingTop: 12, borderTopWidth: 1, borderTopColor: c.line }}>
      {st === 'asked' ? <T size={13}>Asked. The number listed on eBay and the cheapest Australian price are usually here by tomorrow morning.</T>
        : <>
          <T mute size={12.5}>eBay listings aren’t counted for this card yet.</T>
          <Pressable onPress={st === 'busy' ? undefined : ask} accessibilityRole="button" hitSlop={6} style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: c.accentDim, opacity: st === 'busy' ? 0.6 : 1 }}>
            <Ionicons name="search-outline" size={13} color={c.accent} /><T w="semi" size={12.5} style={{ color: c.accent }}>Check eBay listings for this card</T>
          </Pressable>
          {st === 'limit' ? <T mute size={12}>That’s 5 requests today. Try again tomorrow.</T> : st === 'fail' ? <T mute size={12}>That didn’t send. Try again in a moment.</T> : null}
        </>}
    </View>
  );
}

function Mod({ icon, title, children }) {
  const c = useTheme();
  return (
    <View style={{ gap: 8, paddingTop: 12, borderTopWidth: 1, borderTopColor: c.line }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Ionicons name={icon} size={16} color={c.accent} />
        <T w="semi" size={14.5} style={{ flex: 1 }}>{title}</T>
      </View>
      {children}
    </View>
  );
}
// a number Pro hides from free accounts: same width, no value
function Hidden({ w = 70 }) {
  const c = useTheme();
  return <View accessibilityLabel="Hidden: Pro" style={{ width: w, height: 16, borderRadius: 4, backgroundColor: c.raise }} />;
}
function Locked({ label, go, why }) {
  const c = useTheme();
  return (
    <Pressable onPress={() => go(why)} accessibilityRole="button" style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: c.accentDim }}>
      <Ionicons name="lock-closed" size={12} color={c.accent} /><T w="semi" size={12.5} style={{ color: c.accent }}>{label}</T>
    </Pressable>
  );
}
function Pill({ text, tone }) {
  const c = useTheme();
  const col = tone === 'up' ? c.up : tone === 'down' ? c.down : tone === 'warn' ? c.gold : c.mute;
  return <View style={{ alignSelf: 'flex-start', paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, borderWidth: 1, borderColor: col + '77' }}><T w="semi" size={12} style={{ color: col }}>{text}</T></View>;
}
function Row({ label, children }) {
  return <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, minHeight: 24 }}><T mute size={13} style={{ flex: 1 }}>{label}</T>{children}</View>;
}

// 1. liquidity, supply, 52 weeks
function Liquidity({ e, fx, locked, go }) {
  const c = useTheme();
  const r = e.range, l = e.liq, sp = e.supply;
  if (!r && !l && !sp) return null;
  return (
    <Mod icon="pulse-outline" title="How easily it sells">
      {r ? <View style={{ gap: 4 }}>
        <View style={{ height: 8, borderRadius: 4, backgroundColor: c.soft }}>
          <View style={{ position: 'absolute', left: `${Math.max(0, Math.min(100, r.pos * 100))}%`, top: -3, marginLeft: -2, width: 4, height: 14, borderRadius: 2, backgroundColor: c.accent }} />
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <T mute size={11.5}>{`52W low ${A(r.lo * fx)}`}</T><T mute size={11.5}>{`52W high ${A(r.hi * fx)}`}</T>
        </View>
        <T size={13}>{r.label}</T>
      </View> : null}
      {locked ? (l || sp ? <Locked label={l ? 'How fast it sells and how many are listed' : 'How many are listed, and the cheapest'} go={go} why="signals" /> : null) : <>
        {l ? <Row label="Sold on eBay"><T w="semi" size={13.5}>{[l.n7 != null ? `${l.n7} in 7d` : null, `${l.n30} in 30d`, l.n90 != null ? `${l.n90} in 90d` : null].filter(Boolean).join(' · ')}</T></Row> : null}
        {l && l.score != null ? <Row label={l.through != null ? `Liquidity score · ${Math.round(l.through * 100)}% of copies sold this month` : 'Liquidity score'}><T w="bold" size={14}>{`${l.score}/100`}</T></Row> : null}
        {l ? <Pill text={LIQ[l.grade][0]} tone={LIQ[l.grade][1]} /> : null}
        {l && l.grade === 'low' ? <T mute size={12}>Few sales: one odd sale can move the chart.</T> : null}
        {l && l.grade === 'illiquid' ? <T mute size={12}>No sales this month: treat any price with caution.</T> : null}
        {sp && sp.chg7 != null ? <Row label="eBay listings vs a week ago"><T w="semi" size={13.5} style={{ color: sp.chg7 < 0 ? c.gold : c.ink }}>{`${sp.n} · ${pct(sp.chg7)}`}</T></Row>
          : sp ? <Row label="eBay listings today"><T w="semi" size={13.5}>{String(sp.n)}</T></Row> : null}
        {sp && sp.drying ? <Pill text="Supply drying up" tone="warn" /> : null}
        {sp && sp.spread != null ? <T size={13} style={{ color: sp.spread <= -10 ? c.up : sp.spread >= 15 ? c.gold : c.mute }}>
          {sp.spread >= 15 ? `Asking prices climbing above recent sales: the cheapest is ${Math.round(sp.spread)}% over.` : sp.spread <= -10 ? `Underpriced vs recent sales: the cheapest listing is ${Math.abs(Math.round(sp.spread))}% under (${A(sp.floor)} delivered).` : `Cheapest listing ${A(sp.floor)} delivered, close to recent sales.`}
        </T> : null}
      </>}
    </Mod>
  );
}

// 2. AU local vs import
function Landed({ e, card, fx, locked, go, head }) {
  const c = useTheme();
  const [open, setOpen] = useState(false);
  const worth = (e.sold || card.m || 0) * fx, L = e.land || {};
  if (worth < MIN_ARBITRAGE_CARD_AUD || !(L.us || L.jp)) return null;
  const imports = [['jp', 'Japan', L.jp], ['us', 'US', L.us]].filter(x => x[2]);
  const best = imports.sort((a, b) => a[2] - b[2])[0];
  const au = L.au;
  const save = au && best ? au - best[2] : null;
  const verdict = au && best ? (save >= 10 && save / au >= 0.08 ? ['import', `Import from ${best[1]}: saves ~${A(save, 0)} landed (incl. postage & GST)`]
    : -save >= 10 && -save / best[2] >= 0.08 ? ['local', `Buy locally: saves ~${A(-save, 0)} vs importing from ${best[1]}`] : null) : null;
  const k = head.consts || {};
  // free accounts: only when there is an Australian price AND an import price to compare for this card
  if (locked && !(au && best)) return null;
  return (
    <Mod icon="airplane-outline" title="AU local vs import">
      {locked ? <>
        {verdict ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><T size={13.5}>{verdict[0] === 'import' ? 'Importing saves' : 'Buying locally saves'}</T><Hidden w={54} /><T size={13.5}>on this card</T></View>
          : <T size={13.5}>Delivered cost bought in Australia vs imported</T>}
        <Locked label={imports.length > 1 ? 'See the 3-way landed cost' : `See AU vs ${best[1]} landed cost`} go={go} why="signals" />
      </> : <>
        <Row label={e.supply && e.supply.au_n > 1 ? `Bought in Australia (cheapest of ${e.supply.au_n} listings, delivered)` : 'Bought in Australia (cheapest listing, delivered)'}><T w="semi" size={13.5}>{au ? A(au) : 'No AU listing today'}</T></Row>
        {L.jp ? <Row label="From Japan (sold median + post + GST)"><T w="semi" size={13.5}>{A(L.jp)}</T></Row> : null}
        <Row label="From the US (TCGplayer + post + GST)"><T w="semi" size={13.5}>{A(L.us)}</T></Row>
        {verdict ? <Pill text={verdict[1]} tone={verdict[0] === 'import' ? 'up' : null} /> : au ? <T mute size={12.5}>No clear saving either way (under A$10 or 8%).</T> : null}
        <Pressable onPress={() => setOpen(o => !o)} hitSlop={6}><T mute size={12}>{`(incl. est. postage + 10% GST) ${open ? '▾' : 'ⓘ'}`}</T></Pressable>
        {open ? <T mute size={12}>{`US$1 = A$${fx}. Postage: AU tracked A$${k.au_post ?? AU_POST_TRACKED_AUD} (already in the AU price), Japan A$${k.jp_ship ?? JP_IMPORT_SHIPPING_AUD}, US A$${k.us_ship ?? US_IMPORT_SHIPPING_AUD}. GST 10% on item + postage for imports. Japanese price = recent Japanese eBay sales of this version; US = TCGplayer market.`}</T> : null}
      </>}
    </Mod>
  );
}

// 3. AU grading ROI
function Grading({ e, card, fx, locked, go }) {
  const c = useTheme();
  const [mode, setMode] = usePref('gradeMode', 'pc');
  const [fee, setFee] = usePref('gradeFeeOverride', '');
  const g = e.grade;
  const raw = (e.sold || card.m || 0) * fx;
  if (!raw || raw < 20) return null;
  // 30 Dec 2026: nobody has told us this card's own PSA 10 rate, so 85% is a guess from recent sets. Say so, let it be
  // changed, and don't call a card "worth grading" when a slightly worse run of grades would lose money.
  const [rate, setRate] = usePref('gradeGemOverride', '');
  const mineRate = Number(String(rate).replace(/[^0-9.]/g, ''));
  const own = !!g && !g.gem_est, gem = mineRate > 0 && mineRate <= 100 ? mineRate / 100 : g ? g.gem : 0.85, guess = !own && !(mineRate > 0 && mineRate <= 100);
  const P10 = g && g.psa10 ? g.psa10 * fx : null, P9 = g && g.psa9 ? g.psa9 * fx : null;
  const head = <>
    <Row label={own ? 'Chance of a PSA 10' : guess ? 'Chance of a PSA 10 (our guess, not this card’s own)' : 'Chance of a PSA 10 (yours)'}>
      {locked || own ? <T w="semi" size={13.5}>{`${Math.round(gem * 100)}%`}</T>
        : <TextInput value={String(rate)} onChangeText={setRate} placeholder={`${Math.round((g ? g.gem : 0.85) * 100)}%`} keyboardType="decimal-pad" accessibilityLabel="Chance of a PSA 10, in percent"
            placeholderTextColor={c.mute} style={{ width: 64, textAlign: 'right', color: c.ink, backgroundColor: c.soft, borderRadius: 8, paddingHorizontal: 8, minHeight: 32 }} />}
    </Row>
    <Row label="Raw · PSA 9 · PSA 10 (recent sales)"><T w="semi" size={13.5}>{locked ? '' : `${A(raw, 0)} · ${P9 ? A(P9, 0) : '–'} · ${P10 ? A(P10, 0) : '–'}`}</T>{locked ? <Hidden w={120} /> : null}</Row>
  </>;
  if (locked && !P10) return null;   // nothing behind a lock here: the free calculator in Tools does this with your own numbers
  if (locked) return <Mod icon="ribbon-outline" title="Worth grading? (AU costs)">{head}<Locked label="See the verdict and expected value" go={go} why="signals" /></Mod>;
  if (!P10) return <Mod icon="ribbon-outline" title="Worth grading? (AU costs)">{head}<T mute size={12.5}>No recent PSA 10 sales of this card yet, so no verdict. The free calculator in Tools works with your own numbers.</T></Mod>;
  const nine = P9 ?? raw;
  const cost = Number(String(fee).replace(',', '.')) > 0 ? Number(String(fee).replace(',', '.')) : gradingCost(P10);
  const exit = v => (mode === 'flip' ? v * (1 - GRADING.sellFee) - GRADING.outPost : v);
  const ev = gem * exit(P10) + (1 - gem) * exit(nine) - raw - cost;
  const roi = ev / (raw + cost);
  const spread = exit(P10) - exit(nine);
  const even = spread > 0 ? (raw + cost - exit(nine)) / spread : null;
  // on a guess, "worth grading" also has to hold if only 6 in 10 come back a PSA 10
  const shaky = guess && even != null && even > 0.6;
  const verdict = ev >= 40 && roi >= 0.15 && shaky ? [`Only if it grades 10: needs ${Math.round(even * 100)}% or better`, 'warn'] : ev >= 40 && roi >= 0.15 ? [`Worth grading (+${A(ev, 0)} EV)`, 'up'] : ev >= -15 ? ['Borderline: grade for your collection only', 'warn'] : [`Keep raw (${A(ev, 0)} EV)`, 'down'];
  return (
    <Mod icon="ribbon-outline" title="Worth grading? (AU costs)">
      {head}
      <View style={{ flexDirection: 'row', gap: 6 }}>
        <Chip on={mode === 'pc'} onPress={() => setMode('pc')}>Keep it (PC)</Chip>
        <Chip on={mode === 'flip'} onPress={() => setMode('flip')}>Sell the slab</Chip>
      </View>
      <Row label={`Grading through an AU middleman${fee ? ' (yours)' : ''}`}>
        <TextInput value={String(fee)} onChangeText={setFee} placeholder={String(gradingCost(P10))} keyboardType="decimal-pad" accessibilityLabel="Your grading fee in A$"
          placeholderTextColor={c.mute} style={{ width: 80, textAlign: 'right', color: c.ink, backgroundColor: c.soft, borderRadius: 8, paddingHorizontal: 8, minHeight: 32 }} />
      </Row>
      <Row label={mode === 'flip' ? 'Expected value after eBay fees and postage' : 'Expected value'}><T w="bold" size={14} style={{ color: ev >= 0 ? c.up : c.down }}>{A(ev, 0)}</T></Row>
      <Pill text={verdict[0]} tone={verdict[1]} />
      <T mute size={12}>{`${even != null ? `Break-even gem rate ${Math.max(0, Math.round(even * 100))}%. ` : ''}Turnaround about ${card.jp ? GRADING.turnaround.jp : GRADING.turnaround.en}. Fee includes return freight, insurance, customs and GST (Standard A$${GRADING.floor}, Priority A$${GRADING.priority} from A$1,500, Express A$${GRADING.express} from A$2,250).`}</T>
    </Mod>
  );
}

// 4. meta demand, price driver, ban risk
function Meta({ e, locked, go, head }) {
  const c = useTheme();
  const m = e.meta, drv = e.drv && DRIVER[e.drv], life = e.life;
  if (!m && !drv && !life) return null;
  if (locked && !m && !drv) return null;
  return (
    <Mod icon="trophy-outline" title="What moves its price">
      {drv ? <View style={{ gap: 3 }}><Pill text={drv[0]} tone={e.drv === 'collector' ? null : 'warn'} /><T mute size={12.5}>{drv[1]}</T></View> : null}
      {locked ? (m ? <Locked label="Top-cut use, leaders and ban risk" go={go} why="signals" /> : null) : <>
        {m ? <>
          <T size={13.5}>{`Played in ${m.pct}% of top-cut decks · avg ${m.avg} ${m.avg === 1 ? 'copy' : 'copies'}`}</T>
          {(m.leaders || []).map(([name, share, delta]) => (
            <Row key={name} label={name}><T size={13} style={{ color: delta > 0.005 ? c.up : delta < -0.005 ? c.down : c.mute }}>{`${Math.round(share * 100)}% of the meta${Math.abs(delta) >= 0.005 ? ` · ${delta > 0 ? '+' : '−'}${Math.abs(Math.round(delta * 100))} pts` : ''}`}</T></Row>))}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {m.single ? <Pill text="Single-leader dependent" tone="warn" /> : m.nlead >= 3 ? <Pill text="Multi-deck staple" tone="up" /> : null}
            {m.watch ? <Pill text="High meta share: watch the next ban list" tone="warn" /> : null}
          </View>
        </> : <T mute size={12.5}>{head.meta_decks ? 'Not in recent top-cut decklists.' : 'No top-cut decklists this fortnight to check against.'}</T>}
        {life ? <Row label="Set lifecycle"><T size={13}>{life.days >= 0 ? `${LIFE[life.stage]} · day ${life.days}` : LIFE.upcoming}</T></Row> : null}
      </>}
    </Mod>
  );
}

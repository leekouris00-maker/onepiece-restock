// Market intelligence on a card page, and the buying guide (upgrade 6, 20 Dec 2026).
// market_intel.py writes market_intel/<set>.json from completed eBay sales of the exact printing (see
// market_value.py for every rule). This file only shows it: what is shown to whom is decided in src/intelview.js,
// the calculator's maths is src/buycalc.js, and neither has React in it so both are unit-tested.
//
// Who sees it: testers only while INTEL_LIVE is false (src/beta.jsx), like the other tools still being proven.
// Once it is switched on: free accounts get the value, the number of sales, the confidence word and the last sale;
// Pro adds the range, the score and its reasons, activity, movement, the sales themselves and the buying guide.
// Accuracy warnings (wrong printing, few sales, odd prices, old data) are never locked.
// Amounts are A$ (converted once with the rate saved in the file) and say so.
import React, { useEffect, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { RAW_BASE, useData } from './data';
import { useTheme } from './theme';
import { Choice, Field, Panel, Skel, T } from './ui';
import { ProNote, ProTag, lockedFor } from './buy';
import { usePlan } from './earn';
import { usePref } from './prefs';
import { BetaNote, BetaTag, useTester } from './beta';
import { INTEL_LIVE, evidence, pickView, view } from './intelview';
import { defaults, problems, scenarioPlans } from './buycalc';

const hour = () => Math.floor(Date.now() / 36e5);
const files = {};
const bucketOf = card => (card && card.g != null && !card.mine ? (card.jp ? 'jp-' : '') + String(card.g).replace(/[^A-Za-z0-9_-]/g, '_') : null);
function loadBucket(b) {
  if (!files[b]) files[b] = fetch(RAW_BASE + `market_intel/${b}.json?h=` + hour()).then(r => (r.ok ? r.json() : null)).catch(() => null);
  return files[b];
}
// { state: 'loading' | 'ready', e: the card's entry or null, head: the set file }
export function useIntel(card, on = true) {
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

let cfgP = null;
// market_config.json: the fee presets and default costs (null when it can't be loaded: nothing is then pre-filled as a fee)
export function useMarketConfig() {
  const [cfg, setCfg] = useState(undefined);
  useEffect(() => {
    let alive = true;
    if (!cfgP) cfgP = fetch(RAW_BASE + 'market_config.json?h=' + hour()).then(r => (r.ok ? r.json() : null)).catch(() => null);
    cfgP.then(j => { if (alive) setCfg(j && j.selling ? j : null); });
    return () => { alive = false; };
  }, []);
  return cfg;
}

export const aud = (v, dp) => (v == null || !Number.isFinite(v) ? '–' : (v < 0 ? '−' : '') + 'A$' + Math.abs(v).toLocaleString('en-AU', { maximumFractionDigits: dp ?? (Math.abs(v) >= 100 ? 0 : 2), minimumFractionDigits: dp ?? (Math.abs(v) >= 100 ? 0 : 2) }));

function Row({ label, value, tone, strong, sub }) {
  const c = useTheme();
  const col = tone === 'up' ? c.up : tone === 'down' ? c.down : tone === 'warn' ? c.gold : c.ink;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, minHeight: 26 }}>
      <T mute size={13} style={{ flex: 1 }}>{label}</T>
      <View style={{ alignItems: 'flex-end', flexShrink: 1 }}>
        <T w={strong ? 'bold' : 'semi'} size={strong ? 20 : 14} style={{ color: col, textAlign: 'right' }}>{value}</T>
        {sub ? <T mute size={12} style={{ textAlign: 'right' }}>{sub}</T> : null}
      </View>
    </View>
  );
}
// a warning: an icon and words, never colour alone
function Warn({ text, strong }) {
  const c = useTheme();
  return (
    <View accessibilityRole="alert" style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
      <Ionicons name={strong ? 'warning' : 'alert-circle-outline'} size={15} color={c.gold} style={{ marginTop: 2 }} />
      <T size={13} style={{ flex: 1 }}>{text}</T>
    </View>
  );
}
function More({ open, onPress, children }) {
  const c = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ expanded: open }} hitSlop={8}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', minHeight: 32, opacity: pressed ? 0.6 : 1 })}>
      <T w="semi" size={13} style={{ color: c.accent }}>{children}</T>
      <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={14} color={c.accent} />
    </Pressable>
  );
}
const shortDay = d => { const t = new Date(String(d).slice(0, 10) + 'T00:00:00Z'); return isNaN(t) ? String(d).slice(0, 10) : t.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', timeZone: 'UTC' }); };
const Rule = () => { const c = useTheme(); return <View style={{ height: 1, backgroundColor: c.line }} />; };

export function MarketIntel({ card }) {
  const d = useData(), c = useTheme(), plan = usePlan(d.session), tester = useTester(d.session);
  const show = (INTEL_LIVE || tester) && !!card && (card.t === 'card' || card.t === 'don') && !card.mine;
  const s = useIntel(card, show);
  const [open, setOpen] = useState(false);
  useEffect(() => { setOpen(false); }, [card?.k]);
  if (!show) return null;
  const pro = !lockedFor(plan);
  const head = s.head, fx = (head && head.fx) || d.fx || 1.5;
  const money = usd => aud(usd * fx);
  const right = <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
    {head && head.updated ? <T mute size={12}>{`Updated ${shortDay(head.updated)}`}</T> : null}
    {INTEL_LIVE ? null : <BetaTag />}
  </View>;
  if (s.state === 'loading') {
    return <Panel title="Market intelligence" right={right} style={{ marginTop: 14 }}>
      <View testID="intel-loading" accessibilityLabel="Loading market intelligence" style={{ gap: 10 }}><Skel h={22} w="60%" /><Skel /><Skel w="85%" /><Skel w="70%" /></View>
    </Panel>;
  }
  // printing safety: a card whose sold prices are on hold (looked up before its own title check) gets no value here either
  const held = !!(d.withheld && d.withheld.has(card.k));
  const e = held ? null : s.e;
  const v = view(e, { pro, money });
  if (held) v.note = 'The sales we have for this card are on hold until each one is checked as this exact printing.';
  const ev = pro && e ? evidence(e, { money }) : null;
  return (
    <Panel title="Market intelligence" right={right} style={{ marginTop: 14 }}>
      <View testID="intel" style={{ gap: 6 }}>
        {v.title ? <View style={{ gap: 2 }}><T w="bold" size={17} testID="intel-insufficient">{v.title}</T><T mute size={13}>{v.note}</T></View> : null}
        {v.rows.map(r => <Row key={r.key} label={r.label} value={r.value} tone={r.tone} strong={r.strong} sub={r.key === 'move' && r.trend && r.trend !== 'Insufficient data' ? r.trend : r.key === 'value' ? 'A$, card only, before postage' : null} />)}
      </View>
      {v.warnings.length ? <View testID="intel-warnings" style={{ gap: 6 }}>{v.warnings.map(w => <Warn key={w.code} text={w.text} strong={w.code === 'printing'} />)}</View> : null}
      {!pro && v.locked.length ? <ProNote>{`Pro adds ${v.locked.map(l => l.label.toLowerCase()).join(', ')}${v.state === 'ok' ? ', the sales behind the value and a buying guide' : ''}.`}</ProNote> : null}
      {ev ? <>
        <More open={open} onPress={() => setOpen(o => !o)}>{open ? 'Hide the evidence' : 'See the evidence'}</More>
        {open ? <Evidence ev={ev} e={e} money={money} /> : null}
      </> : null}
      {pro && v.state === 'ok' && e.sc ? <><Rule /><BuyingGuide sc={e.sc} fx={fx} /></> : null}
      <T mute size={11.5}>From completed eBay sales of this exact printing. Asking prices and accepted offers with no price shown are never counted as sales. The confidence rating is OneMate’s own guide to how much data backs the value, not a probability. Not financial advice.</T>
      {INTEL_LIVE ? null : <BetaNote what="Market intelligence" />}
    </Panel>
  );
}

function Evidence({ ev, e, money }) {
  const c = useTheme();
  const cell = { flex: 1 };
  return (
    <View testID="intel-evidence" style={{ gap: 12 }}>
      <View style={{ gap: 4 }}>
        <T w="semi" size={13}>Value by period</T>
        <View style={{ flexDirection: 'row', gap: 8 }}><T mute size={12} style={cell}>Period</T><T mute size={12} style={cell}>Sales</T><T mute size={12} style={cell}>Value</T><T mute size={12} style={[cell, { flex: 1.4 }]}>Range</T></View>
        {ev.win.map(w => <View key={w.days} style={{ flexDirection: 'row', gap: 8 }}>
          <T size={13} style={cell}>{`${w.days} days`}</T><T size={13} style={cell}>{String(w.n)}</T>
          <T size={13} style={cell}>{w.value || '–'}</T><T size={13} mute={!w.range} style={[cell, { flex: 1.4 }]}>{w.range || '–'}</T>
        </View>)}
        {ev.win.some(w => !w.value) ? <T mute size={12}>A value needs 3 confirmed sales inside the period.</T> : null}
      </View>
      <View style={{ gap: 4 }}>
        <T w="semi" size={13}>{`Why the confidence is ${e.conf.label.toLowerCase()} (${e.conf.score}/100)`}</T>
        {ev.why.map(w => <View key={w.code} style={{ flexDirection: 'row', gap: 8 }}><T mono size={12} style={{ width: 46, color: c.mute }}>{`${w.pts}/${w.max}`}</T><T size={13} style={{ flex: 1 }}>{w.text}</T></View>)}
        {ev.cap ? <T size={13} style={{ color: c.gold }}>{`Held at ${ev.cap[1]} or under: ${ev.cap[2]}.`}</T> : null}
      </View>
      <View style={{ gap: 4 }}>
        <T w="semi" size={13}>Movement and activity</T>
        <T size={13}>{ev.mom.map(m => `${m.days}-day ${m.text}`).join(' · ')}</T>
        <T size={13} mute>{[ev.trend ? `Trend: ${ev.trend}` : null, ev.vol != null ? `volatility ${Math.round(ev.vol * 100)}%` : null,
          ev.hi ? `high ${money(ev.hi[0])} on ${ev.hi[1]}` : null, ev.lo ? `low ${money(ev.lo[0])} on ${ev.lo[1]}` : null,
          ev.historyDays != null ? `${ev.historyDays} days of sales on record` : null].filter(Boolean).join(' · ')}</T>
        <T size={13} mute>{[`${ev.liq.n30} sold in 30 days`, `${ev.liq.n90} in 90 days${ev.liq.partial ? ` (we hold ${ev.liq.held90} of them)` : ''}`,
          ev.liq.gap != null ? `a sale about every ${ev.liq.gap} days` : null, ev.liq.listings != null ? `${ev.liq.listings} listed now` : null].filter(Boolean).join(' · ')}</T>
        <T size={12} mute>Sales frequency in the past, not a forecast of how long a copy takes to sell.</T>
      </View>
      {ev.sales.length ? <View style={{ gap: 2 }}>
        <T w="semi" size={13}>Newest sales on record</T>
        {ev.sales.map((x, i) => (
          <Pressable key={i} disabled={!x.url} onPress={() => Linking.openURL(x.url)} accessibilityRole={x.url ? 'link' : undefined} style={{ flexDirection: 'row', gap: 8, minHeight: 28, alignItems: 'center' }}>
            <T mono size={12} style={{ width: 84, color: c.mute }}>{x.day}</T>
            <T size={13} style={{ flex: 1 }}>{x.offer ? 'Offer accepted (price not shown)' : x.price}</T>
            {x.photo ? <T size={12} style={{ color: c.up }}>photo matched</T> : null}
            {x.url ? <Ionicons name="open-outline" size={13} color={c.mute} /> : null}
          </Pressable>
        ))}
      </View> : null}
    </View>
  );
}

// ---------- the sales behind a Top Pick ----------
// On the Top Pick card (src/toppick.jsx, which already decides who sees the pick). p: the pick. Shows nothing for a
// pick with no snapshot. Amounts are A$ at the rate saved with the pick, card only, before postage.
export function PickEvidence({ p }) {
  const c = useTheme();
  const [open, setOpen] = useState(false);
  useEffect(() => { setOpen(false); }, [p?.id]);
  const m = p && p.market;
  const v = pickView(m, { money: usd => aud(usd * ((m && m.fx) || 1.5)) });
  if (!v) return null;
  const cell = { flex: 1 };
  return (
    <View testID="pick-evidence" style={{ gap: 6 }}>
      <T w="semi" size={14.5}>Sales behind this pick</T>
      {v.rows.map(r => <Row key={r.key} label={r.label} value={r.value} tone={r.tone} />)}
      {v.warnings.length ? <View testID="pick-evidence-warnings" style={{ gap: 6 }}>{v.warnings.map(w => <Warn key={w.code} text={w.text} strong={w.code === 'printing'} />)}</View> : null}
      <More open={open} onPress={() => setOpen(o => !o)}>{open ? 'Hide the sales' : 'See the sales'}</More>
      {open ? <View testID="pick-evidence-open" style={{ gap: 12 }}>
        <View style={{ gap: 4 }}>
          <View style={{ flexDirection: 'row', gap: 8 }}><T mute size={12} style={cell}>Period</T><T mute size={12} style={cell}>Sales</T><T mute size={12} style={cell}>Median</T><T mute size={12} style={[cell, { flex: 1.4 }]}>Range</T></View>
          {v.win.map(w => <View key={w.days} style={{ flexDirection: 'row', gap: 8 }}>
            <T size={13} style={cell}>{`${w.days} days`}</T><T size={13} style={cell}>{String(w.n)}</T>
            <T size={13} style={cell}>{w.median || '–'}</T><T size={13} mute={!w.range} style={[cell, { flex: 1.4 }]}>{w.range || '–'}</T>
          </View>)}
        </View>
        <View style={{ gap: 4 }}>
          <T w="semi" size={13}>How the confidence is scored</T>
          {v.why.map(w => <View key={w.code} style={{ flexDirection: 'row', gap: 8 }}><T mono size={12} style={{ width: 46, color: c.mute }}>{`${w.pts}/${w.max}`}</T><T size={13} style={{ flex: 1 }}>{w.text}</T></View>)}
          {v.cap ? <T size={13} style={{ color: c.gold }}>{`Held at ${v.cap[1]} or under: ${v.cap[2]}.`}</T> : null}
        </View>
        {v.sales.length ? <View style={{ gap: 2 }}>
          <T w="semi" size={13}>The sales</T>
          {v.sales.map((x, i) => (
            <Pressable key={i} disabled={!x.url} onPress={() => Linking.openURL(x.url)} accessibilityRole={x.url ? 'link' : undefined} style={{ flexDirection: 'row', gap: 8, minHeight: 28, alignItems: 'center' }}>
              <T mono size={12} style={{ width: 84, color: c.mute }}>{x.day}</T>
              <T size={13} style={{ flex: 1 }}>{x.price}</T>
              {x.url ? <Ionicons name="open-outline" size={13} color={c.mute} /> : null}
            </Pressable>
          ))}
        </View> : null}
        {v.sc && p.total > 0 ? <><Rule /><BuyingGuide sc={v.sc} fx={v.fx} buy={p.total} title="If you bought it to resell" testID="pick-buying-guide" /></> : null}
        <T mute size={11.5}>{`Completed eBay sales checked ${shortDay(v.checked)}, each photo-matched to this exact printing. Accepted offers are left out. A$, card only, before postage. The confidence rating is OneMate’s own guide to how much data backs the value, not a probability.`}</T>
      </View> : null}
    </View>
  );
}

// ---------- buying guide ----------
// sc: resale scenarios ({conservative, typical, optimistic, basis, n}); fx turns them into A$ (1 when they already are).
// buy: a listing's delivered A$ total, when checking one listing (Deal Checker)
export function BuyingGuide({ sc, fx = 1, buy, title = 'Buying guide', testID = 'buying-guide' }) {
  const c = useTheme(), cfg = useMarketConfig();
  const [saved, setSaved] = usePref('buyGuide', {});
  const [open, setOpen] = useState(false);
  if (cfg === undefined) return <View style={{ gap: 8 }}><T w="semi" size={14.5}>{title}</T><Skel /><Skel w="70%" /></View>;
  const a = defaults(cfg, saved || {});
  const set = (k, val) => setSaved(s => ({ ...(s || {}), [k]: val }));
  const bad = problems(a);
  const plans = bad.length ? null : scenarioPlans(sc, fx, a, buy);
  const by = k => plans && plans.find(p => p.key === k);
  const typ = by('typical'), con = by('conservative');
  const few = sc && sc.basis === 'observed';
  const sellOpts = cfg ? [...Object.entries(cfg.selling).map(([k, x]) => [k, x.label]), ['custom', 'Other']] : null;
  return (
    <View testID={testID} style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><T w="semi" size={14.5} style={{ flex: 1 }}>{title}</T><ProTag /></View>
      {plans ? <>
        {buy != null && typ && typ.at ? <>
          <Row label="If you bought at this price and sold at the typical price" value={`${typ.at.profit >= 0 ? '+' : '−'}${aud(Math.abs(typ.at.profit), 2)}`} tone={typ.at.profit >= 0 ? 'up' : 'down'} strong
            sub={`${typ.at.margin}% margin · ${typ.at.roi}% ROI`} />
        </> : null}
        <Row label={`Conservative purchase (${a.margin}% margin)`} value={con && con.plan && con.plan.maxBuy != null ? aud(con.plan.maxBuy) : 'No price works'} sub={con ? `resale ${aud(con.resale)}` : null} />
        <Row label={`Typical purchase (${a.margin}% margin)`} value={typ && typ.plan && typ.plan.maxBuy != null ? aud(typ.plan.maxBuy) : 'No price works'} sub={typ ? `resale ${aud(typ.resale)}` : null} />
        <Row label="Break-even purchase" value={typ && typ.plan ? aud(typ.plan.breakEven) : '–'} sub="pay this and you make nothing" />
        {few ? <Warn text={`Only ${sc.n} sales: conservative and optimistic are the lowest and highest of them, not a typical spread.`} /> : null}
      </> : <Warn text={bad[0] || 'Enter your costs to see a buying price.'} />}
      <More open={open} onPress={() => setOpen(o => !o)}>{open ? 'Hide the working' : 'Change fees, postage and margin'}</More>
      {open ? <View style={{ gap: 10 }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          <Field label="Profit margin you want (%)" value={String(a.margin)} onChangeText={x => set('margin', x)} keyboardType="decimal-pad" style={{ flexBasis: 150 }} />
          <Field label="Postage you pay (A$)" value={String(a.postage)} onChangeText={x => set('postage', x)} keyboardType="decimal-pad" style={{ flexBasis: 150 }} />
          <Field label="Packaging (A$)" value={String(a.packaging)} onChangeText={x => set('packaging', x)} keyboardType="decimal-pad" style={{ flexBasis: 150 }} />
          <Field label="Other costs (A$)" value={String(a.other)} onChangeText={x => set('other', x)} keyboardType="decimal-pad" style={{ flexBasis: 150 }} />
          {sellOpts ? <Choice label="Selling on" value={a.selling} onChange={x => set('selling', x)} options={sellOpts} /> : null}
          {a.selling === 'custom' ? <>
            <Field label="Selling fee (% of the sale)" value={String(a.feePct)} onChangeText={x => set('feePct', x)} keyboardType="decimal-pad" placeholder="0" style={{ flexBasis: 150 }} />
            <Field label="Fixed fee per sale (A$)" value={String(a.feeFixed)} onChangeText={x => set('feeFixed', x)} keyboardType="decimal-pad" placeholder="0" style={{ flexBasis: 150 }} />
          </> : null}
        </View>
        <T mute size={12}>{cfg && a.selling !== 'custom' ? `${cfg.selling[a.selling].note}. Fees as checked ${cfg.checked}: they change, so check eBay’s current rate or pick Other and type your own.`
          : cfg ? 'Your own fee.' : 'We couldn’t load the fee presets, so no fee is assumed. Type the fee you pay.'}</T>
        {plans ? <View style={{ gap: 2 }}>
          <View style={{ flexDirection: 'row', gap: 6 }}>{['', 'Sells for', 'You keep', 'Max to pay', 'Profit', 'ROI'].map((h, i) => <T key={i} mute size={11.5} style={{ flex: i ? 1 : 1.25 }}>{h}</T>)}</View>
          {plans.map(p => <View key={p.key} testID={`scenario-${p.key}`} style={{ flexDirection: 'row', gap: 6, minHeight: 24, alignItems: 'center' }}>
            <T size={12.5} w="semi" style={{ flex: 1.25 }}>{p.label}</T>
            <T size={12.5} style={{ flex: 1 }}>{aud(p.resale)}</T>
            <T size={12.5} style={{ flex: 1 }}>{p.plan ? aud(p.plan.proceeds) : '–'}</T>
            <T size={12.5} style={{ flex: 1 }}>{p.plan && p.plan.maxBuy != null ? aud(p.plan.maxBuy) : '–'}</T>
            <T size={12.5} style={{ flex: 1, color: c.up }}>{p.plan && p.plan.profit != null ? aud(p.plan.profit) : '–'}</T>
            <T size={12.5} style={{ flex: 1 }}>{p.plan && p.plan.roi != null ? `${Math.round(p.plan.roi)}%` : "–"}</T>
          </View>)}
        </View> : null}
        <T mute size={12}>“You keep” is the sale price less the selling fee, postage, packaging and other costs. Margin is profit as a share of the sale price; ROI is profit as a share of what you paid, so the same deal always shows a higher ROI than margin. Scenarios are the lower quartile, middle and upper quartile of real sales, where there are enough of them.</T>
      </View> : null}
    </View>
  );
}

// Deal Checker: the same guide from the listing's own numbers. sold: { median, p25, p75, n } in A$; total: delivered A$
export function DealBuyingGuide({ sold, total }) {
  if (!sold || !(sold.median > 0)) return null;
  const quart = sold.p25 > 0 && sold.p75 > 0;
  const sc = { conservative: quart ? sold.p25 : sold.median, typical: sold.median, optimistic: quart ? sold.p75 : sold.median, basis: quart ? 'quartiles' : 'median', n: sold.n };
  return <BuyingGuide sc={sc} fx={1} buy={total} title="If you bought it to resell" testID="deal-buying-guide" />;
}

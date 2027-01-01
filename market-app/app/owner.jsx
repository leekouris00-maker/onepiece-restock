// Owner dashboard (upgrade 6B, 20 Dec 2026). Owner only.
// What it reads (pick_records, pick_followups, pick_flags, pipeline_runs, printing_conflicts, algorithm_versions) can be
// read only by the owner: the database refuses everyone else (supabase/2026-12-20b-owner-intelligence.sql), so hiding
// this page is not what protects it. The one write here, recording a conflict's resolution, goes through
// resolve_conflict(), which checks the owner again on the server.
// Every figure is counted from recorded rows. Where nothing has been recorded the page says so; it never fills in.
// The maths is src/ownerintel.js and src/pickstats.js (tests/owner-intel.mjs, tests/pick-stats.mjs).
import React, { useCallback, useMemo, useState } from 'react';
import { Linking, Pressable, ScrollView, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { supabase, useData } from '../src/data';
import { useTheme } from '../src/theme';
import { Button, Chip, Choice, Field, Loading, Panel, Sheet, T } from '../src/ui';
import { toast } from '../src/toast';
import { PriceSources } from '../src/onemateprice';
import { FUNNEL_ACCEPTED, FUNNEL_REASONS, HORIZONS, SAFETY, SMALL_SAMPLE, horizonLabel, rate, summary } from '../src/pickstats';
import { BUDGET_STEPS, CONFLICT_KINDS, CONFLICT_STATUS, PIPELINES, PRESETS, USAGE, auTime, conflictOrder, conflictSum, history, impactOf, isOpen, newRows, rangeOf, runSum,
  usageSum, versionsNow, within } from '../src/ownerintel';

const SQL_FILE = 'supabase/2026-12-20b-owner-intelligence.sql';
const REC_COLS = 'id,kind,listing_id,printing_key,num,lang,published_at,title,url,total,worth,savings,confidence,algo,algo_versions,approval,card_name,set_code,conflict_keys';
const RUN_COLS = 'run_at,populations,stages,first_stop,accepted,usage,seconds';
const RUN_LIMIT = 4500, PAGE = 25;
const SECTIONS = [['overview', 'Overview'], ['picks', 'Top Pick performance'], ['funnel', 'Deal rejections'], ['pricing', 'Pricing accuracy'], ['sources', 'Price sources'], ['conflicts', 'Printing conflicts'],
  ['usage', 'API usage'], ['history', 'History'], ['later', 'Not built yet']];
const A = v => { if (v == null) return '–'; const dp = Math.abs(v) >= 100 ? 0 : 2; return (v < 0 ? '−' : '') + 'A$' + Math.abs(Number(v)).toLocaleString('en-AU', { maximumFractionDigits: dp, minimumFractionDigits: dp }); };
const N = v => (v == null ? '–' : Number(v).toLocaleString('en-AU'));
const share = r => (r.of ? `${r.pct}%` : '–');
const of = r => `${N(r.n)} of ${N(r.of)}`;
const pct = v => (v == null ? '–' : `${v > 0 ? '+' : ''}${Math.round(v * 10) / 10}%`);
const itemUrl = id => { const m = /(\d{9,})/.exec(String(id || '')); return m ? `https://www.ebay.com.au/itm/${m[1]}` : null; };
const missing = e => !!e && (e.code === '42P01' || e.code === '42703' || e.code === 'PGRST205' || e.code === 'PGRST202' || e.code === 'PGRST204' || /does not exist|could not find/i.test(e.message || ''));

export default function Owner() {
  const d = useData(), c = useTheme();
  const [st, setSt] = useState({ status: 'loading' });
  const [preset, setPreset] = useState('30'), [custom, setCustom] = useState({ from: '', to: '' });
  const [section, setSection] = useState('overview'), [horizon, setHorizon] = useState(30);
  const now = Date.now();
  const range = useMemo(() => rangeOf(preset, custom, now), [preset, custom.from, custom.to]);

  const load = useCallback(async () => {
    if (!supabase || !d.session) { setSt({ status: 'signedout' }); return; }
    const who = await supabase.rpc('am_owner');
    if (who.error) { setSt({ status: 'error', error: who.error.message }); return; }
    if (!who.data || !who.data.owner) { setSt({ status: 'notowner' }); return; }      // a member's browser asks for none of the tables below
    if (range.error) { setSt(s => ({ ...s, status: s.records ? 'ok' : 'range' })); return; }
    const iso = t => new Date(t).toISOString();
    let runs = supabase.from('pipeline_runs').select(RUN_COLS).order('run_at', { ascending: false }).limit(RUN_LIMIT);
    if (range.from != null) runs = runs.gte('run_at', iso(range.from));
    if (range.to != null) runs = runs.lt('run_at', iso(range.to));
    const [rec, fu, fl, rn, eg, cf, av, lc] = await Promise.all([
      supabase.from('pick_records').select(REC_COLS).order('published_at', { ascending: false }).limit(5000),
      supabase.from('pick_followups').select('*').limit(30000),
      supabase.from('pick_flags').select('*').order('flagged_at', { ascending: true }).limit(5000),
      runs,
      supabase.from('pipeline_runs').select('run_at,examples').order('run_at', { ascending: false }).limit(1),
      supabase.from('printing_conflicts').select('*', { count: 'exact' }).order('status', { ascending: true }).order('last_seen', { ascending: false }).range(0, PAGE - 1),
      supabase.from('algorithm_versions').select('*').limit(500),
      supabase.rpc('owner_listing_counts', { p_from: range.from != null ? iso(range.from) : null, p_to: range.to != null ? iso(range.to) : null }),
    ]);
    const err = [rec, fu, fl, rn, eg, cf, av, lc].find(r => r.error);
    if (err) { setSt({ status: missing(err.error) ? 'missing' : 'error', error: err.error.message }); return; }
    setSt({ status: 'ok', records: rec.data || [], followups: fu.data || [], flags: fl.data || [], runs: rn.data || [], examples: (eg.data && eg.data[0]) || null,
      conflicts: cf.data || [], conflictTotal: cf.count == null ? (cf.data || []).length : cf.count, versions: av.data || [], listings: lc.data || null });
  }, [d.session, range.from, range.to, range.error]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const more = async () => {
    const r = await supabase.from('printing_conflicts').select('*').order('status', { ascending: true }).order('last_seen', { ascending: false }).range(st.conflicts.length, st.conflicts.length + PAGE - 1);
    if (r.error) { toast(r.error.message); return; }
    setSt(s => ({ ...s, conflicts: [...s.conflicts, ...(r.data || [])] }));
  };

  const ok = st.status === 'ok' && !range.error;
  const m = useMemo(() => {
    if (!ok) return null;
    const recs = st.records.filter(r => within(r.published_at, range));
    return { recs, top: summary(recs, st.followups, st.flags, { horizon, kind: 'top', now }), all: summary(recs, st.followups, st.flags, { horizon, kind: '', now }),
      runs: runSum(st.runs), usage: usageSum(st.runs), conflicts: conflictSum(st.conflicts), history: history(st.records, st.followups, horizon), versions: versionsNow(st.versions) };
  }, [st, ok, horizon, range.from, range.to]);

  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={{ padding: 18, paddingTop: 8, paddingBottom: 60, gap: 14, width: '100%', maxWidth: 980, alignSelf: 'center' }}>
      <View style={{ gap: 4 }}>
        <T w="bold" size={28}>Owner dashboard</T>
        <T mute size={14}>How the recommendations, the deal pipeline and the prices behind them are doing. Only your account can see this. Times are Melbourne time.</T>
      </View>
      {st.status === 'loading' ? <Loading rows={5} /> : null}
      {st.status === 'signedout' ? <Panel><T>Sign in with the owner account to see this.</T><Button onPress={() => router.push({ pathname: '/account', params: { back: '1' } })}>Sign in</Button></Panel> : null}
      {st.status === 'notowner' ? <Panel><T testID="owner-denied">Only the owner can see this page.</T></Panel> : null}
      {st.status === 'missing' ? <Panel><T w="semi" testID="owner-missing">One step first</T><T mute size={14}>{`Run ${SQL_FILE} in Supabase → SQL Editor, then come back. It is the one file for upgrades 6A and 6B. Nothing is recorded until it has been run.`}</T><Button ghost onPress={load}>Check again</Button></Panel> : null}
      {st.status === 'error' ? <Panel><T w="semi">Couldn’t load it</T><T mute size={13}>{st.error}</T><Button ghost onPress={load}>Try again</Button></Panel> : null}

      {st.status === 'ok' || st.status === 'range' ? <Panel>
        <Choice style={{ flexBasis: 'auto' }} label="Period" value={preset} onChange={setPreset} options={PRESETS} />
        {preset === 'custom' ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          <Field label="From (YYYY-MM-DD)" value={custom.from} onChangeText={v => setCustom(x => ({ ...x, from: v.trim() }))} placeholder="2026-12-01" autoCapitalize="none" />
          <Field label="To (YYYY-MM-DD)" value={custom.to} onChangeText={v => setCustom(x => ({ ...x, to: v.trim() }))} placeholder="2026-12-20" autoCapitalize="none" />
        </View> : null}
        {range.error ? <T size={13} testID="owner-range-error" style={{ color: c.gold }}>{range.error}</T> : null}
        <Choice style={{ flexBasis: 'auto' }} label="Section" value={section} onChange={setSection} options={SECTIONS} />
      </Panel> : null}

      {m ? <>
        {section === 'overview' ? <Overview m={m} st={st} go={setSection} /> : null}
        {section === 'picks' ? <Picks m={m} horizon={horizon} setHorizon={setHorizon} /> : null}
        {section === 'funnel' ? <Funnel m={m} st={st} /> : null}
        {section === 'pricing' ? <Pricing m={m} horizon={horizon} setHorizon={setHorizon} /> : null}
        {section === 'sources' ? <PriceSources /> : null}
        {section === 'conflicts' ? <Conflicts m={m} st={st} more={more} reload={load} /> : null}
        {section === 'usage' ? <Usage m={m} st={st} /> : null}
        {section === 'history' ? <History m={m} horizon={horizon} setHorizon={setHorizon} /> : null}
        {section === 'later' ? <Later /> : null}
      </> : null}
    </ScrollView>
  );
}

function Big({ label, value, sub, tone, id }) {
  const c = useTheme();
  return (
    <View testID={id} style={{ flexGrow: 1, flexBasis: 190, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: c.line, gap: 2 }}>
      <T mute size={12.5}>{label}</T><T w="bold" size={24} style={tone ? { color: tone } : null}>{String(value)}</T><T mute size={12}>{sub}</T>
    </View>
  );
}
function Row({ label, value, sub, tone }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 28 }}>
      <T size={14} style={{ flex: 1 }}>{label}</T>
      <View style={{ alignItems: 'flex-end', maxWidth: '55%' }}><T w="bold" size={15} style={tone ? { color: tone } : null}>{String(value)}</T>{sub ? <T mute size={11.5} style={{ textAlign: 'right' }}>{sub}</T> : null}</View>
    </View>
  );
}
const Rate = ({ label, r, tone }) => <Row label={label} value={share(r)} sub={of(r)} tone={tone && r.n ? tone : null} />;
function Small({ s }) {
  const c = useTheme();
  return s.smallSample ? <T size={12.5} testID="owner-small-sample" style={{ color: c.gold }}>{`Small sample: only ${s.assessed} assessed. Rates from fewer than ${SMALL_SAMPLE} can swing on one or two results; don’t read them as a track record yet.`}</T> : null;
}
const HorizonPick = ({ horizon, setHorizon }) => <Choice style={{ flexBasis: 'auto' }} label="Measured after" value={horizon} onChange={setHorizon} options={HORIZONS.map(h => [h, horizonLabel(h)])} />;

function Overview({ m, st, go }) {
  const c = useTheme(), r = m.runs, a = m.all;
  const newest = st.runs[0];
  return (<>
    <View testID="owner-overview" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
      <Big id="ov-published" label="Recommendations published" value={N(a.total)} sub={`${N(m.top.total)} Top Pick · ${N(a.total - m.top.total)} Solid value`} />
      <Big id="ov-assessed" label="Assessed" value={N(a.assessed)} sub={`of ${N(a.total)} published · ${N(a.awaiting)} awaiting · ${N(a.insufficient)} too few later sales`} />
      <Big id="ov-new" label="New eBay listings looked at" value={N(r.fresh)} sub={r.fresh == null ? 'not recorded in this period' : `from ${N(r.runsWithNew)} run${r.runsWithNew === 1 ? '' : 's'} · ${N(r.results)} search results in all`} />
      <Big id="ov-conflicts" label="Open printing conflicts" value={N(m.conflicts.open)} tone={m.conflicts.live ? c.down : null}
        sub={m.conflicts.open ? `${N(m.conflicts.live)} still counted in a card page price · ${N(m.conflicts.held)} already on hold` : 'none on record'} />
    </View>
    <Panel title="Now">
      <Row label="Last deal run" value={newest ? auTime(newest.run_at) : '–'} sub={newest ? `${N(newest.populations && newest.populations.unique)} listings looked at · ${newest.seconds == null ? '–' : Math.round(newest.seconds) + ' s'}` : 'no run recorded in this period'} />
      <Row label="Live after that run" value={Object.keys(r.accepted).length ? Object.entries(r.accepted).map(([k, n]) => `${n} ${String(FUNNEL_ACCEPTED[k] || k).replace('Accepted as ', '').toLowerCase()}`).join(' · ') : '–'} />
      <Row label="Confirmed incorrect matches" value={N(a.printingErrors.n)} sub={`of ${N(a.total)} published`} tone={a.printingErrors.n ? c.down : null} />
      {a.wrongHighConfidence ? <T size={12.5} style={{ color: c.down }}>{`${a.wrongHighConfidence} high-confidence recommendation${a.wrongHighConfidence === 1 ? ' was' : 's were'} confirmed wrong.`}</T> : null}
    </Panel>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      <Chip onPress={() => go('funnel')}>Why listings don’t become deals</Chip><Chip onPress={() => go('conflicts')}>Printing conflicts</Chip><Chip onPress={() => router.push('/picks')}>Every recommendation, one by one</Chip>
    </View>
  </>);
}

function Picks({ m, horizon, setHorizon }) {
  const c = useTheme(), s = m.top, all = m.all;
  return (<>
    <Panel><HorizonPick horizon={horizon} setHorizon={setHorizon} /><Small s={s} /></Panel>
    {s.total === 0 ? <Panel><T w="semi" testID="owner-picks-empty">No Top Pick was published in this period</T><T mute size={13}>A record is written when a Top Pick goes live. Nothing is shown until there is one.</T></Panel> : <>
      <View testID="owner-picks" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        <Big label="Top Picks published" value={N(s.total)} sub={`${N(s.eligible)} old enough for ${horizonLabel(horizon)}`} />
        <Big label="Assessable" value={N(s.assessed)} sub={`of ${N(s.total)} published`} />
        <Big label="Median net return" value={A(s.medianNet)} sub={`hypothetical, after costs · ${N(s.assessed)} assessed`} />
        <Big label="Median saving claimed" value={A(s.medianSavings)} sub={`at publication · all ${N(s.total)} published`} />
      </View>
      <Panel title={`Outcomes at ${horizonLabel(horizon)}`}>
        <Rate label="Later sales above purchase cost" r={s.aboveCost} tone={c.up} />
        <Rate label="Later sales below purchase cost" r={s.belowCost} tone={c.down} />
        <Rate label="Positive net return after fees and postage" r={s.positiveNet} tone={c.up} />
        <Row label="Pending assessment" value={N(s.awaiting)} sub={`of ${N(s.total)} published`} />
        <Row label="Too few later sales to say" value={N(s.insufficient)} sub={`of ${N(s.total)} published`} />
        <Rate label="Confirmed incorrect matches" r={s.printingErrors} tone={c.down} />
        <Row label="Average evidence confidence" value={s.avgEvidence == null ? '–' : `${s.avgEvidence} / 100`} sub={`across ${N(s.assessed)} assessed`} />
        <T mute size={12}>These are what the market did for a buyer who paid the listed price. Nobody’s actual purchase or resale is recorded, and a listing that disappeared is never counted as sold. Failed recommendations stay in every figure.</T>
      </Panel>
      <Panel title="Best and worst">
        <Row label="Best net outcome" value={s.best ? A(s.best.net) : '–'} sub={s.best ? s.best.title : 'nothing assessed yet'} tone={s.best && s.best.net > 0 ? c.up : null} />
        <Row label="Worst net outcome" value={s.worst ? A(s.worst.net) : '–'} sub={s.worst ? s.worst.title : 'nothing assessed yet'} tone={s.worst && s.worst.net < 0 ? c.down : null} />
      </Panel>
    </>}
    <Panel title="Solid value and Top Pick together">
      <Row label="Published" value={N(all.total)} /><Row label="Assessable" value={N(all.assessed)} sub={`of ${N(all.total)} published`} />
      <Rate label="Above purchase cost" r={all.aboveCost} /><Rate label="Positive net return" r={all.positiveNet} />
      <Button ghost icon="list-outline" onPress={() => router.push('/picks')}>Open every recommendation (flag, export, breakdowns by version)</Button>
    </Panel>
  </>);
}

function Pricing({ m, horizon, setHorizon }) {
  const c = useTheme(), s = m.all;
  return (<>
    <Panel><HorizonPick horizon={horizon} setHorizon={setHorizon} /><Small s={s} /></Panel>
    <Panel title="How close the value at publication was to later sales">
      {s.assessed === 0 ? <T mute size={13} testID="owner-pricing-empty">No recommendation in this period has enough later sales yet, so there is nothing to measure the valuation against.</T> : <>
        <Row label="Typical miss (median, either direction)" value={s.medianAbsError == null ? '–' : `${Math.round(s.medianAbsError * 10) / 10}%`} sub={`across ${N(s.assessed)} assessed`} />
        <Row label="Mean miss in dollars" value={A(s.meanAbsErrorAud)} sub={`across ${N(s.assessed)} assessed`} />
        <Row label="Direction (median)" value={pct(s.medianError)} sub="plus = valued too high" />
        <Row label="Largest overvaluation" value={s.largestOver ? pct(s.largestOver.pct) : '–'} sub={s.largestOver ? `${s.largestOver.title} · valued ${A(s.largestOver.worth)}, later ${A(s.largestOver.median)}` : 'none valued too high'} tone={s.largestOver ? c.down : null} />
        <Row label="Largest undervaluation" value={s.largestUnder ? pct(s.largestUnder.pct) : '–'} sub={s.largestUnder ? `${s.largestUnder.title} · valued ${A(s.largestUnder.worth)}, later ${A(s.largestUnder.median)}` : 'none valued too low'} />
      </>}
      <T mute size={12}>Only recommended cards are measured here: later sales of the same exact printing, never the sales that supported the pick. It says nothing yet about cards that were never recommended.</T>
    </Panel>
    <Panel title="Versions in force">
      {m.versions.length ? m.versions.map(v => <Row key={v.component} label={v.label || v.component} value={v.version} sub={`since ${auTime(v.first_seen, false)}${v.earlier ? ` · ${v.earlier} earlier version${v.earlier === 1 ? '' : 's'}` : ''}`} />)
        : <T mute size={13}>No version recorded yet. The deal job records them on its next run.</T>}
      <T mute size={12}>Outcomes are split by version on the recommendations page. A version with more recommendations is not better for that alone.</T>
    </Panel>
  </>);
}

function Funnel({ m, st }) {
  const c = useTheme(), r = m.runs;
  const [open, setOpen] = useState(null);
  const rows = newRows(r, FUNNEL_REASONS), eg = (st.examples && st.examples.examples) || {}, lc = st.listings;
  return (<>
    <Panel title="Four different counts">
      {r.runs === 0 ? <T mute size={13} testID="owner-funnel-empty">No deal run is recorded in this period. One row is written per run once the SQL has been run.</T> : <>
        <Row label="Search results" value={N(r.results)} sub={`${N(r.runs)} run${r.runs === 1 ? '' : 's'}, repeats included`} />
        <Row label="The same listing twice in one run" value={N(r.duplicates)} sub={`of ${N(r.results)} search results`} />
        <Row label="Listings looked at, run by run" value={N(r.uniqueRuns)} sub="a listing seen in 40 runs counts 40 times" />
        <Row label="New listings (never returned before)" value={N(r.fresh)} sub={r.fresh == null ? 'not recorded' : `${N(r.seenBefore)} of ${N(r.uniqueKnown)} looks were at listings already seen (${N(r.runsWithNew)} of ${N(r.runs)} runs could tell)`} />
        {lc ? <Row label="Different listings first seen in this period" value={N(lc.first_seen_in_period)} sub={`${N(lc.rechecked)} looked at more than once · ${N(lc.checks)} looks in all · kept ${lc.keep_days} days`} /> : null}
        {r.feed ? <Row label="In the saved feed after the last run" value={N(r.feed.total)} sub={`${N(r.feed.fresh)} found that run · ${N(r.feed.retained)} kept from earlier runs`} /> : null}
        <T mute size={12}>Kept apart on purpose: a share of new listings is never worked out against search results or repeat looks.</T>
      </>}
    </Panel>
    <Panel title="Where new listings stop">
      {r.fresh == null ? <T mute size={13}>Not recorded for this period.</T> : r.fresh === 0 ? <T mute size={13}>No new listing in this period.</T> : <>
        <T mute size={12.5}>{`${N(r.fresh)} listings no earlier run had returned. Each is counted once, at the first check that stopped it; ${N(r.fresh - rows.reduce((a, x) => a + x.r.n, 0))} got past every check in the search step.`}</T>
        {rows.map(x => (
          <View key={x.code} testID={`owner-funnel-${x.code}`} style={{ gap: 4, paddingVertical: 4 }}>
            <Pressable onPress={() => setOpen(open === x.code ? null : x.code)} accessibilityRole="button" aria-expanded={open === x.code} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 36 }}>
              <View style={{ flex: 1 }}><T size={14}>{x.label}</T><T mute size={11.5}>{`${of(x.r)} new listings`}</T></View>
              <T w="bold" size={15}>{share(x.r)}</T><Ionicons name={open === x.code ? 'chevron-up' : 'chevron-down'} size={15} color={c.mute} />
            </Pressable>
            {SAFETY.has(x.code) ? <T size={12} style={{ color: c.gold }}>Printing safety check: kept strict whatever the count.</T> : null}
            {open === x.code ? <View style={{ gap: 8, paddingLeft: 8 }}>
              {(eg[x.code] || []).length ? eg[x.code].map(e => (
                <View key={e.id} style={{ gap: 2 }}>
                  <T size={13}>{e.title}</T>
                  <T mute size={12}>{[e.total != null ? A(e.total) : null, e.why || FUNNEL_REASONS[x.code]].filter(Boolean).join(' · ')}</T>
                  {itemUrl(e.id) ? <Pressable onPress={() => Linking.openURL(itemUrl(e.id))} accessibilityRole="link"><T size={12.5} w="semi" style={{ color: c.accent }}>Open on eBay</T></Pressable> : null}
                </View>
              )) : <T mute size={12}>No example from the last run for this one.</T>}
              {(eg[x.code] || []).length ? <T mute size={11.5}>{`Examples from the run at ${auTime(st.examples.run_at)}.`}</T> : null}
            </View> : null}
          </View>
        ))}
      </>}
    </Panel>
    <Panel title="After the search step">
      <T mute size={13}>Sales evidence, price spread, photo match, discount, approval and the rest are judged on the saved feed, listing by listing, with your “rightly rejected / too strict” reviews.</T>
      <Button ghost icon="funnel-outline" onPress={() => router.push('/picks')}>Open the feed’s rejection reasons</Button>
    </Panel>
  </>);
}

function Conflicts({ m, st, more, reload }) {
  const c = useTheme(), s = m.conflicts;
  const [show, setShow] = useState('open'), [open, setOpen] = useState(null), [deciding, setDeciding] = useState(null);
  const rows = conflictOrder(st.conflicts).filter(x => (show === 'open' ? isOpen(x) : show === 'settled' ? !isOpen(x) : true));
  return (<>
    <Panel>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        <Big id="cf-open" label="Open" value={N(s.open)} sub={`of ${N(st.conflictTotal)} on record${st.conflicts.length < st.conflictTotal ? ` (${st.conflicts.length} loaded)` : ''}`} />
        <Big id="cf-live" label="Still counted in a card page price" value={N(s.live)} tone={s.live ? c.down : null} sub="recommendations on these cards are held back" />
        <Big id="cf-held" label="Already on hold" value={N(s.held)} sub="left out of Market intelligence values" />
      </View>
      <Choice style={{ flexBasis: 'auto' }} label="Show" value={show} onChange={setShow} options={[['open', 'Open'], ['settled', 'Settled'], ['all', 'All']]} />
      <T mute size={12}>The same eBay sale filed under more than one printing, or a graded sale in a raw price. The sales themselves are never deleted; a resolution is a note beside them.</T>
    </Panel>
    {rows.length === 0 ? <Panel><T mute size={13} testID="owner-conflicts-empty">{st.conflictTotal ? 'Nothing in this list.' : 'No conflict has been recorded. The audit runs after each sold-price update.'}</T></Panel> : null}
    {rows.map(x => {
      const big = impactOf(x), on = open === x.conflict_key;
      return (
        <Panel key={x.conflict_key} style={{ gap: 8 }}>
          <Pressable testID={`conflict-${x.conflict_key}`} onPress={() => setOpen(on ? null : x.conflict_key)} accessibilityRole="button" aria-expanded={on} style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
            <View style={{ flex: 1, gap: 2 }}>
              <T w="semi" size={14}>{CONFLICT_KINDS[x.kind] || x.kind}</T>
              <T size={13}>{(x.cards || []).map(k => [k.num, k.name].filter(Boolean).join(' ') || k.key).join('  ·  ')}</T>
              <T mute size={12}>{[PIPELINES[x.pipeline] || x.pipeline, `${N(x.sale_count)} sale${x.sale_count === 1 ? '' : 's'}`, big == null ? 'impact can’t be sized' : `moves a median by up to ${big}%`, x.quarantined ? 'on hold' : 'counted now'].join(' · ')}</T>
            </View>
            <T size={12.5} w="semi" style={{ color: isOpen(x) ? (x.quarantined ? c.mute : c.down) : c.up }}>{CONFLICT_STATUS[x.status] || x.status}</T>
          </Pressable>
          {on ? <View style={{ gap: 8 }}>
            {(x.cards || []).map(k => {
              const i = (x.impact || {})[k.key] || {};
              return (
                <View key={k.key} style={{ gap: 1, paddingTop: 6, borderTopWidth: 1, borderTopColor: c.line }}>
                  <T size={13} w="semi">{[k.num, k.name].filter(Boolean).join(' ') || k.key}</T>
                  <T mute size={12}>{[k.set, k.rarity, k.lang === 'ja' ? 'Japanese' : k.lang === 'en' ? 'English' : null, k.key].filter(Boolean).join(' · ')}</T>
                  <T size={12.5}>{i.with == null && i.without == null ? 'No priced sales to compare.' : `Median with these sales US$${i.with ?? '–'} (${N(i.n_with)}), without US$${i.without ?? '–'} (${N(i.n_without)})${i.pct != null ? `: ${pct(i.pct)}` : ''}`}</T>
                  {/^[tj]:/.test(k.key) && !/^t:x-/.test(k.key) ? <Pressable onPress={() => router.push(`/card/${encodeURIComponent(k.key)}`)} accessibilityRole="link"><T size={12.5} w="semi" style={{ color: c.accent }}>Open the card page</T></Pressable> : null}
                </View>
              );
            })}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {(x.sale_ids || []).slice(0, 12).map(id => <Chip key={id} onPress={() => Linking.openURL(`https://www.ebay.com/itm/${id}`)}>{`Sale ${id}`}</Chip>)}
              {x.sale_count > 12 ? <T mute size={12}>{`and ${x.sale_count - 12} more`}</T> : null}
            </View>
            <T size={12.5}>{`Suggested: ${x.recommended || '–'}`}</T>
            <T mute size={12}>{`First seen ${auTime(x.first_seen, false)} · last seen ${auTime(x.last_seen, false)}${x.note ? ` · your note: ${x.note}` : ''}${x.resolved_at ? ` · settled ${auTime(x.resolved_at)}` : ''}`}</T>
            <Button small ghost onPress={() => setDeciding(x)}>{isOpen(x) ? 'Record what you found' : 'Change the resolution'}</Button>
          </View> : null}
        </Panel>
      );
    })}
    {st.conflicts.length < st.conflictTotal ? <Button ghost onPress={more}>{`Load more (${st.conflictTotal - st.conflicts.length} left)`}</Button> : null}
    <ResolveSheet row={deciding} onClose={() => setDeciding(null)} done={() => { setDeciding(null); reload(); }} />
  </>);
}

function ResolveSheet({ row, onClose, done }) {
  const [status, setStatus] = useState('resolved'), [note, setNote] = useState(''), [busy, setBusy] = useState(false);
  const save = async () => {
    if (['resolved', 'not_a_conflict'].includes(status) && !note.trim()) { toast('Say what you found'); return; }
    setBusy(true);
    const r = await supabase.rpc('resolve_conflict', { p_key: row.conflict_key, p_status: status, p_note: note.trim() || null });
    setBusy(false);
    if (r.error) { toast(r.error.message); return; }
    toast('Saved. The sales themselves are unchanged.'); setNote(''); done();
  };
  return (
    <Sheet open={!!row} onClose={onClose} title="Record a resolution">
      {row ? <View style={{ gap: 12, paddingBottom: 12 }}>
        <T size={13.5} w="semi">{(row.cards || []).map(k => [k.num, k.name].filter(Boolean).join(' ') || k.key).join('  ·  ')}</T>
        <Choice style={{ flexBasis: 'auto' }} label="Status" value={status} onChange={setStatus} options={[['investigating', 'Investigating'], ['resolved', 'Resolved'], ['not_a_conflict', 'Not a conflict'], ['open', 'Back to open']]} />
        <Field label="What you found" value={note} onChangeText={setNote} placeholder="e.g. both sales are the alt art; moved by the next sold-price update" multiline />
        <T mute size={12}>Settling a conflict lets recommendations on these cards through again. If new shared sales turn up later it comes back as reopened. Every decision is kept in a log.</T>
        <Button disabled={busy} onPress={save}>Save</Button>
      </View> : null}
    </Sheet>
  );
}

function Usage({ m, st }) {
  const c = useTheme(), u = m.usage, sd = u.soldDay;
  return (<>
    <Panel title="Measured by the deal job">
      {u.runs === 0 ? <T mute size={13} testID="owner-usage-empty">No run with usage is recorded in this period.</T> : <>
        {USAGE.map(([k, label]) => <Row key={k} label={label} value={N(u.totals[k])} sub={`${N(u.runs)} run${u.runs === 1 ? '' : 's'}`} />)}
        <Row label="Job time" value={`${N(Math.round(u.seconds / 60))} min`} sub={`${N(Math.round(u.seconds / u.runs))} s a run on average`} />
        <Row label="Runs that used every photo check allowed" value={N(u.photoCapHit)} sub={`of ${N(u.runs)} runs`} />
        {st.runs.length >= RUN_LIMIT ? <T size={12} style={{ color: c.gold }}>{`Showing the newest ${N(RUN_LIMIT)} runs of this period.`}</T> : null}
      </>}
      <T mute size={12}>Counts the job made itself. Nothing here is an estimate, and no dollar cost is shown: provider prices aren’t recorded.</T>
    </Panel>
    <Panel title="CompsAPI sold searches for deal checks, latest day">
      {sd ? <>
        <Row label={`Used on ${sd.day}`} value={share(sd)} sub={`${N(sd.used)} of ${N(sd.cap)} allowed a day`} tone={sd.level === 95 ? c.down : sd.level ? c.gold : null} />
        {sd.level ? <T size={12.5} testID="owner-budget-warning" style={{ color: sd.level === 95 ? c.down : c.gold }}>{`Past ${sd.level}% of the day’s allowance. Checks stop at the cap; no rule is relaxed to make up for it.`}</T> : null}
        <T mute size={12}>{`Warnings at ${[...BUDGET_STEPS].reverse().join('%, ')}% of the allowance set in ebay_value.py (CHECKS_PER_DAY).`}</T>
      </> : <T mute size={13}>Not recorded in this period.</T>}
    </Panel>
  </>);
}

function History({ m, horizon, setHorizon }) {
  const h = m.history;
  return (
    <Panel title="Month by month (all time)">
      <HorizonPick horizon={horizon} setHorizon={setHorizon} />
      {h.length === 0 ? <T mute size={13} testID="owner-history-empty">No recommendation has been recorded yet.</T> : <>
        <View style={{ flexDirection: 'row', gap: 6 }}>{['Month', 'Published', 'Top', 'Solid', 'Assessed', 'Above cost', 'Unresolved'].map((x, i) => <T key={i} mute size={11.5} style={{ flex: i ? 1 : 1.3 }}>{x}</T>)}</View>
        {h.map(g => (
          <View key={g.month} testID={`owner-history-${g.month}`} style={{ flexDirection: 'row', gap: 6, minHeight: 26, alignItems: 'center' }}>
            <T size={13} w="semi" style={{ flex: 1.3 }}>{g.month}</T><T size={13} style={{ flex: 1 }}>{N(g.published)}</T><T size={13} style={{ flex: 1 }}>{N(g.top)}</T><T size={13} style={{ flex: 1 }}>{N(g.solid)}</T>
            <T size={13} style={{ flex: 1 }}>{N(g.assessed)}</T><T size={13} style={{ flex: 1 }}>{g.assessed ? `${share(g.aboveRate)} (${of(g.aboveRate)})` : '–'}</T><T size={13} style={{ flex: 1 }}>{N(g.unresolved)}</T>
          </View>
        ))}
      </>}
      <T mute size={12}>By Melbourne calendar month of publication. Unresolved = not yet due, waiting for later sales, or closed with too few.</T>
    </Panel>
  );
}

function Later() {
  return (
    <Panel title="Not built yet">
      <T size={13.5} testID="owner-later">These parts of the brief have no data behind them yet, so nothing is shown rather than a placeholder figure:</T>
      {['Missing price recovery centre and its queue', 'Filter impact simulator', 'Scanner accuracy', 'Report a problem buttons and the moderation queue', 'Automatic quality warnings (beyond the conflict hold and the budget warning)',
        'Usage of GitHub Actions, Supabase and Cloudflare R2, and dollar costs', 'Replaying old data through two algorithm versions'].map(x => <T key={x} mute size={13}>{`•  ${x}`}</T>)}
    </Panel>
  );
}

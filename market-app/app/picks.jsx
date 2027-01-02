// Top Pick accuracy and the deal rejection funnel (upgrade 6, 20 Dec 2026). Owner only.
// The tables behind it (pick_records, pick_followups, pick_flags, deal_funnel_days, deal_funnel_reviews) can be read
// only by the owner: the database refuses everyone else (supabase/2026-12-20-market-intelligence.sql), so hiding
// this page is not what protects it. Flags and reviews go through flag_pick() / review_rejection(), which check the
// owner again on the server. The original record is never changed: a flag is a new row beside it.
// All the maths is src/pickstats.js (tests/pick-stats.mjs). Every percentage here shows what it is a share of.
import { Unfold } from '../src/fx';
import React, { useCallback, useMemo, useState } from 'react';
import { Linking, Pressable, ScrollView, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { supabase, useData } from '../src/data';
import { CARD, useTheme } from '../src/theme';
import { Button, Chip, Choice, Field, Loading, Panel, Sheet, T } from '../src/ui';
import { toast } from '../src/toast';
import { saveFile } from '../src/csv';
import { FUNNEL_ACCEPTED, FUNNEL_REASONS, FUNNEL_STAGES, GROUPS, HORIZONS, OUTCOMES, SAFETY, SMALL_SAMPLE, funnelRows, funnelSum, inRange, overStrict, horizonLabel, rate, summary, toCsv } from '../src/pickstats';

const COLS = 'id,rec_key,kind,listing_id,printing_key,num,lang,condition,published_at,title,url,price,post,gst,total,worth,savings,pct_under,resale_profit,resale_claimed,confidence,confidence_band,sold_n,algo,tier,rarity,liquidity';
const RANGES = [[7, 'Last 7 days'], [30, 'Last 30 days'], [90, 'Last 90 days'], [0, 'All time']];
const KINDS = [['top', 'Top Pick'], ['solid', 'Solid value'], ['', 'Both']];
const FLAGS = [['incorrect_printing', 'Incorrect printing'], ['wrong_language', 'Wrong language'], ['wrong_condition', 'Wrong condition'], ['bad_valuation', 'Bad valuation'], ['other', 'Other']];
const A = v => { if (v == null) return '–'; const dp = Math.abs(v) >= 100 ? 0 : 2; return (v < 0 ? '−' : '') + 'A$' + Math.abs(Number(v)).toLocaleString('en-AU', { maximumFractionDigits: dp, minimumFractionDigits: dp }); };
const share = r => (r.of ? `${r.pct}%` : '–');
const of = r => `${r.n} of ${r.of}`;
const egUrl = id => { const m = /(\d{9,})/.exec(String(id || '')); return m ? `https://www.ebay.com.au/itm/${m[1]}` : null; };
const missing = e => !!e && (e.code === '42P01' || e.code === 'PGRST205' || e.code === 'PGRST202' || /does not exist|could not find/i.test(e.message || ''));

export default function Picks() {
  const d = useData(), c = useTheme();
  const [st, setSt] = useState({ status: 'loading' });
  const [days, setDays] = useState(0), [horizon, setHorizon] = useState(30), [kind, setKind] = useState('top');   // all time: a 30-day outcome needs a pick at least 30 days old
  const [flagging, setFlagging] = useState(null);
  const load = useCallback(async () => {
    if (!supabase || !d.session) { setSt({ status: 'signedout' }); return; }
    const who = await supabase.rpc('am_owner');
    if (who.error) { setSt({ status: 'error', error: who.error.message }); return; }
    if (!who.data || !who.data.owner) { setSt({ status: 'notowner' }); return; }
    const [rec, fu, fl, fd, rv] = await Promise.all([
      supabase.from('pick_records').select(COLS).order('published_at', { ascending: false }).limit(5000),
      supabase.from('pick_followups').select('*').limit(20000),
      supabase.from('pick_flags').select('*').order('flagged_at', { ascending: true }).limit(5000),
      supabase.from('deal_funnel_days').select('*').order('day', { ascending: false }).limit(120),
      supabase.from('deal_funnel_reviews').select('listing_id,reason,verdict,reviewed_at').limit(5000),
    ]);
    const err = [rec, fu, fl, fd, rv].find(r => r.error);
    if (err) { setSt({ status: missing(err.error) ? 'missing' : 'error', error: err.error.message }); return; }
    setSt({ status: 'ok', records: rec.data || [], followups: fu.data || [], flags: fl.data || [], funnel: fd.data || [], reviews: rv.data || [] });
  }, [d.session]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const now = Date.now();
  const s = useMemo(() => (st.status === 'ok' ? summary(st.records, st.followups, st.flags, { horizon, days, kind, now }) : null), [st, horizon, days, kind]);
  const exportCsv = async () => {
    const recs = inRange(st.records.filter(r => !kind || r.kind === kind), days, now);
    const ok = await saveFile(`onemate-top-pick-record-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(recs, st.followups, st.flags));
    if (!ok) toast('Export works on the website');
  };

  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={{ padding: 18, paddingTop: 8, paddingBottom: 60, gap: 14, width: '100%', maxWidth: 900, alignSelf: 'center' }}>
      <View style={{ gap: 4 }}>
        <T w="bold" size={28}>Top Pick accuracy</T>
        <T mute size={14}>Every recommendation OneMate published, and what the same card went on to sell for. Only your account can see this.</T>
      </View>
      {st.status === 'loading' ? <Loading rows={5} /> : null}
      {st.status === 'signedout' ? <Panel><T>Sign in with the owner account to see this.</T><Button onPress={() => router.push({ pathname: '/account', params: { back: '1' } })}>Sign in</Button></Panel> : null}
      {st.status === 'notowner' ? <Panel><T testID="picks-denied">Only the owner can see this page.</T></Panel> : null}
      {st.status === 'missing' ? <Panel><T w="semi">One step first</T><T mute size={14}>Run supabase/2026-12-20b-owner-intelligence.sql in Supabase → SQL Editor, then come back. Nothing is recorded until it has been run.</T><Button ghost onPress={load}>Check again</Button></Panel> : null}
      {st.status === 'error' ? <Panel><T w="semi">Couldn’t load it</T><T mute size={13}>{st.error}</T><Button ghost onPress={load}>Try again</Button></Panel> : null}

      {s ? <>
        <Panel>
          <Choice style={{ flexBasis: 'auto' }} label="Published" value={days} onChange={setDays} options={RANGES} />
          <Choice style={{ flexBasis: 'auto' }} label="Measured after" value={horizon} onChange={setHorizon} options={HORIZONS.map(h => [h, horizonLabel(h)])} />
          <Choice style={{ flexBasis: 'auto' }} label="Recommendations" value={kind} onChange={setKind} options={KINDS} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
            <Button small ghost icon="download-outline" onPress={exportCsv}>Export CSV</Button>
            <T mute size={12} style={{ flex: 1, minWidth: 200 }}>Outcomes are what the market did for a buyer who paid the listed price. Nobody’s real purchase or resale is recorded.</T>
          </View>
        </Panel>

        {s.total === 0 ? <Panel><T w="semi" testID="picks-empty">No recommendations recorded in this period</T><T mute size={13}>A record is written when a Top Pick or Solid value listing goes live. The first results appear 7 days after that.</T></Panel> : <>
          <View testID="picks-headline" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            <Big label="Published" value={s.total} sub={`${s.eligible} old enough to assess at ${horizonLabel(horizon)}`} />
            <Big label="Assessed" value={s.assessed} sub={`${s.awaiting} awaiting evidence · ${s.insufficient} with too few later sales`} />
            <Big label="Median net outcome" value={s.medianNet == null ? '–' : A(s.medianNet)} sub={`after costs, across ${s.assessed} assessed`} />
            <Big label="Median valuation error" value={s.medianError == null ? '–' : `${s.medianError > 0 ? '+' : ''}${Math.round(s.medianError * 10) / 10}%`} sub={s.medianAbsError == null ? 'over = we valued it too high' : `size of a typical miss: ${Math.round(s.medianAbsError * 10) / 10}%`} />
          </View>
          <Panel title={`Outcomes at ${horizonLabel(horizon)}`}>
            {s.smallSample ? <T size={12.5} testID="picks-small-sample" style={{ color: c.gold }}>{`Small sample: only ${s.assessed} assessed. Rates from fewer than ${SMALL_SAMPLE} can swing on one or two results.`}</T> : null}
            <Rate label="Above purchase cost (supported value)" r={s.aboveCost} tone={c.up} />
            <Rate label="Approximately break-even" r={s.breakEven} />
            <Rate label="Below purchase cost" r={s.belowCost} tone={c.down} />
            <Rate label="Kept the original discount" r={s.keptDiscount} />
            <Rate label="Printing identification errors (flagged by you)" r={s.printingErrors} tone={s.printingErrors.n ? c.down : null} />
            <T mute size={12}>Shares are of assessed recommendations, except printing errors, which are of all published. Awaiting and too-few-sales recommendations are counted below, never inside a percentage.</T>
          </Panel>

          {GROUPS.map(([k, title]) => (
            <Panel key={k} title={title}>
              <View style={{ flexDirection: 'row', gap: 6 }}>{['', 'Published', 'Assessed', 'Above cost', 'Below cost', 'Median net'].map((h, i) => <T key={i} mute size={11.5} style={{ flex: i ? 1 : 1.6 }}>{h}</T>)}</View>
              {s.by[k].map(g => (
                <View key={g.name} style={{ flexDirection: 'row', gap: 6, minHeight: 26, alignItems: 'center' }}>
                  <T size={13} w="semi" style={{ flex: 1.6 }}>{g.name}</T>
                  <T size={13} style={{ flex: 1 }}>{String(g.total)}</T>
                  <T size={13} style={{ flex: 1 }}>{String(g.assessed)}</T>
                  <T size={13} style={{ flex: 1 }}>{g.assessed ? `${share(g.aboveCost)} (${of(g.aboveCost)})` : '–'}</T>
                  <T size={13} style={{ flex: 1 }}>{g.assessed ? `${share(g.belowCost)} (${of(g.belowCost)})` : '–'}</T>
                  <T size={13} style={{ flex: 1 }}>{g.medianNet == null ? '–' : A(g.medianNet)}</T>
                </View>
              ))}
            </Panel>
          ))}

          <Panel title={`Unresolved (${s.unresolved.length})`}>
            <T mute size={12.5}>Not yet old enough, still waiting for 3 later sales, or closed with too few. None of these count towards the percentages above.</T>
            {s.unresolved.slice(0, 40).map(l => <Line key={l.r.id} l={l} onFlag={setFlagging} />)}
            {s.unresolved.length > 40 ? <T mute size={12}>{`and ${s.unresolved.length - 40} more: they are all in the CSV.`}</T> : null}
          </Panel>
          <Panel title={`Assessed (${s.assessed + s.printingErrors.n})`}>
            {s.lines.filter(l => !['pending', 'insufficient_evidence'].includes(l.outcome)).slice(0, 60).map(l => <Line key={l.r.id} l={l} onFlag={setFlagging} />)}
            {s.assessed + s.printingErrors.n === 0 ? <T mute size={13}>Nothing has been assessed yet.</T> : null}
          </Panel>
        </>}

        <Funnel days={st.funnel} range={days} reviews={st.reviews} reload={load} />
      </> : null}

      <FlagSheet line={flagging} onClose={() => setFlagging(null)} done={() => { setFlagging(null); load(); }} />
    </ScrollView>
  );
}

function Big({ label, value, sub }) {
  const c = useTheme();
  return (
    <View style={{ flexGrow: 1, flexBasis: 190, ...CARD, padding: 16, gap: 2 }}>
      <T mute size={12.5}>{label}</T><T w="bold" size={24}>{String(value)}</T><T mute size={12}>{sub}</T>
    </View>
  );
}
function Rate({ label, r, tone }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 28 }}>
      <T size={14} style={{ flex: 1 }}>{label}</T>
      <View style={{ alignItems: 'flex-end' }}><T w="bold" size={15} style={tone && r.n ? { color: tone } : null}>{share(r)}</T><T mute size={11.5}>{of(r)}</T></View>
    </View>
  );
}
function Line({ l, onFlag }) {
  const c = useTheme(), r = l.r, f = l.f;
  const tone = l.outcome === 'supported_value' ? c.up : l.outcome === 'below_cost' || l.outcome === 'incorrect_printing' ? c.down : c.mute;
  return (
    <View style={{ gap: 2, paddingVertical: 8, borderTopWidth: 1, borderTopColor: c.line }}>
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
        <Pressable style={{ flex: 1 }} disabled={!r.url} onPress={() => Linking.openURL(r.url)} accessibilityRole={r.url ? 'link' : undefined}>
          <T size={13.5} w="semi" numberOfLines={2}>{r.title || r.listing_id}</T>
        </Pressable>
        <T size={12.5} w="semi" style={{ color: tone }}>{OUTCOMES[l.outcome]}{l.outcome === 'pending' && !l.due ? ' (not due)' : ''}</T>
      </View>
      <T mute size={12}>{[String(r.published_at).slice(0, 10), r.kind === 'top' ? 'Top Pick' : 'Solid value', r.num, r.lang === 'ja' ? 'Japanese' : r.lang === 'en' ? 'English' : null,
        `paid ${A(r.total)}`, `valued ${A(r.worth)}`, r.confidence != null ? `confidence ${r.confidence}` : null, r.sold_n != null ? `${r.sold_n} sales` : null].filter(Boolean).join(' · ')}</T>
      {f ? <T size={12.5}>{[`${f.n_sales} later sale${f.n_sales === 1 ? '' : 's'}`, f.median_aud != null ? `median ${A(f.median_aud)}` : null, f.change_vs_cost_pct != null ? `${f.change_vs_cost_pct > 0 ? '+' : ''}${f.change_vs_cost_pct}% vs cost` : null,
        f.net_outcome_aud != null ? `net ${A(f.net_outcome_aud)}` : null, f.valuation_error_pct != null ? `valuation ${f.valuation_error_pct > 0 ? '+' : ''}${f.valuation_error_pct}%` : null].filter(Boolean).join(' · ')}</T> : null}
      {l.flag ? <T size={12.5} style={{ color: c.down }}>{`Flagged: ${(FLAGS.find(x => x[0] === l.flag.reason) || [0, l.flag.reason])[1]}${l.flag.note ? `: ${l.flag.note}` : ''}`}{l.measured && l.outcome !== l.measured ? ` (measured: ${OUTCOMES[l.measured]})` : ''}</T> : null}
      <Pressable onPress={() => onFlag(l)} hitSlop={8} accessibilityRole="button" style={{ alignSelf: 'flex-start', minHeight: 28, justifyContent: 'center' }}>
        <T size={12.5} w="semi" style={{ color: c.accent }}>{l.flag ? 'Change or clear the flag' : 'Flag as incorrect'}</T>
      </Pressable>
    </View>
  );
}

function FlagSheet({ line, onClose, done }) {
  const [reason, setReason] = useState('incorrect_printing'), [note, setNote] = useState(''), [url, setUrl] = useState(''), [busy, setBusy] = useState(false);
  const send = async why => {
    if (why !== 'cleared' && !note.trim() && !url.trim()) { toast('Give a reason or a link as evidence'); return; }
    setBusy(true);
    const r = await supabase.rpc('flag_pick', { p_record: line.r.id, p_reason: why, p_note: note.trim() || null, p_evidence: url.trim() || null });
    setBusy(false);
    if (r.error) { toast(r.error.message); return; }
    toast(why === 'cleared' ? 'Flag cleared' : 'Flagged. The original record is unchanged.'); setNote(''); setUrl(''); done();
  };
  return (
    <Sheet open={!!line} onClose={onClose} title="Flag this recommendation">
      {line ? <View style={{ gap: 12, paddingBottom: 12 }}>
        <T size={13.5} w="semi">{line.r.title || line.r.listing_id}</T>
        <Choice style={{ flexBasis: 'auto' }} label="What was wrong" value={reason} onChange={setReason} options={FLAGS} />
        <Field label="Reason" value={note} onChangeText={setNote} placeholder="e.g. photo shows the alt art, valued as the regular" multiline />
        <Field label="Evidence link (optional)" value={url} onChangeText={setUrl} autoCapitalize="none" placeholder="https://" />
        <T mute size={12}>The recommendation as published stays exactly as it was. Your flag is saved beside it and can be cleared later; both stay in the history.</T>
        <Button disabled={busy} onPress={() => send(reason)}>Save the flag</Button>
        {line.flag ? <Button ghost disabled={busy} onPress={() => send('cleared')}>Clear the current flag</Button> : null}
      </View> : null}
    </Sheet>
  );
}

// ---------- rejection funnel ----------
function Funnel({ days, range, reviews, reload }) {
  const c = useTheme();
  const [part, setPart] = useState('intake'), [open, setOpen] = useState(null), [busy, setBusy] = useState(null);
  const cut = range ? new Date(Date.now() - range * 864e5).toISOString().slice(0, 10) : '';
  const rows = (days || []).filter(x => !cut || x.day >= cut);
  const sum = useMemo(() => funnelSum(rows, part), [days, range, part]);
  const totalKey = part === 'feed' ? 'feed' : 'retrieved', total = sum.stages[totalKey] || 0;
  const list = funnelRows(sum, totalKey, FUNNEL_REASONS, reviews);
  const review = async (code, eg, verdict) => {
    setBusy(eg.id + verdict);
    const r = await supabase.rpc('review_rejection', { p_listing: String(eg.id), p_reason: code, p_verdict: verdict, p_title: eg.title || null, p_note: null });
    setBusy(null);
    if (r.error) toast(r.error.message); else { toast(verdict === 'correct' ? 'Marked as rightly rejected' : 'Marked as too strict'); reload(); }
  };
  const seen = new Set((reviews || []).map(r => r.listing_id + '|' + r.reason));
  return (
    <Panel title="Why listings don’t become deals">
      <Choice style={{ flexBasis: 'auto' }} label="Looking at" value={part} onChange={x => { setPart(x); setOpen(null); }} options={[['intake', 'New search results'], ['feed', 'The saved feed now']]} />
      {!sum.n ? <T mute size={13} testID="funnel-empty">Nothing saved for this period yet. The eBay good value job writes one row a day.</T> : <>
        <T mute size={12.5}>{part === 'intake' ? `${total.toLocaleString('en-AU')} new listings from ${sum.runs} run${sum.runs === 1 ? '' : 's'} over ${sum.n} day${sum.n === 1 ? '' : 's'}. Each one is counted once, at the first check that stopped it.`
          : `${total.toLocaleString('en-AU')} listings in the feed after the latest run, each against the Top Pick rules.`}</T>
        {part === 'intake' ? FUNNEL_STAGES.map(([k, label]) => <Rate key={k} label={label} r={rate(sum.stages[k] || 0, total)} />)
          : Object.entries(FUNNEL_ACCEPTED).map(([k, label]) => <Rate key={k} label={label} r={rate(sum.accepted[k] || 0, total)} tone={c.up} />)}
        <View style={{ height: 1, backgroundColor: c.line }} />
        {list.map(r => (
          <View key={r.code} testID={`funnel-${r.code}`} style={{ gap: 4, paddingVertical: 6 }}>
            <Pressable onPress={() => setOpen(open === r.code ? null : r.code)} accessibilityRole="button" aria-expanded={open === r.code} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 36 }}>
              <View style={{ flex: 1 }}>
                <T size={14}>{r.label}</T>
                <T mute size={11.5}>{`first reason for ${of(r.first)} · applies to ${r.all.n}`}{r.reviewed ? ` · you reviewed ${r.reviewed}, ${r.tooStrict} too strict` : ''}</T>
              </View>
              <T w="bold" size={15}>{share(r.first)}</T>
              <Ionicons name={open === r.code ? 'chevron-up' : 'chevron-down'} size={15} color={c.mute} />
            </Pressable>
            {SAFETY.has(r.code) ? <T size={12} style={{ color: c.gold }}>Printing safety check: kept strict whatever the count.</T>
              : overStrict(r) ? <T size={12} style={{ color: c.gold }}>{`Possibly over-restrictive: you marked ${r.tooStrict} of ${r.reviewed} reviewed examples too strict.`}</T> : null}
            <Unfold>{open === r.code ? <View style={{ gap: 8, paddingLeft: 8 }}>
              {Object.keys(r.words).length ? <T mute size={12}>{Object.entries(r.words).map(([w, n]) => `${w} (${n})`).join(' · ')}</T> : null}
              {r.examples.length ? r.examples.map(eg => (
                <View key={eg.id} style={{ gap: 4 }}>
                  <T size={13}>{eg.title}</T>
                  <T mute size={12}>{[eg.total != null ? A(eg.total) : null, eg.why || null].filter(Boolean).join(' · ')}</T>
                  {seen.has(eg.id + '|' + r.code) ? <T mute size={12}>Reviewed</T> : <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                    <Chip onPress={busy ? undefined : () => review(r.code, eg, 'correct')}>Rightly rejected</Chip>
                    <Chip onPress={busy ? undefined : () => review(r.code, eg, 'too_strict')}>Too strict</Chip>
                    {egUrl(eg.id) ? <Chip onPress={() => Linking.openURL(egUrl(eg.id))}>Open on eBay</Chip> : null}
                  </View>}
                </View>
              )) : <T mute size={12}>No example kept for this one.</T>}
            </View> : null}</Unfold>
          </View>
        ))}
        <T mute size={12}>Counting only: the job makes the same choices with or without this page. A filter is suggested for a second look only after 5 or more of your reviews, and never one that keeps prices on the right printing, language or condition.</T>
      </>}
    </Panel>
  );
}

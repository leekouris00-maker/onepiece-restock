// Owner dashboard › At a glance (1 Jan 2027). The page Lee opens first: how OneMate is doing, in the words you'd
// use telling a friend, with a picture for each. Every panel is a question and its answer:
//   the four numbers      accounts, people using it, paying members, store sales (each against the days before)
//   Waiting for you       only when something is
//   New accounts / People using OneMate / Cards added     one chart each, a day at a time
//   Do people come back?  next day, week 2, month 2
//   Who has Pro           every account, split by what it has now
//   What people use most  ranked
//   Are our deals good?   what happened to the deals we published
//   From eBay listing to deal   how many listings get through, and what stops the rest
//   Is everything running?
// The sums are src/ownerglance.js (tests/owner-glance.mjs); the drawing is src/ownercharts.jsx. Nothing is filled in:
// a part whose figures aren't recorded says so, or is left out.
import React from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme } from './theme';
import { Button, Chip, Choice, Panel, T } from './ui';
import { FEATURE } from './featurenames';
import { FUNNEL_ACCEPTED, HORIZONS, horizonLabel } from './pickstats';
import { DayChart, Meters, Numbers, RankBars, SegBar, Status, Tile, VIZ } from './ownercharts';
import { back, beforeWords, buckets, change, compact, daily, funnel, health, outcomeSplit, paidWhere, periodWords, planSplit, spanLabel, todo } from './ownerglance';

export const GLANCE_SQL = 'supabase/2027-01-01b-owner-overview.sql';
const N = v => (v == null ? '–' : Number(v).toLocaleString('en-AU'));
const A = v => (v == null ? '–' : 'A$' + Number(v).toLocaleString('en-AU', { maximumFractionDigits: Math.abs(v) >= 100 ? 0 : 2, minimumFractionDigits: Math.abs(v) >= 100 ? 0 : 2 }));
const PLAN_COLOR = { paying: VIZ.series, trial: VIZ.blue, gift: VIZ.aqua, free: VIZ.grey };
const people = n => `${N(n)} ${n === 1 ? 'person' : 'people'}`;

// One question, its answer in a sentence, then the picture. "right" is the headline figure for the panel.
function Card({ id, title, right, lead, children, wide }) {
  return (
    <Panel style={{ flexGrow: 1, flexBasis: wide ? '100%' : 360, minWidth: 0, maxWidth: '100%' }}>
      <View testID={id} style={{ gap: 12 }}>
        <View style={{ gap: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 10 }}>
            <T w="bold" size={15} style={{ flex: 1 }}>{title}</T>
            {right != null ? <T w="semi" size={15}>{right}</T> : null}
          </View>
          {lead ? <T mute size={13}>{lead}</T> : null}
        </View>
        {children}
      </View>
    </Panel>
  );
}
const Empty = ({ children }) => <T mute size={13}>{children}</T>;

// ov: { status: 'ok' | 'missing' | 'error', data, error } from owner_overview(); m: the sums app/owner.jsx already makes
export default function Glance({ ov, m, st, preset, custom, horizon, setHorizon, go, reload }) {
  const c = useTheme();
  const o = ov && ov.status === 'ok' ? ov.data : null;
  const when = periodWords(preset, custom), rows = daily(o), oneDay = rows.length <= 1;
  const vs = o && !o.all_time ? beforeWords(preset, o.days) : null;
  const P = (o && o.people) || {}, pro = o && o.pro, money = o && o.money;
  const sign = buckets(rows, 'signups'), act = buckets(rows, 'active', 400), cards = buckets(rows, 'cards');
  const weekly = sign.step > 1;
  const plan = planSplit(o), r7 = o ? back(o.retention.d7) : null;
  const waiting = todo(o);
  const deals = outcomeSplit(m.all), fun = funnel(m.runs), showing = Object.entries(m.runs.accepted || {}).filter(([, n]) => n > 0);
  const feats = o ? o.features.filter(f => f.name !== 'open').slice(0, 8) : [];
  const checks = health({ latestRun: st.runs[0], conflicts: m.conflicts, soldDay: m.usage.soldDay, errors: o && o.todo ? o.todo.errors : null });

  return (<>
    {ov && ov.status === 'missing' ? <Panel><T w="semi" testID="glance-missing">One step first, for the people and Pro numbers</T>
      <T mute size={13}>{`Run ${GLANCE_SQL} in Supabase → SQL Editor, then come back. It adds one function and changes nothing else. The deal numbers below work without it.`}</T>
      <Button ghost onPress={reload}>Check again</Button></Panel> : null}
    {ov && ov.status === 'error' ? <Panel><T w="semi">Couldn’t load the people and Pro numbers</T><T mute size={13}>{ov.error}</T><Button ghost onPress={reload}>Try again</Button></Panel> : null}

    {o ? <View testID="glance-tiles" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
      <Tile id="tile-accounts" label="Accounts" value={N(P.total)} sub={`${N(P.new)} new ${when}`} delta={change(P.new, P.new_prev)} versus={vs} spark={oneDay ? null : rows.map(r => r.total)} />
      <Tile id="tile-active" label="People who used OneMate" value={N(P.active)} sub={`${when} · ${N(P.active_today)} today`} delta={change(P.active, P.active_prev)} versus={vs} spark={oneDay ? null : rows.map(r => r.active)} />
      <Tile id="tile-pro" label="Paying for Pro" value={pro ? N(pro.paying) : '–'} sub={pro ? `right now · ${N(pro.trial)} more on the free trial` : 'not recorded yet'} />
      <Tile id="tile-sales" label="Store sales" value={money ? A(Number(money.sales)) : '–'} sub={money ? `${N(money.orders)} order${money.orders === 1 ? '' : 's'} ${when}` : 'not recorded yet'} delta={money ? change(money.sales, money.sales_prev) : null} versus={vs} />
    </View> : null}

    {waiting.length ? <Panel title="Waiting for you">
      <View testID="glance-todo" style={{ gap: 2 }}>
        {waiting.map(x => (
          <Pressable key={x.key} testID={`todo-${x.key}`} onPress={() => router.push(x.where)} accessibilityRole="link" style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, opacity: pressed ? 0.7 : 1 })}>
            <Ionicons name="ellipse" size={8} color={c.brand} />
            <T size={14} w="medium">{x.label}</T><T mute size={13} style={{ flex: 1 }}>{x.what}</T>
            <Ionicons name="chevron-forward" size={15} color={c.mute} />
          </Pressable>
        ))}
      </View>
    </Panel> : null}

    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>
      {o ? <Card id="glance-signups" title={weekly ? 'New accounts each week' : 'New accounts each day'} right={N(P.new)}
        lead={oneDay ? `${people(P.new)} signed up ${when}. Pick a longer period to see the days side by side.` : `${people(P.new)} signed up ${when}.${vs && P.new_prev != null ? ` It was ${N(P.new_prev)} in ${vs}.` : ''}`}>
        {oneDay ? null : <><DayChart id="chart-signups" pts={sign.pts} noun="new accounts" one="new account" />
          <Numbers id="numbers-signups" head={[weekly ? 'Week' : 'Day', 'New accounts']} rows={[...sign.pts].reverse().map(p => [spanLabel(p), N(p.v)])} /></>}
      </Card> : null}

      {o ? <Card id="glance-active" title="People using OneMate each day" right={oneDay ? N(P.active_today) : `${N(P.active_today)} today`}
        lead="Signed-in accounts that opened the app or checked in that day. Visitors without an account aren’t counted.">
        {oneDay ? null : <><DayChart id="chart-active" kind="line" pts={act.pts} noun="people" one="person" />
          <Numbers id="numbers-active" head={['Day', 'People']} rows={[...act.pts].reverse().map(p => [spanLabel(p), N(p.v)])} /></>}
      </Card> : null}

      {o ? <Card id="glance-back" title="Do people come back?" right={r7.pct == null ? null : `${r7.pct}%`}
        lead={r7.pct == null ? 'Nobody signed up long enough ago to tell yet.' : `${r7.n} of the ${people(r7.of)} who signed up at least a week ago used OneMate again in their second week.`}>
        <Meters rows={[['d1', 'The next day'], ['d7', 'In their second week'], ['d30', 'In their second month']].map(([k, label]) => { const b = back(o.retention[k]); return { key: k, label, pct: b.pct, of: `${b.n} of ${b.of}`, none: 'nobody old enough yet' }; })} />
        <T mute size={12}>Counted over every account since the start, not only the period picked above. With few accounts, one person moves these a lot.</T>
      </Card> : null}

      {o ? <Card id="glance-pro" title="Who has Pro" right={plan ? `${N(pro.paying)} paying` : null}
        lead={!plan ? 'Pro memberships aren’t recorded in this database yet.' : `Every account, by what it has right now.${paidWhere(pro) ? ` Paying: ${paidWhere(pro)}.` : ''}`}>
        {plan ? <>
          <SegBar id="plan" parts={plan.parts.map(p => ({ ...p, color: PLAN_COLOR[p.key] }))} unit={['account', 'accounts']} />
          <T mute size={12} testID="plan-notes">{[`${N(pro.trial_ended)} free trial${pro.trial_ended === 1 ? ' has' : 's have'} ended without paying so far`, pro.trial_ending_3d ? `${N(pro.trial_ending_3d)} end in the next 3 days` : null,
            pro.stopped_paying ? `${N(pro.stopped_paying)} stopped paying` : null].filter(Boolean).join(' · ') + '. What each member pays is held by Stripe and Apple, not here, so no income figure is shown.'}</T>
        </> : null}
      </Card> : null}

      {o && o.cards ? <Card id="glance-cards" title={cards.step > 1 ? 'Cards added each week' : 'Cards added each day'} right={`${N(o.cards.total)} in all`}
        lead={`${N(o.cards.added)} card${Number(o.cards.added) === 1 ? '' : 's'} went into collections ${when}. There are ${N(o.cards.total)} in all, across ${people(o.cards.people)} with a collection.${o.scans ? ` The scanner read ${N(o.scans.total)} card${Number(o.scans.total) === 1 ? '' : 's'} for ${people(o.scans.people)}.` : ''}`}>
        {oneDay ? null : <><DayChart id="chart-cards" pts={cards.pts} noun="cards" one="card" />
          <Numbers id="numbers-cards" head={[cards.step > 1 ? 'Week' : 'Day', 'Cards added']} rows={[...cards.pts].reverse().map(p => [spanLabel(p), N(p.v)])} /></>}
      </Card> : null}

      {o ? <Card id="glance-features" title="What people use most" lead={feats.length ? `How many different people used each part ${when}. Opening the app isn’t listed.` : null}>
        {feats.length ? <RankBars id="features" rows={feats.map(f => ({ key: f.name, label: FEATURE[f.name] || f.name, n: f.people, value: people(f.people), sub: f.times === 1 ? 'once' : `${compact(f.times)} times` }))} />
          : <Empty>Nothing was recorded in this period.</Empty>}
      </Card> : null}

      <Card id="glance-deals" title="Are our deals any good?" right={deals ? `${N(deals.total)} published` : null}
        lead={!deals ? `No deal was published ${when}.` : deals.judged ? `Of the ${N(deals.judged)} we can judge ${horizonLabel(horizon)} on, ${N(deals.parts[0].n)} paid off.` : `None of them can be judged ${horizonLabel(horizon)} on yet.`}>
        {deals ? <>
          <SegBar id="outcomes" parts={deals.parts.map(p => ({ ...p, color: { good: c.up, even: VIZ.neutral, bad: c.down, wait: VIZ.dim }[p.key] }))} unit={['deal', 'deals']} />
          <Choice style={{ flexBasis: 'auto' }} label="Judged how long after we published it" value={horizon} onChange={setHorizon} options={HORIZONS.map(h => [h, horizonLabel(h)])} />
          <T mute size={12}>{`Paid off = the card later sold for more than the deal cost. Lost money = it later sold for less.${deals.wrong ? ` ${deals.wrong} more turned out to be the wrong version of the card.` : ''}${m.all.medianAbsError != null ? ` Our price was typically ${Math.round(m.all.medianAbsError)}% off what the card then sold for.` : ''}`}</T>
        </> : null}
        <Chip style={{ alignSelf: 'flex-start' }} onPress={() => go('picks')}>See each result</Chip>
      </Card>

      <Card id="glance-funnel" title="From eBay listing to deal" right={fun ? `${N(fun.passed)} of ${N(fun.fresh)}` : null}
        lead={!fun ? `No new eBay listing was recorded ${when}.` : !fun.fresh ? `No new eBay listing turned up ${when}.` : `${N(fun.fresh)} new listings were checked ${when}. ${N(fun.passed)} (${fun.passedPct}%) got through the first checks; the rest were turned down for these reasons.`}>
        {fun && fun.rows.length ? <RankBars id="reasons" rows={fun.rows.map(x => ({ key: x.code, label: x.label, n: x.n, value: `${x.pct}%`, sub: N(x.n) }))} /> : null}
        {showing.length ? <T mute size={12} testID="glance-showing">{`Showing in the app after the last run: ${showing.map(([k, n]) => `${n} ${String(FUNNEL_ACCEPTED[k] || k).replace('Accepted as ', '').toLowerCase()}`).join(' · ')}.`}</T> : null}
        <Chip style={{ alignSelf: 'flex-start' }} onPress={() => go('funnel')}>See examples of each</Chip>
      </Card>

      <Card id="glance-health" title="Is everything running?" wide>
        <Status rows={checks} />
        <Chip style={{ alignSelf: 'flex-start' }} onPress={() => router.push('/stats')}>Open Owner stats</Chip>
      </Card>
    </View>
  </>);
}

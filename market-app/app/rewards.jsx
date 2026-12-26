// Rewards (test phase, 25 Nov 2026): earn points by using the app, swap them in the points shop.
// Fixed rewards only, nothing left to chance: a daily check-in (opens today's movers), streak bonuses,
// and one-off milestones for building your collection. Points are saved to your account (src/points.js).
import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { ShareAndRefer } from '../src/referral';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { clean, useData, useTrack } from '../src/data';
import { useTheme } from '../src/theme';
import { Button, Panel, T } from '../src/ui';
import { CardRow } from '../src/rows';
import { OwnedRow } from '../src/tiles';
import { usePref } from '../src/prefs';
import { toast } from '../src/toast';
import { haptic } from '../src/haptic';
import { affected, eventsNow, cardsFor, myNums, newsWithin, niceDate, useGame } from '../src/game';
import { RankUpHost } from '../src/ranks';
import { CHECKIN, MILESTONES, MILESTONE_TOTAL, MONTH_BONUS, POINTS_PER_AUD, QUEST_ALL, RANKS, RANK_REWARDS, audOf, berries, QUEST_PTS, WEEK_BONUS, comebackReady, dayKey, msShows, nextBonus, ranksReady, repairable, usePoints, voyageReady, withPro } from '../src/points';
import { BinderMilestones, Crate, DailyQuests, StreakLadder, binderMsReady, dailyReady, BountyCard, ChestLine, Comeback, Voyage, ProDelta, ProVault, RankRewards, ReleaseBounty, ReminderRow, SetBounties, WeeklyBounties, eventReady } from '../src/bounty';
import { earnRates, timesMore, usePlan, useSettings } from '../src/earn';
import { earnAt } from '../src/points';

const WEEKDAY = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const MAX_MONTH = 30 * CHECKIN + 4 * WEEK_BONUS + MONTH_BONUS + 4 * (3 * QUEST_PTS + QUEST_ALL);
// the same month at a rate, rounding each reward the way the database does
const monthAt = p => 30 * earnAt(CHECKIN, p) + 4 * earnAt(WEEK_BONUS, p) + earnAt(MONTH_BONUS, p) + 4 * (3 * earnAt(QUEST_PTS, p) + earnAt(QUEST_ALL, p));

// once Pro is on: what rate you're on, and (free accounts) what Pro would earn instead
function PlanNote({ pts }) {
  const c = useTheme(), r = pts.rate;
  if (pts.mode !== 'server' || !r.live) return null;
  const pro = r.pct >= r.pro;
  return (
    <Pressable onPress={() => router.push('/pro')} accessibilityRole="button" accessibilityLabel={pro ? 'Pro points rate' : 'See Pro'}
      style={({ pressed, hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 10, backgroundColor: pressed || hovered ? c.raise : c.soft })}>
      <Ionicons name="sparkles" size={20} color={c.accent} />
      <View style={{ flex: 1 }}>
        <T w="semi" size={14}>{pro ? `Pro: you earn ${r.pct}% points` : `Free account: you earn ${r.pct}% points`}</T>
        <T mute size={12.5}>{pro ? `${timesMore(r)} what free accounts get, on every check-in, streak, milestone and weekly bounty.`
          : `Pro earns ${r.pro}%: ${timesMore(r)} the points on everything. A check-in is +${earnAt(CHECKIN, r.pct)} free, +${earnAt(CHECKIN, r.pro)} with Pro.`}</T>
      </View>
      {!pro ? <T w="semi" size={13.5} style={{ color: c.accent }}>Pro ›</T> : null}
    </Pressable>
  );
}

// Today | Bounties | Points under the bounty card (same look as Market's tabs). dot = something to do there.
const TABS = [['today', 'Today'], ['bounties', 'Bounties'], ['points', 'Points']];
function Tabs({ tab, setTab, dots }) {
  const c = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: 22, borderBottomWidth: 1, borderBottomColor: c.line }} accessibilityRole="tablist">
      {TABS.map(([v, l]) => (
        <Pressable key={v} onPress={() => setTab(v)} accessibilityRole="tab" accessibilityState={{ selected: tab === v }} accessibilityLabel={dots[v] ? `${l}, something to claim` : l}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, marginBottom: -1, borderBottomWidth: 2, borderBottomColor: tab === v ? c.ink : 'transparent' }}>
          <T w="medium" size={15} style={{ color: tab === v ? c.ink : c.mute }}>{l}</T>
          {dots[v] ? <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: c.accent }} /> : null}
        </Pressable>
      ))}
    </View>
  );
}

export default function Rewards() {
  const d = useData(), c = useTheme();
  const settings = useSettings(), pts = usePoints(), e = pts.e, rates = earnRates(settings);
  useTrack('rewards');
  useFocusEffect(useCallback(() => { pts.reload(); }, [pts.reload]));
  const [busy, setBusy] = useState(false);
  const { tab: tabParam } = useLocalSearchParams();
  const [tab, setTabState] = useState(TABS.some(([v]) => v === tabParam) ? tabParam : 'today');
  React.useEffect(() => { if (TABS.some(([v]) => v === tabParam)) setTabState(tabParam); }, [tabParam]);
  const setTab = v => { setTabState(v); router.setParams({ tab: v }); };
  const can = pts.mode === 'server' || pts.mode === 'device';
  const [scanned] = usePref('didScan', false);
  const [imported] = usePref('didImport', false);
  const [showCost, setShowCost] = useState(false);
  const [showHow, setShowHow] = useState(false);
  const plan = usePlan(d.session), isOwner = plan.owner;
  const fix = pts.econV >= 1 && pts.repairs < 2 ? repairable(pts.days) : null;   // a streak repair would join two runs (15 Dec 2026)
  const nb = nextBonus(pts.streak);
  const live = d.owned.filter(o => o.status !== 'sold');

  // today's movers in your own collection (since yesterday; falls back to the week when nothing moved)
  const mine = useMemo(() => {
    const rows = span => live.map(o => ({ o, a: d.unitAt(o, 0), b: d.unitAt(o, span) })).filter(x => x.a && x.b && Math.abs(x.a - x.b) / x.b >= 0.005)
      .sort((x, y) => Math.abs(y.a - y.b) * (Number(y.o.qty) || 1) - Math.abs(x.a - x.b) * (Number(x.o.qty) || 1));
    const day = rows(1);
    const list = day.length ? day : rows(7);
    const change = list.reduce((s, x) => s + (x.a - x.b) * (Number(x.o.qty) || 1), 0);
    return { list: list.slice(0, 5).map(x => x.o), span: day.length ? 'since yesterday' : 'this week', change };
  }, [d.owned, d.cat]);
  const { game, meta } = useGame();
  const [deckText] = usePref('deckText', '');
  const mn = useMemo(() => myNums(d, deckText), [d.owned, d.cat, deckText]);
  const hits = useMemo(() => affected(game, mn.own, mn.deck), [game, mn]);
  const news = newsWithin(game, 14), onNow = eventsNow(game);
  const watchMoves = useMemo(() => (d.favs || []).map(f => ({ f, x: d.card(f.card) })).filter(y => y.x && d.move(y.x) != null && Math.abs(d.move(y.x)) >= 1)
    .sort((a, b) => Math.abs(d.move(b.x)) - Math.abs(d.move(a.x))).slice(0, 3), [d.favs, d.cat]);
  const market = useMemo(() => (d.cat ? d.cat.list.filter(x => x.t === 'card' && x.m >= 5 && d.move(x) != null && Math.abs(d.move(x)) <= 75).sort((a, b) => d.move(b) - d.move(a)).slice(0, 5) : []), [d.cat]);

  const state = { items: live.length, scanned: !!scanned, imported: !!imported, alert: (d.favs || []).some(f => f.below != null || f.above != null), scanCount: pts.scanned || 0 };
  const MS = MILESTONES.filter(m => msShows(m, pts));
  const claimable = MS.filter(m => !pts.ms[m.id] && m.done(state));

  const run = async fn => { if (busy) return; setBusy(true); try { await fn(); } catch (e) { toast(e.message || String(e)); } finally { setBusy(false); } };
  const checkIn = () => run(async () => {
    const r = await pts.checkIn();
    if (!r || r.already) { toast('Already checked in today'); return; }
    haptic('success');
    toast(r.bonus ? `+${e(CHECKIN) + e(r.bonus)} pts · Check-in and ${r.streak} days in a row${withPro(pts, CHECKIN + r.bonus)}${pts.bindV >= 1 ? ' · a crate is waiting' : ''}` : `+${e(CHECKIN)} pts · Daily check-in${withPro(pts, CHECKIN)} · ${r.streak}-day streak`);
  });
  const claim = m => run(async () => { if (await pts.claim(m)) { haptic('success'); toast(`+${e(m.pts)} pts · ${m.label}${withPro(pts, m.pts)}`); } });
  const claimAll = () => run(async () => { let n = 0; for (const m of claimable) { try { if (await pts.claim(m)) n += e(m.pts); } catch {} } toast(n ? `+${n} points from milestones` : 'Nothing new to claim yet'); });

  // the last 7 days: checked in / covered by the monthly freeze / missed / today
  const week = Array.from({ length: 7 }, (_, i) => { const t = new Date(); t.setDate(t.getDate() - (6 - i)); return t; });

  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={{ padding: 18, paddingBottom: 60, gap: 16, width: '100%', maxWidth: 680, alignSelf: 'center' }}>
      {/* launch (7 Dec 2026): the test-phase label is gone; only the device-only preview still says so */}
      {pts.mode === 'device' ? <View style={{ alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: c.soft }}>
        <T size={12} w="semi" style={{ color: c.accent }}>PREVIEW · points on this device only · nothing is sent</T>
      </View> : null}
      <T w="bold" size={30}>Rewards</T>

      {pts.mode === 'signedout' ? <Panel>
        <T w="bold" size={18}>Sign in to earn points</T>
        <T mute size={14}>Points are saved to your account, so they follow you to any device.</T>
        <Button onPress={() => router.push({ pathname: '/account', params: { back: '1' } })}>Sign in or create an account</Button>
      </Panel> : null}
      {pts.mode === 'loading' ? <T mute>Loading your points…</T> : null}
      {pts.mode === 'error' ? <Panel><T w="semi">Couldn’t load your points</T><T mute size={13.5}>{pts.error}</T><Button ghost onPress={pts.reload}>Try again</Button></Panel> : null}
      {pts.mode === 'device' ? <T size={12.5} style={{ color: c.mute }}>Points are on this device for now: the rewards database update (supabase/2026-11-25-rewards.sql) hasn’t been run yet.</T> : null}

      {can ? <>
      {/* bounty + points */}
      <BountyCard pts={pts} />
      <RankUpHost pts={pts} />
      {pts.mode === 'server' && pts.bounty == null ? <T size={12.5} style={{ color: c.mute }}>Bounties, weekly bounties and set rewards switch on once the database update (supabase/2026-11-27-bounty.sql) has been run.</T> : null}

      <Tabs tab={tab} setTab={setTab} dots={{ today: !pts.checkedIn || comebackReady(pts) || dailyReady(pts) || (pts.crate && pts.crate.waiting > 0), bounties: binderMsReady(pts) || claimable.length > 0 || eventReady(pts) || ranksReady(pts).length > 0 || voyageReady(pts).length > 0 }} />

      {tab === 'today' ? <>
      <Comeback pts={pts} busy={busy} run={run} onPro={plan.reload} />
      {/* daily check-in */}
      <Panel>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <T w="bold" size={18}>Morning Log</T>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            <Ionicons name="flame" size={16} color={pts.streak ? c.accent : c.mute} />
            <T w="semi" size={14}>{pts.streak ? `${pts.streak}-day streak` : 'No streak yet'}</T>
          </View>
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          {week.map((t, i) => {
            const k = dayKey(t), on = pts.days.includes(k), isToday = i === 6;
            return (
              <View key={k} style={{ alignItems: 'center', gap: 5 }}>
                <T mute size={11.5}>{WEEKDAY[t.getDay()]}</T>
                <View style={{ width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center',
                  backgroundColor: on ? c.accent : c.soft, borderWidth: isToday && !on ? 1.5 : 0, borderColor: c.accent, borderStyle: 'dashed' }}>
                  {on ? <Ionicons name="checkmark" size={18} color={c.onAccent} /> : <T size={12} mute>{t.getDate()}</T>}
                </View>
              </View>
            );
          })}
        </View>
        {/* 15 Dec 2026: the seven days up to the next streak bonus, and the crate that comes with it */}
        <StreakLadder pts={pts} />
        {/* free accounts see what the same check-in pays with Pro, right where they earn it (12 Dec 2026: inline) */}
        <T mute size={12.5}>{`+${e(CHECKIN)} a day`}<ProDelta pts={pts} base={CHECKIN} />{` · +${e(nb.pts)} in ${nb.inDays} ${nb.inDays === 1 ? 'day' : 'days'}`}<ProDelta pts={pts} base={nb.pts} /></T>
        {pts.checkedIn ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 }}>
            <Ionicons name="checkmark-circle" size={20} color={c.accent} />
            <T w="semi" size={14.5}>Done for today. Back tomorrow for +{e(CHECKIN)}.<ProDelta pts={pts} base={CHECKIN} size={13} /></T>
          </View>
          : <Button icon="newspaper-outline" disabled={busy} onPress={checkIn}>{`Open today’s log · +${e(CHECKIN)}`}</Button>}
        {fix ? <Pressable onPress={() => router.push({ pathname: '/shop', params: { item: 'repair' } })} accessibilityRole="button" accessibilityLabel="Repair your streak in the points shop"
          style={({ pressed, hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 10, backgroundColor: pressed || hovered ? c.raise : c.soft })}>
          <Ionicons name="bandage-outline" size={18} color={c.accent} />
          <T size={13} style={{ flex: 1 }}>{`You missed a day. A streak repair (200 points) brings back your ${fix.streak}-day streak.`}</T>
          <T w="semi" size={13} style={{ color: c.accent }}>Repair ›</T>
        </Pressable> : null}
        <Crate pts={pts} busy={busy} run={run} />
        <ReminderRow pts={pts} />
      </Panel>
      <DailyQuests pts={pts} busy={busy} run={run} />
      <Voyage pts={pts} compact />
      <ProVault pts={pts} />

      {/* what the check-in opens */}
      {pts.checkedIn ? <>
        <Panel title="Your cards" right={mine.list.length ? <T w="semi" size={14} style={{ color: mine.change >= 0 ? c.up : c.down }}>{mine.change >= 0 ? '▲ +' : '▼ -'}{d.aud(Math.abs(mine.change))}</T> : null}>
          {!d.session ? <T mute size={13.5}>Sign in and add cards to see your own movers here.</T>
            : mine.list.length ? <>
                <T mute size={12}>{`Biggest moves ${mine.span}`}</T>
                {mine.list.slice(0, 3).map(o => <OwnedRow key={o.id} o={o} />)}
              </>
            : watchMoves.length ? watchMoves.map(({ f, x }) => (
                <Pressable key={f.card} onPress={() => router.push({ pathname: '/card/[k]', params: { k: x.k } })} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
                  <T size={13.5} style={{ flex: 1 }} numberOfLines={1}>{`☆ ${x.num} ${clean(x.n)}`}</T>
                  <T size={13} w="semi" style={{ color: d.move(x) >= 0 ? c.up : c.down }}>{`${d.move(x) >= 0 ? '▲' : '▼'}${Math.abs(d.move(x)).toFixed(1)}%`}</T>
                </Pressable>))
            : <T mute size={13.5}>Nothing you own or watch moved this week.</T>}
        </Panel>
        {/* 12 Dec 2026: "Affects you" only when something does (same check as Market › Meta); otherwise it's just the latest news */}
        <Panel title={hits.length ? 'Affects you' : 'Latest ban list updates'} right={<Pressable onPress={() => router.navigate({ pathname: '/market', params: { tab: 'meta' } })} hitSlop={8}><T w="semi" size={13.5} style={{ color: c.accent }}>Meta ›</T></Pressable>}>
          {hits.some(h => h.clash) ? <T size={13.5} style={{ color: c.down }}>{`Your saved deck breaks the ban list (${hits.filter(h => h.clash).map(h => h.num).join(', ')}).`}</T> : null}
          {hits.length && !hits.some(h => h.clash) ? <T size={13.5}>{`On the ban list and in your ${hits.some(h => h.inDeck) ? 'deck or ' : ''}collection: ${hits.map(h => h.num).join(', ')}.`}</T> : null}
          {d.session && !hits.length ? <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}><Ionicons name="checkmark-circle" size={18} color={c.up} /><T size={13.5}>None of your cards or your saved deck are on the ban list.</T></View> : null}
          {news.slice(0, 2).map(n => (
            <Pressable key={n.id} onPress={() => router.navigate({ pathname: '/market', params: { tab: 'meta' } })}>
              <T size={13.5} numberOfLines={2}>{n.title}</T>
              <T mute size={12}>{`${n.effective > dayKey() ? 'From' : 'Since'} ${niceDate(n.effective)}${hits.some(h => (n.cards || []).includes(h.num)) ? ' · you have these cards' : ''}`}</T>
            </Pressable>
          ))}
          {!news.length ? <T mute size={13.5}>No ban list changes in the last two weeks.</T> : null}
        </Panel>
        {onNow.length || (meta && meta.rising.length) ? <Panel title="On this week" right={<Pressable onPress={() => router.navigate({ pathname: '/market', params: { tab: 'promos' } })} hitSlop={8}><T w="semi" size={13.5} style={{ color: c.accent }}>Promos ›</T></Pressable>}>
          {onNow.slice(0, 1).map(e => {
            const top = (e.prizes || []).flatMap(p => p.cards || []).map(num => cardsFor(d, num)[0]).filter(Boolean)[0];
            return <T key={e.id} size={13.5} numberOfLines={2}>{`${e.name}, until ${niceDate(e.end)}${top && top.m ? ` · ${top.num} ${d.money(top.m)}` : ''}`}</T>;
          })}
          {meta && meta.rising.length ? <T size={13.5} numberOfLines={2}>{`Showing up more in ${meta.card_basis === 'field' ? 'tournament decks' : 'winning decks'}: ${meta.rising.slice(0, 3).map(r => r.num).join(', ')}`}</T> : null}
        </Panel> : null}
        <ShareAndRefer e={e} />
      </> : null}
      </> : null}

      {tab === 'bounties' ? <>
      <WeeklyBounties pts={pts} busy={busy} run={run} />
      <Voyage pts={pts} busy={busy} run={run} />
      <RankRewards pts={pts} busy={busy} run={run} />
      <ReleaseBounty pts={pts} busy={busy} run={run} />
      <SetBounties pts={pts} busy={busy} run={run} />
      <BinderMilestones pts={pts} busy={busy} run={run} />

      {/* milestones */}
      <Panel title="Milestones" right={<T mute size={12.5}>{`${MS.filter(m => pts.ms[m.id]).length} of ${MS.length} done`}</T>}>
        {MS.every(m => pts.ms[m.id]) ? <T mute size={13.5}>All done. Nice work.</T> : null}
        {MS.filter(m => !pts.ms[m.id]).map(m => {
          const got = !!pts.ms[m.id], ready = !got && m.done(state);
          return (
            <View key={m.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 }}>
              <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: got ? c.accentDim : c.soft, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={got ? 'checkmark' : m.icon} size={18} color={got || ready ? c.accent : c.mute} />
              </View>
              <View style={{ flex: 1 }}>
                <T w="semi" size={14} style={got ? { color: c.mute } : null}>{m.label}</T>
                <T mute size={12}>{got ? 'Done' : m.of && !ready ? `${Math.min(m.of, state.scanCount)} of ${m.of} scanned · up to 120 a day` : m.sub}{got ? null : <ProDelta pts={pts} base={m.pts} size={12} />}</T>
              </View>
              {got ? <T w="semi" size={13.5} mute>+{e(m.pts)}</T>
                : ready ? <Pressable disabled={busy} onPress={() => claim(m)} accessibilityRole="button" accessibilityLabel={`Claim ${e(m.pts)} points`}
                    style={({ pressed }) => ({ paddingHorizontal: 14, minHeight: 36, borderRadius: 12, justifyContent: 'center', backgroundColor: pressed ? c.accentDim : c.accent })}>
                    <T w="bold" size={13.5} style={{ color: c.onAccent }}>Claim +{e(m.pts)}</T>
                  </Pressable>
                : <Pressable onPress={() => router.push(m.go)} hitSlop={8} accessibilityRole="button" accessibilityLabel={m.label}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                    <T w="semi" size={13.5} mute>+{e(m.pts)}</T><Ionicons name="chevron-forward" size={15} color={c.mute} />
                  </Pressable>}
            </View>
          );
        })}
        {claimable.length > 1 ? <Button ghost disabled={busy} onPress={claimAll}>{`Claim all (+${claimable.reduce((s, m) => s + e(m.pts), 0)})`}</Button> : null}
      </Panel>

      </> : null}

      {tab === 'points' ? <>
      <PlanNote pts={pts} />
      {pts.econV >= 1 ? <Panel><ChestLine pts={pts} /></Panel> : null}
      {/* history */}
      {pts.log.length ? <Panel title="Your points">
        {pts.log.slice(0, 10).map((e, i) => (
          <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <T size={13.5} style={{ flex: 1 }} numberOfLines={1}>{e.why}</T>
            <T mute size={12}>{new Date(e.at).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })}</T>
            <T w="semi" size={14} style={{ width: 64, textAlign: 'right', color: e.delta >= 0 ? c.up : c.down }}>{e.delta >= 0 ? '+' : '−'}{Math.abs(e.delta).toLocaleString()}</T>
          </View>
        ))}
        {pts.bindV >= 1 ? <Button ghost small icon="list-outline" onPress={() => router.push('/history')}>Full history</Button> : null}
      </Panel> : <T mute size={13.5}>No points yet. Open today’s Morning Log to earn your first.</T>}
      </> : null}

      </> : null}

      {!can || tab === 'points' ? <>
      <Pressable onPress={() => setShowHow(o => !o)} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 40 }}>
        <Ionicons name={showHow ? 'chevron-down' : 'chevron-forward'} size={16} color={c.mute} />
        <T w="semi" size={14} mute>How points work</T>
      </Pressable>
      {showHow ? <Panel>
        {pts.bindV >= 1 ? <T size={13.5} mute>Daily quests: three a day, each pays ฿3M bounty and all three pay ฿6M more (bounty, not points). Binder milestones pay bounty once each. Every 7-day streak bonus (and day 30) also brings a crate: what’s inside is fixed and shown before you open it, a binder look you don’t own yet, or ฿50M bounty once you own them all. Cards added from the scanner count towards scan milestones up to 12 for each scan.</T> : null}
        {pts.econV >= 1 ? <T size={13.5} mute>The monthly voyage counts one knot for each day you check in and each weekly bounty you claim; its five stops pay bounty, not points, and it starts again on the 1st. After 7 or more days away, checking in on 3 days within a week earns a welcome-back bounty (and 3 days of Pro if you don’t have it), once every 60 days. Points you spend fill your treasure chest, which shows on your trade list.</T> : null}
        <T size={13.5} mute>{`Check in once a day for +${CHECKIN}. Every 7th day in a row adds +${WEEK_BONUS}, and day 30 adds +${MONTH_BONUS}. One missed day a month doesn’t break your streak. Milestones pay once each. Weekly bounties: three tasks a week, +${QUEST_PTS} each and +${QUEST_ALL} for all three.`}</T>
        <T size={13.5} mute>{pts.rate.live ? `Those are the full amounts. Pro members earn ${rates.pro}% of them and free accounts ${rates.free}% (rounded, never less than 1 point). Points you already have never change.` : `Those are the amounts for everyone right now. Once Pro membership starts, Pro members will earn ${rates.pro}% of them and free accounts ${rates.free}%, with notice first.`}</T>
        <T size={13.5} mute>{'Your bounty is every point you’ve ever earned plus set-completion bounty, shown in berries (1 point = ฿1,000,000). Spending points never lowers it, and it counts the full amounts whatever your plan. Ranks: ' + RANKS.map((r, i) => (i ? `${r.label} (${berries(r.at, true)})` : r.label)).join(', ') + '. Set completion adds bounty only, not points.' + (pts.rankV >= 1 ? ` Reaching a rank pays points once (${RANK_REWARDS.map(r => `${r.label} +${r.reward.toLocaleString()}`).join(', ')}), the same on every plan. Those count only the bounty you earn from activity, and they don’t add to your bounty.` : '')}</T>
        <T size={13.5} mute>Points are fixed: nothing is left to chance. Points themselves can’t be bought, have no cash value, and can’t be sold or moved to another account. One account per person; points from extra accounts or automation are removed. Unlocks are open straight away; store discounts, packs and singles open once your account is 30 days old and are for Pro members (you earn from day one). Changes to how points work get at least 30 days’ notice, with a chance to use your points first. On 12 Dec 2026 the shop moved to 750 points = A$1 and every balance held then was multiplied by 7.5, so nobody lost shop value. Points expire after 12 months without signing in. To run Rewards, the app records your check-ins, points and swaps, plus a daily count of a few things you do in the app (see the privacy policy).</T>
      </Panel> : null}

      {/* owner numbers (only on your own account) */}
      {isOwner ? <Pressable onPress={() => setShowCost(o => !o)} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 40 }}>
        <Ionicons name={showCost ? 'chevron-down' : 'chevron-forward'} size={16} color={c.mute} />
        <T w="semi" size={14} mute>What this would cost you (only you see this)</T>
      </Pressable> : null}
      {isOwner && showCost ? <Panel>
        <CostRows rates={rates} ppa={pts.ppa || POINTS_PER_AUD} price={settings.pro_price} />
        <T mute size={12}>Set completion and ranks cost nothing: they only raise bounty. That’s the ceiling: most people skip days, and points only cost you when they’re swapped. Store credit costs you less than its face value, and packs cost what you paid for them.</T>
      </Panel> : null}
      </> : null}
    </ScrollView>
  );
}

// Owner's cost check (12 Dec 2026): shop value at the live rate (pts.ppa) against what a Pro member pays you after GST and Stripe.
// Net per month = price − GST (1/11) − Stripe (1.75% + A$0.30). The target is 20–35% of that as the most a maxed-out member can take.
const netOf = price => price - price / 11 - (price * 0.0175 + 0.3);
function CostRows({ rates, ppa, price }) {
  const c = useTheme();
  const aud = p => `A$${audOf(p, ppa).toFixed(2)}`;
  const gross = Number(String(price || '').replace(/[^0-9.]/g, '')) || 4.99, net = netOf(gross);
  const proMax = audOf(monthAt(rates.pro), ppa), share = proMax / net;
  return <>
    <Row label="Shop rate" value={`${ppa.toLocaleString()} pts = A$1`} />
    <Row label="Most one person can earn in a month at 100% (every day, bonuses, all weekly bounties)" value={`${MAX_MONTH.toLocaleString()} pts · ${aud(MAX_MONTH)}`} />
    <Row label={`Same, free account (${rates.free}%)`} value={`${monthAt(rates.free).toLocaleString()} pts · ${aud(monthAt(rates.free))}`} />
    <Row label={`Same, Pro member (${rates.pro}%)`} value={`${monthAt(rates.pro).toLocaleString()} pts · ${aud(monthAt(rates.pro))}`} />
    <Row label="Milestones, once per new person (100%)" value={`${MILESTONE_TOTAL} pts · ${aud(MILESTONE_TOTAL)}`} />
    <View style={{ height: 1, backgroundColor: c.line }} />
    <Row label={`Pro pays you about A$${net.toFixed(2)} a month (A$${gross.toFixed(2)} less GST and Stripe)`} value={`${Math.round(share * 100)}% of it`} bold />
    <T size={12} style={{ color: share > 0.35 ? c.down : c.mute }}>{share > 0.35
      ? `A maxed-out Pro member could take ${aud(monthAt(rates.pro))} of shop value a month: more than the 35% ceiling. Lower the Pro rate in Earn settings, or raise the shop rate with a database update.`
      : `A maxed-out Pro member could take at most ${aud(monthAt(rates.pro))} of shop value a month, inside the 20–35% target.`}</T>
    <Row label="100 people doing everything, every day, per month (if every point is spent)" value={`A$${Math.round(audOf(MAX_MONTH, ppa) * 100).toLocaleString()} at 100% · A$${Math.round(audOf(monthAt(rates.free), ppa) * 100).toLocaleString()} free · A$${Math.round(proMax * 100).toLocaleString()} Pro`} bold />
    <T mute size={12}>Digital rewards (poster frames, borders, extra alerts, 7 days of Pro) cost you nothing to give. Store discounts only apply to orders of 8× their value; packs and singles come with a paid order or the buyer pays postage.</T>
  </>;
}

function Row({ label, value, bold }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
      <T size={13.5} mute={!bold} style={{ flex: 1 }}>{label}</T>
      <T size={14} w={bold ? 'bold' : 'semi'}>{value}</T>
    </View>
  );
}

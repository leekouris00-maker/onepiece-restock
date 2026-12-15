// Bounties (27 Nov 2026): your bounty and rank, weekly bounties, set completion, the next-reward bar and
// the evening streak reminder. Everything is fixed and known in advance: no chance anywhere.
// Points come from src/points.js (the database checks every claim).
import React, { useMemo, useState } from 'react';
import { Pressable, Switch, View } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useData } from './data';
import { useTheme } from './theme';
import { Button, FitT, Panel, T } from './ui';
import { toast } from './toast';
import { haptic } from './haptic';
import { BINDER_MS, DAILY, DAILY_ALL, DAILY_EACH, WEEK_BONUS, dailyState, ladder, nextBonus, nextCrate } from './points';
import { CHECKIN, QUESTS, QUEST_ALL, QUEST_PTS, CHESTS, RANK_REWARDS, SET_STEPS, VOYAGE, chestOf, comebackReady, voyageReady, SET_STEPS_OLD, SHOP, isPass, niceDay, partsReady, ranksReady, shopShows, audOf, berries, earnAt, proPays, rankOf, setProgress, stepsFor, stepsReady, usePoints, weekEnds, withPro } from './points';
import { proCheckout, usePlan } from './earn';
import { celebrate } from './fxkit';
import { Linking, Platform } from 'react-native';

// the next thing in the shop you're working towards (or one you can already have). With the account's points object:
// skips digital rewards already unlocked, and Pro-only rewards for free accounts while Pro is on.
export function nextReward(pts, acct) {
  const pro = !acct || !acct.rate || !acct.rate.live || acct.rate.pct >= acct.rate.pro;
  const had = (acct && acct.unlocks) || new Set();
  const member = !!(acct && acct.rate && acct.rate.live && acct.rate.pct >= acct.rate.pro);   // Pro members can't swap for Pro
  const list = SHOP.filter(x => !x.again && !(x.once && had.has(x.id)) && (pro || !x.pro) && shopShows(x, acct) && !(member && isPass(x))).sort((a, b) => a.cost - b.cost);
  const next = list.find(x => x.cost > pts);
  const can = list.filter(x => x.cost <= pts).pop() || null;
  return { next, can, toGo: next ? next.cost - pts : 0, frac: next ? pts / next.cost : 1 };
}

export function Bar({ frac, h = 8, color }) {
  const c = useTheme();
  return (
    <View style={{ height: h, borderRadius: h / 2, backgroundColor: c.soft, overflow: 'hidden' }}>
      <View style={{ width: `${Math.max(2, Math.min(100, (frac || 0) * 100))}%`, height: '100%', borderRadius: h / 2, backgroundColor: color || c.accent }} />
    </View>
  );
}

export function RankBadge({ rank, size = 44 }) {
  const c = useTheme();
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.3, backgroundColor: c.accentDim, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={rank.icon} size={size * 0.5} color={c.accent} />
    </View>
  );
}

// Rewards page top: bounty + rank (opens the wanted poster), then points + next reward (opens the shop)
export function BountyCard({ pts }) {
  const c = useTheme();
  const b = pts.bounty, r = rankOf(b || 0), nr = nextReward(pts.pts, pts);
  return (
    <View style={{ gap: 10 }}>
      {b != null ? <Pressable onPress={() => router.push('/poster')} accessibilityRole="button" accessibilityLabel={`Your bounty ${berries(b)}, ${r.label}. Open your wanted poster`}
        style={({ pressed, hovered }) => ({ padding: 14, gap: 10, borderRadius: 12, backgroundColor: pressed || hovered ? c.raise : c.panel, borderWidth: 1, borderColor: c.accentDim })}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <RankBadge rank={r} />
          <View style={{ flex: 1, gap: 1 }}>
            <T mute size={12} w="semi">YOUR BOUNTY · {r.label.toUpperCase()}</T>
            <FitT w="bold" size={24} min={16}>{berries(b)}</FitT>
          </View>
          <View style={{ alignItems: 'center' }}>
            <Ionicons name="document-text-outline" size={20} color={c.accent} />
            <T size={11} w="semi" style={{ color: c.accent }}>Poster</T>
          </View>
        </View>
        {r.next ? <>
          <Bar frac={r.frac} />
          <T mute size={12.5}>{`${berries(r.toNext, true)} to ${r.next.label}`}</T>
        </> : <T mute size={12.5}>Top rank. Your bounty keeps growing.</T>}
        <BountyBreakdown pts={pts} />
      </Pressable> : null}
      <Pressable onPress={() => router.push('/shop')} accessibilityRole="button" accessibilityLabel="Points shop"
        style={({ pressed, hovered }) => ({ padding: 14, gap: 8, borderRadius: 12, backgroundColor: pressed || hovered ? c.raise : c.panel, borderWidth: 1, borderColor: c.line })}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Ionicons name="sparkles" size={18} color={c.accent} />
          <T w="bold" size={18} style={{ flex: 1 }}>{pts.pts.toLocaleString()} points</T>
          <T w="semi" size={14} style={{ color: c.accent }}>Points shop ›</T>
        </View>
        {nr.next ? <>
          <Bar frac={nr.frac} />
          <T mute size={12.5}>{nr.can ? `You can swap for ${nr.can.label} now · ` : ''}{`${nr.toGo.toLocaleString()} more for ${nr.next.label}`}</T>
        </> : <T mute size={12.5}>{pts.rate && pts.rate.live && pts.rate.pct < pts.rate.pro ? 'You can afford every unlock. Pro opens store discounts, packs and singles.' : 'You can swap for anything in the shop.'}</T>}
      </Pressable>
    </View>
  );
}

// 12 Dec 2026: where the bounty comes from. Activity = every point ever earned at the full (100%) amount;
// Collection = set-completion bounty. Needs earned_bounty from supabase/2026-12-12-points-economy.sql.
export function BountyBreakdown({ pts }) {
  const c = useTheme();
  if (pts.bounty == null || pts.earnedBounty == null) return null;
  const act = Math.max(0, Math.min(pts.bounty, pts.earnedBounty)), col = Math.max(0, pts.bounty - act), tot = act + col;
  return (
    <View style={{ gap: 5 }} accessibilityLabel={`Activity bounty ${berries(act)}, collection${pts.econV >= 1 ? ' and voyage' : ''} bounty ${berries(col)}`}>
      <View style={{ flexDirection: 'row', height: 6, borderRadius: 3, overflow: 'hidden', backgroundColor: c.soft }}>
        {tot ? <View style={{ flex: act || 0.0001, backgroundColor: c.accent }} /> : null}
        {tot && col ? <View style={{ flex: col, backgroundColor: c.gold }} /> : null}
      </View>
      <View style={{ flexDirection: 'row', gap: 14, flexWrap: 'wrap' }}>
        <Key color={c.accent} label={`Activity ${berries(act, true)}`} />
        <Key color={c.gold} label={`${pts.econV >= 1 ? 'Collection and voyages' : 'Collection'} ${berries(col, true)}`} />
      </View>
    </View>
  );
}
function Key({ color, label }) {
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}><View style={{ width: 8, height: 8, borderRadius: 2, backgroundColor: color }} /><T mute size={12}>{label}</T></View>;
}

// "(+15 with Pro)": muted gold with a small Pro mark, for free accounts wherever points are earned
export function ProDelta({ pts, base, size = 12.5 }) {
  const c = useTheme(), p = proPays(pts, base);
  if (p == null) return null;
  return <T size={size} w="semi" style={{ color: c.gold }}>{` (+${p} with `}<Ionicons name="ribbon" size={size - 1} color={c.gold} />{` Pro)`}</T>;
}

// 12 Dec 2026, free accounts while Pro is on: the points this month's rewards would have paid with Pro
export function ProVault({ pts, compact }) {
  const c = useTheme(), d = useData();
  const plan = usePlan(d.session);
  const m = pts.month;
  if (pts.mode !== 'server' || !pts.rate || !pts.rate.live || pts.rate.pct >= pts.rate.pro || !m) return null;
  const x = Math.max(0, m.missed || 0);
  // web: straight to Stripe checkout; in the iPhone app, the Pro page (Apple in-app purchase: no outside payment links there)
  const go = () => { const u = Platform.OS === 'web' ? proCheckout(plan.link, d.session) : null; if (u) Linking.openURL(u); else router.push('/pro'); };
  return (
    <Pressable onPress={go} accessibilityRole="button" accessibilityLabel={`Pro Vault: ${x} points left on the table this month. Unlock my vault`}
      style={({ pressed, hovered }) => ({ padding: compact ? 12 : 14, gap: 8, borderRadius: 12, borderWidth: 1, borderColor: c.gold + '66', backgroundColor: pressed || hovered ? c.raise : c.panel })}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Ionicons name="lock-closed" size={18} color={c.gold} />
        <T w="bold" size={compact ? 14.5 : 16} style={{ flex: 1 }}>Pro Vault</T>
        <T w="semi" size={13.5} style={{ color: c.gold }}>Unlock my vault ›</T>
      </View>
      <T size={13.5}>{x ? `You left ${x.toLocaleString()} points on the table this month (${berries(x, true)} bounty).`
        : `Pro earns ${earnAt(CHECKIN, pts.rate.pro)} a day instead of ${earnAt(CHECKIN, pts.rate.pct)}. Check in today and watch what you’d have had.`}</T>
      {!compact ? <T mute size={12}>{`Free accounts earn ${pts.rate.pct}% of every reward, Pro ${pts.rate.pro}%. Points you’ve already earned stay yours either way.`}</T> : null}
    </Pressable>
  );
}

// Home: one card. Before today's check-in it's the Morning Log nudge; after, your bounty and the next reward.
export function HomeRewardsCard() {
  const c = useTheme(), pts = usePoints();
  if (!(pts.mode === 'server' || pts.mode === 'device')) return null;
  const nr = nextReward(pts.pts, pts), r = pts.bounty != null ? rankOf(pts.bounty) : null;
  const left = (pts.quests || []).filter(q => !q.claimed).length;
  const ready = (pts.quests || []).filter(q => q.done && !q.claimed).length;
  const line = !pts.checkedIn ? `${pts.streak ? `${pts.streak}-day streak · ` : ''}Your movers, ban news and events · +${pts.e(CHECKIN)} points`
    : ready ? `${ready} weekly ${ready === 1 ? 'bounty' : 'bounties'} ready to claim`
    : left ? `${left} weekly ${left === 1 ? 'bounty' : 'bounties'} left this week`
    : 'All weekly bounties done. New ones on Monday.';
  return (
    <Pressable onPress={() => router.push('/rewards')} accessibilityRole="button" accessibilityLabel={pts.checkedIn ? 'Rewards' : 'Daily check-in'}
      style={({ pressed, hovered }) => ({ marginTop: 14, gap: 10, padding: 12, paddingRight: 14, borderRadius: 12,
        backgroundColor: pressed || hovered ? c.raise : c.panel, borderWidth: 1, borderColor: c.accentDim })}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        {r && pts.checkedIn ? <RankBadge rank={r} size={36} /> : <View style={{ width: 36, height: 36, borderRadius: 11, backgroundColor: c.accentDim, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="newspaper-outline" size={19} color={c.accent} />
        </View>}
        <View style={{ flex: 1 }}>
          <T w="semi" size={14.5}>{!pts.checkedIn ? 'Today’s Morning Log' : r ? `${r.label} · ${berries(pts.bounty, true)}` : 'Rewards'}</T>
          <T mute size={12.5} style={ready && pts.checkedIn ? { color: c.accent } : null}>{line}</T>
        </View>
        <Ionicons name="chevron-forward" size={17} color={c.mute} />
      </View>
      {nr.next ? <View style={{ gap: 5 }}>
        <Bar frac={nr.frac} h={6} />
        <T mute size={12}>{`${nr.toGo.toLocaleString()} points to ${nr.next.label}`}</T>
      </View> : null}
    </Pressable>
  );
}

function Claim({ label, onPress, disabled }) {
  const c = useTheme();
  return (
    <Pressable disabled={disabled} onPress={onPress} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed }) => ({ paddingHorizontal: 14, minHeight: 36, borderRadius: 12, justifyContent: 'center', backgroundColor: pressed ? c.accentDim : c.accent })}>
      <T w="bold" size={13.5} style={{ color: c.onAccent }}>{label}</T>
    </Pressable>
  );
}

export function WeeklyBounties({ pts, busy, run }) {
  const c = useTheme();
  const qs = pts.quests;
  if (!qs) return null;
  const n = qs.filter(q => q.claimed).length;
  const claim = q => run(async () => {
    if (await pts.claimQuest(q.id)) {
      haptic('success');
      const all = qs.filter(x => x.claimed || x.id === q.id).length === qs.length;
      toast(all ? `+${pts.e(QUEST_PTS)} points, and +${pts.e(QUEST_ALL)} for finishing all three this week${withPro(pts, QUEST_PTS + QUEST_ALL)}` : `+${pts.e(QUEST_PTS)} points${withPro(pts, QUEST_PTS)}: ${q.label}`);
    }
  });
  return (
    <Panel title="Weekly bounties" right={<T mute size={12.5}>{`${n} of ${qs.length} done`}</T>}>
      <T mute size={12.5}>{`+${pts.e(QUEST_PTS)} each`}<ProDelta pts={pts} base={QUEST_PTS} size={12.5} />{`, +${pts.e(QUEST_ALL)} more for all three. ${weekEnds()}.`}</T>
      {qs.map(q => {
        const m = QUESTS[q.id] || { icon: 'flag-outline', go: '/rewards', sub: '' };
        return (
          <View key={q.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 50 }}>
            <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: q.claimed ? c.accentDim : c.soft, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name={q.claimed ? 'checkmark' : m.icon} size={18} color={q.claimed || q.done ? c.accent : c.mute} />
            </View>
            <View style={{ flex: 1 }}>
              <T w="semi" size={14} style={q.claimed ? { color: c.mute } : null}>{q.label}</T>
              <T mute size={12}>{q.claimed ? 'Done' : q.done ? 'Done: claim your points' : m.sub}</T>
            </View>
            {q.claimed ? <T w="semi" size={13.5} mute>+{pts.e(QUEST_PTS)}</T>
              : q.done ? <Claim label={`Claim +${pts.e(QUEST_PTS)}`} disabled={busy} onPress={() => claim(q)} />
              : <Pressable onPress={() => router.push(m.go)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Go: ${q.label}`}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 36 }}>
                  <T w="semi" size={13.5} style={{ color: c.accent }}>Go</T><Ionicons name="chevron-forward" size={15} color={c.accent} />
                </Pressable>}
          </View>
        );
      })}
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {qs.map(q => <View key={q.id} style={{ flex: 1 }}><Bar frac={q.claimed ? 1 : 0} h={5} /></View>)}
      </View>
    </Panel>
  );
}

// Rank-up rewards (14 Dec 2026, supabase/2026-12-14-rank-rewards.sql): spendable points once per rank, the same on every
// plan. Counted on the bounty earned by activity, so set bounty can't reach them. Shown once rank_v 1 is in the database.
export function RankRewards({ pts, busy, run }) {
  const c = useTheme();
  if (!(pts.rankV >= 1) || pts.act == null) return null;
  const act = pts.act, ready = ranksReady(pts);
  const next = RANK_REWARDS.find(r => act < r.at) || null, prev = [...RANK_REWARDS].reverse().find(r => act >= r.at);
  const claim = r => run(async () => { if (await pts.claimRank(r.id)) { haptic('success'); celebrate(); toast(`+${r.reward.toLocaleString()} points: you reached ${r.label}`); } });
  const claimAll = () => run(async () => { let n = 0; for (const r of ready) { try { if (await pts.claimRank(r.id)) n += r.reward; } catch {} } if (n) celebrate(); toast(n ? `+${n.toLocaleString()} points from rank-ups` : 'Nothing new to claim yet'); });
  return (
    <Panel title="Rank-up rewards" right={<T mute size={12.5}>{`${RANK_REWARDS.filter(r => pts.ranks.has(r.id)).length} of ${RANK_REWARDS.length}`}</T>}>
      <T mute size={12.5}>Points to spend, once for each rank, on every plan. They count the bounty you earn from activity: check-ins, streaks, milestones and weekly bounties. Set bounty doesn’t count here.</T>
      <View style={{ gap: 6 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <T size={13} w="semi">{`Activity bounty ${berries(act, true)}`}</T>
          <T mute size={12.5}>{next ? `${berries(next.at - act, true)} to ${next.label}` : 'Every rank reached'}</T>
        </View>
        <Bar frac={next ? (act - (prev ? prev.at : 0)) / (next.at - (prev ? prev.at : 0)) : 1} h={6} />
      </View>
      {RANK_REWARDS.map(r => {
        const got = pts.ranks.has(r.id), can = !got && act >= r.at;
        return (
          <View key={r.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 }}>
            <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: got || can ? c.accentDim : c.soft, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name={got ? 'checkmark' : r.icon} size={18} color={got || can ? c.accent : c.mute} />
            </View>
            <View style={{ flex: 1 }}>
              <T w="semi" size={14} style={got ? { color: c.mute } : null}>{r.label}</T>
              <T mute size={12}>{got ? 'Claimed' : can ? 'Reached: claim your points' : `At ${berries(r.at, true)} from activity`}</T>
            </View>
            {can ? <Claim label={`Claim +${r.reward.toLocaleString()}`} disabled={busy} onPress={() => claim(r)} />
              : <T w="semi" size={13.5} mute>+{r.reward.toLocaleString()}</T>}
          </View>
        );
      })}
      {ready.length > 1 ? <Button ghost disabled={busy} onPress={claimAll}>{`Claim all (+${ready.reduce((n, r) => n + r.reward, 0).toLocaleString()})`}</Button> : null}
    </Panel>
  );
}

// set completion: bounty only. Steps of a set's card numbers, and (set_v 2) every Leader / every Secret Rare.
const stepText = steps => steps.map(([p, a]) => `${p === 100 ? 'all' : p + '%'} ${berries(a, true)}`).join(' · ');
export function SetBounties({ pts, busy, run }) {
  const d = useData(), c = useTheme();
  const [all, setAll] = useState(false);
  const v = pts.setV || 1;
  const list = useMemo(() => setProgress(d).filter(x => x.have > 0).sort((a, b) => b.pct - a.pct || b.have - a.have), [d.cat, d.owned]);
  if (pts.bounty == null) return null;
  const partsOn = v >= 2;
  const readyOf = x => [
    ...stepsReady(x, pts.sets, v).map(([p, amt]) => ({ x, p, amt, label: `${p}%` })),
    ...(partsOn ? partsReady(x, pts.parts).map(pt => ({ x, part: pt.id, amt: pt.amt, label: pt.label })) : []),
  ];
  const ready = list.flatMap(readyOf);
  const total = ready.reduce((s, r) => s + r.amt, 0);
  const claimAll = () => run(async () => {
    let got = 0;
    for (const r of ready) {
      try { if (r.part) await pts.claimPart(r.x, r.part); else await pts.claimSet(r.x, r.p); got += r.amt; }
      catch (e) { toast(e.message); break; }
    }
    if (got) { haptic('success'); toast(`+${berries(got, true)} bounty from your sets`); }
  });
  const shown = all ? list : list.slice(0, 4);
  return (
    <Panel title="Complete sets" right={<T mute size={12.5}>Bounty only</T>}>
      {partsOn
        ? <T mute size={12.5}>{`Own more of a set’s card numbers: ${stepText(SET_STEPS)}. Every Leader ฿50M, every Secret Rare ฿100M. Starter decks: ${stepText(SET_STEPS_OLD)}.`}</T>
        : <T mute size={12.5}>{`Own 25%, 50%, 75% and all of a set’s card numbers to raise your bounty (${stepText(SET_STEPS_OLD)}).`}</T>}
      {!list.length ? <T mute size={13.5}>Add cards with their card numbers (like OP05-119) and your sets show up here.</T> : null}
      {shown.map(x => {
        const steps = stepsFor(x, v);
        const next = steps.find(([p]) => !pts.sets.has(`set:${x.code}:${p}`));
        const r = readyOf(x);
        const parts = partsOn ? x.parts.filter(pt => !pts.parts.has(`part:${x.code}:${pt.id}`)) : [];
        return (
          <Pressable key={x.code} onPress={() => router.push({ pathname: '/set/[id]', params: { id: x.set } })} accessibilityRole="button" accessibilityLabel={`${x.code}: ${x.have} of ${x.size}`}
            style={{ gap: 6, paddingVertical: 4 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <T w="semi" size={14} style={{ flex: 1 }} numberOfLines={1}>{`${x.code} · ${x.name}`}</T>
              <T mute size={12.5}>{`${x.have} of ${x.size}`}</T>
            </View>
            <Bar frac={x.pct} h={6} />
            <T size={12} style={{ color: r.length ? c.accent : c.mute }}>
              {r.length ? `${r.map(z => z.label).join(', ')}: claim ${berries(r.reduce((s, z) => s + z.amt, 0), true)}`
                : next ? `${Math.ceil((x.size * next[0]) / 100) - x.have} more for ${next[0] === 100 ? 'all of it' : next[0] + '%'} (${berries(next[1], true)})` : 'Complete'}
            </T>
            {parts.length && !r.some(z => z.part) ? (
              <T mute size={11.5}>{parts.map(pt => `${pt.id === 'lead' ? 'Leaders' : 'Secret Rares'} ${pt.have} of ${pt.need} (${berries(pt.amt, true)})`).join(' · ')}</T>
            ) : null}
          </Pressable>
        );
      })}
      {list.length > 4 ? <Button ghost onPress={() => setAll(a => !a)}>{all ? 'Show fewer' : `Show all ${list.length} sets`}</Button> : null}
      {ready.length ? <Button disabled={busy} icon="trophy-outline" onPress={claimAll}>{`Claim ${berries(total, true)} bounty`}</Button> : null}
    </Panel>
  );
}

// release week (set_v 2): 10 different cards from a new booster or extra set, added in its first 14 days
const dayOf = s => niceDay(new Date(s + 'T12:00:00'));
export const eventReady = pts => (pts.events || []).some(e => e.open && !e.claimed && e.have >= e.need);
export function ReleaseBounty({ pts, busy, run }) {
  const c = useTheme();
  const evs = pts.events || [];
  if (pts.bounty == null || !evs.length) return null;
  return (
    <Panel title="Release week" right={<T mute size={12.5}>Bounty only</T>}>
      {evs.map(e => {
        const can = e.open && !e.claimed && e.have >= e.need;
        const claim = () => run(async () => {
          try { await pts.claimEvent(e.code); haptic('success'); toast(`+${berries(e.amt, true)} bounty: ${e.code} release week`); }
          catch (err) { toast(err.message); }
        });
        return (
          <View key={e.code} style={{ gap: 6, paddingVertical: 4 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Ionicons name={e.open ? 'flag-outline' : 'time-outline'} size={16} color={e.open ? c.accent : c.mute} />
              <T w="semi" size={14} style={{ flex: 1 }} numberOfLines={1}>{`${e.code} · ${e.name}`}</T>
              <T mute size={12.5}>{e.open ? `${Math.min(e.have, e.need)} of ${e.need}` : `Starts ${dayOf(e.starts)}`}</T>
            </View>
            {e.open ? <Bar frac={e.claimed ? 1 : Math.min(1, e.have / e.need)} h={6} /> : null}
            <T size={12} style={{ color: can ? c.accent : c.mute }}>
              {e.claimed ? `Claimed ${berries(e.amt, true)}`
                : e.open ? (can ? `Done: claim ${berries(e.amt, true)}` : `Add ${e.need} different ${e.code} cards by ${dayOf(e.ends)} for ${berries(e.amt, true)}`)
                : `Add ${e.need} different cards from it in its first 2 weeks for ${berries(e.amt, true)}`}
            </T>
            {can ? <Button disabled={busy} icon="trophy-outline" onPress={claim}>{`Claim ${berries(e.amt, true)} bounty`}</Button> : null}
          </View>
        );
      })}
    </Panel>
  );
}

// opt-in evening reminder (only on days your streak would end), needs phone notifications on
export function ReminderRow({ pts }) {
  const c = useTheme();
  const [busy, setBusy] = useState(false);
  if (pts.mode !== 'server' || pts.bounty == null) return null;
  const flip = async v => {
    setBusy(true);
    try { await pts.setRemind(v); toast(v ? 'You’ll get one reminder at about 7pm, only on days your streak would end' : 'Streak reminder off'); }
    catch (e) { toast(e.message || String(e)); } finally { setBusy(false); }
  };
  return (
    <View style={{ gap: 6 }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 }}>
      <Ionicons name="alarm-outline" size={18} color={c.mute} />
      <View style={{ flex: 1 }}>
        <T size={13.5}>Remind me at 7pm if my streak’s about to end</T>
        <T mute size={11.5}>Only if you haven’t checked in that day.</T>
      </View>
      <Switch value={pts.remind} disabled={busy} onValueChange={flip} accessibilityLabel="Streak reminder"
        trackColor={{ true: c.accent, false: c.raise }} thumbColor={pts.remind ? c.onAccent : '#ccc'} />
    </View>
    <ShieldPill left={pts.freezeLeft} />
    </View>
  );
}

// 12 Dec 2026: the monthly missed-day cover, made visible ("One missed day a month doesn't break your streak")
export function ShieldPill({ left }) {
  const c = useTheme();
  const t = new Date(new Date().toLocaleString('en-US', { timeZone: 'Australia/Melbourne' }));
  const next = new Date(t.getFullYear(), t.getMonth() + 1, 1).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });
  return (
    <View style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999,
      backgroundColor: left ? c.up + '1f' : c.soft, borderWidth: 1, borderColor: left ? c.up + '55' : c.line }}
      accessibilityLabel={left ? 'One streak save left this month' : `No streak saves left. Resets ${next}`}>
      <Ionicons name={left ? 'shield-checkmark' : 'shield-outline'} size={13} color={left ? c.up : c.mute} />
      <T size={12} w="semi" style={{ color: left ? c.up : c.mute }}>{left ? '1 streak save left this month' : `0 streak saves left (resets ${next})`}</T>
    </View>
  );
}

// ---------- 15 Dec 2026 (econ_v 1, supabase/2026-12-15-points-retention.sql) ----------
// The monthly voyage: one knot for every day you check in and every weekly bounty you claim this month. Five stops pay
// bounty (never points). Missing a day costs nothing: it's a count, not a streak. Starts again on the 1st.
const monthName = m => { const [y, mo] = String(m || '').split('-').map(Number); return y ? new Date(y, mo - 1, 1).toLocaleDateString('en-AU', { month: 'long' }) : 'This month'; };
function daysLeftInMonth() {
  const t = new Date(new Date().toLocaleString('en-US', { timeZone: 'Australia/Melbourne' }));
  return new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate() - t.getDate();
}
export function Voyage({ pts, busy, run, compact }) {
  const c = useTheme();
  const v = pts.voyage;
  if (!(pts.econV >= 1) || !v) return null;
  const ready = voyageReady(pts), last = VOYAGE[VOYAGE.length - 1], next = VOYAGE.find(s => v.knots < s.knots) || null;
  const left = daysLeftInMonth(), total = VOYAGE.reduce((a, s) => a + s.amt, 0);
  const claim = s => run(async () => { await pts.claimVoyage(s.n); haptic('success'); toast(`${s.label}: +${berries(s.amt, true)} bounty`); });
  const head = `${monthName(v.month)} voyage`;
  const sub = next ? `${next.knots - v.knots} more ${next.knots - v.knots === 1 ? 'knot' : 'knots'} to ${next.label} (+${berries(next.amt, true)})` : 'Every stop reached this month';
  if (compact) return (
    <Pressable onPress={() => router.push({ pathname: '/rewards', params: { tab: 'bounties' } })} accessibilityRole="button" accessibilityLabel={`${head}: ${v.knots} of ${last.knots} knots. ${sub}`}
      style={({ pressed, hovered }) => ({ padding: 14, gap: 8, borderRadius: 12, backgroundColor: pressed || hovered ? c.raise : c.panel, borderWidth: 1, borderColor: ready.length ? c.accent : c.line })}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Ionicons name="compass-outline" size={18} color={c.accent} />
        <T w="bold" size={15} style={{ flex: 1 }}>{head}</T>
        <T w="semi" size={13} style={{ color: ready.length ? c.accent : c.mute }}>{ready.length ? 'Bounty to claim ›' : `${v.knots} / ${last.knots} knots`}</T>
      </View>
      <Bar frac={v.knots / last.knots} h={6} />
      <T mute size={12.5}>{sub}</T>
    </Pressable>
  );
  return (
    <Panel title={head} right={<T mute size={12.5}>{left === 0 ? 'Ends tonight' : `${left} ${left === 1 ? 'day' : 'days'} left`}</T>}>
      <T mute size={12.5}>{`Every day you check in and every weekly bounty you claim is one knot. Reach all five stops for ${berries(total, true)} of bounty. It counts days, not a streak, so a missed day costs nothing. A new voyage starts on the 1st.`}</T>
      {/* the route: five stops along one line */}
      <View style={{ gap: 6 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <T size={13} w="semi">{`${v.knots} ${v.knots === 1 ? 'knot' : 'knots'}`}</T>
          <T mute size={12.5}>{sub}</T>
        </View>
        <Bar frac={v.knots / last.knots} h={6} />
      </View>
      {VOYAGE.map(s => {
        const got = v.got.has(s.n), can = !got && v.knots >= s.knots;
        return (
          <View key={s.n} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 }}>
            <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: got || can ? c.accentDim : c.soft, alignItems: 'center', justifyContent: 'center' }}>
              {got ? <Ionicons name="checkmark" size={18} color={c.accent} /> : <T w="bold" size={13} style={{ color: can ? c.accent : c.mute }}>{s.n}</T>}
            </View>
            <View style={{ flex: 1 }}>
              <T w="semi" size={14} style={got ? { color: c.mute } : null}>{s.label}</T>
              <T mute size={12}>{got ? 'Claimed' : can ? 'Reached' : `${s.knots} knots · ${s.knots - v.knots} to go`}</T>
            </View>
            {can ? <Claim label={`+${berries(s.amt, true)}`} disabled={busy} onPress={() => claim(s)} /> : <T w="semi" size={13.5} mute>{`+${berries(s.amt, true)}`}</T>}
          </View>
        );
      })}
      {v.done ? <T mute size={12.5}>{`Voyages completed: ${v.done}`}</T> : null}
    </Panel>
  );
}

// Welcome back: shown for a week after someone returns from 7+ days away. Check in on 3 days in that week for bounty,
// and 3 days of Pro for accounts without it. Once every 60 days.
export function Comeback({ pts, busy, run, onPro }) {
  const c = useTheme();
  const b = pts.comeback;
  if (!(pts.econV >= 1) || !b || b.claimed) return null;
  const ready = comebackReady(pts), free = pts.rate && pts.rate.live && pts.rate.pct < pts.rate.pro;
  const until = new Date(b.until + 'T12:00:00');
  const claim = () => run(async () => {
    const r = await pts.claimComeback();
    if (!r.claimed) return;
    haptic('success');
    toast(r.proDays ? `Welcome back: +${berries(100, true)} bounty and Pro is on for ${r.proDays} days` : `Welcome back: +${berries(100, true)} bounty`);
    if (r.proDays && onPro) onPro();
  });
  return (
    <View style={{ padding: 14, gap: 10, borderRadius: 12, backgroundColor: c.panel, borderWidth: 1, borderColor: c.accent }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Ionicons name="boat-outline" size={20} color={c.accent} />
        <T w="bold" size={17} style={{ flex: 1 }}>Welcome back</T>
        <T mute size={12.5}>{`Until ${niceDay(until)}`}</T>
      </View>
      <T size={13.5}>{`Check in on 3 days this week for +${berries(100, true)} bounty${free ? ' and 3 days of Pro, free' : ''}.`}</T>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {Array.from({ length: b.need }, (_, i) => (
          <View key={i} style={{ flex: 1, height: 8, borderRadius: 4, backgroundColor: i < b.days ? c.accent : c.soft }} />
        ))}
      </View>
      {ready ? <Button icon="gift-outline" disabled={busy} onPress={claim}>Claim your welcome back</Button>
        : <T mute size={12.5}>{`${b.days} of ${b.need} days done${pts.checkedIn ? '. Next one tomorrow.' : '. Open today’s log to add one.'}`}</T>}
    </View>
  );
}

// Treasure chest: status for points spent so far. Spending never lowers your bounty, and this makes it count for something.
export function ChestLine({ pts, spent, small }) {
  const c = useTheme();
  const v = spent != null ? spent : pts && pts.spent;
  if (spent == null && !(pts && pts.econV >= 1)) return null;
  const ch = chestOf(v);
  if (small) return ch.cur ? (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }} accessibilityLabel={`${ch.cur.label}: ${ch.spent.toLocaleString()} points spent`}>
      <Ionicons name="cube" size={14} color={ch.cur.color} />
      <T w="semi" size={12.5} style={{ color: ch.cur.color }}>{ch.cur.label}</T>
    </View>
  ) : null;
  return (
    <View style={{ gap: 6 }} accessibilityLabel={`${ch.cur ? ch.cur.label : 'No chest yet'}. ${ch.spent.toLocaleString()} points spent`}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Ionicons name={ch.cur ? 'cube' : 'cube-outline'} size={17} color={ch.cur ? ch.cur.color : c.mute} />
        <T w="semi" size={13.5} style={{ flex: 1, color: ch.cur ? ch.cur.color : c.ink }}>{ch.cur ? ch.cur.label : 'Your treasure chest'}</T>
        <T mute size={12.5}>{`${ch.spent.toLocaleString()} spent`}</T>
      </View>
      {ch.next ? <>
        <Bar frac={ch.frac} h={5} color={ch.next.color} />
        <T mute size={12}>{`Spend ${ch.toNext.toLocaleString()} more for the ${ch.next.label}. It shows on your trade list. Spending never lowers your bounty.`}</T>
      </> : <T mute size={12}>The biggest chest there is. It shows on your trade list.</T>}
    </View>
  );
}
export { CHESTS };

// ---------- 15 Dec 2026 (bind_v 1, supabase/2026-12-15d-looks-quests.sql) ----------
// Daily quests: three a day from the database, each with a live progress bar and a one-tap claim. Bounty only (never
// points), ฿3M each and ฿6M more for all three, so a day can pay ฿15M at most. They start again at midnight.
export function DailyQuests({ pts, busy, run }) {
  const c = useTheme();
  const dq = pts.daily;
  if (!dq || !dq.list.length) return null;
  const st = dailyState(dq.list, dq.all);
  const claim = q => run(async () => {
    const r = await pts.claimDaily(q.id);
    if (!r.claimed) return;
    haptic('success');
    toast(r.all ? `+${berries(DAILY_EACH + DAILY_ALL, true)} bounty · All three daily quests done` : `+${berries(DAILY_EACH, true)} bounty · ${(DAILY[q.id] || q).label}`);
  });
  return (
    <Panel title="Daily quests" right={<T mute size={12.5}>{`${st.claimed} of ${dq.list.length} done`}</T>}>
      <T mute size={12.5}>{`${berries(DAILY_EACH, true)} bounty each, ${berries(DAILY_ALL, true)} more for all three. New quests at midnight.`}</T>
      {dq.list.map(q => {
        const m = DAILY[q.id] || { icon: 'flag-outline', go: '/rewards', label: q.label }, done = q.have >= q.need;
        return (
          <View key={q.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 54 }}>
            <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: q.claimed ? c.accentDim : c.soft, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name={q.claimed ? 'checkmark' : m.icon} size={18} color={q.claimed || done ? c.accent : c.mute} />
            </View>
            <View style={{ flex: 1, gap: 5 }}>
              <T w="semi" size={14} style={q.claimed ? { color: c.mute } : null}>{m.label}</T>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View style={{ flex: 1 }}><Bar frac={q.claimed ? 1 : q.have / q.need} h={5} color={done || q.claimed ? c.up : undefined} /></View>
                <T mute size={12}>{q.claimed ? 'Done' : `${Math.min(q.have, q.need)} / ${q.need}`}</T>
              </View>
            </View>
            {q.claimed ? <T w="semi" size={13} mute>{`+${berries(DAILY_EACH, true)}`}</T>
              : done ? <Claim label={`Claim ${berries(DAILY_EACH, true)}`} disabled={busy} onPress={() => claim(q)} />
              : <Pressable onPress={() => router.push(m.go)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Go: ${m.label}`}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 36 }}>
                  <T w="semi" size={13.5} style={{ color: c.accent }}>Go</T><Ionicons name="chevron-forward" size={15} color={c.accent} />
                </Pressable>}
          </View>
        );
      })}
      {dq.all ? <T size={12.5} style={{ color: c.up }}>{`All three done: +${berries(DAILY_ALL, true)} bounty paid.`}</T> : null}
    </Panel>
  );
}
export const dailyReady = pts => !!(pts && pts.daily && dailyState(pts.daily.list, pts.daily.all).ready.length);

// The seven days up to the next streak bonus, with what each pays, and the crate that comes with day 7.
// The amounts are the same as before (a check-in each day, the 7-day bonus on the seventh); this only shows them.
export function StreakLadder({ pts }) {
  const c = useTheme();
  const steps = ladder(pts.streak, pts.checkedIn, CHECKIN, WEEK_BONUS);
  const crates = pts.bindV >= 1;
  return (
    <View style={{ flexDirection: 'row', gap: 4 }} accessibilityLabel={`Seven-day ladder. Day ${steps[6].day} pays the streak bonus${crates ? ' and a crate' : ''}.`}>
      {steps.map(s => (
        <View key={s.day} style={{ flex: 1, alignItems: 'center', gap: 4, paddingVertical: 7, borderRadius: 8, borderWidth: 1,
          borderColor: s.today ? c.strong : s.crate ? c.brandHair : c.line, backgroundColor: s.done ? c.accentDim : 'transparent' }}>
          <T size={11} mute>{`Day ${s.day}`}</T>
          {s.crate && crates ? <Ionicons name="gift" size={15} color={c.brand} /> : <Ionicons name={s.done ? 'checkmark' : 'ellipse-outline'} size={15} color={s.done ? c.accent : c.off} />}
          <T size={11} w={s.crate ? 'medium' : undefined} style={{ color: s.crate ? c.brand : s.done ? c.ink : c.mute }}>{`+${pts.e(s.pts)}`}</T>
        </View>
      ))}
    </View>
  );
}

// The Day 7 crate: one for every streak bonus (each 7th day, and day 30). What it holds is fixed and shown before
// you open it: the next binder look in a set order that you don't own, or bounty once you own them all.
export function Crate({ pts, busy, run }) {
  const c = useTheme();
  if (!pts.crate) return null;
  const next = nextCrate(pts.unlocks), n = pts.crate.waiting;
  const what = next.item ? next.item.label : `${berries(next.bounty, true)} bounty`;
  const open = () => run(async () => {
    const r = await pts.claimCrate();
    haptic('success');
    toast(r.item ? `Crate opened · ${r.label || what} is yours` : `Crate opened · +${berries(r.bounty, true)} bounty`, r.item ? { action: { label: 'My binders', onPress: () => router.push('/binders') } } : undefined);
  });
  const nb = nextBonus(pts.streak);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: n ? c.brandHair : c.line, backgroundColor: n ? c.brandTint : 'transparent' }}>
      <Ionicons name={n ? 'gift' : 'gift-outline'} size={22} color={n ? c.brand : c.mute} />
      <View style={{ flex: 1 }}>
        <T w="semi" size={14}>{n ? `${n === 1 ? 'A crate is' : `${n} crates are`} waiting` : 'Day 7 crate'}</T>
        <T mute size={12}>{n ? `Inside: ${what}. Fixed, not random.` : `In ${nb.inDays} ${nb.inDays === 1 ? 'day' : 'days'}, with your streak bonus. Inside: ${what}.`}</T>
      </View>
      {n ? <Button small disabled={busy} onPress={open}>Open</Button> : null}
    </View>
  );
}

// Binder milestones: once per account, bounty only. The database says which are done.
export function BinderMilestones({ pts, busy, run }) {
  const c = useTheme();
  if (!pts.bms) return null;
  const by = new Map(pts.bms.map(x => [x.id, x]));
  const list = BINDER_MS.filter(m => by.has(m.id));
  if (!list.length) return null;
  const claim = m => run(async () => { if (await pts.claimBinderMs(m.id)) { haptic('success'); toast(`+${berries(m.amt, true)} bounty · ${m.label}`); } });
  return (
    <Panel title="Binder milestones" right={<T mute size={12.5}>{`${list.filter(m => by.get(m.id).claimed).length} of ${list.length} done`}</T>}>
      {list.map(m => {
        const s = by.get(m.id), ready = s.done && !s.claimed;
        return (
          <View key={m.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 }}>
            <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: s.claimed ? c.accentDim : c.soft, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name={s.claimed ? 'checkmark' : m.icon} size={18} color={s.claimed || ready ? c.accent : c.mute} />
            </View>
            <View style={{ flex: 1 }}>
              <T w="semi" size={14} style={s.claimed ? { color: c.mute } : null}>{m.label}</T>
              <T mute size={12}>{s.claimed ? 'Done' : m.sub}</T>
            </View>
            {s.claimed ? <T w="semi" size={13} mute>{`+${berries(m.amt, true)}`}</T>
              : ready ? <Claim label={`Claim ${berries(m.amt, true)}`} disabled={busy} onPress={() => claim(m)} />
              : <Pressable onPress={() => router.push(m.go)} hitSlop={8} accessibilityRole="button" accessibilityLabel={m.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <T w="semi" size={13} mute>{`+${berries(m.amt, true)}`}</T><Ionicons name="chevron-forward" size={15} color={c.mute} />
                </Pressable>}
          </View>
        );
      })}
    </Panel>
  );
}
export const binderMsReady = pts => !!(pts && pts.bms && pts.bms.some(x => x.done && !x.claimed));

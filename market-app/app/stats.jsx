// Owner stats (25 Nov 2026): is the app working? Only the owner's account can see this (checked by the database).
// Numbers come from owner_stats() in supabase/2026-11-25-rewards.sql: sign-ups, who comes back, check-ins,
// points owed, swaps to send, and which features get used.
import React, { useCallback, useEffect, useState } from 'react';
import { Image, Linking, Pressable, ScrollView, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { supabase, useData } from '../src/data';
import { useTheme } from '../src/theme';
import { Button, Field, Loading, Panel, T } from '../src/ui';
import { loadTester } from '../src/beta';
import { toast } from '../src/toast';
import { audOf } from '../src/points';
import { useSettings } from '../src/earn';
import { HUB_SQL, ownerProofSet, ownerProofs, proofUrl } from '../src/tradehub';

const FEATURE = { open: 'Opened the app', checkin: 'Daily check-in', search: 'Searched', card_add: 'Added to collection', scan_add: 'Scanned and added', trade_qr: 'Opened trade QR', trade_list: 'Viewed a trade list', alert_set: 'Set a price alert',
  import: 'Imported a CSV', export: 'Exported a CSV', trade: 'Trade calculator', deck: 'Deck price', sets: 'Set progress', sales: 'Sales report', watchlist: 'Watchlist',
  rewards: 'Rewards page', shop: 'Points shop', share: 'Shared a group', meta: 'Ban & Meta Radar', promos: 'Promos & prize events', binders: 'Binders',
  movers: 'Market movers', poster: 'Bounty poster', restocks: 'Restocks', buy_tcg: 'Tapped a TCGplayer link', buy_ebay: 'Tapped an eBay link', store: 'Our store', listing: 'Opened a store listing', store_ask: 'Asked to buy', store_pay: 'Went to pay in the store', pro: 'Pro page', pro_start: 'Went to pay for Pro',
  decks: 'Decks', topdeck: 'A winning deck', deck_view: 'One of their decks', trades: 'Trade requests', traders: 'Find traders', verified: 'Verified trades', consign: 'Sell through our store', report: 'Weekly report', pnl: 'Profit & loss', ebay_row: 'eBay shop list',
  binderscan: 'Scan a binder page', scan_photo: 'Photo mode', scan_photo_read: 'Photo mode, cards read', pick: 'Deals page', pick_open: 'Opened the top pick', pick_locked: 'Tapped a locked top pick', pick_ourprice: 'Checked our price from a deal', solid_open: 'Opened a solid value deal',
  board_locked: 'Tapped the locked deals board', suggest_open: 'Opened the suggested pick', suggest_locked: 'Tapped a locked suggested pick', signals_locked: 'Tapped locked market signals', help: 'How to spot a fake', sponsors: 'Featured shops page' };
const pct = ([r, e]) => (e ? `${Math.round((r / e) * 100)}%` : '–');

export default function Stats() {
  const d = useData(), c = useTheme(), settings = useSettings();
  const [st, setSt] = useState({ status: 'loading' });
  const load = useCallback(async () => {
    if (!supabase || !d.session) { setSt({ status: 'signedout' }); return; }
    const who = await supabase.rpc('am_owner');
    if (who.error) { setSt({ status: /could not find|does not exist/i.test(who.error.message) || who.error.code === 'PGRST202' ? 'missing' : 'error', error: who.error.message }); return; }
    if (!who.data?.owner) { setSt({ status: who.data?.claimable ? 'claimable' : 'notowner' }); return; }
    const r = await supabase.rpc('owner_stats');
    if (r.error) setSt({ status: 'error', error: r.error.message }); else setSt({ status: 'ok', s: r.data });
  }, [d.session]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const claim = async () => { const r = await supabase.rpc('claim_owner'); if (r.error) toast(r.error.message); else { toast(r.data ? 'You’re the owner now' : 'Someone else is already the owner'); load(); } };
  const setSwap = async (id, status) => { const r = await supabase.rpc('owner_set_swap', { rid: id, new_status: status }); if (r.error) toast(r.error.message); else { toast(status === 'sent' ? 'Marked as sent' : 'Cancelled, points returned'); load(); } };

  const s = st.s;
  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={{ padding: 18, paddingTop: 8, paddingBottom: 60, gap: 14, width: '100%', maxWidth: 820, alignSelf: 'center' }}>
      <View style={{ gap: 4 }}>
        <T w="bold" size={30}>Owner stats</T>
        <T mute size={14}>Is the app working? Only your account can see this.</T>
      </View>

      {st.status === 'loading' ? <Loading rows={4} /> : null}
      {st.status === 'signedout' ? <Panel><T>Sign in with the owner account to see stats.</T><Button onPress={() => router.push({ pathname: '/account', params: { back: '1' } })}>Sign in</Button></Panel> : null}
      {st.status === 'missing' ? <Panel><T w="semi">One step first</T><T mute size={14}>Run supabase/2026-11-25-rewards.sql in Supabase → SQL Editor, then come back.</T><Button ghost onPress={load}>Check again</Button></Panel> : null}
      {st.status === 'error' ? <Panel><T w="semi">Couldn’t load stats</T><T mute size={13.5}>{st.error}</T><Button ghost onPress={load}>Try again</Button></Panel> : null}
      {st.status === 'notowner' ? <Panel><T>Only the owner can see this page.</T></Panel> : null}
      {st.status === 'claimable' ? <Panel>
        <T w="semi" size={16}>No owner set yet</T>
        <T mute size={14}>The first account to press this becomes the owner and is the only one that can see stats and manage swaps. Do it from your own account.</T>
        <Button onPress={claim}>Make me the owner</Button>
      </Panel> : null}

      {st.status === 'ok' ? <Panel title="Owner dashboard">
        <T mute size={12.5}>Recommendation performance, why listings don’t become deals, printing conflicts and what the jobs use, with date filters.</T>
        <Button ghost icon="speedometer-outline" onPress={() => router.push('/owner')}>Open</Button>
      </Panel> : null}

      {st.status === 'ok' ? <Panel title="Top Pick accuracy and rejected deals">
        <T mute size={12.5}>Every recommendation published, what the card sold for afterwards, and where eBay listings stop on the way to a deal.</T>
        <Button ghost icon="analytics-outline" onPress={() => router.push('/picks')}>Open</Button>
      </Panel> : null}

      {s ? <>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          <Big label="Accounts" value={s.users} sub={`${s.new7} new this week`} />
          <Big label="Active today" value={s.active_today} sub={`${s.active7} this week · ${s.active30} this month`} />
          <Big label="Points owed" value={`A$${audOf(s.points.outstanding, settings.points_per_aud).toFixed(2)}`} sub={`${s.points.outstanding.toLocaleString()} pts across ${s.points.holders} people`} />
        </View>

        <Panel title="Do people come back?">
          <T mute size={12.5}>Of the people who signed up long enough ago, how many used the app again on day 1, in week 2 (days 7–13) and in month 2 (days 30–59).</T>
          <Row label="Next day (D1)" value={pct(s.retention.d1)} sub={`${s.retention.d1[0]} of ${s.retention.d1[1]}`} />
          <Row label="Week 2 (D7)" value={pct(s.retention.d7)} sub={`${s.retention.d7[0]} of ${s.retention.d7[1]}`} />
          <Row label="Month 2 (D30)" value={pct(s.retention.d30)} sub={`${s.retention.d30[0]} of ${s.retention.d30[1]}`} />
          <View style={{ height: 1, backgroundColor: c.line }} />
          <Row label="Week 2, people who used Rewards" value={pct(s.retention.d7_rewards)} sub={`${s.retention.d7_rewards[0]} of ${s.retention.d7_rewards[1]}`} />
          <Row label="Week 2, people who didn’t" value={pct(s.retention.d7_no_rewards)} sub={`${s.retention.d7_no_rewards[0]} of ${s.retention.d7_no_rewards[1]}`} />
          <T mute size={12}>If Rewards users come back clearly more often, points are doing their job. With only a few testers, treat these as hints.</T>
        </Panel>

        <Panel title="Check-ins, last 14 days">
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 4, height: 90 }}>
            {s.checkins14.map(x => {
              const max = Math.max(1, ...s.checkins14.map(y => y.n));
              return <View key={x.day} style={{ flex: 1, alignItems: 'center', gap: 4 }}>
                <T size={10.5} mute>{x.n || ''}</T>
                <View style={{ width: '100%', height: Math.max(2, (x.n / max) * 60), borderRadius: 4, backgroundColor: x.n ? c.accent : c.soft }} />
              </View>;
            })}
          </View>
          <T mute size={12}>{`${s.checkins14[0].day} to ${s.checkins14[s.checkins14.length - 1].day}`}</T>
        </Panel>

        <Panel title="Points">
          <Row label="Given out" value={s.points.issued.toLocaleString()} sub={`A$${audOf(s.points.issued, settings.points_per_aud).toFixed(2)}`} />
          <Row label="Swapped" value={s.points.spent.toLocaleString()} sub={`A$${audOf(s.points.spent, settings.points_per_aud).toFixed(2)} · ${s.points.issued ? Math.round((s.points.spent / s.points.issued) * 100) : 0}% of points given`} />
          <Row label="Still owed" value={s.points.outstanding.toLocaleString()} sub={`A$${audOf(s.points.outstanding, settings.points_per_aud).toFixed(2)} you could be asked for`} />
          {Object.keys(s.milestones || {}).length ? <T mute size={12.5}>{'Milestones claimed: ' + Object.entries(s.milestones).map(([k, n]) => `${k} ${n}`).join(' · ')}</T> : null}
        </Panel>

        <Panel title={`Swaps (${s.swaps.filter(x => x.status === 'requested').length} waiting)`}>
          {!s.swaps.length ? <T mute size={13.5}>No swaps yet.</T> : s.swaps.map(x => (
            <View key={x.id} style={{ gap: 6, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: c.line }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
                <T w="semi" size={14} style={{ flex: 1 }}>{x.label}</T>
                <T size={13} style={{ color: x.status === 'requested' ? c.accent : c.mute }}>{x.status === 'requested' ? 'waiting' : x.status}</T>
              </View>
              <T mute size={12}>{`${x.email || 'unknown'} · ${x.cost.toLocaleString()} pts · ${new Date(x.at).toLocaleString('en-AU', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}`}</T>
              {x.status === 'requested' ? <View style={{ flexDirection: 'row', gap: 14 }}>
                <Pressable onPress={() => setSwap(x.id, 'sent')} hitSlop={8}><T w="semi" size={13.5} style={{ color: c.accent }}>Mark sent</T></Pressable>
                <Pressable onPress={() => setSwap(x.id, 'cancelled')} hitSlop={8}><T w="semi" size={13.5} style={{ color: c.down }}>Cancel and refund</T></Pressable>
              </View> : null}
            </View>
          ))}
        </Panel>

        <Errors />
        <Reports />
        <Proofs />

        <Testers />

        <Panel title="What people use (last 30 days)">
          {!s.features.length ? <T mute size={13.5}>Nothing recorded yet.</T> : s.features.map(f => (
            <Row key={f.name} label={FEATURE[f.name] || f.name} value={`${f.people} ${f.people === 1 ? 'person' : 'people'}`} sub={`${f.times} times`} />
          ))}
        </Panel>
        <T mute size={12}>{`As of ${s.today} (Melbourne). Pull down or reopen to refresh.`}</T>
        <Button ghost onPress={load}>Refresh</Button>
      </> : null}
    </ScrollView>
  );
}

// Trade reports (17 Dec 2026, supabase/2026-12-17b-trade-reports.sql): what people reported in trading. The terms promise
// an answer within 24 hours, so open ones come first with the time left; a phone notification arrives for each new one
// (restock_alerts.py). "Stop them trading" takes the person off search and closes their requests.
const hoursLeft = at => Math.round(24 - (Date.now() - new Date(at).getTime()) / 3600000);
// Errors people ran into (30 Dec 2026, src/errors.jsx): the same one on the same page and version is one line, counted
function Errors() {
  const c = useTheme();
  const [st, setSt] = useState({ status: 'loading', list: [] }), [open, setOpen] = useState(null);
  const load = useCallback(async () => {
    const r = await supabase.rpc('owner_errors');
    if (r.error) setSt({ status: /could not find|does not exist/i.test(r.error.message) || r.error.code === 'PGRST202' ? 'missing' : 'error', error: r.error.message, list: [] });
    else setSt({ status: 'ok', list: r.data || [] });
  }, []);
  useEffect(() => { load(); }, [load]);
  const clear = async () => { const r = await supabase.rpc('owner_errors_clear'); if (r.error) toast(r.error.message); else { toast('Cleared'); load(); } };
  const day = t => new Date(t).toLocaleString('en-AU', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  return (
    <Panel title="Errors people ran into">
      {st.status === 'loading' ? <Loading rows={2} />
        : st.status === 'missing' ? <T mute size={13.5}>Run supabase/2026-12-30-audit-fixes.sql in Supabase → SQL Editor to start keeping these.</T>
        : st.status === 'error' ? <T mute size={13.5}>{st.error}</T>
        : !st.list.length ? <T mute size={13.5}>None. When a page breaks for someone, it shows up here.</T> : <>
          {st.list.map(x => (
            <Pressable key={x.id} testID={`error-${x.id}`} onPress={() => setOpen(open === x.id ? null : x.id)} accessibilityRole="button" aria-expanded={open === x.id}
              style={{ gap: 3, paddingVertical: 10, borderTopWidth: 1, borderTopColor: c.line }}>
              <T w="semi" size={14}>{x.message}</T>
              <T mute size={12.5}>{`${x.page || '/'} · ${x.times} ${x.times === 1 ? 'time' : 'times'} · last ${day(x.last_at)} · ${x.platform || 'web'} · version ${x.version || '?'}`}</T>
              {open === x.id && x.stack ? <T mute mono size={11}>{x.stack}</T> : null}
            </Pressable>))}
          <Button ghost onPress={clear}>Clear the list</Button>
        </>}
    </Panel>
  );
}

function Reports() {
  const c = useTheme();
  const [st, setSt] = useState({ status: 'loading', list: [] });
  const [busy, setBusy] = useState(null), [older, setOlder] = useState(false);
  const load = useCallback(async () => {
    const r = await supabase.rpc('owner_reports');
    if (r.error) setSt({ status: /could not find|does not exist/i.test(r.error.message) || r.error.code === 'PGRST202' ? 'missing' : 'error', error: r.error.message, list: [] });
    else setSt({ status: 'ok', list: r.data || [] });
  }, []);
  useEffect(() => { load(); }, [load]);
  const act = async (x, fn, args, said) => {
    if (busy) return;
    setBusy(x.id);
    const r = await supabase.rpc(fn, args);
    setBusy(null);
    if (r.error) { toast(r.error.message); return; }
    toast(said);
    load();
  };
  const open = st.list.filter(x => !x.done), done = st.list.filter(x => x.done);
  const row = x => {
    const left = hoursLeft(x.at), who = x.name || 'A OneMate collector';
    const words = x.said && (x.said.from_them ? x.said.message : x.said.reply);
    return (
      <View key={x.id} testID={`report-${x.id}`} style={{ gap: 5, paddingVertical: 10, borderTopWidth: 1, borderTopColor: c.line }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
          <T w="semi" size={14} style={{ flex: 1 }}>{`${who}: ${x.reason}`}</T>
          {x.done ? <T mute size={12.5}>{x.banned ? 'Stopped from trading' : 'Dealt with'}</T>
            : <T w="semi" size={12.5} style={{ color: left <= 6 ? c.down : c.mute }}>{left > 0 ? `${left} h left` : 'Over 24 hours'}</T>}
        </View>
        {x.note ? <T size={13.5}>{`“${x.note}”`}</T> : null}
        {words ? <T mute size={13}>{`They wrote: “${words}”`}</T> : null}
        <T mute size={12}>{`${x.reported || 'account deleted'}${x.place ? ` · ${x.place}` : ''} · reported by ${x.reporter || 'a deleted account'} · ${new Date(x.at).toLocaleString('en-AU', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}`}</T>
        {x.others ? <T size={12.5} style={{ color: c.down }}>{`${x.others} other ${x.others === 1 ? 'report' : 'reports'} about this person`}</T> : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 18, minHeight: 32, alignItems: 'center' }}>
          {!x.done ? <Pressable disabled={busy === x.id} onPress={() => act(x, 'owner_report_done', { p_id: x.id, p_ban: false }, 'Marked as dealt with')} hitSlop={10} accessibilityRole="button"><T w="semi" size={13.5} style={{ color: c.accent }}>Mark dealt with</T></Pressable> : null}
          {!x.banned && x.reported ? <Pressable disabled={busy === x.id} onPress={() => act(x, 'owner_report_done', { p_id: x.id, p_ban: true }, `${who} can no longer trade`)} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Stop ${who} trading`}><T w="semi" size={13.5} style={{ color: c.down }}>Stop them trading</T></Pressable> : null}
          {x.banned ? <Pressable disabled={busy === x.id} onPress={() => act(x, 'owner_report_unban', { p_id: x.id }, `${who} can trade again`)} hitSlop={10} accessibilityRole="button"><T w="semi" size={13.5} style={{ color: c.mute }}>Let them trade again</T></Pressable> : null}
        </View>
      </View>
    );
  };
  return (
    <Panel title={st.status === 'ok' && open.length ? `Trade reports (${open.length} to answer)` : 'Trade reports'}>
      <T mute size={12.5}>When someone reports a trader it lands here, and your phone gets a notification if notifications are on for this account. Answer within 24 hours.</T>
      {st.status === 'missing' ? <><T w="semi" size={14}>One step first</T><T mute size={13.5}>Run supabase/2026-12-17b-trade-reports.sql in Supabase → SQL Editor, then come back. Until then reports are only in the trade_reports table.</T><Button ghost onPress={load}>Check again</Button></> : null}
      {st.status === 'error' ? <T mute size={13}>{st.error}</T> : null}
      {st.status === 'ok' ? <>
        {!open.length ? <T mute size={13.5}>No open reports.</T> : open.map(row)}
        {done.length ? <Pressable onPress={() => setOlder(v => !v)} hitSlop={8} accessibilityRole="button"><T w="semi" size={13} style={{ color: c.mute }}>{older ? 'Hide dealt with' : `Show dealt with (${done.length})`}</T></Pressable> : null}
        {older ? done.map(row) : null}
      </> : null}
    </Panel>
  );
}

// Binder photos (18 Dec 2026, supabase/2026-12-18c-trades-hub.sql): people send one photo of a page of their trade binder
// beside a handwritten note of their trade name and the date. A glance each: "Sighted" puts "Binder sighted · today"
// beside their name; "Doesn't pass" tells them why. Their list is live either way, so nothing waits on this.
const NO_WHY = ['Can’t read the name or date', 'No binder page in the photo', 'The name doesn’t match the trade name'];
function Proofs() {
  const c = useTheme();
  const [st, setSt] = useState({ status: 'loading', list: [] });
  const [urls, setUrls] = useState({}), [busy, setBusy] = useState(null), [why, setWhy] = useState(null), [older, setOlder] = useState(false);
  const load = useCallback(async () => {
    const r = await ownerProofs();
    setSt(r);
    const need = (r.list || []).filter(x => x.status === 'new').slice(0, 12);
    const got = await Promise.all(need.map(x => proofUrl(x.path)));
    setUrls(Object.fromEntries(need.map((x, i) => [x.user_id, got[i]])));
  }, []);
  useEffect(() => { load(); }, [load]);
  const answer = async (x, ok, note) => {
    if (busy) return;
    setBusy(x.user_id);
    try { await ownerProofSet(x.user_id, ok, note); toast(ok ? `${x.name}: binder sighted` : `${x.name}: told it didn’t pass`); setWhy(null); await load(); }
    catch (e) { toast(e.message); }
    setBusy(null);
  };
  const open = st.list.filter(x => x.status === 'new'), done = st.list.filter(x => x.status !== 'new');
  const when = iso => new Date(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });
  return (
    <Panel title={st.status === 'ok' && open.length ? `Binder photos (${open.length} to look at)` : 'Binder photos'}>
      <T mute size={12.5}>Look for a binder page and a handwritten note with their trade name and a recent date. It’s a sighting, not a check of the cards. Lists are live whether or not you’ve looked.</T>
      {st.status === 'missing' ? <><T w="semi" size={14}>One step first</T><T mute size={13.5}>{`Run ${HUB_SQL} in Supabase → SQL Editor, then come back.`}</T></> : null}
      {st.status === 'error' ? <T mute size={13}>{st.error}</T> : null}
      {st.status === 'ok' && !open.length ? <T mute size={13.5}>No photos waiting.</T> : null}
      {open.map(x => (
        <View key={x.user_id} testID={`proof-${x.user_id}`} style={{ gap: 8, paddingVertical: 10, borderTopWidth: 1, borderTopColor: c.line }}>
          <T w="semi" size={14}>{[x.name, [x.place, x.state].filter(Boolean).join(', ')].filter(Boolean).join(' · ')}</T>
          <T mute size={12}>{[x.email, `sent ${when(x.sent_at)}`, x.sighted_at ? `sighted before on ${when(x.sighted_at)}` : null].filter(Boolean).join(' · ')}</T>
          {urls[x.user_id] ? <Pressable onPress={() => Linking.openURL(urls[x.user_id])} accessibilityRole="button" accessibilityLabel="Open the photo full size">
            <Image source={{ uri: urls[x.user_id] }} resizeMode="contain" style={{ width: '100%', height: 280, borderRadius: 8, backgroundColor: c.soft }} /></Pressable>
            : <T mute size={12.5}>The photo didn’t load. Pull down to try again.</T>}
          {why === x.user_id ? <View style={{ gap: 6 }}>
            <T mute size={12.5}>Why? They’ll see this.</T>
            {NO_WHY.map(n => <Button key={n} small ghost disabled={busy === x.user_id} onPress={() => answer(x, false, n)}>{n}</Button>)}
            <Pressable onPress={() => setWhy(null)} hitSlop={8} accessibilityRole="button"><T mute size={13}>Cancel</T></Pressable>
          </View> : <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button small disabled={busy === x.user_id} onPress={() => answer(x, true)} style={{ flexGrow: 1 }}>Sighted</Button>
            <Button small ghost disabled={busy === x.user_id} onPress={() => setWhy(x.user_id)} style={{ flexGrow: 1 }}>Doesn’t pass</Button>
          </View>}
        </View>
      ))}
      {done.length ? <Pressable onPress={() => setOlder(v => !v)} hitSlop={8} accessibilityRole="button"><T w="semi" size={13} style={{ color: c.mute }}>{older ? 'Hide answered' : `Show answered (${done.length})`}</T></Pressable> : null}
      {older ? done.map(x => (
        <View key={x.user_id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, borderTopWidth: 1, borderTopColor: c.line }}>
          <View style={{ flex: 1 }}>
            <T size={13.5}>{x.name}</T>
            <T mute size={12}>{x.status === 'ok' ? `Sighted ${when(x.sighted_at || x.seen_at)}` : `Didn’t pass${x.note ? `: ${x.note}` : ''}`}</T>
          </View>
          {x.status === 'ok' ? <Button small ghost disabled={busy === x.user_id} onPress={() => answer(x, false, 'Badge removed')}>Remove badge</Button> : null}
        </View>
      )) : null}
    </Panel>
  );
}

// Testers (17 Dec 2026, supabase/2026-12-17-testers.sql): the accounts that get the tools still being tested
// (src/beta.jsx). Add by the email they signed up with; it works with or without Pro.
function Testers() {
  const c = useTheme(), d = useData();
  const [st, setSt] = useState({ status: 'loading', list: [] });
  const [email, setEmail] = useState(''), [busy, setBusy] = useState(false), [msg, setMsg] = useState(null);
  const load = useCallback(async () => {
    const r = await supabase.rpc('owner_testers');
    if (r.error) setSt({ status: /could not find|does not exist/i.test(r.error.message) || r.error.code === 'PGRST202' ? 'missing' : 'error', error: r.error.message, list: [] });
    else setSt({ status: 'ok', list: r.data || [] });
  }, []);
  useEffect(() => { load(); }, [load]);
  const set = async (who, on) => {
    const e = String(who || '').trim();
    if (!e || busy) return;
    setBusy(true); setMsg(null);
    const r = await supabase.rpc('owner_set_tester', { p_email: e, p_on: on });
    setBusy(false);
    if (r.error) { setMsg(r.error.message); return; }
    if (!r.data || !r.data.ok) { setMsg(`No account with the email ${e}. It has to be the one they signed up with.`); return; }
    toast(on ? `${r.data.email} is now a tester` : `${r.data.email} is no longer a tester`);
    if (on) setEmail('');
    if (d.session?.user?.email && r.data.email && d.session.user.email.toLowerCase() === r.data.email.toLowerCase()) loadTester(d.session.user.id, true);
    load();
  };
  return (
    <Panel title={st.status === 'ok' ? `Testers (${st.list.length})` : 'Testers'}>
      <T mute size={12.5}>Testers see the tools still being tested: the Deal Checker, market signals on card pages, and the top pick and deals board. Nobody else sees them, Pro or not. You always do.</T>
      {st.status === 'missing' ? <><T w="semi" size={14}>One step first</T><T mute size={13.5}>Run supabase/2026-12-17-testers.sql in Supabase → SQL Editor, then come back. Until then only you see these tools.</T><Button ghost onPress={load}>Check again</Button></> : null}
      {st.status === 'error' ? <T mute size={13}>{st.error}</T> : null}
      {st.status === 'ok' ? <>
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-end' }}>
          <Field label="Their sign-up email" value={email} onChangeText={t => { setEmail(t); setMsg(null); }} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" placeholder="name@example.com" testID="tester-email" onSubmitEditing={() => set(email, true)} />
          <Button onPress={() => set(email, true)} disabled={!email.trim() || busy}>{busy ? 'Saving…' : 'Add tester'}</Button>
        </View>
        {msg ? <T size={13} style={{ color: c.down }}>{msg}</T> : null}
        {!st.list.length ? <T mute size={13.5}>No testers yet. Only you see the tools being tested.</T> : st.list.map(x => (
          <View key={x.email} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44, borderTopWidth: 1, borderTopColor: c.line }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <T size={14} numberOfLines={1}>{x.email}</T>
              <T mute size={12}>{`${x.member ? 'Pro' : 'Free account'} · added ${new Date(x.added).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })}`}</T>
            </View>
            <Pressable onPress={() => set(x.email, false)} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Remove ${x.email} from testers`}><T w="semi" size={13.5} style={{ color: c.down }}>Remove</T></Pressable>
          </View>
        ))}
      </> : null}
    </Panel>
  );
}

function Big({ label, value, sub }) {
  const c = useTheme();
  return (
    <View style={{ flexGrow: 1, flexBasis: 200, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: c.line, gap: 2 }}>
      <T mute size={12.5}>{label}</T>
      <T w="bold" size={26}>{String(value)}</T>
      <T mute size={12}>{sub}</T>
    </View>
  );
}

function Row({ label, value, sub }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <T size={14} style={{ flex: 1 }}>{label}</T>
      <View style={{ alignItems: 'flex-end' }}>
        <T w="bold" size={15}>{value}</T>
        {sub ? <T mute size={11.5}>{sub}</T> : null}
      </View>
    </View>
  );
}

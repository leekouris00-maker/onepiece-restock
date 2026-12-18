// Trade desk (18 Dec 2026, owner only): every verified trade and consignment, with the next step for each, and
// the setup (posting address, payment link, postage, and the switch that opens it to everyone).
// Database: supabase/2026-12-18-verified-consign.sql (owner_desk, owner_vt, owner_consign, owner_set_desk).
import React, { useCallback, useState } from 'react';
import { Linking, Pressable, Switch, View } from 'react-native';
import { Stack, router, useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { clean, useData } from '../src/data';
import { useTheme } from '../src/theme';
import { Button, Chip, Empty, Field, Note, Panel, T } from '../src/ui';
import { ChipRow, Screen, Title } from '../src/screen';
import { usePlan } from '../src/earn';
import { CS_STATUS, VT_STATUS, consignCut, consignPayout, dollars, ownerConsign, ownerDesk, ownerSetDesk, ownerVt, vtTotal } from '../src/desk';
import { CardStrip } from '../src/deskui';
import { toast } from '../src/toast';
import { haptic } from '../src/haptic';

const when = iso => (iso ? new Date(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' }) : '');
const mail = (to, subject) => Linking.openURL(`mailto:${to}?subject=${encodeURIComponent(subject)}`);

export default function Desk() {
  const d = useData(), plan = usePlan(d.session);
  const [tab, setTab] = useState('trades');
  const [data, setData] = useState(null), [err, setErr] = useState('');
  const load = useCallback(() => ownerDesk().then(x => { setData(x); setErr(''); }, e => setErr(e.message)), []);
  useFocusEffect(useCallback(() => { if (d.session) load(); }, [d.session?.user?.id]));
  if (!d.session) return <Screen><Empty>Sign in with the owner account.</Empty></Screen>;
  if (plan.owner === false) return <Screen><Note tone="warn" title="Only the owner can see this" /></Screen>;
  const trades = data?.trades || [], cons = data?.consignments || [];
  const todoT = trades.filter(v => ['pay', 'post', 'check', 'ship', 'return'].includes(v.status)).length;
  const todoC = cons.filter(x => ['asked', 'posted', 'here', 'sold', 'return'].includes(x.status)).length;
  const cfg = data?.config || {};
  return (
    <Screen max={900} onRefresh={load}>
      <Stack.Screen options={{ title: 'Trade desk' }} />
      <Title sub={cfg.open ? 'Open to everyone.' : 'Testers only. Open it to everyone in Setup once the terms, PO Box and insurance are sorted.'}>Trade desk</Title>
      {err ? <Note tone="warn" title="Couldn’t load the desk" style={{ marginBottom: 10 }}>{err}</Note> : null}
      {data && !cfg.address ? <Note tone="warn" title="No posting address yet" action="Setup" onAction={() => setTab('setup')} style={{ marginBottom: 10 }}>Traders and consignors are told “we’ll email you the address” until you add one.</Note> : null}
      <ChipRow style={{ marginVertical: 10 }}>
        {[['trades', `Verified trades${todoT ? ` ${todoT}` : ''}`], ['cons', `Consignments${todoC ? ` ${todoC}` : ''}`], ['setup', 'Setup']].map(([v, l]) => <Chip key={v} on={tab === v} onPress={() => setTab(v)}>{l}</Chip>)}
      </ChipRow>
      {!data && !err ? <T mute>Loading…</T> : null}
      {data && tab === 'trades' ? (trades.length ? <View style={{ gap: 12 }}>{trades.map(v => <TradeRow key={v.id} v={v} onChange={load} />)}</View>
        : <Empty>No verified trades yet. They start when two testers turn an accepted trade request into one.</Empty>) : null}
      {data && tab === 'cons' ? (cons.length ? <View style={{ gap: 12 }}>{cons.map(x => <ConsignRow key={x.id} x={x} onChange={load} />)}</View>
        : <Empty>No consignment requests yet.</Empty>) : null}
      {data && tab === 'setup' ? <Setup cfg={cfg} onChange={load} /> : null}
    </Screen>
  );
}

function useAct(onChange) {
  const [busy, setBusy] = useState(false);
  const act = async (f, ok) => { setBusy(true); let done = false; try { await f(); done = true; haptic('success'); if (ok) toast(ok); await onChange(); } catch (e) { toast(e.message || String(e)); } setBusy(false); return done; };
  return [busy, act];
}

function Who({ label, name, email, id, children }) {
  const c = useTheme();
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <T w="semi" size={13.5} numberOfLines={1}>{`${label}: ${name || 'A OneMate collector'}`}</T>
          {email ? <Pressable onPress={() => mail(email, `Your OneMate trade ${id}`)} accessibilityRole="link" hitSlop={6}><T size={12.5} style={{ color: c.accent }} numberOfLines={1}>{email}</T></Pressable> : null}
        </View>
      </View>
      {children}
    </View>
  );
}

function TradeRow({ v, onChange }) {
  const c = useTheme();
  const [busy, act] = useAct(onChange);
  const [prob, setProb] = useState(null);       // { side, text } while writing up a problem
  const [out, setOut] = useState({ a: v.a_out || '', b: v.b_out || '' }), [note, setNote] = useState(null);
  const [ticks, setTicks] = useState({});      // the per-card checklist (on this screen only)
  const step = (a, side, val, ok) => act(() => ownerVt(v.id, a, side, val), ok);
  const closed = ['done', 'cancelled'].includes(v.status);
  const sides = [['a', v.a_name, v.a_email, v.a_items], ['b', v.b_name, v.b_email, v.b_items]];
  const allTicked = sides.every(([s, , , items]) => (items || []).every(x => ticks[s + x.id]));
  return (
    <View testID={'desk-' + v.id}><Panel style={{ gap: 12, opacity: closed ? 0.7 : 1 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <T mono w="bold" size={15}>{v.id}</T>
        <T size={13} w="semi" style={{ flex: 1, color: closed ? c.mute : c.gold }}>{VT_STATUS[v.status] || v.status}</T>
        <T mute size={12}>{when(v.updated_at)}</T>
      </View>
      {sides.map(([s, name, email, items]) => (
        <Who key={s} label={s === 'a' ? 'Asked' : 'Was asked'} name={name} email={email} id={v.id}>
          <T mute size={12.5}>{[
            v[s + '_value'] != null ? `sends about ${dollars(Math.round(v[s + '_value']))}` : `${(items || []).length} cards`,
            v[s + '_fee'] != null ? `fee + postage ${dollars(vtTotal(v[s + '_fee'], v.post_fee))}${v[s + '_pro'] ? ' (member)' : ''}` : null,
            v[s + '_paid_at'] ? 'paid' : null, v[s + '_track'] ? `posted ${v[s + '_track']}` : null, v[s + '_here_at'] ? 'parcel here' : null,
            v[s + '_out'] ? `sent ${v[s + '_out']}` : null, v[s + '_got_at'] ? 'received' : null].filter(Boolean).join(' · ')}</T>
          {v.status === 'check' ? <View style={{ gap: 2 }}>{(items || []).map(x => (
            <Pressable key={x.id} onPress={() => setTicks(t => ({ ...t, [s + x.id]: !t[s + x.id] }))} accessibilityRole="checkbox" accessibilityState={{ checked: !!ticks[s + x.id] }}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 36 }}>
              <Ionicons name={ticks[s + x.id] ? 'checkbox' : 'square-outline'} size={20} color={ticks[s + x.id] ? c.up : c.mute} />
              <T size={13} style={{ flex: 1 }} numberOfLines={1}>{`${x.qty > 1 ? x.qty + '× ' : ''}${clean(x.name)}${x.num ? ' · ' + x.num : ''}${x.cond ? ' · ' + x.cond : ''}${x.lang && x.lang !== 'EN' ? ' · ' + x.lang : ''}`}</T>
            </Pressable>))}</View>
            : <CardStrip items={items} width={44} max={8} />}
        </Who>
      ))}
      {v.problem ? <Note tone="warn" title={`Problem (${v.problem_side === 'both' ? 'both sides' : v.problem_side === 'a' ? v.a_name : v.b_name})`}>{v.problem}</Note> : null}
      {v.note ? <T mute size={12.5}>{`Note to both: ${v.note}`}</T> : null}

      {v.status === 'pay' ? <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        {sides.map(([s, name]) => v[s + '_paid_at']
          ? <Chip key={s} on onPress={() => step('unpaid', s, null, 'Marked not paid')}>{`${name} paid ✓`}</Chip>
          : <Chip key={s} onPress={() => step('paid', s, null, 'Marked paid')}>{`Mark ${name} paid`}</Chip>)}
      </View> : null}
      {v.status === 'post' ? <View style={{ gap: 8 }}>
        <T mute size={12.5}>{`Post by ${when(v.post_by)}. Film each parcel being opened.`}</T>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          {sides.map(([s, name]) => v[s + '_here_at'] ? <Chip key={s} on>{`${name}’s parcel here ✓`}</Chip> : <Chip key={s} onPress={() => step('here', s, null, 'Parcel marked as arrived')}>{`${name}’s parcel arrived`}</Chip>)}
          <Chip onPress={() => step('noshow', null, null, 'Cancelled: no-show')}>No-show: cancel</Chip>
        </View>
      </View> : null}
      {v.status === 'check' && !prob ? <View style={{ gap: 8 }}>
        <T mute size={12.5}>Tick each card as it passes: genuine, right version and language, condition as listed.</T>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button disabled={busy || !allTicked} icon="shield-checkmark-outline" onPress={() => step('pass', null, null, 'Passed: now post them on')} style={{ flex: 1 }}>All passed</Button>
          <Button ghost danger disabled={busy} onPress={() => setProb({ side: 'a', text: '' })} style={{ flex: 1 }}>A card failed</Button>
        </View>
      </View> : null}
      {prob ? <View style={{ gap: 8 }}>
        <T w="semi" size={13.5}>Whose cards?</T>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          {[['a', v.a_name], ['b', v.b_name], ['both', 'Both']].map(([s, l]) => <Chip key={s} on={prob.side === s} onPress={() => setProb(p => ({ ...p, side: s }))}>{l}</Chip>)}
        </View>
        <Field label="What’s wrong (both traders read this)" value={prob.text} onChangeText={t => setProb(p => ({ ...p, text: t }))} multiline maxLength={600} style={{ flexBasis: 'auto' }} />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button danger ghost disabled={busy || prob.text.trim().length < 5} onPress={() => step('problem', prob.side, prob.text, 'Sent to both traders').then(ok => ok && setProb(null))} style={{ flex: 1 }}>Report the problem</Button>
          <Button ghost onPress={() => setProb(null)} style={{ flex: 1 }}>Back</Button>
        </View>
      </View> : null}
      {v.status === 'problem' ? <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        <T mute size={12.5} style={{ flexBasis: '100%' }}>Waiting for the other trader to choose.</T>
        <Chip onPress={() => step('pass', null, null, 'Passed after all')}>Passed after all</Chip>
      </View> : null}
      {v.status === 'ship' || v.status === 'sent' ? <View style={{ gap: 8 }}>
        {sides.map(([s, name]) => (
          <View key={s} style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
            <Field label={`Tracking of the parcel going to ${name}`} value={out[s]} onChangeText={t => setOut(o => ({ ...o, [s]: t }))} autoCapitalize="characters" />
            <Button small ghost disabled={busy || out[s].trim().length < 6 || out[s].trim() === (v[s + '_out'] || '')} onPress={() => step('out', s, out[s].trim(), 'Tracking saved')} style={{ minHeight: 46 }}>Save</Button>
          </View>
        ))}
        {v.status === 'sent' ? <Chip onPress={() => step('done', null, null, 'Marked done')}>Mark done</Chip> : null}
      </View> : null}
      {v.status === 'return' ? <Chip onPress={() => step('returned', null, null, 'Closed')}>Everything posted back</Chip> : null}

      {!closed ? <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        {note == null ? <Chip onPress={() => setNote(v.note || '')}>Note to both</Chip> : null}
        {v.status !== 'return' ? <Chip onPress={() => step('cancel', null, null, 'Cancelled')}>Cancel trade</Chip> : null}
      </View> : null}
      {note != null ? <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
        <Field label="Note both traders see" value={note} onChangeText={setNote} maxLength={600} />
        <Button small ghost disabled={busy} onPress={() => step('note', null, note, 'Note saved').then(ok => ok && setNote(null))} style={{ minHeight: 46 }}>Save</Button>
      </View> : null}
      {(v.log || []).length ? <T mute size={11.5} numberOfLines={3}>{v.log.slice(0, 5).map(e => `${when(e.at)} ${e.side === 'us' ? 'you' : e.side === 'a' ? v.a_name : v.b_name}: ${e.act.replace('owner:', '')}`).join(' · ')}</T> : null}
    </Panel></View>
  );
}

function ConsignRow({ x, onChange }) {
  const c = useTheme();
  const [busy, act] = useAct(onChange);
  const [text, setText] = useState(null);      // { kind: 'decline' | 'return' | 'sold', val }
  const step = (a, val, ok) => act(() => ownerConsign(x.id, a, val), ok);
  const closed = ['paid', 'declined', 'withdrawn', 'returned'].includes(x.status);
  const price = text?.kind === 'sold' ? Number(String(text.val).replace(/[^0-9.]/g, '')) : null;
  const list = () => router.push({ pathname: '/sell', params: { id: 'new', consign: x.id, ctitle: clean(x.name), ck: x.card || '', cprice: String(Math.round(Math.max(x.floor, x.est))), ccond: x.cond || '', clang: x.lang || '' } });
  return (
    <View testID={'desk-' + x.id}><Panel style={{ gap: 10, opacity: closed ? 0.7 : 1 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <T mono w="bold" size={15}>{x.id}</T>
        <T size={13} w="semi" style={{ flex: 1, color: closed ? c.mute : c.gold }}>{CS_STATUS[x.status] || x.status}</T>
        <T mute size={12}>{when(x.updated_at)}</T>
      </View>
      <T w="semi" size={14.5}>{`${clean(x.name)}${x.num ? ' · ' + x.num : ''}${x.cond ? ' · ' + x.cond : ''}${x.lang && x.lang !== 'EN' ? ' · ' + x.lang : ''}`}</T>
      <T mute size={12.5}>{`Worth about ${dollars(Math.round(x.est))} when asked · lowest price ${dollars(x.floor)}${x.member ? ' · member (10%)' : ' · 15%'}${x.track ? ` · posted ${x.track}` : ''}`}</T>
      {x.note ? <T size={13}>{`“${x.note}”`}</T> : null}
      <Pressable onPress={() => mail(x.email, `Your OneMate consignment ${x.id}`)} accessibilityRole="link" hitSlop={6}><T size={12.5} style={{ color: c.accent }}>{x.email}</T></Pressable>
      {x.owner_note ? <T mute size={12.5}>{`Your note: ${x.owner_note}`}</T> : null}
      {x.status === 'sold' || x.status === 'paid' ? <T size={13.5}>{`Sold ${dollars(x.sale_price)} · your cut ${dollars(x.cut)} · pay them `}<T w="bold" size={14.5}>{dollars(x.payout)}</T></T> : null}

      {!text ? <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        {x.status === 'asked' ? <><Chip on onPress={() => step('accept', null, 'Accepted: they’ll see the address')}>Accept</Chip><Chip onPress={() => setText({ kind: 'decline', val: '' })}>Decline</Chip></> : null}
        {x.status === 'accepted' || x.status === 'posted' ? <Chip on onPress={() => step('here', null, 'Marked as arrived')}>It arrived</Chip> : null}
        {x.status === 'here' ? <><Chip on onPress={list}>List it in the store</Chip><Chip onPress={() => step('list', null, 'Marked as listed')}>Already listed</Chip></> : null}
        {x.status === 'listed' ? <Chip on onPress={() => setText({ kind: 'sold', val: '' })}>It sold</Chip> : null}
        {x.status === 'listed' && x.listing_id ? <Chip onPress={() => router.push({ pathname: '/sell', params: { id: x.listing_id } })}>Edit listing</Chip> : null}
        {x.status === 'sold' ? <Chip on onPress={() => step('paid', null, 'Marked as paid out')}>Paid out</Chip> : null}
        {['here', 'listed', 'sold'].includes(x.status) ? <Chip onPress={() => setText({ kind: 'return', val: '' })}>{x.status === 'sold' ? 'Buyer returned it' : 'Send it back'}</Chip> : null}
        {x.status === 'return' ? <Chip on onPress={() => step('returned', null, 'Closed')}>Posted back</Chip> : null}
      </View> : null}
      {text ? <View style={{ gap: 8 }}>
        <Field label={text.kind === 'sold' ? 'Sale price (A$)' : text.kind === 'decline' ? 'Why not (they read this)' : 'Why it’s going back (they read this)'} value={text.val} onChangeText={t => setText(s => ({ ...s, val: t }))}
          keyboardType={text.kind === 'sold' ? 'decimal-pad' : 'default'} multiline={text.kind !== 'sold'} maxLength={600} style={{ flexBasis: 'auto' }} autoFocus />
        {price ? <T mute size={12.5}>{`Your cut ${dollars(consignCut(price, x.member))} · they get ${dollars(consignPayout(price, x.member))}`}</T> : null}
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button disabled={busy || (text.kind === 'sold' ? !price : false)} onPress={() => step(text.kind, text.kind === 'sold' ? price : text.val, 'Saved').then(ok => ok && setText(null))} style={{ flex: 1 }}>
            {text.kind === 'sold' ? 'Record the sale' : text.kind === 'decline' ? 'Decline' : 'Send it back'}</Button>
          <Button ghost onPress={() => setText(null)} style={{ flex: 1 }}>Back</Button>
        </View>
      </View> : null}
    </Panel></View>
  );
}

function Setup({ cfg, onChange }) {
  const c = useTheme();
  const [busy, act] = useAct(onChange);
  const [f, setF] = useState({ address: cfg.address || '', pay_link: cfg.pay_link || '', post_fee: cfg.post_fee != null ? String(cfg.post_fee) : '0' });
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));
  const save = () => act(() => ownerSetDesk({ address: f.address, pay_link: f.pay_link.trim(), post_fee: Number(String(f.post_fee).replace(/[^0-9.]/g, '')) || 0 }), 'Saved');
  return (
    <View style={{ gap: 14 }}>
      <Panel title="Posting and payment">
        <Field label="Where people post their cards (a PO Box, not your home)" value={f.address} onChangeText={v => set('address', v)} multiline maxLength={300} style={{ flexBasis: 'auto' }} placeholder={'OneMate\nPO Box …\nSuburb VIC 3000'} />
        <T mute size={12}>Only shown to a trader once both have paid, and to a consignor once you’ve accepted their card.</T>
        <Field label="Stripe payment link for trade fees" value={f.pay_link} onChangeText={v => set('pay_link', v)} autoCapitalize="none" style={{ flexBasis: 'auto' }} placeholder="https://buy.stripe.com/…" />
        <T mute size={12}>Make one link in Stripe where the customer chooses what to pay, with “collect shipping address” on. The app shows each trader their amount; you mark them paid here once Stripe shows the payment.</T>
        <Field label="Tracked postage back to each trader (A$)" value={f.post_fee} onChangeText={v => set('post_fee', v)} keyboardType="decimal-pad" style={{ flexBasis: 'auto' }} />
        <Button disabled={busy} onPress={save}>Save</Button>
      </Panel>
      <Panel title="Who can use it">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 }}>
          <View style={{ flex: 1 }}>
            <T w="semi" size={14.5}>Open to everyone</T>
            <T mute size={12}>Off: only you and your testers (Owner stats › Testers) see verified trades and consignment.</T>
          </View>
          <Switch value={!!cfg.open} disabled={busy} accessibilityLabel="Open to everyone" onValueChange={v => act(() => ownerSetDesk({ open: v }), v ? 'Open to everyone' : 'Testers only')}
            trackColor={{ true: c.accent, false: c.raise }} thumbColor={cfg.open ? c.onAccent : '#ccc'} />
        </View>
        <Note title="Before you open it">Reviewed terms, a PO Box, insurance for cards you hold, and the Consumer Affairs Victoria and GST answers. Then add the two Pro lines back in src/earn.js.</Note>
      </Panel>
    </View>
  );
}

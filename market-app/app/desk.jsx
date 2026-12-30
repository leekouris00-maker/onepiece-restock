// Trade desk (18 Dec 2026, owner only): every verified trade and consignment, with the next step for each, and
// the setup (posting address, payment link, postage, and the switch that opens it to everyone).
// Database: supabase/2026-12-18-verified-consign.sql and 2026-12-28-desk-gaps.sql (owner_desk, owner_check, owner_vt,
// owner_consign, owner_set_desk). Every card's check is saved as you make it, and the result follows from them.
import React, { useCallback, useState } from 'react';
import { Linking, Pressable, Switch, View } from 'react-native';
import { Stack, router, useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { clean, useData } from '../src/data';
import { useTheme } from '../src/theme';
import { Button, Chip, Empty, Field, Loading, Note, Panel, T } from '../src/ui';
import { ChipRow, Screen, Title } from '../src/screen';
import { usePlan } from '../src/earn';
import { CHECKS, CS_STATUS, VT_STATUS, checkOf, checkState, consignCut, consignPayout, dollars, ownerCheck, ownerConsign, ownerDesk, ownerSetDesk, ownerVt, vtTotal } from '../src/desk';
import { CardPhotos, CardStrip } from '../src/deskui';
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
  const todoT = trades.filter(v => ['value', 'pay', 'post', 'check', 'ship', 'return'].includes(v.status)).length;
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
      {!data && !err ? <Loading rows={4} /> : null}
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
  const [out, setOut] = useState({ a: v.a_out || '', b: v.b_out || '' }), [note, setNote] = useState(null);
  const [worth, setWorth] = useState({});       // side -> the value being typed
  const step = (a, side, val, ok) => act(() => ownerVt(v.id, a, side, val), ok);
  const closed = ['done', 'cancelled'].includes(v.status);
  const sides = [['a', v.a_name, v.a_email, v.a_items], ['b', v.b_name, v.b_email, v.b_items]];
  const cs = checkState(v), checking = v.status === 'check' || v.status === 'problem';
  const held = v.a_here_at && v.b_here_at && !v.a_out && !v.b_out;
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
            v[s + '_value'] != null ? `sends about ${dollars(Math.round(v[s + '_value']))}${v.status !== 'lines' && v[s + '_unpriced'] ? ` + ${v[s + '_unpriced']} to value` : ''}` : `${(items || []).length} cards`,
            v[s + '_fee'] != null ? `fee + postage ${dollars(vtTotal(v[s + '_fee'], v.post_fee))}${v[s + '_pro'] ? ' (member)' : ''}` : null,
            v[s + '_paid_at'] ? (v.status === 'cancelled' ? 'paid: refund due unless you’ve sent it' : 'paid') : null, v[s + '_banned'] ? 'stopped from trading' : null, !v[s + '_user'] && v[s + '_contact'] ? 'closed their account: use this email' : null, v[s + '_track'] ? `posted ${v[s + '_track']}` : null, v[s + '_here_at'] ? 'parcel here' : null,
            v[s + '_out'] ? `sent ${v[s + '_out']}` : null, v[s + '_got_at'] ? 'received' : null].filter(Boolean).join(' · ')}</T>
          {checking ? <View style={{ gap: 12 }}>{(items || []).map(x => <CheckRow key={x.id} v={v} side={s} x={x} busy={busy} save={(res, n) => act(() => ownerCheck(v.id, s, x.id, res, n), res ? 'Check saved' : 'Check cleared')} />)}</View>
            : <>
                <CardStrip items={items} width={44} max={8} />
                {(items || []).filter(x => checkOf(v, s, x.id)).map(x => { const k = checkOf(v, s, x.id); return <T key={x.id} mute size={12}>{`${clean(x.name)}: ${CHECKS.find(q => q[0] === k.result)?.[1]}${k.note ? ` (${k.note})` : ''} · ${when(k.at)}`}</T>; })}
              </>}
          {v.status === 'value' && v[s + '_unpriced'] ? <View style={{ gap: 8 }}>
            {(items || []).map(x => <View key={x.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}><T size={13} style={{ flex: 1 }} numberOfLines={2}>{cardLine(x)}</T><CardPhotos v={v} side={s} item={x} /></View>)}
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
              <Field label={`What all of ${name}’s cards are worth, A$`} value={worth[s] ?? ''} onChangeText={t => setWorth(w => ({ ...w, [s]: t }))} keyboardType="decimal-pad" />
              <Button small ghost disabled={busy || !(Number(worth[s]) > 0)} onPress={() => step('value', s, String(Number(worth[s])), 'Value saved')} style={{ minHeight: 46 }}>Save</Button>
            </View>
          </View> : null}
        </Who>
      ))}
      {v.apart && !closed ? <Note tone="warn" title="These two can’t trade">{v.a_posted_at || v.b_posted_at || v.a_here_at || v.b_here_at ? 'One has blocked the other, or is stopped from trading. Cards are already on the move, so you decide: finish the trade, or cancel and send them back.' : 'One has blocked the other, or is stopped from trading. They can’t go further. Cancel it, and refund any fee already paid.'}</Note> : null}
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
      {checking ? <View style={{ gap: 8 }}>
        <T mute size={12.5}>{v.status === 'problem' ? 'Waiting for the other trader to choose. You can still change a check and finish again.'
          : cs.next === 'return' ? 'This trade will stop: everything goes back to its owner and both traders read your notes.'
          : cs.next === 'choose' ? 'The other trader will be asked: go ahead, or cancel.'
          : cs.next === 'ship' ? 'Every card passed.'
          : `${cs.total - cs.left} of ${cs.total} checked. Not sure about a card? “Can’t confirm” stops the trade.`}</T>
        <Button danger={cs.next === 'return'} ghost={cs.next === 'return'} disabled={busy || !cs.next} icon={cs.next === 'return' ? 'hand-left-outline' : 'shield-checkmark-outline'} onPress={() => step('result', null, null, 'Check finished')}>
          {cs.next === 'return' ? 'Stop the trade' : cs.next === 'choose' ? 'Ask the other trader' : 'All passed'}</Button>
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
      {v.status === 'return' || (v.status === 'ship' && held) ? <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        {v.status === 'return' ? <Chip onPress={() => step('returned', null, null, 'Closed')}>Everything posted back</Chip> : null}
        {held ? <Chip onPress={() => step('recheck', null, null, 'Back to checking')}>Check again</Chip> : null}
      </View> : null}
      {sides.filter(([s, , , items]) => v[s + '_user'] !== null && (v[s + '_banned'] || (items || []).some(x => ['fake', 'swapped'].includes(checkOf(v, s, x.id)?.result)))).map(([s, name]) => (
        <Chip key={s} onPress={() => step(v[s + '_banned'] ? 'unban' : 'ban', s, null, v[s + '_banned'] ? `${name} can trade again` : `${name} is stopped from trading`)} style={{ alignSelf: 'flex-start' }}>{v[s + '_banned'] ? `Let ${name} trade again` : `Stop ${name} trading`}</Chip>))}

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

const cardLine = x => `${x.qty > 1 ? x.qty + '× ' : ''}${clean(x.name)}${x.num ? ' · ' + x.num : ''}${x.cond ? ' · ' + x.cond : ''}${x.lang && x.lang !== 'EN' ? ' · ' + x.lang : ''}`;

// One card at the desk: its listing photos, what we found, and a note when it isn't a pass. Saved straight away.
function CheckRow({ v, side, x, busy, save }) {
  const c = useTheme();
  const k = checkOf(v, side, x.id);
  const [pick, setPick] = useState(null), [note, setNote] = useState('');
  const tap = r => { if (r === 'pass') { setPick(null); save(k?.result === 'pass' ? null : 'pass'); } else { setPick(r); setNote(k?.note || ''); } };
  const tone = !k ? c.mute : k.result === 'pass' ? c.up : c.down;
  return (
    <View testID={`check-${side}-${x.id}`} style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Ionicons name={!k ? 'ellipse-outline' : k.result === 'pass' ? 'checkmark-circle' : 'close-circle'} size={20} color={tone} />
        <View style={{ flex: 1 }}>
          <T size={13} numberOfLines={2}>{cardLine(x)}{x.qty > 1 ? ' (every copy)' : ''}</T>
          {k && k.result !== 'pass' ? <T size={12} style={{ color: tone }}>{`${CHECKS.find(q => q[0] === k.result)?.[1]}: ${k.note}`}</T> : null}
        </View>
        <CardPhotos v={v} side={side} item={x} />
      </View>
      <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
        {CHECKS.map(([r, l]) => <Chip key={r} on={(pick || k?.result) === r} onPress={() => !busy && tap(r)}>{l}</Chip>)}
      </View>
      {pick ? <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
        <Field label="What you found (both traders read this)" value={note} onChangeText={setNote} maxLength={300} />
        <Button small ghost disabled={busy || note.trim().length < 3} onPress={() => save(pick, note.trim()).then(ok => ok && setPick(null))} style={{ minHeight: 46 }}>Save</Button>
      </View> : null}
    </View>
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
      {x.user_id === null && x.contact ? <T size={12.5} style={{ color: c.gold }}>They closed their account. Email them about this one.</T> : null}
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

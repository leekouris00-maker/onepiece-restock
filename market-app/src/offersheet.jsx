// The offer (28 Dec 2026): both sides next to each other with today's totals, optional cash one way, and a message.
// Opened from a ship (cards you picked there) and from Trade requests (a counter-offer: it starts from their offer).
import React, { useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { clean, useData } from './data';
import { useTheme } from './theme';
import { Button, CardArt, Chip, Field, Sheet, T } from './ui';
import { PickCards } from './deskui';
import { evenUp, forgetShips, sendOffer, side, worth } from './ships';
import { toast } from './toast';
import { haptic } from './haptic';

const cards = x => `${x} ${x === 1 ? 'card' : 'cards'}`;
const money = v => { const n = parseFloat(String(v).replace(/[^0-9.]/g, '')); return isNaN(n) || n <= 0 ? null : Math.round(n * 100) / 100; };

function Total({ label, s, d }) {
  const c = useTheme();
  return (
    <View style={{ flex: 1, padding: 12, borderRadius: 12, backgroundColor: c.soft, gap: 2 }} testID={`offer-${label === 'You get' ? 'get' : 'give'}`}>
      <T mute size={12.5}>{label}</T>
      <T w="bold" size={20} numberOfLines={1} style={{ fontVariant: ['tabular-nums'] }}>{d.aud(s.value)}</T>
      <T mute size={12}>{cards(s.n)}{s.unpriced ? ` · ${s.unpriced} with no price` : ''}</T>
    </View>
  );
}

const Step = ({ icon, label, onPress, off }) => { const c = useTheme(); return (
  <Pressable onPress={onPress} disabled={off} hitSlop={6} accessibilityRole="button" accessibilityLabel={label} style={{ width: 30, height: 30, borderRadius: 8, backgroundColor: c.soft, alignItems: 'center', justifyContent: 'center', opacity: off ? 0.35 : 1 }}>
    <Ionicons name={icon} size={16} color={c.ink} /></Pressable>); };

function Lines({ title, items, qty, setQty, onAdd, addLabel, mine, empty }) {
  const d = useData(), c = useTheme();
  return (
    <View style={{ gap: 8, marginTop: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <T w="semi" size={14.5} style={{ flex: 1 }}>{title}</T>
        {onAdd ? <Pressable onPress={onAdd} hitSlop={10} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}><Ionicons name="add" size={16} color={c.ink} /><T w="semi" size={13.5}>{addLabel}</T></Pressable> : null}
      </View>
      {!items.length ? <T mute size={13}>{empty}</T> : null}
      {items.map(x => {
        const card = d.card(x.card), have = Number(x.have) || 1, q = qty(x), v = worth(d, x), nm = clean(x.name);
        return (
          <View key={x.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <CardArt k={x.card} photo={mine ? d.ownPhoto(x) : null} num={x.num} width={36} noZoom />
            <View style={{ flex: 1, minWidth: 0 }}>
              <T w="medium" size={13.5} numberOfLines={1}>{nm}</T>
              <T mute size={12} numberOfLines={1}>{[x.num || card?.num, x.cond && x.cond !== 'Raw' ? x.cond : null, x.lang && x.lang !== 'EN' ? x.lang : null, v == null ? 'No price' : d.aud(v)].filter(Boolean).join(' · ')}</T>
            </View>
            {have > 1 ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Step icon="remove" label={`One less ${nm}`} off={q <= 1} onPress={() => setQty(x, q - 1)} />
              <T w="semi" size={14} style={{ minWidth: 16, textAlign: 'center' }}>{q}</T>
              <Step icon="add" label={`One more ${nm}`} off={q >= have} onPress={() => setQty(x, q + 1)} />
            </View> : null}
            <Pressable onPress={() => setQty(x, 0)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Take ${nm} off the offer`}><Ionicons name="close" size={18} color={c.mute} /></Pressable>
          </View>
        );
      })}
    </View>
  );
}

// theirs = every card of theirs you could ask for ({ ...item, qty = how many they have }); get / give = Map(id -> qty);
// wants = card keys they've said they're after; counter = the request this answers
export function OfferSheet({ open, onClose, lid, name, theirs, get, setGet, giveStart, wants, counter, onSent }) {
  const d = useData(), c = useTheme();
  const [give, setGive] = useState(() => new Map(giveStart || [])), [pick, setPick] = useState(null);
  const [way, setWay] = useState('none'), [amount, setAmount] = useState(''), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { if (open && giveStart) setGive(new Map(giveStart)); }, [open, counter]);
  // the offer steps aside for the card picker. An iPhone won't show one sheet while another is still closing, so it waits.
  const [up, setUp] = useState(null);
  useEffect(() => { if (Platform.OS !== 'ios') { setUp(pick); return undefined; } const t = setTimeout(() => setUp(pick), 380); return () => clearTimeout(t); }, [pick]);
  const mine = useMemo(() => (d.owned || []).filter(o => o.status !== 'sold'), [d.owned]);
  const getItems = (theirs || []).filter(x => get.has(x.id)).map(x => ({ ...x, have: x.qty }));
  const giveItems = mine.filter(o => give.has(o.id)).map(o => ({ ...o, have: o.qty }));
  const g = side(d, getItems, x => get.get(x.id)), v = side(d, giveItems, x => give.get(x.id));
  const put = (m, set) => (x, q) => { const n2 = new Map(m); if (q > 0) n2.set(x.id, q); else n2.delete(x.id); set(n2); };
  const cash = way === 'none' ? null : money(amount), even = evenUp(g, v);
  const after = (g.value + (way === 'they' ? cash || 0 : 0)) - (v.value + (way === 'me' ? cash || 0 : 0));
  const wanted = useMemo(() => { const w = new Set(wants || []); return mine.filter(o => w.has(o.card) && !give.has(o.id)).slice(0, 8); }, [wants, mine, give]);
  const send = async () => {
    setBusy(true);
    try {
      await sendOffer({ lid, want: getItems.map(x => ({ id: x.id, qty: get.get(x.id) })), give: giveItems.map(x => ({ id: x.id, qty: give.get(x.id) })), msg: msg.trim(),
        cash: way === 'me' ? cash : null, cashWant: way === 'they' ? cash : null, counter });
      haptic('success'); forgetShips();
      setMsg(''); setAmount(''); setWay('none'); setGive(new Map()); onSent();
      // after the sheet has gone: a message shown inside it would go with it
      setTimeout(() => toast(`${counter ? 'Counter-offer' : 'Offer'} sent to ${name || 'them'}`, counter ? undefined : { action: { label: 'See it', onPress: () => router.push('/trades') } }), 80);
    } catch (e) { toast(e.message || String(e)); }
    setBusy(false);
  };
  const waiting = way !== 'none' && cash == null;
  return <>
    <Sheet open={!!open && !pick && !up} onClose={onClose} title={counter ? `Counter ${name || 'their'}${name ? '’s' : ''} offer` : `Offer to ${name || 'this trader'}`}
      footer={<Button icon="paper-plane-outline" disabled={busy || !getItems.length || waiting} onPress={send}>{busy ? 'Sending…' : counter ? 'Send counter-offer' : 'Send offer'}</Button>}>
      <View style={{ flexDirection: 'row', gap: 10 }}><Total label="You get" s={g} d={d} /><Total label="You give" s={v} d={d} /></View>
      <T size={13} mute testID="offer-gap">{g.unpriced || v.unpriced ? 'Some cards have no price, so these totals leave them out.'
        : Math.abs(after) < 1 ? `Even at today’s prices${cash ? ', with the cash' : ''}.` : after > 0 ? `You come out ${d.aud(after)} ahead${cash ? ' after the cash' : ''}.` : `They come out ${d.aud(-after)} ahead${cash ? ' after the cash' : ''}.`}</T>
      <Lines title="You get" items={getItems} qty={x => get.get(x.id)} setQty={put(get, setGet)} addLabel="Add theirs" onAdd={(theirs || []).length > getItems.length ? () => setPick('theirs') : null} empty="Pick at least one of their cards." />
      <Lines title="You give" items={giveItems} mine qty={x => give.get(x.id)} setQty={put(give, setGive)} addLabel="Add your cards" onAdd={() => setPick('mine')} empty="Nothing yet. Add cards from your collection, or offer cash." />
      {wanted.length ? <View style={{ gap: 6 }} testID="offer-wanted">
        <T mute size={12.5}>They’re after these, and you have them. Tap to add.</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{wanted.map(o => <Pressable key={o.id} onPress={() => put(give, setGive)(o, 1)} accessibilityRole="button" accessibilityLabel={`Offer ${clean(o.name)}`} dataSet={{ nozoom: '' }}><CardArt k={o.card} photo={d.ownPhoto(o)} width={44} noZoom /></Pressable>)}</View>
      </View> : null}
      <View style={{ gap: 8, marginTop: 6 }}>
        <T w="semi" size={14.5}>Cash</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {[['none', 'No cash'], ['me', 'I add'], ['they', 'They add']].map(([k, l]) => <Chip key={k} on={way === k} onPress={() => setWay(k)}>{l}</Chip>)}
          {even ? <Chip on={false} onPress={() => { setWay(even.cash ? 'me' : 'they'); setAmount(String(even.cash || even.cashWant)); haptic(); }}>{`Even it up: A$${(even.cash || even.cashWant).toLocaleString('en-AU')}`}</Chip> : null}
        </View>
        {way !== 'none' ? <Field label={way === 'me' ? 'Cash you’d add, A$' : 'Cash they’d add, A$'} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" style={{ flexBasis: 'auto' }} /> : null}
      </View>
      <Field label="Message (optional)" value={msg} onChangeText={setMsg} multiline maxLength={600} style={{ flexBasis: 'auto' }} placeholder="Where you could meet, or the condition of a card." />
      <T mute size={12}>{`They see the cards you’re offering and your trade list name, not your email. Nothing is final until they accept. Prices are a guide: check each card yourself, meet somewhere public, or make it a verified trade once they accept so OneMate checks both sides’ cards first.`}</T>
    </Sheet>
    <PickCards open={!!open && pick === 'mine' && up === 'mine'} one title="Your cards to offer" picked={[...give.keys()]} onClose={() => setPick(null)}
      onDone={ids => { setGive(m => new Map(ids.map(i => [i, m.get(i) || 1]))); setPick(null); }} />
    <PickCards open={!!open && pick === 'theirs' && up === 'theirs'} one from={theirs} title={`${name || 'Their'}${name ? '’s' : ''} cards`} picked={[...get.keys()]} onClose={() => setPick(null)}
      onDone={ids => { setGet(new Map(ids.map(i => [i, get.get(i) || 1]))); setPick(null); }} />
  </>;
}

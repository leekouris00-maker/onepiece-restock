// Someone's trade list (opened from their QR code): the cards they're happy to trade, at today's prices.
// No sign-in needed. Tap the cards you want, then send them to the trade calculator as "You get".
// The owner sees the same page with an eye on each card to keep it off the list.
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { nameParts } from '../../src/insight';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { clean, newId, supabase, useData, useTrack } from '../../src/data';
import { useTheme } from '../../src/theme';
import { Button, CardArt, Chip, Empty, Field, Panel, SearchBar, Sheet, Skel, T } from '../../src/ui';
import { askTrade, placeText, tradePlace } from '../../src/traders';
import { Screen } from '../../src/screen';
import { useLayout } from '../../src/layout';
import { versionTag } from '../../src/find';
import { usePref } from '../../src/prefs';
import { useTradeList } from '../../src/tradelist';
import { ReportLink } from '../../src/tradesafety';
import { TrustLine } from '../../src/trust';
import { toast } from '../../src/toast';
import { ListPoster } from '../../src/posterview';
import { ChestLine } from '../../src/bounty';
import { haptic } from '../../src/haptic';
import { useTester } from '../../src/beta';
import { setPick } from '../../src/ships';
import { pressed } from '../../src/a11y';

const SORTS = [['price', 'Price'], ['num', 'Number'], ['name', 'Name']];

export default function TradeList() {
  useTrack('trade_list');
  const { id, pick } = useLocalSearchParams();
  const d = useData(), c = useTheme();
  const [list, setList] = useState(null), [err, setErr] = useState('');
  const [q, setQ] = useState(''), [sort, setSort] = useState('price');
  const [picked, setPicked] = useState(() => new Set(pick ? String(pick).split(',') : []));
  const [where, setWhere] = useState(null), [asking, setAsking] = useState(false);
  useEffect(() => { tradePlace(String(id)).then(setWhere); }, [id]);
  const [, setTrade] = usePref('trade', { give: [], get: [], pct: 100 });
  const mine = !!list?.mine, tester = useTester(d.session);
  const tl = useTradeList();
  const load = () => {
    if (!supabase) { setErr('Trade lists aren’t set up in this build.'); return; }
    supabase.rpc('get_trade_list', { lid: String(id) }).then(r => {
      if (r.error) setErr(/get_trade_list|schema cache|does not exist/i.test(r.error.message || '') ? 'Trade lists aren’t switched on yet.' : 'This link isn’t working right now.');
      else if (!r.data) setErr('This trade list is switched off, or the link has changed.');
      else setList(r.data);
    }, () => setErr('Couldn’t load this trade list. Check your connection and try again.'));
  };
  useEffect(load, [id, d.session?.user?.id]);

  // the cards sit inside a panel, so measure the room they really have (using the page's width left space for only 2 of the 3 columns on a phone)
  const { inner } = useLayout(900), [gridW, setGridW] = useState(0), room = gridW || inner - 34;
  const gap = 12, cols = Math.max(3, Math.min(6, Math.floor((room + gap) / (130 + gap)))), w = Math.floor((room - gap * (cols - 1)) / cols);
  const all = useMemo(() => (list?.items || []).map(r => {
    const card = d.card(r.card), p = d.refPrice(card).usd;
    return { r, card, each: p == null ? null : p * d.fx, num: card?.num || r.num || '' };
  }), [list, d.cat, d.comps]);
  const items = useMemo(() => {
    const s = q.trim().toLowerCase();
    const xs = s ? all.filter(x => (clean(x.r.name) + ' ' + x.num + ' ' + (x.card ? versionTag(d.cat, x.card) : '')).toLowerCase().includes(s)) : all;
    const by = sort === 'num' ? (a, b) => a.num.localeCompare(b.num) : sort === 'name' ? (a, b) => clean(a.r.name).localeCompare(clean(b.r.name)) : (a, b) => (b.each || 0) - (a.each || 0);
    return [...xs].sort(by);
  }, [all, q, sort]);
  const total = all.reduce((n, x) => n + (x.each || 0) * x.r.qty, 0), count = all.reduce((n, x) => n + x.r.qty, 0);
  const pickedItems = all.filter(x => picked.has(x.r.id)), pickedValue = pickedItems.reduce((n, x) => n + (x.each || 0), 0);
  const wideBar = inner > 600;

  const toggle = x => { haptic(); setPicked(s => { const n = new Set(s); if (n.has(x.r.id)) n.delete(x.r.id); else n.add(x.r.id); return n; }); };
  const toTrade = () => {
    setTrade(t => {
      const base = t || { give: [], get: [], pct: 100 };
      const get = [...base.get];
      for (const x of pickedItems) {
        const k = x.card ? x.card.k : null, i = k ? get.findIndex(l => !l.owned && l.k === k) : -1;
        if (i >= 0) get[i] = { ...get[i], qty: get[i].qty + 1 };
        else get.push({ id: newId(), k, name: clean(x.r.name), qty: 1 });
      }
      return { ...base, get };
    });
    haptic('success');
    toast(`${pickedItems.length} ${pickedItems.length === 1 ? 'card' : 'cards'} added to “You get”`);
    router.push('/trade');
  };
  const hide = async x => {
    if (!tl.row) return;
    try {
      await tl.save({ hidden: [...new Set([...tl.row.hidden, x.r.id])] });
      setList(l => ({ ...l, items: l.items.filter(r => r.id !== x.r.id) }));
      toast(`${clean(x.r.name)} hidden from your list`, { action: { label: 'Undo', onPress: () => tl.save({ hidden: tl.row.hidden.filter(h => h !== x.r.id) }).then(load) } });
    } catch (e) { toast(e.message); }
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Screen max={900}>
        <Stack.Screen options={{ title: '' }} />
        {err ? <View style={{ gap: 14 }}><Empty>{err}</Empty><Button ghost icon="compass-outline" onPress={() => router.replace('/')}>Open OneMate</Button></View>
          : !list ? <View style={{ gap: 12 }}><Skel w={200} h={30} /><Skel w={140} h={14} /></View> : <>
          {/* 14 Dec 2026: their wanted poster, with every look they've unlocked and put on */}
          {list.poster ? <View style={{ marginBottom: 14 }}>
            <ListPoster poster={list.poster} name={list.name} items={all} width={inner > 600 ? 300 : 260} />
            {/* 15 Dec 2026: their treasure chest (points spent in the shop) */}
            {list.poster.spent != null ? <View style={{ alignSelf: 'center', marginTop: 8 }}><ChestLine spent={list.poster.spent} small /></View> : null}
            {mine ? <Pressable onPress={() => router.push('/poster')} hitSlop={8} style={{ alignSelf: 'center', marginTop: 8 }} accessibilityRole="link">
              <T w="semi" size={13} style={{ color: c.accent }}>Change your poster’s looks ›</T></Pressable> : null}
          </View> : null}
          {tester ? <Button ghost icon="boat-outline" style={{ alignSelf: 'flex-start', marginBottom: 12 }} onPress={() => { for (const k of picked) setPick(String(id), k, 1); router.push({ pathname: '/ship/[id]', params: { id: String(id) } }); }}>{mine ? 'See your ship' : 'Step aboard their ship'}</Button> : null}
          <T mute size={13}>{mine ? 'Your trade list, as others see it' : 'Trade list on OneMate'}</T>
          <T head size={28}>{list.name}</T>
          {placeText(where) ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 2 }}><Ionicons name="location-outline" size={14} color={c.mute} /><T mute size={13.5}>{placeText(where)}</T></View> : null}
          <TrustLine trust={where?.trust} size={12.5} style={{ marginTop: 4 }} />
          <T mute size={14} style={{ marginTop: 2 }}>{count} {count === 1 ? 'card' : 'cards'} · about <T w="bold" size={14}>{d.cat ? d.aud(total) : '…'}</T> at today’s prices</T>
          {mine && !list.live ? <T size={13} style={{ color: c.down, marginTop: 6 }}>Your list is off: only you can see this. Switch it on in My trade QR.</T> : null}
          {!all.length ? <Panel style={{ marginTop: 16 }}><T mute>{mine ? 'Nothing on your list yet. Switch on a group or binder in My trade QR.' : 'Nothing up for trade right now.'}</T></Panel> : <>
            <T mute size={12.5} style={{ marginTop: 10 }}>{mine ? 'Tap the eye to keep a card off your list.' : 'Tap the cards you want, then ask them to trade (or open them in your trade calculator). Hold a card for its prices.'}</T>
            {all.length > 12 ? <View style={{ marginTop: 10 }}><SearchBar value={q} onChangeText={setQ} placeholder="Search their cards" /></View> : null}
            <View style={{ flexDirection: 'row', gap: 6, marginTop: 10, flexWrap: 'wrap' }}>
              {SORTS.map(([k, label]) => <Chip key={k} on={sort === k} onPress={() => setSort(k)} style={{ minHeight: 34 }}>{label}</Chip>)}
            </View>
            <Panel style={{ marginTop: 12 }}>
              <View onLayout={e => { const v = Math.floor(e.nativeEvent.layout.width); if (v > 0 && v !== gridW) setGridW(v); }} style={{ flexDirection: 'row', flexWrap: 'wrap', gap, rowGap: 16 }}>
                {items.map(x => {
                  const on = picked.has(x.r.id);
                  return (
                    <Pressable key={x.r.id} onPress={() => (mine ? x.card && router.push({ pathname: '/card/[k]', params: { k: x.card.k } }) : toggle(x))}
                      onLongPress={() => x.card && router.push({ pathname: '/card/[k]', params: { k: x.card.k } })} dataSet={{ nozoom: '' }}
                      accessibilityRole="button" {...pressed(on)} accessibilityLabel={`${clean(x.r.name)}${on ? ', picked' : ''}`} style={{ width: w, gap: 3 }}>
                      <View style={{ borderRadius: Math.max(6, w / 18), borderWidth: 2, borderColor: on ? c.accent : 'transparent', padding: 1 }}>
                        <CardArt k={x.r.card} num={x.num} width={w - 6} qty={x.r.qty} big />
                        {on ? <View style={{ position: 'absolute', top: 6, left: 6, width: 24, height: 24, borderRadius: 12, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
                          <Ionicons name="checkmark" size={16} color={c.onAccent} /></View> : null}
                        {mine ? <Pressable onPress={() => hide(x)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Hide ${clean(x.r.name)} from your list`}
                          style={{ position: 'absolute', bottom: 6, right: 6, width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(10,13,11,0.85)', alignItems: 'center', justifyContent: 'center' }}>
                          <Ionicons name="eye-off-outline" size={16} color={c.ink} /></Pressable> : null}
                      </View>
                      <T w="semi" size={13} numberOfLines={1} style={{ marginTop: 4 }}>{nameParts(clean(x.r.name))[0]}</T>
                      <T mute size={11.5} numberOfLines={2}>{[x.num, x.card ? versionTag(d.cat, x.card) : null, x.r.cond && x.r.cond !== 'Raw' ? x.r.cond : null, x.r.lang && x.r.lang !== 'EN' ? x.r.lang : null].filter(Boolean).join(' · ')}</T>
                      <T w="bold" size={14}>{x.each == null ? 'No price' : d.aud(x.each)}{x.r.qty > 1 ? <T mute size={12}>{` each`}</T> : null}</T>
                    </Pressable>
                  );
                })}
                {!items.length ? <T mute>No cards match “{q}”.</T> : null}
              </View>
            </Panel>
          </>}
          {!mine ? <Pressable onPress={() => router.push('/tradeqr')} style={{ marginTop: 18, alignItems: 'center' }} accessibilityRole="link">
            <T mute size={13}>Make your own trade QR with <T w="semi" size={13} style={{ color: c.accent }}>OneMate</T></T>
          </Pressable> : null}
          {!mine ? <ReportLink target={{ lid: String(id) }} name={list.name} session={d.session} style={{ alignSelf: 'center', marginTop: 10 }}
            onDone={() => (router.canGoBack() ? router.back() : router.replace('/'))} /> : null}
          <View style={{ height: pickedItems.length ? 140 : 20 }} />
        </>}
      </Screen>
      {pickedItems.length && !mine ? <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: 12, paddingBottom: 20, backgroundColor: c.panel, borderTopWidth: 1, borderColor: c.line }}>
        <View style={{ width: '100%', maxWidth: 900, alignSelf: 'center', flexDirection: wideBar ? 'row' : 'column', alignItems: wideBar ? 'center' : 'stretch', gap: wideBar ? 12 : 8 }}>
          <View style={{ flex: wideBar ? 1 : 0, flexDirection: 'row', alignItems: 'baseline', gap: 12 }}>
            <T w="bold" size={15}>{`${pickedItems.length} picked · ${d.aud(pickedValue)}`}</T>
            <Pressable onPress={() => setPicked(new Set())} hitSlop={6}><T mute size={12.5}>Clear</T></Pressable>
          </View>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button ghost icon="swap-horizontal" onPress={toTrade} style={wideBar ? null : { flex: 1 }}>{wideBar ? 'Trade calculator' : 'Calculator'}</Button>
            <Button icon="paper-plane-outline" onPress={() => (d.session ? setAsking(true) : router.push({ pathname: '/account', params: { back: '1' } }))} style={wideBar ? null : { flex: 1 }}>Ask to trade</Button>
          </View>
        </View>
      </View> : null}
      <AskSheet open={asking} onClose={() => setAsking(false)} lid={String(id)} name={list?.name} items={pickedItems} value={pickedValue}
        onSent={() => { setAsking(false); setPicked(new Set()); }} />
    </View>
  );
}

// "Ask to trade": the picked cards, a message, optional cash on top. They get a phone notification and answer in Trades.
function AskSheet({ open, onClose, lid, name, items, value, onSent }) {
  const d = useData(), c = useTheme();
  const [msg, setMsg] = useState(''), [cash, setCash] = useState(''), [busy, setBusy] = useState(false);
  const send = async () => {
    const n = parseFloat(String(cash).replace(',', '.'));
    setBusy(true);
    try {
      await askTrade(lid, items.map(x => ({ id: x.r.id, qty: 1 })), msg.trim(), isNaN(n) || n <= 0 ? null : n);
      haptic('success');
      toast(`Trade request sent to ${name || 'them'}`, { action: { label: 'See it', onPress: () => router.push('/trades') } });
      setMsg(''); setCash(''); onSent();
    } catch (e) { toast(e.message || String(e)); }
    setBusy(false);
  };
  return (
    <Sheet open={open} onClose={onClose} title={`Ask ${name || 'them'} to trade`}
      footer={<Button icon="paper-plane-outline" disabled={busy || !items.length} onPress={send}>{busy ? 'Sending…' : 'Send request'}</Button>}>
      <T mute size={13}>{`${items.length} ${items.length === 1 ? 'card' : 'cards'} · about ${d.aud(value)}`}</T>
      <View style={{ gap: 6 }}>
        {items.slice(0, 8).map(x => <T key={x.r.id} size={13.5} numberOfLines={1}>{`• ${clean(x.r.name)}${x.num ? ` · ${x.num}` : ''}`}</T>)}
        {items.length > 8 ? <T mute size={12.5}>{`+ ${items.length - 8} more`}</T> : null}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        <Field label="Message" value={msg} onChangeText={setMsg} multiline maxLength={600} style={{ flexBasis: '100%' }}
          placeholder="What you'd offer for them (cards, cash), and where you could meet or post." />
        <Field label="Cash on top, A$ (optional)" value={cash} onChangeText={setCash} keyboardType="decimal-pad" />
      </View>
      <T mute size={12}>They see your trade list name (or “A OneMate collector”) and your trade list if it’s on, so they can pick from yours too. Your email isn’t shared; swap contact details in your messages if you both agree. Abusive messages aren’t allowed; people can report and block.</T>
    </Sheet>
  );
}

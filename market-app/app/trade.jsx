// Trade calculator: what you give vs what you get, at today's prices. Optionally applies the trade to
// your collection (your cards out, theirs in, with Undo). Done trades are kept in Trade history and can be undone any time.
import { Unfold } from '../src/fx';
import React, { useMemo, useState } from 'react';
import { Pressable, TextInput, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { clean, newId, today, useData, useTrack } from '../src/data';
import { F, useTheme } from '../src/theme';
import { Button, CardArt, Chip, Panel, SearchBar, Sheet, T, Info } from '../src/ui';
import { binderPockets, colorOf, useBinders } from '../src/binders';
import { revert, undoTrade, useTrades } from '../src/trades';
import { Screen } from '../src/screen';
import { searchCards, versionTag } from '../src/find';
import { usePref } from '../src/prefs';
import { toast } from '../src/toast';
import { haptic } from '../src/haptic';
import { Progress } from '../src/progress';
import { pressed } from '../src/a11y';

const EMPTY = { give: [], get: [], pct: 100 };
const sumOf = list => Math.round(list.reduce((n, l) => n + (l.each || 0) * l.qty, 0) * 100) / 100;

export default function Trade() {
  useTrack('trade');
  const d = useData(), c = useTheme();
  const [t, setT] = usePref('trade', EMPTY);
  const tr = t || EMPTY;
  const [busy, setBusy] = useState(false);
  const th = useTrades();
  const each = l => {
    if (l.over != null && l.over !== '') return Number(l.over) || 0;
    const o = l.owned ? d.owned.find(x => x.id === l.owned) : null;
    if (o) return d.unitAt(o, 0) || 0;
    const r = d.refPrice(d.card(l.k)); return r.usd == null ? 0 : r.usd * d.fx;
  };
  const sum = side => tr[side].reduce((n, l) => n + each(l) * l.qty, 0);
  const give = sum('give'), getRaw = sum('get'), get = (getRaw * (tr.pct || 100)) / 100;
  const diff = get - give, big = Math.max(give, get) || 1;
  const upd = (side, f) => setT(x => ({ ...(x || EMPTY), [side]: f((x || EMPTY)[side]) }));

  const apply = async () => {
    setBusy(true);
    try {
      const changed = [], removed = [], added = [], give = [], get = [];
      for (const l of tr.give) {
        const o = l.owned ? d.owned.find(x => x.id === l.owned) : d.owned.find(x => x.card === l.k && x.status !== 'sold');
        if (!o) continue;
        const n = Math.min(l.qty, Number(o.qty) || 1), q = (Number(o.qty) || 1) - n;
        if (q > 0) changed.push({ ...o, qty: q }); else removed.push(o.id);
        give.push({ owned: o.id, k: o.card || l.k || null, name: l.name, qty: n, each: Math.round(each(l) * 100) / 100, row: { ...o } });
      }
      for (const l of tr.get) {
        const x = d.card(l.k); if (!x) continue;
        const paid = Math.round(each(l) * (tr.pct || 100)) / 100;
        const id = newId();
        added.push({ id, card: x.k, name: clean(x.n), qty: l.qty, kind: x.t === 'sealed' ? 'Sealed' : x.t === 'don' ? 'DON!!' : 'Card', cond: x.t === 'sealed' ? 'Sealed' : 'Raw',
          lang: 'EN', group: 'Trades', paid, value: null, notes: `Traded ${today()}`, status: 'owned', soldFor: null, added: today() });
        get.push({ owned: id, k: x.k, name: clean(x.n), qty: l.qty, each: paid });
      }
      await d.saveMany([...changed, ...added]);
      await d.removeMany(removed);
      haptic('success');
      const saved = tr;
      setT(EMPTY);
      // kept in Trade history, so it can be undone later too
      let rec = null;
      try { rec = await th.record({ pct: tr.pct || 100, give, get, giveTotal: sumOf(give), getTotal: sumOf(get) }); } catch (e) { /* history is a bonus: the trade itself is saved */ }
      toast(`Trade done: ${give.length} out, ${added.length} in (group Trades)`, { action: { label: 'Undo', onPress: async () => {
        try {
          if (rec) await undoOne(rec, { quiet: true });
          else { await d.removeMany(added.map(a => a.id)); await d.saveMany(give.map(g => g.row)); }
          setT(saved); toast('Trade undone. Your cards are back.');
        } catch (e) { toast(e.message || String(e)); }
      } } });
    } catch (e) { toast(e.message || String(e)); } finally { setBusy(false); }
  };

  // Undo a trade from the history (any time later). Instant, with its own Undo, like everything else.
  const undoOne = async (rec, { quiet } = {}) => {
    const r = await undoTrade(d, rec);
    await th.mark(rec.id, { undone: new Date().toISOString() });
    haptic('warn');
    if (quiet) return r;
    const bits = [r.back ? `${r.back} back` : null, r.out ? `${r.out} out` : null].filter(Boolean).join(', ');
    toast(`Trade undone${bits ? `: ${bits}` : ''}${r.missing ? ` (${r.missing} already gone)` : ''}`, { action: { label: 'Undo', onPress: async () => {
      try { await revert(d, r); await th.mark(rec.id, { undone: null }); toast('Trade put back'); } catch (e) { toast(e.message || String(e)); }
    } } });
    return r;
  };

  return (
    <Screen max={900}>
      <Pressable onPress={() => router.push(d.session ? '/tradeqr' : { pathname: '/account', params: { back: '1' } })} accessibilityRole="button" accessibilityLabel="My trade QR"
        style={({ pressed, hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, marginBottom: 12, borderRadius: 8, backgroundColor: pressed || hovered ? c.raise : c.soft })}>
        <Ionicons name="qr-code-outline" size={22} color={c.accent} />
        <View style={{ flex: 1 }}>
          <T w="semi" size={14.5}>My trade QR</T>
          <T mute size={12.5}>They scan it, see your trade list and pick what they want</T>
        </View>
        <Ionicons name="chevron-forward" size={18} color={c.mute} />
      </Pressable>
      <Panel style={{ gap: 10 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <View><T mute size={12.5}>You give</T><T w="bold" size={20}>{d.aud(give)}</T></View>
          <View style={{ alignItems: 'flex-end' }}><T mute size={12.5}>You get{tr.pct !== 100 ? ` (at ${tr.pct}%)` : ''}</T><T w="bold" size={20}>{d.aud(get)}</T></View>
        </View>
        {give || get ? <View style={{ flexDirection: 'row', gap: 4 }}>
          <View style={{ flex: give / big || 0.001 }}><Progress v={1} h={10} label="Your side of the trade" /></View>
          <View style={{ flex: get / big || 0.001, height: 10, borderRadius: 5, backgroundColor: c.faint }} />
        </View> : null}
        <T w="bold" size={16} style={{ color: !give && !get ? c.mute : Math.abs(diff) < Math.max(give, get) * 0.05 ? c.accent : diff > 0 ? c.up : c.down }}>
          {!give && !get ? 'Add cards to both sides' : Math.abs(diff) < Math.max(give, get) * 0.05 ? `Fair trade (within 5%)` : diff > 0 ? `You get ${d.aud(diff)} more` : `You give ${d.aud(-diff)} more`}
        </T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
          <T mute size={12.5} style={{ width: '100%' }}>Value their cards at</T>
          {[100, 90, 80, 70].map(p => <Chip key={p} on={(tr.pct || 100) === p} onPress={() => setT({ ...tr, pct: p })} style={{ minHeight: 32 }}>{`${p}%`}</Chip>)}
        </View>
        <Info label="Where these prices come from">Recent eBay sales where there are enough, otherwise the TCGplayer price. Cards from your collection use your own value if you set one. Tap a price to change it.</Info>
      </Panel>

      <Side title="You give" side="give" lines={tr.give} upd={upd} each={each} mineFirst />
      <Side title="You get" side="get" lines={tr.get} upd={upd} each={each} />

      <View style={{ gap: 10, marginTop: 16 }}>
        {d.session ? <Button disabled={busy || (!tr.give.length && !tr.get.length)} onPress={apply} icon="swap-horizontal">{busy ? 'Saving…' : 'Do this trade in my collection'}</Button> : null}
        {tr.give.length || tr.get.length ? <Button ghost onPress={() => setT(EMPTY)}>Clear</Button> : null}
        {d.session ? <Info label="What “Do this trade” changes">It takes your cards out of your collection and adds theirs to a “Trades” group, with today’s value as the price paid. It’s kept in Trade history below, where you can undo it any time.</Info> : null}
      </View>

      {d.session && th.trades.length ? <History trades={th.trades} onUndo={rec => undoOne(rec).catch(e => toast(e.message || String(e)))} /> : null}
    </Screen>
  );
}

function Side({ title, side, lines, upd, each, mineFirst }) {
  const d = useData(), c = useTheme();
  const [q, setQ] = useState('');
  const hits = useMemo(() => {
    if (q.trim().length < 2) return [];
    const s = q.trim().toLowerCase();
    const own = mineFirst ? d.owned.filter(o => o.status !== 'sold' && (clean(o.name) + ' ' + (d.card(o.card)?.num || o.num || '')).toLowerCase().includes(s)).slice(0, 4).map(o => ({ o })) : [];
    const cards = searchCards(d.index, q, 6).filter(x => !own.some(y => y.o.card === x.k)).slice(0, 6 - own.length).map(x => ({ x }));
    return [...own, ...cards];
  }, [q, d.cat, d.custom, d.owned]);
  const add = h => {
    upd(side, l => {
      const key = h.o ? 'o:' + h.o.id : h.x.k;
      const i = l.findIndex(y => (y.owned ? 'o:' + y.owned : y.k) === key);
      if (i >= 0) return l.map((y, j) => (j === i ? { ...y, qty: y.qty + 1 } : y));
      return [...l, h.o ? { id: newId(), k: h.o.card, owned: h.o.id, name: clean(h.o.name), qty: 1 } : { id: newId(), k: h.x.k, name: clean(h.x.n), qty: 1 }];
    });
    haptic(); setQ('');
  };
  // From the binder picker: tap a card to put it in the trade, tap again to take it out
  const [picking, setPicking] = useState(false);
  const toggle = o => {
    upd(side, l => (l.some(y => y.owned === o.id) ? l.filter(y => y.owned !== o.id)
      : [...l, { id: newId(), k: o.card, owned: o.id, name: clean(o.name), qty: 1 }]));
    haptic();
  };
  return (
    <Panel title={title} right={<T w="bold" size={15}>{d.aud(lines.reduce((n, l) => n + each(l) * l.qty, 0))}</T>} style={{ marginTop: 14, gap: 8 }}>
      {lines.map(l => {
        const x = d.card(l.k), o = l.owned ? d.owned.find(y => y.id === l.owned) : null;
        return (
          <View key={l.id} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 4 }}>
            <Pressable onPress={() => l.k && router.push({ pathname: '/card/[k]', params: { k: l.k } })}>
              <CardArt k={l.k} photo={o ? d.ownPhoto(o) : d.photoOf(l.k)} num={x?.num || o?.num} width={34} />
            </Pressable>
            <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
              <View>
                <T w="semi" size={14} numberOfLines={1}>{l.name}</T>
                <T mute size={12} numberOfLines={1}>{[x?.num, x ? versionTag(d.cat, x) : null, o ? 'from your collection' : null].filter(Boolean).join(' · ')}</T>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <PriceBox value={l.over ?? ''} auto={each({ ...l, over: null })} onChange={v => upd(side, a => a.map(y => (y.id === l.id ? { ...y, over: v === '' ? null : v } : y)))} />
                <T mute size={12}>each</T>
                <View style={{ flex: 1 }} />
                <Step icon="remove" onPress={() => upd(side, a => a.map(y => (y.id === l.id ? { ...y, qty: y.qty - 1 } : y)).filter(y => y.qty > 0))} />
                <T w="bold" size={14} style={{ width: 18, textAlign: 'center' }}>{l.qty}</T>
                <Step icon="add" onPress={() => upd(side, a => a.map(y => (y.id === l.id ? { ...y, qty: y.qty + 1 } : y)))} />
              </View>
            </View>
          </View>
        );
      })}
      <SearchBar value={q} onChangeText={setQ} placeholder={mineFirst ? 'Add from your collection or any card' : 'Add a card: name or number'} />
      {mineFirst && d.session ? (
        <Pressable onPress={() => setPicking(true)} accessibilityRole="button"
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 44, borderRadius: 12, backgroundColor: pressed ? c.raise : c.soft })}>
          <Ionicons name="book-outline" size={18} color={c.accent} />
          <T w="semi" size={14}>Pick from a binder or group</T>
        </Pressable>
      ) : null}
      {mineFirst ? <PickSheet open={picking} onClose={() => setPicking(false)} lines={lines} toggle={toggle} /> : null}
      {hits.map((h, i) => {
        const x = h.x || d.card(h.o.card);
        return (
          <Pressable key={i} onPress={() => add(h)} accessibilityRole="button" style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 6, borderRadius: 8, backgroundColor: pressed ? c.soft : 'transparent' })}>
            <Ionicons name="add-circle" size={22} color={c.accent} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <T size={13.5} w="semi" numberOfLines={1}>{h.o ? clean(h.o.name) : clean(x.n)}</T>
              <T mute size={12} numberOfLines={1}>{[x?.num || h.o?.num, x ? versionTag(d.cat, x) : null, h.o ? `yours ×${h.o.qty}` : null].filter(Boolean).join(' · ')}</T>
            </View>
            <T size={13} w="semi">{h.o ? d.aud(d.unitAt(h.o, 0)) : d.money(d.refPrice(x).usd)}</T>
          </Pressable>
        );
      })}
    </Panel>
  );
}

// Trades done in the collection, newest first. Tap one to see the cards; Undo puts your cards back and takes theirs out.
function History({ trades, onUndo }) {
  const d = useData(), c = useTheme();
  const [open, setOpen] = useState(null);
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState(null);
  const list = all ? trades : trades.slice(0, 5);
  const when = iso => { const t = new Date(iso); return t.toLocaleDateString('en-AU', { day: 'numeric', month: 'short' }) + ', ' + t.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' }).replace(' ', '').toLowerCase(); };
  const names = ls => ls.map(l => `${l.name}${l.qty > 1 ? ` ×${l.qty}` : ''}`).join(', ') || 'nothing';
  const undo = async rec => { setBusy(rec.id); try { await onUndo(rec); } finally { setBusy(null); } };
  return (
    <Panel title="Trade history" right={<T mute size={12.5}>{trades.length} {trades.length === 1 ? 'trade' : 'trades'}</T>} style={{ marginTop: 18, gap: 4 }}>
      {list.map(t => {
        const isOpen = open === t.id, done = !!t.undone, diff = (t.getTotal || 0) - (t.giveTotal || 0);
        return (
          <View key={t.id} style={{ borderRadius: 12, backgroundColor: isOpen ? c.soft : 'transparent', opacity: done ? 0.55 : 1 }}>
            <Pressable onPress={() => setOpen(isOpen ? null : t.id)} accessibilityRole="button" aria-expanded={isOpen} accessibilityLabel={`Trade ${when(t.at)}`}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 8, minHeight: 56 }}>
              <Ionicons name={done ? 'arrow-undo-outline' : 'swap-horizontal'} size={20} color={done ? c.mute : c.accent} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <T w="semi" size={14} numberOfLines={1}>{`Gave ${d.aud(t.giveTotal || 0)} · Got ${d.aud(t.getTotal || 0)}`}</T>
                <T mute size={12} numberOfLines={1}>{done ? `${when(t.at)} · undone ${when(t.undone)}` : `${when(t.at)} · ${names(t.give)} → ${names(t.get)}`}</T>
              </View>
              {!done ? <T size={12.5} w="semi" style={{ color: Math.abs(diff) < Math.max(t.giveTotal || 0, t.getTotal || 0) * 0.05 ? c.accent : diff > 0 ? c.up : c.down }}>{diff >= 0 ? '+' : '−'}{d.aud(Math.abs(diff))}</T> : null}
              <Ionicons name={isOpen ? 'chevron-up' : 'chevron-down'} size={16} color={c.mute} />
            </Pressable>
            <Unfold>{isOpen ? (
              <View style={{ paddingHorizontal: 10, paddingBottom: 10, gap: 8 }}>
                {[['You gave', t.give], ['You got', t.get]].map(([label, ls]) => (
                  <View key={label} style={{ gap: 4 }}>
                    <T mute size={12} w="semi">{label}</T>
                    {!ls.length ? <T mute size={13}>Nothing</T> : ls.map((l, i) => (
                      <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                        <CardArt k={l.k} photo={l.row ? d.ownPhoto(l.row) : d.photoOf(l.k)} num={d.card(l.k)?.num || l.row?.num} width={26} />
                        <T size={13} style={{ flex: 1 }} numberOfLines={1}>{l.name}{l.qty > 1 ? ` ×${l.qty}` : ''}</T>
                        <T size={13} w="semi">{d.aud((l.each || 0) * l.qty)}</T>
                      </View>
                    ))}
                  </View>
                ))}
                {t.pct && t.pct !== 100 ? <T mute size={12}>{`Their cards valued at ${t.pct}%`}</T> : null}
                {done ? <T mute size={12.5}>Undone. Your cards went back and theirs came out.</T>
                  : <Button ghost icon="arrow-undo" disabled={busy === t.id} onPress={() => undo(t)}>{busy === t.id ? 'Undoing…' : 'Undo this trade'}</Button>}
                {!done ? <T mute size={11.5}>Undo uses your collection as it is now: cards you gave come back, and what you got comes out (anything already sold or removed is left alone).</T> : null}
              </View>
            ) : null}</Unfold>
          </View>
        );
      })}
      {trades.length > 5 ? <Pressable onPress={() => setAll(!all)} hitSlop={6} style={{ padding: 8 }}><T w="semi" size={13.5} style={{ color: c.accent }}>{all ? 'Show fewer' : `Show all ${trades.length}`}</T></Pressable> : null}
    </Panel>
  );
}

// Pick what to give by browsing: your binders (page order), collection groups, or everything you own.
// Cards show as a binder-style grid; tapped ones get a lime tick and go straight into "You give".
function PickSheet({ open, onClose, lines, toggle }) {
  const d = useData(), c = useTheme();
  const { binders } = useBinders();
  const [src, setSrc] = useState(null);           // null = choose | { kind: 'binder', id } | { kind: 'group', name } | { kind: 'all' }
  const [q, setQ] = useState('');
  const { width } = useWindowDimensions();
  const live = (d.owned || []).filter(o => o.status !== 'sold');
  const groups = useMemo(() => {
    const m = new Map();
    for (const o of live) { const g = o.group || 'Other'; const e = m.get(g) || { name: g, n: 0, v: 0, peek: [] }; e.n += 1; e.v += (d.unitAt(o, 0) || 0) * (Number(o.qty) || 1); if (e.peek.length < 3) e.peek.push(o); m.set(g, e); }
    return [...m.values()].sort((a, b) => b.v - a.v);
  }, [d.owned]);
  const binder = src?.kind === 'binder' ? binders.find(b => b.id === src.id) : null;
  const all = useMemo(() => {
    if (!src) return [];
    let list;
    if (binder) list = binderPockets(d, binder, { raw: true }).filter(p => p && p.have && p.own).map(p => p.own);
    else if (src.kind === 'group') list = live.filter(o => (o.group || 'Other') === src.name).sort((a, b) => (d.unitAt(b, 0) || 0) - (d.unitAt(a, 0) || 0));
    else list = [...live].sort((a, b) => (d.unitAt(b, 0) || 0) - (d.unitAt(a, 0) || 0));
    return list;
  }, [src, binder, d.owned]);
  const cards = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? all.filter(o => `${clean(o.name)} ${o.num || d.card(o.card)?.num || ''}`.toLowerCase().includes(s)) : all;
  }, [all, q]);
  const total = all.length;
  const picked = new Map(lines.filter(l => l.owned).map(l => [l.owned, l.qty]));
  const nPicked = all.filter(o => picked.has(o.id)).length;
  const close = () => { setSrc(null); setQ(''); onClose(); };
  const back = () => { setSrc(null); setQ(''); };
  // three across, like a binder page
  const [gridW, setGridW] = useState(0);
  const inner = gridW || Math.min(width, 560) - 36, gap = 10, cw = Math.floor((inner - gap * 2) / 3);
  const title = !src ? 'Pick what to give' : binder ? binder.name : src.kind === 'group' ? src.name : 'Everything you own';

  const Row = ({ color, icon, name, sub, peek, onPress }) => (
    <Pressable onPress={onPress} accessibilityRole="button"
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 62, padding: 8, borderRadius: 8, backgroundColor: pressed ? c.raise : c.soft })}>
      <View style={{ width: 5, alignSelf: 'stretch', borderRadius: 3, backgroundColor: color || c.raise }} />
      {icon ? <Ionicons name={icon} size={20} color={color || c.ink} /> : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        <T w="semi" size={15} numberOfLines={1}>{name}</T>
        <T mute size={12.5} numberOfLines={1}>{sub}</T>
      </View>
      <View style={{ flexDirection: 'row', gap: 3 }}>
        {peek.map(o => <CardArt key={o.id} k={o.card} photo={d.ownPhoto(o)} num={o.num} width={26} />)}
      </View>
      <Ionicons name="chevron-forward" size={18} color={c.mute} />
    </Pressable>
  );

  return (
    <Sheet open={open} onClose={close} title={title}
      header={src ? (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Pressable onPress={back} hitSlop={10} accessibilityRole="button" accessibilityLabel="Back" style={{ flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 32 }}>
              <Ionicons name="chevron-back" size={18} color={c.accent} /><T w="semi" size={14} style={{ color: c.accent }}>Back</T>
            </Pressable>
            <View style={{ flex: 1 }} />
            <T mute size={12.5} numberOfLines={1}>{nPicked ? `${nPicked} picked` : 'Tap cards to add'}</T>
          </View>
          {total > 9 || q ? <SearchBar value={q} onChangeText={setQ} placeholder="Search in here" /> : null}
        </>
      ) : null}
      footer={src ? <Button onPress={close} icon="checkmark">{nPicked ? `Done · ${nPicked} in the trade` : 'Done'}</Button> : null}>
      {!src ? (
        <View style={{ gap: 8 }}>
          {binders.length ? <T mute size={12.5} w="semi">YOUR BINDERS</T> : null}
          {binders.map(b => {
            const own = binderPockets(d, b, { raw: true }).filter(p => p && p.have && p.own);
            const v = own.reduce((n, p) => n + (p.price || 0) * (Number(p.own.qty) || 1), 0);
            return <Row key={b.id} color={colorOf(b.color)} name={b.name} sub={`${own.length} card${own.length === 1 ? '' : 's'} · ${d.aud(v)}`}
              peek={own.slice(0, 3).map(p => p.own)} onPress={() => setSrc({ kind: 'binder', id: b.id })} />;
          })}
          {!binders.length ? (
            <Pressable onPress={() => { close(); router.push('/binders'); }} accessibilityRole="button">
              <T mute size={13}>No binders yet. <T size={13} w="semi" style={{ color: c.accent }}>Make one</T> to keep trade bait together.</T>
            </Pressable>
          ) : null}
          <T mute size={12.5} w="semi" style={{ marginTop: 8 }}>COLLECTION GROUPS</T>
          {groups.map(g => <Row key={g.name} icon="folder-outline" name={g.name} sub={`${g.n} item${g.n === 1 ? '' : 's'} · ${d.aud(g.v)}`} peek={g.peek} onPress={() => setSrc({ kind: 'group', name: g.name })} />)}
          <Row icon="albums-outline" name="Everything you own" sub={`${live.length} items, most valuable first`} peek={[]} onPress={() => setSrc({ kind: 'all' })} />
        </View>
      ) : (
        <View style={{ gap: 10 }} onLayout={e => setGridW(Math.round(e.nativeEvent.layout.width))}>
          {!cards.length ? <T mute size={13.5}>{q ? 'Nothing here matches.' : 'Nothing from your collection in here yet.'}</T> : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap }}>
            {cards.map(o => {
              const on = picked.has(o.id), x = o.card ? d.card(o.card) : null;
              return (
                <Pressable key={o.id} onPress={() => toggle(o)} accessibilityRole="button" {...pressed(on)}
                  accessibilityLabel={`${clean(o.name)}${on ? ', in the trade' : ''}`} style={{ width: cw, gap: 4 }}>
                  <View style={{ borderRadius: 8, borderWidth: 2, borderColor: on ? c.accent : 'transparent', padding: 2 }}>
                    <CardArt k={o.card} photo={d.ownPhoto(o)} num={o.num || x?.num} width={cw - 8} qty={Number(o.qty) || 1} />
                    {on ? (
                      <View style={{ position: 'absolute', top: 6, left: 6, width: 24, height: 24, borderRadius: 12, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
                        <Ionicons name="checkmark" size={16} color={c.onAccent} />
                      </View>
                    ) : null}
                  </View>
                  <T size={12} w="semi" numberOfLines={1}>{clean(o.name)}</T>
                  <T mute size={11.5} numberOfLines={1}>{[o.num || x?.num, d.aud(d.unitAt(o, 0))].filter(Boolean).join(' · ')}</T>
                </Pressable>
              );
            })}
          </View>
        </View>
      )}
    </Sheet>
  );
}

function PriceBox({ value, auto, onChange }) {
  const c = useTheme();
  return (
    <View style={{ width: 96, flexDirection: 'row', alignItems: 'center', borderRadius: 8, backgroundColor: c.soft, paddingHorizontal: 6 }}>
      <T mute size={12}>A$</T>
      <TextInput value={String(value)} onChangeText={onChange} placeholder={auto ? auto.toFixed(auto >= 100 ? 0 : 2) : '0'} placeholderTextColor={c.ink} keyboardType="decimal-pad"
        accessibilityLabel="Price each" style={{ flex: 1, minWidth: 0, height: 36, textAlign: 'right', color: c.accent, fontFamily: F.semi, fontSize: 13.5, outlineStyle: 'none' }} />
    </View>
  );
}

function Step({ icon, onPress }) {
  const c = useTheme();
  return (
    <Pressable onPress={onPress} hitSlop={4} accessibilityRole="button" accessibilityLabel={icon === 'add' ? 'One more' : 'One fewer'}
      style={({ pressed }) => ({ width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? c.raise : c.soft })}>
      <Ionicons name={icon} size={16} color={c.ink} />
    </Pressable>
  );
}

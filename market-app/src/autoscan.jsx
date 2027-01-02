// Stack straight into your collection (Pro once Pro is on; rebuilt 1 Dec 2026 from the 29 Nov design).
// Pick where the cards go (a binder or a collection group, plus condition and language), then every card the
// scanner reads is saved straight away. A counter shows how many went in; Finish lists them with Take out,
// Change version and Undo all. The list is kept on this device (pref scanLog) until Done.
import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { clean, logScanned, newId, today, track, useData } from './data';
import { useTheme } from './theme';
import { CardArt, Choice, Field, T } from './ui';
import { versionTag } from './find';
import { useBinders } from './binders';
import { usePref, setPref } from './prefs';
import { haptic } from './haptic';
import { toast } from './toast';
import { canMatch } from './artmatchweb';
import { LANGS, langOf } from './scanlang';
import { priceOf } from './shown';
const CONDS = ['Raw', 'PSA 10', 'PSA 9', 'Other graded'];

// the plain version of a card number: a Regular print (else Starter deck, else Promo), cheapest first; else the cheapest
// (Japanese cards: the plain print of its own set, then a reprint, then anything else that isn't a parallel)
export function baseVersion(list, cat) {
  const cheap = l => [...l].sort((a, b) => (priceOf(a) ?? Infinity) - (priceOf(b) ?? Infinity))[0] || null;
  const jp = list.filter(x => x.jp);
  if (jp.length) for (const fits of [x => !x.ver && !x.src, x => x.ver === 'Reprint', x => !/^Parallel/.test(x.ver || '')]) {
    const l = jp.filter(fits);
    if (l.length) return cheap(l);
  }
  for (const tag of ['Regular', 'Starter deck', 'Promo']) {
    const l = list.filter(x => versionTag(cat, x) === tag);
    if (l.length) return cheap(l);
  }
  return cheap(list);
}

// where scanned cards go: { kind: 'group', group } or { kind: 'binder', id, name, group }, plus cond, lang, versions
export function useAutoScan() {
  const d = useData(), bs = useBinders();
  const [dest, setDest] = usePref('scanDest', null);
  const [log, setLog] = usePref('scanLog', []);     // newest last: { at, k, id, made, before, slot, binder }
  const binder = dest && dest.kind === 'binder' ? bs.binders.find(b => b.id === dest.id) : null;

  // put one card in: same card/group/condition/language row gets one more, else a new row
  const add = useCallback(async x => {
    if (!dest || !x) return null;
    const g = dest.group || 'Other', cond = dest.cond || 'Raw', lang = langOf(x);      // the card found decides the language
    const old = d.owned.find(o => o.card === x.k && o.status !== 'sold' && (o.lang || 'EN') === lang && o.cond === cond && (o.group || 'Other') === g);
    const row = old ? { ...old, qty: (Number(old.qty) || 1) + 1 }
      : { id: newId(), card: x.k, name: clean(x.n), qty: 1, kind: x.t === 'sealed' ? 'Sealed' : x.t === 'don' ? 'DON!!' : 'Card', cond, lang, group: g,
        paid: null, value: null, notes: '', status: 'owned', soldFor: null, added: today() };
    await d.saveOwned(row);
    let slot = null;
    const b = dest.kind === 'binder' ? bs.binders.find(y => y.id === dest.id) : null;
    if (b && (b.source?.kind || 'pick') === 'pick' && !(b.slots || []).includes('o:' + row.id)) {
      slot = 'o:' + row.id;
      try { await bs.update(b.id, cur => ({ slots: [...(cur.slots || []), slot] })); } catch { slot = null; }
    }
    const e = { at: Date.now(), k: x.k, id: row.id, made: !old, before: old ? { ...old } : null, slot, binder: b ? b.id : null };
    setLog(l => [...(l || []), e]);
    track('scan_add'); logScanned(1); setPref('didScan', true);
    return e;
  }, [dest, d.owned, d.saveOwned, bs.binders, bs.update]);

  // take one entry back out (newer entries of the same row keep their extra copies)
  const takeOut = useCallback(async e => {
    const cur = d.owned.find(o => o.id === e.id);
    let left = (log || []).filter(x => x.at !== e.at);
    // this entry made the row and later scans added to it: the next of those now counts as the one that made it
    if (e.made) { const nx = left.find(x => x.id === e.id); if (nx) left = left.map(x => (x === nx ? { ...x, made: true, before: null, slot: x.slot || e.slot } : x)); }
    if (cur) {
      const q = (Number(cur.qty) || 1) - 1;
      if (q <= 0) await d.removeMany([cur.id]); else await d.saveOwned({ ...cur, qty: q });
      if (q <= 0 && e.binder) { const sl = 'o:' + e.id; try { await bs.update(e.binder, b => ({ slots: (b.slots || []).filter(s => s !== sl) })); } catch {} }
    }
    setLog(left);
    haptic();
  }, [d.owned, d.saveOwned, d.removeMany, log, bs.update]);

  // put everything back exactly as it was before this scanning session
  const undoAll = useCallback(async () => {
    const l = log || [];
    const first = new Map();
    for (const e of l) if (!first.has(e.id)) first.set(e.id, e);
    const made = [...first.values()].filter(e => e.made).map(e => e.id);
    const back = [...first.values()].filter(e => !e.made && e.before).map(e => e.before);
    if (made.length) await d.removeMany(made.filter(id => d.owned.some(o => o.id === id)));
    if (back.length) await d.saveMany(back);
    const slots = new Map();
    for (const e of l) if (e.slot && e.binder) (slots.get(e.binder) || slots.set(e.binder, new Set()).get(e.binder)).add(e.slot);
    for (const [id, set] of slots) { try { await bs.update(id, b => ({ slots: (b.slots || []).filter(s => !set.has(s)) })); } catch {} }
    const n = l.length;
    setLog([]);
    toast(`Put back: ${n} ${n === 1 ? 'card' : 'cards'} taken out`);
  }, [log, d.owned, d.removeMany, d.saveMany, bs.update]);

  // swap one entry's card for another version of the same number
  const change = useCallback(async (e, x) => {
    await takeOut(e);
    return add(x);
  }, [takeOut, add]);

  const done = useCallback(() => setLog([]), []);
  const count = (log || []).length;
  const value = (log || []).reduce((n, e) => n + (priceOf(d.card(e.k)) || 0), 0);
  const label = dest ? (dest.kind === 'binder' ? (binder ? binder.name : dest.name) : dest.group) : null;
  return { dest, setDest, log: log || [], add, takeOut, undoAll, change, done, count, value, label, binders: bs.binders };
}

// "Where should the cards go?"
export function DestPicker({ auto, lang, onLang, onDone, onTray }) {
  const d = useData(), c = useTheme();
  const cur = auto.dest || {};
  const [kind, setKind] = useState(cur.kind || 'group');
  const [binderId, setBinderId] = useState(cur.kind === 'binder' ? cur.id : null);
  const groups = useMemo(() => [...new Set(d.owned.map(o => o.group || 'Other'))].sort(), [d.owned]);
  const [group, setGroup] = useState(cur.kind === 'group' ? cur.group : groups[0] || 'Scanned');
  const [cond, setCond] = useState(cur.cond || 'Raw');
  const [versions, setVersions] = useState(cur.versions === 'match' && !canMatch() ? 'ask' : cur.versions || (canMatch() ? 'match' : 'ask'));
  const binders = auto.binders || [];
  const go = () => {
    if (kind === 'binder') {
      const b = binders.find(x => x.id === binderId);
      if (!b) { toast('Pick a binder'); return; }
      const src = b.source || { kind: 'pick' };
      const g = src.kind === 'group' ? src.group : src.kind === 'pick' ? b.name : (groups[0] || 'Other');
      auto.setDest({ kind: 'binder', id: b.id, name: b.name, group: g, cond, lang, versions });
    } else {
      const g = String(group || '').trim();
      if (!g) { toast('Name the group'); return; }
      auto.setDest({ kind: 'group', group: g, cond, lang, versions });
    }
    haptic('success'); onDone();
  };
  const pickRow = (on, onPress, icon, title, sub) => (
    <Pressable key={title} onPress={onPress} accessibilityRole="radio" aria-checked={on}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 10, borderWidth: 1,
        borderColor: on ? c.accent : c.raise, backgroundColor: pressed ? c.raise : on ? c.accentDim : 'transparent' })}>
      <Ionicons name={icon} size={20} color={on ? c.accent : c.ink} />
      <View style={{ flex: 1 }}><T w="semi" size={14.5}>{title}</T>{sub ? <T mute size={12}>{sub}</T> : null}</View>
      {on ? <Ionicons name="checkmark-circle" size={20} color={c.accent} /> : null}
    </Pressable>
  );
  return (
    <>
      <T w="bold" size={19}>Where should the cards go?</T>
      <T mute size={13}>Each card the camera reads is added straight away. Finish shows them all, with Undo.</T>
      <Choice label="Into" value={kind} onChange={setKind} options={[['group', 'A collection group'], ['binder', 'A binder']]} />
      {kind === 'binder' ? (binders.length ? <View style={{ gap: 8 }}>
          {binders.map(b => { const src = b.source || { kind: 'pick' };
            return pickRow(binderId === b.id, () => setBinderId(b.id), 'book-outline', b.name,
              src.kind === 'group' ? `Cards go into the group “${src.group}”` : src.kind === 'set' ? 'Fills itself from your collection' : `Into its pockets, and a group called “${b.name}”`); })}
        </View> : <T mute size={13}>No binders yet. Make one from Collection › Binders, or pick a group.</T>)
        : <View style={{ gap: 8 }}>
          {groups.length ? <Choice label="Group" value={group} onChange={setGroup} options={groups} /> : null}
          <Field label={groups.length ? 'Or a new group' : 'Group'} value={group} onChangeText={setGroup} placeholder="Scanned" style={{ flexBasis: 'auto', flexGrow: 0 }} />
        </View>}
      <Choice label="Condition" value={cond} onChange={setCond} options={CONDS} />
      <Choice label="Language of the cards" value={lang} onChange={onLang} options={LANGS} />
      {/* 17 Dec 2026: on the website the camera's view can be set against each version's picture (src/artmatch.js) */}
      <Choice label="Cards with several versions" value={versions} onChange={setVersions} options={[...(canMatch() ? [['match', 'Match the picture']] : []), ['regular', 'Add the regular one'], ['ask', 'Ask me each time']]} />
      {versions === 'match' ? <T mute size={12}>A clear match adds the card automatically. If the picture is unclear, you choose the printing.</T> : null}
      <Pressable onPress={go} accessibilityRole="button" style={{ height: 48, borderRadius: 16, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
        <T w="bold" size={15} style={{ color: c.onAccent }}>Start scanning</T>
      </Pressable>
      <Pressable onPress={() => { auto.setDest(null); onTray(); }} accessibilityRole="button" hitSlop={6} style={{ alignItems: 'center', paddingVertical: 6 }}>
        <T w="semi" size={13.5} style={{ color: c.link }}>Just collect them, I’ll add them at the end</T>
      </Pressable>
    </>
  );
}

// "12 added · A$340 · Finish" above the scanner buttons
export function AddedBar({ auto, onOpen }) {
  const d = useData(), c = useTheme();
  return (
    <Pressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={`${auto.count} added to ${auto.label}. Finish`}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, height: 50, paddingLeft: 16, paddingRight: 6, borderRadius: 25, backgroundColor: c.accent, opacity: pressed ? 0.85 : 1 })}>
      <Ionicons name="checkmark-done" size={18} color={c.onAccent} />
      <T w="bold" size={14.5} style={{ color: c.onAccent }}>{auto.count} added · {d.money(auto.value)}</T>
      <View style={{ height: 38, paddingHorizontal: 14, borderRadius: 19, backgroundColor: c.onAccent, justifyContent: 'center' }}>
        <T w="bold" size={13.5} style={{ color: c.accent }}>Finish</T>
      </View>
    </Pressable>
  );
}

// the list at the end: newest first, Take out / Change version, Undo all, Done
export function Finish({ auto, byNum, onDone, onMore }) {
  const d = useData(), c = useTheme();
  const [open, setOpen] = useState(null);   // entry whose other versions are showing
  const [busy, setBusy] = useState(false);
  const run = async f => { if (busy) return; setBusy(true); try { await f(); } catch (e) { toast(e.message || String(e)); } finally { setBusy(false); } };
  const list = [...auto.log].reverse();
  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
        <T w="bold" size={20}>{auto.count} added to {auto.label}</T>
        <T w="semi" size={14}>{d.money(auto.value)}</T>
      </View>
      {!list.length ? <T mute size={13.5}>Nothing added yet. Hold a card in the outline.</T> : null}
      {list.map(e => {
        const x = d.card(e.k); if (!x) return null;
        const others = (byNum.get(String(x.num || '').toUpperCase()) || []).filter(y => y.k !== x.k);
        return (
          <View key={e.at} style={{ gap: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <CardArt k={x.k} photo={d.photoOf(x.k)} num={x.num} width={36} />
              <View style={{ flex: 1 }}>
                <T w="semi" size={14} numberOfLines={1}>{clean(x.n)}</T>
                <T mute size={12} numberOfLines={1}>{x.num} · {versionTag(d.cat, x)} · {d.money(priceOf(x))}</T>
                {others.length ? <Pressable onPress={() => setOpen(open === e.at ? null : e.at)} hitSlop={6}>
                  <T size={12} w="semi" style={{ color: c.link }}>{open === e.at ? 'Hide other versions' : `Not the ${versionTag(d.cat, x)} one? Change version`}</T></Pressable> : null}
              </View>
              <Pressable onPress={() => run(() => auto.takeOut(e))} accessibilityRole="button" accessibilityLabel={`Take out ${clean(x.n)}`} hitSlop={4}
                style={({ pressed }) => ({ height: 34, paddingHorizontal: 12, borderRadius: 12, justifyContent: 'center', backgroundColor: pressed ? c.raise : c.soft })}>
                <T w="semi" size={12.5}>Take out</T>
              </Pressable>
            </View>
            {open === e.at ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingLeft: 46 }}>
              {others.map(y => <Pressable key={y.k} onPress={() => run(async () => { await auto.change(e, y); setOpen(null); toast(`Changed to ${versionTag(d.cat, y)}`); })}
                accessibilityRole="button" accessibilityLabel={`Change to ${versionTag(d.cat, y)}`} style={{ width: 92, gap: 4 }}>
                <CardArt k={y.k} photo={d.photoOf(y.k)} num={y.num} width={92} />
                <T size={11.5} w="semi" numberOfLines={2} style={{ color: c.accent }}>{versionTag(d.cat, y)}</T>
                <T size={11.5} mute>{d.money(priceOf(y))}</T>
              </Pressable>)}
            </View> : null}
          </View>
        );
      })}
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
        <Pressable onPress={() => { auto.done(); onDone(); }} style={{ flex: 1, height: 48, borderRadius: 16, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }} accessibilityRole="button">
          <T w="bold" size={15} style={{ color: c.onAccent }}>Done</T>
        </Pressable>
        <Pressable onPress={onMore} style={{ flex: 1, height: 48, borderRadius: 16, backgroundColor: c.soft, alignItems: 'center', justifyContent: 'center' }} accessibilityRole="button">
          <T w="semi" size={14}>Keep scanning</T>
        </Pressable>
      </View>
      {list.length ? <Pressable onPress={() => run(auto.undoAll)} accessibilityRole="button" style={{ alignItems: 'center', paddingVertical: 8 }}>
        <T w="semi" size={13.5} style={{ color: c.down }}>Undo all {auto.count}</T>
      </Pressable> : null}
    </>
  );
}

// Scan a binder page (Dec 2026): take or pick a photo of a binder page, every pocket is read, check the
// results (tap a pocket to change the version or fix it), then add them all in one go — into a collection
// group, or straight into one of your binders in the same order. Several pages can be scanned before adding.
// Bulk scanning: a Pro feature once Pro is switched on (like Stack).
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Image, Platform, Pressable, TextInput, View, useWindowDimensions } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { clean, logScanned, newId, today, track, useData, useTrack } from '../src/data';
import { spendScan } from '../src/scans';
import { useTheme, F } from '../src/theme';
import { Button, CardArt, Choice, Empty, Field, Panel, Sheet, T } from '../src/ui';
import { Screen } from '../src/screen';
import { Progress } from '../src/progress';
import { getPref, setPref, usePref } from '../src/prefs';
import { toast } from '../src/toast';
import { haptic } from '../src/haptic';
import { findCodes, getReader, nameIndex } from '../src/ocr';
import { readPage, pageRect, pockets } from '../src/binderread';
import { baseVersion } from '../src/autoscan';
import { versionTag } from '../src/find';
import { GRIDS, useBinders } from '../src/binders';
import { usePlan } from '../src/earn';
import { BINDER_SCAN_LIVE } from '../src/soon';
import { LANGS, inLang, langOf, numbersIn, readsNames } from '../src/scanlang';
import { priceOf } from '../src/shown';
const LAYOUTS = [['3x3', '9 pockets'], ['4x3', '12 pockets'], ['2x2', '4 pockets']];

export default function BinderScan() {
  useTrack('binderscan');
  const d = useData(), c = useTheme();
  const { binder: binderId } = useLocalSearchParams();
  const bs = useBinders();
  const binder = binderId ? bs.binders.find(b => b.id === binderId) : null;
  const plan = usePlan(d.session);   // not a Pro feature (15 Dec 2026): it isn't ready, so only the owner can open it, to test
  const [gridPref, setGridPref] = usePref('binderScanGrid', '3x3');
  const grid = binder?.grid && GRIDS[binder.grid] ? binder.grid : gridPref;
  const [cols, rows] = GRIDS[grid] || GRIDS['3x3'];
  const [pages, setPages] = useState([]);            // [{ id, url, w, h, cols, rows, pockets: [{ i, nums, sure, k, none }] }]
  const [busy, setBusy] = useState(null);            // { page, of, pocket, pockets } while reading
  const [err, setErr] = useState('');
  const [load, setLoad] = useState(0);
  const [edit, setEdit] = useState(null);            // { page, i } pocket being fixed
  const [cond, setCond] = useState('Raw'), [langPref, setLangPref] = usePref('scanLang', null), [group, setGroup] = useState('');
  const [adding, setAdding] = useState(false);
  const lang = langPref || 'EN';                     // the same choice as the scanner (src/scanlang.js)
  const camIn = useRef(null), fileIn = useRef(null);

  // card number → versions (price list + your own cards), and the name index for reading names
  const indexes = useMemo(() => {
    const en = new Map();
    for (const x of [...(d.cat?.list || []), ...d.custom]) {
      const n = String(x.num || '').toUpperCase();
      if (n && x.t !== 'sealed') (en.get(n) || en.set(n, []).get(n)).push(x);
    }
    return { EN: en, JP: numbersIn('JP', en, d.jpByNum, d.custom) };
  }, [d.cat, d.custom]);
  const byNum = indexes[lang];
  const index = useMemo(() => (readsNames(lang) ? nameIndex(byNum) : []), [byNum, lang]);
  // Changing the language after a page was read: the same numbers, looked up again in the other language
  const repick = (x, l) => { const nums = (x.nums || []).filter(k => indexes[l].has(k)), was = x.k && inLang(d.card(x.k), l, d.jpOf, d.card);
    return { lang: l, k: was && langOf(was) === l ? was.k : pick(nums, d.cat, l) }; };
  const setLang = l => { setLangPref(l); setPages(ps => ps.map(p => ({ ...p, pockets: p.pockets.map(x => (x.none ? x : { ...x, ...repick(x, l) })) }))); };
  const groups = [...new Set(d.owned.map(o => o.group || 'Other'))].sort();
  const fixedGroup = binder?.source?.kind === 'group' ? binder.source.group : null;
  useEffect(() => { getPref('lastAdd', null).then(l => { if (fixedGroup) setGroup(fixedGroup); else if (binder) setGroup(binder.name); else if (l?.group) setGroup(l.group); }); }, [binder?.id]);

  const pick = (nums, cat, l = lang) => {
    const list = nums.flatMap(k => indexes[l].get(k) || []);
    return nums.length === 1 && list.length ? baseVersion(list, cat).k : null;
  };

  const onFiles = async e => {
    const files = [...(e.target.files || [])];
    e.target.value = '';
    if (!files.length || !d.cat) return;
    setErr('');
    try {
      const reader = await getReader(setLoad);
      for (let f = 0; f < files.length; f++) {
        const url = URL.createObjectURL(files[f]);
        const img = await new Promise((res, rej) => { const i = new window.Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('That photo couldn’t be opened.')); i.src = url; });
        const id = newId(), n = cols * rows;
        setPages(p => [...p, { id, url, w: img.naturalWidth, h: img.naturalHeight, cols, rows, pockets: [], cells: null }]);
        setBusy({ id, page: f + 1, of: files.length, pocket: 0, pockets: n });
        await readPage(img, cols, rows, reader, byNum, index, (i, r) => {
          setBusy(b => (b ? { ...b, pocket: i + 1 } : b));
          setPages(ps => ps.map(p => (p.id === id ? { ...p, pockets: [...p.pockets, r.none ? r : { ...r, lang, k: pick(r.nums, d.cat) }] } : p)));
        }, (cells, found) => setPages(ps => ps.map(p => (p.id === id ? { ...p, cells, found } : p))));
      }
      haptic('success');
      setPref('didScan', true);
    } catch (x) { setErr(x.message || String(x)); }
    setBusy(null);
  };

  const all = pages.flatMap(p => p.pockets.filter(x => x.k && !x.skip).map(x => ({ ...x, page: p.id })));
  const total = all.reduce((s, x) => s + (priceOf(d.card(x.k)) || 0), 0);
  const unsure = pages.flatMap(p => p.pockets.filter(x => !x.none && !x.skip && (!x.k || !x.sure))).length;
  const setPocket = (pageId, i, patch) => setPages(ps => ps.map(p => (p.id === pageId ? { ...p, pockets: p.pockets.map(x => (x.i === i ? { ...x, ...patch } : x)) } : p)));

  const addAll = async () => {
    if (!all.length) return;
    setAdding(true);
    try {
      const g = (fixedGroup || group.trim() || 'Binder');
      const rowsOut = new Map(), order = [];
      for (const x of all) {
        const card = d.card(x.k);
        if (!card) continue;
        const ln = langOf(card);                                            // the card picked decides the language
        const key = card.k + '|' + ln;
        if (!rowsOut.has(key)) {
          const old = d.owned.find(o => o.card === card.k && o.status !== 'sold' && (o.lang || 'EN') === ln && o.cond === cond && (o.group || 'Other') === g);
          rowsOut.set(key, old ? { ...old, qty: Number(old.qty) || 1, _old: true }
            : { id: newId(), card: card.k, name: clean(card.n), qty: 0, kind: 'Card', cond, lang: ln, group: g, paid: null, value: null, notes: '', status: 'owned', soldFor: null, added: today() });
        }
        rowsOut.get(key).qty += 1;
        order.push(rowsOut.get(key).id);
      }
      const out = [...rowsOut.values()].map(({ _old, ...r }) => r);
      const was = out.filter(o => d.owned.some(x => x.id === o.id)).map(o => ({ ...d.owned.find(x => x.id === o.id) }));
      const made = out.filter(o => !d.owned.some(x => x.id === o.id)).map(o => o.id);
      await d.saveMany(out);
      // straight into the binder, in page order (a set binder fills itself from your collection)
      let slotsWas = null;
      if (binder && (binder.source?.kind || 'pick') !== 'set') {
        slotsWas = binder.slots || [];
        const add = [...new Set(order)].map(id => 'o:' + id).filter(s => !slotsWas.includes(s));
        if (add.length) await bs.update(binder.id, cur => ({ slots: [...(cur.slots || []), ...add] }));
      }
      setPref('lastAdd', { group: g, cond, lang });
      // one metered scan for the page photo, so its cards count towards scan milestones (the database counts up to 12 a scan)
      try { await spendScan(d.session?.user?.id || null, false); } catch {}
      track('scan_add'); logScanned(all.length);
      haptic('success');
      const n = all.length;
      toast(`Added ${n} ${n === 1 ? 'card' : 'cards'} to ${binder ? binder.name : g}`, { action: { label: 'Undo', onPress: async () => {
        try { await d.removeMany(made); await d.saveMany(was); if (slotsWas) await bs.update(binder.id, { slots: slotsWas }); toast('Taken back out'); } catch (x) { toast(x.message || String(x)); }
      } } });
      setPages([]);
      if (binder) router.back();
    } catch (x) { toast(x.message || String(x)); }
    setAdding(false);
  };

  if (Platform.OS !== 'web') return <Screen><Empty>Binder scanning works in the web app for now.</Empty></Screen>;
  if (!BINDER_SCAN_LIVE && !plan.owner) return (
    <Screen max={720}>
      <Stack.Screen options={{ title: 'Scan a binder page' }} />
      <Panel style={{ gap: 10 }}>
        <T w="bold" size={18}>Binder page scanning is coming soon</T>
        <T mute size={14}>Scanning a whole page from one photo isn’t ready yet. Scan your cards one at a time for now; Stack scans a pile in a row.</T>
        <Button icon="scan-outline" onPress={() => router.replace('/scan')}>Open the scanner</Button>
      </Panel>
    </Screen>
  );
  const editing = edit ? pages.find(p => p.id === edit.page)?.pockets.find(x => x.i === edit.i) : null;
  return (
    <Screen max={900}>
      <Stack.Screen options={{ title: binder ? `Scan into ${binder.name}` : 'Scan a binder page' }} />
      <T mute size={13.5}>Lay the page flat and take the photo straight on, with the page filling the picture. Each pocket is read on your phone; check the cards, then add them all.</T>

      {!binder ? <View style={{ marginTop: 12 }}>
        <Choice label="Pockets per page" value={grid} onChange={setGridPref} options={LAYOUTS} />
      </View> : <T size={13} w="semi" style={{ marginTop: 10 }}>{`${cols * rows} pockets per page (from the binder)`}</T>}
      {busy ? null : <View style={{ marginTop: 12 }}><Choice label="Language of the cards" value={lang} onChange={setLang} options={LANGS} /></View>}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 14 }}>
        <Button icon="camera-outline" disabled={!!busy || !d.cat} onPress={() => camIn.current && camIn.current.click()} style={{ flexGrow: 1 }}>{pages.length ? 'Scan another page' : 'Take a photo'}</Button>
        <Button ghost icon="images-outline" disabled={!!busy || !d.cat} onPress={() => fileIn.current && fileIn.current.click()} style={{ flexGrow: 1 }}>Choose photos</Button>
      </View>
      <input ref={camIn} type="file" accept="image/*" capture="environment" onChange={onFiles} style={{ display: 'none' }} />
      <input ref={fileIn} type="file" accept="image/*" multiple onChange={onFiles} style={{ display: 'none' }} aria-label="Choose binder page photos" />

      {busy ? <View style={{ gap: 6, marginTop: 14 }}>
        <T size={13} w="semi">{load < 0.99 && !busy.pocket ? `Getting the card reader ready · ${Math.round(load * 100)}%` : `Reading ${busy.of > 1 ? `page ${busy.page} of ${busy.of}, ` : ''}pocket ${Math.min(busy.pocket + 1, busy.pockets)} of ${busy.pockets}`}</T>
        <Progress v={((busy.page - 1) * busy.pockets + busy.pocket) / (busy.of * busy.pockets)} />
      </View> : null}
      {err ? <T size={13.5} style={{ color: c.down, marginTop: 10 }}>{err}</T> : null}

      {/* newest page first, so the page being read is the one in view */}
      {pages.map((p, pi) => ({ p, n: pi + 1 })).reverse().map(({ p, n }) => <PageResult key={p.id} p={p} n={n} lang={lang} reading={busy?.id === p.id ? busy.pocket : null}
        onPocket={i => setEdit({ page: p.id, i })} onRemove={() => setPages(ps => ps.filter(x => x.id !== p.id))} />)}

      {pages.length && !busy ? <Panel style={{ marginTop: 16, gap: 10 }}>
        <T w="bold" size={16}>{`${all.length} ${all.length === 1 ? 'card' : 'cards'} · ${d.money(total)}`}</T>
        {unsure ? <T size={12.5} style={{ color: c.gold }}>{`${unsure} pocket${unsure === 1 ? '' : 's'} to check (yellow): tap to pick the right card or leave it out.`}</T> : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          <Choice label="Condition" value={cond} onChange={setCond} options={['Raw', 'PSA 10', 'PSA 9', 'Other graded']} />
          
          {fixedGroup ? <T mute size={12.5}>{`Goes in the group “${fixedGroup}” (this binder shows that group).`}</T> : <>
            {groups.length ? <Choice label="Group in your collection" value={group} onChange={setGroup} options={groups} /> : null}
            <Field label={groups.length ? 'Or a new group' : 'Group in your collection'} value={group} onChangeText={setGroup} placeholder="Binder" />
          </>}
        </View>
        {binder?.source?.kind === 'set' ? <T mute size={12}>This binder fills itself from the set, so the cards show up in it once they’re in your collection.</T> : null}
        {!d.session ? <Button onPress={() => router.push({ pathname: '/account', params: { back: '1' } })}>Sign in to add them</Button>
          : <Button icon="add" disabled={adding || !all.length} onPress={addAll}>{adding ? 'Adding…' : `Add ${all.length} to ${binder ? binder.name : 'my collection'}`}</Button>}
      </Panel> : null}

      {!pages.length && !busy ? <Panel style={{ marginTop: 16, gap: 6 }}>
        <T w="semi" size={14}>Tips for a good read</T>
        <T mute size={13}>• Good light, no glare on the sleeves (tilt the page a little if the light reflects).</T>
        <T mute size={13}>• Fill the photo with the page; the edges of the page should just fit.</T>
        <T mute size={13}>• Phone photos are sharper than a screenshot, so take a new one rather than a crop.</T>
      </Panel> : null}

      <Sheet open={!!editing} onClose={() => setEdit(null)} title={editing ? `Pocket ${editing.i + 1}` : ''}>
        {editing ? <FixPocket x={editing} byNum={indexes[editing.lang || lang]} lang={editing.lang || lang} onLang={l => setPocket(edit.page, edit.i, repick(editing, l))}
          onPick={k => { setPocket(edit.page, edit.i, { k, nums: [d.card(k)?.num || ''], sure: true, none: false, skip: false, unseen: false }); setEdit(null); }}
          onSkip={() => { setPocket(edit.page, edit.i, { skip: true }); setEdit(null); }} /> : null}
      </Sheet>
    </Screen>
  );
}

// One scanned page: the photo with the pockets marked where they were found, and the card found in each.
// While it's being read, the pocket being read is outlined white and the heading says so.
function PageResult({ p, n, lang, reading, onPocket, onRemove }) {
  const d = useData(), c = useTheme();
  const W = 120, scale = W / p.w, H = p.h * scale;
  const cells = (p.cells || pockets(pageRect(p.w, p.h, p.cols, p.rows), p.cols, p.rows)).map(x => ({ ...x, x: x.x * scale, y: x.y * scale, w: x.w * scale, h: x.h * scale }));
  const { width } = useWindowDimensions();
  const tileW = Math.min(110, Math.floor((Math.min(width, 900) - 36 - 34 - (p.cols - 1) * 10) / p.cols));
  const done = reading == null;
  const read = p.pockets.filter(x => x.k && !x.skip).length;
  const check = p.pockets.filter(x => !x.none && !x.skip && (!x.k || !x.sure)).length;
  return (
    <Panel style={{ marginTop: 16, gap: 12, borderWidth: done ? 0 : 1, borderColor: c.ink }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ width: W, height: H, overflow: 'hidden', borderRadius: 6 }}>
          <Image source={{ uri: p.url }} style={{ position: 'absolute', width: W, height: H, left: 0, top: 0 }} />
          {cells.map(cell => {
            const r = p.pockets.find(x => x.i === cell.i);
            const now = !done && cell.i === reading;
            const col = now ? '#fff' : !r ? 'rgba(255,255,255,0.35)' : r.skip || r.none ? 'rgba(255,255,255,0.2)' : r.k && r.sure ? c.up : c.gold;
            return <View key={cell.i} style={{ position: 'absolute', left: cell.x + 1, top: cell.y + 1, width: Math.max(2, cell.w - 2), height: Math.max(2, cell.h - 2), borderWidth: now ? 2 : 1.5, borderColor: col, borderRadius: 3 }} />;
          })}
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <T w="bold" size={15}>{`Page ${n}`}</T>
          {done ? <>
            <T mute size={12.5}>{`${read} of ${p.cols * p.rows} pockets read${check ? ` · ${check} to check` : ''}`}</T>
            <Pressable onPress={onRemove} hitSlop={8}><T size={12.5} style={{ color: c.mute }}>Remove this page</T></Pressable>
          </> : <T size={12.5} w="semi">{`Reading pocket ${Math.min(reading + 1, p.cols * p.rows)} of ${p.cols * p.rows}…`}</T>}
        </View>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {Array.from({ length: p.cols * p.rows }, (_, i) => {
          const r = p.pockets.find(x => x.i === i);
          const card = r && r.k && !r.skip ? d.card(r.k) : null;
          const warn = r && !r.none && !r.skip && (!r.k || !r.sure);
          const jp = card && langOf(card) === 'JP';
          const label = !r ? (!done && i === reading ? 'Reading' : 'Waiting') : r.skip ? 'Left out' : r.unseen ? 'Not in the photo' : r.none ? 'Nothing read · tap' : `${r.nums.length} matches`;
          return (
            <Pressable key={i} disabled={!r} onPress={() => onPocket(i)} accessibilityRole="button"
              accessibilityLabel={card ? `Pocket ${i + 1}: ${clean(card.n)} ${card.num}${warn ? ', to check' : ''}. Tap to change` : `Pocket ${i + 1}: ${label}`}
              style={({ pressed }) => ({ width: tileW, gap: 4, opacity: pressed ? 0.6 : 1 })}>
              <View style={{ borderRadius: 6, borderWidth: 2, borderColor: warn ? c.gold : 'transparent' }}>
                {card ? <CardArt k={card.k} photo={d.photoOf(card.k)} num={card.num} width={tileW - 4} />
                  : <View style={{ width: tileW - 4, height: (tileW - 4) * 88 / 63, borderRadius: 4, borderWidth: 1, borderStyle: 'dashed', borderColor: c.edge, alignItems: 'center', justifyContent: 'center', gap: 4, padding: 4 }}>
                    <Ionicons name={!r ? 'hourglass-outline' : r.skip || r.none ? 'remove-outline' : 'help'} size={20} color={c.mute} />
                    <T mute size={11} style={{ textAlign: 'center' }}>{label}</T>
                  </View>}
              </View>
              {card ? <>
                <T size={11.5} w="semi" numberOfLines={1}>{`${card.num}${jp ? ' · JP' : ''}`}</T>
                <T size={11} mute numberOfLines={1}>{warn ? 'Tap to check' : `${versionTag(d.cat, card)} · ${card.mine ? 'yours' : d.money(priceOf(card))}`}</T>
              </> : null}
            </Pressable>
          );
        })}
      </View>
    </Panel>
  );
}

// Fix one pocket: every version of the number(s) read, or type a number
function FixPocket({ x, byNum, lang, onLang, onPick, onSkip }) {
  const d = useData(), c = useTheme();
  const [typed, setTyped] = useState('');
  const look = findCodes(typed.toUpperCase().replace(/\s+/g, ''), byNum)[0] || '';
  const nums = look ? [look] : (x.nums || []);
  const list = nums.flatMap(k => byNum.get(k) || []).sort((a, b) => (priceOf(b) ?? -1) - (priceOf(a) ?? -1)).slice(0, 30);
  return (
    <View style={{ gap: 10 }}>
      <T mute size={13}>{x.unseen ? 'This pocket wasn’t in the photo. Type the number if there’s a card in it.' : x.none ? 'Nothing was read here. Type the number if there’s a card in this pocket.'
        : x.byName ? 'Found by the name on the card. Pick the version in the pocket, or type the number.' : !x.sure ? 'Only the number could be read, so check it’s right: pick the version in the pocket, or type the number.'
        : 'Pick the version in the pocket (alt arts share the number), or type the number.'}</T>
      <Choice label="This card is" value={lang} onChange={onLang} options={LANGS} />
      <TextInput value={typed} onChangeText={setTyped} autoCapitalize="characters" autoCorrect={false} placeholder="Card number, e.g. OP13-120" placeholderTextColor={c.mute} keyboardAppearance="dark"
        style={{ height: 46, borderRadius: 10, backgroundColor: c.soft, paddingHorizontal: 14, color: c.ink, fontFamily: F.bold, fontSize: 16, outlineStyle: 'none' }} />
      {list.map(v => (
        <Pressable key={v.k} onPress={() => onPick(v.k)} accessibilityRole="button" style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 4, opacity: pressed ? 0.6 : 1 })}>
          <CardArt k={v.k} photo={d.photoOf(v.k)} num={v.num} width={40} />
          <View style={{ flex: 1 }}>
            <T w="semi" size={14} numberOfLines={1}>{clean(v.n)}</T>
            <T mute size={12}>{`${v.num} · ${versionTag(d.cat, v)}`}</T>
          </View>
          <T w="bold" size={14}>{v.mine ? '' : d.money(priceOf(v))}</T>
          {x.k === v.k ? <Ionicons name="checkmark-circle" size={20} color={c.accent} /> : null}
        </Pressable>
      ))}
      {typed && !look ? <T mute size={12.5}>No card with that number yet.</T> : null}
      <Button ghost icon="remove-circle-outline" onPress={onSkip}>Leave this pocket out</Button>
    </View>
  );
}

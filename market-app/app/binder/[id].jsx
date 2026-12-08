// One binder (26 Nov 2026): swipe through pages of pockets. Arrange mode: tap a card, then tap another pocket to swap.
// Customise: name, cover colour, page layout (2x2 / 3x3 / 4x3), where cards come from, order, prices on/off.
import React, { useMemo, useRef, useState } from 'react';
import { Image, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { clean, useData } from '../../src/data';
import { useTheme } from '../../src/theme';
import { Button, CardArt, Choice, Field, MenuItem, Panel, SearchBar, Select, Sheet, T } from '../../src/ui';
import { IconBtn, Screen } from '../../src/screen';
import { useWide } from '../../src/layout';
import { useKeys } from '../../src/keys';
import { toast } from '../../src/toast';
import { startedSets } from '../../src/sets';
import { GRIDS, THEMES, binderPockets, binderStats, hiddenOf, slotsWithout, themeOf, useBinders } from '../../src/binders';
import { METALS, materialTile } from '../../src/leather';
import { BinderMenu } from '../../src/bindermenu';
import { OwnedArt } from '../../src/slab';
import { BinderPage, Material, MiddleRings, PAGE, SideRings, Sleeve, Stitch } from '../../src/binderart';
import { haptic } from '../../src/haptic';
import { useBinderDrag } from '../../src/binderdrag';
import { binderScanOn } from '../../src/soon';

export default function BinderScreen() {
  const { id, edit } = useLocalSearchParams();
  const d = useData(), c = useTheme(), wide = useWide(), { width, height } = useWindowDimensions();
  const bs = useBinders();
  const b = bs.binders.find(x => x.id === id);
  const [arrange, setArrange] = useState(false);
  const [sel, setSel] = useState(null);           // pocket index picked up in arrange mode
  const [custom, setCustom] = useState(edit === '1');
  const [adding, setAdding] = useState(false);
  const [page, setPage] = useState(0);
  const [menu, setMenu] = useState(false);       // binder options
  const [pmenu, setPmenu] = useState(null);      // pocket index whose long-press menu is open
  const scroller = useRef(null);
  const [availW, setAvailW] = useState(0);

  const pockets = useMemo(() => (b ? binderPockets(d, b, { stack: b.stack === true }) : []), [b, d.owned, d.cat]);
  const st = binderStats(pockets);
  const [cols, rows] = GRIDS[b?.grid] || GRIDS['3x3'];
  const per = cols * rows;
  const showPrices = b?.showPrices !== false;
  // Drawn like an open binder: the cover's colour round the edge (frame), punched holes on the binding side,
  // rings through them. Phone: one page at a time, rings on the left. Computer: a two-page spread, rings in the middle.
  const spread = wide;
  const gap = 5, pad = 10, frame = spread ? 20 : 13, holeCol = 18, ringCol = spread ? 30 : 0, border = 2;
  const priceH = showPrices ? 17 : 0, sleeveX = 10, sleeveY = 12;        // sleeve padding + borders around the card
  const room = Math.max(280, availW || Math.min(width, 1100) - (wide ? 64 : 36));
  const pageFixed = holeCol + pad * 2 + gap * (cols - 1) + border;       // one page, everything but the pockets
  const byWidth = spread ? (room - frame * 2 - ringCol - pageFixed * 2) / (cols * 2) : (room - frame * 2 - pageFixed) / cols;
  // keep a whole page in view on a computer: size pockets by the window's height too
  const byHeight = ((height - 250) - frame * 2 - pad * 2 - 14 - gap * (rows - 1)) / rows;
  const pocketW = Math.floor(Math.min(byWidth, spread ? ((byHeight - sleeveY - priceH) * 63) / 88 + sleeveX : 9999));
  const pageW = cols * pocketW + pageFixed;
  const sheetW = spread ? pageW * 2 + ringCol + frame * 2 : pageW + frame * 2;
  const kind = b?.source?.kind || 'pick';
  const canArrange = kind !== 'set';
  const pageCount = Math.max(1, Math.ceil((pockets.length + (arrange ? 1 : 0)) / per));
  const step = spread ? 2 : 1, sheets = Math.ceil(pageCount / step);
  const goPage = p => { const q = Math.max(0, Math.min(sheets - 1, Math.floor(p / step))); setPage(q * step); scroller.current?.scrollTo({ x: q * sheetW, animated: true }); };
  useKeys([
    { keys: ['arrowright'], label: 'Next page', run: () => goPage(page + step) },
    { keys: ['arrowleft'], label: 'Previous page', run: () => goPage(page - step) },
    { keys: ['e'], label: 'Arrange on / off', when: () => canArrange, run: () => { setArrange(a => !a); setSel(null); } },
    { keys: ['delete'], label: 'Take the picked card out (Undo)', when: () => arrange && sel != null, run: () => removePocket(sel) },
    { keys: ['.'], label: 'Binder options', run: () => setMenu(true) },
  ]);

  const drag = useBinderDrag({ enabled: arrange && canArrange, areaId: 'binder-area', hasCard: i => !!pockets[i],
    onDrop: (a, z) => moveCard(a, z), onEdge: dir => goPage(page + dir * step) });

  if (!b) return <Screen><T mute>{bs.ready ? 'This binder isn’t here any more.' : 'Loading…'}</T></Screen>;

  const save = async next => { try { await bs.save(next); } catch (e) { toast(e.message || String(e)); } };
  const update = async patch => { try { await bs.update(b.id, patch); } catch (e) { toast(e.message || String(e)); } };
  // the pockets' keys in order; extra rows stacked into a pocket go after, so they stay in the binder (and stack again)
  const stacked = () => pockets.flatMap(p => (p && p.keys ? p.keys.slice(1) : []));
  // the pockets as saved slots: a spread copy (one pocket each) stands for its card, and only its first pocket is kept,
  // since the copies are laid out again right after it
  const toSlots = arr => { const seen = new Set(); return arr.flatMap(k => { if (k == null) return [null]; const r = k.replace(/#\d+$/, ''); if (seen.has(r)) return []; seen.add(r); return [r]; }); };
  const keysNow = () => toSlots([...pockets.map(p => (p ? p.key : null)), ...stacked()]);
  // drag and drop: onto an empty pocket it just moves there; onto a card it goes in that spot and the rest shift along
  function moveCard(a, z) {
    const arr = pockets.map(p => (p ? p.key : null)), extra = stacked();
    while (arr.length <= Math.max(a, z)) arr.push(null);
    const k = arr[a]; if (!k) return;
    if (arr[z] == null) { arr[z] = k; arr[a] = null; } else { arr.splice(a, 1); arr.splice(z, 0, k); }
    setSel(null); haptic();
    const was = { slots: b.slots || [], sort: b.sort };
    update(cur => ({ slots: [...toSlots(arr), ...extra, ...hiddenOf(cur)], sort: kind === 'pick' ? cur.sort : 'custom' }));
    toast('Moved', { action: { label: 'Undo', onPress: () => update(was) } });
  }
  const tapPocket = i => {
    if (drag.wasDrag()) return;
    const p = pockets[i];
    if (!arrange) {
      if (p) openPocket(p);
      return;
    }
    if (sel == null) { if (p) setSel(i); return; }
    if (sel === i) { setSel(null); return; }
    const arr = pockets.map(p => (p ? p.key : null)), extra = stacked();
    while (arr.length <= Math.max(i, sel)) arr.push(null);
    [arr[i], arr[sel]] = [arr[sel], arr[i]];
    setSel(null);
    const was = { slots: b.slots || [], sort: b.sort };
    update(cur => ({ slots: [...toSlots(arr), ...extra, ...hiddenOf(cur)], sort: kind === 'pick' ? cur.sort : 'custom' }));
    toast(p ? 'Swapped' : 'Moved', { action: { label: 'Undo', onPress: () => update(was) } });
  };
  // Take one card out of the binder (never out of the collection), with Undo
  function removePocket(i) {
    const p = pockets[i]; if (!p) return;
    const before = b.slots || [];
    setSel(null); haptic('warn');
    update(cur => (p.keys || [p.copyOf || p.key]).reduce((x, k) => ({ ...x, slots: slotsWithout(x, k) }), cur));
    toast(`Took out ${p.copies > 1 ? `all ${p.copies} of ` : ''}${p.own ? clean(p.own.name) : p.num}. Still in your collection.`, { action: { label: 'Undo', onPress: () => update({ slots: before }) } });
  }
  const openPocket = p => {
    if (p.own && p.rows && p.rows.length > 1 && p.card) router.push({ pathname: '/card/[k]', params: { k: p.card.k } });   // a stack: the card page shows every copy
    else if (p.own) router.push({ pathname: '/item/[id]', params: { id: p.own.id } });
    else if (p.card) router.push({ pathname: '/card/[k]', params: { k: p.card.k } });
  };
  const addOwned = o => {
    const k = 'o:' + o.id, base = keysNow(), was = { slots: b.slots || [], sort: b.sort };
    update(cur => {
      const hid = hiddenOf(cur).filter(x => x !== 'x:' + k);            // adding a removed card brings it back
      const from = kind === 'pick' ? (cur.slots || []).filter(x => x !== 'x:' + k) : [...base, ...hid];
      return from.includes(k) ? { slots: from } : { slots: kind === 'pick' ? [...from, k] : [...base, k, ...hid], sort: kind === 'pick' ? cur.sort : 'custom' };
    });
    toast(`Added ${clean(o.name)}`, { action: { label: 'Undo', onPress: () => update(was) } });
  };

  const theme = themeOf(b.color);

  return (
    <Screen max={900}>
      {/* header */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, zIndex: 5 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <T w="semi" size={24} numberOfLines={1}>{b.name}</T>
          <T mute size={13}>{kind === 'set' ? `${st.have} of ${st.total} · ${d.aud(st.value)}${st.missingCost ? ` · ${d.aud(st.missingCost)} to finish` : ''}` : `${st.total} ${st.total === 1 ? 'card' : 'cards'} · ${d.aud(st.value)}`}</T>
        </View>
        {kind === 'pick' || b.sort === 'custom' || kind === 'group' ? <IconBtn icon="add" label="Add cards" onPress={() => setAdding(true)} /> : null}
        {canArrange ? <IconBtn icon="swap-horizontal" label={arrange ? 'Done arranging' : 'Arrange'} keys="e" on={arrange} onPress={() => { setArrange(a => !a); setSel(null); }} /> : null}
        <IconBtn icon="ellipsis-horizontal" label="Binder options" keys="." onPress={() => setMenu(true)} />
      </View>
      {arrange ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10 }}>
        <T size={13} mute style={{ flex: 1 }}>{drag.from != null ? 'Drop it on a pocket. Hold it at the edge to turn the page.' : sel == null ? 'Drag a card to where it should go, or tap one card then another to swap. Tap − to take one out.' : 'Now tap another pocket to swap.'}</T>
        <Button onPress={() => { setArrange(false); setSel(null); }}>Done</Button>
      </View> : null}

      {/* the open binder */}
      <View onLayout={e => setAvailW(e.nativeEvent.layout.width)} style={{ alignSelf: 'stretch', height: 0 }} />
      <ScrollView ref={scroller} nativeID="binder-area" scrollEnabled={drag.from == null} horizontal pagingEnabled showsHorizontalScrollIndicator={false} style={{ marginTop: 16, width: sheetW, alignSelf: 'center', flexGrow: 0 }}
        onMomentumScrollEnd={e => setPage(Math.round(e.nativeEvent.contentOffset.x / sheetW) * step)}
        onScroll={e => { const p = Math.round(e.nativeEvent.contentOffset.x / sheetW) * step; if (p !== page) setPage(p); }} scrollEventThrottle={64}>
        {Array.from({ length: sheets }, (_, si) => {
          const sides = spread ? [si * 2, si * 2 + 1] : [si];
          return (
            <View key={si} style={{ width: sheetW, padding: frame, borderRadius: 10, backgroundColor: theme.base, flexDirection: 'row', gap: ringCol }}>
              {/* the inside of the leather cover, stitched round the edge */}
              <Material theme={theme} radius={10} />
              <Stitch theme={theme} inset={spread ? 8 : 5} radius={7} />
              {/* a darker band where it folds to the spine */}
              {spread ? <View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, left: frame + pageW, width: ringCol, backgroundColor: 'rgba(0,0,0,0.42)', borderLeftWidth: 1, borderLeftColor: 'rgba(0,0,0,0.5)', borderRightWidth: 1, borderRightColor: 'rgba(0,0,0,0.5)' }} />
                : <View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, left: 0, width: frame + 2, borderTopLeftRadius: 10, borderBottomLeftRadius: 10, backgroundColor: 'rgba(0,0,0,0.42)' }} />}
              {sides.map((p, side) => (
                <BinderPage key={p} holes={spread ? (side === 0 ? 'right' : 'left') : 'left'} num={p < pageCount ? p + 1 : null} pad={pad}>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap, width: cols * pocketW + gap * (cols - 1) }}>
                    {Array.from({ length: per }, (__, j) => p * per + j).map(i => {
                      const pk = p < pageCount ? pockets[i] : null;
                      const picked = arrange && (sel === i || (drag.from != null && drag.over === i && drag.from !== i));
                      return (
                        <Pressable key={i} nativeID={'pk-' + i} onPress={() => tapPocket(i)} style={drag.from === i ? { opacity: 0.3 } : null} onLongPress={pk && !arrange ? () => { haptic(); setPmenu(i); } : undefined} delayLongPress={380} dataSet={{ nozoom: '' }}
                          disabled={p >= pageCount} accessibilityRole="button" accessibilityLabel={pk ? `${pk.num} ${pk.have ? '' : 'missing'}` : 'Empty pocket'}>
                          <Sleeve width={pocketW} picked={picked} dim={!pk}>
                            {pk ? <>
                              <View style={{ opacity: pk.have ? 1 : 0.28 }}>
                                {pk.own
                                  ? <OwnedArt o={pk.own} d={d} card={pk.card} k={pk.card?.k || pk.own.card} photo={d.ownPhoto(pk.own)} num={pk.num} width={pocketW - sleeveX} qty={Number(pk.own.qty) || 1} />
                                  : <CardArt k={pk.card?.k} num={pk.num} width={pocketW - sleeveX} qty={0} />}
                              </View>
                              {!pk.have ? <View pointerEvents="none" style={{ position: 'absolute', top: 10, left: 8, paddingHorizontal: 5, paddingVertical: 1, borderRadius: 3, backgroundColor: 'rgba(11,12,12,0.85)' }}>
                                <T size={11} mono mute>{pk.num}</T></View> : null}
                            </> : <View style={{ width: pocketW - sleeveX, aspectRatio: 63 / 88 }} />}
                            {showPrices ? <T size={11} mono={!!pk} mute={!pk || !pk.have} numberOfLines={1} style={{ textAlign: 'center', marginTop: 3, height: 14 }}>{pk ? (pk.price ? d.aud(pk.price) : '–') : ' '}</T> : null}
                            {arrange && pk ? <Pressable onPress={() => removePocket(i)} hitSlop={6} accessibilityRole="button" accessibilityLabel={`Take ${pk.num} out of the binder`}
                              style={{ position: 'absolute', top: 6, left: 4, width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: c.down, borderWidth: 2, borderColor: PAGE }}>
                              <Ionicons name="remove" size={15} color="#fff" />
                            </Pressable> : null}
                          </Sleeve>
                        </Pressable>
                      );
                    })}
                  </View>
                </BinderPage>
              ))}
              {spread ? <MiddleRings left={frame + pageW - 12} width={ringCol + 24} metal={theme.metal} /> : <SideRings left={0} metal={theme.metal} />}
            </View>
          );
        })}
      </ScrollView>

      {/* page controls */}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 14, marginTop: 12 }}>
        <Pressable onPress={() => goPage(page - step)} disabled={page === 0} hitSlop={10} accessibilityLabel="Previous page"><Ionicons name="chevron-back" size={22} color={page === 0 ? c.raise : c.ink} /></Pressable>
        <T w="medium" size={13} style={{ minWidth: 120, textAlign: 'center' }}>{spread && pageCount > 1 ? `Pages ${page + 1}–${Math.min(page + 2, pageCount)} of ${pageCount}` : `Page ${page + 1} of ${pageCount}`}</T>
        <Pressable onPress={() => goPage(page + step)} disabled={page + step > pageCount - 1} hitSlop={10} accessibilityLabel="Next page"><Ionicons name="chevron-forward" size={22} color={page + step > pageCount - 1 ? c.raise : c.ink} /></Pressable>
      </View>
      {!pockets.length ? <Panel style={{ marginTop: 14 }}>
        <T w="semi">This binder is empty</T>
        <T mute size={13.5}>Add cards from your collection, or open Customise to fill it from a group or a whole set.</T>
        <Button icon="add" onPress={() => setAdding(true)}>Add cards</Button>
        {binderScanOn() ? <Button ghost icon="camera-outline" onPress={() => router.push({ pathname: '/binderscan', params: { binder: b.id } })}>Scan a binder page</Button> : null}
      </Panel> : null}

      <CustomiseSheet open={custom} onClose={() => setCustom(false)} b={b} update={update} />
      {menu ? <BinderMenu b={b} inside onClose={() => setMenu(false)} onCustomise={() => setCustom(true)} onAdd={() => setAdding(true)}
        onArrange={() => { setArrange(true); setSel(null); }} /> : null}
      {pmenu != null && pockets[pmenu] ? <PocketMenu p={pockets[pmenu]} onClose={() => setPmenu(null)} onOpen={() => openPocket(pockets[pmenu])}
        onMove={canArrange ? () => { setArrange(true); setSel(pmenu); } : null} onRemove={() => removePocket(pmenu)} /> : null}
      <AddSheet open={adding} onClose={() => setAdding(false)} inBinder={new Set(pockets.filter(Boolean).flatMap(p => p.keys || [p.key]))} onAdd={addOwned} />
    </Screen>
  );
}

function PocketMenu({ p, onClose, onOpen, onMove, onRemove }) {
  const go = f => () => { onClose(); f(); };
  return (
    <Sheet open onClose={onClose} title={p.own ? clean(p.own.name) : `${p.num} · not in your collection`}>
      <MenuItem icon={p.own ? 'create-outline' : 'pricetags-outline'} label={p.own ? 'Open item' : 'Card prices'} onPress={go(onOpen)} />
      {onMove ? <MenuItem icon="move-outline" label="Move" sub="Then tap the pocket it should go in" onPress={go(onMove)} /> : null}
      <MenuItem icon="remove-circle-outline" label="Remove from binder" sub="Your collection isn’t changed" danger onPress={go(onRemove)} />
    </Sheet>
  );
}

function CustomiseSheet({ open, onClose, b, update }) {
  const d = useData(), c = useTheme();
  const [name, setName] = useState(b.name);
  const groups = [...new Set((d.owned || []).filter(o => o.status !== 'sold').map(o => o.group || 'Other'))];
  const started = startedSets(d).map(s => s.id);
  const setOpts = (d.cat?.sets || []).filter(s => s.kind === 'booster' || s.kind === 'extra' || s.kind === 'starter' || s.kind === 'premium')
    .sort((x, y) => Number(started.includes(y.id)) - Number(started.includes(x.id)) || String(y.date || '').localeCompare(String(x.date || '')))
    .map(s => [s.id, `${s.code ? s.code + ' · ' : ''}${s.name}`]);
  const src = b.source || { kind: 'pick' };
  const set = patch => update(patch);
  return (
    <Sheet open={open} onClose={() => { if (name.trim() && name !== b.name) set({ name: name.trim() }); onClose(); }} title="Customise binder">
      <View style={{ gap: 14 }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          <Field label="Name" value={name} onChangeText={setName} onBlur={() => name.trim() && set({ name: name.trim() })} returnKeyType="done" />
        </View>
        <View style={{ gap: 6 }}>
          <T size={12.5} mute>Cover</T>
          <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
            {THEMES.map(t => {
              const on = themeOf(b.color).id === t.id, tile = materialTile(t), m = METALS[t.metal];
              return (
                <Pressable key={t.id} onPress={() => set({ color: t.id })} accessibilityRole="button" accessibilityLabel={`${t.label} cover`} accessibilityState={{ selected: on }} style={{ alignItems: 'center', gap: 4, width: 56 }}>
                  <View style={{ width: 44, height: 56, borderRadius: 4, borderTopLeftRadius: 2, borderBottomLeftRadius: 2, overflow: 'hidden', backgroundColor: t.base,
                    borderWidth: 2, borderColor: on ? c.ink : 'transparent' }}>
                    {tile ? <Image source={{ uri: tile }} resizeMode="repeat" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} /> : null}
                    <View style={{ position: 'absolute', top: 0, bottom: 0, left: 0, width: 7, backgroundColor: 'rgba(0,0,0,0.4)' }} />
                    <View style={{ position: 'absolute', top: 4, bottom: 4, left: 10, right: 4, borderRadius: 2, borderWidth: 1, borderStyle: 'dashed', borderColor: t.thread, opacity: 0.7 }} />
                    <View style={{ position: 'absolute', top: 14, left: 14, right: 8, height: 6, borderRadius: 1, backgroundColor: t.foil, opacity: 0.8 }} />
                    <View style={{ position: 'absolute', right: 0, top: 0, width: 8, height: 8, backgroundColor: m[1], borderTopRightRadius: 3 }} />
                  </View>
                  <T size={11} mute={!on} w={on ? 'semi' : undefined} numberOfLines={1}>{t.label}</T>
                </Pressable>
              );
            })}
          </View>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          <Choice label="Pockets per page" value={b.grid} onChange={v => set({ grid: v })} options={[['2x2', '4 (big)'], ['3x3', '9 (classic)'], ['4x3', '12']]} />
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          <Choice label="Cards come from" value={src.kind} onChange={v => set(cur => { const s0 = cur.source || {}; return { source: v === 'group' ? { kind: 'group', group: s0.group || groups[0] || 'Other' } : v === 'set' ? { kind: 'set', set: s0.set || setOpts[0]?.[0], master: false } : { kind: 'pick' }, sort: v === 'pick' || cur.sort === 'custom' || (v === 'set' && cur.sort === 'added') ? 'number' : cur.sort }; })}
            options={[['pick', 'Cards I pick'], ['group', 'A collection group'], ['set', 'A whole set']]} />
        </View>
        {src.kind === 'group' ? <Select label="Group" value={src.group} onChange={v => set({ source: { kind: 'group', group: v } })} options={groups.map(g => [g, g])} /> : null}
        {src.kind === 'set' ? <>
          <Select label="Set" value={src.set} onChange={v => set(cur => ({ source: { ...cur.source, set: v } }))} options={setOpts} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            <Choice label="Pockets for" value={!!src.master} onChange={v => set(cur => ({ source: { ...cur.source, master: v } }))} options={[[false, 'Each card number'], [true, 'Every version (master set)']]} />
          </View>
          <T mute size={12.5}>Cards you don’t own show faded, with their price, so you can see what’s missing.</T>
        </> : null}
        {src.kind !== 'pick' ? <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          <Choice label="Order" value={b.sort} onChange={v => set({ sort: v })} options={[['number', 'Card number'], ['price', 'Price'], ...(src.kind === 'group' ? [['added', 'Recently added'], ['custom', 'My arrangement']] : [])]} />
        </View> : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          <Choice label="Prices under cards" value={b.showPrices !== false} onChange={v => set({ showPrices: v })} options={[[true, 'Show'], [false, 'Hide']]} />
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          <Choice label="Copies of a card" value={b.stack === true} onChange={v => set({ stack: v })} options={[[false, 'One pocket each'], [true, 'Stack in one pocket']]} />
        </View>
        {hiddenOf(b).length ? <Button ghost icon="refresh" onPress={() => { const was = b.slots || [], n = hiddenOf(b).length; set(cur => ({ slots: (cur.slots || []).filter(k => !(typeof k === 'string' && k.startsWith('x:'))) })); toast(`Brought back ${n} ${n === 1 ? 'card' : 'cards'}`, { action: { label: 'Undo', onPress: () => set({ slots: was }) } }); }}>
          {`Bring back ${hiddenOf(b).length} removed ${hiddenOf(b).length === 1 ? 'card' : 'cards'}`}</Button> : null}
        <T mute size={12}>To delete or copy this binder, use ⋯ next to its name.</T>
      </View>
    </Sheet>
  );
}

function AddSheet({ open, onClose, inBinder, onAdd }) {
  const d = useData(), c = useTheme();
  const [q, setQ] = useState('');
  const s = q.trim().toLowerCase();
  const list = (d.owned || []).filter(o => o.status !== 'sold' && !inBinder.has('o:' + o.id) && (!s || `${o.name} ${o.num || ''} ${o.group || ''}`.toLowerCase().includes(s))).slice(0, 60);
  return (
    <Sheet open={open} onClose={onClose} title="Add from your collection">
      <View style={{ gap: 10 }}>
        <SearchBar value={q} onChangeText={setQ} placeholder="Search your collection" />
        {!list.length ? <T mute size={13.5}>{d.session ? 'Everything that matches is already in this binder.' : 'Sign in and add cards to your collection first.'}</T> : null}
        {list.map(o => (
          <Pressable key={o.id} onPress={() => onAdd(o)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52 }}>
            <OwnedArt o={o} d={d} card={o.card ? d.card(o.card) : null} k={o.card} photo={d.ownPhoto(o)} num={o.num} width={30} />
            <View style={{ flex: 1 }}><T size={14} numberOfLines={1}>{clean(o.name)}</T><T mute size={12}>{[o.num, o.group || 'Other', `×${o.qty || 1}`].filter(Boolean).join(' · ')}</T></View>
            <Ionicons name="add-circle" size={24} color={c.accent} />
          </Pressable>
        ))}
      </View>
    </Sheet>
  );
}

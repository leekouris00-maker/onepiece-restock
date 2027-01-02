// One binder (26 Nov 2026): swipe through pages of pockets. Arrange mode: tap a card, then tap another pocket to swap.
// Customise: name, cover colour, page layout (2x2 / 3x3 / 4x3), where cards come from, order, prices on/off.
import { Unfold } from '../../src/fx';
import { dollars } from '../../src/desk';
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Image, Platform, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { clean, loadJSON, track, useData } from '../../src/data';
import { useTheme } from '../../src/theme';
import { Button, CardArt, Choice, Field, Loading, MenuItem, Panel, SearchBar, Select, Sheet, T } from '../../src/ui';
import { IconBtn, Screen } from '../../src/screen';
import { useWide } from '../../src/layout';
import { useKeys } from '../../src/keys';
import { toast } from '../../src/toast';
import { startedSets } from '../../src/sets';
import { GRIDS, PRO_GRIDS, badgeOf, binderPockets, binderStats, coverSub, hiddenOf, lookOf, pageTitles, pagesDrop, pagesInsert, pagesMove, slotsWithout, tagKey, tagsOf, useBinders } from '../../src/binders';
import { BinderStudio, COVER_SUB_MAX } from '../../src/binderstudio';
import { ProNote, ProTag, goPro, lockedFor } from '../../src/buy';
import { openBuy, usePlan } from '../../src/earn';
import { printMissing, saveOrShare, spreadPicture } from '../../src/binderexport';
import { BinderMenu } from '../../src/bindermenu';
import { OwnedArt } from '../../src/slab';
import { BinderPage, Material, MiddleRings, PAGE, SLEEVE_TOP, SLEEVE_X, SideRings, Sleeve, Stitch } from '../../src/binderart';
import { haptic } from '../../src/haptic';
import { useBinderDrag } from '../../src/binderdrag';
import { createBinderFx, motionOn } from '../../src/binderfx';
import { PocketCard } from '../../src/pocketcard';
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
  const st = binderStats(pockets, d);
  const plan = usePlan(d.session), locked = lockedFor(plan);       // locked = a free account while Pro is on
  const [pages, setPages] = useState(false);      // Pages and dividers sheet
  const [tagging, setTagging] = useState(null);   // pocket whose trade / sale ribbon is being set
  const [busyPic, setBusyPic] = useState(false);
  const deals = useMissingDeals(!!b && b.source?.kind === 'set' && st.missingKeys.length > 0, st.missingKeys);
  const [cols, rows] = GRIDS[b?.grid] || GRIDS['3x3'];
  const per = cols * rows;
  const showPrices = b?.showPrices !== false;
  // Drawn like an open binder: the cover's colour round the edge (frame), punched holes on the binding side,
  // rings through them. Phone: one page at a time, rings on the left. Computer: a two-page spread, rings in the middle.
  // 15 Dec 2026: the two-page spread from 900px up (tablets too); under that, one page edge to edge
  const spread = width > 900, bleed = !spread && !wide;
  // 16 Dec 2026: the rendered binder. A phone's single page keeps a strip of the cover on its binding side for the ring plate
  const gap = spread ? 6 : 4, pad = bleed ? 7 : 10, frame = spread ? 22 : bleed ? 11 : 14, holeCol = 18, ringCol = spread ? 34 : 0, border = 0, spineW = spread ? 0 : 18;
  const priceH = showPrices ? 19 : 0, sleeveX = SLEEVE_X, sleeveY = SLEEVE_TOP + 3;        // sleeve padding + borders around the card
  const room = bleed ? width : Math.max(280, availW || Math.min(width, 1100) - (wide ? 64 : 36));
  const pageFixed = holeCol + pad * 2 + gap * (cols - 1) + border;       // one page, everything but the pockets
  const byWidth = spread ? (room - frame * 2 - ringCol - pageFixed * 2) / (cols * 2) : (room - frame * 2 - spineW - pageFixed) / cols;
  // keep a whole page in view on a computer: size pockets by the window's height too
  // room taken above the binder by the portfolio strip, the set bar and the deals line
  const above = (!locked && st.have ? 76 : 0) + (b?.source?.kind === 'set' ? 34 : 0) + (deals.length ? 50 : 0);
  const byHeight = ((height - 250 - above) - frame * 2 - pad * 2 - 14 - gap * (rows - 1)) / rows;
  const pocketW = Math.floor(Math.min(byWidth, spread || width > 600 ? Math.max(70, ((byHeight - sleeveY - priceH) * 63) / 88 + sleeveX) : 9999));
  const pageW = cols * pocketW + pageFixed;
  const sheetW = spread ? pageW * 2 + ringCol + frame * 2 : pageW + frame * 2 + spineW;
  const unit = pocketW / 0.715;                 // screen pixels per unit of the binder model (ring and plate sizes)
  const pocketH = SLEEVE_TOP + ((pocketW - SLEEVE_X) * 88) / 63 + 3 + (showPrices ? 19 : 0);
  const kind = b?.source?.kind || 'pick';
  const canArrange = kind !== 'set';
  const pageCount = Math.max(1, Math.ceil((pockets.length + (arrange ? 1 : 0)) / per));
  const step = spread ? 2 : 1, sheets = Math.ceil(pageCount / step);
  const goPage = p => { const q = Math.max(0, Math.min(sheets - 1, Math.floor(p / step))); if (q * step !== page) haptic(); setPage(q * step); scroller.current?.scrollTo({ x: q * sheetW, animated: true }); };
  // keep your place when the window is resized or the layout switches between one page and a spread
  useEffect(() => { const q = Math.max(0, Math.min(sheets - 1, Math.floor(page / step))); if (q * step !== page) setPage(q * step); scroller.current?.scrollTo({ x: q * sheetW, animated: false }); }, [sheetW, step]);
  useKeys([
    { keys: ['arrowright'], label: 'Next page', run: () => goPage(page + step) },
    { keys: ['arrowleft'], label: 'Previous page', run: () => goPage(page - step) },
    { keys: ['e'], label: 'Arrange on / off', when: () => canArrange, run: () => { setArrange(a => !a); setSel(null); } },
    { keys: ['delete'], label: 'Take the picked card out (Undo)', when: () => arrange && sel != null, run: () => removePocket(sel) },
    { keys: ['.'], label: 'Binder options', run: () => setMenu(true) },
  ]);

  // cards sliding out of one pocket and into another (src/binderfx.js on the web; the app's own pockets do it in PocketCard)
  const [fx] = useState(() => createBinderFx('binder-area'));
  const [landed, setLanded] = useState({ n: 0, is: () => false });
  const rootOf = x => (x ? x.replace(/#\d+$/, '') : x);
  const moving = (...keys) => {
    const roots = new Set(keys.map(rootOf)), is = k => roots.has(rootOf(k));
    if (Platform.OS === 'web') fx.capture(is); else setLanded(l => ({ n: l.n + 1, is }));
  };
  useLayoutEffect(() => { fx.play(); }, [pockets]);
  useEffect(() => {
    if (Platform.OS !== 'web') return undefined;
    const stop = e => { if (e.type !== 'scroll' || !(e.target && e.target.id === 'binder-area')) fx.settle(); };
    window.addEventListener('scroll', stop, true); window.addEventListener('resize', stop);
    return () => { window.removeEventListener('scroll', stop, true); window.removeEventListener('resize', stop); fx.finish(); };
  }, []);
  const drag = useBinderDrag({ enabled: arrange && canArrange, areaId: 'binder-area', fx, hasCard: i => !!pockets[i],
    onDrop: (a, z) => moveCard(a, z), onEdge: dir => goPage(page + dir * step) });

  if (!b) return <Screen>{bs.ready ? <T mute>This binder isn’t here any more.</T> : <Loading rows={5} art />}</Screen>;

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
    if (!arr[a]) return;
    // copies of one card move together: whichever copy was picked up, it's the card (its first pocket) that moves
    if (rootOf(arr[a]) === rootOf(arr[z])) return;
    a = arr.findIndex(x => rootOf(x) === rootOf(arr[a]));
    const k = arr[a];
    if (arr[z] == null) { arr[z] = k; arr[a] = null; } else { arr.splice(a, 1); arr.splice(z, 0, k); }
    setSel(null); if (!motionOn()) haptic();          // otherwise it's felt as the card seats
    const was = { slots: b.slots || [], sort: b.sort };
    moving(k);
    update(cur => ({ slots: [...toSlots(arr), ...extra, ...hiddenOf(cur)], sort: kind === 'pick' ? cur.sort : 'custom' }));
    toast(pockets[a] && pockets[a].copies > 1 ? `Moved all ${pockets[a].copies} copies` : 'Moved', { action: { label: 'Undo', onPress: () => { moving(k); update(was); } } });
  }
  const tapPocket = i => {
    if (drag.wasDrag()) return;
    const p = pockets[i];
    if (!arrange) {
      if (p) openPocket(p);
      return;
    }
    if (sel == null) { if (p) { setSel(i); haptic(); } return; }
    if (sel === i) { setSel(null); return; }
    const arr = pockets.map(p => (p ? p.key : null)), extra = stacked();
    while (arr.length <= Math.max(i, sel)) arr.push(null);
    const pair = [arr[sel], arr[i]].filter(Boolean);
    [arr[i], arr[sel]] = [arr[sel], arr[i]];
    setSel(null);
    const was = { slots: b.slots || [], sort: b.sort };
    moving(...pair);
    update(cur => ({ slots: [...toSlots(arr), ...extra, ...hiddenOf(cur)], sort: kind === 'pick' ? cur.sort : 'custom' }));
    toast(p ? 'Swapped' : 'Moved', { action: { label: 'Undo', onPress: () => { moving(...pair); update(was); } } });
  };
  // Take one card out of the binder (never out of the collection), with Undo
  function removePocket(i) {
    const p = pockets[i]; if (!p) return;
    const before = b.slots || [];
    setSel(null); haptic('warn');
    moving(p.key);
    update(cur => (p.keys || [p.copyOf || p.key]).reduce((x, k) => ({ ...x, slots: slotsWithout(x, k) }), cur));
    toast(`Took out ${p.copies > 1 ? `all ${p.copies} of ` : ''}${p.own ? clean(p.own.name) : p.num}. Still in your collection.`, { action: { label: 'Undo', onPress: () => { moving(p.key); update({ slots: before }); } } });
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

  const theme = lookOf(b);            // the binder's whole look: material, metal, stitching, page backing, sleeves (src/binderstyle.js)
  const titles = pageTitles(b), tags = tagsOf(b);
  // what the cards on one page are worth (Pro)
  const pageValue = p => pockets.slice(p * per, p * per + per).reduce((s, x) => s + (x && x.have ? (x.price || 0) * (Number(x.own?.qty) || 1) : 0), 0);
  // a trade / sale ribbon on one pocket (Pro); t = null takes it off
  const setTag = (p, t) => {
    const k = tagKey(p), was = { source: b.source };
    update(cur => { const all = { ...tagsOf(cur) }; if (t) all[k] = t; else delete all[k]; return { source: { ...cur.source, tags: all } }; });
    toast(t ? (t.tag === 'trade' ? 'Marked for trade' : t.tag === 'hold' ? 'Marked as hold' : 'Marked for sale') : 'Ribbon taken off', { action: { label: 'Undo', onPress: () => update(was) } });
  };
  // move / add / take out whole pages: works on the saved arrangement, so a group binder switches to "My arrangement"
  const pageOp = (op, ...args) => {
    const r = op(pockets.map(p => (p ? p.key : null)), per, titles, ...args);
    if (!r) { toast('Only an empty page can be taken out'); return; }
    const was = { slots: b.slots || [], sort: b.sort, source: b.source }, extra = stacked();
    update(cur => ({ slots: [...toSlots(r.keys), ...extra, ...hiddenOf(cur)], sort: kind === 'pick' ? cur.sort : 'custom', source: { ...cur.source, pages: r.titles } }));
    toast('Pages changed', { action: { label: 'Undo', onPress: () => update(was) } });
  };
  // a picture of the page(s) on screen
  const picture = async () => {
    if (busyPic) return; setBusyPic(true);
    toast('Drawing the picture…');
    try {
      const sides = (spread ? [page, page + 1] : [page]).filter(p => p < pageCount);
      const { blob, skipped } = await spreadPicture({ d, cols, rows, theme, name: b.name, showPrices,
        badges: pk => badgeOf(tags[tagKey(pk)]),
        pages: sides.map(p => ({ num: p + 1, title: titles[p], valueN: pageValue(p), value: showPrices && pageValue(p) ? d.aud(pageValue(p)) : '',
          pockets: Array.from({ length: per }, (_, j) => pockets[p * per + j] || null) })) });
      const how = await saveOrShare(blob, `${b.name.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'binder'} page ${sides.map(x => x + 1).join('-')}.png`);
      if (how !== 'cancelled') track('share');
      if (how !== 'cancelled') toast(skipped ? `Picture ${how}. ${skipped} card ${skipped === 1 ? 'picture' : 'pictures'} couldn't be copied in, so ${skipped === 1 ? 'it shows' : 'they show'} as the card number.` : `Picture ${how}`);
    } catch (e) { toast('Couldn’t make the picture: ' + (e.message || String(e))); }
    finally { setBusyPic(false); }
  };
  const printSheet = () => {
    const miss = pockets.filter(p => p && !p.have && p.card).map(p => ({ k: p.card.k, num: p.num, n: clean(p.card.n || ''), price: p.price }));
    if (!printMissing(d, miss, b.name)) toast('Allow pop-ups for onemate.au to print');
  };

  return (
    <Screen max={spread ? 1240 : 900}>
      {/* header */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, zIndex: 5 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <T w="semi" size={24} numberOfLines={1}>{b.name}</T>
          <T mute size={13}>{kind === 'set' ? `Set binder · ${d.aud(st.value)} in it` : `${st.total} ${st.total === 1 ? 'card' : 'cards'} · ${d.aud(st.value)}`}</T>
        </View>
        {kind === 'pick' || b.sort === 'custom' || kind === 'group' ? <IconBtn icon="add" label="Add cards" onPress={() => setAdding(true)} /> : null}
        {canArrange ? <IconBtn icon="swap-horizontal" label={arrange ? 'Done arranging' : 'Arrange'} keys="e" on={arrange} onPress={() => { setArrange(a => !a); setSel(null); }} /> : null}
        <IconBtn icon="ellipsis-horizontal" label="Binder options" keys="." onPress={() => setMenu(true)} />
      </View>
      <Portfolio st={st} d={d} locked={locked} kind={kind}
        pages={(spread ? [page, page + 1] : [page]).filter(x => x < pageCount).map(x => [x + 1, pageValue(x)])} />
      {kind === 'set' && st.total ? <SetProgress st={st} d={d} /> : null}
      {deals.length ? (locked
        ? <ProNote style={{ marginTop: 10 }}>{`${deals.length} ${deals.length === 1 ? 'card missing from this binder is' : 'cards missing from this binder are'} under market in the eBay deals feed right now`}</ProNote>
        : <DealStrip deals={deals} d={d} />) : null}
      {arrange ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10 }}>
        <T size={13} mute style={{ flex: 1, minHeight: width < 600 ? 56 : 0 }}>{drag.from != null ? 'Drop it on a pocket. Hold it at the edge to turn the page.' : sel == null ? (Platform.OS === 'web' ? 'Drag a card to where it should go, or tap one card then another to swap. Tap − to take one out.' : 'Tap one card, then another pocket, to swap them. Tap − to take one out.') : 'Now tap another pocket to swap.'}</T>
        <Button onPress={() => { setArrange(false); setSel(null); }}>Done</Button>
      </View> : null}

      {/* the open binder */}
      <View onLayout={e => setAvailW(e.nativeEvent.layout.width)} style={{ alignSelf: 'stretch', height: 0 }} />
      <View style={{ alignSelf: 'center', width: sheetW, ...(bleed ? { marginHorizontal: -18 } : null) }}>
      <ScrollView ref={scroller} nativeID="binder-area" scrollEnabled={drag.from == null} horizontal pagingEnabled showsHorizontalScrollIndicator={false} style={{ marginTop: 16, width: sheetW, alignSelf: 'center', flexGrow: 0 }}
        onMomentumScrollEnd={e => { const p = Math.round(e.nativeEvent.contentOffset.x / sheetW) * step; if (p !== page) haptic(); setPage(p); }}
        onScroll={e => { const p = Math.round(e.nativeEvent.contentOffset.x / sheetW) * step; if (p !== page) setPage(p); }} scrollEventThrottle={64}>
        {Array.from({ length: sheets }, (_, si) => {
          const sides = spread ? [si * 2, si * 2 + 1] : [si];
          const near = Math.abs(si - Math.floor(page / step)) <= 1;       // only the pages beside the open one are filled in
          return (
            <View key={si} style={{ width: sheetW, padding: frame, paddingLeft: frame + spineW, borderRadius: bleed ? 0 : 12, backgroundColor: theme.base, flexDirection: 'row', gap: ringCol, overflow: 'hidden' }}>
              {/* the inside of the leather cover, stitched round the edge */}
              <Material theme={theme} radius={bleed ? 0 : 12} />
              <Stitch theme={theme} inset={spread ? 7 : 4} radius={7} />
              {/* a darker band where it folds to the spine */}
              {spread ? <View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, left: frame + pageW - 3, width: ringCol + 6, backgroundColor: 'rgba(0,0,0,0.5)', borderLeftWidth: 1, borderLeftColor: 'rgba(0,0,0,0.5)', borderRightWidth: 1, borderRightColor: 'rgba(0,0,0,0.5)' }} />
                : <View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, left: 0, width: frame + spineW, borderTopLeftRadius: bleed ? 0 : 12, borderBottomLeftRadius: bleed ? 0 : 12, backgroundColor: 'rgba(0,0,0,0.4)' }} />}
              {sides.map((p, side) => (
                <BinderPage key={p} holes={spread ? (side === 0 ? 'right' : 'left') : 'left'} num={p < pageCount ? p + 1 : null} pad={pad} backing={theme.backing}
                  title={p < pageCount ? titles[p] : null} value={p < pageCount && showPrices && !locked && pageValue(p) ? d.aud(pageValue(p)) : null}>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap, width: cols * pocketW + gap * (cols - 1) }}>
                    {Array.from({ length: per }, (__, j) => p * per + j).map(i => {
                      if (!near) return <View key={i} style={{ width: pocketW, height: pocketH }} />;
                      const pk = p < pageCount ? pockets[i] : null;
                      const hovering = drag.from != null && drag.over === i && drag.from !== i;
                      const picked = arrange && (sel === i || (hovering && !pk));       // onto an empty pocket: it moves there
                      const insert = arrange && hovering && pk ? (drag.from < i ? 'after' : 'before') : null;      // onto a card: it goes in here, the rest shift along
                      return (
                        <Pressable key={i} nativeID={'pk-' + i} onPress={() => tapPocket(i)} onLongPress={pk && !arrange ? () => { haptic(); setPmenu(i); } : undefined} delayLongPress={380} dataSet={{ nozoom: '' }}
                          disabled={p >= pageCount} accessibilityRole="button" accessibilityLabel={pk ? `${pk.num} ${pk.have ? '' : 'missing'}` : 'Empty pocket'}>
                          <Sleeve width={pocketW} picked={picked} dim={!pk || !pk.have} sheen={!!pk && pk.have} empty={!pk} v={i} insert={insert} kind={theme.sleeve} light={theme.backing.light} slab={pk?.own?.cond} badge={pk && !locked ? badgeOf(tags[tagKey(pk)]) : null}>
                            {pk ? <>
                              {/* a card you don't have yet (set binders): its outline in grey, with its number and today's price in the pocket */}
                              <PocketCard id={pk.key} up={arrange && sel === i} gone={drag.from === i} land={landed.is(pk.key) ? landed.n : 0} height={((pocketW - sleeveX) * 88) / 63}>
                              <View style={pk.have ? null : Platform.OS === 'web' ? { opacity: 0.5, filter: 'grayscale(1) brightness(0.5) contrast(0.85)' } : { opacity: 0.2 }}>
                                {pk.own
                                  ? <OwnedArt o={pk.own} d={d} card={pk.card} k={pk.card?.k || pk.own.card} photo={d.ownPhoto(pk.own)} num={pk.num} width={pocketW - sleeveX} qty={Number(pk.own.qty) || 1} />
                                  : <CardArt k={pk.card?.k} num={pk.num} width={pocketW - sleeveX} qty={0} />}
                              </View>
                              </PocketCard>
                              {!pk.have ? <View pointerEvents="none" style={{ position: 'absolute', left: 5, right: 5, top: 6, aspectRatio: 63 / 88, alignItems: 'center', justifyContent: 'center', gap: 3 }}>
                                <T size={pocketW < 84 ? 11 : 12} mono style={{ color: '#d8d5cc', textShadowColor: 'rgba(0,0,0,0.9)', textShadowRadius: 4, textShadowOffset: { width: 0, height: 1 } }}>{pk.num}</T>
                                {pk.price ? <View style={{ paddingHorizontal: 5, paddingVertical: 1, borderRadius: 3, backgroundColor: 'rgba(8,8,7,0.82)', borderWidth: 1, borderColor: 'rgba(226,178,63,0.35)' }}>
                                  <T size={11} mono w="medium" numberOfLines={1} style={{ color: c.brandHi }}>{d.aud(pk.price)}</T></View> : null}
                              </View> : null}
                            </> : <View style={{ width: pocketW - sleeveX, aspectRatio: 63 / 88 }} />}
                            {showPrices ? <T size={11} mono={!!pk} mute={!pk || !pk.have} numberOfLines={1} style={[{ textAlign: 'center', marginTop: 5, height: 14, fontVariant: ['tabular-nums'] }, theme.backing.light ? { color: '#2a2014' } : null]}>{pk ? (!pk.have ? ' ' : pk.price ? `${d.aud(pk.price)}${pk.est ? ' raw' : ''}` : '–') : ' '}</T> : null}
                            {arrange && pk && drag.from !== i ? <Pressable dataSet={{ bwith: '' }} onPress={() => removePocket(i)} hitSlop={6} accessibilityRole="button" accessibilityLabel={`Take ${pk.num} out of the binder`}
                              style={{ position: 'absolute', top: 6, left: 4, width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: c.down, borderWidth: 2, borderColor: theme.backing.color || PAGE }}>
                              <Ionicons name="remove" size={15} color="#fff" />
                            </Pressable> : null}
                          </Sleeve>
                        </Pressable>
                      );
                    })}
                  </View>
                </BinderPage>
              ))}
              {/* the crease: both pages fall away into the spine */}
              {spread && Platform.OS === 'web' ? <View pointerEvents="none" style={{ position: 'absolute', top: frame, bottom: frame, left: frame + pageW - 30, width: ringCol + 60,
                backgroundImage: 'linear-gradient(to right, rgba(0,0,0,0), rgba(0,0,0,0.16) 30%, rgba(0,0,0,0.38) 50%, rgba(0,0,0,0.16) 70%, rgba(0,0,0,0))' }} /> : null}
              {spread ? <MiddleRings left={frame + pageW} width={ringCol} metal={theme.metal} u={unit} /> : <SideRings left={frame + spineW + holeCol / 2 - 0.2 * unit} metal={theme.metal} u={unit} />}
            </View>
          );
        })}
      </ScrollView>
      {/* held at the edge with a card: the page is about to turn */}
      {drag.edgeDir && (drag.edgeDir < 0 ? page > 0 : page + step < pageCount) ? <View pointerEvents="none" style={{ position: 'absolute', overflow: 'hidden', top: 22, [drag.edgeDir < 0 ? 'left' : 'right']: 0, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999,
        backgroundColor: 'rgba(10,12,15,0.88)', borderWidth: 1, borderColor: 'rgba(245,210,122,0.7)', ...(Platform.OS === 'web' ? { boxShadow: '0 0 14px rgba(245,210,122,0.45)' } : null) }}>
        {Platform.OS === 'web' ? <View key={page} style={{ position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: 'rgba(245,210,122,0.22)', animationKeyframes: { from: { width: '0%' }, to: { width: '100%' } }, animationDuration: '550ms', animationTimingFunction: 'linear', animationFillMode: 'forwards' }} /> : null}
        <T size={12} w="semi" style={{ color: '#f5d27a' }}>{drag.edgeDir < 0 ? '‹ Previous page' : 'Next page ›'}</T>
      </View> : null}
      </View>

      {/* page controls */}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, marginTop: 12 }}>
        <FlipBtn dir={-1} off={page === 0} onPress={() => goPage(page - step)} />
        <View style={{ minWidth: 132, alignItems: 'center' }}>
          <T w="medium" size={13}>{spread && pageCount > 1 ? `Pages ${page + 1}–${Math.min(page + 2, pageCount)} of ${pageCount}` : `Page ${page + 1} of ${pageCount}`}</T>
          {sheets > 1 && sheets <= 14 ? <View style={{ flexDirection: 'row', gap: 4, marginTop: 5 }}>
            {Array.from({ length: sheets }, (_, i) => <Pressable key={i} onPress={() => goPage(i * step)} hitSlop={{ top: 14, bottom: 14, left: 2, right: 2 }} accessibilityRole="button" accessibilityLabel={`Go to page ${i * step + 1}`}
              style={{ width: i === Math.floor(page / step) ? 14 : 6, height: 4, borderRadius: 2, backgroundColor: i === Math.floor(page / step) ? c.brand : c.strong }} />)}
          </View> : null}
        </View>
        <FlipBtn dir={1} off={page + step > pageCount - 1} onPress={() => goPage(page + step)} />
      </View>
      {!pockets.length ? <Panel style={{ marginTop: 14 }}>
        <T w="semi">This binder is empty</T>
        <T mute size={13.5}>Add cards from your collection, or open Customise to fill it from a group or a whole set.</T>
        <Button icon="add" onPress={() => setAdding(true)}>Add cards</Button>
        {binderScanOn() ? <Button ghost icon="camera-outline" onPress={() => router.push({ pathname: '/binderscan', params: { binder: b.id } })}>Scan a binder page</Button> : null}
      </Panel> : null}

      <CustomiseSheet open={custom} onClose={() => setCustom(false)} b={b} update={update} pockets={pockets} pageCount={pageCount} />
      {menu ? <BinderMenu b={b} inside onClose={() => setMenu(false)} onCustomise={() => setCustom(true)} onAdd={() => setAdding(true)}
        onArrange={() => { setArrange(true); setSel(null); }} extra={[
          { icon: 'albums-outline', label: 'Pages and dividers', sub: kind === 'set' ? 'Name pages' : 'Name pages, move whole pages, add a blank page', pro: locked, run: () => (locked ? goPro('binderpages') : setPages(true)) },
          ...(Platform.OS === 'web' ? [{ icon: 'image-outline', label: spread ? 'Picture of these pages' : 'Picture of this page', sub: 'A clean PNG with prices, for trade groups and Discord', pro: locked, run: () => (locked ? goPro('binderpic') : picture()) }] : []),
          ...(Platform.OS === 'web' && kind === 'set' && st.missingKeys.length ? [{ icon: 'print-outline', label: 'Print the missing cards', sub: 'Real card size (63 × 88 mm) to slip into empty pockets', pro: locked, run: () => (locked ? goPro('binderprint') : printSheet()) }] : []),
        ]} /> : null}
      {pmenu != null && pockets[pmenu] ? <PocketMenu p={pockets[pmenu]} onClose={() => setPmenu(null)} onOpen={() => openPocket(pockets[pmenu])}
        onMove={canArrange ? () => { setArrange(true); setSel(pmenu); } : null} onRemove={() => removePocket(pmenu)}
        tag={tags[tagKey(pockets[pmenu])]} locked={locked} onTag={pockets[pmenu].own ? () => (locked ? goPro('bindertags') : setTagging(pockets[pmenu])) : null} /> : null}
      {tagging ? <TagSheet p={tagging} cur={tags[tagKey(tagging)]} d={d} onClose={() => setTagging(null)} onSave={t => setTag(tagging, t)} /> : null}
      {pages ? <PagesSheet onClose={() => setPages(false)} count={pageCount} titles={titles} canMove={canArrange} pageValue={showPrices ? pageValue : null} d={d}
        onTitle={(i, v) => update(cur => { const t = { ...pageTitles(cur) }; if (v) t[i] = v; else delete t[i]; return { source: { ...cur.source, pages: t } }; })}
        onMove={(a, z) => pageOp(pagesMove, a, z)} onInsert={i => pageOp(pagesInsert, i)} onDrop={i => pageOp(pagesDrop, i)} /> : null}
      <AddSheet open={adding} onClose={() => setAdding(false)} inBinder={new Set(pockets.filter(Boolean).flatMap(p => p.keys || [p.key]))} onAdd={addOwned} />
    </Screen>
  );
}

function PocketMenu({ p, onClose, onOpen, onMove, onRemove, onTag, tag, locked }) {
  const go = f => () => { onClose(); f(); };
  return (
    <Sheet open onClose={onClose} title={p.own ? clean(p.own.name) : `${p.num} · not in your collection`}>
      <MenuItem icon={p.own ? 'create-outline' : 'pricetags-outline'} label={p.own ? 'Open item' : 'Card prices'} onPress={go(onOpen)} />
      {onTag ? <MenuItem icon="pricetag-outline" label={tag ? 'Change trade / sale ribbon' : 'For trade or sale'} sub="A ribbon on the sleeve, also in binder pictures" right={locked ? <ProTag /> : null} onPress={go(onTag)} /> : null}
      {onMove ? <MenuItem icon="move-outline" label="Move" sub="Then tap the pocket it should go in" onPress={go(onMove)} /> : null}
      <MenuItem icon="remove-circle-outline" label="Remove from binder" sub="Your collection isn’t changed" danger onPress={go(onRemove)} />
    </Sheet>
  );
}

// a binder's look survives a change of where its cards come from (page names and ribbons belong to the old cards)
const keepLook = s0 => { const o = {}; if (s0 && s0.style) o.style = s0.style; if (s0 && s0.sub) o.sub = s0.sub; return o; };
// The everyday settings (the studio's Basics tab). The look itself (cover, metal, pages, sleeves) is in src/binderstudio.jsx.
function CustomiseSheet({ open, onClose, b, update, pockets, pageCount }) {
  const d = useData();
  const [name, setName] = useState(b.name), [sub, setSub] = useState(coverSub(b));
  const saveSub = () => { const v = sub.trim().slice(0, COVER_SUB_MAX); if (v !== coverSub(b)) set(cur => { const s0 = { ...(cur.source || {}) }; if (v) s0.sub = v; else delete s0.sub; return { source: s0 }; }); };
  const groups = [...new Set((d.owned || []).filter(o => o.status !== 'sold').map(o => o.group || 'Other'))];
  const started = startedSets(d).map(s => s.id);
  const setOpts = (d.cat?.sets || []).filter(s => s.kind === 'booster' || s.kind === 'extra' || s.kind === 'starter' || s.kind === 'premium')
    .sort((x, y) => Number(started.includes(y.id)) - Number(started.includes(x.id)) || String(y.date || '').localeCompare(String(x.date || '')))
    .map(s => [s.id, `${s.code ? s.code + ' · ' : ''}${s.name}`]);
  const src = b.source || { kind: 'pick' };
  const set = patch => update(patch);
  const plan = usePlan(d.session), locked = lockedFor(plan);
  return (
    <BinderStudio open={open} onClose={() => { if (name.trim() && name !== b.name) set({ name: name.trim() }); saveSub(); onClose(); }} b={b} update={update} pockets={pockets} pageCount={pageCount} d={d} locked={locked} basics={
      <View style={{ gap: 14 }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          <Field label="Name" value={name} onChangeText={setName} onBlur={() => name.trim() && set({ name: name.trim() })} returnKeyType="done" />
          <Field label="Line under the name (optional)" value={sub} onChangeText={setSub} onBlur={saveSub} maxLength={COVER_SUB_MAX} placeholder="OP-13 Master, Trade only…" returnKeyType="done" />
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          <Choice label="Pockets per page" value={b.grid} onChange={v => (locked && PRO_GRIDS.includes(v) && v !== b.grid ? goPro('bindergrid') : set({ grid: v }))}
            options={[['2x2', locked ? '4 (slabs) · Pro' : '4 (big, slabs)'], ['3x3', '9 (classic)'], ['4x3', locked ? '12 (playsets) · Pro' : '12 (playsets)']]} />
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          <Choice label="Cards come from" value={src.kind} onChange={v => set(cur => { const s0 = cur.source || {}; return { source: { ...keepLook(s0), ...(v === 'group' ? { kind: 'group', group: s0.group || groups[0] || 'Other' } : v === 'set' ? { kind: 'set', set: s0.set || setOpts[0]?.[0], master: false } : { kind: 'pick' }) }, sort: v === 'pick' || cur.sort === 'custom' || (v === 'set' && cur.sort === 'added') ? 'number' : cur.sort }; })}
            options={[['pick', 'Cards I pick'], ['group', 'A collection group'], ['set', 'A whole set']]} />
        </View>
        {src.kind === 'group' ? <Select label="Group" value={src.group} onChange={v => set(cur => ({ source: { ...keepLook(cur.source), kind: 'group', group: v } }))} options={groups.map(g => [g, g])} /> : null}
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
      </View>} />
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

// Under the binder's name: what you paid against what it's worth, and this week's move (Pro)
// Turn the page: a round button either side of the page count
function FlipBtn({ dir, off, onPress }) {
  const c = useTheme();
  return (
    <Pressable onPress={onPress} disabled={off} hitSlop={8} accessibilityRole="button" accessibilityLabel={dir < 0 ? 'Previous page' : 'Next page'}
      style={({ pressed }) => ({ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: off ? c.line : c.edge,
        backgroundColor: pressed ? c.raise : c.panel, opacity: off ? 0.45 : 1 })}>
      <Ionicons name={dir < 0 ? 'chevron-back' : 'chevron-forward'} size={20} color={off ? c.off : c.ink} />
    </Pressable>
  );
}

// The portfolio strip under the binder's name (Pro, 15 Dec 2026): what it's worth, gain or loss on what was paid, and
// what the page(s) in front of you are worth. Free accounts see one line saying what Pro adds here.
function Portfolio({ st, d, locked, pages, kind }) {
  const c = useTheme();
  if (!st.have) return null;
  if (locked) return st.paidCount || st.mover ? <Pressable onPress={() => goPro('binderstats')} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 }}>
    <ProTag /><T mute size={12.5}>Gain on what you paid, this week’s move and page totals</T></Pressable> : null;
  const sign = n => (n > 0 ? '+' : n < 0 ? '−' : '');
  const col = n => (n > 0 ? c.up : n < 0 ? c.down : c.ink);
  const cell = (label, value, sub, color, first) => (
    <View key={label} style={{ flex: 1, minWidth: 0, paddingHorizontal: 12, gap: 2, borderLeftWidth: first ? 0 : 1, borderLeftColor: c.hair }}>
      <T mute size={11} w="medium" numberOfLines={1} style={{ letterSpacing: 0.4 }}>{label.toUpperCase()}</T>
      <T w="bold" size={17} numberOfLines={1} style={{ color: color || c.ink, fontVariant: ['tabular-nums'] }}>{value}</T>
      <T mute size={11} numberOfLines={1}>{sub}</T>
    </View>
  );
  const week = st.weekPct != null && Math.abs(st.week) >= 0.01 ? `${sign(st.week)}${d.aud(Math.abs(st.week))} this week` : null;
  const pv = pages.filter(([, v]) => v > 0);
  return (
    <View style={{ flexDirection: 'row', marginTop: 10, borderRadius: 8, backgroundColor: c.panel, borderWidth: 1, borderColor: c.hair, paddingVertical: 10 }}>
      {cell('Total value', d.aud(st.value), week || `${st.have} ${st.have === 1 ? 'card' : 'cards'}${kind === 'set' ? ' owned' : ''}`, null, true)}
      {st.paidCount
        ? cell('Gain / loss', `${sign(st.gain)}${d.aud(Math.abs(st.gain))}`, st.paid ? `${sign(st.gain)}${Math.abs(Math.round((st.gain / st.paid) * 100))}% vs paid` : 'vs what you paid', col(st.gain))
        : cell('Gain / loss', '–', 'add what you paid', c.mute)}
      {cell(pages.length > 1 ? 'These pages' : 'This page', pv.length ? pv.map(([, v]) => d.aud(v)).join(' · ') : '–', pages.length > 1 ? `pages ${pages.map(([n]) => n).join(' and ')}` : `page ${pages[0] ? pages[0][0] : 1}`)}
    </View>
  );
}

// Set binders: a slim bar of how much of the set is in the binder
function SetProgress({ st, d }) {
  const c = useTheme();
  const f = st.total ? st.have / st.total : 0, done = st.have >= st.total;
  return (
    <View style={{ marginTop: 10, gap: 5 }} accessibilityRole="progressbar" accessibilityLabel="Cards in this set" aria-valuemin={0} aria-valuemax={st.total} aria-valuenow={st.have}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
        <T size={12} w="medium">{done ? 'Set complete' : `${st.have} of ${st.total} · ${Math.floor(f * 100)}%`}</T>
        {!done && st.missingCost ? <T mute size={12} mono>{`${d.aud(st.missingCost)} to finish${st.unpriced ? ` · ${st.unpriced} not priced` : ''}`}</T> : null}
      </View>
      <View style={{ height: 4, borderRadius: 2, backgroundColor: c.soft, overflow: 'hidden' }}>
        <View style={{ width: `${Math.max(f ? 1.5 : 0, f * 100)}%`, height: 4, borderRadius: 2, backgroundColor: done ? c.up : c.brand }} />
      </View>
    </View>
  );
}

// eBay listings (the good-value feed) of the exact cards still missing from a set binder. English cards are matched by
// their exact catalogue key, never by card number alone, so an alt art listing never shows for the plain card.
function useMissingDeals(on, keys) {
  const [list, setList] = useState([]);
  const want = keys.join('|');
  useEffect(() => {
    if (!on) { setList([]); return undefined; }
    let alive = true;
    loadJSON('ebay_value.json', true).then(([j]) => {
      if (!alive || !j) return;
      const k = new Set(keys);
      const hits = (j.items || []).filter(x => x.card && k.has(x.card) && (!j.photo_checks || (x.pcheck && x.pcheck.v === 'match')) && !x.warn);
      // the cheapest listing of each card
      const best = new Map();
      for (const x of hits) if (!best.has(x.card) || x.total < best.get(x.card).total) best.set(x.card, x);
      setList([...best.values()].sort((a, b) => (b.ref - b.total) - (a.ref - a.total)));
    }, () => {});
    return () => { alive = false; };
  }, [on, want]);
  return list;
}

function DealStrip({ deals, d }) {
  const c = useTheme();
  const [open, setOpen] = useState(false);
  const save = deals.reduce((s, x) => s + Math.max(0, (x.ref || 0) - (x.total || 0)), 0);
  return (
    <View style={{ marginTop: 10, borderRadius: 8, backgroundColor: c.brandTint, borderWidth: 1, borderColor: 'rgba(226,178,63,0.28)' }}>
      {/* one slim line; tap it for the listings */}
      <Pressable onPress={() => setOpen(o => !o)} accessibilityRole="button" aria-expanded={open}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, minHeight: 40, paddingVertical: 6 }}>
        <Ionicons name="flash" size={14} color={c.brand} />
        <T size={13} style={{ flex: 1 }} numberOfLines={2}><T size={13} w="semi">{`${deals.length} missing ${deals.length === 1 ? 'card' : 'cards'}`}</T>
          {` under market in the eBay deals feed${save >= 1 ? ` · about ${dollars(save)} under` : ''}`}</T>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={c.mute} />
      </Pressable>
      <Unfold>{open ? <View style={{ gap: 8, paddingHorizontal: 12, paddingBottom: 12 }}>
        {deals.slice(0, 6).map(x => {
          const card = d.card(x.card);
          return (
            <Pressable key={x.id} onPress={() => openBuy(x.url, x.card)} accessibilityRole="link" style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, opacity: pressed ? 0.6 : 1 })}>
              <CardArt k={x.card} num={x.num} width={30} noZoom />
              <View style={{ flex: 1, minWidth: 0 }}>
                <T size={13} numberOfLines={1}>{clean(card?.n || x.title)}</T>
                <T mute size={11.5}>{`${x.num} · ${Math.round(x.pct)}% under · delivered${x.where ? ` from ${x.where}` : ''}`}</T>
              </View>
              <T w="bold" size={14} style={{ color: c.accent }}>{dollars(x.total)}</T>
            </Pressable>
          );
        })}
      </View> : null}</Unfold>
    </View>
  );
}

// For trade / For sale (with an asking price) / Hold, or take the ribbon off
function TagSheet({ p, cur, d, onClose, onSave }) {
  const [tag, setTag] = useState(cur?.tag || 'trade');
  const [ask, setAsk] = useState(cur?.ask ? String(cur.ask) : '');
  const n = Number(String(ask).replace(/[^0-9.]/g, ''));
  return (
    <Sheet open onClose={onClose} title={p.own ? clean(p.own.name) : p.num}>
      <View style={{ gap: 14 }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          <Choice label="Ribbon on the sleeve" value={tag} onChange={setTag} options={[['trade', 'For trade'], ['sale', 'For sale'], ['hold', 'Hold']]} />
        </View>
        {tag === 'sale' ? <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          <Field label="Asking price (A$, optional)" value={ask} onChangeText={setAsk} keyboardType="decimal-pad" placeholder={p.price ? String(Math.round(p.price)) : ''} />
        </View> : null}
        <Button onPress={() => { onSave({ tag, ...(tag === 'sale' && n > 0 ? { ask: n } : null) }); onClose(); }}>Save</Button>
        {cur ? <Button ghost onPress={() => { onSave(null); onClose(); }}>Take the ribbon off</Button> : null}
      </View>
    </Sheet>
  );
}

// Name pages (dividers like "Leaders", "For trade"), move whole pages, add or take out a blank page
function PagesSheet({ onClose, count, titles, canMove, pageValue, d, onTitle, onMove, onInsert, onDrop }) {
  const c = useTheme();
  const [draft, setDraft] = useState(() => ({ ...titles }));
  useEffect(() => { setDraft({ ...titles }); }, [JSON.stringify(titles)]);
  const commit = i => { const v = String(draft[i] || '').trim().slice(0, 40); if (v !== (titles[i] || '')) onTitle(i, v); };
  const btn = (icon, label, onPress, off) => (
    <Pressable onPress={onPress} disabled={off} hitSlop={6} accessibilityRole="button" accessibilityLabel={label}
      style={{ width: 34, height: 34, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: c.soft, opacity: off ? 0.35 : 1 }}>
      <Ionicons name={icon} size={17} color={c.ink} />
    </Pressable>
  );
  return (
    <Sheet open onClose={() => { Object.keys(draft).forEach(k => commit(Number(k))); onClose(); }} title="Pages and dividers">
      <View style={{ gap: 12 }}>
        <T mute size={12.5}>{canMove ? 'Name a page to start a section. Move whole pages up or down, or add a blank page before one, without moving cards one by one.' : 'Name a page to start a section. Set binders keep their card order, so pages can’t be moved here.'}</T>
        {Array.from({ length: count }, (_, i) => (
          <View key={i} style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Field label={pageValue && pageValue(i) ? `Page ${i + 1} · ${d.aud(pageValue(i))}` : `Page ${i + 1}`} value={draft[i] || ''} onChangeText={v => setDraft(x => ({ ...x, [i]: v }))} onBlur={() => commit(i)} placeholder="No divider" returnKeyType="done" style={{ flexBasis: 'auto', flexGrow: 0 }} />
            </View>
            {canMove ? <View style={{ flexDirection: 'row', gap: 6, paddingBottom: 6 }}>
              {btn('arrow-up', `Move page ${i + 1} up`, () => onMove(i, i - 1), i === 0)}
              {btn('arrow-down', `Move page ${i + 1} down`, () => onMove(i, i + 1), i === count - 1)}
              {btn('add', `Blank page before page ${i + 1}`, () => onInsert(i))}
              {btn('trash-outline', `Take out page ${i + 1} (only if empty)`, () => onDrop(i))}
            </View> : null}
          </View>
        ))}
      </View>
    </Sheet>
  );
}

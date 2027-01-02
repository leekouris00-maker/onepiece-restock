// Binder studio (15 Dec 2026): the Customise sheet as a small studio. A live preview stays in view (closed cover or
// open page, with the binder's own cards), and the controls sit in three tabs: Basics · Cover · Pages & sleeves.
// Every tap is saved straight away. Looks from the points shop can be tried on before they're unlocked: they show on
// the preview only, and a bar at the bottom offers "Unlock 2 items for 450 pts & apply" or "Back to free".
// Phone: preview on top, controls scroll under it. Computer: preview on the left, controls on the right.
import React, { useEffect, useMemo, useState } from 'react';
import { Image, Platform, Pressable, ScrollView, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme } from './theme';
import { useWide } from './layout';
import { Button, CardArt, Chip, Field, Sheet, T } from './ui';
import { toast } from './toast';
import { haptic } from './haptic';
import { BinderCover, BinderPage, Material, SideRings, Sleeve, Stitch, Tile, coverCardW } from './binderart';
import { BA } from './binderassets';
import { COVER_SUB_MAX, MATERIALS, PARTS, PART_NAME, coverPocket, lockedIn, lookOf, partChoice, partOf, stripLocked, styleOf, themeOf, withPart } from './binderstyle';
import { GRIDS, binderPockets, pageTitles, useBinders } from './binders';
import { useData } from './data';
import { SHOP, rarityOf, usePoints } from './points';
import { ProNote, goPro } from './buy';
import { pressed } from './a11y';

const TABS = [['basics', 'Basics'], ['cover', 'Cover'], ['pages', 'Pages & sleeves']];
const costOf = shop => (SHOP.find(x => x.id === shop) || {}).cost || 0;
const isFreeMaterial = id => themeOf(id).id === id;

// The binder as it would look with `style`: closed (the cover) or open (its first page). cards = the pockets to show
// (the binder's own, or sample cards when it's empty).
export function BinderPreview({ b, style, cards, d, mode, width }) {
  const draft = { ...b, source: { ...(b.source || {}), style } };
  const look = lookOf(draft, style);
  if (mode === 'closed') {
    const cw = Math.min(width, 230), cp = coverPocket(draft, cards);
    const p = cp.pocket;
    return (
      <View style={{ alignItems: 'center', paddingVertical: 6 }}>
        <BinderCover theme={look} name={b.name} width={cw}
          window={cp.none ? null : p ? <CardArt k={p.card?.k || p.own?.card} photo={p.own && d.ownPhoto ? d.ownPhoto(p.own) : null} num={p.num} width={coverCardW(cw)} noZoom />
            : <View style={{ width: coverCardW(cw), aspectRatio: 63 / 88 }} />} />
      </View>
    );
  }
  const [cols, rows] = GRIDS[b.grid] || GRIDS['3x3'];
  const frame = 10, pad = 6, gap = 3, holeCol = 18, spineW = 16;
  const pw = Math.max(26, Math.floor((Math.min(width, 330) - frame * 2 - spineW - holeCol - pad * 2 - gap * (cols - 1)) / cols)), unit = pw / 0.715;
  return (
    <View style={{ alignItems: 'center', paddingVertical: 6 }}>
      <View style={{ padding: frame, paddingLeft: frame + spineW, borderRadius: 8, backgroundColor: look.base }}>
        <Material theme={look} radius={8} />
        <Stitch theme={look} inset={4} radius={6} />
        <View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, left: 0, width: frame + spineW, borderTopLeftRadius: 8, borderBottomLeftRadius: 8, backgroundColor: 'rgba(0,0,0,0.42)' }} />
        <BinderPage holes="left" pad={pad} backing={look.backing} num={1} title={pageTitles(b)[0]}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap, width: cols * pw + gap * (cols - 1) }}>
            {Array.from({ length: cols * rows }, (_, i) => {
              const p = cards[i];
              return (
                <Sleeve key={i} width={pw} dim={!p} empty={!p} v={i} kind={look.sleeve} light={look.backing.light} slab={p?.own?.cond}>
                  {p ? <CardArt k={p.card?.k || p.own?.card} photo={p.own && d.ownPhoto ? d.ownPhoto(p.own) : null} num={p.num} width={pw - 10} noZoom qty={0} />
                    : <View style={{ width: pw - 10, aspectRatio: 63 / 88 }} />}
                </Sleeve>
              );
            })}
          </View>
        </BinderPage>
        <SideRings left={frame + spineW + holeCol / 2 - 0.172 * unit} metal={look.metal} u={unit} />
      </View>
    </View>
  );
}

// a small picture of one choice of one part (cover material, metal, stitching, page backing, sleeve, crest).
// b = the binder it's for (for "as the cover" metal and thread); on = ringed as the one in use.
export function PartArt({ part, ch, on, b, size = 58 }) {
  const c = useTheme();
  const box = { width: size, height: size, borderRadius: 10, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: on ? c.ink : 'transparent', backgroundColor: c.inset };
  const k = size / 58, fill = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 };
  const look = lookOf(b || { color: 'noir' }, {});
  if (part === 'material') {
    // the closed cover in this material, small
    return <View style={box}><Image source={BA['thumb_' + ch.id] || BA.thumb_noir} style={{ width: size * 0.82, height: size }} resizeMode="contain" /></View>;
  }
  if (part === 'metal') {
    // one ring on its plate
    const m = ch.id === 'match' ? look.metal : ch.id, w = size * 1.9;
    return <View style={[box, { backgroundColor: '#161716' }]}>
      <Image source={BA['pmid_' + m]} resizeMode="stretch" style={{ position: 'absolute', top: 0, bottom: 0, left: (size - 4 - w) / 2, width: w, height: size }} />
      <Image source={BA['ring_' + m]} resizeMode="stretch" style={{ width: w, height: w * 82 / 270 }} />
    </View>;
  }
  if (part === 'stitch') {
    // a corner of the cover with this thread
    const key = ch.id === 'none' ? null : ch.id === 'match' ? look.id : ch.id;
    return <View style={box}>
      <Material theme={look} sheen={false} scale={0.8} />
      {key && BA['stitch_' + key] ? <Image source={BA['stitch_' + key]} style={{ position: 'absolute', right: -size * 0.62, top: -size * 0.3, width: size * 4.4, height: size * 4.4 * 1.22 }} /> : null}
    </View>;
  }
  if (part === 'backing') return <View style={[box, { backgroundColor: ch.color }]}>
    <Tile k={'back_' + ch.id} units={0.9} />
    <View style={{ width: 22 * k, height: 30 * k, borderRadius: 2, backgroundColor: ch.light ? 'rgba(60,48,28,0.5)' : '#070807', borderWidth: 1, borderColor: ch.light ? 'rgba(0,0,0,0.3)' : 'rgba(255,255,255,0.12)' }} />
  </View>;
  if (part === 'sleeve') return <View style={[box, { backgroundColor: '#141514' }]}>
    <Sleeve width={Math.round(40 * k)} kind={ch.id} v={1}><View style={{ width: Math.round(40 * k) - 10, aspectRatio: 63 / 88, backgroundColor: '#2c4a66', borderRadius: 2 }} /></Sleeve>
  </View>;
  if (!ch.icon) return <View style={box}><Ionicons name="close" size={22 * k} color={c.faint} /></View>;
  return <View style={[box, { backgroundColor: '#1b1a1a' }]}><Material theme={{ id: 'noir', base: '#1c1b1b' }} sheen={false} scale={0.7} />
    <Image source={BA['crest_' + ch.id]} style={{ width: size * 0.74, height: size * 0.74, tintColor: '#e9c463' }} /></View>;
}
// a shop item for a binder look -> its part and choice ({ part: 'material', ch: {…} }), or null
export function partOfItem(x) {
  const part = x && x.slot && x.slot.startsWith('b_') ? x.slot.slice(2) : null;
  const ch = part ? partChoice(part, x.val) : null;
  return ch ? { part, ch } : null;
}

// one choice of one part: its picture, its name, and its price while it's locked
function Swatch({ part, ch, on, locked, cost, onPress, b }) {
  const c = useTheme();
  const rar = locked ? rarityOf({ cost }) : null;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" {...pressed(on)}
      accessibilityLabel={`${ch.label}${locked ? `, locked, ${cost} points, tap to try it on` : ''}`} style={{ width: 74, alignItems: 'center', gap: 4 }}>
      <View>
        <PartArt part={part} ch={ch} on={on} b={b} />
        {locked ? <View style={{ position: 'absolute', right: -4, top: -4, width: 18, height: 18, borderRadius: 9, backgroundColor: c.bg, borderWidth: 1, borderColor: rar.color, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="lock-closed" size={9} color={rar.color} /></View> : null}
      </View>
      <T size={11} numberOfLines={2} mute={!on} w={on ? 'medium' : undefined} style={{ textAlign: 'center' }}>{ch.label}</T>
      {locked ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}><Ionicons name="sparkles" size={9} color={rar.color} /><T size={11} style={{ color: rar.color }}>{cost.toLocaleString()}</T></View> : null}
    </Pressable>
  );
}

// basics = the binder's everyday settings (name, source, order…), made by the binder screen. pockets = what's in the
// binder now. pageCount = how many pages it has. locked = a free account while Pro is on (page names are a Pro perk).
export function BinderStudio({ open, onClose, b, update, pockets, pageCount, d, basics, locked }) {
  const c = useTheme(), wide = useWide(), pts = usePoints();
  const [tab, setTab] = useState('basics'), [mode, setMode] = useState('closed');
  const [draft, setDraft] = useState(() => styleOf(b));
  const [busy, setBusy] = useState(false);
  const [pw, setPw] = useState(280);
  useEffect(() => { if (open) { setDraft(styleOf(b)); setTab('basics'); setMode('closed'); } }, [open, b.id]);
  const shopOn = pts.mode === 'server' && pts.bindV >= 1;         // shop looks show once their database update has run
  const owned = pts.unlocks;
  const have = pockets.filter(p => p && p.have);
  // an empty binder is previewed with a few well-known cards, so the look has something to sit round
  const samples = useMemo(() => (have.length || !d.cat ? [] : d.cat.list.filter(x => x.t === 'card' && x.m && x.num).sort((p, q) => q.m - p.m).slice(0, 12).map(x => ({ key: 'k:' + x.k, card: x, num: x.num, have: true }))), [have.length, d.cat]);
  const cards = have.length ? pockets.slice(0, 12) : samples;
  const lockedParts = shopOn ? lockedIn(draft, owned) : [];
  const total = lockedParts.reduce((s, x) => s + costOf(x.shop), 0);

  const choose = (part, id) => {
    haptic();
    const free = part === 'material' && isFreeMaterial(id);
    const next = free ? withPart(b, draft, 'material', null) : withPart(b, draft, part, id);
    setDraft(next);
    if (part === 'material' || part === 'metal' || part === 'stitch' || part === 'crest') setMode('closed'); else setMode('open');
    const keep = stripLocked(next, owned);
    update(cur => ({ ...(free ? { color: id } : null), source: { ...(cur.source || {}), style: keep } }));
  };
  const revert = () => { setDraft(stripLocked(draft, owned)); toast('Back to the looks you own'); };
  const unlock = async () => {
    if (busy) return; setBusy(true);
    try {
      await pts.redeemMany(lockedParts.map(x => x.shop));
      await update(cur => ({ source: { ...(cur.source || {}), style: draft } }));
      haptic('success');
      toast(`−${total.toLocaleString()} pts · ${lockedParts.length === 1 ? lockedParts[0].label : `${lockedParts.length} binder looks`} unlocked and applied`);
    } catch (e) { toast(e.message || String(e)); } finally { setBusy(false); }
  };
  const setCover = v => { setMode('closed'); update(cur => { const s = { ...(cur.source || {}) }; if (v == null) delete s.coverCard; else s.coverCard = v; return { source: s }; }); };
  const cp = coverPocket(b, pockets);

  const partRow = part => (
    <View key={part} style={{ gap: 8 }}>
      <T size={13} mute>{PART_NAME[part]}</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 4, rowGap: 10 }}>
        {PARTS[part].filter(ch => !ch.shop || shopOn).map(ch => {
          const isLocked = !!ch.shop && !owned.has(ch.shop);
          return <Swatch key={ch.id} part={part} ch={ch} b={b} on={partOf(b, part, draft) === ch.id} locked={isLocked} cost={ch.shop ? costOf(ch.shop) : 0} onPress={() => choose(part, ch.id)} />;
        })}
      </View>
    </View>
  );

  const preview = (
    <View onLayout={e => setPw(e.nativeEvent.layout.width)} style={{ gap: 6 }}>
      <View style={{ height: wide ? 330 : 236, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: c.inset, overflow: 'hidden' }}>
        <View style={wide ? null : { transform: [{ scale: mode === 'closed' ? 0.78 : 0.62 }] }}>
          <BinderPreview b={b} style={draft} cards={cards} d={d} mode={mode} width={pw} />
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 6, justifyContent: 'center' }}>
        <Chip on={mode === 'closed'} onPress={() => setMode('closed')}>Closed cover</Chip>
        <Chip on={mode === 'open'} onPress={() => setMode('open')}>Open page</Chip>
      </View>
      {!have.length && samples.length ? <T mute size={11} style={{ textAlign: 'center' }}>Sample cards: this binder is empty</T> : null}
    </View>
  );
  const tabs = (
    <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }} accessibilityRole="tablist">
      {TABS.map(([v, l]) => <Chip key={v} on={tab === v} onPress={() => setTab(v)}>{l}</Chip>)}
    </View>
  );
  const titles = pageTitles(b);
  const controls = (
    <View style={{ gap: 16, paddingBottom: 8 }}>
      {tab === 'basics' ? basics : null}
      {tab === 'cover' ? <>
        {partRow('material')}
        {partRow('metal')}
        {partRow('stitch')}
        <View style={{ gap: 8 }}>
          <T size={13} mute>Cover window</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            <Chip on={!cp.none && !cp.picked} onPress={() => setCover(null)}>First card</Chip>
            <Chip on={cp.none} onPress={() => setCover('none')}>No window</Chip>
          </View>
          {have.length ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 2 }}>
            {have.slice(0, 40).map(p => {
              const on = cp.picked && cp.pocket && cp.pocket.key === p.key;
              return (
                <Pressable key={p.key} onPress={() => setCover(p.copyOf || p.key)} accessibilityRole="button" {...pressed(on)} accessibilityLabel={`Show ${p.num} on the cover`}
                  style={{ padding: 2, borderRadius: 6, borderWidth: 2, borderColor: on ? c.ink : 'transparent' }}>
                  <CardArt k={p.card?.k || p.own?.card} photo={p.own && d.ownPhoto ? d.ownPhoto(p.own) : null} num={p.num} width={44} noZoom qty={0} />
                </Pressable>
              );
            })}
          </ScrollView> : <T mute size={12}>Add cards to choose which one shows on the cover.</T>}
        </View>
        {partRow('crest')}
      </> : null}
      {tab === 'pages' ? <>
        {partRow('backing')}
        {partRow('sleeve')}
        <T mute size={12}>Graded cards keep their slab look and a tinted edge in any sleeve.</T>
        <View style={{ gap: 8 }}>
          <T size={13} mute>Page names</T>
          {locked ? <ProNote>Name pages (“Leaders”, “Alt arts”, “For trade”) with Pro</ProNote>
            : <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                {Array.from({ length: Math.min(Math.max(pageCount, 1), 12) }, (_, i) => (
                  <PageName key={b.id + ':' + i} i={i} value={titles[i] || ''} onSave={v => update(cur => { const t = { ...pageTitles(cur) }; if (v) t[i] = v; else delete t[i]; return { source: { ...(cur.source || {}), pages: t } }; })} />
                ))}
              </View>}
          {!locked && pageCount > 12 ? <T mute size={12}>More pages: ⋯ › Pages and dividers.</T> : null}
        </View>
      </> : null}
    </View>
  );
  const short = total > pts.pts;
  const bar = lockedParts.length ? (
    <View style={{ gap: 8 }}>
      <T size={12} mute numberOfLines={2}>{`Trying on: ${lockedParts.map(x => x.label).join(', ')}. Only you see it until it’s unlocked.`}</T>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button style={{ flex: 1 }} disabled={busy || short} onPress={unlock}>
          {short ? `${(total - pts.pts).toLocaleString()} more pts needed` : `Unlock ${lockedParts.length} ${lockedParts.length === 1 ? 'item' : 'items'} for ${total.toLocaleString()} pts & apply`}</Button>
        <Button ghost onPress={revert}>Back to free</Button>
      </View>
    </View>
  ) : undefined;

  return (
    <Sheet open={open} onClose={onClose} title="Customise binder" dock maxWidth={wide ? 940 : 560} header={wide ? tabs : <>{preview}{tabs}</>} footer={bar}>
      {wide ? <View style={{ flexDirection: 'row', gap: 24, alignItems: 'flex-start' }}>
        <View style={{ width: 320, ...(Platform.OS === 'web' ? { position: 'sticky', top: 0 } : null) }}>{preview}</View>
        <View style={{ flex: 1, minWidth: 0 }}>{controls}</View>
      </View> : controls}
    </Sheet>
  );
}

// The points shop's "try it on" for a binder look: your first binder (or a sample one) wearing it.
// Returns the binder it was tried on through onBinder, so the shop can offer to put it on for real.
const SAMPLE = { id: 'sample', name: 'My binder', color: 'noir', grid: '3x3', source: { kind: 'pick' }, slots: [] };
export function BinderTry({ item }) {
  const d = useData(), bs = useBinders();
  const [w, setW] = useState(280);
  const it = partOfItem(item);
  const b = bs.binders[0] || SAMPLE;
  const pockets = useMemo(() => (b.id === 'sample' ? [] : binderPockets(d, b, { stack: b.stack === true })), [b, d.owned, d.cat]);
  const have = pockets.filter(p => p && p.have);
  const samples = useMemo(() => (have.length || !d.cat ? [] : d.cat.list.filter(x => x.t === 'card' && x.m && x.num).sort((p, q) => q.m - p.m).slice(0, 12).map(x => ({ key: 'k:' + x.k, card: x, num: x.num, have: true }))), [have.length, d.cat]);
  if (!it) return null;
  const style = withPart(b, styleOf(b), it.part, it.ch.id);
  const open = it.part === 'backing' || it.part === 'sleeve';
  // a crest shows best on a cover with no window
  const shown = it.part === 'crest' ? { ...b, source: { ...(b.source || {}), coverCard: 'none' } } : b;
  return (
    <View onLayout={e => setW(e.nativeEvent.layout.width)} style={{ alignItems: 'center', gap: 4 }}>
      <BinderPreview b={shown} style={style} cards={have.length ? pockets.slice(0, 12) : samples} d={d} mode={open ? 'open' : 'closed'} width={Math.min(w, 300)} />
      <T mute size={12}>{bs.binders[0] ? `Try it on: “${b.name}” with ${it.ch.label}` : `How a binder looks with ${it.ch.label}`}</T>
    </View>
  );
}
// A binder look as a whole binder, for the shop's tiles (3 Jan 2027): your first binder (or a plain one) wearing it
export function BinderTile({ item, width }) {
  const d = useData(), bs = useBinders(), c = useTheme(), it = partOfItem(item), b = bs.binders[0] || SAMPLE;
  const pockets = useMemo(() => (b.id === 'sample' ? [] : binderPockets(d, b, { stack: b.stack === true })), [b, d.owned, d.cat]), have = pockets.filter(p => p && p.have);
  const samples = useMemo(() => (have.length || !d.cat ? [] : d.cat.list.filter(x => x.t === 'card' && x.m && x.num).sort((p, q) => q.m - p.m).slice(0, 12).map(x => ({ key: 'k:' + x.k, card: x, num: x.num, have: true }))), [have.length, d.cat]);
  if (!it) return null;
  const open = it.part === 'backing' || it.part === 'sleeve', shown = it.part === 'crest' ? { ...b, source: { ...(b.source || {}), coverCard: 'none' } } : b;
  return (
    <View style={{ width, height: Math.round(width * 1.28), borderRadius: 10, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: c.panel }}>
      <BinderPreview b={shown} style={withPart(b, styleOf(b), it.part, it.ch.id)} cards={have.length ? pockets.slice(0, 12) : samples} d={d} mode={open ? 'open' : 'closed'} width={open ? width - 12 : Math.round(width * 0.86)} />
    </View>
  );
}
// put an unlocked look on a binder (the first one if none is given); returns the binder, or null if there is none
export async function wearOnBinder(bs, item, binder) {
  const it = partOfItem(item), b = binder || bs.binders[0];
  if (!it || !b) return null;
  await bs.update(b.id, cur => ({ source: { ...(cur.source || {}), style: withPart(cur, styleOf(cur), it.part, it.ch.id) } }));
  return b;
}

function PageName({ i, value, onSave }) {
  const [v, setV] = useState(value);
  return <Field label={`Page ${i + 1}`} value={v} onChangeText={setV} maxLength={24} placeholder="Leaders, Alt arts…" returnKeyType="done"
    onBlur={() => { const t = v.trim(); if (t !== value) onSave(t); }} style={{ flexBasis: 150 }} />;
}

export { COVER_SUB_MAX, goPro };

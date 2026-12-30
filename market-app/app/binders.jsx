// Your binders (26 Nov 2026): Collection → Binders. Each binder shows as a cover with its first cards.
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useData, useTrack } from '../src/data';
import { useTheme } from '../src/theme';
import { Button, CardArt, Chip, Loading, Panel, T } from '../src/ui';
import { BinderCover, coverCardW } from '../src/binderart';
import { Screen } from '../src/screen';
import { useWide } from '../src/layout';
import { FREE_BINDERS, binderPockets, binderStats, coverPocket, lookOf, useBinders } from '../src/binders';
import { ProNote, goPro, lockedFor } from '../src/buy';
import { usePlan } from '../src/earn';
import { loadPosterFonts } from '../src/posterart';
import { toast } from '../src/toast';
import { haptic } from '../src/haptic';
import { BinderMenu } from '../src/bindermenu';
import { useTradeList } from '../src/tradelist';
import { forOwner } from '../src/setup';

export default function Binders() {
  React.useEffect(() => { loadPosterFonts(); }, []);   // the serif lettering on the name plates
  const d = useData(), c = useTheme(), wide = useWide();
  const b = useBinders(), tl = useTradeList();
  const forTrade = new Set(tl.row?.live ? tl.row.binders : []);
  useTrack('binders');
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState(null);       // binder whose options menu is open
  const [w, setW] = useState(0);
  const across = w >= 900 ? 4 : w >= 560 ? 3 : 2;
  const coverW = w ? Math.floor((w - 12 * (across - 1)) / across) : 160;
  const [hover, setHover] = useState(null);     // the cover under the mouse lifts a little
  const groups = [...new Set((d.owned || []).filter(o => o.status !== 'sold').map(o => o.group || 'Other'))];
  const plan = usePlan(d.session), locked = lockedFor(plan);
  const full = locked && b.binders.length >= FREE_BINDERS;          // free accounts: FREE_BINDERS binders (Pro: unlimited)
  const make = async init => {
    if (full) { goPro('binders'); return; }
    if (busy) return; setBusy(true);
    try { const x = await b.create(init); router.push({ pathname: '/binder/[id]', params: { id: x.id, edit: init ? '' : '1' } }); }
    catch (e) { toast(e.message || String(e)); } finally { setBusy(false); }
  };
  return (
    <Screen max={900}>
      <T mute size={14} style={{ marginBottom: 12 }}>Your cards page by page, like a real binder. Fill one from a group, a whole set, or pick the cards yourself.</T>
      {b.local && d.session ? <T mute size={12} style={{ marginBottom: 10 }}>{forOwner('Binders are on this device until the binders database update (supabase/2026-11-26-binders.sql) is run.', 'Binders are saved on this device for now.')}</T> : null}
      {!b.ready ? <Loading rows={3} /> : null}
      {full ? <ProNote style={{ marginBottom: 14 }}>{`Free accounts keep ${FREE_BINDERS} ${FREE_BINDERS === 1 ? 'binder' : 'binders'}. Pro makes as many as you like.`}</ProNote> : null}
      {/* a shelf of binder covers: two across on a phone, more on a computer */}
      <View onLayout={e => setW(e.nativeEvent.layout.width)} style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 22 }}>
        {b.binders.map(x => {
          const pockets = binderPockets(d, x, { stack: x.stack === true }), st = binderStats(pockets, d), theme = lookOf(x);
          // the card in the cover's window: the one picked in Customise, else the first card; none = an emblem cover
          const cp = coverPocket(x, pockets), first = cp.pocket;
          return (
            <View key={x.id} style={{ width: coverW }}>
              <Pressable onPress={() => router.push({ pathname: '/binder/[id]', params: { id: x.id } })} onLongPress={() => { haptic(); setMenu(x); }} delayLongPress={380} dataSet={{ nozoom: '' }}
                accessibilityRole="button" accessibilityLabel={x.name} accessibilityHint="Long-press for options" onHoverIn={() => setHover(x.id)} onHoverOut={() => setHover(h => (h === x.id ? null : h))}
                style={({ pressed }) => ({ opacity: pressed ? 0.9 : 1, transform: [{ translateY: hover === x.id && !pressed ? -5 : 0 }, { scale: pressed ? 0.98 : 1 }], transitionProperty: 'transform', transitionDuration: '150ms' })}>
                <BinderCover theme={theme} name={x.name} width={coverW}
                  window={cp.none ? null : first ? <CardArt k={first.card?.k || first.own?.card} photo={first.own ? d.ownPhoto(first.own) : null} num={first.num} width={coverCardW(coverW)} noZoom />
                    : <View style={{ width: coverCardW(coverW), aspectRatio: 63 / 88, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="add" size={18} color="rgba(255,255,255,0.5)" /></View>} />
              </Pressable>
              <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 2, paddingLeft: 6 }}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <T size={13} w="medium" numberOfLines={1} style={{ fontVariant: ['tabular-nums'] }}>{st.value ? d.aud(st.value) : 'Empty'}</T>
                  <T size={12} mute numberOfLines={1} style={{ fontVariant: ['tabular-nums'] }}>{x.source?.kind === 'set' ? `${st.have} of ${st.total}${st.total ? ` · ${Math.floor((st.have / st.total) * 100)}%` : ''}` : `${st.total} ${st.total === 1 ? 'card' : 'cards'}`}</T>
                </View>
                {forTrade.has(x.id) ? <View accessibilityLabel="Up for trade" style={{ paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4, borderWidth: 1, borderColor: c.line, marginRight: 2 }}><T size={10} w="medium" mute style={{ letterSpacing: 0.5 }}>TRADE</T></View> : null}
                <Pressable onPress={() => setMenu(x)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Options for ${x.name}`}
                  style={({ pressed }) => ({ width: 32, height: 28, borderRadius: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? c.soft : 'transparent' })}>
                  <Ionicons name="ellipsis-horizontal" size={18} color={c.mute} />
                </Pressable>
              </View>
            </View>
          );
        })}
      </View>
      <Panel style={{ marginTop: 26 }} title="New binder">
        <Button icon="add" disabled={busy} onPress={() => make()}>Start an empty binder</Button>
        {groups.length ? <View style={{ gap: 6 }}>
          <T mute size={12.5}>Or make one from a collection group</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {groups.slice(0, 8).map(g => (
              <Chip key={g} onPress={() => make({ name: g, source: { kind: 'group', group: g } })}>{g}</Chip>
            ))}
          </View>
        </View> : null}
        <T mute size={12}>Set binders (every card in a set, missing ones faded) are made from a new binder’s Customise sheet.</T>
      </Panel>
      {b.binders.length ? <T mute size={12} style={{ marginTop: 10 }}>Tip: long-press a binder, or tap its ⋯, to customise it, copy it or put it up for trade.</T> : null}
      {menu ? <BinderMenu b={menu} onClose={() => setMenu(null)} /> : null}
    </Screen>
  );
}

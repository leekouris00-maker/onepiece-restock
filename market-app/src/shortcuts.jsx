// Shortcuts row on Home (29 Nov 2026): the tools you use, one tap away.
// Until you choose your own, it shows the ones you open most (counted on this device), then sensible defaults.
// Hold any shortcut (or tap Edit) to add, remove or reorder them.
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { router, usePathname } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useData } from './data';
import { useTheme } from './theme';
import { COMMANDS, allowed } from './keys';
import { useWide } from './layout';
import { getPref, setPref, usePref } from './prefs';
import { Button, Sheet, T } from './ui';
import { haptic } from './haptic';

// what can be a shortcut (tools that open something), and their short names for the row
const SHORT = {
  trade: 'Trade', scan: 'Scan', binders: 'Binders', restocks: 'Restocks', deck: 'Deck price', watchlist: 'Watchlist',
  sets: 'Sets', deals: 'eBay deals', movers: 'Movers', promos: 'Promos', meta: 'Meta', sales: 'Sales', import: 'Import',
  add: 'Add item', addcard: 'Own card', rewards: 'Rewards', open: 'Open or keep', share: 'Share', export: 'Export', poster: 'Poster', store: 'Store', selling: 'Selling',
};
const DEFAULTS = ['trade', 'scan', 'binders', 'restocks', 'deck', 'watchlist', 'sets', 'deals'];
const SHOW = 8;
// pages that count as using a tool when you open them (however you got there)
const PATHS = { '/trade': 'trade', '/scan': 'scan', '/binders': 'binders', '/deck': 'deck', '/watchlist': 'watchlist', '/sets': 'sets',
  '/deals': 'deals', '/movers': 'movers', '/sales': 'sales', '/import': 'import', '/item/new': 'add', '/addcard': 'addcard', '/rewards': 'rewards', '/poster': 'poster', '/store': 'store', '/selling': 'selling' };

const byId = Object.fromEntries(COMMANDS.map(x => [x.id, x]));

// uses: { id: [count, lastTime] }; recent use counts for more (halves every 2 weeks)
export function noteUse(id) {
  if (!SHORT[id]) return;
  getPref('toolUse', {}).then(u => { const [n = 0] = u[id] || []; setPref('toolUse', { ...u, [id]: [n + 1, Date.now()] }); });
}
const score = ([n, t] = [0, 0]) => n * Math.pow(0.5, (Date.now() - t) / (14 * 864e5));

// Put in the root layout: counts visits to tool pages
export function useToolUseCounter() {
  const path = usePathname();
  useEffect(() => { const id = PATHS[path]; if (id) noteUse(id); }, [path]);
}

function available(d, id) {
  const x = byId[id];
  return !!(x && SHORT[id] && x.run && allowed(x, d));
}

// Phone: one row you swipe. Computer: everything shows, wrapping onto a second line if needed.
function Row({ wide, children }) {
  return wide
    ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginHorizontal: -4 }}>{children}</View>
    : <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingRight: 4 }} style={{ marginHorizontal: -4 }}>{children}</ScrollView>;
}

export function Shortcuts({ style }) {
  const d = useData(), c = useTheme();
  const [mine, setMine] = usePref('shortcuts', null);   // null = automatic
  const [uses] = usePref('toolUse', {});
  const [editing, setEditing] = useState(false);
  const list = useMemo(() => {
    if (mine) return mine.filter(id => available(d, id));
    const used = Object.keys(uses || {}).filter(id => available(d, id) && score(uses[id]) >= 0.5).sort((a, b) => score(uses[b]) - score(uses[a]));
    return [...new Set([...used, ...DEFAULTS])].filter(id => available(d, id)).slice(0, SHOW);
  }, [mine, uses, d.session]);
  const go = id => { haptic(); noteUse(id); byId[id].run(d); };
  const wide = useWide();

  return (
    <View style={[{ marginTop: 18, gap: 8 }, style]}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <T w="semi" size={14} style={{ flex: 1 }}>Shortcuts</T>
        <Pressable onPress={() => setEditing(true)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Edit shortcuts">
          <T size={13} w="semi" style={{ color: c.accent }}>Edit</T>
        </Pressable>
      </View>
      <Row wide={wide}>
        {[...list, 'all'].map(id => {
          const all = id === 'all', x = byId[id];
          return (
            <Pressable key={id} onPress={() => (all ? router.push('/tools') : go(id))} onLongPress={() => { haptic(); setEditing(true); }} delayLongPress={400}
              accessibilityRole="button" accessibilityLabel={all ? 'All tools' : x.label} accessibilityHint={all ? undefined : 'Hold to edit shortcuts'}
              style={({ pressed }) => ({ width: 72, alignItems: 'center', gap: 6, paddingVertical: 4, opacity: pressed ? 0.6 : 1 })}>
              <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: all ? 'transparent' : c.soft, borderWidth: all ? 1 : 0, borderColor: c.raise, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={all ? 'apps-outline' : x.icon} size={22} color={all ? c.mute : c.accent} />
              </View>
              <T size={11.5} w="semi" numberOfLines={1} style={{ textAlign: 'center', color: all ? c.mute : c.ink }}>{all ? 'All tools' : SHORT[id]}</T>
            </Pressable>
          );
        })}
      </Row>
      <EditSheet open={editing} onClose={() => setEditing(false)} list={list} custom={!!mine} setMine={setMine} />
    </View>
  );
}

// Your shortcuts in order (move up / down, take out), then everything else to add
// (Undo lives in the sheet itself: a message at the bottom of the screen would sit behind the sheet)
function EditSheet({ open, onClose, list, custom, setMine }) {
  const d = useData(), c = useTheme();
  const [undo, setUndo] = useState(null);           // { mine: what to go back to, what: 'Took out Scan' }
  useEffect(() => { if (!open) setUndo(null); }, [open]);
  const rest = Object.keys(SHORT).filter(id => available(d, id) && !list.includes(id));
  const save = (next, what) => { setUndo({ mine: custom ? list : null, what }); setMine(next); haptic(); };
  const move = (i, dir) => { const n = [...list]; const j = i + dir; if (j < 0 || j >= n.length) return; [n[i], n[j]] = [n[j], n[i]]; save(n, `Moved ${SHORT[list[i]]}`); };
  const out = id => save(list.filter(x => x !== id), `Took out ${SHORT[id]}`);
  const add = id => save([...list, id], `Added ${SHORT[id]}`);
  const auto = () => save(null, 'Back to automatic');
  const Icon = ({ id }) => (
    <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: c.soft, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={byId[id].icon} size={18} color={c.accent} />
    </View>
  );
  const Small = ({ icon, label, onPress, disabled }) => (
    <Pressable onPress={onPress} disabled={disabled} hitSlop={6} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed }) => ({ width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? c.raise : 'transparent', opacity: disabled ? 0.25 : 1 })}>
      <Ionicons name={icon} size={20} color={icon === 'remove-circle' ? c.down : c.ink} />
    </Pressable>
  );
  return (
    <Sheet open={open} onClose={onClose} title="Your shortcuts" footer={<Button onPress={onClose} icon="checkmark">Done</Button>}>
      <T mute size={12.5}>{custom ? 'In the order you set. Use the arrows to move them.' : 'Showing your most used tools. Change anything here and the row stays the way you set it.'}</T>
      {undo ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 12, backgroundColor: c.soft }}>
          <T size={13} style={{ flex: 1 }} numberOfLines={1}>{undo.what}</T>
          <Pressable onPress={() => { setMine(undo.mine); setUndo(null); haptic(); }} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Undo: ${undo.what}`}>
            <T size={13.5} w="bold" style={{ color: c.accent }}>Undo</T>
          </Pressable>
        </View>
      ) : null}
      {list.map((id, i) => (
        <View key={id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 }}>
          <Icon id={id} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <T w="semi" size={14.5} numberOfLines={1}>{byId[id].label}</T>
          </View>
          <Small icon="chevron-up" label={`Move ${SHORT[id]} left`} disabled={i === 0} onPress={() => move(i, -1)} />
          <Small icon="chevron-down" label={`Move ${SHORT[id]} right`} disabled={i === list.length - 1} onPress={() => move(i, 1)} />
          <Small icon="remove-circle" label={`Take out ${SHORT[id]}`} onPress={() => out(id)} />
        </View>
      ))}
      {!list.length ? <T mute size={13.5}>No shortcuts. Add some below.</T> : null}
      {rest.length ? <T mute size={12.5} w="semi" style={{ marginTop: 10 }}>ADD MORE</T> : null}
      {rest.map(id => (
        <Pressable key={id} onPress={() => add(id)} accessibilityRole="button" accessibilityLabel={`Add ${byId[id].label}`}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, borderRadius: 12, backgroundColor: pressed ? c.soft : 'transparent' })}>
          <Icon id={id} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <T w="semi" size={14.5} numberOfLines={1}>{byId[id].label}</T>
            <T mute size={12} numberOfLines={1}>{byId[id].sub}</T>
          </View>
          <Ionicons name="add-circle" size={22} color={c.accent} />
        </Pressable>
      ))}
      {custom ? <Button ghost icon="sparkles-outline" onPress={auto} style={{ marginTop: 8 }}>Go back to automatic (most used)</Button> : null}
    </Sheet>
  );
}

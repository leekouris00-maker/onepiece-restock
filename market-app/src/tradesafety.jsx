// Report or block someone in trading (15 Dec 2026; Apple asks for both wherever people can write to each other).
// Database: supabase/2026-12-15c-trade-safety.sql. Reporting always blocks too; blocks work both ways and can be undone.
import React, { useCallback, useEffect, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { useTheme } from './theme';
import { Button, Chip, Field, Panel, Sheet, T } from './ui';
import { myBlocks, reportTrader, unblockTrader } from './traders';
import { toast } from './toast';
import { haptic } from './haptic';

const REASONS = ['Scam or fake cards', 'Abusive or threatening', 'Sexual or inappropriate', 'Offensive name', 'Spam', 'Something else'];

// target: { lid } (a trade list) or { rid } (a trade request); onDone runs after they're blocked
export function ReportLink({ target, name, session, onDone, style }) {
  const c = useTheme(), [open, setOpen] = useState(false);
  return <>
    <Pressable onPress={() => (session ? setOpen(true) : router.push({ pathname: '/account', params: { back: '1' } }))} accessibilityRole="button" hitSlop={8}
      style={[{ alignSelf: 'flex-start', minHeight: 32, justifyContent: 'center' }, style]}>
      <T mute size={12.5} style={{ textDecorationLine: 'underline', color: c.mute }}>Report or block</T></Pressable>
    <ReportSheet open={open} onClose={() => setOpen(false)} target={target} name={name} onDone={onDone} />
  </>;
}

function ReportSheet({ open, onClose, target, name, onDone }) {
  const [why, setWhy] = useState(''), [note, setNote] = useState(''), [busy, setBusy] = useState(false);
  const who = name || 'this person';
  const send = async report => {
    setBusy(true);
    try {
      await reportTrader(target, report ? why : null, report ? note.trim() : null);
      haptic('success'); toast(report ? 'Reported and blocked. Thanks, we’ll look at it within 24 hours.' : `${who} is blocked`);
      setWhy(''); setNote(''); onClose(); onDone?.();
    } catch (e) { toast(e.message || String(e)); }
    setBusy(false);
  };
  return (
    <Sheet open={open} onClose={onClose} title={`Report or block ${who}`}
      footer={<View style={{ flexDirection: 'row', gap: 10 }}>
        <Button ghost disabled={busy} onPress={() => send(false)} style={{ flex: 1 }}>Just block</Button>
        <Button danger disabled={busy || !why} onPress={() => send(true)} style={{ flex: 1 }}>Report and block</Button>
      </View>}>
      <T mute size={13.5}>Once blocked, neither of you can find the other or send trade requests. They aren’t told.</T>
      <T w="semi" size={14}>What’s wrong?</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {REASONS.map(r => <Chip key={r} on={why === r} onPress={() => setWhy(why === r ? '' : r)}>{r}</Chip>)}
      </View>
      <Field label="Anything we should know (optional)" value={note} onChangeText={setNote} multiline maxLength={600} style={{ flexBasis: 'auto' }} />
      <T mute size={12}>Reports go to OneMate with the messages in this request. If you’re in danger, call 000. You can also email <T size={12} style={{ textDecorationLine: 'underline' }} onPress={() => Linking.openURL('mailto:hello@onemate.au')}>hello@onemate.au</T>.</T>
    </Sheet>
  );
}

// People you've blocked, with Unblock. Shows nothing when there are none.
export function BlockedPeople({ bump, onChange }) {
  const c = useTheme(), [list, setList] = useState([]);
  const load = useCallback(() => { myBlocks().then(setList); }, []);
  useEffect(load, [bump]);
  if (!list.length) return null;
  const undo = async b => { try { await unblockTrader(b.id); toast(`${b.name || 'They'} can trade with you again`); load(); onChange?.(); } catch (e) { toast(e.message || String(e)); } };
  return (
    <Panel title={`Blocked (${list.length})`} style={{ marginTop: 16 }}>
      {list.map(b => <View key={b.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 }}>
        <T size={14} style={{ flex: 1 }} numberOfLines={1}>{b.name || 'A OneMate collector'}</T>
        <Pressable onPress={() => undo(b)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Unblock ${b.name || 'this person'}`}>
          <T w="semi" size={13.5} style={{ color: c.accent }}>Unblock</T></Pressable>
      </View>)}
    </Panel>
  );
}

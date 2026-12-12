// Share one group of your collection as a read-only link (names, versions, quantities and today's
// prices; never what you paid or your notes). Links work until you stop sharing them.
import React, { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { supabase, useData } from './data';
import { useTheme } from './theme';
import { Button, MenuItem, Note, Sheet, T } from './ui';
import { siteBase } from './ocr';
import { toast } from './toast';
import { haptic } from './haptic';
import { copyText, isApp, shareLink } from './device';

// 12 Dec 2026: links you share carry your invite code (?ref=CODE), so a friend who joins from one counts as your referral
// (src/referral.jsx keeps ?ref from any page of the site)
export const shareUrl = (id, ref) => siteBase() + 'share/' + id + (ref ? '?ref=' + encodeURIComponent(ref) : '');
export const withRef = (url, ref) => { if (!ref || !url) return url; try { const u = new URL(url); u.searchParams.set('ref', ref); return u.toString(); } catch { return url; } };
let myCode = null;
export async function myRefCode() {
  if (myCode || !supabase) return myCode;
  try { const r = await supabase.rpc('my_referral'); if (!r.error && r.data && r.data.code) myCode = r.data.code; } catch {}
  return myCode;
}

export async function sendLink(url, title) {
  if (isApp) { await shareLink(url, title); return; }
  if (Platform.OS === 'web' && navigator.share && /iPhone|iPad|Android/i.test(navigator.userAgent || '')) {
    try { await navigator.share({ title, url }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
  }
  try { await copyText(url); toast('Link copied'); } catch { toast(url); }
}

export function ShareSheet({ open, onClose }) {
  const d = useData(), c = useTheme();
  const [shares, setShares] = useState(null), [err, setErr] = useState('');
  const groups = [...new Set(d.owned.filter(o => o.status !== 'sold').map(o => o.group || 'Other'))].sort();
  const load = () => d.listShares().then(setShares, e => setErr(e.message));
  const [ref, setRef] = useState(null);
  useEffect(() => { if (open) { setErr(''); load(); if (d.session) myRefCode().then(setRef); } }, [open]);
  const make = async g => {
    try { const id = await d.createShare(g); haptic('success'); await load(); sendLink(shareUrl(id, ref || await myRefCode()), g); }
    catch (e) { setErr(e.message); }
  };
  // the same link works again after Undo (the row goes back with the same id)
  const stop = async id => {
    try {
      const row = (shares || []).find(s => s.id === id);
      await d.removeShare(id); load();
      toast('Link switched off', row ? { action: { label: 'Undo', onPress: () => d.restoreShare(row).then(() => { toast('Link back on'); load(); }, e => toast(e.message)) } } : {});
    } catch (e) { toast(e.message); }
  };
  return (
    <Sheet open={open} onClose={onClose} title="Share a group">
      {err === 'NOT_SET_UP' ? <Note tone="warn" title="One database step first">Run supabase/2026-11-24.sql in Supabase (SQL Editor) to switch sharing on.</Note>
        : err ? <Note tone="warn">{err}</Note> : null}
      <T mute size={13.5}>Anyone with the link sees that group’s cards with today’s prices. Not what you paid, and not your notes.</T>
      {(shares || []).length ? <>
        <T w="bold" size={14}>Shared now</T>
        {shares.map(s => (
          <View key={s.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={{ flex: 1 }}><MenuItem icon="link" label={s.grp} sub="Tap to send the link again" onPress={() => sendLink(shareUrl(s.id, ref), s.grp)} /></View>
            <Button ghost onPress={() => stop(s.id)} style={{ minHeight: 40, paddingHorizontal: 14 }}>Stop</Button>
          </View>
        ))}
      </> : null}
      <T w="bold" size={14}>Make a link for</T>
      {groups.map(g => <MenuItem key={g} icon="share-outline" label={g} sub={(n => `${n} ${n === 1 ? 'entry' : 'entries'}`)(d.owned.filter(o => o.status !== 'sold' && (o.group || 'Other') === g).length)} onPress={() => make(g)} />)}
    </Sheet>
  );
}

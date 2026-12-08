// Featured shops (8 Dec 2026): the owner's list of advertisers, with this month's and last month's views and clicks,
// a form to add or change one, and a monthly report ready to paste into an email. Owner only.
import React, { useCallback, useEffect, useState } from 'react';
import { Platform, Pressable, Switch, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { supabase, useData, useTrack } from '../src/data';
import { useTheme } from '../src/theme';
import { Button, Chip, Empty, Field, Note, Panel, Sheet, T } from '../src/ui';
import { Screen } from '../src/screen';
import { usePlan } from '../src/earn';
import { toast } from '../src/toast';
import { PLACES, SponsorCard, deleteSponsor, logoUrl, ownerSponsors, saveSponsor, sponsorDays } from '../src/sponsors';

const BLANK = { id: null, name: '', tagline: '', url: 'https://', logo: '', places: ['home', 'market', 'deals', 'card'], active: true, starts: '', ends: '', note: '' };
const pct = (c, v) => (v ? `${((c / v) * 100).toFixed(1)}%` : '–');
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const monthName = d => d.toLocaleDateString('en-AU', { month: 'long', year: 'numeric' });

async function uploadLogo(uri) {
  const small = await manipulateAsync(uri, [{ resize: { width: 400 } }], { compress: 0.9, format: SaveFormat.PNG });
  const body = await (await fetch(small.uri)).arrayBuffer();
  const path = `s/${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}.png`;
  const r = await supabase.storage.from('store').upload(path, body, { contentType: 'image/png', upsert: false, cacheControl: '31536000' });
  if (r.error) throw new Error(r.error.message);
  return path;
}

export default function Sponsors() {
  useTrack('sponsors');
  const d = useData(), c = useTheme(), plan = usePlan(d.session);
  const [list, setList] = useState(null), [err, setErr] = useState(''), [edit, setEdit] = useState(null);
  const load = useCallback(() => ownerSponsors().then(setList, e => setErr(/does not exist|schema cache/i.test(e.message) ? 'NOT_SET_UP' : e.message)), []);
  useFocusEffect(useCallback(() => { if (plan.owner) load(); }, [plan.owner]));
  if (!plan.owner) return <Screen><Empty>Only the owner can manage featured shops.</Empty></Screen>;

  return (
    <Screen max={820}>
      <T mute size={13.5}>Paid spots for card shops, supply brands and graders. Each shows as a “Featured shop · Ad” card on the places you pick. Several advertisers on one place take turns, a different one each day.</T>
      {err === 'NOT_SET_UP' ? <Note tone="warn" style={{ marginTop: 12 }} title="One database step first">Run supabase/2026-12-08f-featured-shops.sql in Supabase.</Note> : err ? <Note tone="warn" style={{ marginTop: 12 }}>{err}</Note> : null}
      <Button icon="add" onPress={() => setEdit({ ...BLANK })} style={{ marginTop: 14 }}>Add an advertiser</Button>
      {list && !list.length ? <Empty>No advertisers yet.</Empty> : null}
      {(list || []).map(s => <SponsorRow key={s.id} s={s} onEdit={() => setEdit({ ...BLANK, ...s, starts: s.starts || '', ends: s.ends || '', tagline: s.tagline || '', note: s.note || '', logo: s.logo || '' })} />)}
      <T mute size={11.5} style={{ marginTop: 16 }}>A view counts once per device, per place, per day; a click counts each time someone opens the advertiser’s link. Links get utm tags (utm_source=onemate), so advertisers can see the visits in their own analytics too.</T>
      {edit ? <EditSheet s={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); load(); }} /> : null}
    </Screen>
  );
}

function SponsorRow({ s, onEdit }) {
  const c = useTheme();
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Australia/Melbourne' });
  const state = !s.active ? 'Paused' : s.starts && s.starts > today ? `Starts ${s.starts}` : s.ends && s.ends < today ? `Ended ${s.ends}` : s.ends ? `Running until ${s.ends}` : 'Running';
  const report = async () => {
    try {
      const now = new Date(), last = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const lines = [`OneMate · Featured shop report for ${s.name}`, ''];
      for (const [label, m, when] of [[monthName(last), s.last, last], [`${monthName(now)} so far`, s.month, now]]) {
        lines.push(`${label}: ${m.views.toLocaleString()} views · ${m.clicks.toLocaleString()} clicks · ${pct(m.clicks, m.views)} click rate`);
        if (when === now && s.by_place && Object.keys(s.by_place).length) {
          for (const [p, l] of PLACES) if (s.by_place[p]) lines.push(`  ${l}: ${s.by_place[p].views} views · ${s.by_place[p].clicks} clicks`);
        }
      }
      const days = await sponsorDays(s.id, new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10));
      if (days.length) { lines.push('', 'Day by day this month:'); days.forEach(x => lines.push(`  ${x.day}: ${x.views} views · ${x.clicks} clicks`)); }
      lines.push('', 'A view counts once per device per page per day. Clicks open your link, tagged utm_source=onemate.');
      const text = lines.join('\n');
      if (Platform.OS === 'web' && navigator.clipboard) { await navigator.clipboard.writeText(text); toast('Report copied: paste it into your email'); }
      else toast(text);
    } catch (e) { toast(e.message || String(e)); }
  };
  return (
    <Panel style={{ marginTop: 14, gap: 10 }}>
      <SponsorCard s={s} logo={logoUrl(s.logo)} onPress={onEdit} c={c} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>
        <Stat label="This month" v={s.month} />
        <Stat label="Last month" v={s.last} />
      </View>
      <T mute size={12.5}>{`${state} · on ${(s.places || []).map(p => (PLACES.find(x => x[0] === p) || [p, p])[1]).join(', ') || 'no places'}`}</T>
      {s.note ? <T mute size={12.5}>{`Note: ${s.note}`}</T> : null}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}><Button ghost icon="create-outline" onPress={onEdit}>Edit</Button></View>
        <View style={{ flex: 1 }}><Button ghost icon="copy-outline" onPress={report}>Copy report</Button></View>
      </View>
    </Panel>
  );
}

function Stat({ label, v }) {
  return (
    <View style={{ minWidth: 140 }}>
      <T mute size={12}>{label}</T>
      <T w="semi" size={15}>{`${(v?.views || 0).toLocaleString()} views · ${(v?.clicks || 0).toLocaleString()} clicks`}</T>
      <T mute size={12}>{`${pct(v?.clicks || 0, v?.views || 0)} click rate`}</T>
    </View>
  );
}

function EditSheet({ s, onClose, onSaved }) {
  const c = useTheme();
  const [f, setF] = useState(s), [busy, setBusy] = useState(false), [msg, setMsg] = useState('');
  const set = patch => setF(x => ({ ...x, ...patch }));
  const pick = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9, allowsEditing: true, aspect: [1, 1] });
    if (r.canceled || !r.assets?.[0]) return;
    setBusy(true); setMsg('');
    try { set({ logo: await uploadLogo(r.assets[0].uri) }); } catch (e) { setMsg(e.message || String(e)); } finally { setBusy(false); }
  };
  const save = async () => {
    if (!f.name.trim()) return setMsg('Give it a name.');
    if (!/^https:\/\/\S+\.\S+/.test(f.url.trim())) return setMsg('The link must start with https://');
    if ((f.starts && !DATE.test(f.starts)) || (f.ends && !DATE.test(f.ends))) return setMsg('Dates look like 2026-12-31 (or leave them empty).');
    if (!f.places.length) return setMsg('Pick at least one place.');
    setBusy(true); setMsg('');
    try { await saveSponsor({ ...f, name: f.name.trim(), url: f.url.trim() }); toast('Saved'); onSaved(); }
    catch (e) { setMsg(e.message || String(e)); } finally { setBusy(false); }
  };
  const remove = async () => {
    if (!f.id) return onClose();
    setBusy(true);
    try { await deleteSponsor(f.id); toast('Advertiser deleted'); onSaved(); } catch (e) { setMsg(e.message || String(e)); } finally { setBusy(false); }
  };
  return (
    <Sheet open onClose={onClose} title={f.id ? 'Edit advertiser' : 'New advertiser'}>
      <View style={{ gap: 12 }}>
        <SponsorCard s={{ ...f, name: f.name || 'Shop name' }} logo={logoUrl(f.logo)} onPress={() => {}} c={c} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          <Field label="Name" value={f.name} onChangeText={v => set({ name: v })} maxLength={60} style={{ flexBasis: '100%' }} />
          <Field label="One line about them (optional)" value={f.tagline} onChangeText={v => set({ tagline: v })} maxLength={90} placeholder="Singles, sealed and supplies · Melbourne" style={{ flexBasis: '100%' }} />
          <Field label="Link (https://…)" value={f.url} onChangeText={v => set({ url: v })} autoCapitalize="none" keyboardType="url" style={{ flexBasis: '100%' }} />
        </View>
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          <Button ghost icon="image-outline" disabled={busy} onPress={pick}>{f.logo ? 'Change logo' : 'Add a logo'}</Button>
          {f.logo ? <Pressable onPress={() => set({ logo: '' })} hitSlop={8}><T size={13} style={{ color: c.down }}>Remove</T></Pressable> : null}
        </View>
        <View style={{ gap: 6 }}>
          <T size={12.5} mute>Show on</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {PLACES.map(([p, l]) => <Chip key={p} on={f.places.includes(p)} onPress={() => set({ places: f.places.includes(p) ? f.places.filter(x => x !== p) : [...f.places, p] })}>{l}</Chip>)}
          </View>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          <Field label="Starts (optional)" value={f.starts} onChangeText={v => set({ starts: v })} placeholder="2026-12-09" />
          <Field label="Ends (optional)" value={f.ends} onChangeText={v => set({ ends: v })} placeholder="2027-01-08" />
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <T style={{ flex: 1 }}>Running</T>
          <Switch value={!!f.active} onValueChange={v => set({ active: v })} trackColor={{ true: c.accent, false: c.raise }} accessibilityLabel="Running" />
        </View>
        <Field label="Note, only you see it (price, contact, what you agreed)" value={f.note} onChangeText={v => set({ note: v })} maxLength={300} multiline />
        {msg ? <T style={{ color: c.down }}>{msg}</T> : null}
        <Button disabled={busy} onPress={save}>{busy ? 'Saving…' : 'Save'}</Button>
        {f.id ? <Button ghost danger disabled={busy} onPress={remove}>Delete advertiser</Button> : null}
      </View>
    </Sheet>
  );
}

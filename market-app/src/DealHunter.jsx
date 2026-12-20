// Deal Hunter (upgrade 7, 20 Dec 2026): hunts saved to the account, results worked out on the server.
// deal_hunter.py matches the shared eBay feed to each hunt and saves that person's rows (hunt_recommendations,
// hunt_coverage); this panel only reads the signed-in person's own rows and writes their hunts, saved deals,
// feedback and purchases. Nothing personal is read from a public file.
// Shown to accounts the database allows (testers and the owner until 'hunt_live' is switched on), so it is one of
// the tools being tested (src/beta.jsx). The layout follows Astra's 7A panel; the matching in that patch is not used.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { supabase, useData } from './data';
import { BetaNote } from './beta';
import { openBuy, usePlan } from './earn';
import { goPro } from './buy';
import { useTheme } from './theme';
import { toast } from './toast';
import { Button, CardArt, Choice as UiChoice, Field as UiField, Note, Panel, T } from './ui';
import { BLANK, CONFS, SCOPES, SCOPE_HINT, SORTS, TABS, TEMPLATES, aud, coverageLine, gone, inbox, problem, receipt, summary, toForm, toRow } from './hunterview';

const wrap = { flexDirection: 'row', flexWrap: 'wrap', gap: 8 };
const YESNO = [[true, 'Yes'], [false, 'No']];
// ui.jsx sizes these for a row (flexBasis 100% / 140). Stacked in a column that becomes height, so here they size to their content.
const Choice = p => <UiChoice {...p} style={{ flexBasis: 'auto' }} />;
const Field = ({ row, ...p }) => <UiField {...p} style={row ? undefined : { flexBasis: 'auto', flexGrow: 0 }} />;

function Editor({ initial, save, cancel, busy }) {
  const [f, set] = useState(initial), [more, setMore] = useState(false);
  const put = (k, v) => set(p => ({ ...p, [k]: v }));
  const bad = problem(f);
  return (
    <View style={{ gap: 10 }} testID="hunt-editor">
      <T w="semi" size={16}>Hunt settings</T>
      <View style={wrap}>{TEMPLATES.map(([id, label, opts]) =>
        <Button small ghost key={id} onPress={() => { set({ ...BLANK, ...opts, name: label, template: id, max: f.max, lang: f.lang }); setMore(['bargain', 'reseller', 'high_end'].includes(id)); }}>{label}</Button>)}</View>
      <T mute size={12}>A template fills in starting values. Change anything before saving.</T>
      <Field label="Hunt name" maxLength={60} value={f.name} onChangeText={v => put('name', v)} />
      <Choice label="Look for" value={f.scope} options={SCOPES} onChange={v => set(p => ({ ...p, scope: v, query: '' }))} />
      {SCOPE_HINT[f.scope] ? <Field label={SCOPE_HINT[f.scope]} value={f.query} maxLength={60} autoCapitalize="none" onChangeText={v => put('query', v)} /> : null}
      {f.scope === 'character' ? <Choice label="Include cards that show several characters" value={f.multi} options={YESNO} onChange={v => put('multi', v)} /> : null}
      <Field label="Maximum delivered price (A$, optional)" value={f.max} keyboardType="decimal-pad" onChangeText={v => put('max', v)} />
      <Choice label="Language" value={f.lang} options={[['both', 'Both'], ['en', 'English'], ['ja', 'Japanese']]} onChange={v => put('lang', v)} />
      <Choice label="Leave out printings I own" value={f.owned} options={YESNO} onChange={v => put('owned', v)} />
      <Choice label="Near mint stated in the title" value={f.nm} options={YESNO} onChange={v => put('nm', v)} />
      <Choice label="Australian sellers only" value={f.au} options={YESNO} onChange={v => put('au', v)} />
      <Button small ghost onPress={() => setMore(!more)}>{more ? 'Hide deal and seller filters' : 'Deal and seller filters'}</Button>
      {more ? <View style={{ gap: 8 }}>
        <View style={wrap}>
          <Field row label="Minimum % under market" value={f.discount} keyboardType="decimal-pad" onChangeText={v => put('discount', v)} />
          <Field row label="Minimum saving (A$)" value={f.saving} keyboardType="decimal-pad" onChangeText={v => put('saving', v)} />
          <Field row label="Minimum resale profit (A$)" value={f.profit} keyboardType="decimal-pad" onChangeText={v => put('profit', v)} />
        </View>
        <Choice label="Evidence confidence" value={f.conf} options={CONFS} onChange={v => put('conf', v)} />
        <View style={wrap}>
          <Field row label="Minimum price (A$)" value={f.min} keyboardType="decimal-pad" onChangeText={v => put('min', v)} />
          <Field row label="Maximum postage (A$)" value={f.post} keyboardType="decimal-pad" onChangeText={v => put('post', v)} />
          <Field row label="Seller feedback (%)" value={f.sellerPct} keyboardType="decimal-pad" onChangeText={v => put('sellerPct', v)} />
          <Field row label="Seller ratings" value={f.sellerCount} keyboardType="number-pad" onChangeText={v => put('sellerCount', v)} />
        </View>
        <T mute size={12}>A discount, saving or profit filter only passes listings with a market value from confirmed sales of that exact printing. Resale profit uses the fees and postage in the buying guide.</T>
      </View> : null}
      <T mute size={12}>Raw single cards on Buy It Now only. Graded cards, DON!! cards and auctions are not searched yet.</T>
      {bad ? <T size={13}>{bad}</T> : null}
      <View style={wrap}><Button disabled={busy || !!bad} onPress={() => save(toRow(f))}>Save hunt</Button><Button ghost onPress={cancel}>Cancel</Button></View>
    </View>
  );
}

function Listing({ row, busy, act }) {
  const c = useTheme();
  const { s } = row, m = s.money, x = s.listing, deal = row.kind === 'deal';
  const [buy, setBuy] = useState(false), [paid, setPaid] = useState(''), [why, setWhy] = useState(false);
  const total = Number(String(paid).trim().replace(',', '.'));
  return (
    <View testID="hunt-row" style={{ borderTopWidth: 1, borderTopColor: c.line, paddingTop: 12, gap: 8 }}>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <View style={{ gap: 3, alignItems: 'center' }}><CardArt k={row.key} num={s.card.num} width={56} /><T mute size={11}>Catalogue</T></View>
        {/^https:\/\/i\.ebayimg\.com\//i.test(x.image || '') ? <View style={{ gap: 3, alignItems: 'center' }}>
          <Image source={{ uri: x.image }} style={{ width: 56, height: 78, borderRadius: 4 }} contentFit="contain" accessibilityLabel="Seller's photo" />
          <T mute size={11}>Listing</T></View> : null}
        <View style={{ flex: 1, gap: 3 }}>
          <T w="semi" numberOfLines={2}>{s.card.name}</T>
          <T size={12} mute>{[s.card.num, s.card.lang === 'ja' ? 'Japanese' : 'English', x.nm ? 'NM stated' : 'condition not stated', row.have ? `you own ${row.have}` : null].filter(Boolean).join(' · ')}</T>
          <T w="bold" size={18}>{aud(m.total)} <T size={12} mute>delivered</T></T>
        </View>
      </View>
      <T size={13} numberOfLines={2}>{x.title}</T>
      <T size={12} mute>{aud(m.price)} + {aud(m.post)} postage + {aud(m.gst)} estimated GST</T>
      {deal ? <View style={{ gap: 2 }}>
        <T w="semi" style={{ color: c.up }}>{aud(m.save)} below the {aud(m.value)} market estimate ({Number(m.pct).toFixed(0)}%)</T>
        <T size={12} mute>{m.sales} confirmed sale{m.sales === 1 ? '' : 's'} of this exact printing · confidence {String(m.band || '').replace('_', ' ')} · typical range {aud(m.low)} to {aud(m.high)}</T>
        {m.resale ? <T size={12} mute>If resold at the estimate: {aud(m.resale.profit)} after fees and postage · break-even purchase {aud(m.resale.break_even)}</T> : null}
      </View> : <T w="semi" size={13}>Match only. No verified market saving for this listing.</T>}
      {(s.why_personal || []).slice(0, why ? 9 : 2).map((t, i) => <T key={'p' + i} size={12}>{t}</T>)}
      {why ? (s.why_financial || []).map((t, i) => <T key={'f' + i} size={12} mute>{t}</T>) : null}
      {why ? <T size={12} mute>{`Found by: ${row.hunts.join(', ')} · match score ${row.score.toFixed(0)} of 100 (an ordering aid, not a probability)${s.cheapest_seen ? ' · the cheapest verified listing of this printing in the latest search' : ''}`}</T> : null}
      <T size={12} mute>Last checked {new Date(row.checked).toLocaleString()} · confirm the artwork, condition and total on eBay.</T>
      <View style={wrap}>
        <Button small onPress={() => openBuy(x.url, row.key)}>View on eBay</Button>
        <Button small ghost onPress={() => router.push({ pathname: '/card/[k]', params: { k: row.key } })}>Card page</Button>
        <Button small ghost onPress={() => setWhy(!why)}>{why ? 'Less' : 'Why this?'}</Button>
        <Button small ghost disabled={busy} onPress={() => act(row.saved ? 'unsave' : 'save', row)}>{row.saved ? 'Unsave' : 'Save'}</Button>
        {row.hidden ? <Button small ghost disabled={busy} onPress={() => act('restore', row)}>Restore</Button>
          : <Button small ghost disabled={busy} onPress={() => act('not_interested', row)}>Not interested</Button>}
        {!row.bought ? <Button small ghost onPress={() => setBuy(!buy)}>Bought this</Button> : null}
      </View>
      {why && !row.hidden ? <View style={wrap}>
        <Button small ghost disabled={busy} onPress={() => act('own', row)}>Already own</Button>
        <Button small ghost disabled={busy} onPress={() => act('too_expensive', row)}>Too expensive</Button>
        <Button small ghost disabled={busy} onPress={() => act('wrong_printing', row)}>Wrong printing</Button>
        <Button small ghost disabled={busy} onPress={() => act('wrong_language', row)}>Wrong language</Button>
        {x.seller_id ? <Button small ghost disabled={busy} onPress={() => act('hide_seller', row)}>Hide seller</Button> : null}
      </View> : null}
      {buy ? <View style={{ gap: 8 }}>
        <Field label="What you paid in total, including postage (A$)" value={paid} keyboardType="decimal-pad" onChangeText={setPaid} />
        <Button disabled={busy || !(total > 0)} onPress={() => act('bought', row, total).then(ok => ok && setBuy(false))}>Record purchase</Button>
        <T size={12} mute>Recorded as your own note. It does not change your collection: add the card there yourself.</T>
      </View> : null}
    </View>
  );
}

function Workspace({ uid, access }) {
  const d = useData(), c = useTheme();
  const [st, setSt] = useState(null), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState(null), [tab, setTab] = useState('top'), [sort, setSort] = useState('rank'), [limit, setLimit] = useState(5);
  const [forget, setForget] = useState(false);
  const load = useCallback(async () => {
    const q = t => supabase.from(t).select('*');
    const [p, r, cv, fb, sv, bt] = await Promise.all([q('hunting_profiles').order('created_at'), q('hunt_recommendations').eq('status', 'live').order('score', { ascending: false }).limit(300),
      q('hunt_coverage'), q('hunt_feedback').limit(1000), q('hunt_saved').order('saved_at', { ascending: false }), q('hunt_purchases').order('bought_on', { ascending: false })]);
    const bad = [p, r, cv, fb, sv, bt].find(x => x.error);
    if (bad) { setError('Could not load your hunts. Try again.'); return; }
    setError('');
    setSt({ profiles: p.data, recs: r.data, cover: new Map(cv.data.map(x => [x.profile_id, x])), fb: fb.data, saved: sv.data, bought: bt.data });
  }, []);
  useEffect(() => { setSt(null); load(); }, [uid, load]);
  const run = async (fn, done) => {
    if (busy) return false;
    setBusy(true);
    try {
      const res = await fn();
      if (res?.error) { toast(/limit reached/.test(res.error.message) ? `Your plan allows ${access.limit} hunt${access.limit === 1 ? '' : 's'}.` : /not available/.test(res.error.message) ? 'Deal Hunter is not available on this account yet.' : 'Could not save that. Try again.'); return false; }
      await load(); if (done) toast(done); return true;
    } catch { toast('Could not save that. Try again.'); return false; } finally { setBusy(false); }
  };
  const act = (kind, row, extra) => {
    const fb = (action, msg) => run(() => supabase.from('hunt_feedback').upsert({ listing_id: row.id, printing_key: row.key, seller_id: row.s.listing.seller_id || null, action }, { onConflict: 'user_id,listing_id,action', ignoreDuplicates: true }), msg);
    if (kind === 'save') return run(() => supabase.from('hunt_saved').upsert({ listing_id: row.id, snapshot: row.s }, { onConflict: 'user_id,listing_id', ignoreDuplicates: true }), 'Saved');
    if (kind === 'unsave') return run(() => supabase.from('hunt_saved').delete().eq('listing_id', row.id));
    if (kind === 'restore') return run(() => supabase.from('hunt_feedback').delete().eq('listing_id', row.id).neq('action', 'hide_seller'), 'Restored');
    if (kind === 'bought') return run(() => supabase.from('hunt_purchases').insert({ listing_id: row.id, printing_key: row.key, amount: extra }), 'Purchase recorded');
    if (kind === 'hide_seller') return fb('hide_seller', 'Seller hidden');
    if (kind === 'wrong_printing' || kind === 'wrong_language') return fb(kind, 'Thanks. Reported for checking and hidden.');
    return fb(kind, 'Hidden');
  };
  const ctx = useMemo(() => ({ watch: new Set((d.favs || []).map(f => f.card)), owns: k => d.ownCount(k), profiles: st?.profiles || [] }), [d.favs, d.ownCount, st]);
  if (!st) return <View style={{ gap: 8 }}><T mute>{error || 'Loading your hunts…'}</T>{error ? <Button small ghost onPress={load}>Try again</Button> : null}</View>;
  if (edit !== null) {
    const row = st.profiles.find(p => p.id === edit);
    return <Editor initial={row ? toForm(row) : BLANK} busy={busy} cancel={() => setEdit(null)}
      save={r => run(() => (row ? supabase.from('hunting_profiles').update(r).eq('id', row.id) : supabase.from('hunting_profiles').insert(r)), 'Hunt saved. Results appear after the next check.').then(ok => ok && setEdit(null))} />;
  }
  const rows = inbox(st.recs, st.fb, st.saved, st.bought, ctx, tab, sort);
  const everything = inbox(st.recs, [], [], [], ctx, 'matches').concat(inbox(st.recs, [], [], [], ctx, 'top'));
  const old = tab === 'saved' ? gone(st.saved, rows) : tab === 'bought' ? st.bought : [];
  const log = receipt(st.bought), sellers = st.fb.filter(f => f.action === 'hide_seller' && f.seller_id);
  const held = [...st.cover.values()].reduce((n, x) => n + (x.counts?.held_back || 0), 0);
  const full = st.profiles.length >= access.limit;
  return (
    <View style={{ gap: 12 }}>
      {st.profiles.map(p => (
        <View key={p.id} testID="hunt-profile" style={{ gap: 4 }}>
          <T w="semi">{p.name}{p.enabled ? '' : ' · paused'}</T>
          <T size={12} mute>{summary(p)}</T>
          <T size={12} mute>{p.enabled ? coverageLine(st.cover.get(p.id)) : 'Paused: not being searched.'}</T>
          <View style={wrap}>
            <Button small ghost disabled={busy} onPress={() => setEdit(p.id)}>Edit</Button>
            <Button small ghost disabled={busy} onPress={() => run(() => supabase.from('hunting_profiles').update({ enabled: !p.enabled }).eq('id', p.id))}>{p.enabled ? 'Pause' : 'Resume'}</Button>
            <Button small ghost disabled={busy} onPress={() => run(() => supabase.from('hunting_profiles').delete().eq('id', p.id), 'Hunt removed')}>Remove</Button>
          </View>
        </View>))}
      {!st.profiles.length ? <T mute>Tell OneMate what you collect and it keeps looking. Start with a template, or your watchlist.</T> : null}
      <View style={wrap}>
        <Button small disabled={busy || full} onPress={() => setEdit('new')}>New hunt</Button>
        <Button small ghost disabled={busy} onPress={() => run(load)}>Refresh</Button>
      </View>
      {full && !access.pro ? <Note action="See Pro" onAction={() => goPro('hunter')}>{`Free accounts have ${access.limit} hunt${access.limit === 1 ? '' : 's'} and a preview of the results. Pro has more hunts and shows every result.`}</Note> : null}
      {held > 0 ? <Note action={access.pro ? undefined : 'See Pro'} onAction={() => goPro('hunter')}>{`${held} more result${held === 1 ? '' : 's'} found for your hunts ${held === 1 ? 'is' : 'are'} shown with Pro.`}</Note> : null}
      {st.profiles.length ? <>
        <Choice label="Inbox" value={tab} options={TABS} onChange={v => { setTab(v); setLimit(5); }} />
        {['bought', 'hidden'].includes(tab) ? null : <Choice label="Sort" value={sort} options={SORTS} onChange={setSort} />}
        {tab === 'bought' ? <T size={13}>{`Self-reported: ${log.n} purchase${log.n === 1 ? '' : 's'}, ${aud(log.paid)} paid.${log.valued ? ` Against the market value on the day (${log.valued} with one): ${aud(log.saved)}.` : ''}`}</T> : null}
        {tab !== 'bought' ? rows.slice(0, limit).map(r => <Listing key={r.id} row={r} busy={busy} act={act} />) : null}
        {tab !== 'bought' && rows.length > limit ? <Button small ghost onPress={() => setLimit(limit + 5)}>Show more</Button> : null}
        {old.map(o => (
          <View key={o.id || o.listing_id} style={{ borderTopWidth: 1, borderTopColor: c.line, paddingTop: 10, gap: 4 }}>
            <T size={13}>{tab === 'bought' ? `${o.printing_key} · ${aud(Number(o.amount) + Number(o.postage || 0))} paid · ${o.bought_on}` : `${o.snapshot?.card?.name || o.listing_id} · ${aud(o.snapshot?.money?.total)} when saved · no longer in the latest results`}</T>
            <Button small ghost disabled={busy} onPress={() => run(() => supabase.from(tab === 'bought' ? 'hunt_purchases' : 'hunt_saved').delete().eq('listing_id', o.listing_id))}>Remove record</Button>
          </View>))}
        {!rows.length && !old.length ? <T mute testID="hunt-empty">{tab === 'top' ? (everything.length ? 'No verified deals for your hunts right now. Listings that fit without a verified saving are under Matches.' : 'No results for your hunts yet. Each hunt above says what the latest search found.') : 'Nothing here.'}</T> : null}
      </> : null}
      {sellers.length ? <View style={wrap}>{sellers.map(f => <Button small ghost key={f.id} disabled={busy} onPress={() => run(() => supabase.from('hunt_feedback').delete().eq('id', f.id))}>{`Unhide ${f.seller_id}`}</Button>)}</View> : null}
      {st.fb.length ? <View style={wrap}>
        <Button small ghost disabled={busy} onPress={() => setForget(!forget)}>{forget ? 'Cancel' : 'Reset my feedback'}</Button>
        {forget ? <Button small danger disabled={busy} onPress={() => run(() => supabase.rpc('hunt_reset_learning'), 'Feedback cleared').then(() => setForget(false))}>Delete everything I dismissed, reported or hid</Button> : null}
      </View> : null}
      <T mute size={12}>Results come from OneMate's shared eBay searches, checked on the server and saved to your account. They are not every listing on eBay. No alerts are sent yet.</T>
      <BetaNote what="Deal Hunter" />
    </View>
  );
}

export function DealHunter() {
  const d = useData(), plan = usePlan(d.session);
  const uid = d.session?.user?.id || null;
  const [access, setAccess] = useState(null), [open, setOpen] = useState(false);
  useEffect(() => {
    let on = true;
    setAccess(null); setOpen(false);
    if (!supabase || !uid) return undefined;
    supabase.rpc('hunt_access').then(r => { if (on) setAccess(r.error ? { missing: true } : r.data); }, () => {});
    return () => { on = false; };
  }, [uid]);
  if (!uid || !access) return null;
  if (access.missing) return plan.owner ? <Panel title="Deal Hunter"><T mute size={13}>One step first: run supabase/2026-12-20b-deal-hunter.sql in Supabase. Only you can see this note.</T></Panel> : null;
  if (!access.allowed) return null;
  return (
    <Panel title="Deal Hunter" style={{ gap: 10 }}>
      <T mute size={13}>Tell us what you collect. We'll keep looking.</T>
      <Button small ghost onPress={() => setOpen(!open)}>{open ? 'Close' : access.used ? 'Open my hunts' : 'Find deals for me'}</Button>
      {open ? <Workspace key={uid} uid={uid} access={access} /> : null}
    </Panel>
  );
}

// Shared pieces of the trade desk screens (18 Dec 2026): the step tracker, the fee table, the rules with their
// tick box, a strip of cards, the "pick from your collection" sheet and the packing slip. See src/desk.js.
import React, { useMemo, useState } from 'react';
import { Image, Pressable, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { clean, useData } from './data';
import { useTheme } from './theme';
import { Button, CardArt, Chip, SearchBar, Sheet, T } from './ui';
import { HScroll } from './hscroll';
import { ProTag } from './buy';
import { emit } from './bus';
import { CAP, CONSIGN_MIN, CUT, CUT_MIN, CUT_PRO, FACES, FEE_TIERS, POST_DAYS, UNSOLD_DAYS, dollars, photoOf, tierWords } from './desk';
import { deskPhotoUrl } from './deskphotos';

// Where it's up to: dots joined by a line, the current step named underneath. steps = [[id, label]], at = index (-1 = stopped)
export function Steps({ steps, at, stopped }) {
  const c = useTheme();
  const on = i => !stopped && i <= at;
  return (
    <View accessibilityRole="progressbar" accessibilityLabel={stopped || `Step ${Math.max(at, 0) + 1} of ${steps.length}: ${steps[Math.max(at, 0)]?.[1]}`} style={{ flexDirection: 'row' }}>
      {steps.map(([id, label], i) => (
        <View key={id} style={{ flex: 1, alignItems: 'center', gap: 6 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch' }}>
            <View style={{ flex: 1, height: 2, backgroundColor: i === 0 ? 'transparent' : on(i) ? c.brand : c.line }} />
            <View style={{ width: 12, height: 12, borderRadius: 6, borderWidth: 2, borderColor: on(i) ? c.brand : c.line, backgroundColor: !stopped && i < at ? c.brand : 'transparent' }} />
            <View style={{ flex: 1, height: 2, backgroundColor: i === steps.length - 1 ? 'transparent' : on(i + 1) ? c.brand : c.line }} />
          </View>
          <T size={11} w={i === at && !stopped ? 'semi' : undefined} mute={!(i === at && !stopped)} numberOfLines={1}>{label}</T>
        </View>
      ))}
    </View>
  );
}

// "being tested" under a desk screen's title, with the way to tell us something's wrong
export function DeskBeta({ what, style }) {
  const c = useTheme();
  return (
    <View testID="beta-note" style={[{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8, rowGap: 2 }, style]}>
      <T mute size={12} style={{ flexShrink: 1 }}>{`${what} being tested with a few accounts before opening to everyone.`}</T>
      <Pressable onPress={() => emit('feedback')} accessibilityRole="button" hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
        <T w="medium" size={12} style={{ color: c.accent }}>Tell us what’s unclear</T><Ionicons name="chevron-forward" size={12} color={c.accent} />
      </Pressable>
    </View>
  );
}

// a tick box with its sentence (the rules have to be agreed before a trade or a consignment)
export function Tick({ on, onChange, children }) {
  const c = useTheme();
  return (
    <Pressable onPress={() => onChange(!on)} accessibilityRole="checkbox" accessibilityState={{ checked: !!on }} hitSlop={6}
      style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10, minHeight: 44, paddingVertical: 4 }}>
      <View style={{ width: 22, height: 22, borderRadius: 5, borderWidth: 1.5, borderColor: on ? c.brand : c.mute, backgroundColor: on ? c.brand : 'transparent', alignItems: 'center', justifyContent: 'center', marginTop: 1 }}>
        {on ? <Ionicons name="checkmark" size={16} color={c.onBrand} /> : null}
      </View>
      <T size={13.5} style={{ flex: 1, lineHeight: 19 }}>{children}</T>
    </Pressable>
  );
}

// Verified trade fees: one row per value band, what you pay and what a member pays. mine = your own value, to mark your row.
export function FeeTable({ mine, pro, postFee }) {
  const c = useTheme();
  const at = mine == null ? -1 : FEE_TIERS.findIndex(t => mine < t[0]);
  return (
    <View style={{ gap: 2 }}>
      <View style={{ flexDirection: 'row', paddingVertical: 4 }}>
        <T mute size={12} style={{ flex: 1 }}>Value of the cards you send</T>
        <T mute size={12} style={{ width: 62, textAlign: 'right' }}>Fee</T>
        <View style={{ width: 62, alignItems: 'flex-end' }}><ProTag /></View>
      </View>
      {FEE_TIERS.map((t, i) => (
        <View key={t[0]} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 7, paddingHorizontal: 8, marginHorizontal: -8, borderRadius: 6, backgroundColor: i === at ? c.soft : 'transparent' }}>
          <T size={13.5} style={{ flex: 1 }}>{tierWords(t)}</T>
          <T size={13.5} w={i === at && !pro ? 'bold' : undefined} mute={i === at && pro} style={{ width: 62, textAlign: 'right', fontVariant: ['tabular-nums'] }}>{dollars(t[1])}</T>
          <T size={13.5} w={i === at && pro ? 'bold' : undefined} style={{ width: 62, textAlign: 'right', fontVariant: ['tabular-nums'], color: c.brand }}>{dollars(t[2])}</T>
        </View>
      ))}
      <T mute size={12} style={{ marginTop: 4 }}>{`Each trader pays their own fee${postFee ? `, plus ${dollars(postFee)} tracked postage for the parcel coming back to them` : ', plus tracked postage for the parcel coming back to them'}.`}</T>
    </View>
  );
}

const Rule = ({ icon, children }) => {
  const c = useTheme();
  return <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}><Ionicons name={icon} size={16} color={c.mute} style={{ marginTop: 2 }} /><T size={13} style={{ flex: 1, lineHeight: 19 }}>{children}</T></View>;
};
// The rules in short. The full terms are still a draft; these are the points both sides agree to in the app.
export function TradeRules() {
  return (
    <View style={{ gap: 8 }}>
      <Rule icon="swap-horizontal">Cards for cards only. No money passes between the two of you.</Rule>
      <Rule icon="cube-outline">{`Both of you post tracked to OneMate within ${POST_DAYS} days of paying. Cards are yours, and your risk, until we sign for them.`}</Rule>
      <Rule icon="shield-checkmark-outline">We check every card against its listing: genuine, the right version and language, condition as described. We film every parcel being opened. It’s a careful check by a person, not a grading service.</Rule>
      <Rule icon="alert-circle-outline">If a card’s condition isn’t as described, the other trader chooses: go ahead, or cancel and everything goes back. If a card isn’t genuine, isn’t the one listed, or we can’t be sure, the trade stops. The trader whose card failed pays the return postage and keeps no refund.</Rule>
      <Rule icon="camera-outline">Cards worth A$50 or more need a photo of the front and back. The other trader and OneMate see them, and we compare them with the card that arrives.</Rule>
      <Rule icon="time-outline">If one of you doesn’t post in time, the trade is cancelled, the other’s cards go back free and their fee is refunded.</Rule>
      <Rule icon="lock-closed-outline">{`Up to ${dollars(CAP)} a side for now. Once we’ve sent the cards on, the swap is final.`}</Rule>
    </View>
  );
}
export function ConsignRules({ pro }) {
  return (
    <View style={{ gap: 8 }}>
      <Rule icon="pricetag-outline">{`We keep ${Math.round(CUT * 100)}% of the sale price (${Math.round(CUT_PRO * 100)}% for Pro members), ${dollars(CUT_MIN)} at least. ${pro ? 'You’re a member, so it’s 10% for you.' : ''}`.trim()}</Rule>
      <Rule icon="cube-outline">{`For cards worth ${dollars(CONSIGN_MIN)} to ${dollars(CAP)}. You post it tracked to us; we don’t list a card until we’re holding it and it has passed our check.`}</Rule>
      <Rule icon="person-outline">The card stays yours until a buyer pays. You set the lowest price you’ll take and we never sell under it.</Rule>
      <Rule icon="time-outline">{`Not sold after ${UNSOLD_DAYS} days: lower your price, or have it posted back at your cost. You can take an unsold card back any time.`}</Rule>
      <Rule icon="cash-outline">We pay you by bank transfer about 7 days after the buyer gets it, and email you for your account details then (never typed into the app).</Rule>
    </View>
  );
}

// a row of small cards with names: items = [{ id, card, name, num, qty, cond, lang }]
export function CardStrip({ items, width = 58, max = 12 }) {
  const list = items || [];
  if (!list.length) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {list.slice(0, max).map(x => (
        <Pressable key={x.id} onPress={() => x.card && router.push({ pathname: '/card/[k]', params: { k: x.card } })} accessibilityRole="button" accessibilityLabel={clean(x.name)} style={{ width, gap: 2 }}>
          <CardArt k={x.card} num={x.num} width={width} qty={x.qty > 1 ? x.qty : undefined} noZoom />
          <T size={10.5} numberOfLines={1}>{clean(x.name)}</T>
          {x.cond && x.cond !== 'Raw' ? <T size={10} mute numberOfLines={1}>{x.cond}</T> : null}
        </Pressable>
      ))}
      {list.length > max ? <View style={{ width, justifyContent: 'center' }}><T mute size={12}>{`+${list.length - max} more`}</T></View> : null}
    </View>
  );
}

// Pick cards from your own collection (several, or one with `single`). picked = owned ids already chosen.
export function PickCards({ open, onClose, onDone, picked, single, title = 'Pick from your collection', minValue, from, one, verb = 'send' }) {   // from = someone else's cards; one = one copy of each (28 Dec 2026, offers)
  const d = useData(), c = useTheme();
  const { width } = useWindowDimensions();
  const [q, setQ] = useState(''), [group, setGroup] = useState(null);
  const [sel, setSel] = useState(() => new Set(picked || []));
  React.useEffect(() => { if (open) setSel(new Set(picked || [])); }, [open]);
  const live = useMemo(() => (from || d.owned || []).filter(o => o.status !== 'sold' && o.card && o.kind !== 'Sealed').sort((a, b) => (d.unitAt(b, 0) || 0) - (d.unitAt(a, 0) || 0)), [from, d.owned]);
  const groups = useMemo(() => (from ? [] : [...new Set(live.map(o => o.group || 'Other'))]), [live]);
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return live.filter(o => (!group || (o.group || 'Other') === group) && (!s || `${clean(o.name)} ${o.num || d.card(o.card)?.num || ''}`.toLowerCase().includes(s))).slice(0, 150);
  }, [live, q, group]);
  const [gridW, setGridW] = useState(0);
  const inner = gridW || Math.min(width, 560) - 36, gap = 10, cw = Math.floor((inner - gap * 2) / 3);
  const total = live.filter(o => sel.has(o.id)).reduce((n, o) => n + (d.unitAt(o, 0) || 0) * (one ? 1 : Number(o.qty) || 1), 0);
  const tap = o => {
    if (single) { onDone([o.id]); return; }
    setSel(s => { const n = new Set(s); if (n.has(o.id)) n.delete(o.id); else n.add(o.id); return n; });
  };
  return (
    <Sheet open={open} onClose={onClose} title={title}
      header={<>
        <SearchBar value={q} onChangeText={setQ} placeholder="Name or card number" />
        {groups.length > 1 ? <HScroll keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8 }}>
          <Chip on={!group} onPress={() => setGroup(null)}>All</Chip>
          {groups.map(g => <Chip key={g} on={group === g} onPress={() => setGroup(group === g ? null : g)}>{g}</Chip>)}
        </HScroll> : null}
      </>}
      footer={single ? null : <Button disabled={!sel.size && !one} onPress={() => onDone([...sel])}>{sel.size ? `Use ${sel.size} ${sel.size === 1 ? 'card' : 'cards'} · about ${d.aud(total)}` : one ? 'Use no cards' : `Tap the cards you’ll ${verb}`}</Button>}>
      {!live.length ? <T mute size={13.5}>{from ? 'Nothing else to pick from.' : 'No cards in your collection yet. Add the cards you want to send first.'}</T>
        : !list.length ? <T mute size={13.5}>Nothing matches.</T> : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap }} onLayout={e => setGridW(Math.round(e.nativeEvent.layout.width))}>
          {list.map(o => {
            const x = d.card(o.card), on = sel.has(o.id), val = d.unitAt(o, 0) || 0, low = minValue != null && val < minValue;
            return (
              <Pressable key={o.id} onPress={() => !low && tap(o)} accessibilityRole="button" accessibilityState={{ selected: on, disabled: low }} accessibilityLabel={clean(o.name)} style={{ width: cw, gap: 4, opacity: low ? 0.4 : 1 }}>
                <View style={{ borderRadius: 8, borderWidth: 2, borderColor: on ? c.brand : 'transparent', padding: 2 }}>
                  <CardArt k={o.card} photo={from ? null : d.ownPhoto(o)} num={o.num || x?.num} width={cw - 8} qty={Number(o.qty) || 1} noZoom />
                  {on ? <View style={{ position: 'absolute', top: 6, right: 6, width: 22, height: 22, borderRadius: 11, backgroundColor: c.brand, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="checkmark" size={15} color={c.onBrand} /></View> : null}
                </View>
                <T size={12} w="semi" numberOfLines={1}>{clean(o.name)}</T>
                <T mute size={11.5} numberOfLines={1}>{low ? `Under ${dollars(minValue)}` : [o.num || x?.num, o.cond && o.cond !== 'Raw' ? o.cond : null, d.aud(val)].filter(Boolean).join(' · ')}</T>
              </Pressable>
            );
          })}
        </View>
      )}
    </Sheet>
  );
}

// Front and back photos of one card. onAdd(face) = you can add or change them; without it they're only shown.
export function CardPhotos({ v, side, item, onAdd, busy }) {
  return (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      {FACES.map(([face, label]) => <DeskPhoto key={face} name={`${clean(item.name)}, ${label.toLowerCase()}`} label={label} path={photoOf(v, side, item.id, face)?.path} onAdd={onAdd && !busy ? () => onAdd(face) : null} adds={!!onAdd} />)}
    </View>
  );
}
function DeskPhoto({ path, label, name, onAdd, adds }) {
  const c = useTheme();
  const { height } = useWindowDimensions();
  const [url, setUrl] = useState(null), [open, setOpen] = useState(false);
  React.useEffect(() => { let on = true; setUrl(null); if (path) deskPhotoUrl(path).then(u => { if (on) setUrl(u); }); return () => { on = false; }; }, [path]);
  if (!path && !adds) return null;
  const wait = !path && !onAdd;          // another photo is still being saved: say so, rather than ignore the tap
  return (
    <>
      <Pressable onPress={() => (path ? setOpen(true) : onAdd && onAdd())} accessibilityRole="button" disabled={wait} accessibilityState={{ disabled: wait }} accessibilityLabel={path ? `Photo of ${name}` : `Add photo of ${name}`}
        style={{ opacity: wait ? 0.5 : 1, width: 58, height: 78, borderRadius: 6, borderWidth: 1, borderStyle: path ? 'solid' : 'dashed', borderColor: path ? c.line : c.mute, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', gap: 2, backgroundColor: c.soft }}>
        {url ? <Image source={{ uri: url }} style={{ width: '100%', height: '100%' }} resizeMode="cover" /> : <><Ionicons name={path ? 'image-outline' : 'camera-outline'} size={18} color={c.mute} /><T mute size={11}>{wait ? 'Saving…' : label}</T></>}
      </Pressable>
      <Sheet open={open} onClose={() => setOpen(false)} title={name} footer={onAdd ? <Button ghost icon="camera-outline" onPress={() => { setOpen(false); onAdd(); }}>Change this photo</Button> : null}>
        {url ? <Image source={{ uri: url }} style={{ width: '100%', height: Math.min(560, height * 0.62) }} resizeMode="contain" accessibilityLabel={name} /> : <T mute>Couldn’t load the photo.</T>}
      </Sheet>
    </>
  );
}

// What to write on and put in the parcel. address = our posting address (only sent once it's needed).
export function PackingSlip({ id, address, items, by }) {
  const c = useTheme();
  const when = by ? new Date(by).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' }) : null;
  return (
    <View testID="packing-slip" style={{ borderRadius: 10, borderWidth: 1, borderStyle: 'dashed', borderColor: c.mute, padding: 14, gap: 10 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <T mute size={11.5} style={{ letterSpacing: 0.8 }}>PACKING SLIP</T>
        <T mono w="bold" size={15}>{id}</T>
      </View>
      <View>
        <T mute size={12}>Post to</T>
        {address ? <T w="semi" size={14.5} selectable style={{ lineHeight: 21 }}>{address}</T> : <T size={13.5}>We’ll email you the address to post to.</T>}
      </View>
      <View style={{ gap: 3 }}>
        <T mute size={12}>{`In the parcel (${(items || []).reduce((n, x) => n + (x.qty || 1), 0)})`}</T>
        {(items || []).map(x => <T key={x.id} size={13} numberOfLines={1}>{`${x.qty > 1 ? x.qty + '× ' : ''}${clean(x.name)}${x.num ? ' · ' + x.num : ''}${x.cond && x.cond !== 'Raw' ? ' · ' + x.cond : ''}${x.lang && x.lang !== 'EN' ? ' · ' + x.lang : ''}`}</T>)}
      </View>
      <View style={{ gap: 3 }}>
        <T mute size={12}>How to pack</T>
        <T size={13} style={{ lineHeight: 19 }}>{`Each card in a toploader or card saver, in a rigid mailer. Write ${id} on a note inside. Send it tracked and keep the receipt.`}</T>
      </View>
      {when ? <T size={13} w="semi" style={{ color: c.gold }}>{`Post by ${when}`}</T> : null}
    </View>
  );
}

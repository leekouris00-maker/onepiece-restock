import { uniquePicture } from '../src/printingSafety';
// Check a deal (16 Dec 2026, Pro only): paste an eBay link, or the title and price of a listing anywhere else, and
// get Good buy / Fair / Overpriced / Can't tell with every number behind it. The reading and the maths are in
// src/dealcheck.js, on the deals feed's own rules and prices (deal_check.json, written by deal_check_data.py).
// eBay links are read by the check-deal function (supabase/functions/check-deal), because the eBay keys can't sit
// in the app; each check is counted by supabase/2026-12-16-deal-checks.sql (30 a day).
// 17 Dec 2026: testers only while it's being tested (src/beta.jsx, supabase/2026-12-17-testers.sql). Not a Pro perk
// for now: anyone else who opens this page is told it isn't open yet.
// 1 Jan 2027 (Lee: "you can just fill out what the item is, then the price you found it at and our database tells you
// whether it's a reasonable price ... It should also include boxes. Any sealed products"): the page opens on "Pick
// the item": search our catalogue (English and Japanese cards, sealed products), tap the exact one, type the price.
// No title to read, so no language or printing to guess. Pasting a link or a title is the second tab, as it was.
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { supabase, useData } from '../src/data';
import { useTheme } from '../src/theme';
import { Image } from 'expo-image';
import { Button, CardArt, Chip, Field, Note, Panel, Sheet, T } from '../src/ui';
import { Screen } from '../src/screen';
import { ProNote, goPro, lockedFor } from '../src/buy';
import { openBuy, usePlan } from '../src/earn';
import { BetaNote, useTester } from '../src/beta';
import { SEALED_KINDS, fromEbay, fromPick, fromText, parseInput, verdict, verdictPicked, verdictWord, versionWords } from '../src/dealcheck';
import { searchCards, versionTag } from '../src/find';
import { PictureMatcher, canMatch, lookAtListing } from '../src/cardlook';
import { DealBuyingGuide } from '../src/marketintel';
import { getFile } from '../src/files';

export const DAILY = 30;
// The function's name in Supabase. Lee deployed it from the dashboard on 16 Dec 2026 and Supabase named it
// "smooth-task"; the code is supabase/functions/check-deal/index.ts.
const FUNCTION = 'smooth-task';
let file = null, loadedHour = -1;
export const loadCheckData = () => {
  const hour = Math.floor(Date.now() / 36e5);
  if (file && loadedHour === hour) return file;
  loadedHour = hour;
  file = getFile('deal_check.json?h=' + Math.floor(Date.now() / 36e5)).then(r => (r.ok ? r.json() : null)).catch(() => null)
  .then(j => {
    if (j?.rules && j.cards) return j;
    if (loadedHour === hour) file = null;
    return null;
  });
  return file;
};

const A = (v, dp) => (v == null ? '–' : 'A$' + Number(v).toLocaleString('en-AU', { minimumFractionDigits: dp ?? (Number(v) % 1 ? 2 : 0), maximumFractionDigits: 2 }));
const LANG = { en: 'English', ja: 'Japanese' };
const tidy = n => String(n || '').replace(/\s*\((?:\d{3})\)/, '');
// a catalogue card or sealed product -> what the checker is told was picked (src/dealcheck.js verdictPicked)
export const canPick = x => !!x && /^[tj]:/.test(String(x.k || '')) && !x.mine;
export function pickOf(x, cat) {
  const sealed = x.t === 'sealed', set = cat?.byId?.[x.g], fx = cat?.meta?.fx || 1.5;
  return { k: x.k, name: tidy(x.n), num: x.num || '', lang: x.jp ? 'ja' : 'en', sealed,
    sub: sealed ? (set?.name || 'Sealed product') : [x.num, versionTag(cat, x)].filter(Boolean).join(' · '),
    market: x.m != null && !x.jp ? Math.round(x.m * fx * 100) / 100 : null };
}
// a picked check is saved as "pick:<app key>|<name>" so "Checked by you" can open it again
const PICKED = /^pick:([tj]:[^|]+)\|(.*)$/;

// Step 1 of a picked check: find the item. value: the pick, or null while searching.
function PickItem({ value, onPick }) {
  const d = useData(), c = useTheme();
  const [find, setFind] = useState('');
  const found = React.useMemo(() => (find.trim().length >= 2 && d.index ? searchCards(d.index, find, 60).filter(canPick).slice(0, 8) : []), [find, d.index]);
  if (value) return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, borderRadius: 12, borderWidth: 1, borderColor: c.line, backgroundColor: c.panel }} testID="pick-chosen">
      <CardArt k={value.k} width={44} noZoom />
      <View style={{ flex: 1, minWidth: 0 }}>
        <T w="semi" size={14.5} numberOfLines={2}>{value.name}</T>
        <T mute size={12} numberOfLines={1}>{value.sealed ? `Sealed · ${value.sub}` : `${value.sub}${value.lang === 'ja' && !/japanese/i.test(value.sub) ? ' · Japanese' : ''}`}</T>
      </View>
      <Pressable onPress={() => onPick(null)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Pick a different item" testID="pick-change"><T size={13} w="semi" style={{ color: c.brand }}>Change</T></Pressable>
    </View>
  );
  return (
    <View style={{ gap: 6 }}>
      <Field label="What is it?" value={find} onChangeText={setFind} autoCapitalize="none" autoCorrect={false} placeholder="Card name or number, or a box: op13 booster box" testID="pick-input" style={{ flexBasis: 'auto' }} />
      {found.map(x => {
        const p = pickOf(x, d.cat);
        return (
          <Pressable key={x.k} onPress={() => { setFind(''); onPick(p); }} accessibilityRole="button" accessibilityLabel={`${p.name}, ${p.sealed ? 'sealed' : LANG[p.lang]}, ${p.sub}`} testID="pick-row"
            style={({ pressed, hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 6, paddingHorizontal: 8, borderRadius: 8, opacity: pressed ? 0.6 : 1, backgroundColor: hovered ? c.raise : 'transparent' })}>
            <CardArt k={x.k} width={36} noZoom />
            <View style={{ flex: 1, minWidth: 0 }}>
              <T size={14.5} w="medium" numberOfLines={1}>{p.name}</T>
              <T mute size={12} numberOfLines={1}>{p.sub}</T>
            </View>
            <T mute size={11.5} w="semi">{p.sealed ? 'SEALED' : p.lang === 'ja' ? 'JP' : 'EN'}</T>
          </Pressable>
        );
      })}
      {find.trim().length >= 2 && !found.length ? <T mute size={13}>{d.index ? 'Nothing in our catalogue matches that. Try the card number, like OP05-119, or paste the listing instead.' : 'Loading the catalogue…'}</T> : null}
    </View>
  );
}
const ago = t => { const m = Math.max(0, Math.round((Date.now() - new Date(t).getTime()) / 6e4)); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`; };

// what the server said when it wouldn't read a listing -> what to tell the member
const SORRY = {
  limit: `That’s ${DAILY} checks in the last day, which is the limit. Try again later.`,
  gone: 'eBay says that listing has ended or been removed.',
  options: 'That listing has a menu of cards at different prices, so it has no single price. Paste the title of the card you want with its price instead.',
  price: 'That listing isn’t priced in Australian dollars for delivery here, so we can’t work out what it costs you. Paste the title and the price you’d pay instead.',
  ebay: 'We couldn’t read that listing from eBay just now. Try again, or paste its title and price instead.',
  setup: 'Reading eBay links isn’t switched on yet. Paste the listing’s title and price instead.',
  short: 'We couldn’t follow that short eBay link. Open the listing in your browser and copy its full link (it has a long number in it), or paste the title and price.',
  page: 'That eBay link isn’t one listing. Open the listing itself and copy its link, or paste the title and price.',
  signin: 'Sign in to check a deal.',
  beta: 'The Deal Checker is still being tested and isn’t open on your account yet.',
};

function Line({ label, value, sub, tone }) {
  const c = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 10, borderTopWidth: 1, borderTopColor: c.line }}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T size={14}>{label}</T>
        {sub ? <T mute size={12} style={{ marginTop: 1 }}>{sub}</T> : null}
      </View>
      <T w="semi" size={15} style={tone ? { color: tone } : null}>{value}</T>
    </View>
  );
}

// The answer. r: verdict() result, x: the listing it was made from
export function Result({ r, x, onLang, onPick, onPost, pic }) {
  const c = useTheme();
  const [choose, setChoose] = useState(false);
  const [postage, setPostage] = useState('');
  x = r.listing || x;          // the listing as judged (with postage the member entered, if any)
  const many = r.versions && r.versions.length > 1;
  const tone = r.v === 'good' ? c.up : r.v === 'over' ? c.down : r.v === 'fair' ? c.ink : c.mute;
  const from = r.worthFrom === 'going' ? 'what established sellers ask' : 'what it sells for';
  const head = r.v === 'nocard' ? (r.why === 'no card number' ? 'We couldn’t find a card number, like OP05-119. Add it to the text and check again.' : 'There’s more than one card number here. Check one card at a time.')
    : r.v === 'good' ? `${A(r.diff)} under ${from} (${Math.round(r.pct)}% under)`
    : r.v === 'over' ? `${A(Math.abs(r.diff))} over ${from} (${Math.round(Math.abs(r.pct))}% over)`
    : r.v === 'fair' ? (r.diff >= 0 ? `${A(r.diff)} under ${from}: about the going rate` : `${A(Math.abs(r.diff))} over ${from}: about the going rate`)
    : r.why === 'ambiguous' ? (many ? 'Choose the printing' : r.confirm ? 'Is this the card?' : 'These printings can’t be told apart yet')
    : r.why === 'photo' ? 'The photo shows another printing'
    : r.why === 'conflict' ? 'Pick the language'
    : r.why === 'delivery' ? (r.needPost ? 'Enter the postage' : 'Delivered price unavailable')
    : r.why === 'nosales' && r.askingOnly ? 'No sold price yet: asking prices only'
    : r.why === 'stale' ? 'Price list needs updating'
    : r.why === 'cheap' ? 'Too cheap to trust' : r.why === 'flag' ? 'Not one clean, raw card' : r.why === 'unknown' && r.card?.picked ? (r.card.sealed ? 'No checked sales of this product yet' : 'No checked sales of this card yet')
    : r.why === 'version' || r.why === 'printing' || r.why === 'unknown' ? 'We can’t price this exact version' : r.why === 'language' ? 'Pick the language' : 'Not enough sales to judge it';
  const card = r.card;
  const thing = card?.sealed ? 'product' : 'card';
  return (
    <Panel lit style={{ marginTop: 16, gap: 0 }}>
      <View accessibilityRole="summary" accessibilityLabel={`${verdictWord(r)}. ${head}`} testID="verdict">
        <T caps mute size={11}>Verdict</T>
        <T w="semi" size={34} style={{ color: tone, marginTop: 2 }}>{verdictWord(r)}</T>
        <T size={15} style={{ marginTop: 4 }}>{head}</T>
      </View>
      {card ? (
        <View style={{ marginTop: 14, paddingVertical: 10, borderTopWidth: 1, borderTopColor: c.line, gap: 10 }}>
          {/* 16 Dec 2026 (Lee: "Got the card wrong"): the listing's photo beside our picture, so a wrong match is seen at once */}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            {x && x.image ? <View style={{ alignItems: 'center', gap: 3 }}>
              <Image source={{ uri: String(x.image).replace('s-l225', 's-l500') }} style={{ width: 64, height: 89, borderRadius: 4, backgroundColor: c.raise }} contentFit="cover" accessibilityLabel="The listing’s photo" />
              <T mute size={10.5}>Listing</T>
            </View> : null}
            {card.k && card.known ? <Pressable onPress={() => router.push({ pathname: '/card/[k]', params: { k: card.k } })} accessibilityRole="link" accessibilityLabel="Card prices" style={{ alignItems: 'center', gap: 3 }}>
              <CardArt k={card.k} width={64} noZoom />
              <T mute size={10.5}>Our card</T>
            </Pressable> : null}
            <View style={{ flex: 1, minWidth: 0 }}>
              <T w="semi" size={15} numberOfLines={2}>{card.name ? card.name.replace(/\s*-\s*[A-Z]+\d*-\d+/, '') : card.num}</T>
              {card.picked ? <T mute size={12.5}>{card.sealed ? `${SEALED_KINDS[card.kind] || 'Sealed product'} · English` : [card.sub, card.lang === 'ja' && !/japanese/i.test(card.sub) ? 'Japanese' : null].filter(Boolean).join(' · ')}</T>
                : <T mute size={12.5} mono>{card.num} · {LANG[card.lang]} · {versionWords(card.tags)}</T>}
              {r.picked && r.picked.set ? <T mute size={12} numberOfLines={1}>{r.picked.set}</T> : null}
              <T mute size={12} style={{ marginTop: 1 }}>{card.picked ? 'Picked by you from our catalogue' : card.by === 'ebay' ? 'Language from the listing’s details' : card.by === 'title' ? 'Language from the title' : card.by === 'seller' ? 'Language from where the seller is' : card.by === 'you' ? 'Language picked by you' : 'Language assumed'}</T>
            </View>
          </View>
          {/* 16 Dec 2026: picture matching (src/artmatch.js): the listing's photo against every printing of this number */}
          {pic && pic.status === 'busy' ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }} testID="pic-busy"><ActivityIndicator size="small" color={c.mute} /><T mute size={12.5}>Comparing the listing’s photo with our pictures…</T></View>
            : r.photo && r.photo.ok ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }} testID="pic-ok"><Ionicons name="checkmark-circle" size={17} color={c.up} /><T size={13} style={{ flex: 1 }}>{`The photo matches our picture of this card${r.photo.shared > 1 ? ` (${r.photo.shared} printings share this artwork)` : ''}`}</T></View>
            : r.photo && r.photo.other ? null
            : pic && (pic.status === 'unsure' || pic.status === 'none') ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }} testID="pic-unsure"><Ionicons name="help-circle-outline" size={17} color={c.mute} /><T mute size={12.5} style={{ flex: 1 }}>We couldn’t match the photo to our pictures. Compare them yourself before you buy.</T></View>
            : null}
          {/* 20 Dec 2026: one printing, but the photo couldn't confirm it (always so in the iPhone app, which has no
              picture matching): the member looks at our picture and confirms, the same as picking from several */}
          {r.confirm ? (
            <Pressable onPress={() => onPick(r.confirm)} accessibilityRole="button" accessibilityLabel="Yes, this is the card" testID="confirm-version"
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, borderRadius: 8, backgroundColor: c.raise }}>
              <CardArt k={r.confirm} width={48} noZoom />
              <T size={13} style={{ flex: 1 }}>{`${r.versions[0].name || card.num}: we couldn’t match the listing’s photo to our picture. `}<T size={13} w="semi" style={{ color: c.brand }}>Yes, this is the card</T></T>
            </Pressable>
          ) : null}
          {many ? (
            <Pressable onPress={() => setChoose(true)} accessibilityRole="button" accessibilityLabel="Choose the version" testID="choose-version"
              style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 8, backgroundColor: c.raise }}>
              <Ionicons name="copy-outline" size={17} color={c.brand} />
              <T size={13} style={{ flex: 1 }}>{`${r.versions.length} printings share this number. ${r.picked.how === 'you' ? 'You picked this one.' : r.picked.how === 'photo' ? 'The photo matches this one.' : r.picked.how === 'title' ? 'The title names this one.' : 'Select the matching artwork.'} `}<T size={13} w="semi" style={{ color: c.brand }}>Not the same picture? Choose</T></T>
            </Pressable>
          ) : null}
          {many ? (
            <Sheet open={choose} onClose={() => setChoose(false)} title={`Which ${card.num} is it?`}>
              <T mute size={13} style={{ paddingHorizontal: 18, paddingBottom: 6 }}>Pick the one whose picture matches the listing. The verdict is worked out again for that printing; it doesn’t use another check.</T>
              {r.versions.map(v => (
                <Pressable key={v.k} onPress={() => { setChoose(false); onPick(v.k); }} accessibilityRole="button" accessibilityLabel={`${v.name}, ${v.set}`}
                  style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 9, paddingHorizontal: 18, opacity: pressed ? 0.6 : 1, backgroundColor: v.k === card.k ? c.soft : 'transparent' })}>
                  <CardArt k={v.k} width={48} noZoom />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <T size={14.5} w="medium" numberOfLines={1}>{v.name}</T>
                    <T mute size={12} numberOfLines={1}>{v.set}</T>
                  </View>
                  <T w="semi" size={14}>{A(v.market)}</T>
                  {v.k === card.k ? <Ionicons name="checkmark" size={17} color={c.brand} /> : null}
                </Pressable>
              ))}
            </Sheet>
          ) : null}
        </View>
      ) : null}
      {r.why === 'language' || r.askLang || (card && card.by === 'guess') ? (
        <View style={{ flexDirection: 'row', gap: 8, paddingVertical: 10, borderTopWidth: 1, borderTopColor: c.line, alignItems: 'center', flexWrap: 'wrap' }}>
          <T size={13} mute style={{ marginRight: 4 }}>Which language is the card?</T>
          <Chip onPress={() => onLang('en')}>English</Chip><Chip onPress={() => onLang('ja')}>Japanese</Chip>
        </View>
      ) : null}
      {/* 20 Dec 2026: a listing that doesn't show postage used to end at "Delivered price unavailable". The member
          types what the listing charges and the check carries on, marked "Postage entered by you". */}
      {r.needPost && onPost ? (
        <View style={{ flexDirection: 'row', gap: 10, paddingVertical: 10, borderTopWidth: 1, borderTopColor: c.line, alignItems: 'flex-end' }} testID="post-entry">
          <Field label="Postage to Australia (A$)" value={postage} onChangeText={setPostage} keyboardType="decimal-pad" placeholder="0.00" testID="post-input" />
          <Button small onPress={() => { const v = Number(String(postage).replace(/[^0-9.]/g, '')); if (String(postage).trim() !== '' && Number.isFinite(v)) onPost(v); }}>Use this postage</Button>
        </View>
      ) : null}
      {r.v !== 'nocard' && x ? <Line label="Delivered to you" value={A(x.total, 2)}
        sub={[`${card?.sealed ? 'price' : 'card'} ${A(x.price, 2)}`, x.postGuess ? 'postage not shown' : x.post ? `postage ${A(x.post, 2)}${x.postBy === 'you' ? ' (entered by you)' : ''}` : x.postBy === 'you' ? 'free postage (entered by you)' : 'free postage', x.gst ? `GST ${A(x.gst, 2)}` : null, x.where ? `from ${x.where}` : null].filter(Boolean).join(' · ')} /> : null}
      {r.sold ? <Line label="Sells for" value={A(r.sold.median)} sub={`${r.sold.n} recent eBay sale${r.sold.n === 1 ? '' : 's'} of this exact ${thing}${card?.sealed ? ', sealed, one at a time' : ''}${r.sold.p25 && r.sold.p75 ? `, most between ${A(Math.round(r.sold.p25))} and ${A(Math.round(r.sold.p75))}` : ''}`} /> : null}
      {r.asking ? <Line label={r.asking.n === 1 ? 'Another established seller asks' : 'Established sellers ask from'} value={A(r.asking.low, 2)}
        sub={`${r.asking.n} other cop${r.asking.n === 1 ? 'y' : 'ies'} on eBay now, delivered${r.askingOnly ? '. For information: an asking price, not a market value' : ''}`} tone={!r.askingOnly && x && r.asking.low < x.total ? c.down : null} /> : null}
      {r.market != null && card ? <Line label={card.lang === 'ja' ? 'Other Japanese copies ask about' : 'TCGplayer market'} value={A(r.market)} sub={card.lang === 'ja' ? 'Middle asking price on eBay, delivered' : 'US market price in A$, before postage. Not used for the verdict'} /> : null}
      {r.offer ? <Line label="Try offering" value={A(r.offer)} sub={`This seller takes offers. At that price it lands about ${r.offerPct}% under ${from}`} tone={c.brand} /> : null}
      {r.seller && r.seller.ok ? <Line label="Seller" value={`${r.seller.pct}%`} sub={`${r.seller.n.toLocaleString('en-AU')} ratings`} /> : null}
      {r.flags.length ? (
        <View style={{ marginTop: 6, padding: 12, borderRadius: 8, backgroundColor: c.downDim, gap: 6 }}>
          <T w="semi" size={13} style={{ color: c.down }}>Look at {r.flags.length === 1 ? 'this' : 'these'} first</T>
          {r.flags.map(f => <T key={f} size={13}>• {f}</T>)}
        </View>
      ) : null}
      {r.notes.map(n => <T key={n} mute size={13} style={{ marginTop: 8 }}>{n}</T>)}
      {/* 20 Dec 2026: what you could pay and still resell at a profit, from the same sales the verdict used.
          Only beside a verdict: while the printing isn't confirmed (printing safety) there is no price to plan on. */}
      {r.sold && x && ['good', 'fair', 'over'].includes(r.v) ? <View style={{ marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: c.line }}><DealBuyingGuide sold={r.sold} total={x.total} /></View> : null}
      {r.v === 'good' && !r.sure && !r.flags.length ? <T mute size={13} style={{ marginTop: 8 }}>{card?.picked ? `The price is good for the ${thing} you picked. We haven’t seen the listing, so check it really is this ${thing}${card.sealed ? ' and still sealed' : ''}, and who is selling it.` : 'The price is good. We couldn’t check the seller or the photos for a listing pasted as text, so check those yourself.'}</T> : null}
      {x && x.url ? <Button ghost icon="open-outline" style={{ marginTop: 14 }} onPress={() => openBuy(x.url, card ? card.num : undefined)}>Open on eBay</Button> : null}
      <T mute size={12} style={{ marginTop: 12 }}>{card?.sealed ? 'Check the listing is this exact product, English and factory sealed.' : r.photo && r.photo.ok ? 'Only the main photo is compared, and not the card’s condition: look at every photo yourself.' : 'Check the photos show this exact version and its condition.'} A price check, not financial advice.</T>
    </Panel>
  );
}

const HOW = [
  ['Pick it or paste it', 'Pick the item from our catalogue and type the price: the exact card or sealed product is yours to choose, so nothing is guessed. Or paste an eBay link and we read the listing, its postage and its photo for you.'],
  ['The exact card', 'If several printings fit the listing, choose the artwork that matches your card. We withhold the verdict when the sales cannot be separated.'],
  ['What it really sells for', 'Recent eBay sales of that exact card: 3 or more raw copies in the last 90 days. No sales, no verdict: we say “Can’t tell” and show what sellers are asking instead.'],
  ['What it costs you', 'The card, the postage to Australia, and the 10% GST eBay adds at checkout on anything posted from overseas.'],
  ['The verdict', 'Good buy: 10% or more under what it sells for (or under what established sellers ask now, if that’s lower). Fair: within 10% either way. Overpriced: 10% or more over. 55% or more under is treated as too cheap to trust.'],
  ['The photo', 'On the website we compare the listing’s main photo with our picture of every printing of that card: hundreds of points on the artwork have to line up, then the shapes and colours have to agree. It confirms the card, switches to the printing the photo shows, or stops the verdict if the photo shows a different version from the title.'],
  ['Red flags', 'Graded, damaged, played, proxy, lots, pre-orders and magazine bundles can’t be compared with raw card prices, and sellers under 99% from 100 ratings are called out.'],
  ['Boxes and other sealed products', 'A box is judged only on sales of that same box: one, English, factory sealed. Packs, cases, Japanese boxes, opened boxes and lots are left out of its price. Where a product has no sales checked that way yet, we say “Can’t tell” and show the US market price.'],
];

export default function Check() {
  const d = useData(), c = useTheme(), plan = usePlan(d.session), tester = useTester(d.session);
  const locked = false;      // 17 Dec 2026: no Pro lock while only testers have it (was lockedFor(plan))
  const params = useLocalSearchParams();
  const [text, setText] = useState(typeof params.q === 'string' ? params.q : ''), [price, setPrice] = useState(''), [post, setPost] = useState(''), [abroad, setAbroad] = useState(false);
  // 1 Jan 2027: 'pick' (find the item in our catalogue, type the price) or 'paste' (an eBay link or a title). A link
  // or a title handed to the page (?q=) opens on paste; a card or sealed product's own page hands over ?k= and opens
  // on pick with it chosen.
  const [mode, setMode] = useState(typeof params.q === 'string' && params.q ? 'paste' : params.mode === 'paste' ? 'paste' : 'pick');
  const [pick, setPick] = useState(null);
  const startK = useRef(typeof params.k === 'string' ? params.k : null);
  useEffect(() => {
    if (!startK.current || !d.cat) return;
    const x = d.card(startK.current); startK.current = null;
    if (canPick(x)) { setMode('pick'); setPick(pickOf(x, d.cat)); }
  }, [d.cat]);
  const [data, setData] = useState(null), [busy, setBusy] = useState(false), [msg, setMsg] = useState(null);
  const [res, setRes] = useState(null);       // { r, x }
  const [pic, setPic] = useState(null);       // the picture match: null, { status: 'busy' } or matchCard()'s answer
  const picRun = useRef(0);
  const [left, setLeft] = useState(null), [mine, setMine] = useState([]);
  const last = useRef(null);
  useEffect(() => { let on = true; loadCheckData().then(j => { if (on) setData(j); }); return () => { on = false; }; }, []);
  const uid = d.session?.user?.id || null;
  const loadMine = () => {
    if (!supabase || !uid) return;
    supabase.from('deal_checks').select('id, at, src, listing, card, verdict, total, value').not('verdict', 'is', null).order('at', { ascending: false }).limit(8)
      .then(({ data: rows }) => setMine(rows || []), () => {});
  };
  useEffect(() => { setMine([]); loadMine(); }, [uid]);

  const picking = mode === 'pick';
  const parsed = picking ? null : parseInput(text);
  const isText = !!(parsed && parsed.text);
  const typed = Number(String(price).replace(/[^0-9.]/g, '')) || (isText && parsed.price) || 0;

  // Save only after any photo check completes. A newer request cancels the old result.
  useEffect(() => () => { picRun.current++; }, [uid]);
  const finish = async (id, x, opts = {}, manual = false, prices = data) => {
    const run = ++picRun.current;
    const initial = verdict(x, prices, opts);
    const card = initial.card;
    let result = initial;
    setPic(null);
    if (!manual && x.src === 'ebay' && card && !['flag', 'delivery', 'stale'].includes(initial.why)) {
      setRes(null);
      setPic({ status: 'busy' });
      const all = (card.lang === 'ja' ? d.cat?.jpList : d.cat?.list) || [];
      const ids = all.filter(c => String(c.num || '').toUpperCase() === card.num && /^[tj]:/.test(c.k) && !c.k.startsWith('t:x-')).map(c => c.k);
      const row = (initial.versions || []).map(v => v.k).filter(Boolean);
      const keys = [...new Set([...row, ...ids])];
      let m = { status: 'off' };
      if (ids.length && x.image && canMatch()) {
        try { m = await lookAtListing(x.image, keys); } catch { /* ask below */ }
      }
      if (run !== picRun.current) return;
      setPic(m);
      const k = uniquePicture(m, keys);
      if (!k) {
        result = verdict(x, prices, { ...opts, photo: { uncertain: true } });
      } else if (row.includes(k) && !(initial.picked?.how === 'title' && k !== card.k)) {
        result = verdict(x, prices, { ...opts, k, how: 'photo', photo: { ok: true, shared: 1 } });
      } else {
        result = verdict(x, prices, { ...opts, photo: { other: d.cat?.byKey?.[k]?.n || 'another printing' } });
      }
    }
    if (run !== picRun.current) return;
    last.current = { id, x, opts };
    setRes({ r: result, x });
    if (id && supabase) {
      supabase.rpc('deal_check_save', { p_id: id, p_card: result.card?.key || null, p_verdict: result.v, p_total: (result.listing || x).total, p_value: result.worth })
        .then(() => { if (run === picRun.current) loadMine(); }, () => {});
    }
  };
  // A picked item: counted like any other check (30 a day, testers only for now), judged on the item's own row.
  const checkPick = async () => {
    if (busy || !pick) return;
    setMsg(null); setRes(null); setPic(null); picRun.current++;
    if (locked) return goPro('check');
    if (!uid || !supabase) return setMsg(SORRY.signin);
    if (!typed) return setMsg('Add the price you found it at.');
    setBusy(true);
    try {
      const prices = await loadCheckData();
      if (!prices?.rules) { setMsg('The price list didn’t load. Check your connection and try again.'); return; }
      if (prices !== data) setData(prices);
      const { data: a, error } = await supabase.rpc('deal_check_start', { p_src: 'text', p_listing: `pick:${pick.k}|${pick.name}`.slice(0, 200) });
      if (error || !a) { setMsg('Checks aren’t switched on yet. Try again soon.'); return; }
      if (!a.ok) { if (a.why === 'pro') return goPro('check'); setMsg(SORRY[a.why] || SORRY.ebay); return; }
      setLeft(a.left);
      const p = String(post).trim() === '' ? 0 : Number(String(post).replace(/[^0-9.]/g, '')) || 0;
      const x = fromPick(pick, typed, p, abroad, prices.rules), result = verdictPicked(pick, x, prices);
      last.current = null;
      setRes({ r: result, x });
      supabase.rpc('deal_check_save', { p_id: a.id, p_card: result.card?.key || null, p_verdict: result.v, p_total: x.total, p_value: result.worth }).then(() => loadMine(), () => {});
    } catch { setMsg(SORRY.ebay); } finally { setBusy(false); }
  };
  const check = async () => {
    if (picking) return checkPick();
    if (busy || !parsed) return;
    setMsg(null); setRes(null); setPic(null); picRun.current++;
    if (locked) return goPro('check');
    if (!uid || !supabase) return setMsg(SORRY.signin);
    if (parsed.shortLink) return setMsg(SORRY.page);
    setBusy(true);
    try {
      const prices = await loadCheckData();
      const rules = prices?.rules;
      if (!rules) { setMsg('The price list didn’t load. Check your connection and try again.'); return; }
      if (prices !== data) setData(prices);
      if (parsed.item || parsed.link) {
        const { data: a, error } = await supabase.functions.invoke(FUNCTION, { body: parsed.item ? { item: parsed.item } : { link: parsed.link } });
        if (error || !a) { setMsg(parsed.link ? SORRY.short : SORRY.setup); return; }
        if (a.left != null) setLeft(a.left);
        if (!a.ok) { if (a.why === 'pro') return goPro('check'); setMsg(SORRY[a.why] || SORRY.ebay); return; }
        if (a.listing.group) { setMsg(SORRY.options); return; }
        if (a.listing.price == null || a.listing.currency !== 'AUD') { setMsg(SORRY.price); return; }
        await finish(a.id, fromEbay(a.listing, rules), {}, false, prices);
      } else {
        if (!typed) { setMsg('Add the price you’d pay for the card.'); return; }
        const { data: a, error } = await supabase.rpc('deal_check_start', { p_src: 'text', p_listing: parsed.text.slice(0, 200) });
        if (error || !a) { setMsg('Checks aren’t switched on yet. Try again soon.'); return; }
        if (!a.ok) { if (a.why === 'pro') return goPro('check'); setMsg(SORRY[a.why] || SORRY.ebay); return; }
        setLeft(a.left);
        const p = String(post).trim() === '' ? 0 : Number(String(post).replace(/[^0-9.]/g, '')) || 0;
        await finish(a.id, fromText(parsed.text, typed, p, abroad, rules), {}, false, prices);
      }
    } catch { setMsg(SORRY.ebay); } finally { setBusy(false); }
  };
  const auto = useRef(params.go === '1');
  useEffect(() => { if (auto.current && uid && data && tester && parsed && (parsed.item || parsed.link)) { auto.current = false; check(); } }, [uid, data, tester]);
  // the same listing read again as the other language (no new check is counted)
  const relang = lang => { if (last.current && data) finish(last.current.id, last.current.x, { post: last.current.opts.post, lang }); };
  // the same listing with the postage the member typed (no new check is counted)
  const repost = post => { if (last.current && data) finish(last.current.id, last.current.x, { ...last.current.opts, post }); };
  // the same listing judged as another printing of that number (no new check is counted)
  const repick = k => { if (last.current && data) { picRun.current++; setPic(null); finish(last.current.id, last.current.x, { lang: last.current.opts.lang, post: last.current.opts.post, k }, true); } };
  const paste = async () => { try { const t = await navigator.clipboard.readText(); if (t) setText(t.trim()); } catch { /* the browser said no */ } };

  if (!tester) return (
    <Screen max={720}>
      <Note title="The Deal Checker isn’t open yet">We’re still testing that it gets every card and price right. It will open once it does.</Note>
    </Screen>
  );
  return (
    <Screen max={720}>
      <PictureMatcher />
      <BetaNote what="The Deal Checker" style={{ marginBottom: 12 }} />
      <T mute size={14}>{picking ? 'Found a card or a sealed box for sale, anywhere? Pick it, type the price, and we’ll tell you if that’s good, fair or too high against what it really sells for, delivered to Australia.'
        : 'Paste an eBay link and we’ll tell you if the price is good, fair or too high, against what that exact card really sells for, delivered to Australia. For Marketplace, Gumtree or a shop, paste the listing’s title and type the price.'}</T>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginTop: 12 }} accessibilityRole="tablist">
        <Chip on={picking} onPress={() => { setMode('pick'); setMsg(null); setRes(null); }}>Pick the item</Chip>
        <Chip on={!picking} onPress={() => { setMode('paste'); setMsg(null); setRes(null); }}>Paste a link or title</Chip>
      </View>
      {locked ? <ProNote style={{ marginTop: 14 }}>Checking a deal is part of Pro. One good buy can pay for a year.</ProNote> : null}
      {!locked && !uid ? <Note style={{ marginTop: 14 }} title="Sign in to check a deal" action="Sign in" onAction={() => router.push({ pathname: '/account', params: { back: '1' } })}>Checks are saved to your account.</Note> : null}
      <View style={{ marginTop: 14, gap: 10 }}>
        {picking ? <PickItem value={pick} onPick={p => { setPick(p); setMsg(null); setRes(null); }} /> : null}
        {picking ? null : <Field label="eBay link, or the listing’s title" value={text} onChangeText={t => { setText(t); setMsg(null); }} multiline numberOfLines={3} autoCapitalize="none" autoCorrect={false}
          placeholder={'https://www.ebay.com.au/itm/…\nor: Nami OP02-036 SR Japanese parallel'} testID="check-input" style={{ flexBasis: 'auto' }} />}
        {!picking && Platform.OS === 'web' && !text ? <Pressable onPress={paste} hitSlop={8} accessibilityRole="button" style={{ alignSelf: 'flex-start', flexDirection: 'row', gap: 6, alignItems: 'center' }}>
          <Ionicons name="clipboard-outline" size={15} color={c.mute} /><T size={13} mute>Paste from clipboard</T></Pressable> : null}
        {isText || (picking && pick) ? (
          <View style={{ gap: 10 }}>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Field label={picking ? 'Price you found (A$)' : 'Price (A$)'} value={price} onChangeText={setPrice} keyboardType="decimal-pad" placeholder={parsed?.price ? String(parsed.price) : '0.00'} testID="check-price" />
              <Field label="Postage (A$)" value={post} onChangeText={setPost} keyboardType="decimal-pad" placeholder="0.00" testID="check-post" />
            </View>
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              <Chip on={!abroad} onPress={() => setAbroad(false)}>In Australia</Chip>
              <Chip on={abroad} onPress={() => setAbroad(true)}>Posted from overseas (+10% GST)</Chip>
            </View>
          </View>
        ) : null}
        <Button onPress={check} disabled={(picking ? !pick : !parsed) || busy} icon={locked ? 'lock-closed-outline' : 'shield-checkmark-outline'}>{busy ? 'Checking…' : locked ? 'Check this deal with Pro' : picking ? 'Check this price' : 'Check this deal'}</Button>
        {busy ? <ActivityIndicator color={c.mute} /> : null}
        {msg ? <Note tone="warn" style={{ marginTop: 2 }}>{msg}</Note> : null}
        {left != null && !busy ? <T mute size={12}>{left} check{left === 1 ? '' : 's'} left today</T> : null}
      </View>
      {pic?.status === 'busy' ? <Note>Comparing the artwork before pricing this listing…</Note> : null}
      {res ? <Result r={res.r} x={res.x} onLang={relang} onPick={repick} onPost={repost} pic={pic} /> : null}
      {mine.length ? (
        <Panel title="Checked by you" style={{ marginTop: 16, gap: 0 }}>
          {mine.map(m => {
            const tone = m.verdict === 'good' ? c.up : m.verdict === 'over' ? c.down : c.mute;
            const word = { good: 'Good', fair: 'Fair', over: 'Over', cant: 'Can’t tell', nocard: 'No card' }[m.verdict];
            const isItem = m.src === 'ebay' && /^\d+$/.test(m.listing || '');
            const pk = PICKED.exec(m.listing || '');
            return (
              <Pressable key={m.id} onPress={() => {
                picRun.current++; setPic(null); setRes(null); setMsg(null);
                if (pk) { const x = d.card(pk[1]); if (canPick(x)) { setMode('pick'); setPick(pickOf(x, d.cat)); } return; }
                setMode('paste'); setText(isItem ? `https://www.ebay.com.au/itm/${m.listing}` : m.listing || '');
              }} accessibilityRole="button" accessibilityLabel="Check again"
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, borderTopWidth: 1, borderTopColor: c.line }}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <T size={14} numberOfLines={1}>{pk ? pk[2] + (m.card && !m.card.startsWith('sealed|') ? ' · ' + m.card.split('|')[1] : '') : m.card ? m.card.split('|')[1] + (m.card.split('|')[2] ? ' · ' + versionWords(m.card.split('|')[2].split(',')) : '') : isItem ? 'eBay ' + m.listing : m.listing}</T>
                  <T mute size={12}>{[m.total != null ? A(m.total, 2) : null, m.value != null ? `worth ${A(m.value)}` : null, ago(m.at)].filter(Boolean).join(' · ')}</T>
                </View>
                <T w="semi" size={13} style={{ color: tone }}>{word}</T>
              </Pressable>
            );
          })}
        </Panel>
      ) : null}
      <Panel style={{ marginTop: 16, gap: 14 }}>
        <T w="semi" size={15}>How a deal is checked</T>
        {HOW.map(([h, b]) => <View key={h} style={{ gap: 2 }}><T w="semi" size={14}>{h}</T><T mute size={13}>{b}</T></View>)}
        <T mute size={13}>Up to {DAILY} checks a day. OneMate is a work in progress and prices can be wrong: always look at the listing yourself.</T>
      </Panel>
    </Screen>
  );
}

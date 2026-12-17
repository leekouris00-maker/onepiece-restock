// Deals (was "Our top pick", 6 Dec 2026): the top pick and the deals board (15 Dec 2026). See src/toppick.jsx and top_pick.py.
import React from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useTrack } from '../src/data';
import { Button, Note, Panel, T } from '../src/ui';
import { useData } from '../src/data';
import { BetaNote, useTester } from '../src/beta';
import { Screen } from '../src/screen';
import { DealsBoard, ReviewPicks, TopPickCard, usePick } from '../src/toppick';
import { MorePicks } from '../src/morepicks';
import { TcgCredit } from '../src/credit';

const RULES = [
  ['Valued on what it actually sells for', 'Every pick is valued on eBay sales of that exact card: 5+ in the last 45 days for “Top pick”, 3+ in 90 days for “Best right now”. Before a listing can be picked we look up its recent sales live, counting only raw copies of the same number, language, version and printing. What sellers are asking (and TCGplayer, for English cards) can only lower the value, never raise it. When only a few other Japanese copies are listed, or their prices mix several versions, the sales alone set the value, and it still has to be cheaper than those few copies. No sales, no pick.'],
  ['The exact same card', 'Same number, language, version and printing. Manga, wanted, SP, gold, silver, anniversary, serial, winner, flagship or championship versions are different cards, both ways round: a plain SP is never valued as the Silver SP. Magazine, storage box, 7-Eleven, event pack, Jump and film promos are kept apart from the regular card, and PRB reprints from the original printing.'],
  ['Prices that agree', 'If recent sales are spread too widely (the dearer ones over 3 times the cheaper ones) the number covers more than one version, so it’s out. A “Top pick” also has to be cheaper than 3 in 4 recent sales.'],
  ['20–55% under', '25% or more under recent sales for “Top pick”, 20% for “Best right now”. 55% or more under is usually a fake, a proxy or the wrong version.'],
  ['A card that holds its value', 'Worth A$60 or more for “Top pick” (A$50 for “Best right now”), and its price can’t be falling: no more than 15% down over a month or 8% over a week.'],
  ['Actually selling', 'A card with lots of listings on eBay and no recent sales isn’t a deal, however cheap the listing.'],
  ['Fresh', 'A listing over 6 hours old can’t be the “Top pick” (3 days for “Best right now”), and we check it’s still for sale at that price first. Newer listings and cards that sell often rank higher.'],
  ['Honest resale maths', '“Profit if you resold it” is only shown when it’s at least A$30 and a 20% return after eBay’s ~13.5% fees and A$10.50 tracked postage. Otherwise we say how far under recent sales it is, for your collection.'],
  ['Looked at by a person', 'Before a listing goes live we check it’s still for sale at that price, compare its photos with the official picture of that exact version, compare it with the other copies from established sellers (a listing far below every other copy is usually a fake or the wrong card; one that established sellers match or beat is just the going price, not a deal), and check the seller isn’t behind this card’s cheap sales. Then the OneMate team looks at it and posts it by hand.'],
  ['Clean and safe', 'Language confirmed on the listing for “Top pick” (for “Best right now” it can come from the title or a seller in Japan, and the pick says which), a seller with 99%+ positive feedback from 100+ ratings (99.5% for sellers in Japan; 98.5% for “Best right now”), postage shown, and nothing in the title saying DIY, custom, graded, used, worn, damaged, played, pre-order, comes with a magazine, or a set of cards.'],
];

// Solid value (15 Dec 2026, top_pick.py solid): the list under the top pick
const SOLID_RULES = [
  ['10% or more under what it’s worth', 'Worth is the lowest of three numbers: what the exact card recently sold for on eBay (3+ sales in 90 days), TCGplayer or the cheaper Japanese listings, and what other established sellers are asking for the same card right now. The saving has to be at least A$8 on a card worth A$30 or more, and 55% or more under is still treated as a fake or the wrong version.'],
  ['Enough to go on', 'Each listing gets a trust score from how many sales there are and how closely they agree, whether its photo matched the official picture, where the language came from, the seller’s history (98.5%+ from 50+ ratings at least) and how long it has been listed. A small saving with thin evidence doesn’t make the list.'],
  ['Older listings count', 'A listing can be days old if it’s still for sale and still under. It ranks lower and says how long it has been up, because a cheap listing nobody has bought deserves a closer look at the photos.'],
  ['Looked at before it shows', 'Still for sale at that price, photos compared with the official picture, other copies on eBay compared, the seller checked. One listing per card, re-checked every 2 hours while it shows.'],
];

// The deals board (15 Dec 2026, ebay_value.py board_now): the pick, solid value, then "Checked" and "Fair price" rows
const BOARD_RULES = [
  ['One ranked list', 'Up to 10 listings, one per card, best first: our top pick when there is one, then the solid value listings, then “Checked” and “Fair price” listings. If only 6 are good enough, the board shows 6.'],
  ['Checked and Fair price', 'These pass the same rules as solid value with lower numbers: 5% or more under what the exact card sells for (3+ eBay sales in 90 days), a card worth A$20 or more, and at least A$4 saved. “Checked” means the photo matched, the language is on the listing and the seller has 99%+ from 100+ ratings; “Fair price” means nothing wrong was found but not all of that could be confirmed.'],
  ['The same close look', 'Every row is looked at before it shows: still for sale at that price, the seller, other copies on eBay and the photo. A listing far under everything else, or one that established sellers match, stays off.'],
];

// Our suggested pick (14 Dec 2026, suggest_pick.py): shown when there's no deal pick
const SUGGEST_RULES = [
  ['Sells steadily', '5 or more sales of that exact card (number, version and printing, raw copies only) on eBay in the last 30 days, so it’s easy to sell on later. Recent sales median A$40 or more.'],
  ['Down from its high, no longer falling', 'In the bottom half of its 1-year price range but up off its low, no more than 3% down over the last week or 10% over the last month, and out for at least 2 months (new cards usually fall after release).'],
  ['Buyable now at a fair price', 'A clean copy on eBay right now at or under what the card sells for, delivered to Australia (GST included): English, raw, postage shown, a seller with 99%+ from 100+ ratings, nothing in the title saying graded, damaged, played or proxy, not suspiciously cheap, still for sale, and its photo compared with the official picture.'],
  ['Extra points', 'Cards rank higher when fewer copies are listed than a week ago, or when they’re played in more top decks.'],
  ['Posted by a person', 'The OneMate team looks at each one and posts it by hand. It shows for up to a week, while it still passes.'],
];

export default function Pick() {
  useTrack('pick');
  const { pick, suggest, reload } = usePick();
  const d = useData(), tester = useTester(d.session);
  // 17 Dec 2026: picks and the deals board are for testers only while they're being tested (src/beta.jsx)
  if (!tester) return (
    <Screen max={720} onRefresh={reload}>
      <Note title="Deal picks aren’t open yet">We’re still testing that every pick is a real deal on the right card. They’ll open once they are.</Note>
      <MorePicks style={{ marginTop: 16 }} />
      <Button ghost icon="pricetag-outline" style={{ marginTop: 14 }} onPress={() => router.navigate({ pathname: '/market', params: { tab: 'restocks', part: 'deals' } })}>All eBay good-value listings</Button>
    </Screen>
  );
  return (
    <Screen max={720} onRefresh={reload}>
      <ReviewPicks style={{ marginBottom: 16 }} />
      <BetaNote what="The deals board" style={{ marginBottom: 12 }} />
      <TopPickCard quiet />
      {/* 16 Dec 2026: the Deal Checker (app/check.jsx) */}
      <Button ghost icon="shield-checkmark-outline" style={{ marginTop: 14 }} onPress={() => router.push('/check')}>Check a deal you’ve found</Button>
      {pick ? <DealsBoard skipTop style={{ marginTop: 16 }} /> : null}
      <MorePicks style={{ marginTop: 16 }} />
      <Panel style={{ marginTop: 16, gap: 14 }}>
        <T w="semi" size={15}>How we pick</T>
        <T mute size={13.5}>Every 30 minutes we look through new eBay listings that post to Australia. One listing becomes the pick only if it passes all of these:</T>
        {RULES.map(([h, b]) => <View key={h} style={{ gap: 2 }}><T w="semi" size={14}>{h}</T><T mute size={13}>{b}</T></View>)}
        <T mute size={13}>If nothing passes, we use a slightly looser set and say “Best right now”, still valued on real sales. If nothing passes that either, the deals board leads with the solid value listings, and when the board is empty Pro sees our suggested pick (all below). A pick stays while it’s still for sale and still passes, and we look at the listing again before showing it.</T>
      </Panel>
      <Panel style={{ marginTop: 16, gap: 14 }}>
        <T w="semi" size={15}>The deals board</T>
        <T mute size={13.5}>One perfect listing doesn’t turn up every day, so the board ranks the best of what’s for sale right now and says how sure we are about each one:</T>
        {BOARD_RULES.map(([h, b]) => <View key={h} style={{ gap: 2 }}><T w="semi" size={14}>{h}</T><T mute size={13}>{b}</T></View>)}
      </Panel>
      <Panel style={{ marginTop: 16, gap: 14 }}>
        <T w="semi" size={15}>Solid value</T>
        <T mute size={13.5}>A short list of listings that are good value without being the single best deal. They go live on their own once they pass these checks, and we can take any of them down:</T>
        {SOLID_RULES.map(([h, b]) => <View key={h} style={{ gap: 2 }}><T w="semi" size={14}>{h}</T><T mute size={13}>{b}</T></View>)}
      </Panel>
      <Panel style={{ marginTop: 16, gap: 14 }}>
        <T w="semi" size={15}>Our suggested pick</T>
        <T mute size={13.5}>When no listing passes every deal check, Pro sees a card instead: one we think is good value for its price right now. It isn’t a bargain listing, and it isn’t a promise the price will rise. Every reason on it is one of these checks:</T>
        {SUGGEST_RULES.map(([h, b]) => <View key={h} style={{ gap: 2 }}><T w="semi" size={14}>{h}</T><T mute size={13}>{b}</T></View>)}
      </Panel>
      <Button ghost icon="pricetag-outline" style={{ marginTop: 14 }} onPress={() => router.navigate({ pathname: '/market', params: { tab: 'restocks', part: 'deals' } })}>All eBay good-value listings</Button>
      <T mute size={11.5} style={{ marginTop: 14 }}>Prices include postage, and GST from overseas. A pick is a price check, not financial advice: always look at the photos.</T>
      {(pick && pick.lang !== 'ja') || (!pick && suggest) ? <TcgCredit style={{ marginTop: 8 }} size={11.5} /> : null}
    </Screen>
  );
}

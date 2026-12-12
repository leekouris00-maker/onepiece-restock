// Our top pick (6 Dec 2026): the single best eBay deal right now, for Pro. See src/toppick.jsx and top_pick.py.
import React from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useTrack } from '../src/data';
import { Button, Panel, T } from '../src/ui';
import { Screen } from '../src/screen';
import { TopPickCard, usePick } from '../src/toppick';
import { MorePicks } from '../src/morepicks';
import { TcgCredit } from '../src/credit';

const RULES = [
  ['Valued on what it actually sells for', '“Top pick” needs at least 5 eBay sales of that exact card in the last 45 days, and is valued at their median, not at what sellers are asking. For English cards the price also has to be under TCGplayer market.'],
  ['The exact same card', 'Same number, language, version and condition. A listing for a standard parallel that says manga, wanted, SP, gold, silver, anniversary, serial, winner, flagship or championship is a different card. PRB-01 reprints are kept apart from the original printing.'],
  ['25–55% under', 'Under 25% isn’t a deal; 55% or more under is usually a fake, a proxy or the wrong version.'],
  ['A card that holds its value', 'Worth A$60 or more, and its price can’t be falling: no more than 15% down over a month or 8% over a week.'],
  ['Actually selling', 'A card with 10+ listings on eBay and no sales this month isn’t a deal, however cheap the listing.'],
  ['Fresh', 'A deal this good usually sells within the hour, so a listing over 6 hours old can’t be the top pick, and a pick that hasn’t sold after 6 hours is dropped. Newer listings and cards that sell often rank higher.'],
  ['Honest resale maths', '“Profit if you resold it” is only shown when it’s at least A$30 and a 20% return after eBay’s ~13.5% fees and A$10.50 tracked postage. Otherwise we say how far under recent sales it is, for your collection.'],
  ['Clean and safe', 'Language confirmed on the listing, a seller with 99%+ positive feedback and 100+ ratings (99.5% for sellers in Japan), postage shown, and nothing in the title saying DIY, custom, graded, damaged, played, whitening or a set of cards.'],
];

export default function Pick() {
  useTrack('pick');
  const { pick, reload } = usePick();
  return (
    <Screen max={720} onRefresh={reload}>
      <TopPickCard />
      <MorePicks style={{ marginTop: 16 }} />
      <Panel style={{ marginTop: 16, gap: 14 }}>
        <T w="semi" size={15}>How we pick</T>
        <T mute size={13.5}>Every 30 minutes we look through new eBay listings that post to Australia. One listing becomes the pick only if it passes all of these:</T>
        {RULES.map(([h, b]) => <View key={h} style={{ gap: 2 }}><T w="semi" size={14}>{h}</T><T mute size={13}>{b}</T></View>)}
        <T mute size={13}>If nothing passes, we use a slightly looser set and say “Best right now”: it can be valued on TCGplayer market or other Japanese listings when there aren’t enough sales, and then it never claims a resale profit. A pick stays until it sells, something clearly better turns up or 6 hours pass, and we look at the listing again right before showing it.</T>
      </Panel>
      <Button ghost icon="pricetag-outline" style={{ marginTop: 14 }} onPress={() => router.navigate({ pathname: '/market', params: { tab: 'restocks', part: 'deals' } })}>All eBay good-value listings</Button>
      <T mute size={11.5} style={{ marginTop: 14 }}>Prices include postage, and GST from overseas. A pick is a price check, not financial advice: always look at the photos.</T>
      {pick && pick.lang !== 'ja' ? <TcgCredit style={{ marginTop: 8 }} size={11.5} /> : null}
    </Screen>
  );
}

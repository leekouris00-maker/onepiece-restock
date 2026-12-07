// Our top pick (6 Dec 2026): the single best eBay deal right now, for Pro. See src/toppick.jsx and top_pick.py.
import React from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useTrack } from '../src/data';
import { Button, Panel, T } from '../src/ui';
import { Screen } from '../src/screen';
import { TopPickCard, usePick } from '../src/toppick';
import { TcgCredit } from '../src/credit';

const RULES = [
  ['Well under what it’s worth', 'English cards: at least 30% under TCGplayer’s market price for the same version. Japanese cards: at least 35% under the other Japanese copies on eBay, and cheaper than 3 in 4 of them. We never value Japanese cards at English prices.'],
  ['Not too good to be true', 'Nothing 60% or more under (that’s usually a fake, a proxy or the wrong version), and the card’s name has to match its number.'],
  ['Under what it actually sells for', 'When we have recent eBay sold prices for the card, the listing has to be under those too.'],
  ['A card that holds its value', 'Worth A$60 or more, and its price can’t be falling: no more than 15% down over a month or 8% over a week.'],
  ['Money in it', 'At least A$20 profit if you resold it at market price after eBay’s fees. The pick is the listing with the most in it, not just the biggest percentage.'],
  ['Clean and safe', 'Language confirmed on the listing, a seller with 99%+ positive feedback (50+), postage shown, and nothing in the title saying DIY, custom, graded, damaged, played or a set of cards.'],
];

export default function Pick() {
  useTrack('pick');
  const { pick, reload } = usePick();
  return (
    <Screen max={720} onRefresh={reload}>
      <TopPickCard />
      <Panel style={{ marginTop: 16, gap: 14 }}>
        <T w="semi" size={15}>How we pick</T>
        <T mute size={13.5}>Every 2 hours we look through new eBay listings that post to Australia. One listing becomes the pick only if it passes all of these:</T>
        {RULES.map(([h, b]) => <View key={h} style={{ gap: 2 }}><T w="semi" size={14}>{h}</T><T mute size={13}>{b}</T></View>)}
        <T mute size={13}>If nothing passes, we use a slightly looser set (still 25%+ under, strong sellers, price not falling fast) and say “Best right now”. The pick stays until it sells or something clearly better turns up, and we look at the listing again right before showing it.</T>
      </Panel>
      <Button ghost icon="pricetag-outline" style={{ marginTop: 14 }} onPress={() => router.navigate({ pathname: '/market', params: { tab: 'restocks', part: 'deals' } })}>All eBay good-value listings</Button>
      <T mute size={11.5} style={{ marginTop: 14 }}>Prices include postage, and GST from overseas. A pick is a price check, not financial advice: always look at the photos.</T>
      {pick && pick.lang !== 'ja' ? <TcgCredit style={{ marginTop: 8 }} size={11.5} /> : null}
    </Screen>
  );
}

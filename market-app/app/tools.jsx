// Tools (26 Nov 2026): every calculator and collection tool (Profile → Tools). 30 Dec 2026: grouped by what you're trying
// to do, one short line each, instead of one list of eighteen.
import React from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useData } from '../src/data';
import { useTester } from '../src/beta';
import { MenuItem, Panel } from '../src/ui';
import { Screen } from '../src/screen';
import { COMMANDS, allowed } from '../src/keys';
import { RESTOCKS_LIVE } from '../src/soon';
import { useTheme } from '../src/theme';

const GROUPS = [
  ['Is it a good deal?', { trade: 'Your cards against theirs', deck: 'What a decklist costs you', deals: 'eBay listings under your price', movers: 'What’s rising and falling', watchlist: 'Cards you follow, with alerts' }],
  ['How am I going?', { pnl: 'What you’re up or down', sales: 'What you sold, by year', sets: 'What’s missing, and the cost', mydecks: 'The decks you play' }],
  ['Trade and show', { tradehub: 'People with cards you’re after', tradeqr: 'Let someone scan your list', binders: 'Your cards, page by page', store: 'Cards for sale from us' }],
  ['Move your collection', { import: 'From Collectr or a spreadsheet', export: 'To Excel or Google Sheets', addcard: 'One we don’t list' }],
];

export default function Tools() {
  const d = useData(), c = useTheme();
  useTester(d.session);   // draw again when the answer arrives: `allowed` reads it, and it can come after the page opens
  const add = COMMANDS.find(x => x.id === 'addcard');
  const tools = [...COMMANDS.filter(x => x.tile && allowed(x, d) && (x.id !== 'restocks' || RESTOCKS_LIVE)), ...(d.session && add && !add.tile ? [add] : [])];
  const placed = new Set(GROUPS.flatMap(g => Object.keys(g[1])));
  const rest = tools.filter(x => !placed.has(x.id));       // a new tool nobody has placed yet still shows
  const go = <Ionicons name="chevron-forward" size={16} color={c.mute} />;
  const row = (x, sub) => <MenuItem key={x.id} icon={x.icon} label={x.label} sub={sub || x.sub} onPress={() => x.run(d)} right={go} />;
  return (
    <Screen max={720}>
      <View style={{ gap: 14 }}>
        {GROUPS.map(([title, subs]) => {
          const l = Object.keys(subs).map(id => tools.find(x => x.id === id)).filter(Boolean);
          return l.length ? <Panel key={title} title={title} style={{ gap: 0 }}>{l.map(x => row(x, subs[x.id]))}</Panel> : null;
        })}
        <Panel style={{ gap: 0 }}>
          {rest.map(x => row(x))}
          <MenuItem icon="apps-outline" label="All functions" sub="Everything the app does, and where to find it" onPress={() => router.push('/help')} right={go} />
        </Panel>
      </View>
    </Screen>
  );
}

// Help and privacy (26 Nov 2026): moved out of Profile.
import React, { useState } from 'react';
import { Linking, View } from 'react-native';
import { router } from 'expo-router';
import { useData } from '../src/data';
import { useTheme } from '../src/theme';
import { leavingWords, myConsignments, myVts } from '../src/desk';
import { Button, MenuItem, Note, Section, T } from '../src/ui';
import { Screen } from '../src/screen';
import { useWide } from '../src/layout';
import { siteBase } from '../src/ocr';
import { emit } from '../src/bus';
import { Keys } from '../src/palette';
import { VERSION } from '../src/version';
import { iapApp, storeName } from '../src/iap';
import { priceDay } from '../src/pricedate';

export default function About() {
  const d = useData(), c = useTheme(), wide = useWide();
  const [del, setDel] = useState(0); const [delMsg, setDelMsg] = useState('');
  const [deals, setDeals] = useState([]);       // trades and consignments still open: what happens to them
  const askDelete = () => {
    setDel(1); setDelMsg(''); setDeals([]);
    Promise.all([myVts().catch(() => []), myConsignments().catch(() => [])]).then(([v, x]) => setDeals(leavingWords(v, x)));
  };
  return (
    <Screen max={720}><View style={{ gap: 12 }}>
      <Section title="Help">
        <MenuItem icon="apps-outline" label="All functions" sub="Everything the app does, where it is and its shortcut" onPress={() => router.push('/help')} />
        {wide ? <MenuItem icon="keypad-outline" label="Keyboard shortcuts" sub="Press ? on any page" onPress={() => emit('cheatsheet')} right={<Keys k="?" small />} /> : null}
        <MenuItem icon="chatbubble-ellipses-outline" label="Report a problem or idea" onPress={() => emit('feedback')} />
        <MenuItem icon="play-circle-outline" label="Show the intro again" onPress={() => emit('tour')} />
        <T mute size={13} style={{ marginTop: 4 }}>Prices: TCGplayer market for every English set, refreshed each morning{d.cat ? ` (now ${priceDay(d.cat.meta.updated)}, ${d.rateLine})` : ''}; eBay sold prices for cards you track or own. Card pictures are TCGplayer’s until you add your own photo.</T>
      </Section>
      <Section title="Privacy">
        <T mute size={14}>No outside ad networks or tracking, and your data is never sold. Card scans are read on your phone and never uploaded.</T>
        <Button ghost icon="shield-checkmark-outline" onPress={() => Linking.openURL(siteBase() + 'privacy.html')}>Privacy policy</Button>
        <Button ghost icon="document-text-outline" onPress={() => Linking.openURL(siteBase() + 'terms.html')}>Terms of use</Button>
        <T mute size={12.5}>Questions or problems: hello@onemate.au</T>
        {d.session ? <>
          {del === 0 ? <Button ghost danger onPress={askDelete}>Delete my account</Button> : <>
            <T size={14}>This permanently deletes your login, your whole collection, logged sales, your own cards, tracked eBay searches, photos and Rewards points. It can't be undone.</T>
            {deals.length ? <Note tone="warn" title="You have deals open">{deals.join(' ')}</Note> : null}
            {iapApp ? <T mute size={13}>{`If you pay for Pro through ${storeName}, cancel it in your ${storeName} subscriptions as well: deleting your account doesn’t stop the store’s billing.`}</T> : null}
            <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
              <Button danger disabled={del === 2} onPress={async () => {
                setDel(2); setDelMsg('');
                try { await d.deleteAccount(); setDel(0); setDelMsg(deals.length ? 'Your account has been deleted. We’ll email you about the deals that were still open.' : 'Your account and everything in it has been deleted.'); }
                catch (e) { setDel(1); setDelMsg(e.message || String(e)); }
              }}>{del === 2 ? 'Deleting…' : 'Delete everything'}</Button>
              <Button ghost disabled={del === 2} onPress={() => { setDel(0); setDelMsg(''); }}>Keep my account</Button>
            </View>
          </>}
        </> : null}
        {delMsg ? <T size={13.5} style={{ color: /deleted/.test(delMsg) ? c.accent : c.down }}>{delMsg}</T> : null}
      </Section>
      <T mute size={11.5} style={{ textAlign: 'center', marginTop: 10 }}>OneMate is an unofficial, fan-made app. It isn’t affiliated with, endorsed by or sponsored by Bandai, Shueisha, Toei Animation, TCGplayer or eBay. ONE PIECE and all card names and images belong to their owners and are shown only to identify cards.</T>
      <T mute size={11.5} style={{ textAlign: 'center' }}>Version {VERSION}</T>
    </View></Screen>
  );
}

// Effects preview (15 Dec 2026): the three stand-alone effects from src/fxkit.jsx on the backgrounds they have to
// work over. Not linked from anywhere; open onemate.au/fx to look at them.
import React, { useState } from 'react';
import { View } from 'react-native';
import { Button, Panel, T } from '../src/ui';
import { Screen } from '../src/screen';
import { GoldBurst, LightningFrame, Viewfinder } from '../src/fxkit';

const CHARCOAL = '#0B0D10', PARCHMENT = '#e9dcc0';

export default function FxPreview() {
  const [ok, setOk] = useState(false);
  const [n, setN] = useState(1);
  const read = () => { setOk(true); setTimeout(() => setOk(false), 1400); };
  return (
    <Screen max={900}><View style={{ gap: 14 }}>
      <T w="semi" size={24}>Effects</T>
      <Panel title="Scanner viewfinder">
        <T mute size={13}>Looking: the brackets breathe and the gold line sweeps, every 2 seconds. Read: they snap in and turn green.</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>
          {[CHARCOAL, '#3a4a44'].map(bg => (
            <View key={bg} style={{ padding: 22, borderRadius: 12, backgroundColor: bg }}>
              <Viewfinder width={189} height={264} state={ok ? 'success' : 'idle'} />
            </View>
          ))}
        </View>
        <Button ghost onPress={read}>Play “card read”</Button>
      </Panel>
      <Panel title="Celebration burst">
        <T mute size={13}>Plays once, 1.8 seconds. Used when a rank-up reward is claimed.</T>
        <View style={{ alignSelf: 'flex-start', borderRadius: 12, backgroundColor: CHARCOAL }}>
          <GoldBurst size={280} playKey={n} />
        </View>
        <Button ghost onPress={() => setN(x => x + 1)}>Play again</Button>
      </Panel>
      <Panel title="Lightning frame">
        <T mute size={13}>A 3-second loop round the border of a 2:3 poster. The middle stays clear.</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>
          {[['#000000', '#f4f2ed'], [PARCHMENT, '#3b2a14']].map(([bg, ink]) => (
            <View key={bg} style={{ width: 240, height: 360, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
              <T w="semi" size={15} style={{ color: ink }}>Poster art here</T>
              <LightningFrame width={240} height={360} style={{ position: 'absolute', left: 0, top: 0 }} />
            </View>
          ))}
        </View>
      </Panel>
    </View></Screen>
  );
}

// How to spot a fake One Piece card (28 Dec 2026): what to look at while the card is in your hand. Linked from meeting in
// person and from card photos. Plain checks against a card you know is real; no single one decides it.
import React from 'react';
import { Linking, Pressable, View } from 'react-native';
import { Stack } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTrack } from '../src/data';
import { useTheme } from '../src/theme';
import { Note, Panel, T } from '../src/ui';
import { Heading, Screen, Title } from '../src/screen';

export const CHECKS = [
  ['ribbon-outline', 'Bottom-left stamp', 'Nearly see-through', 'Printed hard and solid'],
  ['text-outline', 'Text and copyright line', 'Sharp, and the same size and weight as your real card', 'Bigger, bolder or soft at the edges'],
  ['color-palette-outline', 'Card back', 'Strong blue', 'Dull, or leaning purple'],
  ['finger-print-outline', 'Texture', 'Crisp, and it follows the art', 'The same pattern all over, or none where there should be some'],
  ['layers-outline', 'Card stock', 'Firm, with a slight texture', 'Thin, plasticky or spongy'],
  ['flashlight-outline', 'Light behind it', 'The same glow as your real card', 'Clearly more light coming through'],
];
const SOURCES = [['CGC Cards: spotting counterfeit One Piece cards', 'https://www.cgccards.com/news/article/13180/'], ['Cherry Collectables: how to spot fake One Piece cards', 'https://www.cherrycollectables.com.au/blogs/cherry/how-to-spot-fake-one-piece-cards']];

export default function Fakes() {
  useTrack('help');
  const c = useTheme();
  return (
    <Screen max={720}>
      <Stack.Screen options={{ title: '' }} />
      <Title sub="Bring a card you know is real, from the same set, language and foil type, and hold them side by side.">How to spot a fake</Title>
      <View style={{ gap: 10 }}>
        {CHECKS.map(([icon, what, good, bad]) => (
          <Panel key={what} style={{ gap: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}><Ionicons name={icon} size={19} color={c.brand} /><T w="semi" size={15.5}>{what}</T></View>
            <View style={{ flexDirection: 'row', gap: 8 }}><Ionicons name="checkmark" size={16} color={c.up} style={{ marginTop: 1 }} /><T size={13.5} style={{ flex: 1 }}>{good}</T></View>
            <View style={{ flexDirection: 'row', gap: 8 }}><Ionicons name="close" size={16} color={c.down} style={{ marginTop: 1 }} /><T size={13.5} style={{ flex: 1 }}>{bad}</T></View>
          </Panel>))}
      </View>
      <Heading style={{ marginTop: 22 }}>Graded cards</Heading>
      <T size={14} style={{ lineHeight: 21 }}>Look up the certificate number on the grading company’s own site and compare its photos with the slab in front of you. Check the case for cracks, glue or a label that sits crooked.</T>
      <Heading style={{ marginTop: 22 }}>If you’re not sure</Heading>
      <T size={14} style={{ lineHeight: 21 }}>Don’t trade. Good fakes of expensive cards can fool careful people, and no single check settles it. Nobody honest minds waiting.</T>
      <Note style={{ marginTop: 16 }} title="Think you’ve been given a fake?">Open the trade in Trade requests and tap Report or block. We keep that trade’s card photos for 90 days.</Note>
      <View style={{ marginTop: 18, gap: 4 }}><T mute size={12.5}>Read more</T>{SOURCES.map(([label, url]) => <Pressable key={url} onPress={() => Linking.openURL(url)} accessibilityRole="link" style={{ minHeight: 36, justifyContent: 'center' }}><T size={13.5} w="medium" style={{ textDecorationLine: 'underline' }}>{label}</T></Pressable>)}</View>
    </Screen>
  );
}

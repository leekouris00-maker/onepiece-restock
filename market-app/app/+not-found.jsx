// A link to a page that doesn't exist (25 Dec 2026): before this, the router's own developer page ("Unmatched Route") showed.
import React from 'react';
import { View } from 'react-native';
import { Stack, router } from 'expo-router';
import { Button, Empty } from '../src/ui';
import { Screen } from '../src/screen';

export default function NotFound() {
  return (
    <Screen max={560}>
      <Stack.Screen options={{ title: 'Page not found' }} />
      <Empty>That page isn’t here. The link may be old or mistyped.</Empty>
      <View style={{ gap: 10, marginTop: 12 }}>
        <Button icon="home-outline" onPress={() => router.replace('/')}>Go to Home</Button>
        <Button ghost icon="search-outline" onPress={() => router.replace('/search')}>Search cards</Button>
      </View>
    </Screen>
  );
}

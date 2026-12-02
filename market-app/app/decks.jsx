// Short address for Top decks (phone alerts link here): it lives in Market → Decks.
import { Redirect, useLocalSearchParams } from 'expo-router';

export default function Decks() {
  const { card } = useLocalSearchParams();
  return <Redirect href={{ pathname: '/market', params: { tab: 'decks', ...(card ? { card } : {}) } }} />;
}

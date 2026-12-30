// Old address of Ban & Meta Radar (phone alerts link here): it now lives in Market → Meta.
import { Redirect, useLocalSearchParams } from 'expo-router';

export default function Meta() {
  const { part } = useLocalSearchParams();
  return <Redirect href={{ pathname: '/market', params: { tab: 'meta', ...(part ? { part } : {}) } }} />;
}

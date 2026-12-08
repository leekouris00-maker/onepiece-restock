// Phone notifications in the iPhone / Android app (the website uses web push, src/push.js).
// The app's Expo push token is saved in the same push_subs table as { endpoint: 'expo:<token>', expo: <token> };
// push_alerts.py sends those through Expo's push service (send_expo) and everything else as web push.
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { router } from 'expo-router';
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import { getPref, setPref } from './prefs';

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
});

export function pushState() {
  return Device.isDevice ? 'ok' : 'unsupported';
}

export async function currentSub() {
  const perm = await Notifications.getPermissionsAsync().catch(() => null);
  if (!perm || !perm.granted) return null;
  const token = await getPref('expoPush', null);
  return token ? { endpoint: 'expo:' + token, expo: token } : null;
}

export async function turnOn(d) {
  let perm = await Notifications.getPermissionsAsync();
  if (!perm.granted && perm.canAskAgain) perm = await Notifications.requestPermissionsAsync();
  if (!perm.granted) throw new Error('Notifications are off for OneMate. Turn them on in Settings › Notifications › OneMate, then try again.');
  if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync('default', { name: 'Alerts', importance: Notifications.AndroidImportance.DEFAULT });
  const projectId = Constants.expoConfig?.extra?.eas?.projectId || Constants.easConfig?.projectId;
  const { data: token } = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
  const sub = { endpoint: 'expo:' + token, expo: token };
  await d.savePushSub(sub, Platform.OS === 'ios' ? 'iPhone app' : 'Android app');
  setPref('expoPush', token);
  return sub;
}

export async function turnOff(d) {
  const sub = await currentSub();
  if (!sub) return;
  await d.removePushSub(sub.endpoint);
  setPref('expoPush', null);
}

// Tapping a notification opens its page: alerts carry the website address (https://onemate.au/card/…),
// which is the same path inside the app.
const open = url => {
  if (!url) return;
  const path = String(url).replace(/^https?:\/\/[^/]+/, '') || '/';
  try { router.push(path); } catch {}
};
export function useNotificationTaps() {
  useEffect(() => {
    Notifications.getLastNotificationResponseAsync().then(r => r && open(r.notification.request.content.data?.url)).catch(() => {});
    const s = Notifications.addNotificationResponseReceivedListener(r => open(r.notification.request.content.data?.url));
    return () => s.remove();
  }, []);
}

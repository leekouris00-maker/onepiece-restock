// Phone-app (iPhone / Android) versions of things the website does with browser features:
// copying, the share sheet, saving and opening files, haptics. The website uses src/device.js.
import { Share } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as Sharing from 'expo-sharing';
import * as Haptics from 'expo-haptics';
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import { captureRef } from 'react-native-view-shot';

export const isApp = true;

export async function copyText(text) {
  await Clipboard.setStringAsync(String(text));
  return true;
}

// The phone's share sheet with a link (Messages, Instagram, Copy…)
export async function shareLink(url, title) {
  try { await Share.share({ url, message: url, title }); return true; } catch { return false; }
}

// Write a text file to the app's cache and open the share sheet (Save to Files, AirDrop, Mail…)
export async function shareFile(name, text, type = 'text/csv') {
  const f = new File(Paths.cache, name);
  try { if (f.exists) f.delete(); } catch {}
  await f.write(text);
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing isn’t available on this phone');
  await Sharing.shareAsync(f.uri, { mimeType: type, dialogTitle: name, UTI: type === 'text/csv' ? 'public.comma-separated-values-text' : undefined });
  return true;
}

// Pick a text file (CSV) from Files: { name, text } or null
export async function pickTextFile() {
  const r = await DocumentPicker.getDocumentAsync({ type: ['text/csv', 'text/comma-separated-values', 'text/plain', 'public.comma-separated-values-text'], copyToCacheDirectory: true });
  if (r.canceled || !r.assets?.[0]) return null;
  const a = r.assets[0];
  return { name: a.name || 'file.csv', text: await new File(a.uri).text() };
}

// A picture of part of the screen (the bounty poster), then the share sheet
export async function shareView(ref, name = 'picture.png') {
  const uri = await captureRef(ref, { format: 'png', quality: 1, fileName: name.replace(/\.png$/, '') });
  await Sharing.shareAsync(uri, { mimeType: 'image/png', UTI: 'public.png' });
  return true;
}

export function tap(kind = 'light') {
  try {
    if (kind === 'success') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    else if (kind === 'warn') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    else Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  } catch {}
}

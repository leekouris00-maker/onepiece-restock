// When something breaks (30 Dec 2026). Two jobs:
//   <Guard> round every screen: a page that fails to draw shows a short message with a way out, instead of leaving the
//           whole app blank;
//   report(): the error's own words, the page's name and the version go to the owner's stats page (app_errors,
//           supabase/2026-12-30-audit-fixes.sql). No account, email, card or collection. Until that file has been run
//           nothing is kept.
import React from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { supabase } from './data';
import { VERSION } from './version';
import { F, useTheme } from './theme';

// not the app's fault, or nothing anyone could act on
const NOISE = /failed to fetch|load failed|network request failed|networkerror|aborterror|the operation was aborted|resizeobserver loop|script error\.?$|timed? ?out|not allowed by the user agent/i;
export const worthTelling = m => !!m && m.length > 2 && !NOISE.test(m);
// '/card/t:12345' and '/t/ab12cd34' are one page each, whatever card or list was open
export const pageName = p => String(p || '/').split('?')[0].split('/').map(s => (/[\d:]/.test(s) || s.length > 18 ? '*' : s)).join('/') || '/';

const told = new Set();
export function report(err, page) {
  try {
    const m = String((err && err.message) || err || '').trim();
    if (!supabase || !worthTelling(m) || told.has(m) || told.size >= 5) return;      // five different ones a visit is plenty
    told.add(m);
    const where = page || (typeof location !== 'undefined' && location.pathname) || '';
    supabase.rpc('report_error', { p_message: m, p_stack: String((err && err.stack) || '').slice(0, 1500), p_page: pageName(where), p_version: VERSION, p_platform: Platform.OS }).then(() => {}, () => {});
  } catch {}
}

// errors outside drawing: a tap, a timer, a promise nobody waited for
export function watchErrors() {
  if (Platform.OS === 'web') {
    if (typeof window === 'undefined' || !window.addEventListener) return () => {};
    const a = e => report(e.error || e.message), b = e => report(e.reason);
    window.addEventListener('error', a); window.addEventListener('unhandledrejection', b);
    return () => { window.removeEventListener('error', a); window.removeEventListener('unhandledrejection', b); };
  }
  const g = globalThis.ErrorUtils;
  if (!g || !g.setGlobalHandler) return () => {};
  const before = g.getGlobalHandler();
  g.setGlobalHandler((e, fatal) => { report(e); if (before) before(e, fatal); });
  return () => g.setGlobalHandler(before);
}

export class Guard extends React.Component {
  state = { err: null };
  static getDerivedStateFromError(err) { return { err }; }
  componentDidCatch(err) { report(err, this.props.page); }
  render() {
    if (!this.state.err) return this.props.children;
    return <Sorry retry={() => this.setState({ err: null })} home={() => { this.setState({ err: null }); router.replace('/'); }} />;
  }
}
// plain on purpose: it must draw even when the app's own parts can't
function Sorry({ retry, home }) {
  const c = useTheme(), btn = { minHeight: 48, paddingHorizontal: 20, borderRadius: 8, alignItems: 'center', justifyContent: 'center' };
  return (
    <View accessibilityRole="alert" style={{ flex: 1, minHeight: 320, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 14, backgroundColor: c.bg }}>
      <Text style={{ color: c.ink, fontFamily: F.semi, fontSize: 20, textAlign: 'center' }}>This page hit a problem</Text>
      <Text style={{ color: c.mute, fontFamily: F.text, fontSize: 15, lineHeight: 22, textAlign: 'center', maxWidth: 340 }}>Your collection is safe. Try the page again, or go back to Home.</Text>
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
        <Pressable accessibilityRole="button" onPress={retry} style={{ ...btn, backgroundColor: c.brand }}><Text style={{ color: c.onBrand, fontFamily: F.semi, fontSize: 15 }}>Try again</Text></Pressable>
        <Pressable accessibilityRole="button" onPress={home} style={{ ...btn, borderWidth: 1, borderColor: c.edge }}><Text style={{ color: c.ink, fontFamily: F.medium, fontSize: 15 }}>Home</Text></Pressable>
      </View>
    </View>
  );
}

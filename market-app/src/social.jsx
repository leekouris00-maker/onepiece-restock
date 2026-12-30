// "Continue with Apple" and "Continue with Google" above the email boxes (30 Dec 2026).
// They show by themselves once both are switched on in Supabase (Authentication > Sign In / Providers): the database
// says which are on. Apple's App Store rules want a private choice beside Google, so Google never shows alone.
import React, { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { supabase } from './data';
import { useTheme } from './theme';
import { T } from './ui';
import { toast } from './toast';
import { continueWith, finishReturn } from './oauth';

export const shownProviders = ext => (ext && ext.apple ? ['apple', ...(ext.google ? ['google'] : [])] : []);
let asked = null;
function providers() {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL, key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return Promise.resolve([]);
  if (!asked) asked = fetch(url + '/auth/v1/settings', { headers: { apikey: key } }).then(r => (r.ok ? r.json() : null)).then(j => shownProviders(j && j.external)).catch(() => { asked = null; return []; });
  return asked;
}

const APPLE = 'M17.05 12.54c-.03-2.77 2.26-4.1 2.36-4.16-1.29-1.88-3.29-2.14-4-2.17-1.7-.17-3.32 1-4.18 1-.86 0-2.19-.98-3.6-.95-1.85.03-3.56 1.08-4.51 2.73-1.93 3.34-.49 8.28 1.38 10.99.92 1.33 2.01 2.82 3.44 2.76 1.38-.05 1.9-.89 3.57-.89 1.66 0 2.14.89 3.6.86 1.49-.02 2.43-1.35 3.34-2.69 1.05-1.54 1.48-3.03 1.51-3.11-.03-.01-2.9-1.11-2.91-4.37zM14.3 4.42c.76-.92 1.27-2.2 1.13-3.47-1.09.04-2.41.73-3.19 1.64-.7.81-1.32 2.11-1.15 3.36 1.21.09 2.45-.62 3.21-1.53z';
function Google() {
  return <Svg width={18} height={18} viewBox="0 0 48 48">
    <Path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
    <Path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
    <Path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
    <Path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
  </Svg>;
}

export function Social({ onDone }) {
  const c = useTheme();
  const [list, setList] = useState([]), [busy, setBusy] = useState(null);
  useEffect(() => {
    let on = true;
    if (!supabase) return undefined;
    providers().then(l => { if (on) setList(l); });
    finishReturn(supabase).then(r => { if (!r || !on) return; if (r.ok) { toast('You’re signed in'); if (onDone) onDone(); } else if (r.error !== 'cancelled') toast(r.error); });
    return () => { on = false; };
  }, []);
  if (!list.length) return null;
  const go = async p => {
    setBusy(p);
    try { const r = await continueWith(supabase, p); if (r && r.ok) { toast('You’re signed in'); if (onDone) onDone(); } }
    catch (e) { toast(e.message || String(e)); } finally { setBusy(null); }
  };
  return (
    <View style={{ gap: 10 }}>
      {list.map(p => (
        <Pressable key={p} disabled={!!busy} onPress={() => go(p)} accessibilityRole="button" accessibilityLabel={p === 'apple' ? 'Continue with Apple' : 'Continue with Google'}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, minHeight: 48, borderRadius: 8, backgroundColor: '#fff', opacity: busy || pressed ? 0.75 : 1 })}>
          {p === 'apple' ? <Svg width={18} height={20} viewBox="0 0 24 24"><Path fill="#000" d={APPLE} /></Svg> : <Google />}
          <T w="medium" size={15} style={{ color: '#111' }}>{p === 'apple' ? 'Continue with Apple' : 'Continue with Google'}</T>
        </Pressable>))}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ flex: 1, height: 1, backgroundColor: c.line }} /><T mute size={12.5}>or with your email</T><View style={{ flex: 1, height: 1, backgroundColor: c.line }} />
      </View>
    </View>
  );
}

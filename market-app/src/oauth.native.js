// "Continue with Apple / Google" in the iPhone app (30 Dec 2026): the phone's own sign-in window opens over the app and
// hands the keys straight back to it. The website's version is oauth.js. Supabase needs onemate://account in its list of
// allowed addresses (Authentication > URL Configuration).
import * as WebBrowser from 'expo-web-browser';

const BACK = 'onemate://account';
export function readReturn(address) {
  const q = new URLSearchParams(String(address || '').split('#')[1] || '');
  const access_token = q.get('access_token'), refresh_token = q.get('refresh_token');
  return access_token && refresh_token ? { access_token, refresh_token } : null;
}
export async function continueWith(supabase, provider) {
  const { data, error } = await supabase.auth.signInWithOAuth({ provider, options: { redirectTo: BACK, skipBrowserRedirect: true, scopes: provider === 'apple' ? 'email' : undefined } });
  if (error) throw error;
  const r = await WebBrowser.openAuthSessionAsync(data.url, BACK);
  if (r.type !== 'success') return null;                       // closed the window: nothing to say
  const keys = readReturn(r.url);
  if (!keys) throw new Error('That sign-in didn’t work. Try again, or use your email.');
  const s = await supabase.auth.setSession(keys);
  if (s.error) throw s.error;
  return { ok: true };
}
export const finishReturn = async () => null;

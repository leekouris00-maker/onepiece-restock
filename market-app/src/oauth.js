// "Continue with Apple / Google" on the website (30 Dec 2026). The person goes to Apple or Google and comes back to
// /account with their keys after the #. The iPhone app has its own version (oauth.native.js).
// Keys in an address are only taken when this same tab left for Apple or Google in the last 15 minutes: otherwise a
// link someone sends you could sign you in to THEIR account, and the cards you add would go to them.
import { siteBase } from './ocr';

const MARK = 'oauth:left', LIMIT = 15 * 60e3;
let came = null;

// (own function so the tests can run it) -> { access_token, refresh_token } | { error } | null
export function readReturn(hash, left, now) {
  const q = new URLSearchParams(String(hash || '').replace(/^#/, ''));
  if (q.get('type') === 'recovery') return null;                                   // a password reset link: src/recovery.js
  if (!left || now - Number(left) > LIMIT || now < Number(left)) return null;
  const access_token = q.get('access_token'), refresh_token = q.get('refresh_token');
  if (access_token && refresh_token) return { access_token, refresh_token };
  if (q.get('error') || q.get('error_code')) return { error: /access_denied/.test(q.get('error') || '') ? 'cancelled' : q.get('error_description') || 'That sign-in didn’t work.' };
  return null;
}
function read() {
  if (typeof window === 'undefined' || !window.location || !window.history) return;
  let left = null;
  try { left = sessionStorage.getItem(MARK); } catch {}
  if (!left || (window.location.hash || '').length < 2) return;
  came = readReturn(window.location.hash, left, Date.now());
  if (!came) return;
  try { sessionStorage.removeItem(MARK); } catch {}
  try { window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search); } catch {}
}
read();

export async function continueWith(supabase, provider) {
  try { sessionStorage.setItem(MARK, String(Date.now())); } catch { throw new Error('This browser blocks sign-in from another site. Use your email and a password.'); }
  const { error } = await supabase.auth.signInWithOAuth({ provider, options: { redirectTo: siteBase() + 'account', scopes: provider === 'apple' ? 'email' : undefined } });
  if (error) throw error;
  return new Promise(() => {});          // the page is on its way to Apple or Google
}
// Back from Apple or Google? Uses the keys once. -> null (nothing to do) | { ok } | { error }
export async function finishReturn(supabase) {
  const r = came; came = null;
  if (!r) return null;
  if (r.error) return { error: r.error };
  const { error } = await supabase.auth.setSession(r);
  return error ? { error: error.message } : { ok: true };
}

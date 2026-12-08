// Password reset links (8 Dec 2026).
// Supabase's reset email opens onemate.au/reset#access_token=…&refresh_token=…&type=recovery, or
// #error_code=otp_expired… when the link is old or already used. The app doesn't read sign-in links by itself
// (detectSessionInUrl is off in src/data.js), so this file picks up the part after # as soon as the app starts,
// before the router can tidy the address, and takes it out of the address bar so the keys don't stay in the history.
// If the link lands on another page (e.g. the home page, when Supabase falls back to the Site URL),
// the root layout sends it on to /reset.

let pending = null;

function read() {
  if (typeof window === 'undefined' || !window.location || !window.history) return;
  const h = window.location.hash || '';
  if (h.length < 2) return;
  const q = new URLSearchParams(h.slice(1));
  const access_token = q.get('access_token'), refresh_token = q.get('refresh_token');
  const err = q.get('error_code') || q.get('error');
  if (q.get('type') === 'recovery' && access_token && refresh_token) pending = { access_token, refresh_token };
  // an expired or used email link, wherever it lands (Supabase sends it to the Site URL when /reset isn't an allowed
  // redirect): only Supabase's email links carry otp_expired or "Email link" in the address
  else if (err && (/\/reset\/?$/.test(window.location.pathname) || err === 'otp_expired' || /email link/i.test(q.get('error_description') || '')))
    pending = { error: err === 'otp_expired' ? 'expired' : 'bad' };
  else return;
  clearHash();
}

// Take the keys out of the address bar. The router can put the starting address back once it's set up, so the reset
// page calls this again after it has the keys.
export function clearHash() {
  if (typeof window === 'undefined' || !window.location || !window.history || !window.location.hash) return;
  try { window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search); } catch {}
}
read();

// Is a reset link waiting to be used? (the root layout uses this to open /reset)
export const hasRecovery = () => !!pending;

// The reset page takes it once: { access_token, refresh_token } or { error: 'expired' | 'bad' } or null
export function takeRecovery() { const p = pending; pending = null; return p; }

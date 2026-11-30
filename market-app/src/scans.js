// Free scans (30 Nov 2026, like Collectr): once Pro is switched on, free accounts get a number of camera/photo
// scans a month (owner's scan_free setting, default 30); Pro members scan as much as they like. While Pro is off
// nobody is limited. Signed in: counted in the database (supabase/2026-11-30-pro-tiers.sql). Signed out:
// counted on this device. If the database step isn't there yet, or the network fails, the scan is allowed.
import { useEffect, useState } from 'react';
import { supabase } from './data';
import { getSettings } from './earn';
import { getPref, setPref } from './prefs';

export const SCAN_FREE = 30;
export const scanFree = (s = getSettings()) => (Number.isInteger(Number(s.scan_free)) && s.scan_free !== '' && s.scan_free != null ? Number(s.scan_free) : SCAN_FREE);

// first day of this month and of next month, Melbourne time (yyyy-mm-dd)
export function monthOf(now = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Melbourne', year: 'numeric', month: '2-digit' })
    .formatToParts(now).map(x => [x.type, x.value]));
  const y = Number(p.year), m = Number(p.month);
  const pad = n => String(n).padStart(2, '0');
  return { month: `${y}-${pad(m)}-01`, resets: m === 12 ? `${y + 1}-01-01` : `${y}-${pad(m + 1)}-01` };
}
export const resetsText = iso => new Date(iso + 'T12:00:00').toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });

let info = null;
const subs = new Set();
const tell = x => { info = x; subs.forEach(f => f(x)); };

// { unlimited, limit, used, left, resets } or null while unknown
export function useScans(session, plan) {
  const [x, setX] = useState(info);
  const uid = session?.user?.id || null, limited = plan.live && !plan.member;
  useEffect(() => { subs.add(setX); return () => subs.delete(setX); }, []);
  useEffect(() => { refreshScans(uid, limited); }, [uid, limited]);
  return x;
}

export async function refreshScans(uid, limited) {
  const lim = scanFree(), { month, resets } = monthOf();
  if (!limited) return tell({ unlimited: true, limit: lim, used: 0, left: null, resets });
  if (!uid || !supabase) {
    const c = await getPref('scanCount', null);
    const used = c && c.month === month ? c.n : 0;
    return tell({ unlimited: false, limit: lim, used, left: Math.max(0, lim - used), resets, device: true });
  }
  try {
    const r = await supabase.rpc('my_scans');
    if (r.error) throw r.error;
    return tell({ ...r.data, unlimited: !!r.data.unlimited });
  } catch { return tell({ unlimited: true, limit: lim, used: 0, left: null, resets, unknown: true }); }
}

// the scanner read a card: use one scan. { ok, left, limit, resets, unlimited }
export async function spendScan(uid, limited) {
  const lim = scanFree(), { month, resets } = monthOf();
  if (uid && supabase) {
    try {
      const r = await supabase.rpc('use_scan');
      if (r.error) throw r.error;
      const x = { ...r.data, unlimited: !!r.data.unlimited };
      tell(x);
      // the database says Pro is on and this account is limited, or not: trust it over this phone's copy
      return x;
    } catch {
      return { ok: true, unlimited: true, limit: lim, resets, unknown: true };   // not set up yet / offline: let it through
    }
  }
  if (!limited) return { ok: true, unlimited: true, limit: lim, resets };
  const c = await getPref('scanCount', null);
  const used = c && c.month === month ? c.n : 0;
  if (used >= lim) { const x = { ok: false, unlimited: false, limit: lim, used, left: 0, resets, device: true }; tell(x); return x; }
  setPref('scanCount', { month, n: used + 1 });
  const x = { ok: true, unlimited: false, limit: lim, used: used + 1, left: Math.max(0, lim - used - 1), resets, device: true };
  tell(x);
  return x;
}

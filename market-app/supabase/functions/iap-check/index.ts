// OneMate · iap-check (8 Dec 2026). The phone app calls this right after someone buys or restores Pro through
// Apple or Google. It asks RevenueCat (which checks the receipt with Apple / Google) whether this account has the
// "pro" entitlement, and writes the answer into `members`, so Pro switches on straight away everywhere
// (website included). Renewals and cancellations are picked up by iap_sync.py on GitHub.
//
// Deploy: Supabase → Edge Functions → Deploy a new function → name it iap-check → paste this file → Deploy.
// Secret: Edge Functions → Secrets → REVENUECAT_SECRET_KEY = RevenueCat's secret API key (sk_…).
// Turn "Verify JWT with legacy secret" OFF: the code below checks the sign-in itself (getUser) and works with the new keys.
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

// RevenueCat subscriber → members row fields (keep in step with member_from_rc in iap_sync.py)
export function memberFromRC(sub: any, now = new Date()) {
  const ent = sub?.entitlements?.pro;
  if (!ent || !ent.expires_date) return null;                       // never had Pro, or a lifetime purchase (not sold)
  const s = sub?.subscriptions?.[ent.product_identifier] || {};
  const source = s.store === 'play_store' ? 'google' : 'apple';
  const until = new Date(ent.expires_date);
  const status = s.refunded_at ? 'refunded'
    : s.billing_issues_detected_at && until > now ? 'past_due'
    : s.unsubscribe_detected_at ? 'canceled'
    : s.period_type === 'trial' ? 'trialing' : 'active';
  return { source, until: until.toISOString(), status, note: source === 'google' ? 'Google Play' : 'App Store' };
}

// Which one wins when the account already has Pro from somewhere else: someone who also pays on the website (or has
// a longer gift) keeps the longer one. The free trial never beats a plan they've bought (28 Dec 2026): Apple's test
// purchases last a day or less, so buying during the 7-day trial left the Pro page saying "free trial".
export function keepCurrent(cur: any, row: any, now = new Date()) {
  if (!cur || cur.source === row.source || !(new Date(cur.until) > new Date(row.until))) return false;
  return !(cur.source === 'trial' && new Date(row.until) > now);
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return json('ok');
  const url = Deno.env.get('SUPABASE_URL')!, service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, rc = Deno.env.get('REVENUECAT_SECRET_KEY');
  if (!rc) return json({ error: 'REVENUECAT_SECRET_KEY is not set' }, 500);
  const admin = createClient(url, service, { auth: { persistSession: false } });
  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  const { data: who } = await admin.auth.getUser(token);
  const uid = who?.user?.id;
  if (!uid) return json({ error: 'Sign in first' }, 401);

  const r = await fetch(`https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(uid)}`, { headers: { Authorization: `Bearer ${rc}`, Accept: 'application/json' } });
  if (!r.ok) return json({ error: `RevenueCat answered ${r.status}` }, 502);
  const row = memberFromRC((await r.json()).subscriber);
  const { data: cur } = await admin.from('members').select('source,until').eq('user_id', uid).maybeSingle();
  if (!row) return json({ member: !!(cur && new Date(cur.until) > new Date()), changed: false });
  if (keepCurrent(cur, row)) return json({ member: true, changed: false, source: cur.source, until: cur.until });
  const { error } = await admin.from('members').upsert({ user_id: uid, ...row, stripe_sub: null, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
  if (error) return json({ error: error.message }, 500);
  return json({ member: new Date(row.until) > new Date(), changed: true, ...row });
});

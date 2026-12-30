// The deals board, the top pick and the owner's review list, once they're kept out of the public price file
// (30 Dec 2026, private_feed.py and supabase/2026-12-30-audit-fixes.sql). The database answers testers and the owner only.
// Until the file says "private", nothing here runs and the file has everything, as before.
export async function withPrivate(j, ask) {
  if (!j || !j.private || !ask) return j;
  const got = await ask().catch(() => null);
  if (!got) return j;                         // signed out, not a tester, or no connection: no board, never an error
  const { listing_time, ...rest } = got;
  return { ...j, ...rest, updated: Math.max(j.updated || 0, listing_time || 0) };
}
export const askWith = supabase => (supabase ? async () => {
  const { data: s } = await supabase.auth.getSession();
  if (!s || !s.session) return null;
  const { data, error } = await supabase.rpc('deals_private');
  return error ? null : data;
} : null);

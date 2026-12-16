// Deal Checker, server piece (16 Dec 2026). The only thing the app can't do itself: read one eBay listing, because
// the eBay keys must never sit inside the app. Everything else (which card it is, what it sells for, the verdict)
// happens in the app from deal_check.json, with the deals feed's own rules (market-app/src/dealcheck.js).
//
// Deployed in Supabase under the name "smooth-task" (16 Dec 2026, from the dashboard); the app calls that name.
//
// Called by a signed-in member with { item: "<eBay item number>" }, or { link: "https://ebay.io/m/..." } for the
// short links the eBay app's Share button gives (16 Dec 2026: followed here, eBay addresses only). It:
//   1. asks the database whether this member may check (Pro, 30 a day): public.deal_check_start
//   2. reads the listing from eBay's Browse API (Australian marketplace, delivered to Australia)
//   3. sends back only what the verdict needs
// Answers: { ok: true, id, left, listing } or { ok: false, why: 'signin' | 'pro' | 'limit' | 'gone' | 'options' | 'short' | 'ebay' | 'setup' }
//
// Secrets (Supabase > Edge Functions > Secrets): EBAY_CLIENT_ID, EBAY_CLIENT_SECRET.
// SUPABASE_URL and SUPABASE_ANON_KEY are there already.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

let token: { value: string; until: number } | null = null;
async function ebayToken(id: string, secret: string): Promise<string> {
  if (token && Date.now() < token.until) return token.value;
  const r = await fetch("https://api.ebay.com/identity/v1/oauth2/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Authorization: "Basic " + btoa(`${id}:${secret}`) },
    body: "grant_type=client_credentials&scope=" + encodeURIComponent("https://api.ebay.com/oauth/api_scope"),
  });
  if (!r.ok) throw new Error("eBay key refused (" + r.status + ")");
  const j = await r.json();
  token = { value: j.access_token, until: Date.now() + (Number(j.expires_in || 7200) - 300) * 1000 };
  return token.value;
}
const amount = (a: any): [number | null, string] => {
  const v = a ? Number(a.value) : NaN;
  return Number.isFinite(v) ? [v, String(a.currency || "")] : [null, ""];
};
// the same reading as ebay_watch.cost / ebay_value.basics: AUD price, the cheapest AUD postage (null = not shown)
function trim(it: any) {
  const [price, currency] = amount(it.price);
  let post: number | null = null;
  for (const o of it.shippingOptions || []) {
    const [v, c] = amount(o && o.shippingCost);
    if (v != null && c === "AUD") post = post == null ? v : Math.min(post, v);
  }
  const s = it.seller || {};
  const ended = !!(it.itemEndDate && Date.parse(it.itemEndDate) < Date.now()) ||
    (it.estimatedAvailabilities || []).some((a: any) => a && a.estimatedAvailabilityStatus === "OUT_OF_STOCK");
  return {
    id: String(it.legacyItemId || ""), title: String(it.title || ""), url: String(it.itemWebUrl || "").split("?")[0],
    image: (it.image && it.image.imageUrl) || null, price, currency, post,
    country: String((it.itemLocation && it.itemLocation.country) || "").toUpperCase(),
    aspects: (it.localizedAspects || []).filter((a: any) => a && /^(card )?language$/i.test(String(a.name || "").trim())).map((a: any) => ({ name: a.name, value: a.value })),
    offers: (it.buyingOptions || []).includes("BEST_OFFER"), auction: (it.buyingOptions || []).includes("AUCTION") && !(it.buyingOptions || []).includes("FIXED_PRICE"),
    seller: s.feedbackPercentage != null ? [String(s.feedbackPercentage), Number(s.feedbackScore || 0)] : null, sellerId: s.username || null,
    ended, group: !!(it.itemGroupType || it.itemGroupHref),
  };
}

// The eBay app's Share button gives a short link (ebay.io/m/..., ebay.us/m/...) with no item number in it. Follow it,
// one hop at a time and only ever to an eBay address, until the item number shows. null = it didn't lead to a listing.
const SHORT = /^(www\.)?ebay\.(io|us)$/i, EBAY = /(^|\.)ebay\.(com|com\.au|co\.uk|ca|de|fr|it|es|us|io)$/i;
const itemIn = (u: string) => { const m = u.match(/\/itm\/(?:[^/?#]+\/)?(\d{9,14})\b/) || u.match(/[?&](?:item|itm|iid|mkrid_item)=(\d{9,14})\b/); return m ? m[1] : null; };
async function followShort(link: string): Promise<string | null> {
  let url: URL;
  try { url = new URL(link); } catch { return null; }
  if (url.protocol !== "https:" || !SHORT.test(url.hostname)) return null;
  for (let hop = 0; hop < 5; hop++) {
    const r = await fetch(url.toString(), { redirect: "manual", headers: { "User-Agent": "Mozilla/5.0 (OneMate deal checker)", Accept: "text/html" } });
    const next = r.headers.get("location");
    if (!next) {
      // no redirect: some short links answer with a small page that carries the listing's address
      const m = r.ok ? (await r.text()).slice(0, 200000).match(/https?:\/\/[a-z.]*ebay\.[a-z.]+\/itm\/(?:[^/?#"'\s]+\/)?\d{9,14}/i) : null;
      return m ? itemIn(m[0]) : null;
    }
    try { url = new URL(next, url); } catch { return null; }
    if (url.protocol !== "https:" || !EBAY.test(url.hostname)) return null;
    const id = itemIn(url.pathname + url.search);
    if (id) return id;
  }
  return null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ ok: false, why: "ebay" }, 405);
  const auth = req.headers.get("Authorization") || "";
  if (!auth) return json({ ok: false, why: "signin" }, 401);
  let item = "", link = "";
  try { const b = await req.json(); item = String(b.item || "").trim(); link = String(b.link || "").trim().slice(0, 300); } catch { /* empty */ }
  if (!link && !/^\d{9,14}$/.test(item)) return json({ ok: false, why: "ebay", note: "not an eBay item number" }, 400);
  const id = Deno.env.get("EBAY_CLIENT_ID"), secret = Deno.env.get("EBAY_CLIENT_SECRET");
  if (!id || !secret) return json({ ok: false, why: "setup" });

  // 1. may this member check? (also counts the check)
  // the project's public key: Supabase's own copy, else the one the app sent with this request (newer projects
  // use "publishable" keys and may not carry the old SUPABASE_ANON_KEY)
  const pub = Deno.env.get("SUPABASE_ANON_KEY") || req.headers.get("apikey") || "";
  if (!pub) return json({ ok: false, why: "setup", note: "no public key" });
  const db = createClient(Deno.env.get("SUPABASE_URL")!, pub, { global: { headers: { Authorization: auth } } });
  const start = await db.rpc("deal_check_start", { p_src: "ebay", p_listing: item || link });
  if (start.error) return json({ ok: false, why: /sign in/i.test(start.error.message) ? "signin" : "setup", note: start.error.message });
  if (!start.data || !start.data.ok) return json({ ok: false, why: (start.data && start.data.why) || "pro" });

  // 2. the listing
  try {
    if (link) {
      item = (await followShort(link)) || "";
      if (!item) return json({ ok: false, why: "short", id: start.data.id, left: start.data.left });
    }
    const r = await fetch("https://api.ebay.com/buy/browse/v1/item/get_item_by_legacy_id?legacy_item_id=" + item, {
      headers: {
        Authorization: "Bearer " + (await ebayToken(id, secret)), "X-EBAY-C-MARKETPLACE-ID": "EBAY_AU",
        "X-EBAY-C-ENDUSERCTX": "contextualLocation=" + encodeURIComponent("country=AU"), Accept: "application/json",
      },
    });
    if (r.status === 404) return json({ ok: false, why: "gone", id: start.data.id, left: start.data.left });
    const body = await r.json().catch(() => ({}));
    if (!r.ok) {
      // a listing with options (pick a card from a menu) has no single price: eBay answers with error 11006
      const opts = (body.errors || []).some((e: any) => e && (e.errorId === 11006 || /item group/i.test(String(e.message || ""))));
      return json({ ok: false, why: opts ? "options" : "ebay", id: start.data.id, left: start.data.left, note: "eBay " + r.status });
    }
    return json({ ok: true, id: start.data.id, left: start.data.left, listing: trim(body) });
  } catch (e) {
    return json({ ok: false, why: "ebay", id: start.data.id, left: start.data.left, note: String((e as Error).message || e) });
  }
});

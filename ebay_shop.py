"""eBay shop rows for the OneMate app (Market > Shop > eBay), like Collectr's Shop tab.

Every 15 minutes (.github/workflows/ebay-shop.yml) this asks eBay's official Browse API (eBay Australia,
listings that post to Australia) for a few fixed rows:

    Auctions ending soon - graded     auctions, soonest ending first
    Auctions ending soon - sealed
    Buy It Now - graded               newest first
    Buy It Now - sealed
    New from <newest set>             singles and sealed from the newest released booster, newest first

and saves each row to the `ebay_shop` table (market-app/supabase/2026-12-08-ebay-shop.sql), which anyone
can read. The app counts the auction clocks down itself and drops listings that have ended, so the
15-minute gap only makes bid counts a little old. Tapping a listing opens it on eBay through the app's
eBay Partner Network link (src/earn.js), so nothing here needs the campaign ID.

Needs EBAY_CLIENT_ID / EBAY_CLIENT_SECRET (a Production keyset) and SUPABASE_URL / SUPABASE_SERVICE_KEY.
Without them it does nothing. A row whose search fails keeps what it showed last time.

Try it (prints the rows, saves nothing):   python ebay_shop.py --dry
"""
import base64
import datetime
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

SEARCH_URL = "https://api.ebay.com/buy/browse/v1/item_summary/search"
TOKEN_URL = "https://api.ebay.com/identity/v1/oauth2/token"
KEEP = 24                    # listings kept per row
ENDS_AFTER_MIN = 10          # an auction must have at least this long left to be saved (the next run is 15 min away)
MIN_PCT, MIN_COUNT = 97.0, 10   # seller feedback (no feedback shown = let through)
MIN_PRICE = 5.0
PER_SELLER = 4               # at most this many listings from one seller in a row, so one big seller can't fill it

GRADED = re.compile(r"\b(psa|bgs|cgc|beckett|sgc)\s*(gem\s*(mint|mt)\s*)?(10|9\.5|9|8\.5|8|7\.5|7|6|5|4|3|2|1)\b"
                    r"|\b(psa|bgs|cgc|beckett|sgc)\b|\bgraded\b|\bslab(bed)?\b", re.I)
SEALED = re.compile(r"\b(booster\s*box(es)?|booster\s*packs?|booster|sealed|display|case|tin|double\s*pack|"
                    r"starter\s*deck|deck|premium\s*collection|gift\s*collection|bundle|box)\b", re.I)
CARDY = re.compile(r"\b(cards?|tcg|ccg|game|bandai|(op|eb|st|prb)\s*-?\s*\d{1,2}|booster|psa|bgs|cgc)\b", re.I)
JUNK = re.compile(r"\b(proxy|proxies|custom|fan\s*-?\s*made|fanmade|fan\s*art|replica|reproduction|orica|unofficial|"
                  r"digital|code\s*card|empty|box\s*only|case\s*only|opened|resealed|read\s*desc(ription)?|"
                  r"sleeves?|playmat|binder|toploader|deck\s*box|storage|figure|figurine|plush|poster|"
                  r"pokemon|pok[eé]mon|yu-?gi-?oh|dragon\s*ball|lorcana|magic\s*the|mtg|digimon|"
                  r"t-?shirt|hoodie|dvd|blu-?ray|manga\s*vol|lot\s*of\s*\d{2,})\b", re.I)
# a single card, not sealed: a card number (OP05-119), pick-your-card listings, "box topper", rarity words
SINGLE = re.compile(r"\b(op|eb|st|prb|p)\s*-?\s*\d{0,2}\s*-\s*\d{3}\b|\b(single|singles|pick|choose|select|card\s*#|topper|"
                    r"pack\s*fresh|near\s*mint|nm|alt\s*art|alternate\s*art|parallel|manga\s*rare|sr|sec|sp|leader|don!*|"
                    r"lot|no\s*cards?|tins?\s*only|only|used|opened|novel|books?|magazine)\b", re.I)
GRADE = re.compile(r"\b(psa|bgs|cgc|beckett|sgc)\s*(?:gem\s*(?:mint|mt)\s*|mint\s*|pristine\s*)?(10|9\.5|9|8\.5|8|7\.5|7|6|5|4|3|2|1)\b", re.I)


def rows(cat, today=None):
    """The rows to fetch. The last one follows the newest booster that's already out."""
    today = today or datetime.date.today().isoformat()
    out = [
        {"id": "ending_graded", "title": "Auctions ending soon · Graded", "kind": "auction", "need": "graded",
         "q": "one piece (psa, bgs, cgc)", "opt": "AUCTION", "sort": "endingSoonest"},
        {"id": "ending_sealed", "title": "Auctions ending soon · Sealed", "kind": "auction", "need": "sealed",
         "q": "one piece card (booster, sealed, tin, deck, box)", "opt": "AUCTION", "sort": "endingSoonest"},
        {"id": "bin_graded", "title": "Buy It Now · Graded", "kind": "bin", "need": "graded",
         "q": "one piece (psa, bgs, cgc)", "opt": "FIXED_PRICE", "sort": "newlyListed"},
        {"id": "bin_sealed", "title": "Buy It Now · Sealed", "kind": "bin", "need": "sealed",
         "q": "one piece card (booster, sealed, tin, deck, box)", "opt": "FIXED_PRICE", "sort": "newlyListed"},
    ]
    out_sets = [s for s in (cat or {}).get("sets") or []
                if s.get("kind") == "booster" and s.get("date") and s["date"] <= today and re.fullmatch(r"(OP|EB)\d+", s.get("code") or "")]
    if out_sets:
        s = max(out_sets, key=lambda x: x["date"])
        code = s["code"]
        nice = re.sub(r"^(OP|EB)(\d+)$", r"\1-\2", code)
        name = re.sub(r"^[A-Z]+\d+:\s*", "", s.get("name") or "")
        out.append({"id": "latest_set", "title": f"New from {nice}" + (f" · {name}" if name else ""), "kind": "bin", "need": "set",
                    "code": code, "q": f"one piece ({code}, {nice})", "opt": "FIXED_PRICE", "sort": "newlyListed"})
    for i, r in enumerate(out):
        r["sort_order"] = i
    return out


# ---------------------------------------------------------------- reading one listing
def _num(x):
    try:
        return float(x)
    except (TypeError, ValueError):
        return None


def _aud(a):
    a = a or {}
    if str(a.get("currency") or "") != "AUD":
        return None
    return _num(a.get("value"))


def fits(row, title):
    """Is this listing right for the row? Titles only: eBay's search is loose."""
    t = " " + re.sub(r"\s+", " ", title) + " "
    if not re.search(r"one\s*piece|ワンピース", t, re.I) or JUNK.search(t) or not CARDY.search(t):
        return False
    graded = bool(GRADED.search(t))
    if row["need"] == "graded":
        return graded
    if row["need"] == "sealed":
        return not graded and bool(SEALED.search(t)) and not SINGLE.search(t)
    if row["need"] == "set":
        code = row["code"]
        return bool(re.search(rf"\b{code[:2]}\s*-?\s*{int(code[2:]):02d}\b", t, re.I))
    return True


def listing(row, it, now):
    """What the app shows for one eBay listing, or None to skip it."""
    title = re.sub(r"\s+", " ", str(it.get("title") or "")).strip()
    iid = str(it.get("itemId") or "")
    if not title or not iid or it.get("itemGroupType") or it.get("itemGroupHref") or not fits(row, title):
        return None
    s = it.get("seller") or {}
    pct, n = _num(s.get("feedbackPercentage")), _num(s.get("feedbackScore"))
    if (pct is not None and pct < MIN_PCT) or (n is not None and n < MIN_COUNT):
        return None
    opts = it.get("buyingOptions") or []
    if row["kind"] == "auction" and "AUCTION" not in opts:
        return None
    if row["kind"] == "bin" and "FIXED_PRICE" not in opts:
        return None
    auction = row["kind"] == "auction"          # an auction with a Buy It Now price shows as Buy It Now in the BIN rows
    price = _aud(it.get("currentBidPrice")) if auction else None
    if price is None:
        price = _aud(it.get("price"))
    if price is None or (not auction and price < MIN_PRICE):
        return None
    end = it.get("itemEndDate")
    if auction:
        try:
            ends = datetime.datetime.fromisoformat(str(end).replace("Z", "+00:00")).timestamp()
        except ValueError:
            return None
        if ends - now < ENDS_AFTER_MIN * 60:
            return None
    post = None
    for o in it.get("shippingOptions") or []:
        v = _aud((o or {}).get("shippingCost"))
        if v is not None:
            post = v if post is None else min(post, v)
    img = ((it.get("image") or {}).get("imageUrl") or ((it.get("thumbnailImages") or [{}])[0] or {}).get("imageUrl") or "")
    img = re.sub(r"/s-l\d+\.", "/s-l500.", img)
    url = str(it.get("itemWebUrl") or "").split("?")[0] or f"https://www.ebay.com.au/itm/{it.get('legacyItemId', '')}"
    g = GRADE.search(title)
    out = {"id": iid, "t": title[:140], "img": img or None, "url": url, "p": round(price, 2),
           "post": None if post is None else round(post, 2),
           "loc": str((it.get("itemLocation") or {}).get("country") or "").upper()[:2] or None,
           "kind": "auction" if auction else "bin"}
    if auction:
        out["end"] = str(end)
        out["bids"] = int(_num(it.get("bidCount")) or 0)
    if "BEST_OFFER" in opts:
        out["offers"] = True
    if g:
        out["grade"] = f"{g.group(1).upper()} {g.group(2)}"
    out["_seller"] = str(s.get("username") or "")
    return out


def pick(row, items, now):
    out, seen, per = [], set(), {}
    for it in items:
        x = listing(row, it, now)
        if not x or x["id"] in seen:
            continue
        key = (x["t"].lower(), x["p"])          # the same seller listing the same thing twice
        seller = x.pop("_seller")
        if key in seen or (seller and per.get(seller, 0) >= PER_SELLER):
            continue
        per[seller] = per.get(seller, 0) + 1
        seen.update({x["id"], key})
        out.append(x)
        if len(out) >= KEEP:
            break
    return out


# ---------------------------------------------------------------- eBay
def token(cid, secret):
    body = urllib.parse.urlencode({"grant_type": "client_credentials", "scope": "https://api.ebay.com/oauth/api_scope"}).encode()
    auth = base64.b64encode(f"{cid}:{secret}".encode()).decode()
    req = urllib.request.Request(TOKEN_URL, data=body, method="POST",
                                 headers={"Authorization": "Basic " + auth, "Content-Type": "application/x-www-form-urlencoded"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read())["access_token"]


def search(tok, row):
    f = f"buyingOptions:{{{row['opt']}}},deliveryCountry:AU,priceCurrency:AUD"
    if row["opt"] == "FIXED_PRICE":
        f += f",price:[{MIN_PRICE:.0f}..]"
    params = {"q": row["q"], "limit": "100", "sort": row["sort"], "filter": f}
    h = {"Authorization": "Bearer " + tok, "X-EBAY-C-MARKETPLACE-ID": "EBAY_AU", "Accept": "application/json",
         "Accept-Language": "en-AU", "X-EBAY-C-ENDUSERCTX": "contextualLocation=country%3DAU"}
    url = SEARCH_URL + "?" + urllib.parse.urlencode(params)
    with urllib.request.urlopen(urllib.request.Request(url, headers=h), timeout=30) as r:
        return json.loads(r.read()).get("itemSummaries") or []


# ---------------------------------------------------------------- one run
def run(fetch, cat, now, today=None, log=print):
    """[(row, items or None if the search failed)]"""
    out = []
    for row in rows(cat, today):
        try:
            items = pick(row, fetch(row), now)
            log(f"{row['title']}: {len(items)}")
        except Exception as e:  # noqa: BLE001  one bad row never stops the others
            detail = e.read().decode()[:200] if isinstance(e, urllib.error.HTTPError) else ""
            log(f"::warning::{row['title']}: eBay search failed ({e}) {detail}")
            items = None
        out.append((row, items))
    return out


def main(argv=None):
    argv = sys.argv[1:] if argv is None else argv
    dry = "--dry" in argv
    cid, secret = os.environ.get("EBAY_CLIENT_ID", "").strip(), os.environ.get("EBAY_CLIENT_SECRET", "").strip()
    if not cid or not secret:
        print("::notice::EBAY_CLIENT_ID / EBAY_CLIENT_SECRET not set: no eBay shop")
        return 0
    if not dry and (not os.environ.get("SUPABASE_URL") or not os.environ.get("SUPABASE_SERVICE_KEY")):
        print("::notice::no database secrets")
        return 0
    try:
        tok = token(cid, secret)
    except urllib.error.HTTPError as e:
        print(f"::warning::eBay didn't accept the keys ({e.code}): {e.read().decode()[:200]}")
        return 1
    try:
        cat = json.load(open(os.path.join(HERE, "market_catalog.json"), encoding="utf-8"))
    except (OSError, ValueError):
        cat = {}
    now = datetime.datetime.now(datetime.timezone.utc).timestamp()
    done = run(lambda row: search(tok, row), cat, now)
    if dry:
        for row, items in done:
            print(f"\n== {row['title']}")
            for x in items or []:
                print(f"   A${x['p']:>8.2f}  {x.get('bids', '')!s:>3}  {x.get('end', '')[:16]}  {x['loc'] or '??'}  {x['t'][:80]}")
        return 0
    import push_alerts as P   # database helper (needs the Supabase secrets)
    stamp = datetime.datetime.now(datetime.timezone.utc).isoformat()
    body = [{"id": row["id"], "title": row["title"], "sort": row["sort_order"], "kind": row["kind"], "items": items, "updated_at": stamp}
            for row, items in done if items is not None]
    if not body:
        print("::warning::every eBay search failed: nothing saved")
        return 1
    try:
        P.sb("POST", "ebay_shop?on_conflict=id", body, prefer="resolution=merge-duplicates")
        ids = ",".join(r["id"] for r in rows(cat))
        P.sb("DELETE", f"ebay_shop?id=not.in.({ids})")          # e.g. last month's "New from" row
    except RuntimeError as e:
        if "ebay_shop" in str(e) and ("404" in str(e) or "42P01" in str(e) or "PGRST205" in str(e)):
            print("::notice::the ebay_shop table isn't set up yet: run market-app/supabase/2026-12-08-ebay-shop.sql")
            return 0
        raise
    print(f"saved {len(body)} rows")
    return 0


if __name__ == "__main__":
    sys.exit(main())

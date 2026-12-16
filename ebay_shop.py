"""eBay shop rows for the OneMate app (Market > Shop > eBay), like Collectr's Shop tab.

Every 30 minutes (.github/workflows/ebay-shop.yml) this asks eBay's official Browse API (eBay Australia,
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

Price check (8 Dec 2026): each listing of a single card gets a green / yellow / red verdict, its delivered price
(price + cheapest post) against a reference for exactly that card, version, language and grade:
    raw English            TCGplayer market price (market_catalog.json, the cheapest fitting version) against the
                           item price without post (TCGplayer's price has none); A$5+ only, and none when the
                           listing is over 3x or under 0.3x it (sellers often leave "alt art" out of the title)
    graded (any grader), raw Japanese
                           the median asking price of the other Buy It Now listings of the same card + version +
                           language + grade (PSA 10 vs PSA 10 only, never PSA 9 or BGS 10), at least 3 of them
    green  at or under 90% of the reference     yellow  90-110%     red  over 110%
Auctions are judged on the current bid, so the app says "so far". Sealed and multi-card listings get none.
Listing references are cached a day in ebay_shop_refs (market-app/supabase/2026-12-08b-ebay-shop-refs.sql) and
at most NEW_REFS new ones are looked up a run, so the eBay budget stays small; without the table it still works,
it just looks up fewer.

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
NEW_REFS = 6                # eBay searches a run for new price references (about 290 a day at most; 12 -> 6 on 16 Dec 2026)
REF_HOURS = 24
REF_MIN = 3                  # listings needed for a listings reference
GOOD, HIGH = 0.90, 1.10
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


# ---------------------------------------------------------------- is the price good?
def grade_of(title):
    """'PSA 10', 'BGS 9.5' (Beckett is BGS), or None."""
    g = GRADE.search(title or "")
    if not g:
        return None
    co = g.group(1).upper()
    return f"{'BGS' if co == 'BECKETT' else co} {g.group(2)}"


def identity(title, loc):
    """(card number, 'en'|'ja', grade or None, version tags) for a listing of one single card, else None."""
    import deal_finder as df
    import ebay_value as ev
    nums = df.card_numbers(title)
    if len(nums) != 1 or df.LOTS.search(df._plain(title)):
        return None
    lang, _how = ev.language(title, loc or "")
    if lang not in ("en", "ja"):
        return None
    grade = grade_of(title)
    if not grade and GRADED.search(title):        # graded, grade unreadable ("CGC Pristine"): no fair comparison
        return None
    return next(iter(nums)), lang, grade, df.tags_of(title)


def ref_key(num, lang, grade, tags):
    return f"{num}|{lang}|{grade or 'raw'}|{','.join(sorted(tags))}"


def ref_query(num, lang, grade):
    return " ".join(x for x in ("one piece", num, grade, "japanese" if lang == "ja" else "") if x)


def ref_values(key, items):
    """From one eBay search: [[item id, delivered A$], ...] of the Buy It Now listings that are exactly this card."""
    num, lang, grade, tags = key.split("|")
    out = []
    for it in items:
        title = str(it.get("title") or "")
        if it.get("itemGroupType") or JUNK.search(title) or "FIXED_PRICE" not in (it.get("buyingOptions") or []):
            continue
        idn = identity(title, str((it.get("itemLocation") or {}).get("country") or ""))
        if not idn or ref_key(*idn) != key:
            continue
        p = _aud(it.get("price"))
        if p is None:
            continue
        posts = [v for v in (_aud((o or {}).get("shippingCost")) for o in it.get("shippingOptions") or []) if v is not None]
        out.append([str(it.get("itemId") or ""), round(p + (min(posts) if posts else 0), 2)])
    return out[:60]


def verdict(total, ref, auction):
    r = total / ref
    if not auction and r < 0.3:          # far too cheap for a Buy It Now: probably not the same card
        return None
    return "good" if r <= GOOD else "fair" if r <= HIGH else "high"


def value_rows(done, cat, cache, lookup, now, budget=NEW_REFS, log=print):
    """Adds x["v"] = {"r": reference A$, "by": "tcg"|"ask", "n": listings, "s": "good"|"fair"|"high", "pct": %}
    to the listings it can judge. cache: {key: {"vals": [[id, A$], ...], "at": epoch}}, filled in place.
    Returns the keys looked up this run."""
    import ebay_value as ev
    idx = ev.catalog_index(cat or {})
    fresh, asked, limited = [], 0, False
    # first tiles of every row first, so the lookups this run spread over all the rows
    order = sorted(((i, n, row, x) for n, (row, items) in enumerate(done) for i, x in enumerate(items or [])), key=lambda t: (t[0], t[1]))
    for _i, _n, row, x in order:
        if True:
            if row["need"] == "sealed":
                continue
            idn = identity(x["t"], x.get("loc"))
            if not idn:
                continue
            num, lang, grade, tags = idn
            total = x["p"] + (x.get("post") or 0)
            ref, by, n = None, None, 0
            if lang == "en" and not grade:
                hit = ev.en_value(idx, x["t"])
                if hit and hit[0][0] >= 5 and 0.3 <= x["p"] / hit[0][0] <= 3:
                    ref, by, n, total = hit[0][0], "tcg", 0, x["p"]
            else:
                key = ref_key(*idn)
                c = cache.get(key)
                if (not c or now - c.get("at", 0) > REF_HOURS * 3600) and asked < budget and not limited:
                    asked += 1
                    try:
                        c = cache[key] = {"vals": ref_values(key, lookup(ref_query(num, lang, grade))), "at": now}
                        fresh.append(key)
                    except Exception as e:  # noqa: BLE001  a failed lookup just leaves this listing unjudged
                        log(f"   price check failed for {key}: {e}")
                        c = None
                        if over_limit(e):          # the day's eBay allowance is gone: asking again only wastes calls
                            limited = True
                            log("   eBay's daily limit is used up: no more price checks this run")
                vals = [v for i, v in (c or {}).get("vals", []) if i != x["id"]]
                if len(vals) >= REF_MIN:
                    vals.sort()
                    m = len(vals) // 2
                    ref, by, n = (vals[m] if len(vals) % 2 else (vals[m - 1] + vals[m]) / 2), "ask", len(vals)
            if not ref or ref <= 0:
                continue
            s = verdict(total, ref, x["kind"] == "auction")
            if s:
                x["v"] = {"r": round(ref, 2), "by": by, "n": n, "s": s, "pct": round((total / ref - 1) * 100)}
    log(f"price check: {asked} new lookups")
    return fresh


# ---------------------------------------------------------------- eBay
def token(cid, secret):
    body = urllib.parse.urlencode({"grant_type": "client_credentials", "scope": "https://api.ebay.com/oauth/api_scope"}).encode()
    auth = base64.b64encode(f"{cid}:{secret}".encode()).decode()
    req = urllib.request.Request(TOKEN_URL, data=body, method="POST",
                                 headers={"Authorization": "Basic " + auth, "Content-Type": "application/x-www-form-urlencoded"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read())["access_token"]


def search_ref(tok, q):
    """Buy It Now listings for a price reference."""
    params = {"q": q, "limit": "100", "filter": "buyingOptions:{FIXED_PRICE},deliveryCountry:AU,priceCurrency:AUD"}
    h = {"Authorization": "Bearer " + tok, "X-EBAY-C-MARKETPLACE-ID": "EBAY_AU", "Accept": "application/json"}
    with urllib.request.urlopen(urllib.request.Request(SEARCH_URL + "?" + urllib.parse.urlencode(params), headers=h), timeout=30) as r:
        return json.loads(r.read()).get("itemSummaries") or []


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
def over_limit(e):
    """True when eBay answered 429: the key's daily allowance (shared by every eBay job) is used up."""
    return isinstance(e, urllib.error.HTTPError) and e.code == 429


def run(fetch, cat, now, today=None, log=print):
    """[(row, items or None if the search failed)]. After a 429 the rest of the rows are skipped, not asked."""
    out = []
    limited = False
    for row in rows(cat, today):
        if limited:
            out.append((row, None))
            continue
        try:
            items = pick(row, fetch(row), now)
            log(f"{row['title']}: {len(items)}")
        except Exception as e:  # noqa: BLE001  one bad row never stops the others
            if over_limit(e):
                limited = True
                log("::notice::eBay's daily limit for the key is used up. The rows keep their last listings until it resets.")
            else:
                detail = e.read().decode()[:200] if isinstance(e, urllib.error.HTTPError) else ""
                log(f"::warning::{row['title']}: eBay search failed ({e}) {detail}")
            items = None
        out.append((row, items))
    return out


def load_refs(now):
    """Price references younger than REF_HOURS, or None if the ebay_shop_refs table isn't there."""
    import push_alerts as P
    since = datetime.datetime.fromtimestamp(now - REF_HOURS * 3600, datetime.timezone.utc).isoformat()
    try:
        rows_ = P.sb("GET", "ebay_shop_refs?select=key,vals,checked_at&checked_at=gte." + urllib.parse.quote(since)) or []
    except RuntimeError as e:
        print(f"::notice::no price-check cache yet (run market-app/supabase/2026-12-08b-ebay-shop-refs.sql): {str(e)[:120]}")
        return None
    out = {}
    for r in rows_:
        try:
            at = datetime.datetime.fromisoformat(str(r["checked_at"]).replace("Z", "+00:00")).timestamp()
        except (KeyError, ValueError):
            continue
        out[r["key"]] = {"vals": r.get("vals") or [], "at": at}
    return out


def save_refs(cache, fresh):
    if cache is None or not fresh:
        return
    import push_alerts as P
    body = [{"key": k, "vals": cache[k]["vals"], "checked_at": datetime.datetime.fromtimestamp(cache[k]["at"], datetime.timezone.utc).isoformat()}
            for k in fresh if k in cache]
    try:
        P.sb("POST", "ebay_shop_refs?on_conflict=key", body, prefer="resolution=merge-duplicates")
        P.sb("DELETE", "ebay_shop_refs?checked_at=lt." + urllib.parse.quote(
            (datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(days=3)).isoformat()))
    except RuntimeError as e:
        print(f"::warning::couldn't save price references: {str(e)[:160]}")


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
    hit = []
    def fetch(row):
        try:
            return search(tok, row)
        except urllib.error.HTTPError as e:
            if e.code == 429:
                hit.append(1)
            raise
    done = run(fetch, cat, now)
    cache = {} if dry else load_refs(now)
    fresh = value_rows(done, cat, {} if cache is None else cache, lambda q: search_ref(tok, q), now, NEW_REFS if cache is not None else 4)
    if dry:
        for row, items in done:
            print(f"\n== {row['title']}")
            for x in items or []:
                v = x.get("v") or {}
                mark = {"good": "GREEN", "fair": "YELLOW", "high": "RED"}.get(v.get("s"), "")
                ref = f"{mark} vs A${v['r']:.0f} {v['by']}{v['n'] or ''} {v['pct']:+d}%" if v else ""
                print(f"   A${x['p']:>8.2f}  {x.get('bids', '')!s:>3}  {x.get('end', '')[:16]}  {x['loc'] or '??'}  {x['t'][:70]:70}  {ref}")
        return 0
    import push_alerts as P   # database helper (needs the Supabase secrets)
    stamp = datetime.datetime.now(datetime.timezone.utc).isoformat()
    body = [{"id": row["id"], "title": row["title"], "sort": row["sort_order"], "kind": row["kind"], "items": items, "updated_at": stamp}
            for row, items in done if items is not None]
    if not body:
        if hit:                       # out of eBay calls for the day is not a broken job: skip quietly, old rows stay
            print("nothing saved this run (eBay daily limit)")
            return 0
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
    save_refs(cache, fresh)
    print(f"saved {len(body)} rows")
    return 0


if __name__ == "__main__":
    sys.exit(main())

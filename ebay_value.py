"""eBay good value, English + Japanese, for the OneMate app (5 Dec 2026).

Every 2 hours (.github/workflows/ebay-value.yml): read the newest eBay Buy It Now listings that post to
Australia, work out each one's language, and keep the ones listed well under what the card is worth:
  - English cards: against TCGplayer's market price (market_catalog.json), cheapest version that fits.
  - Japanese cards: against the median delivered price of the OTHER Japanese listings of the same number
    and version (needs 4+ others), so Japanese cards are never valued at English prices.
Writes ebay_value.json (committed to the repo; the app reads it from raw GitHub, like card_images.json),
shown in Market > Restocks while restocks are quiet. No database step.

Needs the repo secrets EBAY_CLIENT_ID / EBAY_CLIENT_SECRET (already used by deal-alerts). Without them it
says so and writes nothing. ~45 eBay calls a run, ~550 a day (free key: 5,000 a day, shared).

Try it:  python ebay_value.py --dry      (prints what it finds; writes nothing)
"""
import argparse
import json
import os
import re
import statistics
import sys
import time
import urllib.parse
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import deal_finder as df  # noqa: E402  (title reading: card numbers, version words, graded/lots/fakes)
import ebay_watch as ew   # noqa: E402  (eBay sign-in, calls, delivered cost incl. GST)
import top_pick as tp     # noqa: E402  (Our top pick, for Pro: the single best of these)

OUT = os.path.join(HERE, "ebay_value.json")
CATALOG = os.path.join(HERE, "market_catalog.json")
RB_CATALOG = os.path.join(HERE, "riftbound_catalog.json")     # Riftbound (7 Dec 2026): English cards vs TCGplayer
ITEM_URL = "https://api.ebay.com/buy/browse/v1/item/"

EN = dict(min_value=30.0, min_pct=25.0, min_save=10.0, floor_pct=20.0, warn_pct=40.0, sell_fee=13.0)
JA = dict(min_value=20.0, min_pct=25.0, min_save=10.0, floor_pct=30.0, min_others=4)
SELLER = {"min_pct": 97.0, "min_n": 10}
KEEP_DAYS = 3            # a listing not seen in search for 3 days drops off
REF_HOURS = 12           # Japanese comparison prices are reused for 12 hours
EN_PER_RUN, JA_PER_RUN, CARD_SEARCHES, LANG_LOOKUPS, RECHECKS = 4, 3, 8, 20, 10
RB_PER_RUN = 2
RB_SEARCHES = ["riftbound signature", "riftbound showcase", "riftbound overnumbered", "riftbound alt art", "riftbound epic foil"]
# Riftbound numbers in listing titles: "OGN-076a", "OGN 076/298", "SFD #227*"
RB_NUM = re.compile(r"(?<![a-z0-9])(ogn|ogs|sfd|unl|ven|rad|lgc|sgn)\s*[-#·•]?\s*(\d{1,3})([a-z*]?)(?:\s*/\s*\d{2,3})?(?![0-9])", re.I)
JA_SEARCHES = ["one piece card japanese", "one piece japanese alt art", "one piece japanese manga",
               "one piece japanese sp parallel", "one piece japanese promo", "one piece japanese super parallel",
               "one piece card game japanese sec"]

KANA = re.compile(r"[぀-ヿ]")
KANJI = re.compile(r"[一-鿿]")
HANGUL = re.compile(r"[가-힯]")
JA_WORDS = re.compile(r"\b(japanese|japan|jpn|jp|jap)\b")
EN_WORDS = re.compile(r"\b(english|eng|en)\b|not japanese")
OTHER_WORDS = re.compile(r"\b(chinese|china|simplified|traditional|korean|korea|kor|thai|french|italian|german|spanish|"
                         r"portuguese|cn|tc|sc)\b")
JA_ONLY = re.compile(r"\b(weekly )?sho?u?nen jump|weekly jump|v ?jump|saikyou? jump|jump festa|jump victory carnival|jf20\d\d\b")
EN_ANNIV = re.compile(r"japanese (1st|2nd|first|second) anniversary")
ASIA = {"CN", "HK", "TW", "KR", "MO", "TH", "ID", "VN"}


# ---------------------------------------------------------------- reading a listing
def language(title, country, aspects=None):
    """('en' | 'ja', how we know: 'ebay' | 'title' | 'seller' | 'guess'), or (None, why) to leave it out."""
    lang = None
    for a in aspects or []:
        if str(a.get("name") or "").strip().lower() in ("language", "card language"):
            lang = str(a.get("value") or "").strip().lower()
    t, raw = df._plain(title), str(title or "")
    said_ja = bool(JA_WORDS.search(t) or KANA.search(raw) or JA_ONLY.search(t)) and not EN_ANNIV.search(t)
    said_en = bool(EN_WORDS.search(t)) or bool(EN_ANNIV.search(t))
    other = bool(OTHER_WORDS.search(t) or HANGUL.search(raw) or (KANJI.search(raw) and not KANA.search(raw)))
    by_title = None if other or (said_ja and said_en) else "ja" if said_ja else "en" if said_en else None
    if lang:
        field = "ja" if "japan" in lang else "en" if "english" in lang else "other"
        if field == "other" or (by_title and by_title != field):
            return None, "language field disagrees or isn't English/Japanese"
        return field, "ebay"
    if other or (said_ja and said_en):
        return None, "other language or both"
    if by_title:
        return by_title, "title"
    c = (country or "").upper()
    if c == "JP":
        return "ja", "seller"
    if c in ASIA:
        return None, "seller in Asia, language not stated"
    return "en", "guess"


# also out (6 Dec 2026): "DIY" proxies, graded copies written "PSA10", "with damage", and multi-card sets
MORE_JUNK = re.compile(r"\b(diy|(psa|bgs|cgc) ?\d+|damage|deck parts|\d ?piece set)\b")


def junk(title):
    t = df._plain(title)
    return any(rx.search(t) for rx in (df.GRADED, df.LOTS, df.DAMAGED, df.FAKES, MORE_JUNK)) or \
        any(ew._has(ew._norm(title), w) for w in ew.SKIP_ALL)


def versions(name):
    """'Monkey.D.Luffy (Alternate Art) (Manga)' -> 'Alternate Art Manga' (number-only brackets dropped)."""
    return " ".join(v for v in re.findall(r"\(([^)]*)\)", name or "") if not re.fullmatch(r"\s*\d+\s*", v))


def catalog_index(cat):
    """card number -> [(version tags, market A$, app key, name)] for English cards with a market price."""
    fx = float((cat.get("meta") or {}).get("fx") or 1.5)
    by = {}
    for row in cat.get("cards") or []:
        pid, _set, num, name, _r, kind, m = row[:7]
        if kind != "card" or not num or m is None or "japanese" in str(name).lower():
            continue
        by.setdefault(num.upper(), []).append((df.tags_of(versions(name)), round(float(m) * fx, 2), "t:" + str(pid), name))
    return by


def rb_numbers(title):
    return {f"{m.group(1).upper()}-{int(m.group(2)):03d}{m.group(3).lower()}" for m in RB_NUM.finditer(str(title or ""))}


def rb_index(cat):
    """Riftbound: card number (upper case, version letter/star included) -> [(market A$, app key, name)]."""
    fx = float((cat.get("meta") or {}).get("fx") or 1.5)
    by = {}
    for row in cat.get("cards") or []:
        pid, _set, num, name, _r, kind, m = row[:7]
        if kind == "card" and num and m is not None:
            by.setdefault(num.upper(), []).append((round(float(m) * fx, 2), "r:" + str(pid), name))
    return by


def rb_value(idx, title):
    """((market A$, key, name), number) for a Riftbound listing: the version the title asks for (signature,
    alternate art, overnumbered), else the number as written. None if it names 0 or 2+ cards."""
    nums = rb_numbers(title)
    if len(nums) != 1:
        return None
    num = next(iter(nums)).upper()
    base = re.sub(r"[A-Z*]$", "", num)
    t = df._plain(title)
    tries = [num]
    if re.search(r"\bsig(nature|ned)?\b", t):
        tries.insert(0, base + "*")
    elif re.search(r"\balt(ernate)? ?art\b", t):
        tries.insert(0, base + "A")
    for k in tries:
        if k in idx:
            return min(idx[k]), k
    return None


def en_value(idx, title):
    nums = df.card_numbers(title)
    if len(nums) != 1:
        return None
    num = next(iter(nums))
    want = df.tags_of(title)
    fits = [(m, k, n) for tags, m, k, n in idx.get(num, []) if tags == want]
    return (min(fits), num) if fits else None


def basics(item):
    """What every kept listing needs, or None (multi-variation, no AUD price, low seller feedback...)."""
    title = str(item.get("title") or "")
    if not title or item.get("itemGroupType") or item.get("itemGroupHref") or junk(title):
        return None
    if not ew.seller_ok(item, SELLER):
        return None
    c = ew.cost(item, add_gst=True)
    iid = str(item.get("itemId") or "")
    if c is None or not iid:
        return None
    price, post, gst, total = c
    seller = item.get("seller") or {}
    country = str((item.get("itemLocation") or {}).get("country") or "").upper()
    return {"id": iid, "title": re.sub(r"[\[\]]", "", title).strip(),
            "url": str(item.get("itemWebUrl") or "").split("?")[0] or f"https://www.ebay.com.au/itm/{item.get('legacyItemId', '')}",
            "image": (item.get("image") or {}).get("imageUrl"), "price": price, "post": post, "gst": gst,
            "total": round(total + (8.0 if post is None else 0), 2), "post_guess": post is None,
            "country": country, "where": ew.COUNTRY.get(country, country),
            "offers": "BEST_OFFER" in (item.get("buyingOptions") or []),
            "seller": [seller.get("feedbackPercentage"), seller.get("feedbackScore")]}


def ref_key(num, tags):
    return num + "|" + ",".join(sorted(tags))


def ja_ref(listings, num, tags, skip_id):
    """Median delivered price of the other Japanese listings of this number + version, how many, the
    cheapest, and the lower quartile (how tight the prices are: a wide spread means mixed versions)."""
    vals = sorted(x["total"] for x in listings if x["num"] == num and x["tags"] == tags and x["id"] != skip_id)
    if not vals:
        return None, 0, None, None
    p25 = statistics.quantiles(vals, n=4)[0] if len(vals) >= 2 else vals[0]
    return round(statistics.median(vals), 2), len(vals), vals[0], round(p25, 2)


# ---------------------------------------------------------------- eBay
def search(cid, secret, q, now, min_price=5):
    return df.fetch(cid, secret, q, min_price, now)


def get_item(cid, secret, iid, now):
    req = urllib.request.Request(ITEM_URL + urllib.parse.quote(iid, safe="|"), headers={
        "Authorization": f"Bearer {ew._get_token(cid, secret, now)}", "X-EBAY-C-MARKETPLACE-ID": ew.MARKETPLACE,
        "Accept": "application/json"})
    try:
        return ew._call(req)
    except ew.EbayError as e:
        if "404" in str(e) or "HTTP 404" in str(e):
            return {"_gone": True}
        raise


def en_queries(cat, hour):
    fx = float((cat.get("meta") or {}).get("fx") or 1.5)
    counts = {}
    for row in cat.get("cards") or []:
        if row[5] == "card" and row[2] and row[6] and row[6] * fx >= EN["min_value"]:
            code = row[2].split("-")[0].upper()
            if code != "P":
                counts[code] = counts.get(code, 0) + 1
    sets = sorted((c for c, n in counts.items() if n >= 3), key=lambda c: (-counts[c], c))
    qs = ["one piece card alt art", "one piece manga rare", "one piece sp card"] + [f"one piece {c}" for c in sets]
    start = (hour * EN_PER_RUN) % max(1, len(qs))
    return (qs[start:] + qs[:start])[:EN_PER_RUN]


def ja_queries(cat, hour):
    sets = [s["code"] for s in cat.get("sets") or [] if re.fullmatch(r"(OP|EB)\d+", s.get("code") or "")][:12]
    qs = JA_SEARCHES + [f"one piece japanese {c}" for c in sets]
    start = (hour * JA_PER_RUN) % len(qs)
    return (qs[start:] + qs[:start])[:JA_PER_RUN]


# ---------------------------------------------------------------- one run
def rb_queries(cat, hour):
    sets = [s["code"] for s in cat.get("sets") or [] if s.get("kind") == "booster" and s.get("date", "") <= time.strftime("%Y-%m-%d")][:6]
    qs = RB_SEARCHES + [f"riftbound {c}" for c in sets]
    start = (hour * RB_PER_RUN) % max(1, len(qs))
    return (qs[start:] + qs[:start])[:RB_PER_RUN]


def run(cid, secret, cat, old, now, log=print, rb_cat=None):
    idx = catalog_index(cat)
    hour = int(now // 3600)
    # listings kept from earlier runs go through today's junk and name checks too
    keep = {x["id"]: x for x in old.get("items") or [] if not junk(x.get("title"))
            and (x.get("lang") != "en" or tp.name_ok(x.get("title"), x.get("ref_name")))}
    refs = {k: v for k, v in (old.get("refs") or {}).items() if now - v[3] < REF_HOURS * 3600}
    calls = 0
    seen_en, seen_ja, seen_rb, ids = [], [], [], set()
    if rb_cat:                       # Riftbound first: its card numbers aren't One Piece's, so it's read separately
        for q in rb_queries(rb_cat, hour):
            calls += 1
            try:
                items = search(cid, secret, q, now)
            except ew.EbayError as e:
                log(f"search '{q}': {e}")
                if e.kind in ("key", "limit"):
                    return None, calls
                continue
            for it in items:
                b = basics(it)
                if not b or b["id"] in ids:
                    continue
                ids.add(b["id"])
                lang, by = language(b["title"], b["country"])
                if lang == "en":
                    seen_rb.append(dict(b, lang=lang, lang_by=by))
    for lang_wanted, qs in (("en", en_queries(cat, hour)), ("ja", ja_queries(cat, hour))):
        for q in qs:
            calls += 1
            try:
                items = search(cid, secret, q, now)
            except ew.EbayError as e:
                log(f"search '{q}': {e}")
                if e.kind in ("key", "limit"):
                    return None, calls
                continue
            for it in items:
                b = basics(it)
                if not b or b["id"] in ids:
                    continue
                ids.add(b["id"])
                lang, by = language(b["title"], b["country"])
                if not lang:
                    continue
                nums = df.card_numbers(b["title"])
                if len(nums) != 1:
                    continue
                b.update(lang=lang, lang_by=by, num=next(iter(nums)), tags=df.tags_of(b["title"]))
                (seen_ja if lang == "ja" else seen_en).append(b)
    found = []
    # Riftbound: against TCGplayer too
    ridx = rb_index(rb_cat) if rb_cat else {}
    for b in seen_rb:
        v = rb_value(ridx, b["title"])
        if not v:
            continue
        (m, key, name), num = v
        if m < EN["min_value"] or not tp.name_ok(b["title"], name):
            continue
        pct = (m - b["total"]) / m * 100
        if pct < EN["min_pct"] or m - b["total"] < EN["min_save"] or b["total"] < m * EN["floor_pct"] / 100:
            continue
        found.append(dict(b, num=num, game="rb", card=key, ref=m, ref_kind="tcgplayer", ref_n=None, ref_name=name, pct=round(pct, 1),
                          profit=round(m * (1 - EN["sell_fee"] / 100) - b["total"], 2), warn=pct >= 100 - EN["warn_pct"]))
    # English: against TCGplayer
    for b in seen_en:
        v = en_value(idx, b["title"])
        if not v:
            continue
        (m, key, name), num = v
        if m < EN["min_value"] or not tp.name_ok(b["title"], name):     # wrong number on the listing
            continue
        pct = (m - b["total"]) / m * 100
        if pct < EN["min_pct"] or m - b["total"] < EN["min_save"] or b["total"] < m * EN["floor_pct"] / 100:
            continue
        found.append(dict(b, card=key, ref=m, ref_kind="tcgplayer", ref_n=None, ref_name=name, pct=round(pct, 1),
                          profit=round(m * (1 - EN["sell_fee"] / 100) - b["total"], 2), warn=pct >= 100 - EN["warn_pct"]))
    # Japanese: against other Japanese listings of the same number + version
    searched = 0
    for b in seen_ja:
        k = ref_key(b["num"], b["tags"])
        med, n, _low, p25 = ja_ref(seen_ja, b["num"], b["tags"], b["id"])
        if n < JA["min_others"] and k in refs:
            med, n = refs[k][0], refs[k][1]
            p25 = refs[k][4] if len(refs[k]) > 4 else None
        elif n < JA["min_others"] and searched < CARD_SEARCHES:
            searched += 1
            calls += 1
            try:
                more = search(cid, secret, f"one piece {b['num']} japanese", now)
            except ew.EbayError as e:
                log(f"card search {b['num']}: {e}")
                more = []
            pool, pids = [], {b["id"]}
            for it in more:
                x = basics(it)
                if not x or x["id"] in pids:
                    continue
                pids.add(x["id"])
                lg, _ = language(x["title"], x["country"])
                if lg == "ja" and df.card_numbers(x["title"]) == {b["num"]}:
                    pool.append(dict(x, num=b["num"], tags=df.tags_of(x["title"])))
            med, n, low, p25 = ja_ref(pool + [b], b["num"], b["tags"], b["id"])
            if med is not None:
                refs[k] = [med, n, low, now, p25]
        if med is None or n < JA["min_others"] or med < JA["min_value"]:
            continue
        pct = (med - b["total"]) / med * 100
        if pct < JA["min_pct"] or med - b["total"] < JA["min_save"] or b["total"] < med * JA["floor_pct"] / 100:
            continue
        found.append(dict(b, card=None, ref=med, ref_kind="listings", ref_n=n, ref_name=None, pct=round(pct, 1),
                          profit=None, warn=False, ref_p25=p25))
    # Check the language field on new finds (eBay's item specifics beat the title)
    looked = 0
    for x in sorted(found, key=lambda x: -x["pct"]):
        old_x = keep.get(x["id"])
        if old_x and old_x.get("lang_by") == "ebay":
            x["lang_by"] = "ebay"
            continue
        if looked >= LANG_LOOKUPS:
            continue
        looked += 1
        calls += 1
        try:
            full = get_item(cid, secret, x["id"], now)
        except ew.EbayError:
            continue
        if full.get("_gone"):
            x["drop"] = True
            continue
        lg, by = language(x["title"], x["country"], full.get("localizedAspects"))
        if lg != x["lang"]:
            x["drop"] = True
        elif by == "ebay":
            x["lang_by"] = "ebay"
    for x in found:
        if x.pop("drop", False):
            keep.pop(x["id"], None)
            continue
        x.pop("tags", None)
        x.pop("country", None)
        x["found"] = (keep.get(x["id"]) or {}).get("found") or now
        x["seen"] = now
        keep[x["id"]] = x
    # Re-check the oldest shown listings: ended or sold out -> gone
    for x in sorted((x for x in keep.values() if x["seen"] < now - 3600), key=lambda x: x.get("checked") or 0)[:RECHECKS]:
        calls += 1
        try:
            full = get_item(cid, secret, x["id"], now)
        except ew.EbayError:
            continue
        x["checked"] = now
        avail = ((full.get("estimatedAvailabilities") or [{}])[0] or {}).get("estimatedAvailabilityStatus")
        c = ew.cost(full, add_gst=True) if not full.get("_gone") else None
        if full.get("_gone") or avail == "OUT_OF_STOCK" or (c and c[3] > x["total"] * 1.25):
            x["gone"] = now
        else:
            x["seen"] = now
    items = [x for x in keep.values() if not x.get("gone") and now - x["seen"] < KEEP_DAYS * 86400]
    items.sort(key=lambda x: -x["found"])
    refs = {k: v for k, v in refs.items() if now - v[3] < REF_HOURS * 3600}
    return {"updated": int(now), "items": items, "refs": refs, "counts": counts(items)}, calls


def counts(items):
    op = [x for x in items if x.get("game") != "rb"]
    return {"en": sum(1 for x in op if x["lang"] == "en"), "ja": sum(1 for x in op if x["lang"] == "ja"),
            "rb": sum(1 for x in items if x.get("game") == "rb")}


def pick_now(cid, secret, out, cat, comps, prev, now, log=print, tries=3):
    """Choose Our top pick and look at its listing once more right before showing it: still for sale, same price.
    A listing that has gone is taken off the list; one whose price went up is passed over this time."""
    calls, passed = 0, set()
    for _ in range(tries):
        pool = [x for x in out["items"] if x["id"] not in passed]
        p = tp.choose(pool, cat, comps, prev, now)
        if not p:
            return None, calls
        if prev and p["id"] == prev.get("id") and now - (prev.get("checked") or 0) < 3600:
            return p, calls                                 # looked at within the hour
        calls += 1
        try:
            full = get_item(cid, secret, p["id"], now)
        except ew.EbayError as e:
            log(f"top pick check: {e}")
            return p, calls                                 # eBay busy: the 2-hourly recheck still applies
        avail = ((full.get("estimatedAvailabilities") or [{}])[0] or {}).get("estimatedAvailabilityStatus")
        c = ew.cost(full, add_gst=True) if not full.get("_gone") else None
        if full.get("_gone") or avail == "OUT_OF_STOCK":
            log(f"top pick {p['num']} has sold; trying the next")
            out["items"] = [x for x in out["items"] if x["id"] != p["id"]]
            prev = None if prev and prev.get("id") == p["id"] else prev
            continue
        if c and c[3] > p["total"] * 1.03:
            log(f"top pick {p['num']} went up to A${c[3]:.2f}; trying the next")
            passed.add(p["id"])
            prev = None if prev and prev.get("id") == p["id"] else prev
            continue
        return p, calls
    return None, calls


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry", action="store_true", help="print what it finds; write nothing")
    a = ap.parse_args()
    cid, secret = os.environ.get("EBAY_CLIENT_ID"), os.environ.get("EBAY_CLIENT_SECRET")
    if not cid or not secret:
        print("::notice::No EBAY_CLIENT_ID / EBAY_CLIENT_SECRET secrets, so eBay isn't checked.")
        return 0
    cat = json.load(open(CATALOG, encoding="utf-8"))
    old = json.load(open(OUT, encoding="utf-8")) if os.path.exists(OUT) else {}
    rb_cat = json.load(open(RB_CATALOG, encoding="utf-8")) if os.path.exists(RB_CATALOG) else None
    out, calls = run(cid, secret, cat, old, time.time(), rb_cat=rb_cat)
    if out is None:
        print("::warning::eBay refused the key or the day's limit is used up; nothing written.")
        return 0
    comps_p = os.path.join(HERE, "ebay_comps.json")
    comps = json.load(open(comps_p, encoding="utf-8")) if os.path.exists(comps_p) else {}
    # Our top pick, one per game: One Piece from One Piece listings ("pick"), Riftbound from Riftbound's ("pick_rb")
    rb_items = [x for x in out["items"] if x.get("game") == "rb"]
    out["items"] = [x for x in out["items"] if x.get("game") != "rb"]
    out["pick"], more = pick_now(cid, secret, out, cat, comps, old.get("pick"), time.time())
    calls += more
    if rb_cat:
        rb = {"items": rb_items}
        out["pick_rb"], more = pick_now(cid, secret, rb, rb_cat, comps, old.get("pick_rb"), time.time())
        calls += more
        rb_items = rb["items"]
    out["items"] += rb_items
    out["counts"] = counts(out["items"])
    print(f"{calls} eBay calls · {out['counts']['en']} English, {out['counts']['ja']} Japanese, {out['counts']['rb']} Riftbound good-value listings")
    p = out["pick"]
    print(f"Our top pick: {p['label']} · {p['num']} A${p['total']:.2f} vs A${p['ref']:.2f} ({p['pct']:.0f}% under) {p['title'][:60]}"
          if p else "Our top pick: nothing good enough right now")
    for x in out["items"][:15]:
        print(f"  {x['lang']} {x['num']} A${x['total']:.2f} vs A${x['ref']:.2f} ({x['pct']:.0f}% under) {x['title'][:70]}")
    if not a.dry:
        with open(OUT, "w", encoding="utf-8") as f:
            json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    return 0


if __name__ == "__main__":
    sys.exit(main())

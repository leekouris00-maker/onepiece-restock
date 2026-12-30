"""eBay good value, English + Japanese, for the OneMate app (5 Dec 2026).

Every 2 hours (.github/workflows/ebay-value.yml): read the newest eBay Buy It Now listings that post to
Australia, work out each one's language, and keep the ones listed well under what the card is worth:
  - English cards: against TCGplayer's market price (market_catalog.json), cheapest version that fits.
  - Japanese cards: against the median delivered price of the OTHER Japanese listings of the same number
    and version (needs 4+ others), so Japanese cards are never valued at English prices; or, failing that,
    against eBay sales of the exact printing (13 Dec 2026).
Writes ebay_value.json (committed to the repo; the app reads it from raw GitHub, like card_images.json),
shown in Market > Restocks while restocks are quiet. No database step.

Needs the repo secrets EBAY_CLIENT_ID / EBAY_CLIENT_SECRET (already used by deal-alerts). Without them it
says so and writes nothing. ~45 eBay calls a run, ~550 a day (free key: 5,000 a day, shared).

Try it:  python ebay_value.py --dry      (prints what it finds; writes nothing)
"""
import argparse
import calendar
import datetime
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
import ebay_comps as ec   # noqa: E402  (CompsAPI: live eBay sold check of the best few top pick candidates)

OUT = os.path.join(HERE, "ebay_value.json")
CATALOG = os.path.join(HERE, "market_catalog.json")
ITEM_URL = "https://api.ebay.com/buy/browse/v1/item/"

# 13 Dec 2026: English min_pct 25 -> 20, to match "Best right now" (20% under): listings 20-25% under TCGplayer never
# reached the top pick checks at all
EN = dict(min_value=30.0, min_pct=20.0, min_save=10.0, floor_pct=20.0, warn_pct=40.0, sell_fee=13.0)
JA = dict(min_value=20.0, min_pct=25.0, min_save=10.0, floor_pct=30.0, min_others=4)
# 13 Dec 2026: a Japanese listing that fails the asking-price comparison (too few other copies, or not 25% under them)
# still gets in when eBay sales of its exact printing (the sweep's "v": 2 entries or a live check) put it SOLD_MIN_PCT
# or more under what it sells for. ref_kind "sold"; the asking median is kept in ask_med.
SOLD_MIN_PCT = 10.0      # 20 -> 10 (15 Dec 2026): "Solid value" starts at 10% under the exact card's sales
GOING_PRICE = 1.15       # ...unless 2+ other copies of the version are listed at up to 15% more than it (or less)
SELLER = {"min_pct": 97.0, "min_n": 10}
KEEP_DAYS = 3            # a listing not seen in search for 3 days drops off
REF_HOURS = 12           # Japanese comparison prices are reused for 12 hours
EN_PER_RUN, JA_PER_RUN, CARD_SEARCHES, LANG_LOOKUPS, RECHECKS = 1, 1, 5, 10, 6     # 4 and 5 -> 1 each (27 Dec 2026, see SOLD_PER_RUN)
# 16 Dec 2026: the free eBay key allows 5,000 calls a day, shared with the shop rows, card signals, deal alerts and the
# PC bot. At 48 runs a day this job alone was using ~2,900 (60 a run) and the key ran out by early evening. Card
# searches 8 -> 5, language lookups 20 -> 10, re-checks 10 -> 6: about 43 a run, ~2,050 a day.
# 12 Dec 2026: every top pick is valued on eBay sold prices of the exact printing. The best candidates without a
# fresh check get one CompsAPI search each: at most CHECKS_PER_RUN a run and CHECKS_PER_DAY a day (the Starter plan
# has 5,000 a month; ebay_comps.py keeps PICK_RESERVE a day aside for these).
CHECKS_PER_RUN, CHECKS_PER_DAY = 6, 60
# Sold-first search (12 Dec 2026): most listings the general searches find are priced at or above what they sell for.
# So each run also searches eBay for SOLD_PER_RUN cards whose exact printing has 5+ sales in 45 days (the daily sweep)
# and is worth A$50+, taking turns through them; their cheap copies then go through the same checks.
# 27 Dec 2026: 223 such cards at 8 a run took 14 hours a lap, so most good listings were old or gone when seen. Nine of
# the broad searches (English 3, Japanese 4, Australian 2) went to these instead: 17 a run, a lap in 7 hours,
# still 20 searches a run. 17 of the 18 listings on the deals board on 24-26 Dec were cards these searches cover.
SOLD_PER_RUN = 17         # 4 -> 8 (13 Dec 2026) -> 17 (27 Dec 2026): the searches that actually find picks
CHECKS = os.path.join(HERE, tp.CHECKS_FILE)
PICK_NOTE = os.path.join(HERE, "pick_notify.json")   # not committed: handed from the search step to "Tell Pro"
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
# 30 Dec 2026: "proxy" counts anywhere in a word. Two "ProxyFoil" listings were showing as deals, because it was only
# matched as a word of its own. The Deal Checker reads this same rule (deal_check_data.rules).
MORE_JUNK = re.compile(r"\b(diy|(psa|bgs|cgc) ?\d+|damage|deck parts|\d ?piece set)\b|prox(?:y|ies)")


PROXY = re.compile(r"\b(orica|metal|gold plated|fan art|inspired|unofficial|diy|custom)\b|prox(?:y|ies)")


def junk_parts(title):
    """Which of junk()'s checks fire for a title, as deal_funnel reason codes (counting only; junk() decides)."""
    t = df._plain(title)
    out = []
    if df.GRADED.search(t) or re.search(r"\b(psa|bgs|cgc) ?\d+\b", t):
        out.append("grading")
    if df.LOTS.search(t) or re.search(r"\b\d ?piece set\b", t):
        out.append("bundle")
    if df.DAMAGED.search(t) or re.search(r"\bdamage\b", t):
        out.append("condition")
    if PROXY.search(t):
        out.append("proxy")                       # 6B: counted apart from other non-cards (same decision as before)
    elif df.FAKES.search(t) or re.search(r"\bdeck parts\b", t) or any(ew._has(ew._norm(title), w) for w in ew.SKIP_ALL):
        out.append("not_card")
    return out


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


def en_fits(idx, title):
    """How many English products share this title's card number and version words (1 = the words name one printing).
    20 Dec 2026: en_value still values such a listing as the cheapest of them (it can never invent a deal that way),
    but such a listing can't be a Top pick, Solid value or board row until its photo names the printing
    (top_pick.printing_unconfirmed, which counts the same way)."""
    nums = df.card_numbers(title)
    if len(nums) != 1:
        return 0
    want = df.tags_of(title)
    return sum(1 for tags, _m, _k, _n in idx.get(next(iter(nums)), []) if tags == want)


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
            "seller": [seller.get("feedbackPercentage"), seller.get("feedbackScore")],
            "seller_id": seller.get("username"), "listed": listed_at(item)}


def listed_at(item):
    """When the listing went up (eBay's itemCreationDate), as a unix time, or None."""
    t = str(item.get("itemCreationDate") or "")[:19]
    try:
        return calendar.timegm(time.strptime(t, "%Y-%m-%dT%H:%M:%S")) if t else None
    except ValueError:
        return None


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


def search_au(cid, secret, q, now, min_price=5):
    """The same search, listings located in Australia only."""
    return df.fetch(cid, secret, q, min_price, now, local=True)


AU_PER_RUN = 1            # 3 -> 1 (27 Dec 2026, see SOLD_PER_RUN). 15 Dec 2026: Australian listings were 237 of 1,246 in the feed; no GST or overseas postage on them
AU_SEARCHES = ["one piece card game", "one piece tcg alt art", "one piece card japanese", "one piece tcg sp", "one piece manga rare",
               "one piece parallel card", "one piece tcg promo", "one piece card english", "one piece treasure rare"]


def au_queries(cat, slot):
    sets = [s["code"] for s in cat.get("sets") or [] if re.fullmatch(r"(OP|EB|PRB)\d+", s.get("code") or "")][:10]
    qs = AU_SEARCHES + [f"one piece {c}" for c in sets]
    start = (slot * AU_PER_RUN) % len(qs)
    return (qs[start:] + qs[:start])[:AU_PER_RUN]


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
def sold_targets(comps, cat, tg, now, checks=None):
    """[(key, query)] for cards with solid exact-printing sales (the daily sweep, or a live check), most sales first."""
    fx = float((cat.get("meta") or {}).get("fx") or 1.5)
    out = []
    for k, c in (checks or {}).items():
        prices = [s[1] for s in c.get("sales") or [] if tp._days_ago(s[0], now) <= tp.SOLD_DAYS]
        if len(prices) >= tp.MIN_SOLD and statistics.median(prices) * fx >= tp.TIERS[2]["min_value"] and c.get("q"):
            out.append((-len(prices), k, c["q"]))
    for k, e in ((comps or {}).get("items") or {}).items():
        t = tg.get(k)
        if "|" in k or not t or t.get("don") or t.get("extra") or (e.get("v") or 0) < 2 or (e.get("count") or 0) < tp.MIN_SOLD or not e.get("median"):
            continue
        if float(e["median"]) * fx < tp.TIERS[2]["min_value"] or tp._days_ago(e.get("newest"), now) > tp.SOLD_DAYS:
            continue
        name = re.split(r"\(| - ", str(t.get("ref") or ""))[0].strip()
        words = [tp.VERSION_WORDS.get(v, v.replace("_", " ")) for v in sorted(t.get("tags") or ())]
        q = f"one piece {t['num']} {name} " + ("japanese " if t["lang"] == "ja" else "") + " ".join(w for w in words if w)
        out.append((-(e.get("count") or 0), k, re.sub(r"\s+", " ", re.sub(r"[\[\]()!.]", " ", q)).strip()))
    out.sort()
    seen, res = set(), []
    for _, k, q in out:
        if q.lower() not in seen:
            seen.add(q.lower())
            res.append((k, q))
    return res


def sold_queries(targets, slot):
    if not targets:
        return []
    start = (slot * SOLD_PER_RUN) % len(targets)
    return [q for _, q in (targets[start:] + targets[:start])[:SOLD_PER_RUN]]


def run(cid, secret, cat, old, now, log=print, sold_qs=(), comps=None, checks=None, au_qs=(), lang_known=None, funnel=None):
    # funnel (deal_funnel.Funnel, 20 Dec 2026): counts where each search result stops. It only counts: every
    # "if funnel" line below sits beside a decision that was already there and changes none of them.
    fresh = set()

    def stop(b, reasons, words=None):
        if funnel is not None and b["id"] in fresh:
            funnel.reject(b, reasons, words)
    idx = catalog_index(cat)
    fx = float((cat.get("meta") or {}).get("fx") or 1.5)
    hour = int(now // 1800)          # half-hour slot: runs are every 30 min, and two runs in one hour searched the same things
    # listings kept from earlier runs go through today's junk and name checks too
    keep = {x["id"]: x for x in old.get("items") or [] if not junk(x.get("title"))
            and (x.get("lang") != "en" or tp.name_ok(x.get("title"), x.get("ref_name")))}
    refs = {k: v for k, v in (old.get("refs") or {}).items() if now - v[3] < REF_HOURS * 3600}
    calls = 0
    seen_en, seen_ja, ids = [], [], set()
    for lang_wanted, qs in (("en", en_queries(cat, hour)), ("ja", ja_queries(cat, hour)), ("sold", list(sold_qs)), ("au", list(au_qs))):
        for q in qs:
            calls += 1
            try:
                items = (search_au if lang_wanted == "au" else search)(cid, secret, q, now)
            except ew.EbayError as e:
                log(f"search '{q}': {e}")
                if e.kind in ("key", "limit"):
                    return None, calls
                continue
            for it in items:
                new = funnel is not None and funnel.new(it)
                b = basics(it)
                if not b or b["id"] in ids:
                    if new and not b:
                        import deal_funnel as dfn
                        funnel.reject(it, dfn.basics_why(it, junk_parts, lambda i: ew.seller_ok(i, SELLER), lambda i: ew.cost(i, add_gst=True)))
                    continue
                ids.add(b["id"])
                if new:
                    fresh.add(b["id"])
                    funnel.stage("parsed")
                lang, by = language(b["title"], b["country"])
                if by == "guess" and (lang_known or {}).get(b["id"]):
                    lang, by = lang_known[b["id"]], "photo"     # read off the card in its photo on an earlier run (lang_pass)
                if not lang:
                    stop(b, ["language"], "language can't be told")
                    continue
                nums = df.card_numbers(b["title"])
                if len(nums) != 1:
                    stop(b, ["bundle" if nums else "no_number"], "several card numbers in the title" if nums else "no card number in the title")
                    continue
                if new:
                    funnel.stage("numbered")
                num = next(iter(nums))
                # Japanese copies are compared only with the same version AND printing (magazine, storage box, event pack...)
                tags = df.tags_of(b["title"]) | (tp.printing_tags(b["title"], num) if lang == "ja" else frozenset())
                b.update(lang=lang, lang_by=by, num=num, tags=tags)
                (seen_ja if lang == "ja" else seen_en).append(b)
    found = []
    # English: against TCGplayer
    for b in seen_en:
        v = en_value(idx, b["title"])
        if not v:
            stop(b, ["no_printing"], "no catalogue version fits the title")
            continue
        (m, key, name), num = v
        if m < EN["min_value"] or not tp.name_ok(b["title"], name):     # wrong number on the listing
            stop(b, ["no_printing" if not tp.name_ok(b["title"], name) else "low_value"],
                 "card name doesn't match the number" if not tp.name_ok(b["title"], name) else f"worth under A${EN['min_value']:.0f}")
            continue
        if funnel is not None and b["id"] in fresh:
            funnel.stage("printing")
        pct = (m - b["total"]) / m * 100
        ok = pct >= EN["min_pct"] and m - b["total"] >= EN["min_save"]
        if not ok and b["total"] <= m and (comps or checks):
            # 15 Dec 2026: under TCGplayer by less than that, but 10%+ under what this exact card sells for on eBay
            s = tp.sold_for(dict(b, lang="en", card=key), 2, comps, checks, fx, now, tp.KEEP_CHECK_DAYS)
            ok = bool(s) and (s["median"] - b["total"]) / s["median"] * 100 >= SOLD_MIN_PCT \
                and s["median"] - b["total"] >= tp.SOLID["min_save"]
        if not ok or b["total"] < m * EN["floor_pct"] / 100:
            stop(b, ["savings"] if not ok else ["too_cheap"], "not far enough under its value" if not ok else "under a fifth of its value")
            continue
        found.append(dict(b, card=key, ref=m, ref_kind="tcgplayer", ref_n=None, ref_name=name, pct=round(pct, 1),
                          profit=round(m * (1 - EN["sell_fee"] / 100) - b["total"], 2), warn=pct >= 100 - EN["warn_pct"]))
    # Japanese: against other Japanese listings of the same number + version
    searched = 0
    for b in seen_ja:
        if funnel is not None and b["id"] in fresh and tp.ja_key(b, comps):
            funnel.stage("printing")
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
                if e.kind == "limit":
                    searched = CARD_SEARCHES
            pool, pids = [], {b["id"]}
            for it in more:
                x = basics(it)
                if not x or x["id"] in pids:
                    continue
                pids.add(x["id"])
                lg, _ = language(x["title"], x["country"])
                if lg == "ja" and df.card_numbers(x["title"]) == {b["num"]}:
                    pool.append(dict(x, num=b["num"], tags=df.tags_of(x["title"]) | tp.printing_tags(x["title"], b["num"])))
            med, n, low, p25 = ja_ref(pool + [b], b["num"], b["tags"], b["id"])
            if med is not None:
                refs[k] = [med, n, low, now, p25]
        pct = (med - b["total"]) / med * 100 if med else 0
        if not (med is None or n < JA["min_others"] or med < JA["min_value"]) and not (
                pct < JA["min_pct"] or med - b["total"] < JA["min_save"] or b["total"] < med * JA["floor_pct"] / 100):
            found.append(dict(b, card=None, ref=med, ref_kind="listings", ref_n=n, ref_name=None, pct=round(pct, 1),
                              profit=None, warn=False, ref_p25=p25))
            continue
        # not enough under the other listings (or too few of them): what does this exact printing sell for?
        s = tp.sold_for(dict(b, lang="ja"), 2, comps, checks, fx, now, tp.KEEP_CHECK_DAYS) if (comps or checks) else None
        if not s or s["median"] < JA["min_value"]:
            if s:
                stop(b, ["low_value"], f"sells for under A${JA['min_value']:.0f}")
            elif med is None or n < JA["min_others"]:
                stop(b, ["no_sales"], "too few other copies listed and no sales of this exact printing")
            elif med < JA["min_value"]:
                stop(b, ["low_value", "no_sales"], f"other copies ask under A${JA['min_value']:.0f}")
            else:
                stop(b, ["too_cheap" if pct >= JA["min_pct"] and b["total"] < med * JA["floor_pct"] / 100 else "savings", "no_sales"],
                     "not far enough under the other copies listed, and no sales of this exact printing")
            continue
        sm = s["median"]
        spct = (sm - b["total"]) / sm * 100
        if spct < SOLD_MIN_PCT or spct >= tp.TIERS[2]["max_pct"] or sm - b["total"] < tp.SOLID["min_save"] \
                or b["total"] < sm * JA["floor_pct"] / 100:
            stop(b, ["too_cheap" if spct >= tp.TIERS[2]["max_pct"] or b["total"] < sm * JA["floor_pct"] / 100 else "savings"],
                 "not far enough under its recent sales" if spct < tp.TIERS[2]["max_pct"] and b["total"] >= sm * JA["floor_pct"] / 100
                 else "too far under its sales to trust")
            continue
        # 2+ other copies of the same version listed at about this price or less: that's the going price, and the
        # sales are out of date or mix versions (13 Dec 2026: five Nami EB05-055 parallels at A$36-50, "sold" A$107)
        if sum(1 for y in seen_ja if y["id"] != b["id"] and y["num"] == b["num"] and y["tags"] == b["tags"]
               and y["total"] <= b["total"] * GOING_PRICE) >= 2:
            stop(b, ["savings"], "two or more other copies listed at about this price: it's the going price")
            continue
        found.append(dict(b, card=None, ref=sm, ref_kind="sold", ref_n=n, ref_name=None, pct=round(spct, 1),
                          profit=None, warn=False, ref_p25=p25, ask_med=med, sold_n=s["n"]))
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
        except ew.EbayError as e:
            if e.kind == "limit":         # the day's allowance is gone: stop asking, keep what this run found
                looked = LANG_LOOKUPS
            continue
        if full.get("_gone"):
            x["drop"] = True
            continue
        lg, by = language(x["title"], x["country"], full.get("localizedAspects"))
        if by == "guess" and x.get("lang_by") == "photo":
            continue                      # the listing still doesn't say: the photo read stands
        if lg != x["lang"]:
            x["drop"] = True
        elif by == "ebay":
            x["lang_by"] = "ebay"
    for x in found:
        if x.pop("drop", False):
            keep.pop(x["id"], None)
            stop(x, ["language"], "eBay's own fields give another language, or the listing has ended")
            continue
        if funnel is not None and x["id"] in fresh:
            funnel.stage("kept")
        tags = x.pop("tags", None)
        if tags is not None:
            x["vtags"] = sorted(tags)          # the exact version (top_pick matches Japanese sold prices on it)
        x.pop("country", None)
        if not x.get("listed"):
            x.pop("listed", None)
        x["found"] = (keep.get(x["id"]) or {}).get("found") or now
        x["seen"] = now
        keep[x["id"]] = x
    # Re-check the oldest shown listings: ended or sold out -> gone
    for x in sorted((x for x in keep.values() if x["seen"] < now - 3600), key=lambda x: x.get("checked") or 0)[:RECHECKS]:
        calls += 1
        try:
            full = get_item(cid, secret, x["id"], now)
        except ew.EbayError as e:
            if e.kind == "limit":
                break
            continue
        x["checked"] = now
        avail = ((full.get("estimatedAvailabilities") or [{}])[0] or {}).get("estimatedAvailabilityStatus")
        c = ew.cost(full, add_gst=True) if not full.get("_gone") else None
        if full.get("_gone") or avail == "OUT_OF_STOCK" or (c and c[3] > x["total"] * 1.25):
            x["gone"] = now
        else:
            x["seen"] = now
    # Listings in on their sales are judged again every run against everything listed now (going price, too cheap)
    vt = lambda y: frozenset(y.get("vtags") if y.get("vtags") is not None else y.get("tags") or ())
    pool = {y["id"]: y for y in list(keep.values()) + seen_ja if y.get("lang", "ja") == "ja"}
    for x in [x for x in keep.values() if x.get("ref_kind") == "sold"]:
        near = sum(1 for y in pool.values() if y["id"] != x["id"] and y.get("num") == x.get("num") and vt(y) == vt(x)
                   and y.get("total") and y["total"] <= x["total"] * GOING_PRICE)
        if near >= 2 or (x.get("pct") or 0) >= tp.TIERS[2]["max_pct"]:
            keep.pop(x["id"], None)
    items = [x for x in keep.values() if not x.get("gone") and now - x["seen"] < KEEP_DAYS * 86400]
    items.sort(key=lambda x: -x["found"])
    refs = {k: v for k, v in refs.items() if now - v[3] < REF_HOURS * 3600}
    return {"updated": int(now), "items": items, "refs": refs,
            "counts": {"en": sum(1 for x in items if x["lang"] == "en"), "ja": sum(1 for x in items if x["lang"] == "ja")}}, calls


def jp_names(path=os.path.join(HERE, "jp_catalog.json")):
    """Japanese card number -> its English name, for sold searches."""
    try:
        rows = json.load(open(path, encoding="utf-8")).get("cards") or []
    except (OSError, ValueError):
        return {}
    out = {}
    for r in rows:
        if len(r) > 3 and r[2] and r[3]:
            out.setdefault(str(r[2]).upper(), str(r[3]))
    return out


def sold_checks(key, out, cat, comps, old, now, log=print, call=None, reserve=0):
    """Live eBay sold check (CompsAPI) for the best top pick candidates that don't have a fresh one. Returns
    ({check key: check}, CompsAPI calls). Checks are kept CHECK_DAYS; the day's count is kept in the same file."""
    call = call or ec.call
    checks = {k: v for k, v in (old.get("checks") or {}).items() if now - (v.get("at") or 0) < tp.KEEP_CHECK_DAYS * 86400}
    day = time.strftime("%Y-%m-%d", time.gmtime(now))
    used = list(old.get("used") or [None, 0])
    if used[0] != day:
        used = [day, 0]
    calls = 0
    if key:
        names = None
        first = tp.needs_check(out["items"], cat, comps, checks, now)
        # then listings of any age that look like solid value on the asking side and have no sales to confirm it
        more = tp.needs_check_solid(out["items"], cat, comps, checks, now, lambda x: feed_copies(x, out["items"]), skip=first)
        for x in (first + more)[:CHECKS_PER_RUN - reserve]:
            if used[1] >= CHECKS_PER_DAY - reserve:
                log(f"sold checks: {used[1]} used today, {reserve} reserved for Top Pick")
                break
            names = names if names is not None else jp_names()
            q = tp.check_query(x, names)
            # /v1/sold returns every sale (up to SOLD_SIZE); /v1/comps gave only the 10 newest
            params = {"q": q[:300], "days": 90, "best_offer": 1, "graded": "false"}
            if x.get("lang") == "ja":
                params["lang"] = "ja"
            resp = call("sold", key, **params, size=ec.SOLD_SIZE)
            used[1] += 1
            calls += 1
            if not resp.get("ok", True):
                log(f"sold check '{q}': {resp.get('error')}")
                continue
            c = tp.sold_stats(resp.get("items") or [], x, q, now, float((cat.get("meta") or {}).get("fx") or 1.5))
            checks[tp.check_key(x)] = c
            log(f"sold check '{q}': {len(c['sales'])} matching of {c['raw']} sales")
    return {"checks": checks, "used": used}, calls


# ---------------------------------------------------------------- before a pick is shown (12 Dec 2026)
# Lee: "Every top pick has been bad so far". He chose: a photo match, seller checks, "alone at the bottom", and his
# own approval of every pick before it goes live. The best few listings that pass top_pick.py are looked at here:
#   1. still for sale at that price (a new price is judged again);
#   2. seller: not banned by a rejected pick; not the seller behind the cheap end of this card's recent sales;
#   3. alone at the bottom: not under ALONE x the next-cheapest copy from an established seller;
#   4. photo: pick_photo.py, not clearly another version's artwork;
#   5. Lee's approval (pick_reviews, market-app/supabase/2026-12-12c-pick-reviews.sql). The best listing that passes
#      1-4 and that Lee hasn't seen is "pending" (he gets a notification); the pick is the best one he approved.
#      Until that table exists, picks go live without approval (as before).
VERIFY_PER_RUN = 6          # listings looked at closely per run (each: 1-2 eBay calls + pictures)
VERIFY_HOURS = 6            # a close look is reused this long (unless the price changes)
ALONE = 0.6                 # a pick under 60% of the next-cheapest good copy looks like a fake or the wrong card
OWN_CHEAP = 2               # the seller made 2+ of the card's cheap sales (under 75% of the median): out
TRUSTED = (99.0, 100)       # "established seller" for the next-cheapest comparison


def _when(t):
    """pick_reviews.decided_at (ISO time from Supabase) as a unix time, or 0."""
    try:
        from datetime import datetime
        return datetime.fromisoformat(str(t).replace("Z", "+00:00")).timestamp()
    except (TypeError, ValueError):
        return 0


def reviews_now(log=print):
    """{"approved", "rejected", "banned", "when"} from pick_reviews, or None when approval isn't set up (no table/secret).
    "when": id -> unix time of the decision (14 Dec 2026: the newest posted suggestion is the live one, and a skipped
    suggestion can come back after a while). Skip = rejected with no seller, so nobody is banned."""
    if not os.environ.get("SUPABASE_URL") or not os.environ.get("SUPABASE_SERVICE_KEY"):
        return None
    import push_alerts as pa
    try:
        rows = pa.sb("GET", "pick_reviews?select=listing_id,decision,seller,decided_at") or []
    except Exception as e:  # noqa: BLE001
        log(f"::notice::pick approval not set up yet (run market-app/supabase/2026-12-12c-pick-reviews.sql): {str(e)[:120]}")
        return None
    out = {"approved": set(), "rejected": set(), "banned": set(), "when": {}}
    for r in rows:
        out["when"][r.get("listing_id")] = _when(r.get("decided_at"))
        out["approved" if r.get("decision") == "approved" else "rejected"].add(r.get("listing_id"))
        if r.get("decision") == "rejected" and r.get("seller"):
            out["banned"].add(str(r["seller"]).lower())
    return out


def own_cheap_sales(x, check):
    """How many of this card's cheap recent sales (under 75% of the median) were this seller's."""
    who = str(x.get("seller_id") or "").lower()
    sales = (check or {}).get("sales") or []
    if not who or not sales or len(sales[0]) < 3:
        return 0
    mid = statistics.median(s[1] for s in sales)
    return sum(1 for s in sales if len(s) > 2 and str(s[2] or "").lower() == who and s[1] < 0.75 * mid)


def _trusted(seller):
    try:
        return float(seller[0] or 0) >= TRUSTED[0] and int(seller[1] or 0) >= TRUSTED[1]
    except (TypeError, ValueError, IndexError):
        return False


def by_seller(pairs, x):
    """[(delivered price, seller)] -> each OTHER seller's cheapest price, cheapest first. A seller with five copies
    of a card up at one price is one asking price, not five, and x's own seller's other copies say nothing."""
    me = str(x.get("seller_id") or "").lower()
    best, anon = {}, []
    for total, who in pairs:
        who = str(who or "").lower()
        if not who:
            anon.append(total)
        elif who != me:
            best[who] = min(total, best.get(who, total))
    return sorted(list(best.values()) + anon)


def other_copies(cid, secret, x, now, names):
    """Delivered prices (cheapest first) of the other copies of the same card (number, language, version, printing)
    from established sellers, from one eBay search."""
    num, want = x["num"], tp.version_of(x.get("title"), x.get("num"))
    found = search(cid, secret, tp.check_query(x, names), now)
    tots = []
    for it in found:
        b = basics(it)
        if not b or b["id"] == x["id"] or tp.red_flag(b["title"]) or df.card_numbers(b["title"]) != {num}:
            continue
        lang, _ = language(b["title"], b["country"])
        if lang != x.get("lang") or tp.version_of(b["title"], num) != want:
            continue
        if _trusted(b["seller"]) and not b.get("post_guess"):
            tots.append((b["total"], b.get("seller_id")))
    return by_seller(tots, x)


def same_card(x):
    """What makes two feed listings the same card: number, language, version and printing words and, once its photo
    has been matched, the official version it matched (15 Dec 2026: Japanese "parallel" covers several arts)."""
    pc = x.get("pcheck") or {}
    return (x.get("num"), x.get("lang"), tp.version_of(x.get("title"), x.get("num")), pc.get("name") if pc.get("v") == "match" else None)


def _comparable(i):
    return (not i.get("post_guess") and _trusted(i.get("seller") or []) and (i.get("photo") or {}).get("verdict") != "other"
            and not tp.red_flag(i.get("title")))


def feed_copies(x, items):
    """The same thing from the listings already in the feed (no eBay call): other copies of x's card from
    established sellers (one price per seller), cheapest first. Listings whose photo showed another version don't count."""
    want = same_card(x)
    return by_seller([(i["total"], i.get("seller_id")) for i in items
                      if i["id"] != x["id"] and i.get("num") == x.get("num") and _comparable(i) and same_card(i) == want], x)


MUCH_LESS = 0.8             # an established seller has the same card for under 80% of the price: this isn't the deal


def not_the_deal(x, tots):
    """15 Dec 2026: both picks waiting for Lee had "Next cheapest from an established seller" BELOW their own price
    (Nami EB05-055 parallel A$61 with six copies at A$35-38; Stussy OP17-054 promo A$94, next A$24). The reason a
    listing is not a deal given what established sellers ask for the same card, or None."""
    if tots and tots[0] < MUCH_LESS * x["total"]:
        return f"an established seller has the same card for A${tots[0]:,.2f}"
    near = [t for t in tots if t <= GOING_PRICE * x["total"]]
    if len(near) >= 2:
        return f"{len(near)} established sellers ask about the same (from A${near[0]:,.2f}): that's the going price"
    return None


def verify(cid, secret, x, cat, jpc, comps, checks, reviews, now, names, log=print, *, live=None):
    """A close look at one listing. (verdict, notes, calls): verdict "ok", "gone", "repriced" (x updated) or the
    reason it's out."""
    calls = 1
    try:
        full = get_item(cid, secret, x["id"], now)
    except ew.EbayError as e:
        return f"eBay didn't answer ({e})", [], calls
    avail = ((full.get("estimatedAvailabilities") or [{}])[0] or {}).get("estimatedAvailabilityStatus")
    if full.get("_gone") or avail == "OUT_OF_STOCK":
        return "gone", [], calls
    c = ew.cost(full, add_gst=True)
    if c and c[1] is not None and abs(c[3] - x["total"]) > max(1.0, x["total"] * 0.01):
        x.update(price=c[0], post=c[1], gst=c[2], total=round(c[3], 2))
        if x.get("ref"):
            x["pct"] = round((x["ref"] - x["total"]) / x["ref"] * 100, 1)
        return "repriced", [], calls
    seller = full.get("seller") or {}
    x["seller_id"] = seller.get("username") or x.get("seller_id")
    if reviews and str(x.get("seller_id") or "").lower() in reviews["banned"]:
        return "seller banned (a pick of theirs was rejected)", [], calls
    if own_cheap_sales(x, (checks or {}).get(tp.check_key(x))) >= OWN_CHEAP:
        return "this seller made the cheap end of the card's recent sales", [], calls
    notes = []
    calls += 1
    try:
        tots = other_copies(cid, secret, x, now, names)
        comparison_ok = True
    except ew.EbayError as e:
        comparison_ok = False
        tots = []
        log(f"  next-cheapest search: {e}")
    if live is not None:
        live.update(item=full, search_ok=comparison_ok, next=min(tots, default=None))
    nxt, n = (tots[0] if tots else None), len(tots)
    no = not_the_deal(x, tots)
    if no:
        return no, [], calls
    if nxt and x["total"] < ALONE * nxt:
        return f"far cheaper than every other copy (next from an established seller: A${nxt:,.2f})", [], calls
    notes.append(f"Next cheapest from an established seller: A${nxt:,.0f}" if nxt else "No other copies from established sellers to compare")
    import pick_photo
    ph = pick_photo.check(x, cat, jpc, full, tp.ja_key(x, comps) if x.get("lang") == "ja" else None, log=log)
    if x.get("lang") == "ja" and ph.get("scores"):
        # 16 Dec 2026: a Japanese SP, manga, promo or second-parallel listing has no single "valued as" picture
        # (tp.ja_key is None), and pick_photo.judge then called ANY clear match "another version": Tashigi OP12-031
        # Flagship matched its own promo art (625) and was thrown out as "photo looks like Tashigi (Promo)". Six of the
        # 18 close looks on 15 Dec ended that way. Judge it the way the feed's photo pass does (ja_verdict): the photo
        # has to show the kind of card the title says.
        v, best = ja_verdict(x, ph["scores"], ph.get("target"))
        names, _ = pick_photo.version_images(cat, jpc, x)
        ph = dict(ph, verdict=v, best=best, best_name=(names.get(best) or (None, None))[1])
    # 19 Dec 2026: the scanner's matcher (art_match.py) has the say; pick_photo's answer above is kept for when it
    # can't tell, and both are logged so they can be compared run by run
    ph = art_look(x, cat, jpc, comps, full, ph, log=log)
    if ph["verdict"] == "match":
        near = ph["near"] if "near" in ph else near_keys(ph.get("scores"), ph.get("best"))
        how, name = undecided(x, ph.get("best"), near, catalog_index(cat))
        if how == "far":
            return f"photo can't tell it from {name}, worth far less", [], calls
        if how:
            ph = dict(ph, verdict="unsure", why=f"the photo fits {name or 'the plain card'} as well")
    x["photo"] = {k: ph.get(k) for k in ("verdict", "best_name", "why")}
    log(f"  {x['num']} A${x['total']:.2f}: photo {ph['verdict']} {ph.get('scores') or ph.get('why') or ''} · next cheapest {nxt} ({n} copies)")
    if ph["verdict"] == "other":
        return f"photo looks like {ph.get('best_name') or 'another version'}", [], calls
    notes.append("Photo matches the official picture of this version" if ph["verdict"] == "match"
                 else "Photo not matched to the official picture: check it yourself")
    return "ok", notes, calls


# ---------------------------------------------------------------- the scanner's matcher in the close look (19 Dec 2026)
# Lee: "Are we able to utilise the card image recognition technology for the deals board? The upgrade we made to the
# scanner". pick_photo counts shared points, and versions of one card share most of them: a stamped prize version
# (Pre-Release, Winner, Championship) has the regular card's whole drawing. art_match.py runs the app's own matcher
# (market-app/src/artmatch.js), which asks the photo only about the parts where the versions differ.
#   it names a version       -> that is the verdict ("match", or "other": out)
#   it can't tell / can't run -> pick_photo's verdict stands, as before
#   it says "this artwork" and pick_photo saw another version of that artwork fit twice as well -> pick_photo's "other"
#   it clearly says "this card" where pick_photo clearly saw another -> "unsure" (shown with "check it yourself")
# Repo variable PHOTO_MATCH=old turns it off.
def art_verdict(x, r, target):
    """The matcher's answer r as (verdict, best key). A Japanese listing with no single valued-as version (SP, manga,
    promo, a number with two parallels) is judged as in ja_verdict: the photo has to show the kind of card the title
    says."""
    import art_match
    if x.get("lang") != "ja" or target:
        return art_match.judge(r, target)
    keys = art_match.shown(r)
    if not keys:
        return "unsure", None
    if tp.printing_tags(x.get("title"), x.get("num")):          # magazine / event / box promos: any official art of it
        return "match", r.get("k") or keys[0]
    fancy = bool(df.tags_of(x.get("title")))
    mine = [k for k in keys if ("_p" in k) == fancy]
    return ("match", mine[0]) if mine else ("other", r.get("k") or keys[0])


def art_look(x, cat, jpc, comps, full, ph, log=print, check=None):
    """pick_photo's result ph, replaced by the scanner matcher's where that one can tell."""
    if (os.environ.get("PHOTO_MATCH") or "").strip().lower() == "old":
        return ph
    if ph.get("why") in ("opencv not installed", "no official pictures", "listing photos didn't load"):
        return ph          # nothing to look at: the same pictures wouldn't load a second time
    try:
        import art_match
        target = tp.ja_key(x, comps) if x.get("lang") == "ja" else x.get("card")
        r = (check or art_match.check)(x, cat, jpc, full, target if x.get("lang") == "ja" else None, log=log)
        if x.get("lang") != "ja":
            target = r.get("target")
        v, best = ("unsure", None) if r.get("status") == "off" else art_verdict(x, r, target)
        log(f"  {x['num']} picture match: {v} · {art_match.line(r)} · was {ph.get('verdict')} {ph.get('scores') or ph.get('why') or ''}")
    except Exception as e:  # noqa: BLE001
        log(f"  {x.get('num')} picture match: {type(e).__name__}: {e}")
        return ph
    if v == "unsure":
        return ph
    if v == "match" and ph.get("verdict") == "other":
        # pick_photo saw another version's picture fit twice as well. Inside one artwork (a foil or reprint the
        # matcher couldn't separate clearly) that stands; against a clear answer it is a disagreement
        clear = r.get("by") == "part" and (r.get("sure") or 0) >= art_match.SURE
        if ph.get("best") in (r.get("drawing") or []) and not clear:
            return ph
        log(f"  {x['num']} the two picture checks disagree (old: {ph.get('best_name')}, new: {(r.get('names') or {}).get(best)})")
        return dict(ph, verdict="unsure", best=None, best_name=None, why="the two picture checks disagree")
    # "near": the printings the matcher couldn't tell from this one
    return dict(ph, verdict=v, best=best, best_name=(r.get("names") or {}).get(best), why=None, art=True,
                near=[k for k in art_match.shown(r) if k != best])


# ---------------------------------------------------------------- how far each listing can be trusted (15 Dec 2026)
# Lee: "upgrades to make listings more reliable". Every listing in the feed gets "tr", worked out from what the run
# already knows (no eBay calls):
#   g   "A" checked: under real sales of the exact card, photo matched, language on the listing, established seller
#       "B" fair: nothing wrong found, but not everything could be confirmed
#       "C" caution: see w
#   s/n/u  recent eBay sales of the exact card: median A$, how many, % this listing is under it (negative = over)
#   o      [other copies from established sellers in the feed, the cheapest of them]
#   w      why not A: "going" established sellers match or beat the price (the app leaves these out: not a deal),
#          "over" priced at or above what it sells for, "photo" not matched, "lang" language guessed,
#          "post" postage guessed, "seller" under 99% / 100 ratings, "nosales" no exact-card sales to go on
SOLID_UNDER = 10.0           # % under the sales median for "A"


def trust_one(x, others, sold):
    w, tr = [], {}
    if not_the_deal(x, others):
        w.append("going")
    if sold:
        u = round((sold["median"] - x["total"]) / sold["median"] * 100, 1)
        tr.update(s=sold["median"], n=sold["n"], u=u)
        if u <= 0:
            w.append("over")
        elif u >= tp.SOLID["max_pct"] or (sold.get("p25") and sold.get("p75") and sold["p75"] > tp.SPREAD * sold["p25"]):
            # 15 Dec 2026: "A checked, 80% under" (Sanji & Pudding EB02-035, A$9 card vs A$147 "sales"): that far under,
            # or sales that spread out, means the sales are another version's. The top pick rules already said so.
            w.append("cheap")
    else:
        w.append("nosales")
    if (x.get("pcheck") or {}).get("v") != "match":
        w.append("photo")
    if x.get("lang_by") == "guess":
        w.append("lang")
    if x.get("post_guess"):
        w.append("post")
    if not _trusted(x.get("seller") or []):
        w.append("seller")
    if others:
        tr["o"] = [len(others), others[0]]
    bad = "going" in w or "over" in w or "cheap" in w or ("photo" in w and "lang" in w)
    good = not w and tr.get("u", 0) >= SOLID_UNDER and x.get("lang_by") in ("ebay", "photo")
    tr["g"] = "C" if bad else "A" if good else "B"
    if w:
        tr["w"] = w
    return tr


def trust_pass(items, cat, comps, checks, now):
    """Puts "tr" on every listing; returns how many got each grade."""
    fx = float((cat.get("meta") or {}).get("fx") or 1.5)
    groups = {}
    for i in items:
        if _comparable(i):
            groups.setdefault(same_card(i), []).append((i["total"], i.get("seller_id"), i["id"]))
    n = {"A": 0, "B": 0, "C": 0}
    for x in items:
        others = by_seller([(t, who) for t, who, iid in groups.get(same_card(x), []) if iid != x["id"]], x)
        x["tr"] = trust_one(x, others, tp.sold_for(x, 2, comps, checks, fx, now, tp.KEEP_CHECK_DAYS))
        n[x["tr"]["g"]] += 1
    return n


# ---------------------------------------------------------------- photo check of every listing (13 Dec 2026)
# Lee: "these listings don't accurately check whether the listing is an alt art or a parallel alt art". Titles say
# anything ("Secret Rare Alternate Art", "SP Special Holo"); the photo can't. Every listing's main photo is compared
# with the official picture of each version of its number (pick_photo.py, as for Our top pick):
#   English: another version clearly matches better -> valued again as that version (kept only if it's still a
#            deal), or dropped when that version has no price. Matches -> "✓ photo matches", no clear match -> warning.
#   Japanese: dropped when the photo is clearly another version (a plain card listed as a parallel, or the reverse).
PHOTO_PER_RUN = 60           # listings photo-checked per run (each: 1 photo + the official pictures, reused in the run)
PHOTO_SECONDS = 240          # and at most this long per run
UNSURE_CHEAP = 50.0          # 50% or more under and the photo matched no official version: left out (Lee, 13 Dec)


# 30 Dec 2026, Lee (Luffy ST37-001 "Alt Art Foil Leader", A$32.54): "This card is showing up as alt art foil, but it's
# just the regular". Both printings use one drawing, only the background and frame differ: the regular scored 335 and
# the alt art 318, and "another version" has to score twice as much, so the title was believed. A photo that fits two
# printings about equally says nothing about which one it is, so it's no longer called a match when the other printing
# is worth less:
#   worth FAR_APART times less -> left out. Worth clearly less (under CHEAPER of it) -> "check it's that version".
#   worth about the same, or more -> as before: nobody overpays by it (a reprint with the same picture).
# English only, as only those have a price for each printing. A Japanese "parallel" whose photo fits the plain card
# just as well gets the warning. Stamped promos share their picture with another printing by nature: left alone.
FAR_APART = 3.0
CHEAPER = 0.8


def near_keys(scores, best):
    """The other printings whose picture fits the photo about as well as `best` (within sold_photo.STRICT of it)."""
    import sold_photo
    mine = (scores or {}).get(best) or 0
    return sorted(k for k, v in (scores or {}).items() if k != best and v * sold_photo.STRICT > mine) if mine else []


def undecided(x, best, near, idx):
    """(None | "near" | "far", the cheaper printing's name) for a photo that fits printing `best` and those in `near`."""
    if not best or x.get("lang") == "ja":
        # the title says parallel and nothing more; the photo fits a plain card (or a reprint) at least as well
        plain = [k for k in [best, *(near or [])] if k and "_p" not in k]
        return ("near", None) if plain and df.tags_of(x.get("title")) == {"aa"} else (None, None)
    rows = {k: (m, name) for _t, m, k, name in idx.get(x.get("num"), []) if m}
    mine = (rows.get(best) or (0, None))[0]
    low = min((rows[k] for k in near or [] if k in rows), default=None)
    if not mine or not low or low[0] >= CHEAPER * mine:
        return None, None
    return ("far" if mine >= FAR_APART * low[0] else "near"), low[1]


def tie_break(x, v, best, near, cat, jpc, comps, refs, log=print, fetch=None, check=None):
    """(verdict, best, near) after the scanner's matcher (art_match.py) has looked at a photo that fits several printings.
    It asks only about the parts where they differ, so a genuine alt art isn't left out for sharing its drawing. Asked
    only when it matters (undecided). Where it can't tell either, the answer stays as it was."""
    if (os.environ.get("PHOTO_MATCH") or "").strip().lower() == "old" or not undecided(x, best, near, catalog_index(cat))[0]:
        return v, best, near
    import art_match
    r = (check or art_match.check)(x, cat, jpc, None, tp.ja_key(x, comps) if x.get("lang") == "ja" else None, fetch=fetch, log=log, refs=refs)
    keys = art_match.shown(r)
    log(f"  photo {x.get('lang')} {x.get('num')} fits several printings, second look: {art_match.line(r)}")
    if not keys:
        return v, best, near
    if best in keys:
        return v, best, [k for k in near if k in keys]
    if x.get("lang") == "ja":
        return ("match" if any("_p" in k for k in keys) else "other"), r.get("k") or keys[0], [k for k in keys if k != (r.get("k") or keys[0])]
    return "other", r.get("k") or keys[0], [k for k in keys if k != (r.get("k") or keys[0])]


def needs_photo(x, pc):
    """Whether a listing's photo has to be looked at (again): never done, a new picture, or a match that didn't settle
    the printing saved before the near printings were written down."""
    if not pc or pc.get("img") != x.get("image"):
        return True
    return "near" not in pc and "x" in pc and not pc["x"] and pc.get("v") in ("match", "other")


def ja_verdict(x, scores, target):
    """Japanese listing: (verdict, best key). With a known version (tp.ja_key) it's the usual judge; otherwise the photo
    must show the kind of card the title says: the plain card (and reprints) vs a parallel (_p: alt art, SP, manga...)."""
    import pick_photo
    if target:
        return pick_photo.judge(scores, target)
    if not scores:
        return "unsure", None
    best = max(scores, key=lambda k: scores[k])
    if tp.printing_tags(x.get("title"), x.get("num")):          # magazine / event / box promos: any official art of it
        return ("match" if scores[best] >= pick_photo.MATCH else "unsure"), best
    plain = max([v for k, v in scores.items() if "_p" not in k] or [0])
    fancy = max([v for k, v in scores.items() if "_p" in k] or [0])
    mine, other = (fancy, plain) if df.tags_of(x.get("title")) else (plain, fancy)
    if other >= pick_photo.MATCH and other >= pick_photo.CLEAR * max(mine, 1):
        return "other", best
    if mine >= pick_photo.MATCH:
        return "match", best
    return "unsure", (best if scores[best] >= pick_photo.MATCH else None)


def photo_one(x, cat, jpc, comps, refs, log=print, fetch=None):
    """{"img", "v", "best", "name", "s"} for listing x (its main photo)."""
    import pick_photo
    target = tp.ja_key(x, comps) if x.get("lang") == "ja" else x.get("card")
    r = pick_photo.check(x, cat, jpc, None, target if x.get("lang") == "ja" else None, fetch=fetch, log=log, refs=refs)
    scores = r.get("scores") or {}
    if x.get("lang") == "ja":
        v, best = ja_verdict(x, scores, target if target in scores else None)
    elif not scores or target not in scores:
        v, best = "unsure", None          # the valued version's picture didn't load: can't say it's another
    else:
        v, best = pick_photo.judge(scores, target)
    versions, _ = pick_photo.version_images(cat, jpc, x)
    # 20 Dec 2026 (printing_identity.py): "x" = the ONE printing this photo shows: its picture matched and beat every
    # other printing of the number by sold_photo.STRICT (a printing that shares its artwork with another never can).
    # None when the photo doesn't settle it. This, not the title, is what tells Parallel 1 from Parallel 2.
    import sold_photo
    top = sorted(scores.items(), key=lambda kv: -kv[1])[:2]
    exact = top[0][0] if top and top[0][1] >= pick_photo.MATCH and top[0][1] >= sold_photo.STRICT * (top[1][1] if len(top) > 1 else 0) else None
    # "near": the other printings that fit about as well (undecided() says what that means for the listing)
    near = near_keys(scores, best) if v == "match" or (v == "other" and x.get("lang") != "ja") else []
    if near:
        v, best, near = tie_break(x, v, best, near, cat, jpc, comps, refs, log=log, fetch=fetch)
    return {"img": x.get("image"), "v": v, "best": best, "x": exact, "near": near, "name": (versions.get(best) or (None, None))[1],
            "target": (versions.get(target) or (None, None))[1], "s": scores.get(best) if best else None,
            "why": r.get("why")}


def apply_photo(x, pc, idx):
    """The listing as the photo says it is (English: valued again when it's another version), or None to drop it."""
    x.pop("pcheck", None)
    if not pc or pc.get("img") != x.get("image"):
        return x
    if pc["v"] == "other":
        if x.get("lang") == "ja":
            return None
        hit = next(((tags, m, k, name) for tags, m, k, name in idx.get(x.get("num"), []) if k == pc.get("best")), None)
        if not hit:
            return None
        tags, m, k, name = hit
        pct = (m - x["total"]) / m * 100 if m else 0
        if m < EN["min_value"] or pct < EN["min_pct"] or m - x["total"] < EN["min_save"] or x["total"] < m * EN["floor_pct"] / 100:
            return None
        x.update(card=k, ref=m, ref_name=name, pct=round(pct, 1), profit=round(m * (1 - EN["sell_fee"] / 100) - x["total"], 2),
                 warn=pct >= 100 - EN["warn_pct"], vtags=sorted(tags))
        how, _ = undecided(x, k, pc.get("near"), idx)
        if how == "far":
            return None
        x["pcheck"] = {"v": "unsure" if how else "match", "name": name, "relabel": True}
        return x
    v = pc["v"]
    if v == "match":
        how, _ = undecided(x, pc.get("best"), pc.get("near"), idx)
        if how == "far":
            return None          # the photo fits a printing worth a fraction of this one just as well
        v = "unsure" if how else v
    if v != "match" and (x.get("pct") or 0) >= UNSURE_CHEAP:
        return None          # photo matches no official version AND far under its worth: a custom, fake or wrong card
    # "k": the one printing the photo shows; "x": this result was made with that test ("k" absent = not settled)
    x["pcheck"] = {"v": v, "name": pc.get("target") or pc.get("name"),
                   **({"k": pc["x"]} if pc.get("x") else {}), **({"x": 1} if "x" in pc else {})}
    return x


def photo_pass(out, cat, jpc, comps, old_checks, now, log=print, fetch=None, budget=PHOTO_PER_RUN, seconds=PHOTO_SECONDS):
    """Photo-check new listings (English first, newest first), then apply every saved result. Returns
    (saved results {listing id: result}, how many checked this run, how many dropped)."""
    idx = catalog_index(cat)
    ids = {x["id"] for x in out["items"]}
    saved = {k: v for k, v in (old_checks or {}).items() if k in ids}
    # a result saved before the exact-printing answer ("x") existed is made again, after the listings never checked
    todo = [x for x in out["items"] if x.get("image") and (needs_photo(x, saved.get(x["id"])) or "x" not in saved[x["id"]])]
    todo.sort(key=lambda x: (x["id"] in saved, x.get("lang") != "en", -(x.get("found") or 0)))
    refs, done, t0 = {}, 0, time.time()
    for x in todo:
        if done >= budget or time.time() - t0 > seconds:
            break
        try:
            saved[x["id"]] = dict(photo_one(x, cat, jpc, comps, refs, log=log, fetch=fetch), at=int(now))
        except Exception as e:  # noqa: BLE001
            log(f"  photo {x['num']}: {type(e).__name__}: {e}")
            continue
        done += 1
        pc = saved[x["id"]]
        if pc["v"] != "match":
            log(f"  photo {x['lang']} {x['num']} A${x['total']:.2f}: {pc['v']} (valued as {pc.get('target')}, looks like {pc.get('name')}, {pc.get('s')})")
    items, dropped = [], 0
    for x in out["items"]:
        y = apply_photo(x, saved.get(x["id"]), idx)
        if y is None:
            dropped += 1
            pc = saved.get(x["id"]) or {}
            if pc.get("v") == "match" and pc.get("near"):
                how, name = undecided(x, pc.get("best"), pc["near"], idx)
                if how == "far":
                    log(f"  photo {x['lang']} {x['num']} A${x['total']:.2f}: left out, it fits {name} as well as {pc.get('target')}")
        else:
            items.append(y)
    out["items"] = items
    out["photo_checks"] = True
    return saved, done, dropped


# Lee, 15 Dec 2026: "Are we able to use tesseract to check the language of the eBay listing, it's still producing
# incorrect listings" (a Japanese Luffy OP01-024 parallel from Australia, nothing said about language, valued as the
# English card; both languages share the artwork, so the photo check passed it). The main photo of every English-valued
# listing is read as Japanese and as English (photo_lang.py):
#   Japanese text on the card -> out of the English list; when a search finds it again it's valued as a Japanese card.
#   English text, language was a guess -> "English (read from the photo)", no language warning.
#   Unreadable (glare, sleeve, small photo) -> stays as it was, warning and all.
LANG_PER_RUN = 20            # photos read per run (two Tesseract reads each, a few seconds)
LANG_SECONDS = 150           # and at most this long per run
LANG_KEEP_DAYS = 14          # a "Japanese" read is remembered this long after the listing left the list


def lang_pass(out, old_reads, now, log=print, fetch=None, read=None, budget=LANG_PER_RUN, seconds=LANG_SECONDS):
    """Read the language off the photo of English-valued listings (guessed ones first, newest first), then apply every
    saved read. Returns (saved reads {listing id: {img, lg, ja, en, at}}, how many read this run, how many moved out).
    Does nothing, and returns the old reads, when the reader isn't installed."""
    import photo_lang
    import pick_photo
    old_reads = old_reads or {}
    if read is None:
        if not photo_lang.available():
            log("  language read: tesseract isn't installed, skipped")
            return old_reads, 0, 0
        read = photo_lang.read
    fetch = fetch or pick_photo._get
    ids = {x["id"] for x in out["items"]}
    saved = {k: v for k, v in old_reads.items()
             if k in ids or (v.get("lg") == "ja" and now - (v.get("at") or 0) < LANG_KEEP_DAYS * 86400)}
    todo = [x for x in out["items"] if x.get("lang") == "en" and x.get("image") and (saved.get(x["id"]) or {}).get("img") != x["image"]]
    todo.sort(key=lambda x: (x.get("lang_by") != "guess", -(x.get("found") or 0)))
    done, t0 = 0, time.time()
    for x in todo:
        if done >= budget or time.time() - t0 > seconds:
            break
        try:
            r = read(fetch(photo_lang.bigger(x["image"])), x.get("ref_name"))
        except Exception as e:  # noqa: BLE001
            log(f"  language read {x['num']}: {type(e).__name__}: {e}")
            continue
        done += 1
        saved[x["id"]] = {"img": x["image"], "lg": r.get("lg"), "ja": r.get("ja") or 0, "en": r.get("en") or 0, "at": int(now)}
        if r.get("lg") != "en":
            log(f"  language {x['num']} A${x['total']:.2f} ({x.get('lang_by')}): photo reads {r.get('lg') or 'nothing clear'} "
                f"({r.get('ja')} Japanese / {r.get('en')} English card words) {x['title'][:50]}")
    items, moved = [], 0
    for x in out["items"]:
        x.pop("lread", None)
        r = saved.get(x["id"])
        if x.get("lang") == "en" and r and r.get("img") == x.get("image"):
            if r.get("lg") == "ja":
                moved += 1
                continue
            x["lread"] = r.get("lg") or "unsure"
            if r.get("lg") == "en" and x.get("lang_by") == "guess":
                x["lang_by"] = "photo"
        items.append(x)
    out["items"] = items
    out["lang_checks"] = True
    return saved, done, moved


QUEUE_MAX = 3               # 14 Dec 2026: up to 3 deal picks wait for Lee at once (was 1)


def pick_now(cid, secret, out, cat, comps, prev, now, log=print, checks=None, reviews=None, jpc=None, cache=None, queue=None, *, evidence=None):
    """(pick, pending, eBay calls). pick: the best listing that passes every check and, when approval is set up,
    that Lee posted. pending: the best one that passes and he hasn't reviewed (None without approval).
    queue (14 Dec 2026): when given a list, every passing listing he hasn't reviewed is added to it (best first, up to
    QUEUE_MAX), so the app can show him several to post or skip."""
    if evidence is not None and reviews is None:
        log("Top Pick withheld because owner approval is unavailable")
        return None, None, 0
    calls, looked, out_ids, cache = 0, 0, set(), cache if cache is not None else {}
    queue = queue if queue is not None else []
    names = None
    pick = None

    def held(x, stage, why):
        if evidence is not None:
            from pick_evidence import note_withheld
            note_withheld(evidence.checked, x, stage, why, now)
    for _ in range(VERIFY_PER_RUN * 3 + 40):
        pool = [x for x in out["items"] if x["id"] not in out_ids and not (reviews and x["id"] in reviews["rejected"])]
        best = tp.ranked(pool, cat, comps, now, None, checks)
        if not best:
            break
        if evidence is not None and reviews:
            # 27 Dec 2026: one on hold is left out, not only sorted last. As the only candidate it was tried again every
            # run (Sabo OP07-118, 26 Dec: four paid sold searches in 90 minutes).
            best = [r for r in best if not evidence.deferred(r[2], now)]
            if not best:
                break
            best.sort(key=lambda r: r[2]["id"] not in reviews["approved"])
        tier, score, x, facts = best[0]
        no = not_the_deal(x, feed_copies(x, out["items"]))
        if no:                                   # no eBay call needed: the feed already shows it isn't a deal
            out_ids.add(x["id"])
            log(f"top pick {x['num']} A${x['total']:.2f} out: {no}")
            held(x, "feed", no)
            continue
        approved = reviews is None or x["id"] in reviews["approved"]
        # Legacy verification caches may contain an unsure photo or a stale listing.
        live = {}
        v = cache.get(x["id"]) if evidence is None else None
        if v and v.get("total") == x["total"] and now - v.get("at", 0) < VERIFY_HOURS * 3600 and not approved:
            verdict, notes = v["verdict"], v.get("notes") or []
        elif v and approved and v.get("total") == x["total"] and now - v.get("at", 0) < 3600:
            verdict, notes = v["verdict"], v.get("notes") or []          # a posted pick: looked at hourly
        else:
            if looked >= VERIFY_PER_RUN:
                break
            looked += 1
            names = names if names is not None else jp_names()
            verdict, notes, n = verify(cid, secret, x, cat, jpc, comps, checks, reviews, now, names, log, **({"live": live} if evidence is not None else {}))
            calls += n
            if verdict == "repriced":
                log(f"top pick {x['num']} is now A${x['total']:.2f}; judging it again")
                continue
            cache[x["id"]] = {"verdict": verdict, "notes": notes, "total": x["total"], "at": int(now), "photo": x.get("photo")}
        if verdict == "gone":
            log(f"top pick {x['num']} has sold; trying the next")
            out["items"] = [i for i in out["items"] if i["id"] != x["id"]]
            continue
        out_ids.add(x["id"])
        if verdict != "ok":
            log(f"top pick {x['num']} A${x['total']:.2f} out: {verdict}")
            held(x, "look", verdict)
            continue
        since = prev.get("picked") if prev and prev.get("id") == x["id"] else None
        if evidence is None:
            p = tp.make(tier, score, x, facts, now, since=since)
            p["checked"] = cache[x["id"]]["at"]
        else:
            try:
                p = evidence.evaluate(x, live, now)
            except Exception as exc:
                p = f"verification unavailable ({type(exc).__name__})"
            if not isinstance(p, dict):
                log(f"top pick {x['num']} withheld: {p}")
                held(x, "proof", p)
                if evidence.calls:
                    evidence.defer(x, now)
                    break
                continue
            if since:
                p["picked"] = since
            notes = [n for n in notes if not n.startswith("Photo")]

        p["why"] = p["why"] + notes
        photo = x.get("photo") or (cache.get(x["id"]) or {}).get("photo") or {}
        p.update(seller_id=x.get("seller_id"), photo="match" if evidence is not None else photo.get("verdict"))
        if approved:
            pick = pick or p
            if reviews is None:
                break                 # no approval step: the best passing listing goes live, nothing waits
        elif len(queue) < QUEUE_MAX:
            queue.append(p)
        if evidence is not None and evidence.calls:
            break
        if pick and len(queue) >= QUEUE_MAX:
            break
    return pick, (queue[0] if queue else None), calls


REMIND_HOURS = 8            # picks still waiting this long after the last notification: tell the owner again...
REMIND_AWAKE = (8, 22)      # ...but only between 8am and 10pm Melbourne time


SOLID_MAX = 6               # solid value entries shown at once
SOLID_LOOKS = 4             # new ones looked at closely per run (each: getItem + one search + the photos)
SOLID_RECHECK_HOURS = 2     # one already showing is looked at again this often (it may have sold)


def solid_now(cid, secret, out, cat, comps, prev, now, log=print, checks=None, reviews=None, jpc=None, cache=None, skip=(),
              rules=None, limit=None, looks=None, cards=()):
    """15 Dec 2026, "Solid value": (the list for Pro, eBay calls). The best listings 10%+ under what the exact card
    sells for (tp.solid), one per card, each given the same close look as a top pick (still for sale, seller, other
    copies on eBay, photo). They go live without Lee's Post; a listing or seller he skipped stays out.
    prev: the list from the last run. skip: listing ids not to show (the live top pick).
    rules / limit / looks / cards: the deals board fills up through here too (board_now), with its own numbers and
    the cards already on the board."""
    limit = SOLID_MAX if limit is None else limit
    looks = SOLID_LOOKS if looks is None else looks
    what = (rules or tp.SOLID)["name"].lower()
    cache = cache if cache is not None else {}
    was = {p["id"]: p for p in prev or []}
    pool = [x for x in out["items"] if x["id"] not in skip and not (reviews and x["id"] in reviews["rejected"])]
    best = tp.solid_ranked(pool, cat, comps, now, lambda x: feed_copies(x, out["items"]), None, checks, rules=rules)
    shown, cards, calls, looked, names = [], set(cards), 0, 0, None
    for score, x, facts in best:
        if len(shown) >= limit:
            break
        ck = tp.check_key(x)
        if ck in cards:
            continue
        if reviews and str(x.get("seller_id") or "").lower() in reviews["banned"]:
            continue
        v = cache.get(x["id"])
        fresh = SOLID_RECHECK_HOURS if x["id"] in was else VERIFY_HOURS
        if v and v.get("total") == x["total"] and now - v.get("at", 0) < fresh * 3600:
            verdict, notes = v["verdict"], v.get("notes") or []
        else:
            if x["id"] not in was and looked >= looks:
                continue                 # not shown until it has been looked at
            looked += x["id"] not in was
            names = names if names is not None else jp_names()
            verdict, notes, n = verify(cid, secret, x, cat, jpc, comps, checks, reviews, now, names, log)
            calls += n
            if verdict == "repriced":
                log(f"{what} {x['num']} is now A${x['total']:.2f}; judged again next run")
                continue
            cache[x["id"]] = {"verdict": verdict, "notes": notes, "total": x["total"], "at": int(now), "photo": x.get("photo")}
        if verdict == "gone":
            out["items"] = [i for i in out["items"] if i["id"] != x["id"]]
            continue
        if verdict != "ok":
            log(f"{what} {x['num']} A${x['total']:.2f} out: {verdict}")
            continue
        cards.add(ck)
        p = tp.make_solid(score, x, facts, now, since=(was.get(x["id"]) or {}).get("picked"))
        p["checked"] = cache[x["id"]]["at"]      # 30 Dec 2026: when it was looked at, not when this run was
        p["why"] = p["why"] + notes
        p.update(seller_id=x.get("seller_id"), seller=x.get("seller"),
                 photo=(x.get("photo") or (cache.get(x["id"]) or {}).get("photo") or {}).get("verdict"))
        shown.append(p)
    return shown, calls


# ---------------------------------------------------------------- the deals board (15 Dec 2026)
# Lee: "Are we able to alter the top feature into something else. I feel like it has no value right now". One perfect
# pick was empty most days. The board is one ranked list of up to 10 listings, one per card:
#   "top"     the top pick Lee posted
#   "solid"   the solid value listings
#   "checked" / "fair"   the rest of the room, filled with listings that pass the same rules and the same close look
#             (still for sale, seller, other copies on eBay, photo) with lower numbers: 5%+ under what the exact card
#             sells for, a card worth A$20+, A$4+ saved. "checked" when the listing's grade is A, else "fair".
# Nothing gets on without eBay sales of the exact card; a "caution" listing (grade C) never fills it; and a listing or
# seller Lee removed stays off.
BOARD_MAX = 10              # rows on the board
BOARD_LOOKS = 4             # new fill rows looked at closely per run (2 eBay calls each)
BOARD = dict(tp.SOLID, name="Fair price", min_pct=5.0, min_value=20.0, min_save=4.0, min_score=2.5)
BOARD_TIER = 4              # "tier" on a fill row (1 Top pick, 2 Best right now, 3 Solid value)
BOARD_LABELS = {"top": "Top pick", "solid": "Solid value", "checked": "Checked", "fair": "Fair price"}


def board_now(cid, secret, out, cat, comps, prev, now, log=print, checks=None, reviews=None, jpc=None, cache=None):
    """(the board, eBay calls). Run after pick_now and solid_now: out["pick"] and out["solid"] lead it."""
    rows = ([dict(out["pick"], kind="top")] if out.get("pick") else []) + [dict(p, kind="solid") for p in out.get("solid") or []]
    rows = rows[:BOARD_MAX]
    by_id = {x["id"]: x for x in out["items"]}
    cards = {tp.check_key(by_id.get(r["id"]) or r) for r in rows}
    # a "caution" listing never fills the board: its sales look like another version's ("cheap"), it's priced over
    # them, or established sellers match it ("going"). On the 15 Dec feed that kept out Boa Hancock ST17-004 (valued
    # at A$81 on other listings while its "sales" said A$726) and Tashigi EB03-018 (five sellers at the same price).
    caution = {x["id"] for x in out["items"] if (x.get("tr") or {}).get("g") == "C"}
    fill, calls = solid_now(cid, secret, out, cat, comps, [p for p in prev or [] if p.get("kind") in ("checked", "fair")], now, log=log,
                            checks=checks, reviews=reviews, jpc=jpc, cache=cache, skip={r["id"] for r in rows} | caution, rules=BOARD,
                            limit=BOARD_MAX - len(rows), looks=BOARD_LOOKS, cards=cards)
    for p in fill:
        kind = "checked" if ((by_id.get(p["id"]) or {}).get("tr") or {}).get("g") == "A" else "fair"
        p.update(kind=kind, tier=BOARD_TIER, label=BOARD_LABELS[kind])
    return rows + fill, calls


def conflict_hold(out, held, comps=None, log=print):
    """Upgrade 6B: keep a recommendation back while its card's sold prices share sales with another printing
    (printing_conflicts.py found the same eBay item under both, and the owner hasn't settled it). held: {printing
    key: [conflict keys]}. A Top Pick that passed the evidence check is left alone: every sale behind it was matched
    to its own printing by photo, so it doesn't lean on the shared pool. Nothing is deleted: the listings stay in the
    feed and come back when the conflict is settled. Returns the listings held back."""
    if not held:
        return []
    import pick_tracker as pt

    def hit(p):
        key = pt.printing_of(p, comps) if p else None
        return bool(key) and str(key).split("|")[0] in held
    back = []
    if out.get("pick") and not out["pick"].get("evidence_version") and hit(out["pick"]):
        back.append(out["pick"])
        out["pick"] = None
    for part in ("solid", "board"):
        keep = []
        for p in out.get(part) or []:
            (back if hit(p) and not p.get("evidence_version") else keep).append(p)
        out[part] = keep
    for p in {x.get("id"): x for x in back}.values():
        log(f"::warning::held back (its sold prices share sales with another printing): {str(p.get('title'))[:90]}")
    return back


def remind_due(last, now):
    """Is it time to remind the owner about picks still waiting? (last = when he was last told, 0 = never recorded)"""
    if now - (last or 0) < REMIND_HOURS * 3600:
        return False
    try:
        from zoneinfo import ZoneInfo
        hour = datetime.datetime.fromtimestamp(now, ZoneInfo("Australia/Melbourne")).hour
    except Exception:  # noqa: BLE001
        hour = (int(now // 3600) + 10) % 24
    return REMIND_AWAKE[0] <= hour < REMIND_AWAKE[1]


def review_message(new):
    """The owner's notification for picks newly waiting for review (deal picks and suggested picks)."""
    q = new[0]
    if len(new) > 1:
        return {"title": f"{len(new)} picks to review", "body": "; ".join(
            f"{x.get('num')} " + ("suggested" if x.get("kind") == "suggest" else f"{round(x.get('pct') or 0)}% under") for x in new[:4]),
            "url": "https://onemate.au/pick", "tag": "pick-review"}
    if q.get("kind") == "suggest":
        return {"title": f"Suggested pick to review: {q['num']}",
                "body": f"{q['name'][:60]} · cheapest clean copy A${q['total']:,.2f}, sells for A${q['worth']:,.0f}",
                "url": "https://onemate.au/pick", "tag": "pick-review"}
    return {"title": f"Top pick to review: {q['num']} · {round(q['pct'])}% under",
            "body": f"{q['title'][:80]} · A${q['total']:,.2f}", "url": "https://onemate.au/pick", "tag": "pick-review"}


def notify_owner(new, log=print):
    """A phone notification to the owner(s): picks are waiting to be posted or skipped (a list, or one pick)."""
    new = new if isinstance(new, list) else [new]
    try:
        import push_alerts as pa
        pem, _pub = pa.keys()
        owners = [r["user_id"] for r in pa.sb("GET", "owners?select=user_id") or []]
        subs = pa.sb("GET", "push_subs?select=endpoint,user_id,sub&user_id=in.(" + ",".join(owners) + ")") if owners else []
        payload = review_message(new)
        sent = sum(1 for s in subs or [] if pa.send(pem, s["sub"], payload) == "ok")
        log(f"pick review notification: {sent} phone(s)")
        return sent
    except Exception as e:  # noqa: BLE001  (a missing notification never stops the pick)
        log(f"::warning::pick review notification failed: {type(e).__name__}: {str(e)[:120]}")
        return 0


def pick_audience(pa, log=print):
    """Who hears about a new top pick: testers and owners (was: Pro members and owners), minus anyone who
    turned "New top pick" off (notify_prefs.pick, supabase/2026-12-13-pick-alerts.sql; before that's run, all of them)."""
    # 17 Dec 2026: picks are for testers only while they're being tested (market-app/src/beta.jsx,
    # supabase/2026-12-17-testers.sql), so only testers and owners hear about a new one. Before that SQL is run:
    # owners only. To send to every Pro member again, go back to pa.pro_state() (not live, or the id is in it).
    try:
        who = {r["user_id"] for r in pa.sb("GET", "owners?select=user_id") or []}
    except RuntimeError:
        who = set()
    try:
        who |= {r["user_id"] for r in pa.sb("GET", "testers?select=user_id") or []}
    except RuntimeError:
        pass
    subs = pa.sb("GET", "push_subs?select=endpoint,user_id,sub") or []
    try:
        off = {r["user_id"] for r in pa.sb("GET", "notify_prefs?select=user_id&pick=eq.false") or []}
    except RuntimeError:
        off = set()
    return [s for s in subs if s["user_id"] in who and s["user_id"] not in off]


def pick_message(p):
    if p.get("kind") == "suggest":
        return {"title": f"Our suggested pick: {p.get('name') or p.get('num')}",
                "body": f"{p.get('num')} · cheapest clean copy A${p['total']:,.2f} delivered, sells for about A${p['worth']:,.0f}",
                "url": "https://onemate.au/pick", "tag": "pick"}
    name = " ".join(x for x in (p.get("ref_name"), p.get("num")) if x) or "A card"
    lang = "Japanese" if p.get("lang") == "ja" else "English"
    saved = p.get("under") if p.get("under") is not None else (p.get("worth") or 0) - (p.get("total") or 0)
    return {"title": f"New top pick: {round(p['pct'])}% under",
            "body": f"{name} ({lang}) · A${p['total']:,.2f} delivered, about A${saved:,.0f} under what it sells for",
            "url": "https://onemate.au/pick", "tag": "pick"}


def notify_pro(pick, log=print):
    """13 Dec 2026: a phone notification to Pro members when a new top pick goes live, so they see it before it sells
    (the page alone left it to whoever happened to open the app). Once per pick (pick_sent)."""
    try:
        import push_alerts as pa
        pem, _pub = pa.keys()
        subs = pick_audience(pa, log)
        payload = pick_message(pick)
        sent = 0
        for s in subs:
            r = pa.send(pem, s["sub"], payload)
            if r == "ok":
                sent += 1
            elif r == "gone":
                pa.sb("DELETE", "push_subs?endpoint=eq." + urllib.parse.quote(s["endpoint"], safe=""))
        log(f"new pick notification: {sent} of {len(subs)} phone(s)")
        return sent
    except Exception as e:  # noqa: BLE001  (a missing notification never stops the pick)
        log(f"::warning::new pick notification failed: {type(e).__name__}: {str(e)[:120]}")
        return 0


def send_pick_note(path=None, log=print):
    """--notify-pick (after the workflow has saved ebay_value.json): send the new pick that main() left in PICK_NOTE."""
    path = path or PICK_NOTE
    try:
        pick = json.load(open(path, encoding="utf-8"))
    except (OSError, ValueError):
        log("no new pick to tell Pro about")
        return 0
    n = notify_pro(pick, log)
    os.remove(path)
    return n


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry", action="store_true", help="print what it finds; write nothing")
    ap.add_argument("--notify-pick", action="store_true", help="send the new pick notification left by the last run")
    a = ap.parse_args()
    if a.notify_pick:
        send_pick_note()
        return 0
    cid, secret = os.environ.get("EBAY_CLIENT_ID"), os.environ.get("EBAY_CLIENT_SECRET")
    if not cid or not secret:
        print("::notice::No EBAY_CLIENT_ID / EBAY_CLIENT_SECRET secrets, so eBay isn't checked.")
        return 0
    cat = json.load(open(CATALOG, encoding="utf-8"))
    old = json.load(open(OUT, encoding="utf-8")) if os.path.exists(OUT) else {}
    comps = tp.load_comps(HERE)             # ebay_comps.json + the per-set sweep files
    now = time.time()
    try:
        tg = ec.targets(cat, ec.jp_cards(json.load(open(os.path.join(HERE, "jp_catalog.json"), encoding="utf-8")), cat))
    except (OSError, ValueError):
        tg = {}
    try:
        prev_checks = json.load(open(CHECKS, encoding="utf-8")).get("checks") or {}
    except (OSError, ValueError):
        prev_checks = {}
    targets = sold_targets(comps, cat, tg, now, prev_checks)
    sold_qs = sold_queries(targets, int(now // 1800))
    print(f"sold-first: {len(targets)} card(s) with solid sales; searching {sold_qs}")
    au_qs = au_queries(cat, int(now // 1800))
    print(f"Australian listings: searching {au_qs}")
    lang_known = {k: v["lg"] for k, v in (old.get("lreads") or {}).items() if v.get("lg")}
    import deal_funnel as dfn
    funnel = dfn.Funnel()
    out, calls = run(cid, secret, cat, old, now, sold_qs=sold_qs, comps=comps, checks=prev_checks, au_qs=au_qs, lang_known=lang_known,
                     funnel=funnel)
    if out is None:
        print("::warning::eBay refused the key or the day's limit is used up; nothing written.")
        return 0
    try:
        old_checks = json.load(open(CHECKS, encoding="utf-8"))
    except (OSError, ValueError):
        old_checks = {}
    ckey = (os.environ.get("COMPSAPI_KEY") or "").strip()
    if not ckey:
        print("::notice::No COMPSAPI_KEY, so Top Pick will be withheld.")
    # The Top Pick's final check needs one sold search. It is only held back from the other checks when a listing
    # could use it (20 Dec 2026): on the 19 Dec feed nothing reached that step, and a slot kept back on every run
    # would have cost the board and Solid value one of their six checks for nothing.
    prev = old_checks.get("checks") or {}
    from pick_evidence import Evidence, on_hold
    reserve = 1 if ckey and (any(not on_hold(old_checks, r[2], now) for r in tp.ranked(out["items"], cat, comps, time.time(), None, prev))
                             or tp.needs_check(out["items"], cat, comps, prev, time.time())) else 0
    checked, sold_calls = sold_checks(ckey, out, cat, comps, old_checks, time.time(), reserve=reserve)
    reviews = reviews_now()
    try:
        jpc = ec.jp_cards(json.load(open(os.path.join(HERE, "jp_catalog.json"), encoding="utf-8")), cat)
    except (OSError, ValueError):
        jpc = {}
    out["pchecks"], pdone, pdropped = photo_pass(out, cat, jpc, comps, old.get("pchecks"), time.time())
    print(f"photo check: {pdone} listing(s) checked this run, {pdropped} shown as another version and left out, "
          f"{sum(1 for x in out['items'] if not x.get('pcheck'))} still to check")
    out["lreads"], ldone, lmoved = lang_pass(out, old.get("lreads"), time.time())
    print(f"language read: {ldone} photo(s) read this run, {lmoved} with Japanese text taken out of the English list, "
          f"{sum(1 for x in out['items'] if x.get('lang') == 'en' and x.get('lang_by') == 'guess')} English still a guess")
    grades = trust_pass(out["items"], cat, comps, checked["checks"], time.time())
    print(f"listing checks: {grades['A']} checked, {grades['B']} fair, {grades['C']} caution")
    cache = {k: v for k, v in (old_checks.get("verified") or {}).items() if time.time() - v.get("at", 0) < 86400}
    queue = []
    evidence = Evidence(cat, jpc, comps, checked, ckey, language, CHECKS_PER_DAY, reserved=bool(reserve))
    evidence.restore(old_checks, now)
    out["pick"], out["pending"], more = pick_now(cid, secret, out, cat, comps, old.get("pick"), time.time(), checks=checked["checks"],
                                                 reviews=reviews, jpc=jpc, cache=cache, queue=queue, evidence=evidence)
    sold_calls += evidence.calls
    out["queue"] = queue
    # Solid value (15 Dec 2026): the list under the top pick, live without waiting for Lee
    out["solid"], more_solid = solid_now(cid, secret, out, cat, comps, old.get("solid"), time.time(), checks=checked["checks"],
                                         reviews=reviews, jpc=jpc, cache=cache, skip={out["pick"]["id"]} if out["pick"] else ())
    # The deals board (15 Dec 2026): the pick, the solid value listings, then more that pass with lower numbers
    out["board"], more_board = board_now(cid, secret, out, cat, comps, old.get("board"), time.time(), checks=checked["checks"],
                                         reviews=reviews, jpc=jpc, cache=cache)
    checked["verified"] = cache
    calls += more + more_solid + more_board
    # Our suggested pick (14 Dec 2026, suggest_pick.py): a card, not a deal, posted by Lee like the deal picks
    import suggest_pick as sg
    try:
        out["suggest"], out["suggest_queue"], out["suggest_checks"], scalls = sg.run(
            cid, secret, cat, sg.load_signals(HERE), comps, reviews,
            {"checks": old.get("suggest_checks"), "suggest": old.get("suggest")}, time.time())
        calls += scalls
    except ew.EbayError as e:
        print(f"::warning::suggested pick skipped this run: {e}")
        out["suggest"], out["suggest_queue"], out["suggest_checks"] = old.get("suggest"), old.get("suggest_queue") or [], old.get("suggest_checks") or {}
    out["approval"] = reviews is not None
    try:
        import printing_conflicts as pcf
        conflict_hold(out, pcf.held_keys(HERE), comps)
    except Exception as e:  # noqa: BLE001
        print(f"::warning::printing conflict hold skipped this run: {type(e).__name__}: {str(e)[:160]}")
    # 20 Dec 2026: where this run's listings stopped (deal_funnel.py, owner only), and the permanent record of every
    # recommendation that is live (pick_tracker.py). Neither can change a pick or stop the job.
    out["recorded"] = list(old.get("recorded") or [])
    try:
        intake, feed = funnel.to_json(), dfn.feed_view(out, cat, comps, checked["checks"], time.time(), reviews)
        print(dfn.text(intake, "This run's search results", "retrieved"))
        print(dfn.text(feed, "Feed after this run", "feed"))
        if not a.dry:
            dfn.save(intake, feed, now)
            # 6B: one row per run (populations kept apart, what the run used), and the versions in force
            import algo_versions as av
            dfn.save_run(funnel, out, feed, now, versions=av.stamp(), took=time.time() - now, usage={
                "ebay_calls": calls, "sold_calls": sold_calls, "sold_day_used": (checked.get("used") or [None, 0])[1],
                "sold_day_cap": CHECKS_PER_DAY, "photo_checks": pdone, "photo_cap": PHOTO_PER_RUN, "language_reads": ldone,
                "language_cap": LANG_PER_RUN, "approval_set_up": reviews is not None, "sold_key": bool(ckey)})
            av.sync()
            import pick_tracker as pt
            done = pt.record([out["pick"]] if out["pick"] else [], "top", now, out["recorded"], comps, cat, approval=reviews is not None)
            done += pt.record(out["solid"], "solid", now, out["recorded"] + done, comps, cat)
            out["recorded"] = (out["recorded"] + done)[-300:]
    except Exception as e:  # noqa: BLE001
        print(f"::warning::deal analytics skipped this run: {type(e).__name__}: {str(e)[:160]}")
    # Lee hears about each pick waiting for him once (deal picks and suggestions together)
    sent = old.get("review_sent") or ([old["pending_sent"]] if old.get("pending_sent") else [])
    new = [q for q in queue + out["suggest_queue"] if q["id"] not in sent]
    waiting = queue + out["suggest_queue"]
    out["review_at"] = old.get("review_at") or 0
    if new and not a.dry:
        notify_owner(new)
        out["review_at"] = int(time.time())
    elif waiting and not a.dry and remind_due(out["review_at"], time.time()):
        # 15 Dec 2026: picks sat unreviewed for a day after one 4am notification, so nothing was live for Pro
        print(f"reminding Lee: {len(waiting)} pick(s) still waiting")
        notify_owner(waiting)
        out["review_at"] = int(time.time())
    out["review_sent"] = (sent + [q["id"] for q in new])[-60:] if not a.dry else sent
    # a new pick goes live (posted, or picked straight away while there's no approval step): tell Pro once.
    # The first run after this went in only notes the pick already showing, so nobody gets an old one.
    out["pick_sent"] = old.get("pick_sent", (old.get("pick") or {}).get("id"))
    out["suggest_sent"] = old.get("suggest_sent", (old.get("suggest") or {}).get("id"))
    note = None
    if out["pick"] and out["pick"]["id"] != out["pick_sent"] and not a.dry:
        note, out["pick_sent"] = out["pick"], out["pick"]["id"]
    elif out["suggest"] and out["suggest"]["id"] != out["suggest_sent"] and not a.dry:
        note, out["suggest_sent"] = out["suggest"], out["suggest"]["id"]     # a deal pick goes first; this waits a run
    if note:
        # not sent here: the workflow's "Tell Pro" step sends it after ebay_value.json is saved to GitHub, so a tap on
        # the notification opens on this pick, not the old file. If saving fails, that step is skipped and pick_sent
        # was never saved either, so the next run tries again.
        with open(PICK_NOTE, "w", encoding="utf-8") as f:
            json.dump(note, f, ensure_ascii=False)
    for q in queue:
        print(f"Waiting for Lee: {q['num']} A${q['total']:.2f} ({q['pct']:.0f}% under) {q['title'][:60]}")
    for q in out["suggest_queue"]:
        print(f"Suggestion waiting for Lee: {q['num']} {q['name'][:40]} A${q['total']:.2f} vs A${q['worth']:.0f}")
    sg_ = out["suggest"]
    print(f"Our suggested pick: {sg_['num']} {sg_['name'][:40]} A${sg_['total']:.2f}" if sg_ else "Our suggested pick: none posted")
    for q in out["solid"]:
        print(f"Solid value: {q['num']} A${q['total']:.2f} vs A${q['worth']:.2f} ({q['pct']:.0f}% under, trust {q['trust']}) {q['title'][:60]}")
    if not out["solid"]:
        print("Solid value: none right now")
    print(f"Deals board: {len(out['board'])} row(s): " + (", ".join(f"{q['kind']} {q['num']} {q['pct']:.0f}%" for q in out["board"]) or "empty"))
    print(f"{sold_calls} sold check(s) this run, {checked['used'][1]} today")
    out["counts"] = {"en": sum(1 for x in out["items"] if x["lang"] == "en"), "ja": sum(1 for x in out["items"] if x["lang"] == "ja")}
    print(f"{calls} eBay calls · {out['counts']['en']} English, {out['counts']['ja']} Japanese good-value listings")
    p = out["pick"]
    print(f"Our top pick: {p['label']} · {p['num']} A${p['total']:.2f} vs A${p['worth']:.2f} ({p['pct']:.0f}% under, {p['sold_n']} sales) {p['title'][:60]}"
          if p else "Our top pick: nothing good enough right now")
    for x in out["items"][:15]:
        print(f"  {x['lang']} {x['num']} A${x['total']:.2f} vs A${x['ref']:.2f} ({x['pct']:.0f}% under) {x['title'][:70]}")
    if not a.dry:
        with open(OUT, "w", encoding="utf-8") as f:
            json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
        with open(CHECKS, "w", encoding="utf-8") as f:
            json.dump(checked, f, ensure_ascii=False, separators=(",", ":"))
    return 0


if __name__ == "__main__":
    sys.exit(main())

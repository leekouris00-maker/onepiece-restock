"""Our suggested pick, for OneMate Pro (14 Dec 2026).

Lee: "re-invent it into 'our suggested top pick': a card we believe is genuinely one of a kind for its price", with
the deal pick kept as it is, and both sent to him first: he checks them and taps "Post" before Pro sees them.

The deal pick (top_pick.py) is one *listing* well under what the card sells for, and most of the time there isn't
one. The suggested pick is a *card*: one that scores well on several signals at once, plus a copy you can buy now at
or under what it sells for. Every rule is one the app can show, so the pick is never just an opinion:

  1. Sells steadily: 5+ raw sales of that exact card (number, version, printing) in the last 30 days.
  2. Worth having: recent sales median A$40 or more.
  3. Down from its high and no longer falling: in the bottom half of its 1-year price range (TCGplayer market) but up
     off its low, at most 3% down over the last week and 10% over the last month, and out for 2+ months (new cards
     fall after release, so their range means little).
  4. Bonus, when we have the data: eBay listings drying up (card_signals "supply"), or played in more top decks.
  5. Buyable now at or under what it sells for: a live eBay search for the exact card from a seller with 99%+ from
     100+ ratings, English, nothing in the title saying graded/damaged/proxy/played, postage shown, not 55%+ under
     (a fake), not far below every other good copy, and still for sale (getItem). The photo is compared with the
     official picture of that version.

Inputs are already in the repo: card_signals/*.json (sales counts, 1-year range, supply, meta), market_catalog.json
(names, numbers, TCGplayer price history), ebay_comps (exact-printing sales). English cards only for now (the
signals are built for English cards).

Lee posts or skips each one on /pick (pick_reviews, ids "s:<card key>"). The newest posted suggestion is shown to Pro
while it still passes, for up to KEEP_DAYS. A skipped card can come back after SKIP_DAYS.
"""
import glob
import json
import math
import os
import re
import time
import urllib.parse
import urllib.request

import deal_finder as df
import ebay_value as ev
import ebay_watch as ew
import top_pick as tp

HERE = os.path.dirname(os.path.abspath(__file__))

MIN_N30 = 5               # raw sales of the exact card in 30 days
MIN_WORTH = 40.0          # A$, recent sales median
MAX_POS = 0.5             # bottom half of the 1-year range...
MIN_POS = 0.03            # ...but up off its low (at the very bottom it's still making new lows)
MIN_DAYS = 60             # out for 2+ months, so the range means something (new cards fall after release)
MAX_DROP_7 = -3.0         # % over a week (TCGplayer market)
MAX_DROP_30 = -10.0       # % over a month
TOO_CHEAP = 55.0          # % under what it sells for: a fake or the wrong card
ALONE = 0.6               # cheapest copy under 60% of the next good one: looks wrong
TRUSTED = (99.0, 100)     # seller % and ratings
SEARCHES_PER_RUN = 3      # live eBay looks per run (each: 1 search + 1 getItem + photos)
CHECK_HOURS = 6           # a look at a candidate is reused this long
LIVE_HOURS = 2            # the posted suggestion is looked at again this often
KEEP_DAYS = 7             # a posted suggestion shows for at most a week
SKIP_DAYS = 30            # a skipped card can be suggested again after this
QUEUE_MAX = 3             # suggestions waiting for Lee at once


# ---------------------------------------------------------------- the card
def load_signals(here=HERE):
    out = {}
    for f in glob.glob(os.path.join(here, "card_signals", "*.json")):
        try:
            out.update((json.load(open(f, encoding="utf-8")).get("items")) or {})
        except (OSError, ValueError):
            continue
    return out


def candidates(cat, signals, comps, fx=None):
    """Cards that pass rules 1-4, best first: [{key, num, name, worth, n30, pos, d7, d30, drying, meta, score}]."""
    fx = float(fx or (cat.get("meta") or {}).get("fx") or 1.5)
    rows = {"t:" + str(r[0]): r for r in cat.get("cards") or [] if len(r) > 6}
    items = (comps or {}).get("items") or {}
    out = []
    for key, s in (signals or {}).items():
        r = rows.get(key)
        if not r or r[5] != "card" or not r[2] or not r[6]:
            continue
        name = str(r[3] or "")
        if "japanese" in name.lower():
            continue
        c = items.get(key) or {}
        if (c.get("v") or 0) < 2:
            continue                                    # sales not checked for the exact printing
        n30 = int(((s.get("liq") or {}).get("n30")) or 0)
        worth = round(float(s.get("sold") or 0) * fx, 2)
        rg = s.get("range") or {}
        hist = r[8] if len(r) > 8 and isinstance(r[8], list) else []
        d7, d30 = tp.trend(float(r[6]), hist, 6), tp.trend(float(r[6]), hist, 25)
        if n30 < MIN_N30 or worth < MIN_WORTH or rg.get("pos") is None or not MIN_POS <= rg["pos"] <= MAX_POS:
            continue
        if int(((s.get("life") or {}).get("days")) or 0) < MIN_DAYS:
            continue
        if d7 is None or d7 < MAX_DROP_7 or (d30 is not None and d30 < MAX_DROP_30):
            continue
        sp, mt = s.get("supply") or {}, s.get("meta") or {}
        drying = bool(sp.get("drying"))
        meta_up = bool(mt.get("pct")) and any((ld[2] or 0) > 0 for ld in mt.get("leaders") or [] if len(ld) > 2)
        score = math.log10(n30 + 1) * (1.5 - rg["pos"]) * (1.15 if drying else 1) * (1.1 if meta_up else 1)
        out.append(dict(key=key, num=str(r[2]).upper(), name=name, worth=worth, n30=n30, pos=round(rg["pos"], 3),
                        lo=rg.get("lo"), hi=rg.get("hi"), d7=d7, d30=d30, drying=drying, meta=mt.get("pct") if meta_up else None,
                        score=round(score, 4)))
    out.sort(key=lambda c: -c["score"])
    return out


# ---------------------------------------------------------------- a copy you can buy now
def _search_cheapest(cid, secret, q, lo, hi, now):
    """Buy It Now listings that post to Australia between A$lo and A$hi, cheapest first."""
    params = {"q": q[:100], "limit": "50", "sort": "price",
              "filter": (f"price:[{lo:.2f}..{hi:.2f}],priceCurrency:AUD,buyingOptions:{{FIXED_PRICE}},deliveryCountry:AU")}
    req = urllib.request.Request(ew.SEARCH_URL + "?" + urllib.parse.urlencode(params), headers={
        "Authorization": f"Bearer {ew._get_token(cid, secret, now)}", "X-EBAY-C-MARKETPLACE-ID": ew.MARKETPLACE,
        "X-EBAY-C-ENDUSERCTX": "contextualLocation=" + urllib.parse.quote("country=AU", safe=""), "Accept": "application/json"})
    data = ew._call(req)
    return (data.get("itemSummaries") or []) if isinstance(data, dict) else []


def query(c):
    base = re.split(r" \(", c["name"])[0]
    return f"one piece {c['num']} {base} {ev.versions(c['name'])}".strip()


def clean(item, c):
    """The listing as a dict when it's a clean, raw, English copy of exactly this card from a strong seller, else None."""
    b = ev.basics(item)
    if not b or b.get("post_guess") or tp.red_flag(b["title"]):
        return None
    if df.card_numbers(b["title"]) != {c["num"]}:
        return None
    if df.tags_of(b["title"]) != df.tags_of(ev.versions(c["name"])) or tp.printing_tags(b["title"], c["num"]):
        return None
    if tp.chase_flag(b["title"], c["name"]) or tp.reprint_flag(b["title"], c["name"], c["num"]):
        return None
    lang, _ = ev.language(b["title"], b["country"])
    if lang != "en":
        return None
    try:
        sp, sn = float(b["seller"][0] or 0), int(b["seller"][1] or 0)
    except (TypeError, ValueError):
        return None
    if sp < TRUSTED[0] or sn < TRUSTED[1]:
        return None
    return b


def look(cid, secret, c, cat, now, log=print, search=None, get_item=None, photo=None):
    """(copy or None, why, eBay calls): the cheapest clean copy at or under what the card sells for, checked closely."""
    search = search or _search_cheapest
    get_item = get_item or ev.get_item
    lo, hi = c["worth"] * (1 - TOO_CHEAP / 100), c["worth"]
    calls = 1
    try:
        found = search(cid, secret, query(c), lo, hi * 1.6, now)        # a bit above too, to see the other copies
    except ew.EbayError as e:
        return None, f"eBay didn't answer ({e})", calls
    copies = sorted((x for x in (clean(it, c) for it in found) if x), key=lambda x: x["total"])
    under = [x for x in copies if lo < x["total"] <= hi]
    if not under:
        return None, "no clean copy at or under what it sells for", calls
    for i, x in enumerate(under[:2]):
        others = [o["total"] for o in copies if o["id"] != x["id"]]
        if others and x["total"] < ALONE * min(others):
            log(f"  suggest {c['num']}: A${x['total']:.2f} far under every other copy (A${min(others):.2f}); skipped")
            continue
        calls += 1
        try:
            full = get_item(cid, secret, x["id"], now)
        except ew.EbayError as e:
            return None, f"eBay didn't answer ({e})", calls
        avail = ((full.get("estimatedAvailabilities") or [{}])[0] or {}).get("estimatedAvailabilityStatus")
        if full.get("_gone") or avail == "OUT_OF_STOCK":
            continue
        cost = ew.cost(full, add_gst=True)
        if cost and cost[1] is not None:
            x.update(price=cost[0], post=cost[1], gst=cost[2], total=round(cost[3], 2))
        if x["total"] > hi:
            continue
        lang, by = ev.language(x["title"], x["country"], full.get("localizedAspects"))
        if lang != "en":
            continue
        x["lang_by"], x["lang"], x["num"], x["card"] = by, "en", c["num"], c["key"]
        x["seller_id"] = (full.get("seller") or {}).get("username") or x.get("seller_id")
        if photo is None:
            import pick_photo
            photo = pick_photo.check
        ph = photo(x, cat, {}, full, None, log=log)
        if ph.get("verdict") == "other":
            log(f"  suggest {c['num']}: photo looks like {ph.get('best_name')}; skipped")
            continue
        if ph.get("verdict") == "match":
            # 30 Dec 2026: a photo that fits a cheaper printing just as well isn't a match (ebay_value.undecided)
            how, other = ev.undecided(x, ph.get("best"), ev.near_keys(ph.get("scores"), ph.get("best")), ev.catalog_index(cat))
            if how == "far":
                log(f"  suggest {c['num']}: photo can't tell it from {other}, worth far less; skipped")
                continue
            if how:
                ph = dict(ph, verdict="unsure")
        x["photo"] = ph.get("verdict")
        x["next"] = min((o["total"] for o in copies if o["id"] != x["id"]), default=None)
        x["n_copies"] = len(copies)
        return x, "ok", calls
    return None, "no clean copy passed the close look", calls


# ---------------------------------------------------------------- what the app shows
def why(c, x):
    lines = [f"Sells steadily: {c['n30']} sales of this exact card in the last 30 days",
             f"Recent sales median A${c['worth']:,.0f}; this copy is A${x['total']:,.2f} delivered"]
    if c.get("lo") and c.get("hi"):
        lines.append(f"In the bottom half of its 1-year price range, up off its low and not falling "
                     f"({'+' if c['d7'] >= 0 else ''}{c['d7']:.0f}% this week)")
    if c.get("drying"):
        lines.append("Fewer copies listed on eBay than a week ago")
    if c.get("meta"):
        lines.append(f"Played in {c['meta']:.0f}% of recent top decks, with its decks rising")
    lines.append(f"Next cheapest clean copy: A${x['next']:,.0f}" if x.get("next") else "No other clean copies listed under A$"
                 f"{c['worth'] * 1.6:,.0f}")
    lines.append("Seller 99%+ from 100+ ratings, English, raw, postage shown")
    lines.append("Photo matches the official picture of this version" if x.get("photo") == "match"
                 else "Photo not matched to the official picture: check it yourself")
    return lines


def make(c, x, now, since=None, looked=None):
    pid = c["key"][2:]
    return {"kind": "suggest", "id": "s:" + c["key"], "card": c["key"], "num": c["num"], "name": c["name"],
            "worth": c["worth"], "n30": c["n30"], "pos": c["pos"], "d7": c["d7"], "d30": c["d30"],
            "drying": c["drying"], "meta": c["meta"],
            "listing": x["id"], "title": x["title"], "url": x["url"], "total": x["total"], "price": x.get("price"),
            "gst": x.get("gst"), "where": x.get("where"), "offers": x.get("offers"), "seller_id": x.get("seller_id"),
            "under": round(c["worth"] - x["total"], 2), "next": x.get("next"),
            "image": f"https://tcgplayer-cdn.tcgplayer.com/product/{pid}_400w.jpg", "photo": x.get("photo"),
            "listing_image": x.get("image"), "why": why(c, x),
            "picked": since or int(now), "checked": int(looked or now)}


def run(cid, secret, cat, signals, comps, reviews, old, now, log=print, look_fn=None):
    """(live suggestion or None, [suggestions waiting for Lee], checks, eBay calls).
    old: the previous run's {"checks": {card key: {"at", "ok", "x"|"why"}}, "suggest": ...}."""
    look_fn = look_fn or look
    checks = {k: v for k, v in ((old or {}).get("checks") or {}).items() if now - v.get("at", 0) < 86400}
    when = (reviews or {}).get("when") or {}
    posted = sorted((i for i in (reviews or {}).get("approved", ()) if str(i).startswith("s:")),
                    key=lambda i: -when.get(i, 0))
    skipped = {i for i in (reviews or {}).get("rejected", ()) if str(i).startswith("s:") and now - when.get(i, 0) < SKIP_DAYS * 86400}
    cands = candidates(cat, signals, comps)
    by_key = {c["key"]: c for c in cands}
    calls, looked = 0, 0
    live, queue = None, []
    prev = (old or {}).get("suggest") or {}

    def check(c, hours):
        nonlocal calls, looked
        v = checks.get(c["key"])
        if v and now - v.get("at", 0) < hours * 3600:
            return v.get("x") if v.get("ok") else None
        if looked >= SEARCHES_PER_RUN:
            return None
        looked += 1
        x, reason, n = look_fn(cid, secret, c, cat, now, log)
        calls += n
        checks[c["key"]] = {"at": int(now), "ok": bool(x), "x": x} if x else {"at": int(now), "ok": False, "why": reason}
        log(f"  suggest {c['num']} {c['name'][:40]}: " + (f"A${x['total']:.2f} vs A${c['worth']:.0f}" if x else reason))
        return x

    # the newest posted suggestion, while it still passes and is under a week old
    if reviews is not None:
        for sid in posted[:1]:
            c = by_key.get(sid[2:])
            if c and now - when.get(sid, now) < KEEP_DAYS * 86400:
                x = check(c, LIVE_HOURS)
                if x:
                    live = make(c, x, now, since=prev.get("picked") if prev.get("id") == sid else None,
                                looked=checks[c["key"]]["at"])
    # new ones for Lee to look at
    for c in cands:
        if len(queue) >= QUEUE_MAX:
            break
        sid = "s:" + c["key"]
        if reviews is None or sid in posted or sid in skipped or (live and live["id"] == sid):
            continue
        x = check(c, CHECK_HOURS)
        if x:
            queue.append(make(c, x, now, looked=checks[c["key"]]["at"]))
    return live, queue, checks, calls

"""Our top pick, for OneMate Pro (6 Dec 2026).

The single best deal on eBay right now, chosen from the eBay good value listings (ebay_value.py) every
2 hours. A listing only becomes the pick if it passes every check below; being cheap is not enough.

A pick has to be a REAL deal:
  - Well under what the card is worth: English cards against TCGplayer's market price for the same
    version; Japanese cards against the median of the other Japanese copies listed on eBay.
  - Not suspiciously cheap (60%+ under usually means a fake, a proxy or the wrong version).
  - Cross-checked against eBay SOLD prices when we have them (ebay_comps.json): it must also be under
    what the card actually sells for.
  - Delivered price (postage and GST included), from a seller with strong feedback.
  - Language confirmed by the listing itself, and nothing in the title that says fake, custom,
    graded, damaged, played or a multi-card set.

And it has to have VALUE:
  - The card is worth real money (A$60+ for a top pick), and its price is holding up: not down more
    than 15% over the last month or 8% over the last week (no catching a falling price).
  - Scored by the dollars you'd make reselling it after eBay's fees, so a 40% saving on a A$400 card
    beats a 60% saving on a A$40 one.

Always a pick: the strict checks come first ("Top pick"). If nothing passes them, a slightly looser
set ("Best right now", still good value). The pick stays until it sells or something clearly better
turns up (20%+ higher score), so it doesn't flicker between runs. If nothing at all passes, the last
pick stays while its listing is still live; only when that is gone too is there no pick.

    python top_pick.py            (prints the pick from the current ebay_value.json; writes nothing)
"""
import json
import os
import re
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))

SELL_FEE = 13.0                     # eBay AU final value fee + payment, used for "resale after fees"
STICKY = 1.20                       # a new pick must score 20% more than the current one to replace it
KEEP_HOURS = 72                     # how long the last pick can stand in when nothing passes
SOLD_DAYS = 45                      # eBay sold prices older than this aren't used
# 8 Dec 2026 (a "Boa Hancock OP01-078 SP" listing matched the A$1,658 OP04 SP printing; the number also covers A$1–A$60
# versions, and nothing but TCGplayer backed the price): when the matched version is worth VERSION_GAP× or more another
# version with the same number, the listing must be confirmed by eBay sales of that version. Top picks over
# CONFIRM_OVER (A$) always need eBay sales too.
VERSION_GAP = 3.0
CONFIRM_OVER = 500.0
TIERS = {
    # strict: the top pick
    1: dict(name="Top pick", min_value=60.0, min_pct=30.0, max_pct=60.0, min_gain=20.0,
            seller_pct=99.0, seller_n=50, langs=("ebay",), ja_min_n=6, ja_min_pct=35.0, ja_tight=0.65, ja_p25=0.9,
            drop_30=-15.0, drop_7=-8.0, sold_under=0.85),
    # still good value, when nothing passes the strict set
    2: dict(name="Best right now", min_value=40.0, min_pct=25.0, max_pct=60.0, min_gain=10.0,
            seller_pct=98.0, seller_n=20, langs=("ebay", "title", "seller"), ja_min_n=4, ja_min_pct=30.0, ja_tight=0.5, ja_p25=1.0,
            drop_30=-25.0, drop_7=-12.0, sold_under=0.95),
}
# Anything in the title that means it isn't one clean, raw, real card in good condition
RED_FLAGS = re.compile(
    r"\b(diy|custom|proxy|replica|reprint|fan ?made|fan art|orica|unofficial|not real|"
    r"psa|bgs|cgc|beckett|graded|slab|slabbed|gem mint|"
    r"damage|damaged|dmg|crease|creased|bent|scratch|scratched|dent|played|lp|mp|hp|poor|"
    r"lot|bundle|playset|set of|deck parts|piece set|card set|\d ?pcs|x ?[2-9]|[2-9] ?x|"
    r"pick|choose|read desc\w*|see desc\w*|as is|no card|empty|sticker|metal|gold plated)\b")
GRADE_NUM = re.compile(r"\b(psa|bgs|cgc|tag|ace)\s?\d")


def plain(s):
    return " " + re.sub(r"[^a-z0-9]+", " ", str(s or "").lower()).strip() + " "


def red_flag(title):
    """The first word in the title that rules a listing out, or None."""
    t = plain(title)
    m = RED_FLAGS.search(t) or GRADE_NUM.search(t)
    return m.group(0).strip() if m else None


def name_ok(title, ref_name):
    """The card's name (from TCGplayer) is in the title: catches a listing with the wrong number on it,
    e.g. 'Trafalgar Law EB02-061' when EB02-061 is a Luffy."""
    words = [w for w in re.findall(r"[a-z]{3,}", re.split(r"\(| - ", str(ref_name or "").lower())[0])]
    return not words or any(f" {w} " in plain(title) for w in words)


def catalog_rows(cat):
    """app key 't:<id>' -> (market US$, [[days ago, US$], ...]) for every card with a market price."""
    out = {}
    for row in cat.get("cards") or []:
        if len(row) > 6 and row[6] is not None:
            out["t:" + str(row[0])] = (float(row[6]), row[8] if len(row) > 8 and isinstance(row[8], list) else [])
    return out


def versions_by_number(cat):
    """card number -> [(app key, market US$)] for every priced English version (to spot numbers with very different versions)."""
    out = {}
    for row in cat.get("cards") or []:
        if len(row) > 6 and row[2] and row[6] is not None:
            out.setdefault(str(row[2]).upper(), []).append(("t:" + str(row[0]), float(row[6])))
    return out


def trend(market, points, days):
    """% change of the market price against the closest point at least `days` ago (None if no history)."""
    old = [p for p in points or [] if isinstance(p, list) and len(p) == 2 and p[0] >= days and p[1]]
    if not old or not market:
        return None
    then = min(old, key=lambda p: p[0])[1]
    return round((market - then) / then * 100, 1)


def sold_price(comps, key, fx, now):
    """Median eBay sold price in A$ for an app key, if recent and from 5+ sales; else None."""
    c = ((comps or {}).get("items") or {}).get(key or "")
    if not c or (c.get("count") or 0) < 5 or not c.get("median"):
        return None
    try:
        at = time.mktime(time.strptime(str(c.get("newest") or c.get("at"))[:10], "%Y-%m-%d"))
    except ValueError:
        return None
    if now - at > SOLD_DAYS * 86400:
        return None
    return round(float(c["median"]) * fx, 2), int(c["count"])


def assess(x, tier, rows, comps, fx, now, versions=None):
    """(score, facts) if listing x passes this tier's checks, else (None, the reason it doesn't)."""
    t = TIERS[tier]
    ja = x.get("lang") == "ja"
    flag = red_flag(x.get("title"))
    if flag:
        return None, f"title says '{flag}'"
    if x.get("warn") or (x.get("pct") or 0) >= t["max_pct"]:
        return None, "too cheap to trust"
    if x.get("post_guess"):
        return None, "postage not shown"
    if x.get("lang_by") not in t["langs"]:
        return None, "language not confirmed"
    try:
        sp, sn = float((x.get("seller") or [0, 0])[0] or 0), int((x.get("seller") or [0, 0])[1] or 0)
    except (TypeError, ValueError):
        sp, sn = 0.0, 0
    if sp < t["seller_pct"] or sn < t["seller_n"]:
        return None, "seller feedback"
    ref, total, pct = float(x.get("ref") or 0), float(x.get("total") or 0), float(x.get("pct") or 0)
    if ref < t["min_value"]:
        return None, "card not worth enough"
    if pct < (t["ja_min_pct"] if ja else t["min_pct"]):
        return None, "not far enough under"
    facts = {"seller_pct": sp, "seller_n": sn}
    if ja:
        if (x.get("ref_n") or 0) < t["ja_min_n"]:
            return None, "too few Japanese copies to compare"
        # The other copies must agree on a price: a wide spread means the number covers several versions
        # (e.g. EB02 anniversary cards by different artists), so the median means nothing.
        p25 = x.get("ref_p25")
        if not p25 or p25 < ref * t["ja_tight"]:
            return None, "Japanese prices too spread out"
        if total > p25 * t["ja_p25"]:
            return None, "not under the cheaper Japanese copies"
        # asking prices, not sales: count it as worth the cheaper quarter of copies, at most 85% of the median
        worth = min(ref * 0.85, p25)
        facts.update(ref_n=x.get("ref_n"), p25=p25)
    else:
        row = rows.get(x.get("card") or "")
        if not row:
            return None, "card not in the catalog"
        if not name_ok(x.get("title"), x.get("ref_name")):
            return None, "card name doesn't match the number"
        market, points = row
        d30, d7 = trend(market, points, 25), trend(market, points, 6)
        if d30 is None and d7 is None:
            return None, "no price history"
        if (d30 is not None and d30 < t["drop_30"]) or (d7 is not None and d7 < t["drop_7"]):
            return None, "price falling"
        facts.update(change_30=d30, change_7=d7)
        worth = ref
        sold = sold_price(comps, x.get("card"), fx, now)
        if sold:
            if total > sold[0] * t["sold_under"]:
                return None, "not under eBay sold prices"
            facts.update(sold=sold[0], sold_n=sold[1])
            worth = min(ref, sold[0])
        others = [m for k, m in (versions or {}).get(str(x.get("num") or "").upper(), []) if k != x.get("card") and m > 0]
        if not sold and others and market >= VERSION_GAP * min(others):
            return None, "several versions share this number and no eBay sales confirm this one"
        if not sold and tier == 1 and ref >= CONFIRM_OVER:
            return None, "a top pick this expensive needs eBay sales to confirm the price"
    gain = round(worth * (1 - SELL_FEE / 100) - total, 2)
    if gain < t["min_gain"]:
        return None, "not enough in it after fees"
    # dollars first, then how far under; Japanese (asking-price reference) counts a little less, a sold-price check a little more
    score = gain * (0.6 + pct / 100) * (0.8 if ja else 1.1 if facts.get("sold") else 1.0)
    facts.update(gain=gain, worth=round(worth, 2))
    return round(score, 2), facts


def why(x, facts, tier):
    """Plain-English reasons it's the pick, shown as a checklist in the app."""
    ja = x.get("lang") == "ja"
    out = [f"{round(x['pct'])}% under " + (f"the median of {facts['ref_n']} other Japanese copies on eBay" if ja else "TCGplayer market")]
    if ja:
        out.append(f"Cheaper than 3 in 4 of them (A${facts['p25']:,.0f} and up)")
    if facts.get("sold"):
        out.append(f"Under recent eBay sales too (median A${facts['sold']:,.0f} from {facts['sold_n']})")
    if not ja:
        c = facts.get("change_30") if facts.get("change_30") is not None else facts.get("change_7")
        span = "a month" if facts.get("change_30") is not None else "a week"
        out.append("Price steady" if c is None or abs(c) < 3 else f"Price up {c:.0f}% over {span}" if c > 0
                   else f"Price down {-c:.0f}% over {span}, within our limit")
    out.append(f"About A${facts['gain']:,.0f} profit if you resold it, after fees")
    out.append({"ebay": "Language confirmed on the listing", "title": "Language in the title",
                "seller": "Seller is in Japan"}.get(x.get("lang_by"), "Language checked"))
    out.append(f"Seller {facts['seller_pct']:g}% positive ({facts['seller_n']:,})")
    out.append("Delivered price: postage" + (" and GST" if x.get("gst") else "") + " included")
    return out


def ranked(items, cat, comps, now):
    """Every listing that passes, best first: [(tier, score, listing, facts)]."""
    fx = float((cat.get("meta") or {}).get("fx") or 1.5)
    rows, versions = catalog_rows(cat), versions_by_number(cat)
    out = []
    for x in items or []:
        if x.get("gone"):
            continue
        for tier in (1, 2):
            score, facts = assess(x, tier, rows, comps, fx, now, versions)
            if score is not None:
                out.append((tier, score, x, facts))
                break
    out.sort(key=lambda r: (r[0], -r[1]))
    return out


def make(tier, score, x, facts, now, since=None):
    keep = ("id", "title", "url", "image", "price", "post", "gst", "total", "where", "offers", "lang", "lang_by",
            "num", "card", "ref", "ref_kind", "ref_n", "ref_name", "pct", "found")
    p = {k: x.get(k) for k in keep}
    p.update(tier=tier, label=TIERS[tier]["name"], score=score, gain=facts["gain"], worth=facts["worth"],
             change_30=facts.get("change_30"), sold=facts.get("sold"), sold_n=facts.get("sold_n"),
             why=why(x, facts, tier), picked=since or int(now), checked=int(now))
    return p


def choose(items, cat, comps, prev, now):
    """The pick (a dict) or None. prev is the last pick (from ebay_value.json), kept while it still deserves it."""
    best = ranked(items, cat, comps, now)
    live = {x["id"]: x for x in items or [] if not x.get("gone")}
    if prev and prev.get("id") in live:
        mine = next((r for r in best if r[2]["id"] == prev["id"]), None)
        # still passes, same tier as the best, and the best isn't clearly (20%+) better: keep it
        if mine and mine[0] == best[0][0] and mine[1] * STICKY >= best[0][1]:
            return make(*mine, now, since=prev.get("picked"))
    if best:
        return make(*best[0], now)
    # nothing passes: the last pick stands in while its listing is still up
    if prev and prev.get("id") in live and now - (prev.get("picked") or 0) < KEEP_HOURS * 3600:
        return dict(prev, checked=int(now), stale=True)
    return None


def main():
    def load(name, default):
        p = os.path.join(HERE, name)
        return json.load(open(p, encoding="utf-8")) if os.path.exists(p) else default
    data, cat, comps = load("ebay_value.json", {}), load("market_catalog.json", {}), load("ebay_comps.json", {})
    now = time.time()
    for tier, score, x, facts in ranked(data.get("items"), cat, comps, now)[:8]:
        print(f"tier {tier} score {score:7.1f}  {x['lang']} {x['num']} A${x['total']:.2f} vs A${x['ref']:.2f} "
              f"({x['pct']:.0f}% under, gain A${facts['gain']:.0f})  {x['title'][:60]}")
    p = choose(data.get("items"), cat, comps, data.get("pick"), now)
    print("\nPICK:", json.dumps(p, indent=1, ensure_ascii=False) if p else None)
    return 0


if __name__ == "__main__":
    sys.exit(main())

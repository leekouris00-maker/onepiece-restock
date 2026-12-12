"""Our top pick, for OneMate Pro (6 Dec 2026; tightened 12 Dec 2026).

The single best deal on eBay right now, chosen from the eBay good value listings (ebay_value.py) every
30 minutes. A listing only becomes the pick if it passes every check below; being cheap is not enough.

12 Dec 2026 (spec: "Our Top Pick deal algorithm tightening"):
  - Exact version only. The listing is valued against the same card number, language, version and condition:
    chase words that aren't in the matched version's name (manga, wanted, SP, gold, silver, anniversary,
    serial, winner, flagship, championship…) rule it out; PRB-01/"The Best" reprints are kept apart from the
    original printing; graded slabs, proxies, frames, displays, acrylics and damaged/played cards are out.
  - Sold prices, not asking prices. "Top pick" needs 5+ eBay SOLD prices for that exact card from the last
    45 days (ebay_comps.json, ebay_sold/*.json) and is valued at their median. Without them a listing can still
    be "Best right now" (TCGplayer market for English, the other Japanese listings for Japanese), but it never
    claims a resale profit.
  - Conservative resale maths: sold median × 86.5% (eBay's ~13.5% fees) − A$0.30 − A$10.50 tracked postage −
    the delivered price. The "profit if you resold it" line only shows at A$30+ and 20%+ return; otherwise the
    pick says how far it is under recent sales ("for your collection").
  - Fresh: deals this good sell in under an hour, so a listing over 6 hours old can't be the top pick, and a
    pick that hasn't sold after 6 hours is dropped. Freshness scales the score (1.5× under an hour, 1× up to
    3 hours, 0.4× up to 6).
  - 25–55% under (over 55% is usually a mislabelled reprint or a fake).
  - Score = % under × log10(sales in the window + 1) × freshness: well-sold chase cards beat thin promos.
  - Sellers 99%+ with 100+ feedback (99.5%+ for sellers in Japan) for the top pick.

Plus the earlier checks: the card is worth real money (A$60+ for a top pick), its price isn't falling fast,
language confirmed by the listing, delivered price (postage and GST included), and a number shared by very
different versions needs eBay sales of the matched one.

    python top_pick.py            (prints the pick from the current ebay_value.json; writes nothing)
"""
import json
import math
import os
import re
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))

SELL_FEE = 13.5                     # eBay AU final value fee + payment (%), for "resale after fees"
SELL_FIXED = 0.30                   # eBay's per-order fee (A$)
OUT_POST = 10.50                    # tracked postage within Australia when you resell it (A$)
RESALE_MIN, RESALE_ROI = 30.0, 20.0  # the "profit if you resold it" line only from A$30 and 20% return
STICKY = 1.20                       # a new pick must score 20% more than the current one to replace it
PICK_HOURS = 6                      # a listing older than this can't be the top pick (and an unsold pick is dropped)
LOOSE_HOURS = 24                    # "Best right now" can be a little older
SOLD_DAYS = 45                      # eBay sold prices older than this aren't used
MIN_SOLD = 5                        # sales needed for a sold-price value
MIN_ACTIVE_JA = 3                   # other Japanese listings needed as a current-floor check
# 8 Dec 2026 (a "Boa Hancock OP01-078 SP" listing matched the A$1,658 OP04 SP printing; the number also covers A$1–A$60
# versions, and nothing but TCGplayer backed the price): when the matched version is worth VERSION_GAP× or more another
# version with the same number, the listing must be confirmed by eBay sales of that version. Top picks over
# CONFIRM_OVER (A$) always need eBay sales too.
VERSION_GAP = 3.0
CONFIRM_OVER = 500.0
TIERS = {
    # strict: the top pick
    1: dict(name="Top pick", min_value=60.0, min_pct=25.0, max_pct=55.0, min_gain=0.0, need_sold=True, max_hours=PICK_HOURS,
            seller_pct=99.0, seller_n=100, seller_pct_jp=99.5, langs=("ebay",), ja_min_n=MIN_ACTIVE_JA, ja_min_pct=25.0, ja_tight=0.65, ja_p25=1.0,
            drop_30=-15.0, drop_7=-8.0, tcg_under=1.0),
    # still good value, when nothing passes the strict set
    2: dict(name="Best right now", min_value=40.0, min_pct=25.0, max_pct=55.0, min_gain=0.0, need_sold=False, max_hours=LOOSE_HOURS,
            seller_pct=98.5, seller_n=50, seller_pct_jp=99.0, langs=("ebay", "title", "seller"), ja_min_n=4, ja_min_pct=30.0, ja_tight=0.5, ja_p25=1.0,
            drop_30=-25.0, drop_7=-12.0, tcg_under=1.0),
}
# Anything in the title that means it isn't one clean, raw, real card in good condition
RED_FLAGS = re.compile(
    r"\b(diy|custom|proxy|replica|reprint|fan ?made|fan art|orica|unofficial|not real|"
    r"psa|bgs|cgc|beckett|graded|slab|slabbed|gem mint|"
    r"damage|damaged|dmg|crease|creased|bent|scratch|scratched|dent|dented|whitening|played|heavily played|lp|mp|hp|poor|"
    r"extended art|display|display case|frame|framed|acrylic|ars|"
    r"lot|bundle|playset|set of|deck parts|piece set|card set|\d ?pcs|x ?[2-9]|[2-9] ?x|"
    r"pick|choose|read desc\w*|see desc\w*|as is|no card|empty|sticker|metal|gold plated)\b")
GRADE_NUM = re.compile(r"\b(psa|bgs|cgc|tag|tgs|ace|ars)\s?\d|\b9\.5\b|\bgem 10\b")
# chase versions: a listing for a standard parallel / alt art that says one of these is a different (pricier) card
CHASE = re.compile(r"\b(manga|comic|wanted|sp|special|gold|silver|anniversary|serial|numbered|winner|flagship|championship|treasure)\b")
REPRINT = re.compile(r"\b(prb ?-? ?0?[1-9]|the best)\b")


def plain(s):
    return " " + re.sub(r"[^a-z0-9]+", " ", str(s or "").lower()).strip() + " "


def red_flag(title):
    """The first word in the title that rules a listing out, or None."""
    t = plain(title)
    m = RED_FLAGS.search(t) or GRADE_NUM.search(t)
    return m.group(0).strip() if m else None


def chase_flag(title, ref_name):
    """A chase word in the title that the matched version's name doesn't have (so it's a different version), or None."""
    have = set(CHASE.findall(plain(ref_name)))
    for w in CHASE.findall(plain(title)):
        if w not in have and not (w == "special" and "sp" in have):
            return w
    return None


def reprint_flag(title, ref_name, num=""):
    """PRB-01 / "The Best" reprints and the original printing are different cards: the title and the matched
    version must agree. Returns the reason, or None."""
    t, r = bool(REPRINT.search(plain(title))), bool(REPRINT.search(plain(ref_name)))
    if str(num or "").upper().startswith("PRB"):
        return None                      # the card number itself is a PRB number
    if t and not r:
        return "reprint (PRB / The Best) valued as the original"
    if r and not t:
        return "original printing valued as the PRB reprint"
    return None


def ja_key(x):
    """ebay_comps key for a Japanese listing's exact version: j:NUM (regular) or j:NUM_p1 (parallel / alt art)."""
    tags = x.get("vtags")
    if tags is None:
        return None
    tags = set(tags)
    num = str(x.get("num") or "").upper()
    if not tags:
        return "j:" + num
    if tags == {"aa"}:
        return "j:" + num + "_p1"
    return None


def freshness(hours):
    """Score multiplier by listing age: a deal this good usually sells within the hour."""
    if hours is None:
        return 1.0
    return 1.5 if hours < 1 else 1.0 if hours < 3 else 0.4 if hours < PICK_HOURS else 0.25 if hours < LOOSE_HOURS else 0.0


def age_hours(x, now):
    t = x.get("listed") or x.get("found")
    return None if not t else max(0.0, (now - float(t)) / 3600)


def resale(worth, total):
    """Conservative resale: (net A$, return %) after eBay fees and postage."""
    net = round(worth * (1 - SELL_FEE / 100) - SELL_FIXED - OUT_POST - total, 2)
    return net, round(net / total * 100, 1) if total else 0.0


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
    if not c or (c.get("count") or 0) < MIN_SOLD or not c.get("median"):
        return None
    try:
        at = time.mktime(time.strptime(str(c.get("newest") or c.get("at"))[:10], "%Y-%m-%d"))
    except ValueError:
        return None
    if now - at > SOLD_DAYS * 86400:
        return None
    return round(float(c["median"]) * fx, 2), int(c["count"])


DEAD_LISTINGS = 10


def not_selling(key, comps, supply):
    """True when a card is listed a lot (10+ matching eBay listings today) but has no eBay sales in the window:
    a cheap listing of a card nobody buys isn't a deal. Needs both numbers; otherwise False."""
    if not key or not supply:
        return False
    rows = (supply or {}).get(key) or []
    if not rows or (rows[-1][1] or 0) < DEAD_LISTINGS:
        return False
    c = ((comps or {}).get("items") or {}).get(key)
    return bool(c) and ((c.get("count") or 0) == 0 or c.get("none"))


def assess(x, tier, rows, comps, fx, now, versions=None, supply=None):
    """(score, facts) if listing x passes this tier's checks, else (None, the reason it doesn't)."""
    t = TIERS[tier]
    ja = x.get("lang") == "ja"
    flag = red_flag(x.get("title"))
    if flag:
        return None, f"title says '{flag}'"
    if x.get("warn"):
        return None, "too cheap to trust"
    if x.get("post_guess"):
        return None, "postage not shown"
    if x.get("lang_by") not in t["langs"]:
        return None, "language not confirmed"
    try:
        sp, sn = float((x.get("seller") or [0, 0])[0] or 0), int((x.get("seller") or [0, 0])[1] or 0)
    except (TypeError, ValueError):
        sp, sn = 0.0, 0
    jp_seller = str(x.get("where") or "").lower() == "japan"
    if sp < (t["seller_pct_jp"] if jp_seller else t["seller_pct"]) or sn < t["seller_n"]:
        return None, "seller feedback"
    hours = age_hours(x, now)
    fresh = freshness(hours)
    if hours is not None and hours >= t["max_hours"]:
        return None, f"listed over {t['max_hours']} hours ago"
    total = float(x.get("total") or 0)
    facts = {"seller_pct": sp, "seller_n": sn, "hours": None if hours is None else round(hours, 1)}
    if ja:
        ref = float(x.get("ref") or 0)
        if (x.get("ref_n") or 0) < t["ja_min_n"]:
            return None, "too few Japanese copies to compare"
        # The other copies must agree on a price: a wide spread means the number covers several versions
        p25 = x.get("ref_p25")
        if not p25 or p25 < ref * t["ja_tight"]:
            return None, "Japanese prices too spread out"
        if total > p25 * t["ja_p25"]:
            return None, "not under the cheaper Japanese copies"
        facts.update(ref_n=x.get("ref_n"), p25=p25)
        sold = sold_price(comps, ja_key(x), fx, now)
        # asking prices, not sales: without sales, count it as worth the cheaper quarter of copies, at most 85% of the median
        worth = sold[0] if sold else min(ref * 0.85, p25)
        base_kind = "sold" if sold else "ja_listings"
        min_pct = t["min_pct"] if sold else t["ja_min_pct"]
    else:
        row = rows.get(x.get("card") or "")
        if not row:
            return None, "card not in the catalog"
        if not name_ok(x.get("title"), x.get("ref_name")):
            return None, "card name doesn't match the number"
        cf = chase_flag(x.get("title"), x.get("ref_name"))
        if cf:
            return None, f"'{cf}' in the title: a different version from {x.get('ref_name')}"
        rf = reprint_flag(x.get("title"), x.get("ref_name"), x.get("num"))
        if rf:
            return None, rf
        market, points = row
        ref = float(x.get("ref") or 0)
        d30, d7 = trend(market, points, 25), trend(market, points, 6)
        if d30 is None and d7 is None:
            return None, "no price history"
        if (d30 is not None and d30 < t["drop_30"]) or (d7 is not None and d7 < t["drop_7"]):
            return None, "price falling"
        facts.update(change_30=d30, change_7=d7)
        sold = sold_price(comps, x.get("card"), fx, now)
        others = [m for k, m in (versions or {}).get(str(x.get("num") or "").upper(), []) if k != x.get("card") and m > 0]
        if not sold and others and market >= VERSION_GAP * min(others):
            return None, "several versions share this number and no eBay sales confirm this one"
        if sold and total > ref * t["tcg_under"]:
            return None, "not under TCGplayer market"           # sold says cheap, the current market doesn't agree
        worth = sold[0] if sold else ref
        base_kind = "sold" if sold else "tcgplayer"
        min_pct = t["min_pct"]
    if not_selling(x.get("card") or ja_key(x), comps, supply):
        return None, "lots listed but nothing selling"
    if t["need_sold"] and not sold:
        return None, "needs 5+ eBay sales of this exact card to value it"
    if sold:
        facts.update(sold=sold[0], sold_n=sold[1])
    if worth < t["min_value"]:
        return None, "card not worth enough"
    pct = round((worth - total) / worth * 100, 1) if worth else 0
    if pct >= t["max_pct"]:
        return None, "too cheap to trust"
    if pct < min_pct:
        return None, "not far enough under" + (" recent eBay sales" if sold else "")
    net, roi = resale(worth, total)
    if net < t["min_gain"] and sold:
        pass                                                 # still a saving for a collector: the pick just won't claim a profit
    liquidity = math.log10((sold[1] if sold else 1) + 1)
    score = round(pct * liquidity * fresh, 2)
    facts.update(gain=net, roi=roi, worth=round(worth, 2), under=round(worth - total, 2), pct_under=pct, base=base_kind,
                 resale=bool(sold) and net >= RESALE_MIN and roi >= RESALE_ROI, fresh=fresh)
    return score, facts


def why(x, facts, tier):
    """Plain-English reasons it's the pick, shown as a checklist in the app."""
    ja = x.get("lang") == "ja"
    base = facts.get("base")
    if base == "sold":
        out = [f"{round(facts['pct_under'])}% under recent eBay sales of this exact card (median A${facts['sold']:,.0f} from {facts['sold_n']} sales)"]
    elif ja:
        out = [f"{round(facts['pct_under'])}% under the cheaper Japanese copies on eBay ({facts['ref_n']} listed, no recent sales to check against)"]
    else:
        out = [f"{round(facts['pct_under'])}% under TCGplayer market (no recent eBay sales to check against)"]
    if ja and facts.get("p25"):
        out.append(f"Cheaper than 3 in 4 of the other Japanese listings (A${facts['p25']:,.0f} and up)")
    if not ja:
        c = facts.get("change_30") if facts.get("change_30") is not None else facts.get("change_7")
        span = "a month" if facts.get("change_30") is not None else "a week"
        out.append("Price steady" if c is None or abs(c) < 3 else f"Price up {c:.0f}% over {span}" if c > 0
                   else f"Price down {-c:.0f}% over {span}, within our limit")
    if facts.get("resale"):
        out.append(f"About A${facts['gain']:,.0f} profit if you resold it ({facts['roi']:.0f}% return), after eBay fees and A${OUT_POST:.2f} postage")
    else:
        out.append(f"A${facts['under']:,.0f} below " + ("recent sales" if base == "sold" else "what it's worth") + " for your collection")
    h = facts.get("hours")
    if h is not None:
        out.append("Listed in the last hour" if h < 1 else f"Listed about {round(h)} hours ago")
    out.append({"ebay": "Language confirmed on the listing", "title": "Language in the title",
                "seller": "Seller is in Japan"}.get(x.get("lang_by"), "Language checked"))
    out.append(f"Seller {facts['seller_pct']:g}% positive ({facts['seller_n']:,})")
    out.append("Delivered price: postage" + (" and GST" if x.get("gst") else "") + " included")
    return out


def ranked(items, cat, comps, now, supply=None):
    """Every listing that passes, best first: [(tier, score, listing, facts)]."""
    fx = float((cat.get("meta") or {}).get("fx") or 1.5)
    rows, versions = catalog_rows(cat), versions_by_number(cat)
    out = []
    for x in items or []:
        if x.get("gone"):
            continue
        for tier in (1, 2):
            score, facts = assess(x, tier, rows, comps, fx, now, versions, supply)
            if score is not None:
                out.append((tier, score, x, facts))
                break
    out.sort(key=lambda r: (r[0], -r[1]))
    return out


def make(tier, score, x, facts, now, since=None):
    keep = ("id", "title", "url", "image", "price", "post", "gst", "total", "where", "offers", "lang", "lang_by",
            "num", "card", "ref", "ref_kind", "ref_n", "ref_name", "found")
    p = {k: x.get(k) for k in keep}
    p.update(tier=tier, label=TIERS[tier]["name"], score=score, gain=facts["gain"], worth=facts["worth"],
             change_30=facts.get("change_30"), sold=facts.get("sold"), sold_n=facts.get("sold_n"),
             resale=facts.get("resale"), roi=facts.get("roi"), under=facts.get("under"), pct=facts.get("pct_under"),
             base=facts.get("base"), listed=x.get("listed") or x.get("found"),
             why=why(x, facts, tier), picked=since or int(now), checked=int(now))
    return p


def choose(items, cat, comps, prev, now, supply=None):
    """The pick (a dict) or None. prev is the last pick (from ebay_value.json), kept while it still deserves it.
    supply: supply_history.json (listing counts, from card_signals.py --supply), for the "nothing selling" check."""
    if supply is None:
        try:
            supply = json.load(open(os.path.join(HERE, "supply_history.json"), encoding="utf-8"))
        except (OSError, ValueError):
            supply = {}
    best = ranked(items, cat, comps, now, supply)
    live = {x["id"]: x for x in items or [] if not x.get("gone")}
    if prev and prev.get("id") in live and now - (prev.get("picked") or 0) < PICK_HOURS * 3600:
        mine = next((r for r in best if r[2]["id"] == prev["id"]), None)
        # still passes, same tier as the best, and the best isn't clearly (20%+) better: keep it
        if mine and mine[0] == best[0][0] and mine[1] * STICKY >= best[0][1]:
            return make(*mine, now, since=prev.get("picked"))
    if best:
        return make(*best[0], now)
    # nothing passes: the last pick stands in while its listing is still up, but never past PICK_HOURS (a genuine deal sells fast)
    if prev and prev.get("id") in live and now - (prev.get("picked") or 0) < PICK_HOURS * 3600:
        return dict(prev, checked=int(now), stale=True)
    return None


def load_comps(here=HERE):
    """eBay sold prices: ebay_comps.json plus the per-set sweep files in ebay_sold/ (full entries win)."""
    def load(p):
        try:
            return json.load(open(p, encoding="utf-8"))
        except (OSError, ValueError):
            return {}
    comps = load(os.path.join(here, "ebay_comps.json")) or {}
    items = dict(comps.get("items") or {})
    d = os.path.join(here, "ebay_sold")
    for f in sorted(os.listdir(d)) if os.path.isdir(d) else []:
        if f.endswith(".json"):
            items.update(load(os.path.join(d, f)).get("items") or {})
    return dict(comps, items=items)


def main():
    def load(name, default):
        p = os.path.join(HERE, name)
        return json.load(open(p, encoding="utf-8")) if os.path.exists(p) else default
    data, cat, comps = load("ebay_value.json", {}), load("market_catalog.json", {}), load_comps(HERE)
    now = time.time()
    for tier, score, x, facts in ranked(data.get("items"), cat, comps, now)[:8]:
        print(f"tier {tier} score {score:7.1f}  {x['lang']} {x['num']} A${x['total']:.2f} vs A${facts['worth']:.2f} ({facts['base']}) "
              f"({facts['pct_under']:.0f}% under, resale A${facts['gain']:.0f})  {x['title'][:60]}")
    p = choose(data.get("items"), cat, comps, data.get("pick"), now)
    print("\nPICK:", json.dumps(p, indent=1, ensure_ascii=False) if p else None)
    return 0


if __name__ == "__main__":
    sys.exit(main())

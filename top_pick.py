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

12 Dec 2026 (Lee: "many errors showing cards that are generally not valued, or even higher than what it's worth"):
  - Every pick, "Best right now" included, is valued on eBay SOLD prices of the exact printing. Asking prices
    (other Japanese listings) and TCGplayer only ever pull the value DOWN (the value is the lower of sales and
    them), never prop it up. No sales, no pick.
  - The best few candidates get a live eBay sold check each run (ebay_value.py, CompsAPI; top_pick_checks.json),
    filtered to the same number, language, version and printing (magazine, storage box, 7-Eleven, event pack,
    Jump, Film, tournament prizes, PRB…), raw only. Sales spread over 3x (p75/p25) mean mixed versions: out.
  - A listing valued as a chase version its title doesn't mention (e.g. valued as the Silver SP when the title
    just says SP) is out, not only the other way round.
  - Used / worn / pre-order / magazine-bundle listings are out. "Best right now" needs 100+ seller feedback and
    is limited to 12 hours. A pick that stops passing is dropped straight away.

Plus the earlier checks: the card is worth real money (A$60+ for a top pick), its price isn't falling fast,
language confirmed by the listing, delivered price (postage and GST included), and a number shared by very
different versions needs eBay sales of the matched one.

    python top_pick.py            (prints the pick from the current ebay_value.json; writes nothing)
"""
import collections
import json
import calendar
import math
import os
import re
import statistics
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import deal_finder as df  # noqa: E402  (version words: alt art, SP, manga...)

SELL_FEE = 13.5                     # eBay AU final value fee + payment (%), for "resale after fees"
SELL_FIXED = 0.30                   # eBay's per-order fee (A$)
OUT_POST = 10.50                    # tracked postage within Australia when you resell it (A$)
RESALE_MIN, RESALE_ROI = 30.0, 20.0  # the "profit if you resold it" line only from A$30 and 20% return
STICKY = 1.20                       # a new pick must score 20% more than the current one to replace it
PICK_HOURS = 6                      # a listing older than this can't be the top pick (and an unsold pick is dropped)
LOOSE_HOURS = 168                   # "Best right now": up to 7 days old (27 Dec 2026, was 3: over 72 h stopped 858 of 1,542 listings
                                    # first; it is re-checked live before it's shown, and fresher deals still rank higher)
SOLD_DAYS = 45                      # eBay sold prices older than this aren't used (top pick)
MIN_SOLD = 5                        # sales needed for a sold-price value (top pick)
LOOSE_SOLD_DAYS, LOOSE_MIN_SOLD = 90, 3   # "Best right now": 3+ sales in 90 days
CHECK_DAYS = 3                      # a live sold check is reused for 3 days (top pick)
KEEP_CHECK_DAYS = 7                 # ...and for 7 by "Solid value" (15 Dec 2026: the checks behind three good listings ran out
                                    # in one afternoon; the sales window is 90 days, so a week-old check still holds)
SPREAD = 3.0                        # recent sales whose upper quartile is over 3x the lower one are mixed versions
CHECKS_FILE = "top_pick_checks.json"
MIN_ACTIVE_JA = 3                   # other Japanese listings needed as a current-floor check
TIERS = {
    # strict: the top pick
    1: dict(name="Top pick", min_value=60.0, min_pct=25.0, max_pct=55.0, max_hours=PICK_HOURS,
            sold_days=SOLD_DAYS, min_sold=MIN_SOLD, under_p25=True,
            seller_pct=99.0, seller_n=100, seller_pct_jp=99.5, langs=("ebay",), ja_min_n=MIN_ACTIVE_JA, ja_min_pct=25.0, ja_tight=0.65, ja_p25=1.0,
            drop_30=-15.0, drop_7=-8.0, tcg_under=1.0),
    # still good value, when nothing passes the strict set
    2: dict(name="Best right now", min_value=50.0, min_pct=20.0, max_pct=55.0, max_hours=LOOSE_HOURS,
            sold_days=LOOSE_SOLD_DAYS, min_sold=LOOSE_MIN_SOLD, under_p25=False,
            seller_pct=98.5, seller_n=100, seller_pct_jp=99.0, langs=("ebay", "title", "seller"), ja_min_n=4, ja_min_pct=30.0, ja_tight=0.5, ja_p25=1.0,
            drop_30=-25.0, drop_7=-12.0, tcg_under=1.0),
}
# Anything in the title that means it isn't one clean, raw, real card in good condition
# 30 Dec 2026: "proxy" counts anywhere in a word ("ProxyFoil"), as in ebay_value.PROXY. Sold prices read titles with this
# rule too (ebay_comps.sale_why), so a proxy's sale could have counted towards a real card's price.
RED_FLAGS = re.compile(
    r"prox(?:y|ies)|\b(diy|custom|replica|reprint|fan ?made|fan art|orica|unofficial|not real|"
    r"psa|bgs|cgc|beckett|graded|slab|slabbed|gem mint|"
    r"damage|damaged|dmg|crease|creased|bent|scratch|scratched|scratches|dent|dented|whitening|played|heavily played|lp|mp|hp|poor|"
    r"used|wear|worn|scuff|scuffed|scuffs|stain|stained|dirty|"
    r"pre ?order|presale|pre sale|"
    r"extended art|display|display case|frame|framed|acrylic|ars|"
    r"lot|bundle|playset|set of|deck parts|piece set|card set|\d ?pcs|x ?[2-9]|[2-9] ?x|"
    r"pick|choose|read desc\w*|see desc\w*|as is|no card|empty|sticker|metal|gold plated)\b")
GRADE_NUM = re.compile(r"\b(psa|bgs|cgc|tag|tgs|ace|ars)\s?\d|\b9\.5\b|\bgem 10\b")
# chase versions: a listing for a standard parallel / alt art that says one of these is a different (pricier) card
CHASE = re.compile(r"\b(manga|comic|wanted|sp|special|gold|silver|anniversary|serial|numbered|winner|flagship|championship|treasure)\b")
REPRINT = re.compile(r"\b(prb ?-? ?0?[1-9]|the best)\b")
BUNDLE = re.compile(r"\b(magazine|book|guidebook|v ?jump|weekly jump|sho?u?nen jump|saikyou? jump)\b")
CARD_ONLY = re.compile(r"\b(card only|only card|only the card|no magazine|no book|without (the )?(magazine|book))\b")
# Printings that share a card number but are different cards (and prices). Compared on both sides: the listing,
# the other listings it's measured against, and every sale it's valued on must all be the same printing.
PRINTINGS = [
    ("festa", r"jump festa|festa"),
    ("jump", r"(?:weekly |v ?|sho?u?nen |saikyou? )?jump"),
    ("magazine", r"magazine"),
    ("storage_box", r"storage box"),
    ("seven_eleven", r"7 ?eleven|seven ?eleven|7 ?11"),
    ("pcc", r"premium card collection|pcc"),
    ("event", r"event pack|promotion pack|promo pack|matching battle|standard battle|store battle|(?:extra )?grand battle|event"),
    ("tournament", r"tournament|regional|flagship|championship|cs ?20\d\d|treasure cup"),
    ("judge", r"judge"),
    ("mini_case", r"mini case(?: set)?|ryuda"),
    ("gift", r"gift (?:collection|box|set)"),
    ("illustration", r"illustration box|illust box"),
    ("film", r"film red|film edition|movie|theater|theatre"),
    ("tin", r"tin|dash pack|double pack"),
    ("reprint", r"prb ?0?[1-9]|the best"),
]
# 15 Dec 2026: a title that only says "promo" (a Stussy OP17-054 "Grand Battle October Promo" was valued and compared
# as the pack card) is a promo printing too, unless the number itself is a promo (P-001...)
PROMO = re.compile(r"(?<![a-z0-9])promo(?:tion(?:al)?)?s?(?![a-z0-9])")
_PRINT_RES = [(t, re.compile(r"(?<![a-z0-9])(?:" + p + r")(?![a-z0-9])")) for t, p in PRINTINGS]
JA_HINT = re.compile(r"\b(japanese|japan|jpn|jp|jap)\b|[\u3040-\u30ff]")
EN_HINT = re.compile(r"\b(english|eng)\b")


def plain(s):
    return " " + re.sub(r"[^a-z0-9]+", " ", str(s or "").lower()).strip() + " "


def red_flag(title):
    """The first word in the title that rules a listing out, or None."""
    t = plain(title)
    m = RED_FLAGS.search(t) or GRADE_NUM.search(t)
    if m:
        return m.group(0).strip()
    b = BUNDLE.search(t)
    if b and not CARD_ONLY.search(t):
        return b.group(0).strip() + " (comes with it)"
    return None


def printing_tags(title, num=""):
    """The printing words in a title (magazine, storage box, 7-Eleven, event pack...), as a frozenset."""
    t = df._plain(title)
    found = set()
    for tag, rx in _PRINT_RES:
        if rx.search(t):
            found.add(tag)
            t = rx.sub(" ", t)
    if str(num or "").upper().startswith("PRB"):
        found.discard("reprint")                    # the number itself is the PRB printing
    if not found and PROMO.search(t) and not str(num or "").upper().startswith("P-"):
        found.add("promo")
    return frozenset(found)


def version_of(title, num=""):
    """Everything in a title that makes it a different card with the same number: version words + printing words."""
    return frozenset(df.tags_of(title)) | printing_tags(title, num)


def _chase_words(s):
    out = set(CHASE.findall(plain(s)))
    if "special" in out:
        out.discard("special")
        out.add("sp")
    return out


def chase_flag(title, ref_name):
    """A chase word in the title that the matched version's name doesn't have, or one in the version's name that
    the title doesn't have (valued as a pricier version than the listing says, e.g. "(SP) (Silver)" for a plain SP).
    Returns the word, or None."""
    have, said = _chase_words(ref_name), _chase_words(title)
    for w in sorted(said - have):
        return w
    for w in sorted(have - said):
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


def ja_key(x, comps=None):
    """ebay_comps key for a Japanese listing's exact version: j:NUM (regular) or j:NUM_p1 (parallel / alt art).
    None for anything else, and for a parallel when the number has a second parallel (j:NUM_p2: can't tell which)."""
    if x.get("title"):
        tags = set(version_of(x.get("title"), x.get("num")))
    elif x.get("vtags") is not None:
        tags = set(x.get("vtags"))
    else:
        return None
    num = str(x.get("num") or "").upper()
    if not tags:
        return "j:" + num
    if tags == {"aa"}:
        if "j:" + num + "_p2" in ((comps or {}).get("items") or {}):
            return None
        return "j:" + num + "_p1"
    return None


def freshness(hours):
    """Score multiplier by listing age: a deal this good usually sells within the hour."""
    if hours is None:
        return 1.0
    return 1.5 if hours < 1 else 1.0 if hours < 3 else 0.4 if hours < PICK_HOURS else 0.25 if hours < 72 else 0.15 if hours < LOOSE_HOURS else 0.0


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


def trend(market, points, days):
    """% change of the market price against the closest point at least `days` ago (None if no history)."""
    old = [p for p in points or [] if isinstance(p, list) and len(p) == 2 and p[0] >= days and p[1]]
    if not old or not market:
        return None
    then = min(old, key=lambda p: p[0])[1]
    return round((market - then) / then * 100, 1)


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


def _quartiles(vals):
    vals = sorted(vals)
    if len(vals) < 2:
        return vals[0], vals[0]
    q = statistics.quantiles(vals, n=4)
    return q[0], q[2]


def _days_ago(date, now):
    try:
        return (now - calendar.timegm(time.strptime(str(date)[:10], "%Y-%m-%d"))) / 86400
    except ValueError:
        return 10 ** 6


def check_key(x):
    """Key of a listing's live sold check: the exact card (English: TCGplayer id; Japanese: number) + its version."""
    v = ",".join(sorted(version_of(x.get("title"), x.get("num"))))
    if x.get("lang") == "ja":
        return "ja|" + str(x.get("num") or "").upper() + "|" + v
    return "en|" + str(x.get("card") or x.get("num") or "") + "|" + v


VERSION_WORDS = {"aa": "alt art", "saa": "super alt art", "red_saa": "red super alt art", "sp": "SP", "full_art": "full art",
                 "box_topper": "box topper", "pirate_foil": "pirate foil", "prerelease": "pre-release", "seven_eleven": "7-Eleven",
                 "storage_box": "storage box", "pcc": "premium card collection", "mini_case": "mini case", "event": "promotion pack",
                 "tournament": "", "reprint": "PRB", "film": "film", "festa": "jump festa", "illustration": "illustration box"}


def check_query(x, jp_names=None):
    """CompsAPI search words for a listing's exact card: 'one piece OP05-119 Monkey D Luffy japanese alt art'."""
    num = str(x.get("num") or "").upper()
    if x.get("lang") == "ja":
        name = (jp_names or {}).get(num) or ""
    else:
        name = re.split(r"\(| - ", str(x.get("ref_name") or ""))[0]
    words = [VERSION_WORDS.get(t, t.replace("_", " ")) for t in sorted(version_of(x.get("title"), num))]
    q = f"one piece {num} {name} " + ("japanese " if x.get("lang") == "ja" else "") + " ".join(w for w in words if w)
    return re.sub(r"\s+", " ", re.sub(r"[\[\]()!.]", " ", q)).strip()


def _price(v):
    if isinstance(v, dict):
        v = v.get("value")
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def sold_stats(sales, x, q, now, fx=1.5):
    """A live sold check from CompsAPI's raw sales: only raw copies of the same number, language, version and
    printing as the listing. {"q", "at", "sales": [[date, US$], ...] newest first, "raw": sales looked at}."""
    num = str(x.get("num") or "").upper()
    want = version_of(x.get("title"), num)
    ja = x.get("lang") == "ja"
    keep = []
    from market_value import item_id
    ids = set()
    for it in sales or []:
        if it.get("best_offer") or it.get("offer"):
            continue
        iid = it.get("item_id") or item_id(it.get("url"))
        if iid and str(iid) in ids:
            continue
        t = str(it.get("title") or "")
        card = it.get("card") or {}
        if card.get("graded") or red_flag(t) or num not in df.card_numbers(t) or version_of(t, num) != want:
            continue
        raw = t.lower()
        if (ja and EN_HINT.search(plain(raw))) or (not ja and JA_HINT.search(raw)):
            continue
        usd, day = _price(it.get("price")), str(it.get("last_sold") or it.get("sold") or "")[:10]
        if not usd or not day or _days_ago(day, now) > LOOSE_SOLD_DAYS:
            continue
        who = it.get("seller")
        who = (who.get("username") or who.get("name")) if isinstance(who, dict) else who
        if iid:
            ids.add(str(iid))
        keep.append([day, round(usd, 2)] + ([str(who)] if who else []))
    # Sales far below what this card goes for are other printings or proxies whose titles don't say so (Japanese
    # OP05-119 parallel "sold" at US$7-13 next to one at US$152). The floor is a quarter of the lower of the
    # TCGplayer market / the cheaper Japanese asking prices; then odd ones beyond 3x / a third of the median go.
    anchor = min(v for v in (float(x.get("ref_p25") or 0) if ja else 0, float(x.get("ref") or 0)) if v) \
        if (x.get("ref") or x.get("ref_p25")) else 0
    if anchor:
        keep = [s for s in keep if s[1] * fx >= anchor / 4]
    if len(keep) >= 5:
        mid = statistics.median(s[1] for s in keep)
        keep = [s for s in keep if mid / 3 <= s[1] <= mid * 3]
    keep.sort(key=lambda s: s[0], reverse=True)
    return {"q": q, "at": int(now), "sales": keep[:30], "raw": len(sales or [])}


def plain_ja(x):
    """A Japanese listing whose title has no version words at all (no parallel, SP, promo...).
    16 Dec 2026: a live sold check for one of these pools every sale whose title leaves the version out, and sellers
    leave "parallel" out all the time, so the pool mixes in dearer printings: the plain Nami EB05-055 "sold" for
    US$71 (it is a US$15-25 card), the plain Boa Hancock ST17-004 for US$471. Lee's rule (12 Dec): a card's sold
    price must never include another printing's sales. So these get no live check and use none: only the daily
    sweep of the exact card (ebay_comps.py, which also has the price rule and the photo check) can price them."""
    return x.get("lang") == "ja" and not version_of(x.get("title"), x.get("num"))


def printing_unconfirmed(x, comps):
    """Why this listing can't be tied to ONE catalogue printing, or None when it can (20 Dec 2026, the same answer
    for the Top pick, Solid value, the board and the Deal Checker's table: printing_identity.py).
    Japanese: the title's words must name one printing, or the photo must (pcheck.k). English: when several products
    share the title's words (Nami OP01-016 with no version words is six products), the photo must have matched the
    one it is valued as. comps without "ident" (hand-made test data): no answer, None."""
    ident = (comps or {}).get("ident")
    if ident is None:
        return None
    if x.get("lang") == "ja":
        r = ident.listing(x)
        if r.key:
            return None
        return {"multiple": "several printings share these words and the photo doesn't settle which",
                "conflict": "the photo shows a different printing than the title says"}.get(r.why, "no catalogue printing matches the title")
    want = df.tags_of(x.get("title"))
    fits = [k for k, t in ident.en.get(str(x.get("num") or "").upper(), []) if t == want]
    if len(fits) > 1 and (x.get("pcheck") or {}).get("k") != x.get("card"):
        return "several printings share these words and the photo doesn't settle which"
    return None


def both_searches(x, check, comps, who, t, fx, now, days):
    """The sweep's sales and a newer live check's sales of one printing, valued together, or None when they can't be.
    30 Dec 2026: a listing whose photo named its printing was valued on the sweep alone, and a newer live check was thrown
    away. The two are different searches, so they find different sales: Yamato OP16-079's sweep asked for "parallel" and
    kept four at A$49 to A$69, its check asked for "alt art" and found twelve others, mostly lower. Shown as 29% under, it
    was nearer 9%. Only when the title's words name this one printing: otherwise the check pools its siblings' sales."""
    if not check or now - (check.get("at") or 0) >= days * 86400:
        return None
    if tuple(who.candidates) != (who.key,) or comps["ident"].needs_proof(who.key):
        return None
    e = (comps.get("items") or {}).get(who.key)
    if not e or e.get("none") or (e.get("v") or 0) < 2 or not e.get("sales"):
        return None
    if str(e.get("at") or "")[:10] > time.strftime("%Y-%m-%d", time.gmtime(check["at"])):
        return None                           # the sweep is the newer of the two
    swept, live, ids = collections.Counter(), collections.Counter(), set()
    from market_value import item_id
    for s in e["sales"]:
        iid = s.get("id") or item_id(s.get("url"))
        usd = _price(s.get("price"))
        if s.get("offer") or s.get("best_offer") or not usd or (iid and iid in ids):
            continue
        ids.add(iid)
        swept[(str(s.get("sold") or "")[:10], round(usd, 2))] += 1
    for s in check.get("sales") or []:
        live[(s[0], round(s[1], 2))] += 1
    # a check keeps no item numbers: the same price on the same day in both is the same sale
    prices = [p for (day, p), n in (swept | live).items() for _ in range(n) if _days_ago(day, now) <= t["sold_days"]]
    if len(prices) < t["min_sold"]:
        return None
    lo, hi = _quartiles(prices)
    return dict(median=round(statistics.median(prices) * fx, 2), n=len(prices), p25=round(lo * fx, 2),
                p75=round(hi * fx, 2), src="both")


def sold_for(x, tier, comps, checks, fx, now, days=CHECK_DAYS):
    """Recent eBay sales of this exact card, for this tier's window: dict(median, n, p25, p75, src) in A$, or None.
    A live check (same printing, raw only) wins over the daily sweep in ebay_comps.json."""
    t = TIERS[tier]
    c = None if plain_ja(x) else (checks or {}).get(check_key(x))
    # 20 Dec 2026 (printing_identity.py): which catalogue printing is this listing? A live check is keyed by number +
    # version words, so it pools every printing those words fit: it only counts when the words name ONE printing.
    # Several fit: the photo's printing (pcheck.k) picks the sweep entry, which itself must be proven sale by sale.
    # No answer: no sold value, whatever the checks say. (comps without "ident": tests on hand-made data.)
    ident, who = (comps or {}).get("ident"), None
    if ident is not None:
        if x.get("lang") == "ja":
            who = ident.listing(x)
            if not who.key:
                return None
            if who.how == "picture":
                both = both_searches(x, c, comps, who, t, fx, now, days)
                if both:
                    return both
                c = None
        elif ident.needs_proof(x.get("card")):
            c = None
    if c and now - (c.get("at") or 0) < days * 86400:
        prices = [s[1] for s in c.get("sales") or [] if _days_ago(s[0], now) <= t["sold_days"]]
        if len(prices) < t["min_sold"]:
            return None
        lo, hi = _quartiles(prices)
        return dict(median=round(statistics.median(prices) * fx, 2), n=len(prices), p25=round(lo * fx, 2),
                    p75=round(hi * fx, 2), src="check")
    if x.get("lang") == "ja":
        key = who.key if who else ja_key(x, comps)
    else:
        key = x.get("card") if not printing_tags(x.get("title"), x.get("num")) else None
    item = ((comps or {}).get("items") or {}).get(key or "")
    # only sweep prices checked for the exact printing ("v": 2, 12 Dec 2026); older ones mixed versions
    if not item or (item.get("v") or 0) < 2 or (item.get("count") or 0) < t["min_sold"] or not item.get("median"):
        return None
    if _days_ago(item.get("newest") or item.get("at"), now) > t["sold_days"]:
        return None
    if item.get("sales"):
        # A sweep count can include multi-unit purchases or hidden offers, so its rows are counted one sale at a time.
        # 25 Dec 2026: one accepted offer among the rows used to refuse the whole card (69 printings and 471 listings on
        # the 24 Dec feed, each with 3+ ordinary sales left). An offer still never sets a price: the offers are left out
        # and the card is valued on the other saved sales alone, never on the aggregate the offers were part of.
        from market_value import item_id
        distinct, offers = {}, False
        for s in item["sales"]:
            if s.get("offer") or s.get("best_offer"):
                offers = True
                continue
            iid = s.get("id") or item_id(s.get("url"))
            if iid and _days_ago(s.get("sold"), now) <= t["sold_days"]:
                distinct.setdefault(str(iid), _price(s.get("price")))
        if len(distinct) < t["min_sold"]:
            return None
        if offers:
            f = item.get("firm") or {}              # ebay_comps.summarize: every ordinary sale, not just the 10 saved
            if t["sold_days"] >= LOOSE_SOLD_DAYS and (f.get("n") or 0) >= len(distinct) and f.get("median"):
                return dict(median=round(float(f["median"]) * fx, 2), n=int(f["n"]), p25=round(float(f["p25"]) * fx, 2),
                            p75=round(float(f["p75"]) * fx, 2), src="sweep")
            prices = [p for p in distinct.values() if p]
            if len(prices) < t["min_sold"]:
                return None
            lo, hi = _quartiles(prices)
            return dict(median=round(statistics.median(prices) * fx, 2), n=len(prices), p25=round(lo * fx, 2),
                        p75=round(hi * fx, 2), src="sweep")
    p25, p75 = item.get("p25"), item.get("p75")
    return dict(median=round(float(item["median"]) * fx, 2), n=int(item["count"]), src="sweep",
                p25=round(float(p25) * fx, 2) if p25 else None, p75=round(float(p75) * fx, 2) if p75 else None)


def assess(x, tier, rows, comps, fx, now, supply=None, checks=None, presold=False, *, exact_sales=None, next_copy=None):
    """(score, facts) if listing x passes this tier's checks, else (None, the reason it doesn't).
    next_copy: the cheapest delivered price an established seller asks for the same card (the live look). Like the
    other asking prices it only ever pulls the value down (27 Dec 2026).
    presold=True: every check except the eBay sales (used to choose which listings get a live sold check)."""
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
    amb = printing_unconfirmed(x, comps)
    if amb:
        return None, "printing not confirmed: " + amb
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
        # ref = the median asking price of the other Japanese copies; for a listing let in on its eBay sales
        # (ref_kind "sold", 13 Dec 2026) that median is in ask_med instead
        ref = float((x.get("ask_med") if x.get("ref_kind") == "sold" else x.get("ref")) or 0)
        p25, n_ask = x.get("ref_p25"), x.get("ref_n") or 0
        few = n_ask < t["ja_min_n"]
        spread = not few and (not p25 or not ref or p25 < ref * t["ja_tight"])
        if few or spread:
            # 13 Dec 2026: a thin or mixed market of asking prices no longer rules a card out when eBay sales of this
            # exact printing value it (verify() still checks it isn't alone at the bottom). Without those sales: out.
            if exact_sales is None and not sold_for(x, tier, comps, checks, fx, now):
                return None, "too few Japanese copies to compare" if few else "Japanese prices too spread out"
            # a few copies of the same version listed cheaper: this one isn't the buy (a mixed spread proves nothing)
            if few and p25 and total > p25 * t["ja_p25"]:
                return None, "not under the cheaper Japanese copies"
            ceiling, ceiling_kind = None, None
        else:
            if total > p25 * t["ja_p25"]:
                return None, "not under the cheaper Japanese copies"
            facts.update(ref_n=n_ask, p25=p25)
            ceiling = min(ref * 0.85, p25)          # asking prices only ever cap the value: the cheaper quarter, at most 85% of the median
            ceiling_kind = "ja_listings"
    else:
        row = rows.get(x.get("card") or "")
        if not row:
            return None, "card not in the catalog"
        if not name_ok(x.get("title"), x.get("ref_name")):
            return None, "card name doesn't match the number"
        cf = chase_flag(x.get("title"), x.get("ref_name"))
        if cf:
            return None, f"'{cf}' differs between the title and {x.get('ref_name')}: a different version"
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
        if total > ref * t["tcg_under"]:
            return None, "not under TCGplayer market"
        ceiling, ceiling_kind = ref, "tcgplayer"
    if next_copy is not None and (ceiling is None or next_copy < ceiling):
        ceiling, ceiling_kind = float(next_copy), "next_copy"
    if not_selling(x.get("card") or ja_key(x, comps), comps, supply):
        return None, "lots listed but nothing selling"
    if presold:
        worth = ceiling
        if worth is None:                       # valued on eBay sales alone (thin Japanese market)
            s0 = sold_for(x, tier, comps, checks, fx, now)
            worth = s0["median"] if s0 else 0
        pct = round((worth - total) / worth * 100, 1) if worth else 0
        if worth < t["min_value"] or not t["min_pct"] <= pct < t["max_pct"]:
            return None, "not a candidate"
        return pct, dict(facts, worth=worth, pct_under=pct)
    sold = exact_sales if exact_sales is not None else sold_for(x, tier, comps, checks, fx, now)
    if not sold:
        c = (checks or {}).get(check_key(x))
        if c and not c.get("sales") and ja and (x.get("ref_n") or 0) >= DEAD_LISTINGS:
            return None, "lots listed but nothing selling"
        return None, f"needs {t['min_sold']}+ eBay sales of this exact card in {t['sold_days']} days to value it"
    if sold.get("p25") and sold.get("p75") and sold["p75"] > SPREAD * sold["p25"]:
        return None, "recent sales too spread out (mixed versions)"
    # the value is recent sales, capped by TCGplayer / the cheaper Japanese listings: never more than either says
    worth, worth_from = (sold["median"], "sold") if ceiling is None or sold["median"] <= ceiling else (ceiling, ceiling_kind)
    facts.update(sold=sold["median"], sold_n=sold["n"], sold_p25=sold.get("p25"), sold_src=sold["src"])
    if worth < t["min_value"]:
        return None, "card not worth enough"
    pct = round((worth - total) / worth * 100, 1) if worth else 0
    if pct >= t["max_pct"]:
        return None, "too cheap to trust"
    # The card's own price, before postage and GST, against the same value: overseas postage can hide a card
    # priced far too low to be real (12 Dec 2026: Buggy OP09-042 alt art, US$14 + A$23 postage/GST = A$46.64,
    # "27% under" A$64 sales, but the card alone was 63% under: a reprint, proxy or wrong version).
    item = float(x.get("price") or 0)
    if item and worth and (worth - item) / worth * 100 >= t["max_pct"]:
        return None, f"too cheap to trust (the card alone is {round((worth - item) / worth * 100)}% under before postage)"
    if pct < t["min_pct"]:
        return None, "not far enough under recent eBay sales" if worth_from == "sold" else \
            "not far enough under " + {"tcgplayer": "TCGplayer market", "next_copy": "the next cheapest copy"}.get(worth_from, "the cheaper Japanese copies")
    if t["under_p25"] and sold.get("p25") and total > sold["p25"]:
        return None, "not under the cheaper recent sales"
    net, roi = resale(worth, total)
    liquidity = math.log10(sold["n"] + 1)
    score = round(pct * liquidity * fresh, 2)
    facts.update(gain=net, roi=roi, worth=round(worth, 2), under=round(worth - total, 2), pct_under=pct, base="sold",
                 worth_from=worth_from, resale=net >= RESALE_MIN and roi >= RESALE_ROI, fresh=fresh)
    return score, facts


def needs_check(items, cat, comps, checks, now, supply=None):
    """Listings worth a live sold check, best first: they pass every other "Best right now" check and have no
    fresh check yet."""
    fx = float((cat.get("meta") or {}).get("fx") or 1.5)
    rows = catalog_rows(cat)
    out, seen = [], set()
    for x in items or []:
        if x.get("gone") or plain_ja(x):               # 16 Dec 2026: no live check for a plain Japanese card (see plain_ja)
            continue
        k = check_key(x)
        c = (checks or {}).get(k)
        if k in seen or (c and now - (c.get("at") or 0) < CHECK_DAYS * 86400):
            continue
        if sold_for(x, 1, comps, None, 1.0, now):      # the daily sweep already has this exact card's sales
            continue
        score, _ = assess(x, 2, rows, comps, fx, now, supply, checks, presold=True)
        if score is not None:
            seen.add(k)
            out.append((score * freshness(age_hours(x, now)), x))
    out.sort(key=lambda r: -r[0])
    return [x for _, x in out]


def needs_check_solid(items, cat, comps, checks, now, others_of, skip=(), supply=None):
    """15 Dec 2026: 82% of the feed had no exact-card sales, and needs_check only looks at listings under LOOSE_HOURS old.
    Listings that would be solid value on the asking side (any age) and have no sales to confirm it, best first."""
    fx = float((cat.get("meta") or {}).get("fx") or 1.5)
    rows = catalog_rows(cat)
    out, seen = [], {check_key(x) for x in skip}
    for x in items or []:
        k = check_key(x)
        c = (checks or {}).get(k)
        if x.get("gone") or plain_ja(x) or k in seen or (c and now - (c.get("at") or 0) < KEEP_CHECK_DAYS * 86400):
            continue
        if sold_for(x, 2, comps, None, 1.0, now):
            continue
        score, _ = solid(x, rows, comps, fx, now, others_of(x), supply, checks, presold=True)
        if score is not None:
            seen.add(k)
            # the likeliest to hold up go first, not the cheapest-looking: a matched photo, an established seller and
            # the language on the listing; anything past 35% under counts as 35 (the far-under ones are mostly wrong)
            try:
                est = float(x["seller"][0] or 0) >= 99.0 and int(x["seller"][1] or 0) >= 100
            except (TypeError, ValueError, IndexError, KeyError):
                est = False
            likely = (1.4 if (x.get("pcheck") or {}).get("v") == "match" else 1.0) * (1.25 if est else 1.0) \
                * (1.1 if x.get("lang_by") == "ebay" else 1.0)
            out.append((min(score, 35.0) * likely, x))
    out.sort(key=lambda r: -r[0])
    return [x for _, x in out]


def why(x, facts, tier):
    """Plain-English reasons it's the pick, shown as a checklist in the app."""
    ja = x.get("lang") == "ja"
    sold = f"median A${facts['sold']:,.0f} from {facts['sold_n']} sales" if facts.get("sold") else None
    wf = facts.get("worth_from") or ("sold" if facts.get("base") == "sold" else facts.get("base"))
    pct = round(facts["pct_under"])
    if wf == "sold":
        out = [f"{pct}% under recent eBay sales of this exact card ({sold})"]
    elif wf == "tcgplayer":
        out = [f"{pct}% under TCGplayer market (A${facts['worth']:,.0f}), which is below recent eBay sales ({sold})"]
    elif wf == "next_copy":
        out = [f"{pct}% under the next cheapest copy from an established seller (A${facts['worth']:,.0f}), which is below recent sales ({sold})"]
    else:
        out = [f"{pct}% under the cheaper Japanese copies on eBay (A${facts['worth']:,.0f}), which is below recent sales ({sold})"]
    if facts.get("sold_p25") and float(x.get("total") or 0) <= facts["sold_p25"]:
        out.append(f"Cheaper than 3 in 4 recent sales (A${facts['sold_p25']:,.0f} and up)")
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
        out.append(f"A${facts['under']:,.0f} below " + ("recent sales" if wf == "sold" else "what it's worth") + " for your collection")
    h = facts.get("hours")
    if h is not None:
        out.append("Listed in the last hour" if h < 1 else f"Listed about {round(h)} hours ago" if h < 48 else f"Listed about {round(h / 24)} days ago")
    out.append({"ebay": "Language confirmed on the listing", "title": "Language in the title",
                "seller": "Seller is in Japan"}.get(x.get("lang_by"), "Language checked"))
    out.append(f"Seller {facts['seller_pct']:g}% positive ({facts['seller_n']:,})")
    out.append("Delivered price: postage" + (" and GST" if x.get("gst") else "") + " included")
    return out



# ---------------------------------------------------------------- Solid value (15 Dec 2026)
# Lee: "I just want us to have value picks displayed pretty much all the time". The top pick is one listing, 20%+ under,
# under 7 days old, and waits for his Post; on most runs nothing passes. "Solid value" is the tier under it: a short
# list for Pro that goes live without waiting for him, for listings 10%+ under what the exact card sells for.
#   landed  = card + postage + GST (x["total"])
#   value   = the LOWEST of: recent eBay sales of the exact card (median); TCGplayer (English) or the cheaper Japanese
#             asking prices; and the going price (what other established sellers ask for the same card right now)
#   edge    = (value - landed) / value, in %
#   trust   = 0..1: how many sales and how tight they are, photo matched, where the language came from, the seller's
#             history, and how long it has sat unsold (age is a weight here, not a limit)
#   score   = edge x trust
# Sales of the exact card are still required: every bad pick so far was valued without them.
SOLID = dict(name="Solid value", min_pct=10.0, max_pct=55.0, alone_pct=65.0, min_value=30.0, min_save=8.0, min_score=6.0,
             seller_pct=98.5, seller_n=50, drop_30=-25.0, drop_7=-12.0)
SOLID_TIER = 3                     # "tier" on a solid value entry (1 Top pick, 2 Best right now)
LANG_TRUST = {"ebay": 1.0, "title": 0.85, "seller": 0.6}


def going_price(others, total):
    """What established sellers ask for the same card now (others: their delivered prices, cheapest first): the middle
    of the three cheapest when 2+ have it, or one copy that undercuts this listing. None: nothing to compare."""
    others = sorted(o for o in others or [] if o)
    if len(others) >= 2:
        return float(statistics.median(others[:3]))
    if others and others[0] < total:
        return float(others[0])
    return None


def trust(x, sold, sp, sn, hours):
    """(0..1, the parts) for a listing valued on `sold`."""
    c_n = min(1.0, math.log10(sold["n"] + 1) / math.log10(31))
    ratio = sold["p75"] / sold["p25"] if sold.get("p25") and sold.get("p75") else 1.5
    c_spread = max(0.2, min(1.0, 1 - (ratio - 1) / 2.5))
    c_photo = 1.0 if (x.get("pcheck") or {}).get("v") == "match" else 0.7
    c_lang = LANG_TRUST.get(x.get("lang_by"), 0.4)
    c_seller = 1.0 if sp >= 99.0 and sn >= 100 else 0.85
    c_age = 1.0 if hours is None or hours < 24 else 0.9 if hours < 72 else 0.75 if hours < 14 * 24 else 0.6
    parts = dict(sales=round(c_n, 2), spread=round(c_spread, 2), photo=c_photo, lang=c_lang, seller=c_seller, age=c_age)
    return math.sqrt(c_n * c_spread) * c_photo * c_lang * c_seller * c_age, parts


def solid(x, rows, comps, fx, now, others=(), supply=None, checks=None, presold=False, rules=None):
    """(score, facts) if listing x is solid value, else (None, why not). others: delivered prices of the other copies
    of the same card from established sellers (ebay_value.feed_copies). presold=True: everything except the eBay
    sales, valued on the asking side alone (to choose which listings get a live sold check). rules: SOLID, or the
    looser numbers the deals board fills up with (ebay_value.BOARD)."""
    t = rules or SOLID
    ja = x.get("lang") == "ja"
    flag = red_flag(x.get("title"))
    if flag:
        return None, f"title says '{flag}'"
    if x.get("warn"):
        return None, "too cheap to trust"
    if x.get("post_guess"):
        return None, "postage not shown"
    if x.get("lang_by") not in LANG_TRUST:
        return None, "language not confirmed"
    if (x.get("photo") or {}).get("verdict") == "other":
        return None, "photo shows another version"
    amb = printing_unconfirmed(x, comps)
    if amb:
        return None, "printing not confirmed: " + amb
    try:
        sp, sn = float((x.get("seller") or [0, 0])[0] or 0), int((x.get("seller") or [0, 0])[1] or 0)
    except (TypeError, ValueError):
        sp, sn = 0.0, 0
    if sp < t["seller_pct"] or sn < t["seller_n"]:
        return None, "seller feedback"
    total, item = float(x.get("total") or 0), float(x.get("price") or 0)
    hours = age_hours(x, now)
    facts = {"seller_pct": sp, "seller_n": sn, "hours": None if hours is None else round(hours, 1)}
    caps = {}
    if ja:
        ref = float((x.get("ask_med") if x.get("ref_kind") == "sold" else x.get("ref")) or 0)
        p25, n_ask = x.get("ref_p25"), x.get("ref_n") or 0
        if n_ask >= TIERS[2]["ja_min_n"] and p25 and ref and p25 >= ref * TIERS[2]["ja_tight"]:
            caps["ja_listings"] = min(ref * 0.85, float(p25))
            facts.update(ref_n=n_ask, p25=p25)
    else:
        row = rows.get(x.get("card") or "")
        if not row:
            return None, "card not in the catalog"
        if not name_ok(x.get("title"), x.get("ref_name")):
            return None, "card name doesn't match the number"
        cf = chase_flag(x.get("title"), x.get("ref_name"))
        if cf:
            return None, f"'{cf}' differs between the title and {x.get('ref_name')}: a different version"
        rf = reprint_flag(x.get("title"), x.get("ref_name"), x.get("num"))
        if rf:
            return None, rf
        market, points = row
        d30, d7 = trend(market, points, 25), trend(market, points, 6)
        if (d30 is not None and d30 < t["drop_30"]) or (d7 is not None and d7 < t["drop_7"]):
            return None, "price falling"
        facts.update(change_30=d30, change_7=d7)
        if x.get("ref"):
            caps["tcgplayer"] = float(x["ref"])
    going = going_price(others, total)
    if going:
        caps["going"] = going
        facts["going"] = round(going, 2)
    if not_selling(x.get("card") or ja_key(x, comps), comps, supply):
        return None, "lots listed but nothing selling"
    if presold:
        if not caps:
            return None, "nothing to value it on yet"
        worth = min(caps.values())
        pct = round((worth - total) / worth * 100, 1) if worth else 0
        if worth < t["min_value"] or not t["min_pct"] <= pct < t["max_pct"]:
            return None, "not a candidate"
        return pct, dict(facts, worth=worth, pct_under=pct)
    sold = sold_for(x, 2, comps, checks, fx, now, KEEP_CHECK_DAYS)
    if not sold:
        return None, f"needs {LOOSE_MIN_SOLD}+ eBay sales of this exact card in {LOOSE_SOLD_DAYS} days to value it"
    if sold.get("p25") and sold.get("p75") and sold["p75"] > SPREAD * sold["p25"]:
        return None, "recent sales too spread out (mixed versions)"
    caps["sold"] = sold["median"]
    worth_from = min(caps, key=lambda k: (caps[k], k != "sold"))      # level with the sales: say "sales"
    worth = caps[worth_from]
    if worth < t["min_value"]:
        return None, "card not worth enough"
    pct = round((worth - total) / worth * 100, 1)
    if pct >= t["max_pct"]:
        return None, "too cheap to trust"
    if item and (worth - item) / worth * 100 >= t["alone_pct"]:
        return None, f"too cheap to trust (the card alone is {round((worth - item) / worth * 100)}% under before postage)"
    if pct < t["min_pct"]:
        return None, "priced at or above what it's worth" if pct <= 0 else "not far enough under what it's worth"
    if worth - total < t["min_save"]:
        return None, "saving too small"
    c, parts = trust(x, sold, sp, sn, hours)
    score = round(pct * c, 2)
    if score < t["min_score"]:
        return None, "not enough to go on (few sales, a new seller or an unmatched photo)"
    net, roi = resale(worth, total)
    facts.update(sold=sold["median"], sold_n=sold["n"], sold_p25=sold.get("p25"), sold_src=sold["src"], gain=net, roi=roi,
                 worth=round(worth, 2), under=round(worth - total, 2), pct_under=pct, base="sold", worth_from=worth_from,
                 resale=net >= RESALE_MIN and roi >= RESALE_ROI, trust=round(c, 2), parts=parts)
    return score, facts


def why_solid(x, facts):
    """The checklist for a solid value entry."""
    out = why(x, dict(facts, worth_from="sold" if facts["worth_from"] == "going" else facts["worth_from"]), 2)
    if facts["worth_from"] == "going":
        out[0] = (f"{round(facts['pct_under'])}% under what other established sellers ask for this card "
                  f"(A${facts['going']:,.0f}), which is below recent eBay sales (median A${facts['sold']:,.0f} "
                  f"from {facts['sold_n']} sales)")
        out = [l.replace("below recent sales for your collection", "below that for your collection") for l in out]
    h = facts.get("hours")
    if h is not None and h >= 72:
        out = [l for l in out if not l.startswith("Listed about")] + [f"Listed {round(h / 24)} days ago and still for sale: look closely at the photos"]
    return out


def solid_ranked(items, cat, comps, now, others_of, supply=None, checks=None, rules=None):
    """Every solid value listing, best first: [(score, listing, facts)]. others_of(x) -> the other established
    sellers' prices for x's card."""
    fx = float((cat.get("meta") or {}).get("fx") or 1.5)
    rows = catalog_rows(cat)
    out = []
    for x in items or []:
        if x.get("gone"):
            continue
        score, facts = solid(x, rows, comps, fx, now, others_of(x), supply, checks, rules=rules)
        if score is not None:
            out.append((score, x, facts))
    out.sort(key=lambda r: -r[0])
    return out


def make_solid(score, x, facts, now, since=None):
    p = make(SOLID_TIER, score, x, facts, now, since)
    p.update(label=SOLID["name"], why=why_solid(x, facts), trust=facts["trust"], going=facts.get("going"))
    return p


def ranked(items, cat, comps, now, supply=None, checks=None):
    """Every listing that passes, best first: [(tier, score, listing, facts)]."""
    fx = float((cat.get("meta") or {}).get("fx") or 1.5)
    rows = catalog_rows(cat)
    out = []
    for x in items or []:
        if x.get("gone"):
            continue
        for tier in (1, 2):
            score, facts = assess(x, tier, rows, comps, fx, now, supply, checks)
            if score is not None:
                out.append((tier, score, x, facts))
                break
    out.sort(key=lambda r: (r[0], -r[1]))
    return out


def make(tier, score, x, facts, now, since=None):
    # "checked" is when the listing itself was looked at: ebay_value.py puts the real time in when it reuses an earlier look
    keep = ("id", "title", "url", "image", "price", "post", "gst", "total", "where", "offers", "lang", "lang_by",
            "num", "card", "ref", "ref_kind", "ref_n", "ref_name", "found")
    p = {k: x.get(k) for k in keep}
    p.update(tier=tier, label=TIERS[tier]["name"] if tier in TIERS else SOLID["name"], score=score, gain=facts["gain"], worth=facts["worth"],
             change_30=facts.get("change_30"), sold=facts.get("sold"), sold_n=facts.get("sold_n"),
             resale=facts.get("resale"), roi=facts.get("roi"), under=facts.get("under"), pct=facts.get("pct_under"),
             base=facts.get("base"), worth_from=facts.get("worth_from"), listed=x.get("listed") or x.get("found"),
             why=why(x, facts, tier), picked=since or int(now), checked=int(now))
    return p


def load_checks(here=HERE):
    try:
        return json.load(open(os.path.join(here, CHECKS_FILE), encoding="utf-8")).get("checks") or {}
    except (OSError, ValueError):
        return {}


def choose(items, cat, comps, prev, now, supply=None, checks=None):
    """The pick (a dict) or None. prev is the last pick (from ebay_value.json), kept while it still deserves it.
    supply: supply_history.json (listing counts, from card_signals.py --supply), for the "nothing selling" check.
    checks: live sold checks (top_pick_checks.json). A pick that stops passing is dropped: no stand-ins."""
    if supply is None:
        try:
            supply = json.load(open(os.path.join(HERE, "supply_history.json"), encoding="utf-8"))
        except (OSError, ValueError):
            supply = {}
    best = ranked(items, cat, comps, now, supply, checks)
    if not best:
        return None
    live = {x["id"]: x for x in items or [] if not x.get("gone")}
    if prev and prev.get("id") in live and now - (prev.get("picked") or 0) < PICK_HOURS * 3600:
        mine = next((r for r in best if r[2]["id"] == prev["id"]), None)
        # still passes, same tier as the best, and the best isn't clearly (20%+) better: keep it
        if mine and mine[0] == best[0][0] and mine[1] * STICKY >= best[0][1]:
            return make(*mine, now, since=prev.get("picked"))
    return make(*best[0], now)


def load_comps(here=HERE, raw=False):
    """eBay sold prices: ebay_comps.json plus the per-set sweep files in ebay_sold/ (full entries win).
    20 Dec 2026: read through printing_identity.guard, so no reader (Top pick, Solid value, the board, the Deal
    Checker's table, checked sold prices, alerts) ever sees a price that two printings share. "held" lists what was
    left out and why; "ident" is the catalogue's printings, which sold_for resolves a listing with. raw=True: the
    files as saved (the audit and the quarantine step only)."""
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
    if raw:
        return dict(comps, items=items)
    import printing_identity as pid
    ident = pid.load(here)
    safe, held = pid.guard(items, ident)
    return dict(comps, items=safe, held=held, ident=ident)


def main():
    def load(name, default):
        p = os.path.join(HERE, name)
        return json.load(open(p, encoding="utf-8")) if os.path.exists(p) else default
    data, cat, comps, checks = load("ebay_value.json", {}), load("market_catalog.json", {}), load_comps(HERE), load_checks(HERE)
    now = time.time()
    for tier, score, x, facts in ranked(data.get("items"), cat, comps, now, None, checks)[:8]:
        print(f"tier {tier} score {score:7.1f}  {x['lang']} {x['num']} A${x['total']:.2f} vs A${facts['worth']:.2f} ({facts['worth_from']}) "
              f"({facts['pct_under']:.0f}% under, resale A${facts['gain']:.0f})  {x['title'][:60]}")
    todo = needs_check(data.get("items"), cat, comps, checks, now)
    print(f"\n{len(todo)} listing(s) waiting for a live sold check:")
    for x in todo[:8]:
        print(f"  {x['lang']} {x['num']} A${x['total']:.2f}  q='{check_query(x)}'  {x['title'][:60]}")
    p = choose(data.get("items"), cat, comps, data.get("pick"), now, None, checks)
    print("\nPICK:", json.dumps(p, indent=1, ensure_ascii=False) if p else None)
    return 0


if __name__ == "__main__":
    sys.exit(main())

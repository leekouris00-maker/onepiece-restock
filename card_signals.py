"""Card analytics for OneMate Pro (12 Dec 2026): what a card page needs to decide buy / import / grade / hold.

    python card_signals.py                 build card_signals/<set>.json from the data already in the repo
    python card_signals.py --supply 450    first look up today's eBay Buy It Now listings (one eBay call per card,
                                           at most 450; needs EBAY_CLIENT_ID/SECRET), then build. 15 Dec 2026:
                                           every English card worth A$25+ is covered on a rotation (the DAILY_TOP
                                           most valuable every day, the rest every ROTATE_DAYS days), plus cards
                                           Pro members asked for (signal_requests in Supabase; any value)
    python card_signals.py --dry           print a few cards; write nothing

Everything is matched on the exact card (number, language, version; raw cards only) and written per set,
like price_history/, so a card page loads one small file. Modules (all optional; a missing input = no module):

  liq    7/30/90-day sales counts (12 Dec 2026: 7 added) and 30-day sales velocity from eBay sold prices (ebay_comps.json, ebay_sold/*.json):
         High 15+, Moderate 5-14, Low 1-4, Illiquid 0 (then the 90-day count).
  supply daily count of matching eBay Buy It Now listings that post to Australia (supply_history.json, from
         --supply): 7-day change ("Supply drying up" at -25% or more from 8+ listings), the cheapest delivered
         listing and the cheapest one located in Australia; floor vs the sold median.
  range  52-week low / high from price_history/ (TCGplayer market, US$) and where today sits in it.
  land   delivered cost in A$ three ways: AU (cheapest Australian listing + tracked post), Japan (Japanese
         sold median + post + 10% GST), US (TCGplayer market + post + 10% GST). The app picks the verdict.
  grade  raw / PSA 9 / PSA 10 sold medians (owned-card graded lookups in ebay_comps.json, '<key>|PSA 10'),
         and the gem rate: the set average (EST_GEM_RATE) unless the card has its own. The app does the maths
         (so a Pro member can put in their own grading fee).
  meta   from meta.json's top-cut decklists: % of decks, average copies, the leaders that play it with their
         meta share and its change; single-leader dependence; ban watch (a leader over 15% share and 53%+ wins).
  drv    price driver (meta / collector / hybrid) and the set's lifecycle (days since release).

No network except --supply. Prices: US$ where the source is US$ (the app converts with the catalog's fx).
"""
import argparse
import json
import math
import os
import re
import statistics
import sys
import time
import urllib.parse
import urllib.request
from datetime import date, datetime, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

OUT_DIR = os.path.join(HERE, "card_signals")
SUPPLY = os.path.join(HERE, "supply_history.json")
MIN_US = 3.0                 # cards worth less than this (US$) get no file entry
SUPPLY_DAYS = 35
# Which cards get a listing check (15 Dec 2026). The eBay key allows 5,000 searches a day shared by every job, and
# the other jobs use about 3,850-4,250, so all 1,021 cards worth A$25+ can't be searched daily: about 407 a day this way.
SUPPLY_MIN_AUD = 25          # under this, postage and GST swamp any saving (the app hides AU vs import too)
DAILY_TOP = 100              # the most valuable cards: every day
ROTATE_DAYS = 3              # everything else worth SUPPLY_MIN_AUD+: every 3rd day
FRESH_DAYS = 5               # a listing count older than this isn't "today's" any more: the card shows no supply
WEEK_GAP = 6                 # "vs a week ago" compares with the newest count at least this many days older
REQUEST_DAYS = 30            # a card a Pro member asked for stays on the rotation this long
REQUESTS_MAX = 60            # most first-time requested cards looked up in one run
# Shipping and tax constants (A$). The app has the same figures and shows them in the assumptions note.
AU_POST_TRACKED_AUD = 10.55
JP_IMPORT_SHIPPING_AUD = 25.00
US_IMPORT_SHIPPING_AUD = 28.00
GST = 0.10
EST_GEM_RATE = 0.85          # One Piece PSA 10 rate on modern sets is about 83-87%: used when a card has no data of its own
CHASE = re.compile(r"\((?:[^)]*)(manga|sp|treasure|anniversary|wanted|gold|silver|serial|winner|championship|flagship)[^)]*\)", re.I)
ALT = re.compile(r"\((?:[^)]*)(alternate art|parallel|alt art)[^)]*\)", re.I)


def load(path, default):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return default


def day_of(s):
    try:
        return date.fromisoformat(str(s)[:10]).toordinal()
    except ValueError:
        return None


def comps_items(here=HERE):
    """Sold entries for the liquidity and grade signals. 20 Dec 2026: through top_pick.load_comps, so an entry two
    printings share (printing_identity.guard) never becomes a card's sales count either."""
    import top_pick as tp
    return dict(tp.load_comps(here).get("items") or {})


# ---------- liquidity ----------
def liquidity(c, today):
    """{'n30', 'n90', 'grade'} from one ebay_comps entry, or None. A complete sales list is counted by date;
    otherwise the entry's count is spread by how many of the sampled sales fall in the window."""
    if not c or c.get("none") or c.get("held"):
        return None                       # (held, 20 Dec 2026: a price on hold is "not known", never "illiquid")
    sales = [s for s in c.get("sales") or [] if s.get("sold") and (s.get("grade") in (None, "Raw"))]
    total = int(c.get("count") or 0)
    if not total and not sales:
        return {"n7": 0, "n30": 0, "n90": 0, "grade": "illiquid"}
    days = [day_of(s["sold"]) for s in sales]
    days = [d for d in days if d]
    if days and len(days) >= total:
        n7 = sum(1 for d in days if today - d <= 7)
        n30 = sum(1 for d in days if today - d <= 30)
        n90 = sum(1 for d in days if today - d <= 90)
    elif days:
        share7 = sum(1 for d in days if today - d <= 7) / len(days)
        share30 = sum(1 for d in days if today - d <= 30) / len(days)
        share90 = sum(1 for d in days if today - d <= 90) / len(days)
        n7, n30, n90 = round(total * share7), round(total * share30), round(total * share90)
    else:
        newest = day_of(c.get("newest"))
        n7 = total if newest and today - newest <= 7 else 0
        n30 = total if newest and today - newest <= 30 else 0
        n90 = total if newest and today - newest <= 90 else 0
    grade = "high" if n30 >= 15 else "moderate" if n30 >= 5 else "low" if n30 >= 1 else "illiquid"
    return {"n7": n7, "n30": n30, "n90": n90, "grade": grade}


def trimmed_median(vals, cut=0.10):
    v = sorted(x for x in vals if x)
    if not v:
        return None
    k = int(len(v) * cut)
    v = v[k:len(v) - k] if len(v) - 2 * k >= 1 else v
    return round(statistics.median(v), 2)


def sold_median(c, today, days=60, raw=True):
    """Trimmed (10%) median of sales in the last `days` (raw cards only, unless raw=False: a graded entry is
    already one grade), else the entry's median if recent; US$."""
    if not c or c.get("none"):
        return None
    sales = [s for s in c.get("sales") or [] if s.get("price") and (not raw or s.get("grade") in (None, "Raw"))
             and day_of(s.get("sold")) and today - day_of(s.get("sold")) <= days]
    if len(sales) >= 3:
        return trimmed_median([float(s["price"]) for s in sales])
    newest = day_of(c.get("newest") or c.get("at"))
    if c.get("median") and newest and today - newest <= days:
        return float(c["median"])
    return None


def liquidity_score(lq, listed=None):
    """0-100, how easily a fair-priced copy sells (15 Dec 2026). 60% speed (30-day sales on a log scale, full marks
    at 30), 25% sell-through (30-day sales / (sales + matching listings today), when listings were counted) and
    15% recency (this week's pace vs the month's). Without a listing count the other two share the weight."""
    if not lq:
        return None
    n30, n7 = lq.get("n30") or 0, lq.get("n7") or 0
    parts = [(0.60, min(1.0, math.log1p(n30) / math.log1p(30))), (0.15, min(1.0, (n7 * 30 / 7) / n30) if n30 else 0.0)]
    if listed is not None and n30 + listed > 0:
        parts.append((0.25, n30 / (n30 + listed)))
    return round(100 * sum(w * v for w, v in parts) / sum(w for w, _ in parts))


# ---------- 52 weeks ----------
def year_range(points, today, now_price):
    """(lo, hi, pct of range, label) for the last 365 days of [[day, US$], ...] points, or None."""
    pts = [p for p in points or [] if isinstance(p, list) and len(p) == 2 and p[1] and today - p[0] <= 365]
    if now_price:
        pts.append([today, now_price])
    if len(pts) < 3:
        return None
    lo, hi = min(p[1] for p in pts), max(p[1] for p in pts)
    cur = now_price if now_price else pts[-1][1]
    pos = 0.5 if hi == lo else (cur - lo) / (hi - lo)
    if hi > lo and (hi - cur) / hi <= 0.05:
        label = "Within 5% of its 1-year high"
    elif pos <= 0.5:
        label = f"Bottom {max(1, round(pos * 100))}% of its 1-year range"
    else:
        label = f"Top {max(1, round((1 - pos) * 100))}% of its 1-year range"
    return {"lo": round(lo, 2), "hi": round(hi, 2), "pos": round(pos, 3), "label": label}


# ---------- supply ----------
def supply_change(hist, today):
    """7-day change in matching listings, from supply_history rows [[day, n, floor A$, au floor A$], ...]."""
    rows = sorted((r for r in hist or [] if today - r[0] <= SUPPLY_DAYS), key=lambda r: r[0])
    if not rows:
        return None
    now = rows[-1]
    if today - now[0] > FRESH_DAYS:
        return None
    old = [r for r in rows if now[0] - r[0] >= WEEK_GAP]      # cards on the 3-day rotation have no count exactly 7 days back
    out = {"n": now[1], "floor": now[2], "au_floor": now[3] if len(now) > 3 else None, "day": now[0]}
    if len(now) > 4 and now[4] is not None:
        out["au_n"] = now[4]
    if old:
        base = old[-1][1]
        if base:
            out["chg7"] = round((now[1] - base) / base * 100, 1)
            out["base7"] = base
            out["drying"] = base >= 8 and out["chg7"] <= -25
    return out


# ---------- meta ----------
def meta_index(meta):
    """base card number -> {'pct', 'avg', 'leaders': [[name, share, delta], ...], 'single'} from the top-cut decklists,
    plus leader win rates (for ban watch)."""
    decks = meta.get("decks") or []
    lead_share = {l["name"]: (l.get("share") or 0, (l.get("share") or 0) - (l.get("prev") or 0)) for l in meta.get("leaders") or []}
    wins = {}
    for r in ((meta.get("matchups") or {}).get("rows") or []):
        for a, w, l in ((r.get("a"), r.get("w", 0), r.get("l", 0)), (r.get("b"), r.get("l", 0), r.get("w", 0))):
            if a:
                x = wins.setdefault(a, [0, 0]); x[0] += w; x[1] += w + l
    wr = {k: (v[0] / v[1] if v[1] else None) for k, v in wins.items()}
    n = len(decks)
    out = {}
    if not n:
        return out, lead_share, wr
    per = {}
    for d in decks:
        for num, cnt in d.get("cards") or []:
            base = str(num).upper().split("_")[0]
            x = per.setdefault(base, {"decks": 0, "copies": 0, "by": {}})
            x["decks"] += 1; x["copies"] += cnt
            x["by"][d.get("leader") or "Unknown"] = x["by"].get(d.get("leader") or "Unknown", 0) + cnt
    for base, x in per.items():
        tot = sum(x["by"].values()) or 1
        top = sorted(x["by"].items(), key=lambda kv: -kv[1])
        leaders = [[name, round(lead_share.get(name, (0, 0))[0], 3), round(lead_share.get(name, (0, 0))[1], 3)] for name, _ in top[:3]]
        out[base] = {"pct": round(x["decks"] / n * 100, 1), "avg": round(x["copies"] / x["decks"], 1), "leaders": leaders,
                     "nlead": len(x["by"]), "single": top[0][1] / tot >= 0.75 if top else False, "main": top[0][0] if top else None}
    return out, lead_share, wr


def driver(name, rarity, meta_pct, base_price, price):
    """'meta' | 'collector' | 'hybrid' | None, by the spec's rules."""
    chase = bool(CHASE.search(name or "")) or rarity in ("TR", "SP")
    alt = bool(ALT.search(name or ""))
    pct = meta_pct or 0
    if (alt or chase) and pct >= 10:
        return "hybrid"
    if chase or (alt and pct < 5) or (base_price and price and price >= 4 * base_price and pct < 5):
        return "collector"
    if rarity in ("SR", "SEC", "L") and not alt and pct >= 10:
        return "meta"
    return None


def lifecycle(release_day, today):
    if not release_day:
        return None
    d = today - release_day
    if d < 0:
        return {"days": d, "stage": "upcoming"}
    stage = "launch" if d <= 10 else "dip" if 14 <= d <= 35 else "mature" if d >= 90 else "settling"
    return {"days": d, "stage": stage}


# ---------- build ----------
def build(here=HERE, today=None):
    today = today or date.today().toordinal()
    cat = load(os.path.join(here, "market_catalog.json"), {})
    jp = load(os.path.join(here, "jp_catalog.json"), {})
    meta = load(os.path.join(here, "meta.json"), {})
    supply = load(os.path.join(here, "supply_history.json"), {}) or {}
    comps = comps_items(here)
    fx = float((cat.get("meta") or {}).get("fx") or 1.5)
    released = {s["id"]: day_of(s.get("date")) for s in cat.get("sets") or [] if s.get("date")}
    mi, lead_share, wr = meta_index(meta)
    # cheapest regular version of each number (US$), for "trades at 4x its playable version"
    base_price = {}
    for r in cat.get("cards") or []:
        if r[5] == "card" and r[2] and r[6] and not ALT.search(r[3] or "") and not CHASE.search(r[3] or ""):
            base_price[r[2].upper()] = min(base_price.get(r[2].upper(), 1e9), float(r[6]))
    hist_cache = {}

    def history(g):
        if g not in hist_cache:
            hist_cache[g] = load(os.path.join(here, "price_history", f"{g}.json"), {}) or {}
        return hist_cache[g]

    files = {}
    for r in cat.get("cards") or []:
        pid, g, num, name, rarity, kind, mkt = r[0], r[1], (r[2] or "").upper(), r[3], r[4], r[5], r[6]
        if kind != "card" or not num or not mkt or mkt < MIN_US:
            continue
        key = "t:" + str(pid)
        c = comps.get(key)
        e = {}
        lq = liquidity(c, today)
        if lq:
            e["liq"] = lq
        sm = sold_median(c, today)
        if sm:
            e["sold"] = sm                                      # US$
        rg = year_range(history(g).get(str(pid)), today, mkt)
        if rg:
            e["range"] = rg
        sp = supply_change(supply.get(key), today)
        if sp:
            ref = (sm or mkt) * fx
            if sp.get("floor"):
                sp["spread"] = round((sp["floor"] - ref) / ref * 100, 1)
            e["supply"] = sp
        if lq:
            lq["score"] = liquidity_score(lq, sp.get("n") if sp else None)
            if sp and sp.get("n") is not None and lq["n30"] + sp["n"] > 0:
                lq["through"] = round(lq["n30"] / (lq["n30"] + sp["n"]), 2)
        # landed costs (A$)
        land = {"us": round((mkt * fx + US_IMPORT_SHIPPING_AUD) * (1 + GST), 2)}
        jk = "j:" + num + ("_p1" if ALT.search(name or "") else "")
        jsm = sold_median(comps.get(jk), today) if not CHASE.search(name or "") else None
        if jsm:
            land["jp"] = round((jsm * fx + JP_IMPORT_SHIPPING_AUD) * (1 + GST), 2)
        if sp and sp.get("au_floor"):
            land["au"] = round(sp["au_floor"], 2)               # already delivered to an Australian address
        e["land"] = land
        # grading
        p10, p9 = comps.get(key + "|PSA 10"), comps.get(key + "|PSA 9")
        g10, g9 = sold_median(p10, today, 90, raw=False), sold_median(p9, today, 90, raw=False)
        if g10 or g9:
            e["grade"] = {"psa10": g10, "psa9": g9, "gem": EST_GEM_RATE, "gem_est": True}
        # meta, driver, lifecycle
        m = mi.get(num)
        if m:
            mm = dict(m)
            main = mm.pop("main", None)
            share = lead_share.get(main, (0, 0))[0] if main else 0
            mm["watch"] = bool(main and share > 0.15 and (wr.get(main) or 0) >= 0.53 and rarity != "L")
            e["meta"] = mm
        dv = driver(name, rarity, (m or {}).get("pct"), base_price.get(num), mkt)
        if dv:
            e["drv"] = dv
        lc = lifecycle(released.get(str(g)), today)
        if lc:
            e["life"] = lc
        files.setdefault(str(g), {})[key] = e
    # Japanese cards with their own sold prices
    for r in jp.get("cards") or []:
        jid, g, num = r[0], r[1], (r[2] or "").upper()
        c = comps.get("j:" + jid)
        if not c:
            continue
        e = {}
        lq = liquidity(c, today)
        if lq:
            lq["score"] = liquidity_score(lq)
            e["liq"] = lq
        sm = sold_median(c, today)
        if sm:
            e["sold"] = sm
            e["land"] = {"jp": round((sm * fx + JP_IMPORT_SHIPPING_AUD) * (1 + GST), 2)}
        m = mi.get(num)
        if m:
            e["meta"] = {k: v for k, v in m.items() if k != "main"}
        if e:
            files.setdefault("jp-" + re.sub(r"[^A-Za-z0-9_-]", "_", str(g)), {})["j:" + jid] = e
    head = {"updated": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M+00:00"), "fx": fx, "today": today,
            "consts": {"au_post": AU_POST_TRACKED_AUD, "jp_ship": JP_IMPORT_SHIPPING_AUD, "us_ship": US_IMPORT_SHIPPING_AUD,
                       "gst": GST, "gem": EST_GEM_RATE},
            "supply_rule": {"min_aud": SUPPLY_MIN_AUD, "top": DAILY_TOP, "days": ROTATE_DAYS},
            "meta_decks": len(meta.get("decks") or []), "meta_days": meta.get("window_days")}
    return head, files


DEAD_LISTINGS = 10          # "lots listed, nothing selling": this many matching listings and no sales in 30 days


def demand(files):
    """{key: [sales in 30 days or None, listings today or None, sales in 7 days, sales in 90 days]} for every card with
    either, plus the keys that are listed a lot but not selling (the app and top_pick.py skip those). One small file for
    the whole catalog. 12 Dec 2026: the 7- and 90-day counts were added on the end, so older readers still work."""
    out, dead = {}, []
    for items in files.values():
        for k, e in items.items():
            lq = e.get("liq") or {}
            n30 = lq.get("n30")
            n = (e.get("supply") or {}).get("n")
            if n30 is None and n is None:
                continue
            out[k] = [n30, n, lq.get("n7"), lq.get("n90")]
            if n is not None and n >= DEAD_LISTINGS and n30 == 0:
                dead.append(k)
    return {"items": out, "dead": sorted(dead)}


def write(head, files, out_dir=OUT_DIR):
    os.makedirs(out_dir, exist_ok=True)
    with open(os.path.join(os.path.dirname(out_dir), "card_demand.json"), "w", encoding="utf-8") as f:
        json.dump(dict(updated=head["updated"], **demand(files)), f, separators=(",", ":"))
    for g, items in files.items():
        with open(os.path.join(out_dir, f"{g}.json"), "w", encoding="utf-8") as f:
            json.dump(dict(head, items=items), f, ensure_ascii=False, separators=(",", ":"))
    keep = {f"{g}.json" for g in files}
    for f in os.listdir(out_dir):
        if f.endswith(".json") and f not in keep:
            os.remove(os.path.join(out_dir, f))


# ---------- --supply: today's eBay listings for the most valuable cards ----------
def supply_targets(cat, n, today=None, hist=None, requested=()):
    """The cards to look up today, at most n, most important first: cards a Pro member asked for that have never
    been looked up, the DAILY_TOP most valuable, this day's share of the rest worth SUPPLY_MIN_AUD+ (by product id,
    so each comes round every ROTATE_DAYS days), then requested cards on the same rotation."""
    today = today or date.today().toordinal()
    hist = hist or {}
    fx = float((cat.get("meta") or {}).get("fx") or 1.5)
    cards = [r for r in cat.get("cards") or [] if r[5] == "card" and r[2]]
    asked = {str(k) for k in requested}
    due = lambda r: int(r[0]) % ROTATE_DAYS == today % ROTATE_DAYS  # noqa: E731
    worth = sorted((r for r in cards if r[6] and r[6] * fx >= SUPPLY_MIN_AUD), key=lambda r: -r[6])
    new_asked = [r for r in cards if "t:" + str(r[0]) in asked and not hist.get("t:" + str(r[0]))][:REQUESTS_MAX]
    old_asked = [r for r in cards if "t:" + str(r[0]) in asked and hist.get("t:" + str(r[0])) and due(r)]
    out, seen = [], set()
    for r in new_asked + worth[:DAILY_TOP] + [r for r in worth[DAILY_TOP:] if due(r)] + old_asked:
        if r[0] not in seen:
            seen.add(r[0])
            out.append(r)
    return out[:n]


def requested_cards(now=None, log=print):
    """Card keys ('t:123') Pro members asked a listing check for in the last REQUEST_DAYS (signal_requests,
    market-app/supabase/2026-12-15b-signal-requests.sql). Empty without the Supabase secrets or the table."""
    if not os.environ.get("SUPABASE_URL") or not os.environ.get("SUPABASE_SERVICE_KEY"):
        return set()
    try:
        import push_alerts as pa
        since = datetime.fromtimestamp((now or time.time()) - REQUEST_DAYS * 86400, timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        rows = pa.sb("GET", "signal_requests?select=card&at=gte." + since + "&limit=2000") or []
        return {str(x.get("card")) for x in rows if re.fullmatch(r"t:\d+", str(x.get("card") or ""))}
    except Exception as e:  # noqa: BLE001  (a missing table or a network error must not stop the build)
        log(f"  requests: not read ({str(e)[:80]})")
        return set()


def search_cheapest(token, q):
    import ebay_watch as ew
    params = {"q": q[:100], "limit": "100", "sort": "price",
              "filter": "buyingOptions:{FIXED_PRICE},deliveryCountry:AU,priceCurrency:AUD"}
    req = urllib.request.Request(ew.SEARCH_URL + "?" + urllib.parse.urlencode(params), headers={
        "Authorization": f"Bearer {token}", "X-EBAY-C-MARKETPLACE-ID": ew.MARKETPLACE,
        "X-EBAY-C-ENDUSERCTX": "contextualLocation=" + urllib.parse.quote("country=AU", safe=""), "Accept": "application/json"})
    data = ew._call(req)
    return (data.get("itemSummaries") or []) if isinstance(data, dict) else []


def match_listing(item, num, want_tags):
    """(delivered A$, country) when an eBay listing is this exact card (raw, one card, same version), else None."""
    import deal_finder as df
    import ebay_value as ev
    x = ev.basics(item)
    if not x or df.card_numbers(x["title"]) != {num} or df.tags_of(x["title"]) != want_tags or x.get("post_guess"):
        return None
    lang, _ = ev.language(x["title"], x["country"])
    if lang != "en":
        return None
    return x["total"], x["country"]


def snapshot(cid, secret, n, here=HERE, log=print, requested=None, today=None):
    import deal_finder as df
    import ebay_value as ev
    import ebay_watch as ew
    cat = load(os.path.join(here, "market_catalog.json"), {})
    hist = load(os.path.join(here, "supply_history.json"), {}) or {}
    today = today or date.today().toordinal()
    now = time.time()
    calls = 0
    requested = requested_cards(now, log) if requested is None else requested
    targets = supply_targets(cat, n, today, hist, requested)
    log(f"supply: {len(targets)} cards today ({len(requested)} asked for by members)")
    for r in targets:
        num, name = r[2].upper(), r[3]
        want = df.tags_of(ev.versions(name))
        base = re.split(r" \(", name)[0]
        q = f"one piece {num} {base} {ev.versions(name)}".strip()
        try:
            found = search_cheapest(ew._get_token(cid, secret, now), q)
        except ew.EbayError as e:
            log(f"  {num}: {e}")
            if e.kind in ("auth", "key", "limit"):      # limit: the day's shared eBay searches are used up
                break
            continue
        calls += 1
        hits = [h for h in (match_listing(it, num, want) for it in found) if h]
        floor = min((t for t, _ in hits), default=None)
        au = min((t for t, c in hits if c == "AU"), default=None)
        rows = [x for x in hist.get("t:" + str(r[0]), []) if x[0] != today and today - x[0] <= SUPPLY_DAYS]
        rows.append([today, len(hits), floor, au, sum(1 for _, c in hits if c == "AU")])
        hist["t:" + str(r[0])] = rows
    with open(os.path.join(here, "supply_history.json"), "w", encoding="utf-8") as f:
        json.dump(hist, f, separators=(",", ":"))
    log(f"supply: {calls} eBay searches")
    return calls


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--supply", type=int, default=0)
    ap.add_argument("--dry", action="store_true")
    a = ap.parse_args(argv)
    if a.supply:
        cid, secret = os.environ.get("EBAY_CLIENT_ID"), os.environ.get("EBAY_CLIENT_SECRET")
        if cid and secret:
            snapshot(cid, secret, a.supply)
        else:
            print("No EBAY_CLIENT_ID / EBAY_CLIENT_SECRET: skipping today's listing counts")
    head, files = build()
    n = sum(len(v) for v in files.values())
    if a.dry:
        shown = 0
        for g, items in files.items():
            for k, e in items.items():
                if len(e) >= 4 and shown < 5:
                    print(k, json.dumps(e)[:400]); shown += 1
        print(f"{n} cards in {len(files)} files (dry run: nothing written)")
        return 0
    write(head, files)
    print(f"card_signals: {n} cards in {len(files)} files")
    return 0


if __name__ == "__main__":
    sys.exit(main())

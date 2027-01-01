"""OneMate fair market value engine (upgrade 6, 20 Dec 2026). Shared by market_intel.py (card pages), pick_tracker.py
(Top Pick follow-ups) and the tests. Pure maths: no network, no files, no clock (every function takes `asof`).

What goes in: completed eBay sales that ebay_comps.py already matched to ONE exact printing (number, language,
version words, listing fields, photo) and one grade. The engine never widens that match. It only narrows it:

  - a sale dated after `asof` is ignored (no look-ahead), a sale with no date is kept out of every dated window;
  - a sale whose grade isn't exactly the grade being valued is ignored (raw never meets a slab, PSA 9 never meets PSA 10);
  - the same eBay item appearing twice is one sale (dedupe);
  - an eBay item that is also filed under a DIFFERENT printing is "ambiguous": it goes to the printing whose photo
    matched when exactly one did, otherwise it is left out of both and counted, with a warning (resolve_shared);
  - an accepted best offer is a completed sale but its shown price is not a confirmed price: it counts for sales
    activity, never for the value.

Nothing is thrown away quietly: every exclusion is counted in the result, and unusual prices stay in the sample
(the median and quartiles resist them) and are flagged instead.

A value needs MIN_SALES confirmed, dated, priced sales in the window. Fewer: {"ok": False} and the app says
"Insufficient market data". There is no fallback, no blend with asking prices and no invented number.

Prices are whatever currency the sales are in (CompsAPI: US$, item price without postage). Converting to A$ is the
caller's job, with one rate for the whole calculation, and the rate is saved beside the result.

The confidence score is a heuristic, 0-100, built from named parts (see confidence()). It is NOT a probability and
has not been calibrated; backtest() below is how it gets checked against history.
"""
import datetime as dt
import math
import re
import statistics

ENGINE_VERSION = 2
MIN_SALES = 3                 # confirmed sales for a value
WINDOWS = (7, 30, 90)         # days
HALF_LIFE = 30.0              # days: weight of a sale in the recency-weighted estimate halves every 30 days
# One sale never sets the value (20 Dec 2026: three sales at US$825 / 950 / 1,825 gave an "estimate" of 1,825, because
# the dearest happened to be the newest and held over half the weight). So: under WEIGHT_FROM sales the estimate is
# the plain median; from there on an old sale counts at least MIN_WEIGHT of a new one, no single sale holds more than
# a third of the weight (it takes two sales agreeing to move the value), and the estimate stays inside the quartiles.
WEIGHT_FROM = 4               # backtest, 20 Dec: 24 of 37 checkpoints within 20% (plain median: 20 of 37). A small sample.
MIN_WEIGHT = 0.25
OUTLIER_Z = 3.5               # modified z-score (Iglewicz & Hoaglin) for "unusual price"
FENCE = 3.0                   # ...or beyond 3 x IQR outside the quartiles
INCONSISTENT = 0.5            # IQR / median at or over this: "unusually inconsistent"
SPIKE_UP, SPIKE_DOWN = 1.5, 0.6   # newest sale vs the median of the ones before it
STALE_DAYS = 45
BANDS = ((90, "very_high", "Very high"), (75, "high", "High"), (60, "moderate", "Moderate"), (40, "limited", "Limited"),
         (0, "insufficient", "Insufficient"))
ITEM_RX = re.compile(r"/itm/(?:[^/?#]*/)?(\d{9,})|^v1\|(\d{9,})\|")


def item_id(url):
    """eBay item number from a sale's link (or a Browse API id 'v1|123|0'), else None."""
    m = ITEM_RX.search(str(url or ""))
    return (m.group(1) or m.group(2)) if m else None


def day_of(v):
    """A date from 'YYYY-MM-DD...', a date/datetime or an ordinal int; None when it isn't one."""
    if isinstance(v, dt.datetime):
        return v.date()
    if isinstance(v, dt.date):
        return v
    if isinstance(v, int) and not isinstance(v, bool) and 600000 < v < 900000:
        return dt.date.fromordinal(v)
    try:
        return dt.date.fromisoformat(str(v or "")[:10])
    except ValueError:
        return None


def norm_grade(g):
    """'Raw' / 'PSA 10' / 'psa 10.0' / 'Beckett 9.5' -> 'RAW' / 'PSA 10' / 'PSA 10' / 'BGS 9.5'. Unknown text is kept
    (upper-cased) so two different unknowns never match each other by accident."""
    s = str(g or "").strip()
    if not s or s.lower() in ("raw", "ungraded"):
        return "RAW"
    m = re.match(r"\s*([A-Za-z]+)\s*(\d+(?:\.\d)?)", s)
    if not m:
        return s.upper()
    who = "BGS" if m.group(1).upper() == "BECKETT" else m.group(1).upper()
    n = float(m.group(2))
    return f"{who} {int(n) if n == int(n) else n}"


def norm_sale(s, src="compsapi"):
    """One sale row from ebay_comps (url, price, sold, offer, grade, ph) -> the engine's row, or None when it has no
    usable price. Fields: id, price, day (date or None), offer, grade, ph, src, region.
    region (1 Jan 2027): "US" or "INT" when the provider said whether the sale was on eBay's US site, "AU" when a
    lookup of eBay Australia alone returned it, else None. A place, never a price: nothing is valued from it yet."""
    if not isinstance(s, dict):
        return None
    p = s.get("price")
    if isinstance(p, dict):
        p = p.get("value")
    try:
        p = float(p)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(p) or p <= 0:
        return None
    return {"id": s.get("id") or item_id(s.get("url")), "price": round(p, 2), "day": day_of(s.get("day") or s.get("sold")),
            "offer": bool(s.get("offer")), "grade": norm_grade(s.get("grade")), "ph": bool(s.get("ph")),
            "src": s.get("src") or src, "region": region_of(s)}


REGIONS = ("US", "INT", "AU")


def region_of(s):
    r = s.get("region")
    if r in REGIONS:
        return r
    us = s.get("us")
    return None if us is None or isinstance(us, str) else ("US" if us else "INT")


def dedupe(sales):
    """(sales with one row per transaction, how many repeats were merged). Same eBay item = same sale, whichever
    provider reported it. Rows with no item number are the same sale when day, price and grade all agree. The first
    row wins; a later copy can only add its photo match."""
    seen, out, n = {}, [], 0
    for s in sales:
        k = ("id", s["id"]) if s.get("id") else ("row", s.get("day"), s["price"], s["grade"])
        if k in seen:
            n += 1
            if s.get("ph"):
                seen[k]["ph"] = True
            continue
        seen[k] = s = dict(s)
        out.append(s)
    return out, n


def resolve_shared(by_key):
    """by_key: {printing key: [sales]}. An eBay item filed under two printings can't be both. Returns
    ({key: [sales that stay]}, {key: number left out as ambiguous}). The item stays with the one printing whose photo
    matched; with no photo match, or more than one, it is left out of all of them. A card's own slab keys
    ('t:1|PSA 10') are the same printing as the card, so they don't clash with it."""
    owners = {}
    for key, sales in by_key.items():
        base = str(key).split("|")[0]
        for s in sales:
            if s.get("id"):
                owners.setdefault(s["id"], {}).setdefault(base, []).append(bool(s.get("ph")))
    keep, out = {}, {}
    for key, sales in by_key.items():
        base = str(key).split("|")[0]
        rows, n = [], 0
        for s in sales:
            who = owners.get(s.get("id")) or {}
            if len(who) > 1:
                matched = [b for b, phs in who.items() if any(phs)]
                if not (len(matched) == 1 and matched[0] == base):
                    n += 1
                    continue
            rows.append(s)
        keep[key], out[key] = rows, n
    return keep, out


def quantile(xs, q):
    """Linear-interpolated quantile of sorted xs (the usual 'type 7')."""
    if not xs:
        return None
    if len(xs) == 1:
        return xs[0]
    pos = (len(xs) - 1) * q
    lo = int(math.floor(pos))
    hi = min(lo + 1, len(xs) - 1)
    return xs[lo] + (xs[hi] - xs[lo]) * (pos - lo)


def weighted_median(pairs):
    """pairs: [(value, weight)]. The value where half the weight is on each side."""
    pairs = sorted((v, w) for v, w in pairs if w > 0)
    if not pairs:
        return None
    half, run = sum(w for _v, w in pairs) / 2.0, 0.0
    for i, (v, w) in enumerate(pairs):
        run += w
        if run > half:
            return v
        if run == half:
            return (v + pairs[i + 1][0]) / 2.0 if i + 1 < len(pairs) else v
    return pairs[-1][0]


def mad(xs, mid=None):
    mid = statistics.median(xs) if mid is None else mid
    return statistics.median(abs(x - mid) for x in xs)


def split(sales, asof, grade="Raw"):
    """Sort a printing's sales into what can be used as of `asof`. Returns a dict:
    priced (confirmed, dated, this grade, on or before asof), offers (accepted offers, same filters),
    and counts: future, undated, other_grade, dupes."""
    asof = day_of(asof)
    want = norm_grade(grade)
    rows, dupes = dedupe([s for s in sales if s])
    out = {"priced": [], "offers": [], "future": 0, "undated": 0, "other_grade": 0, "dupes": dupes}
    for s in rows:
        if s["grade"] != want:
            out["other_grade"] += 1
        elif s["day"] is None:
            out["undated"] += 1
        elif s["day"] > asof:
            out["future"] += 1
        else:
            out["offers" if s["offer"] else "priced"].append(s)
    out["priced"].sort(key=lambda s: (s["day"], s["price"]), reverse=True)
    out["offers"].sort(key=lambda s: (s["day"], s["price"]), reverse=True)
    return out


def in_window(rows, asof, days, start=0):
    """Rows sold from `start` days before asof back to `days` days before it (asof itself is day 0)."""
    asof = day_of(asof)
    return [s for s in rows if start <= (asof - s["day"]).days < days]


def outliers(rows):
    """Rows whose price is far from the rest (never removed, only reported): [(row, 'high' | 'low')]."""
    if len(rows) < 4:
        return []
    xs = sorted(s["price"] for s in rows)
    mid, q1, q3 = statistics.median(xs), quantile(xs, 0.25), quantile(xs, 0.75)
    spread, iqr = mad(xs, mid), q3 - q1
    out = []
    for s in rows:
        z = 0.6745 * (s["price"] - mid) / spread if spread > 0 else 0.0
        far = iqr > 0 and (s["price"] > q3 + FENCE * iqr or s["price"] < q1 - FENCE * iqr)
        flat = spread == 0 and iqr == 0 and mid > 0 and (s["price"] >= mid * 2 or s["price"] <= mid / 2)
        if abs(z) > OUTLIER_Z or far or flat:
            out.append((s, "high" if s["price"] > mid else "low"))
    return out


def recency_estimate(rows, asof, mid, q1, q3):
    """The recency-weighted value of confirmed sales: see WEIGHT_FROM above for why one sale can never set it."""
    if len(rows) < WEIGHT_FROM:
        return mid
    w = [max(MIN_WEIGHT, 0.5 ** ((asof - s["day"]).days / HALF_LIFE)) for s in rows]
    for _ in range(len(w)):                      # no sale over a third of the total: cap at half of the others' weight
        tot, changed = sum(w), False
        for i, x in enumerate(w):
            cap = (tot - x) / 2.0
            if x > cap + 1e-12:
                w[i], changed = cap, True
                tot = sum(w)
        if not changed:
            break
    est = weighted_median([(s["price"], x) for s, x in zip(rows, w)])
    return min(max(est, q1), q3)


def window_stats(rows, asof):
    """Robust statistics of confirmed sales (all inside one window), or None under MIN_SALES."""
    if len(rows) < MIN_SALES:
        return None
    asof = day_of(asof)
    xs = sorted(s["price"] for s in rows)
    mid = statistics.median(xs)
    q1, q3 = quantile(xs, 0.25), quantile(xs, 0.75)
    est = recency_estimate(rows, asof, mid, q1, q3)
    full = len(xs) >= 4                      # with 3 sales the quartiles are just the 3 prices: show the observed range
    return {"n": len(xs), "median": round(mid, 2), "estimate": round(est, 2),
            "low": round(q1 if full else xs[0], 2), "high": round(q3 if full else xs[-1], 2),
            "range_kind": "quartiles" if full else "observed",
            "q1": round(q1, 2), "q3": round(q3, 2), "iqr": round(q3 - q1, 2),
            "dispersion": round((q3 - q1) / mid, 3) if mid else None,
            "mad": round(mad(xs, mid), 2), "min": xs[0], "max": xs[-1]}


def valuation(sales, asof, grade="Raw", ambiguous=0):
    """Everything known about one printing's value as of `asof`.
    {"ok": bool, "windows": {"7": stats|None, "30": ..., "90": ...}, "value": the 90-day stats or None,
     "counts": {...}, "last": date of the newest confirmed sale, "age": days since it, "priced": rows used (90 days)}"""
    asof = day_of(asof)
    parts = split(sales, asof, grade)
    priced, offers = parts["priced"], parts["offers"]
    wins = {str(d): window_stats(in_window(priced, asof, d), asof) for d in WINDOWS}
    used = in_window(priced, asof, 90)
    done = sorted(priced + offers, key=lambda s: s["day"], reverse=True)
    last = priced[0]["day"] if priced else None
    return {"ok": wins["90"] is not None, "value": wins["90"], "windows": wins, "asof": asof.isoformat(),
            "counts": {"confirmed": {str(d): len(in_window(priced, asof, d)) for d in WINDOWS},
                       "completed": {str(d): len(in_window(done, asof, d)) for d in WINDOWS},
                       "confirmed_all": len(priced), "offers": len(in_window(offers, asof, 90)), "undated": parts["undated"],
                       "future": parts["future"], "other_grade": parts["other_grade"], "dupes": parts["dupes"],
                       "ambiguous": int(ambiguous), "photo": sum(1 for s in used if s["ph"])},
            "last": last.isoformat() if last else None, "age": (asof - last).days if last else None,
            "last_any": done[0]["day"].isoformat() if done else None,
            "priced": used, "completed": done, "all_priced": priced}


def band(score):
    for floor, code, label in BANDS:
        if score >= floor:
            return code, label
    return "insufficient", "Insufficient"


def confidence(val, versions=1, lookup_age=None):
    """A transparent 0-100 rating of how well the data supports the value, with the reasons. Heuristic, uncalibrated.
    versions: how many printings share this card number (photo evidence matters when there's more than one).
    lookup_age: days since eBay was last searched for this card (None = unknown).

    Parts (max): sales count 30, recency 20, price consistency 20, exact printing 15, condition 5, source 10.
    Caps, applied after adding up, because a good-looking sample of the wrong card is worth nothing:
      - no value (under MIN_SALES)                      -> at most 39 (Insufficient)
      - a third or more of the candidate sales ambiguous -> at most 39
      - any ambiguous sale                              -> at most 59 (Limited)
      - several printings and no sale photo-matched      -> at most 74 (Moderate)
    """
    c, v = val["counts"], val["value"]
    n = c["confirmed"]["90"]
    why = []

    pts = min(30, round(30 * (1 - math.exp(-n / 7.0)))) if n else 0
    why.append(["sales", pts, 30, f"{n} confirmed sale{'s' if n != 1 else ''} in 90 days"])

    age = val["age"]
    pts = 0 if age is None else 20 if age <= 7 else 16 if age <= 14 else 12 if age <= 30 else 6 if age <= 60 else 2 if age <= 90 else 0
    why.append(["recency", pts, 20, "no confirmed sale" if age is None else f"last confirmed sale {age} day{'s' if age != 1 else ''} ago"])

    if v:
        d = v["dispersion"] if v["range_kind"] == "quartiles" else ((v["max"] - v["min"]) / v["median"] / 2 if v["median"] else None)
        pts = 0 if d is None else 20 if d <= 0.10 else 15 if d <= 0.20 else 10 if d <= 0.35 else 5 if d < INCONSISTENT else 0
        why.append(["consistency", pts, 20, f"middle half of prices spans {round((d or 0) * 100)}% of the median"])
    else:
        why.append(["consistency", 0, 20, "too few sales to measure"])

    share = c["photo"] / n if n else 0.0
    pts = round(7 + 8 * share) if n else 0
    if c["ambiguous"]:
        pts = max(0, pts - 5)
    txt = (f"{c['photo']} of {n} sales photo-matched to this printing" if n else "no sales to match")
    if c["ambiguous"]:
        txt += f"; {c['ambiguous']} excluded for uncertain printing"
    why.append(["printing", pts, 15, txt])

    slab = bool(val["priced"]) and val["priced"][0]["grade"] != "RAW"
    pts = (5 if slab else 2) if n else 0
    why.append(["condition", pts, 5, "exact grade on every sale" if slab else "ungraded: sellers' condition isn't verified"])

    pts = 0
    if n:
        pts = 6 + (2 if all(s["id"] for s in val["priced"]) else 0) + (2 if not c["undated"] else 0)
        if lookup_age is not None and lookup_age > STALE_DAYS:
            pts = max(0, pts - 4)
    src = "eBay completed sales via CompsAPI (one source)"
    if lookup_age is not None:
        src += f", searched {int(lookup_age)} day{'s' if int(lookup_age) != 1 else ''} ago"
    why.append(["source", pts, 10, src])

    score = sum(w[1] for w in why)
    cap = None
    total = n + c["ambiguous"]
    if not val["ok"]:
        cap = ("no_value", 39, f"fewer than {MIN_SALES} confirmed sales")
    elif c["ambiguous"] and c["ambiguous"] * 3 >= total:
        cap = ("printing_uncertain", 39, "a third or more of this card's sales also matched another printing")
    elif c["ambiguous"]:
        cap = ("printing_mixed", 59, "some sales also matched another printing")
    elif versions > 1 and not c["photo"]:
        cap = ("no_photo", 74, "this number has several printings and no sale was photo-matched")
    if cap and score > cap[1]:
        score = cap[1]
    code, label = band(score)
    return {"score": int(score), "band": code, "label": label, "why": why, "cap": list(cap) if cap else None,
            "calibrated": False}


LIQ = (("very_active", "Very active"), ("active", "Active"), ("moderate", "Moderate"), ("slow", "Slow"),
       ("rare", "Rarely traded"), ("none", "Insufficient data"))


def liquidity(val, reported_90=None, lookup_age=None, listings=None):
    """How often this printing sells, from completed sales (accepted offers count: a sale happened).
    reported_90: the provider's own 90-day count for the card. When it is larger than the rows held, only the newest
    sales are known in detail, so the 30-day figure is a minimum ("at_least") and the label is as well.
    Never an estimated time to sell: that needs listing-to-sale durations, which nobody gives us."""
    asof = day_of(val["asof"])
    done = val["completed"]
    c = val["counts"]["completed"]
    held90 = c["90"]
    n90 = max(held90, int(reported_90 or 0))
    partial = n90 > held90
    days = sorted({s["day"] for s in in_window(done, asof, 90)})
    gaps = [(b - a).days for a, b in zip(days, days[1:])]
    since = (asof - done[0]["day"]).days if done else None
    n30 = c["30"]
    known = lookup_age is not None and lookup_age <= STALE_DAYS
    if not done and not known:
        code = "none"                     # never searched, or searched long ago: no sales seen is not "doesn't sell"
    elif n30 >= 15:
        code = "very_active"
    elif n30 >= 8:
        code = "active"
    elif n30 >= 4:
        code = "moderate"
    elif n30 >= 1 or n90 >= 2:
        code = "slow"
    elif known or n90 == 1:
        code = "rare"
    else:
        code = "none"
    return {"n30": n30, "n90": n90, "held90": held90, "partial": partial, "at_least": partial and code not in ("very_active", "none"),
            "gap": statistics.median(gaps) if len(gaps) >= 2 else None, "since": since,
            "code": code, "label": dict(LIQ)[code], "listings": listings,
            "basis": "historical sales frequency (not a time-to-sell estimate)"}


def _change(points, asof, days, need):
    """% change of the median between the last `days` days and the `days` before them; None unless each side has
    `need` observations. points: [(date, price)]."""
    asof = day_of(asof)
    new = [p for d, p in points if 0 <= (asof - d).days < days]
    old = [p for d, p in points if days <= (asof - d).days < 2 * days]
    if len(new) < need or len(old) < need:
        return None
    a, b = statistics.median(old), statistics.median(new)
    return {"pct": round((b - a) / a * 100, 1), "n_new": len(new), "n_old": len(old), "from": round(a, 2), "to": round(b, 2)} if a > 0 else None


def momentum(val, day_medians=None):
    """Price movement and volatility. Compares like with like: the same number of days each side, each side needing
    3+ observations (5+ for 90 days), so a single expensive sale can't make a trend. Missing history stays missing.
    day_medians: [(date, that day's median)] for every sale in the provider's 90 days, used only when the detailed
    rows don't reach back far enough (then basis = 'daily medians')."""
    asof = day_of(val["asof"])
    rows = [(s["day"], s["price"]) for s in val["all_priced"]]
    more = [(day_of(d), float(p)) for d, p in (day_medians or []) if day_of(d) and day_of(d) <= asof]
    basis = "sales"
    if more and len({d for d, _ in more}) > len({d for d, _ in rows}):
        rows, basis = more, "daily medians"
    ch = {"7": _change(rows, asof, 7, 3), "30": _change(rows, asof, 30, 3), "90": _change(rows, asof, 90, 5)}
    recent = [p for d, p in rows if (asof - d).days < 90]
    vol = None
    if len(recent) >= 5:
        mid = statistics.median(recent)
        vol = round(1.4826 * mad(recent, mid) / mid, 3) if mid else None
    disp = (val["value"] or {}).get("dispersion")
    done = val["completed"]
    a30, b30 = len(in_window(done, asof, 30)), len(in_window(done, asof, 60, 30))
    main = ch["30"] or ch["7"]
    if val["value"] and val["value"]["n"] >= 5 and disp is not None and disp >= INCONSISTENT:
        code = "volatile"
    elif not main:
        code = "none"
    elif main["pct"] >= 10:
        code = "rising"
    elif main["pct"] <= -10:
        code = "falling"
    else:
        code = "stable"
    hi = max(rows, key=lambda r: r[1]) if rows else None
    lo = min(rows, key=lambda r: r[1]) if rows else None
    return {"change": ch, "code": code, "basis": basis,
            "label": {"volatile": "Highly volatile", "rising": "Rising", "falling": "Falling", "stable": "Stable", "none": "Insufficient data"}[code],
            "volatility": vol, "high": [hi[1], hi[0].isoformat()] if hi else None, "low": [lo[1], lo[0].isoformat()] if lo else None,
            "history_days": (asof - min(d for d, _ in rows)).days if rows else 0,
            "activity": {"last30": a30, "prev30": b30}}


def warnings(val, mom=None, ask_low=None):
    """Plain warnings about data that could mislead: [[code, text]]. Statements about the data, never about a seller."""
    out = []
    c, v = val["counts"], val["value"]
    n = c["confirmed"]["90"]
    if c["ambiguous"]:
        k = c["ambiguous"]
        out.append(["printing", f"{k} sale{'s' if k != 1 else ''} left out because the exact printing could not be confirmed."])
    if not val["ok"]:
        return out
    if n < 5:
        words = {3: "three", 4: "four"}.get(n, str(n))
        out.append(["few", f"Only {words} verified sales support this valuation."])
    if v["dispersion"] is not None and v["dispersion"] >= INCONSISTENT and v["range_kind"] == "quartiles":
        out.append(["inconsistent", "Recent prices are unusually inconsistent."])
    odd = outliers(val["priced"])
    if any(k == "high" for _s, k in odd):
        out.append(["outlier_high", "An unusually expensive sale may be affecting the market estimate."])
    if any(k == "low" for _s, k in odd):
        out.append(["outlier_low", "An unusually cheap sale may be affecting the market estimate."])
    rows = val["priced"]
    if len(rows) >= 4:
        before = statistics.median(s["price"] for s in rows[1:])
        if before > 0 and rows[0]["price"] >= before * SPIKE_UP:
            out.append(["spike", "The latest sale is well above the sales before it. One sale is not a trend."])
        elif before > 0 and rows[0]["price"] <= before * SPIKE_DOWN:
            out.append(["dip", "The latest sale is well below the sales before it. One sale is not a trend."])
    m30 = ((mom or {}).get("change") or {}).get("30")
    if m30 and abs(m30["pct"]) >= 25 and m30["n_new"] < 5:
        out.append(["thin_move", f"A {abs(m30['pct']):.0f}% move over 30 days rests on only {m30['n_new']} recent sales."])
    if val["age"] is not None and val["age"] > STALE_DAYS:
        out.append(["stale", f"The last confirmed sale was {val['age']} days ago, so today's value may differ."])
    if ask_low and v["median"]:
        gap = (ask_low - v["median"]) / v["median"] * 100
        if gap >= 30:
            out.append(["ask_high", f"The cheapest listing is {gap:.0f}% above what it has been selling for."])
        elif gap <= -30:
            out.append(["ask_low", f"The cheapest listing is {abs(gap):.0f}% below recent sales. Check it is the same printing and condition."])
    if c["dupes"]:
        out.append(["dupes", f"{c['dupes']} repeated record{'s' if c['dupes'] != 1 else ''} of the same sale {'were' if c['dupes'] != 1 else 'was'} counted once."])
    if c["offers"]:
        out.append(["offers", f"{c['offers']} accepted best offer{'s' if c['offers'] != 1 else ''} not used for the value: the price paid isn't shown."])
    return out


def scenarios(val):
    """Resale price scenarios from the observed sales: conservative = lower quartile, typical = median,
    optimistic = upper quartile (with exactly 3 sales: lowest, median, highest). None without a value."""
    v = val["value"]
    if not v:
        return None
    return {"conservative": v["low"], "typical": v["median"], "optimistic": v["high"], "basis": v["range_kind"], "n": v["n"]}


def backtest(sales, grade="Raw", horizon=30, min_future=MIN_SALES, step=7, known_through=None):
    """Walk through a printing's history: at each date, value it from sales up to then, and compare with the median
    of the sales in the following `horizon` days. Returns [{"asof", "estimate", "median", "future", "n_future",
    "error" (estimate vs future, %), "score"}]. The value at each date never sees a later sale."""
    rows = split(sales, dt.date.max, grade)["priced"]
    if not rows:
        return []
    first, last = min(s["day"] for s in rows), max(s["day"] for s in rows)
    out, day = [], first + dt.timedelta(days=step)
    while day < last:
        # In first-seen mode, require a complete horizon and dated evidence
        # available by each cutoff. Never treat unknown provenance as timely.
        end = day + dt.timedelta(days=horizon)
        if known_through is not None and end > day_of(known_through):
            break
        history = sales if known_through is None else [
            s for s in rows if (day_of(s.get("seen")) or dt.date.max) <= day]
        val = valuation(history, day, grade)
        nxt = [s["price"] for s in rows if day < s["day"] <= end and
               (known_through is None or (day_of(s.get("seen")) or dt.date.max) <= end)]
        if val["ok"] and len(nxt) >= min_future:
            fut = statistics.median(nxt)
            out.append({"asof": day.isoformat(), "estimate": val["value"]["estimate"], "median": val["value"]["median"],
                        "future": round(fut, 2), "n_future": len(nxt), "n": val["value"]["n"],
                        "error": round((val["value"]["estimate"] - fut) / fut * 100, 1),
                        "error_median": round((val["value"]["median"] - fut) / fut * 100, 1),
                        "score": confidence(val)["score"]})
        day += dt.timedelta(days=step)
    return out

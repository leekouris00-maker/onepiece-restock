"""The OneMate price (1 Jan 2027): one figure per exact printing, built from every source OneMate holds, each weighted by
how well it has predicted what that kind of card went on to sell for.

    python onemate_price.py              fit on the history, write onemate_price/<set>.json and onemate_price_model.json
    python onemate_price.py --backtest   print the walk-forward test (writes nothing)
    python onemate_price.py --dry        fit and build, print a summary, write nothing

What it is a price OF: what a raw copy of that exact printing sells for on eBay now (US$ item price, no postage), the
same thing the card page's "Selling for now on eBay" shows. Every source is judged against that and against nothing
else.

Sources (all US$ after conversion):
  sold   the printing's own confirmed eBay sales (market_ledger/, through market_intel's printing-safety rules; accepted
         offers, slabs and anything on hold are out). The figure is sold_now.py's: the middle of the last five sale
         days, or the middle of all of them when there are fewer than three.
  tcg    TCGplayer's market price (US), English cards. History: price_history/.
  cm     Cardmarket's 30-day average (Europe), converted from EUR. History: source_log/cardmarket-en/ and -jp/.

How they are combined. Two things are measured from history, per source:
  level    A guide is another market (TCGplayer is US sellers with their own postage rules, Cardmarket is Europe), so
           its figure sits at a different level from eBay's item price, and how different depends on the card's price.
           The level is read off cards that have both on the same day: the guide beside the card's own fresh sales
           (3+ sale days, the newest within two weeks). It is a curve over price, not one number. A guide is moved to
           eBay's level before it is used; a card's own sales never are, and below the cheapest card the curve has seen
           a guide is used as it is.
  scatter  How far the source, once at eBay's level, has landed from the sales of the following two weeks, by kind of
           card (how many sale days and how fresh for `sold`; the price band for a guide).
The OneMate price is the average of the levelled figures in log space, each weighted by 1 / scatter squared, so a source
that has tracked the market well counts for more and nobody chooses the weights by hand. It says what the card sells
for now. It does not forecast: prices fell through October to December 2026, and a figure built to chase that fall
would be wrong the week the market turned.

What it will not do:
  - No figure ever comes from another printing. Every source is tied to the exact printing before it gets here, and a
    printing whose sources disagree by more than DISAGREE is not given a blended price (its own sales stand alone when
    there are at least three sale days; otherwise there is no OneMate price and the page keeps what it shows today).
  - A price with none of the printing's own sales in it is an estimate and is marked as one ("basis": "estimate"). It
    must stay out of sold prices, Top Pick evidence and deal maths.
  - A guide under BULK (US$) is never moved to eBay's level: a 20 cent common does sell for a dollar there, but that
    is the envelope and the seller's time, not the card. Under BULK the guides are averaged as they are.
  - A source is used only when the history has MIN_ROWS checkpoints for it and, for a logged source, when
    source_log.py says it is ready (collected for WAIT_DAYS). Until then it is measured and reported, not used.

The confidence shown is measured, not assumed: price_confidence.py, from how far apart the card's own sales are, on how
many days it sold and how old the newest is, checked against what past prices like it missed by. That file also decides
when there is no price at all: sales too far apart to be one thing, or contradicted by every guide. A price whose own
sales fall on fewer than three days is rated "insufficient", and with no guide beside them those sales are shown as they
are, without a price.

Beside the price (2 Jan 2027), all from the same confirmed sales, all left out when there is too little to go on:
  where     the middle of its Australian sales and of its overseas ones, 90 days, 3+ each. A sale counts as Australian only
            when eBay Australia's own results listed it (au_sales.py), and as overseas only when eBay said it was sold on the
            US site or a lookup of eBay Australia came after it and didn't have it. Neither figure changes the price.
  change    over 7, 30 and 90 days: the same method, the same sources, on what was known then (change()).
  log       onemate_price_log/<YYYY-MM>.json keeps what was published each day, so later the change can be read off the record.

Pure Python, no network. market_config.json › onemate_price overrides the constants below.
"""
import argparse
import bisect
import collections
import datetime as dt
import glob
import hashlib
import json
import math
import os
import re
import statistics
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import price_confidence as pc  # noqa: E402
import source_log  # noqa: E402

VERSION = 2                # 2 (2 Jan 2027): "cf", "r", "ev", "au", "os", "ch", and entries with no price that say why. "c" is kept for older apps
OUT_DIR, MODEL_FILE = "onemate_price", "onemate_price_model.json"
LOG_DIR = "onemate_price_log"
ALL_FILE = "onemate_prices.json"     # 3 Jan 2027: every English card's price in one small file, for lists and totals (src/shown.js)
CHANGES = (7, 30, 90)      # days
WHERE_MIN = 3              # sales a place needs for a middle of its own
THIN_MOVE = (25.0, 5)      # a change this big (%) on fewer sales than this is marked as unreliable

DEFAULTS = {
    "horizon_days": 14,        # a checkpoint's outcome: the sales of the next this many days
    "min_future_sales": 2,     # ... and at least this many of them
    "sales_window_days": 90,   # own sales older than this are not used
    "step_days": 7,            # checkpoints are a week apart
    "min_rows": 40,            # checkpoints a source needs in a group before the group's numbers are used
    "level_min_days": 3,       # a card shows a guide's level when it has this many sale days ...
    "level_max_age": 14,       # ... the newest at most this old
    "knot_rows": 80,           # level curve: about this many cards per point, at most `knots` points
    "knots": 10,
    "min_train": 300,          # checkpoints the walk-forward test needs before it starts scoring
    "bands": [2, 10, 50, 200],  # US$ guide price bands
    # Which sources may be in the price, per language (1 Jan 2027). Taking one out here switches it off everywhere;
    # it is still measured, and the model file says what the price would be like without each guide ("without").
    "sources": {"en": ["sold", "tcg", "cm"], "ja": ["sold", "cm"]},
    # Accepted Best Offers counted in a card's own sales figure, at the price the lookup service gives for them
    # (1 Jan 2027: ten of ten checked were the real accepted price). Only beside firm sales: a card with offers and no
    # firm sale in the window has no sales figure. What a figure is scored against is always firm sales alone.
    # Off here; market_config.json switches it on. Top Pick evidence and Market intelligence never count offers.
    "count_offers": False,
    # When a source goes quiet (2 Jan 2027). Off here and in market_config.json until Lee says so. Backtest (2,093 checkpoints,
    # omp_outage_test.py): with TCGplayer gone, the price moved 8.5% in a week for no market reason (4.1% is usual);
    # carried over like for like it moves 5.0%, and lands as close to the next sales (14.0% off against 14.3%).
    "outage_guard": False,
    "guide_max_age": 7,        # days: a guide whose own last reading is older than this isn't used at all (a TCGplayer
                               # figure used 14 days late missed by 24% instead of 19%)
    "guide_card_max_age": 14,  # ... nor is its figure for a card it stopped pricing this long ago
    "bridge_days": 14,         # the step a missing source would leave is let out over this many days
    "bridge_max_gap": 3,       # ... and only from a price built at most this many days before
    "bulk": 2.0,               # US$: under this a guide is not corrected towards eBay
    "disagree": 2.5,           # corrected sources further apart than this (dearest / cheapest) are not blended
    "scatter_floor": 0.06,     # no source is treated as tighter than this (log units, about 6%)
    "display_min_days": 3,     # today's card page: own sales lead from this many sale days ...
    "display_max_age": 30,     # ... when the newest is at most this old ...
    "display_max_ratio": 4.0,  # ... and not this far from TCGplayer
}
SOURCES = ("sold", "tcg", "cm")
CM_LOGS = {"en": "cardmarket-en", "ja": "cardmarket-jp"}      # source_log.py's names
LABEL = {"sold": "eBay sold", "tcg": "TCGplayer", "cm": "Cardmarket"}
LANGS = {"t": "en", "j": "ja"}


def config(here=HERE):
    cfg = dict(DEFAULTS)
    try:
        with open(os.path.join(here, "market_config.json"), encoding="utf-8") as f:
            cfg.update((json.load(f).get("onemate_price") or {}))
    except (OSError, ValueError):
        pass
    return cfg


def _load(path, default=None):
    try:
        with open(path, encoding="utf-8-sig") as f:
            return json.load(f)
    except (OSError, ValueError):
        return default


def lang_of(key):
    return LANGS.get(str(key)[:1])


# ---------------------------------------------------------------------------------------------------------- the sources
def day_medians(sales, lo, hi):
    """[(day, that day's median price)] for sales with lo < day <= hi, oldest first. sales: [(day ordinal, price)]."""
    by = collections.defaultdict(list)
    for d, p in sales:
        if lo < d <= hi:
            by[d].append(p)
    return [(d, statistics.median(v)) for d, v in sorted(by.items())]


def sold_view(sales, asof, cfg):
    """The printing's own sales as of `asof`: {"v": price, "days": sale days, "age": days since the newest} or None.
    The same rule as sold_now.py: the middle of the last five sale days; under three, the middle of all of them."""
    dm = day_medians(sales, asof - cfg["sales_window_days"], asof)
    if not dm:
        return None
    p = [x[1] for x in dm]
    v = statistics.median(p[-5:]) if len(p) >= 3 else statistics.median(p)
    used = [q for d, q in sales if asof - cfg["sales_window_days"] < d <= asof]
    return {"v": round(v, 2), "days": len(p), "age": asof - dm[-1][0], "n": len(used), "spread": pc.spread(used)}


def outcome(sales, asof, cfg):
    """What the card went on to sell for after `asof`: the middle of the sale days in the horizon, or None."""
    lo, hi = asof, asof + cfg["horizon_days"]
    if sum(1 for d, _p in sales if lo < d <= hi) < cfg["min_future_sales"]:
        return None
    return statistics.median([x[1] for x in day_medians(sales, lo, hi)])


def at(history, day):
    """The last value on or before `day` in [[day, value], ...] sorted by day, or None."""
    if not history:
        return None
    i = bisect.bisect_right(history, [day, float("inf")]) - 1
    return history[i][1] if i >= 0 else None


def band(v, cfg):
    return str(bisect.bisect_right(cfg["bands"], v))


def sold_group(view):
    d, a = view["days"], view["age"]
    return ("1" if d == 1 else "2" if d == 2 else "3-4" if d < 5 else "5+") + "|" + ("fresh" if a <= 30 else "old")


def group(src, comp, cfg):
    return sold_group(comp) if src == "sold" else band(comp["v"], cfg)


def fallbacks(src, g):
    """A group's own numbers, then wider ones: sold "3-4|old" -> "3-4|*" -> "*"; a guide band -> "*"."""
    if src == "sold":
        return [g, g.split("|")[0] + "|*", "*"]
    return [g, "*"]


# ------------------------------------------------------------------------------------------------------------- the model
def _mad_scatter(logs, mid):
    return 1.4826 * statistics.median([abs(x - mid) for x in logs])


def level_curve(pairs, cfg):
    """pairs: [(guide US$, own fresh sales US$)] -> [[ln guide, ln (sales / guide), n], ...] lowest price first: the
    middle of each equal-sized run of cards, led by the cheapest card seen (at the first run's level), so the curve
    covers exactly the prices it has evidence for. None with too few cards."""
    pairs = sorted((g, s) for g, s in pairs if g and s and g > 0 and s > 0)
    if len(pairs) < cfg["min_rows"]:
        return None
    k = max(1, min(cfg["knots"], len(pairs) // cfg["knot_rows"]))
    curve = []
    for i in range(k):
        chunk = pairs[i * len(pairs) // k:(i + 1) * len(pairs) // k]
        curve.append([round(statistics.median(math.log(g) for g, _s in chunk), 4),
                      round(statistics.median(math.log(s / g) for g, s in chunk), 4), len(chunk)])
    return [[round(math.log(pairs[0][0]), 4), curve[0][1], 0]] + curve


def level(curve, v, cfg):
    """What to multiply a guide's figure by to bring it to eBay's level. 1.0 for bulk, with no curve, and below the
    cheapest point the curve has seen; beyond the dearest point, that point's value."""
    if not curve or v < cfg["bulk"]:
        return 1.0
    x = math.log(v)
    if x < curve[0][0]:
        return 1.0
    if x >= curve[-1][0]:
        return math.exp(curve[-1][1])
    for (x0, y0, _a), (x1, y1, _b) in zip(curve, curve[1:]):
        if x0 <= x <= x1:
            t = (x - x0) / (x1 - x0) if x1 > x0 else 0.0
            return math.exp(y0 + t * (y1 - y0))
    return 1.0


def fit(levels, rows, cfg):
    """levels: same-day rows ({"lang", "sold": {"v"}, "tcg"/"cm": {"v"}}) from cards with fresh sales of their own.
    rows: checkpoints (the same plus "actual": what the card went on to sell for).
    Returns {lang: {source: {"curve": [...] (guides only), "groups": {group: [scatter, n]}}}}. A group with too few
    checkpoints is left out and a wider one stands in (fallbacks)."""
    model = {}
    pairs = collections.defaultdict(list)
    for r in levels:
        for src in SOURCES[1:]:
            if r.get(src) and r.get("sold"):
                pairs[(r["lang"], src)].append((r[src]["v"], r["sold"]["v"]))
    for (lang, src), p in pairs.items():
        curve = level_curve(p, cfg)
        if curve:
            model.setdefault(lang, {}).setdefault(src, {"groups": {}})["curve"] = curve
    acc = collections.defaultdict(list)
    for r in rows:
        for src in SOURCES:
            c = r.get(src)
            if not c or not c.get("v") or c["v"] <= 0:
                continue
            if src == "sold":
                v = c["v"]
            else:
                m = (model.get(r["lang"]) or {}).get(src)
                if not m or "curve" not in m:
                    continue
                v = c["v"] * level(m["curve"], c["v"], cfg)
            x = math.log(r["actual"] / v)
            for key in set(fallbacks(src, group(src, c, cfg))):
                acc[(r["lang"], src, key)].append(x)
    for (lang, src, g), logs in acc.items():
        if len(logs) < cfg["min_rows"]:
            continue
        # spread around its own middle: a market that moved between the reading and the sales moved every source alike
        mid = statistics.median(logs)
        model.setdefault(lang, {}).setdefault(src, {"groups": {}})["groups"][g] = [
            round(max(cfg["scatter_floor"], _mad_scatter(logs, mid)), 4), len(logs)]
    return model


def lookup(model, lang, src, comp, cfg):
    """(level multiplier, scatter) for a source's figure, or None when the history can't vouch for it."""
    m = (model.get(lang) or {}).get(src)
    if not m:
        return None
    if src != "sold" and "curve" not in m:
        return None
    for g in fallbacks(src, group(src, comp, cfg)):
        if g in m["groups"]:
            return (1.0 if src == "sold" else level(m["curve"], comp["v"], cfg)), m["groups"][g][0]
    return None


def predict(comps, lang, model, cfg, allowed=SOURCES):
    """comps: {"sold": {"v", "days", "age"}, "tcg": {"v"}, "cm": {"v"}} (any missing). Returns None or
    {"p": price, "s": how tight the blend says it is (log units), "basis": "sales" | "estimate", "parts":
    [[source, its own figure, its figure at eBay's level, share of the weight]], "flags": [...]}."""
    parts, flags = [], []
    for src in SOURCES:
        c = comps.get(src)
        if src not in allowed or not c or not c.get("v") or c["v"] <= 0:
            continue
        m = lookup(model, lang, src, c, cfg)
        if not m:
            continue
        parts.append([src, c["v"], c["v"] * m[0], 1.0 / (m[1] * m[1])])
    if not parts:
        return None
    sold = comps.get("sold") if any(p[0] == "sold" for p in parts) else None
    vals = [p[2] for p in parts]
    far = len(parts) > 1 and max(vals) / min(vals) > cfg["disagree"]
    # 2 Jan 2027: a card's own sales used to stand alone against every guide from three sale days up, however far apart
    # they were. Those prices missed by 66% (six cards, 16 checkpoints). Now the sales have to agree with each other.
    no = pc.agree(sold, guides_far=far) if sold else ("sources_disagree" if far else None)
    if sold and len(parts) == 1 and sold["days"] < pc.MIN_DAYS:
        no = no or "too_few_sales"                   # one or two sale days and nothing beside them is evidence, not a price
    if no:
        return {"p": None, "flags": [no], "parts": [[p[0], round(p[1], 2), round(p[2], 2), 0] for p in parts]}
    if far:
        parts = [p for p in parts if p[0] == "sold"]
        flags.append("guides_far_from_sales")
    total = sum(p[3] for p in parts)
    logp = sum(math.log(p[2]) * p[3] for p in parts) / total
    if sold and sold["age"] > 30:
        flags.append("sales_old")
    return {"p": round(math.exp(logp), 2), "s": round(math.sqrt(1.0 / total), 4),
            "basis": "sales" if any(p[0] == "sold" for p in parts) else "estimate",
            "parts": [[p[0], round(p[1], 2), round(p[2], 2), round(p[3] / total, 3)] for p in parts], "flags": flags}


def todays_display(comps, lang, cfg):
    """What the card page leads with today, for comparison: own sales when there are enough fresh ones, else the guide."""
    s, t, c = comps.get("sold"), comps.get("tcg"), comps.get("cm")
    s = (s or {}).get("firm") or s                   # the page shows firm sales only, whatever the price counts
    guide = (t or {}).get("v") if lang == "en" else (c or {}).get("v")
    if s and s["days"] >= cfg["display_min_days"] and s["age"] <= cfg["display_max_age"]:
        if not guide or lang != "en" or 1 / cfg["display_max_ratio"] <= s["v"] / guide <= cfg["display_max_ratio"]:
            return s["v"]
    return guide


# ------------------------------------------------------------------------------------------------------------- the data
class Data:
    """Everything the engine reads, loaded once. sales: {key: [(day, price)]}; tcg: {key: [[day, price]]};
    cm: [(day, {key: US$})] oldest first; cmq: {key: 1 | 2}."""

    def __init__(self, here=HERE, today=None, ledger=None, log=print, offers=None):
        import market_intel as mi
        import market_value as mv
        self.here = here
        self.offers = bool(config(here).get("count_offers")) if offers is None else bool(offers)
        self.today = today or dt.date.today()
        self.cat = _load(os.path.join(here, "market_catalog.json"), {}) or {}
        self.jp = _load(os.path.join(here, "jp_catalog.json"), {}) or {}
        self.buckets = mi.buckets(self.cat, self.jp)
        ledger = ledger or mi.Ledger(here, self.cat, self.jp, today=self.today).load_all()
        keep, _amb = mi.resolved(ledger)
        raw = mv.norm_grade("Raw")
        # sales: firm sales only, what every figure is scored against. seen: what a card's own figure is made from,
        # the same plus accepted offers when they are counted (only for a card that has firm sales).
        self.sales, self.seen, self.offer_count = {}, {}, 0
        self.where = {}                              # {key: [(day, price, "AU" | "US" | "INT" | None)]}, firm sales
        self.au_asked = {}                           # {key: day eBay Australia alone was last looked up for it}
        for k, v in ((_load(os.path.join(here, "au_lookups.json"), {}) or {}).get("cards") or {}).items():
            try:
                self.au_asked[k] = dt.date.fromisoformat(str(v.get("at"))[:10]).toordinal()
            except (ValueError, AttributeError):
                continue
        for key, rows in keep.items():
            if "|" in key or lang_of(key) is None:
                continue
            ok = [r for r in rows if r.get("day") and mv.norm_grade(r.get("grade")) == raw and r.get("price")]
            good = [(r["day"].toordinal(), float(r["price"])) for r in ok if not r.get("offer")]
            if good:
                self.sales[key] = sorted(good)
                self.where[key] = [(r["day"].toordinal(), float(r["price"]), r.get("region")) for r in ok if not r.get("offer")]
                if self.offers:
                    more = [(r["day"].toordinal(), float(r["price"])) for r in ok if r.get("offer")]
                    if more:
                        self.seen[key] = sorted(good + more)
                        self.offer_count += len(more)
        self.read_day = {}                           # (source, language) -> the day the source itself was last read
        try:
            self.read_day[("tcg", "en")] = dt.date.fromisoformat(str((self.cat.get("meta") or {}).get("updated"))[:10]).toordinal()
        except ValueError:
            pass
        self.tcg = self._tcg()
        self.cm, self.cmq = self._cm()
        self.cm_status = {lang: source_log.status(here, name, self.today.isoformat()) for lang, name in CM_LOGS.items()}
        log(f"onemate price: {len(self.sales)} printings with sales, {len(self.tcg)} with TCGplayer history, "
            f"{len(self.cm)} logged Cardmarket day{'' if len(self.cm) == 1 else 's'}")

    def _tcg(self):
        out = {}
        for path in glob.glob(os.path.join(self.here, "price_history", "*.json")):
            for pid, pts in (_load(path, {}) or {}).items():
                if ":" in str(pid) or not pts:
                    continue
                out["t:" + str(pid)] = [[int(d), float(p)] for d, p in pts if p]
        today = self.today.toordinal()
        cat_day = dt.date.fromisoformat((self.cat.get("meta") or {}).get("updated") or self.today.isoformat()).toordinal()
        for c in self.cat.get("cards") or []:
            if len(c) < 9 or c[5] != "card":
                continue
            key = "t:" + str(c[0])
            pts = {d: p for d, p in out.get(key, [])}
            for ago, p in c[8] or []:
                if p:
                    pts[cat_day - int(ago)] = float(p)
            if c[6]:
                pts[min(cat_day, today)] = float(c[6])
            if pts:
                out[key] = [[d, pts[d]] for d in sorted(pts)]
        return out

    def _cm(self):
        """Cardmarket as logged (source_log.py): [(day ordinal, {key: US$})] oldest first, both languages together,
        and today's two files. A reading is turned into US$ with the rate logged for its own day."""
        q, now, now_rate = {}, {}, None
        for name in ("en_cardmarket.json", "jp_cardmarket.json"):
            f = _load(os.path.join(self.here, name), {}) or {}
            rate = (f.get("meta") or {}).get("eur_usd") or 1.08
            now_rate = now_rate or (f.get("meta") or {}).get("eur_usd")
            for k, v in (f.get("items") or {}).items():
                eur = v[0] or v[1]
                if eur:
                    now[k] = round(eur * rate, 2)
                if name.startswith("en") and len(v) > 5:
                    q[k] = v[5]
            try:                                     # the day Cardmarket itself was last read (fresh_guides)
                day = dt.date.fromisoformat(str((f.get("meta") or {}).get("updated"))[:10]).toordinal()
                self.read_day[("cm", "en" if name.startswith("en") else "ja")] = day
            except ValueError:
                pass
        self.cm_now = now
        by_day = {}
        for name in CM_LOGS.values():
            for day, readings, rate in source_log.snapshots(self.here, name):
                rate = rate or now_rate or 1.08
                vals = by_day.setdefault(dt.date.fromisoformat(day).toordinal(), {})
                for k, (trend, avg30) in readings.items():
                    eur = avg30 or trend
                    if eur:
                        vals[k] = round(eur * rate, 2)
        return sorted(by_day.items()), q

    def comps(self, key, asof, with_sales=True):
        """The sources' figures for a printing as of a day (ordinal)."""
        out = {}
        if with_sales and key in self.sales:
            v = sold_view(self.sales[key], asof, CFG)
            seen = getattr(self, "seen", None)
            if v and seen and key in seen:            # offers beside firm sales in the window, never on their own
                v = dict(sold_view(seen[key], asof, CFG) or v, firm=v)      # firm: the figure without them, for "today"
            if v:
                out["sold"] = v
        t = at(self.tcg.get(key), asof)
        if t:
            out["tcg"] = {"v": t}
        c = None
        if asof >= self.today.toordinal() and key in self.cm_now:
            c = self.cm_now[key]
        else:
            for day, vals in reversed(self.cm):
                if day <= asof and asof - day <= 14:      # a reading older than two weeks is not "as of" that day
                    c = vals.get(key)
                    break
        if c:
            out["cm"] = {"v": c, "q": self.cmq.get(key, 1)}
        return out

    def checkpoints(self, cfg):
        """One row per printing and week where the sources can be compared with what came next."""
        today = self.today.toordinal()
        last = today - cfg["horizon_days"]
        rows = []
        for key, sales in self.sales.items():
            lang = lang_of(key)
            first = sales[0][0]
            d = last - ((last - first) // cfg["step_days"]) * cfg["step_days"]
            days = list(range(d, last + 1, cfg["step_days"]))
            for asof in days:
                actual = outcome(sales, asof, cfg)
                if actual is None:
                    continue
                comps = self.comps(key, asof)
                if comps:
                    later = [p for d, p in sales if asof < d <= asof + cfg["horizon_days"]]
                    rows.append(dict(comps, key=key, lang=lang, day=asof, actual=actual, later=later))
        return rows

    def level_rows(self, cfg):
        """Same-day rows for the level curves: every week up to today, each printing whose own sales are fresh."""
        today = self.today.toordinal()
        cm_days = [d for d, _v in self.cm]
        rows = []
        for key, sales in self.sales.items():
            first = sales[0][0]
            d = today - ((today - first) // cfg["step_days"]) * cfg["step_days"]
            for asof in sorted(set(range(d, today + 1, cfg["step_days"])) | {x for x in cm_days if x >= first}):
                comps = self.comps(key, asof)
                s = comps.get("sold")
                if s and s["days"] >= cfg["level_min_days"] and s["age"] <= cfg["level_max_age"] and len(comps) > 1:
                    rows.append(dict(comps, key=key, lang=lang_of(key), day=asof))
        return rows

    def snapshot_rows(self, cfg):
        """Cardmarket's own checkpoints: one per log entry and printing, scored on the sales since (a shorter horizon
        while the log is young). These are the only rows with a Cardmarket figure until the log is a month old."""
        today = self.today.toordinal()
        rows, last = [], None
        for day, vals in self.cm:
            horizon = min(cfg["horizon_days"], today - day)
            if horizon < 14 or (last is not None and day - last < cfg["step_days"]):
                continue                                  # the log is daily; a checkpoint a week is enough
            last = day
            c2 = dict(cfg, horizon_days=horizon)
            for key, sales in self.sales.items():
                if key not in vals:
                    continue
                actual = outcome(sales, day, c2)
                if actual is None:
                    continue
                comps = self.comps(key, day)
                rows.append(dict(comps, key=key, lang=lang_of(key), day=day, actual=actual, horizon=horizon))
        return rows


CFG = dict(DEFAULTS)
STEP_DOWN = {"very_high": "high", "high": "moderate", "moderate": "low", "low": "low", "insufficient": "insufficient"}


def rated(conf):
    return bool(conf) and conf["level"] != "insufficient"


def fresh_guides(comps, data, key, cfg):
    """comps without guides that have gone quiet: the whole source (its own last reading), or its figure for this card.
    Nothing old is ever passed off as today's."""
    out, t = dict(comps), data.today.toordinal()
    for src in ("tcg", "cm"):
        if src not in out:
            continue
        read = data.read_day.get((src, lang_of(key)))
        if read is None or t - read > cfg["guide_max_age"]:
            del out[src]
        elif src == "tcg" and data.tcg.get(key) and t - data.tcg[key][-1][0] > cfg["guide_card_max_age"]:
            del out[src]
    return out


def bridge(got, before, built, today, cfg):
    """A source that was in yesterday's price and isn't in today's leaves a step that is not a market move. The price
    carries on from yesterday's by how much the REMAINING sources moved (like for like), and that step is let out evenly
    over bridge_days. No figure of the missing source is used again. before: the last published entry.
    Returns the entry's "ln" ({"gone", "k": ln of the step, "on": since when}) or None, and changes got["p"]."""
    if not before or not before.get("p") or (today - built).days > cfg["bridge_max_gap"]:
        return None
    now = {p[0] for p in got["parts"] if p[3]}
    was = [p for p in before.get("src") or [] if p[3] and p[2]]
    old = before.get("ln") or {}
    left = 0.0
    if old.get("on") and not now & set(old["gone"]):
        left = old["k"] * max(0.0, 1 - (today - dt.date.fromisoformat(old["on"])).days / cfg["bridge_days"])
    gone = sorted({p[0] for p in was} - now)
    kept = [p for p in was if p[0] in now]
    if gone and kept and now == {p[0] for p in kept}:
        w = sum(p[3] for p in kept)
        k = math.log(before["p"]) - sum(math.log(p[2]) * p[3] for p in kept) / w
        ln = {"gone": sorted(set(gone) | (set(old.get("gone") or []) if left else set())), "k": round(k, 4), "on": today.isoformat()}
        left = k
    elif abs(left) > 0.001:
        ln = old
    else:
        return None
    got["p"] = round(got["p"] * math.exp(left), 2)
    return ln


def published(here):
    """The last built price files: ({key: entry}, the day they were built)."""
    out, built = {}, None
    for path in glob.glob(os.path.join(here, OUT_DIR, "*.json")):
        f = _load(path, {}) or {}
        try:
            day = dt.date.fromisoformat(str(f.get("built")))
        except ValueError:
            continue
        built = max(built, day) if built else day
        out.update(f.get("items") or {})
    return out, built


# ------------------------------------------------------------------------------------------------------------- the tests
def _err(pred, actual):
    return (pred / actual - 1.0) * 100.0


def score(pairs):
    """pairs: [(prediction, actual)] -> {"n", "mae": median absolute % error, "bias": median signed %, "w10", "w20"}."""
    errs = [_err(p, a) for p, a in pairs if p and a]
    if not errs:
        return {"n": 0}
    ab = [abs(e) for e in errs]
    within = lambda pc: round(100 * sum(1 for e in ab if e <= pc + 1e-9) / len(ab))  # noqa: E731
    # mean: the average miss (a few wild ones move it; the median doesn't). over: how often it came out too high.
    return {"n": len(errs), "mae": round(statistics.median(ab), 1), "bias": round(statistics.median(errs), 1),
            "w10": within(10), "w20": within(20), "w5": within(5), "mean": round(statistics.fmean(ab), 1),
            "over": round(100 * sum(1 for e in errs if e > 0) / len(errs))}


def bargains(rows):
    """[(price, checkpoint row)] -> if every later sale had been a listing, how often would 10% or more under this price
    have been called a bargain, and how often was it none at all (it sold for no less than the card's sales did)?"""
    called = false = 0
    for p, r in rows:
        for q in r.get("later") or []:
            if q <= 0.9 * p:
                called += 1
                false += q >= r["actual"] - 1e-9
    return {"called": called, "false_pct": round(100 * false / called, 1) if called else None}


def fold(key, k=5):
    return int(hashlib.md5(str(key).encode()).hexdigest(), 16) % k


def walk_forward(levels, rows, cfg, allowed=("sold", "tcg")):
    """Every checkpoint scored by a model that saw only what was known that day: same-day levels up to the day, and
    checkpoints whose outcome was already in."""
    by_day = collections.defaultdict(list)
    for r in rows:
        by_day[r["day"]].append(r)
    out = []
    for day in sorted(by_day):
        train = [r for r in rows if r["day"] + cfg["horizon_days"] <= day]
        if len(train) < cfg["min_train"]:
            continue
        model = fit([r for r in levels if r["day"] <= day], train, cfg)
        for r in by_day[day]:
            comps = {s: r[s] for s in SOURCES if r.get(s)}
            full = predict(comps, r["lang"], model, cfg, allowed)
            guides = predict({s: c for s, c in comps.items() if s != "sold"}, r["lang"], model, cfg, allowed)
            out.append({"row": r, "blend": full, "guides": guides, "display": todays_display(comps, r["lang"], cfg)})
    return out


def sales_bucket(r):
    s = r.get("sold")
    if not s:
        return "no sales yet"
    return "1-2 sale days" if s["days"] < 3 else "3+ sale days"


def report_walk(results, lang):
    """The walk-forward numbers for one language, as a dict the owner page shows."""
    res = [x for x in results if x["row"]["lang"] == lang]
    rep = {"checkpoints": len(res), "printings": len({x["row"]["key"] for x in res}), "by_sales": {}, "by_band": {}}
    if not res:
        return rep

    def block(items):
        a = lambda x: x["row"]["actual"]  # noqa: E731
        priced = [x for x in items if x["blend"] and x["blend"].get("p")]
        return {
            "onemate": score([(x["blend"]["p"], a(x)) for x in priced]),
            "today": score([(x["display"], a(x)) for x in priced if x["display"]]),
            "sold_alone": score([(x["row"]["sold"]["v"], a(x)) for x in priced if x["row"].get("sold")]),
            "tcg_alone": score([(x["row"]["tcg"]["v"], a(x)) for x in priced if x["row"].get("tcg")]),
            "not_priced": len(items) - len(priced),
            "bargains": {"onemate": bargains([(x["blend"]["p"], x["row"]) for x in priced]),
                         "today": bargains([(x["display"], x["row"]) for x in priced if x["display"]]),
                         "tcg_alone": bargains([(x["row"]["tcg"]["v"], x["row"]) for x in priced if x["row"].get("tcg")])},
        }
    rep["all"] = block(res)
    for name in ("1-2 sale days", "3+ sale days"):
        rep["by_sales"][name] = block([x for x in res if sales_bucket(x["row"]) == name])
    # the same cards with their own sales hidden: how good is an estimate for a card that has none?
    est = [x for x in res if x["guides"] and x["guides"].get("p") and x["row"].get("tcg")]
    rep["estimate"] = {"onemate": score([(x["guides"]["p"], x["row"]["actual"]) for x in est]),
                       "tcg_alone": score([(x["row"]["tcg"]["v"], x["row"]["actual"]) for x in est])}
    for b, label in enumerate(["under $2", "$2-10", "$10-50", "$50-200", "$200+"]):
        items = [x for x in est if band(x["row"]["tcg"]["v"], CFG) == str(b)]
        if items:
            rep["by_band"][label] = {"onemate": score([(x["guides"]["p"], x["row"]["actual"]) for x in items]),
                                     "tcg_alone": score([(x["row"]["tcg"]["v"], x["row"]["actual"]) for x in items])}
    return rep


def cardmarket_test(data, levels, rows, cfg):
    """Does Cardmarket add anything? Its checkpoints, five ways: each fifth of the printings is scored by a model that
    never saw those printings. (Its log is too young for a test through time; this is across cards, on the same dates.)"""
    snap = data.snapshot_rows(cfg)
    out = {}
    for lang in ("en", "ja"):
        mine = [r for r in snap if r["lang"] == lang and r.get("cm")]
        if len(mine) < cfg["min_rows"] * 2:
            out[lang] = {"n": len(mine)}
            continue
        first = min(x["day"] for x in mine)
        with_cm, without, cm_alone, est_with, est_without = [], [], [], [], []
        for f in range(5):
            lv = [r for r in levels if fold(r["key"]) != f and r["day"] <= first]
            train = [r for r in rows if fold(r["key"]) != f and r["day"] + cfg["horizon_days"] <= first]
            train += [r for r in mine if fold(r["key"]) != f]
            model = fit(lv, train, cfg)
            for r in (x for x in mine if fold(x["key"]) == f):
                comps = {s: r[s] for s in SOURCES if r.get(s)}
                a = predict(comps, lang, model, cfg)
                b = predict(comps, lang, model, cfg, allowed=("sold", "tcg"))
                c = predict({"cm": r["cm"]}, lang, model, cfg)
                if a and a.get("p") and b and b.get("p") and any(p[0] == "cm" for p in a["parts"]):
                    with_cm.append((a["p"], r["actual"]))
                    without.append((b["p"], r["actual"]))
                if c and c.get("p"):
                    cm_alone.append((c["p"], r["actual"]))
                # the same cards with their own sales hidden: does Cardmarket improve an estimate?
                guides = {s: v for s, v in comps.items() if s != "sold"}
                ea, eb = predict(guides, lang, model, cfg), predict(guides, lang, model, cfg, allowed=("tcg",))
                if ea and ea.get("p") and eb and eb.get("p") and len(ea["parts"]) > 1:
                    est_with.append((ea["p"], r["actual"]))
                    est_without.append((eb["p"], r["actual"]))
        out[lang] = {"n": len(mine), "horizon_days": mine[0].get("horizon"),
                     "with_cardmarket": score(with_cm), "without_cardmarket": score(without),
                     "estimate_with_cardmarket": score(est_with), "estimate_without_cardmarket": score(est_without),
                     "cardmarket_alone_levelled": score(cm_alone)}
    return out


def confidence(results, cfg):
    """{language: {"weights", "groups", "check"}} (price_confidence.py), learnt from the walk-forward's own prices."""
    out = {}
    for lang in ("en", "ja"):
        rows = [(x["row"]["day"], x["row"]["day"] + cfg["horizon_days"], x["row"]["sold"], x["row"]["actual"] / x["blend"]["p"])
                for x in results if x["row"]["lang"] == lang and x["blend"] and x["blend"].get("p") and x["row"].get("sold")]
        m = pc.learn(rows)
        if m["weights"] and m["groups"]:
            out[lang] = {"weights": m["weights"], "groups": m["groups"], "check": pc.check(m["rated"])}
    return out


# ------------------------------------------------------------------------------------------------- beside the price
def places(data, key, asof, cfg):
    """{"au": [middle, sales, days since the newest], "os": the same for overseas} from firm sales in the window, each only
    with WHERE_MIN sales whose place is known (see the top of this file)."""
    asked, got = data.au_asked.get(key), {"au": [], "os": []}
    for d, p, region in data.where.get(key) or []:
        if not asof - cfg["sales_window_days"] < d <= asof:
            continue
        if region == "AU":
            got["au"].append((d, p))
        elif region == "US" or (asked is not None and d < asked):
            got["os"].append((d, p))
    return {k: [round(statistics.median(p for _d, p in v), 2), len(v), asof - max(d for d, _p in v)]
            for k, v in got.items() if len(v) >= WHERE_MIN}


def change(data, key, asof, back, lang, model, cfg, use, now):
    """The price now against the price this method would have given `back` days ago: [%, sales in between], or None.
    Like for like: the same sources on both days, so a source joining or leaving is never a market move. The card has to
    have sold on MIN_DAYS different days since, and its figure then has to rest on as many."""
    then = {s: c for s, c in data.comps(key, asof - back).items() if s in {p[0] for p in now["parts"] if p[3]}}
    if (then.get("sold") or {}).get("days", 0) < pc.MIN_DAYS:
        return None
    days = {d for d, _p in data.seen.get(key) or data.sales.get(key) or [] if asof - back < d <= asof}
    if len(days) < pc.MIN_DAYS:
        return None
    was = predict(then, lang, model, cfg, allowed=use)
    if not was or not was.get("p") or {p[0] for p in was["parts"] if p[3]} != {p[0] for p in now["parts"] if p[3]}:
        return None
    n = sum(1 for d, _p in data.seen.get(key) or data.sales.get(key) or [] if asof - back < d <= asof)
    return [round((now["p"] / was["p"] - 1) * 100, 1), n]


def observed(data, key, asof, cfg, most=2):
    """A card's newest firm sales as they are, [[day, US$]], for a card with too few for a price."""
    rows = [(d, p) for d, p in data.sales.get(key) or [] if asof - cfg["sales_window_days"] < d <= asof]
    return [[dt.date.fromordinal(d).isoformat(), p] for d, p in sorted(rows, reverse=True)[:most]]


def all_prices(files, cat):
    """{key: [US$ or None, rating, sales]} for the English cards whose own page leads with this price (src/ompview.js canLead):
    rating = the place of its word in price_confidence.LEVELS, 5 for an estimate from price guides, 6 with no price."""
    cards = {"t:" + str(c[0]) for c in cat.get("cards") or [] if c[5] == "card" and not str(c[0]).startswith("x-")}
    out = {}
    for items in files.values():
        for k, e in items.items():
            if k not in cards:
                continue
            n = (e.get("ev") or [0])[0]
            out[k] = [None, 6, n] if not e.get("p") else [e["p"], pc.LEVELS.index(e["cf"]) if e.get("cf") else 5, n]
    return dict(sorted(out.items()))


def record(here, day, files):
    """Adds the day's published prices that rest on a card's own sales to the log (source_log.py's format: changes only)."""
    path = os.path.join(here, LOG_DIR, day[:7] + ".json")
    log = source_log.load(path) or {"source": "onemate", "month": day[:7], "currency": "USD", "fields": ["price", "confidence"], "days": [], "items": {}}
    got = {k: (e["p"], pc.LEVELS.index(e["cf"])) for items in files.values() for k, e in items.items() if e.get("p") and e.get("b") == "sales"}
    n = source_log.add_day(log, day, got)
    if n:
        source_log.save(path, log)
    return n


# --------------------------------------------------------------------------------------------------------------- the run
def without_each(data, model, levels, rows, results, use, asof, cfg):
    """What the price would be like with one guide taken out: {"en:tcg": {"walk": the walk-forward scores of the same
    checkpoints, each method beside the price as it is; "priced": cards with a price today, by basis; "lost": cards
    that have a price now and would have none}}. Only for a guide that is in use; nothing here changes the price."""
    out = {}
    for lang, srcs in use.items():
        for gone in srcs:
            if gone == "sold":
                continue
            rest = tuple(s for s in srcs if s != gone)
            wf = walk_forward(levels, rows, cfg, allowed=rest)      # every row, so the same days are scored
            now = {(x["row"]["key"], x["row"]["day"]): x for x in results if x["row"]["lang"] == lang}
            both = [(now[(x["row"]["key"], x["row"]["day"])], x) for x in wf if (x["row"]["key"], x["row"]["day"]) in now]
            a = lambda x: x["row"]["actual"]  # noqa: E731
            ok = lambda x: x["blend"] and x["blend"].get("p")  # noqa: E731
            same = [(n, w) for n, w in both if ok(n) and ok(w)]
            priced, lost = collections.Counter(), 0
            for key in sorted(set(data.tcg) | set(data.cm_now) | set(data.sales)):
                if lang_of(key) != lang or key not in data.buckets:
                    continue
                comps = data.comps(key, asof)
                if not comps:
                    continue
                had = predict(comps, lang, model, cfg, allowed=srcs)
                got = predict(comps, lang, model, cfg, allowed=rest)
                if got and got.get("p"):
                    priced[got["basis"]] += 1
                elif had and had.get("p"):
                    lost += 1
            out[f"{lang}:{gone}"] = {
                "walk": {"checkpoints": len(both), "priced_as_it_is": sum(1 for n, _ in both if ok(n)),
                         "priced_without": sum(1 for _, w in both if ok(w)),
                         "as_it_is": score([(n["blend"]["p"], a(n)) for n, _ in same]),
                         "without": score([(w["blend"]["p"], a(w)) for _, w in same])},
                "priced": dict(priced), "lost": lost}
    return out


def allowed_sources(data, model, cfg):
    """Sources in use today, per language, and why the others aren't."""
    out, why = {}, {}
    for lang in ("en", "ja"):
        use = []
        for src in SOURCES:
            if src == "tcg" and lang != "en":
                continue                                  # TCGplayer lists English cards only
            if src not in ((cfg.get("sources") or {}).get(lang) or SOURCES):
                why[f"{lang}:{src}"] = "switched off in market_config.json"
                continue
            m = (model.get(lang) or {}).get(src) or {}
            if "*" not in (m.get("groups") or {}) or (src != "sold" and "curve" not in m):
                why[f"{lang}:{src}"] = "not enough history yet"
                continue
            st = data.cm_status.get(lang) or {}
            if src == "cm" and not st.get("ready"):
                why[f"{lang}:{src}"] = (f"{st.get('days', 0)} day{'' if st.get('days') == 1 else 's'} logged since {st['first']}; "
                                        f"it counts from {st['ready_on']} once {math.ceil(source_log.WAIT_DAYS * 0.8)} days are logged"
                                        if st.get("first") else "nothing logged yet")
                continue
            use.append(src)
        out[lang] = use
    return out, why


def build(here=HERE, today=None, write=True, log=print, data=None):
    global CFG
    CFG = cfg = config(here)
    data = data or Data(here, today, log=log)
    rows = data.checkpoints(cfg)
    levels = data.level_rows(cfg)
    have = {(r["key"], r["day"]) for r in rows}
    snap = [r for r in data.snapshot_rows(cfg) if r.get("cm") and (r["key"], r["day"]) not in have]
    model = fit(levels, rows + snap, cfg)
    # scored with the sources the price may use: a guide switched off in the config is out of the test as well
    may = tuple(s for s in ("sold", "tcg") if s in ((cfg.get("sources") or {}).get("en") or SOURCES))
    results = walk_forward(levels, rows, cfg, allowed=may)
    trust = confidence(results, cfg)
    use, why = allowed_sources(data, model, cfg)
    asof = data.today.toordinal()
    without = without_each(data, model, levels, rows, results, use, asof, cfg)
    keys = set(data.tcg) | set(data.cm_now) | set(data.sales)
    files, counts = collections.defaultdict(dict), collections.Counter()
    guard = bool(cfg.get("outage_guard"))
    before, built = published(here) if guard else ({}, None)
    if built == data.today:                           # a second build today carries on from what the first one did
        before = {k: v for k, v in before.items() if v.get("ln")}
    for key in sorted(keys):
        lang = lang_of(key)
        if lang is None or key not in data.buckets:
            continue
        comps = data.comps(key, asof)
        if guard:
            comps = fresh_guides(comps, data, key, cfg)
        if not comps:
            continue
        got = predict(comps, lang, model, cfg, allowed=use.get(lang, ()))
        if not got:
            counts[f"{lang}:no_source_in_use"] += 1
            continue
        sold = comps.get("sold") or {}
        if not got.get("p"):
            counts[f"{lang}:{got['flags'][0]}"] += 1
            entry = {"p": None, "no": got["flags"][0]}
            if sold:
                entry["ev"] = [sold["n"], sold["days"], sold["age"], sold["spread"]]
            if got["flags"][0] == "too_few_sales":
                entry["obs"] = observed(data, key, asof, cfg)
            files[data.buckets[key]][key] = entry
            continue
        conf = pc.rate(sold, trust.get(lang)) if got["basis"] == "sales" else None
        ln = bridge(got, before.get(key), built, data.today, cfg) if guard and built else None
        if ln:
            got["flags"].append("source_missing")
            if conf:                                  # fewer sources than it had: never as sure as it was
                conf = dict(conf, level=STEP_DOWN[conf["level"]])
            counts[f"{lang}:source_missing"] += 1
        # "c" is the word the app knew before 2 Jan 2027 (the iPhone app in the shop reads it); "cf" is the one that counts
        entry = {"p": got["p"], "b": got["basis"], "c": pc.OLD_WORD[conf["level"]] if conf else None, "src": got["parts"]}
        if sold:
            entry["sold"] = [sold["days"], sold["age"]]
            entry["ev"] = [sold["n"], sold["days"], sold["age"], sold["spread"]]
        if conf:
            entry["cf"] = conf["level"]
            counts[f"{lang}:cf:{conf['level']}"] += 1
            if conf["lo"]:
                entry["r"] = [round(got["p"] * conf["lo"], 2), round(got["p"] * conf["hi"], 2)]
                entry["ms"] = conf["miss"]
            entry.update(places(data, key, asof, cfg))
            ch = {str(n): change(data, key, asof, n, lang, model, cfg, use.get(lang, ()), got) for n in CHANGES} if rated(conf) and not ln else {}
            ch = {n: v for n, v in ch.items() if v}
            if ch:
                entry["ch"] = ch
                if any(abs(v[0]) >= THIN_MOVE[0] and v[1] < THIN_MOVE[1] for v in ch.values()):
                    got["flags"].append("thin_move")
        if got["flags"]:
            entry["f"] = got["flags"]
        if ln:
            entry["ln"] = ln
        files[data.buckets[key]][key] = entry
        counts[f"{lang}:{got['basis']}"] += 1
    report = {"v": VERSION, "built": data.today.isoformat(), "config": {k: cfg[k] for k in ("horizon_days", "bulk", "disagree", "min_rows")},
              "in_use": use, "not_in_use": why, "counts": dict(counts), "without": without,
              "offers": {"counted": bool(getattr(data, "offers", False)), "n": getattr(data, "offer_count", 0)},
              "walk_forward": {lang: report_walk(results, lang) for lang in ("en", "ja")},
              "cardmarket": cardmarket_test(data, levels, rows, cfg),
              "trust": {"limits": pc.LIMITS, "min_days": pc.MIN_DAYS, "proven": {lang: pc.proven(t) for lang, t in trust.items()}, **trust},
              # the list older app versions read: [risk up to, word, typical miss, how many]
              "confidence": {lang: [[g["to"], pc.OLD_WORD[g["level"]], g["miss"], g["n"]] for g in t["groups"]] for lang, t in trust.items() if pc.proven(t)},
              "sources": {lang: model.get(lang) or {} for lang in ("en", "ja")}}
    if write:
        import market_intel as mi
        os.makedirs(os.path.join(here, OUT_DIR), exist_ok=True)
        fx = (data.cat.get("meta") or {}).get("fx")
        for b, items in files.items():
            with open(os.path.join(here, OUT_DIR, mi._name(b)), "w", encoding="utf-8") as f:
                f.write('{"v": %d, "built": %s, "fx": %s, "items": {\n' % (VERSION, json.dumps(report["built"]), json.dumps(fx)))
                f.write(",\n".join(f" {json.dumps(k)}: {json.dumps(v, separators=(',', ':'))}" for k, v in sorted(items.items())))
                f.write("\n}}\n")
        record(here, report["built"], files)
        one = json.dumps({"v": 1, "built": report["built"], "fx": round(data.cat["meta"]["fx"], 4), "items": all_prices(files, data.cat)}, separators=(",", ":"))
        with open(os.path.join(here, ALL_FILE), "w", encoding="utf-8") as f:      # made first: a failure can't leave half a file
            f.write(one)
        with open(os.path.join(here, MODEL_FILE), "w", encoding="utf-8") as f:
            json.dump(report, f, indent=1, sort_keys=True)
            f.write("\n")
    return report


def show(report, log=print):
    log(f"OneMate price v{report['v']}, built {report['built']}")
    log(f"  in use: {report['in_use']}   waiting: {report['not_in_use']}")
    log(f"  accepted offers: {'counted (' + str(report['offers']['n']) + ' of them)' if report.get('offers', {}).get('counted') else 'not counted'}")
    log(f"  priced: {report['counts']}")
    for lang in ("en", "ja"):
        w = report["walk_forward"][lang]
        log(f"  {lang}: {w['checkpoints']} checkpoints on {w['printings']} printings")
        if not w["checkpoints"]:
            continue

        def line(name, s):
            if s.get("n"):
                log(f"      {name:<12} n={s['n']:<5} off by {s['mae']:>5}% (middle)  runs {s['bias']:+}%  within 10%: {s['w10']}%  within 20%: {s['w20']}%")
        for title, blk in [("all", w["all"])] + list(w["by_sales"].items()):
            log(f"    {title} (not priced: {blk['not_priced']})")
            for name in ("onemate", "today", "sold_alone", "tcg_alone"):
                line(name, blk[name])
        for name, b in w["all"]["bargains"].items():
            if b["called"]:
                log(f"      10%+ under by {name:<10} {b['called']} later sales, {b['false_pct']}% of them no saving at all")
        log("    own sales hidden (an estimate for a card with none)")
        for name in ("onemate", "tcg_alone"):
            line(name, w["estimate"][name])
        for label, blk in w["by_band"].items():
            log(f"      {label}")
            for name in ("onemate", "tcg_alone"):
                line("  " + name, blk[name])
    for name, w in (report.get("without") or {}).items():
        a, b = w["walk"]["as_it_is"], w["walk"]["without"]
        log(f"  without {name}: {w['walk']['priced_without']} of {w['walk']['checkpoints']} checkpoints still priced "
            f"({w['walk']['priced_as_it_is']} as it is); on the ones both price: as it is {a.get('mae')}% off, without {b.get('mae')}% "
            f"(n={b.get('n', 0)}). Cards priced today without it: {w['priced']}; losing their price: {w['lost']}")
    log(f"  Cardmarket: {json.dumps(report['cardmarket'])}")
    for lang in ("en", "ja"):
        t = report["trust"].get(lang)
        if t:
            log(f"  confidence {lang}: weights {t['weights']}")
            for g in t["groups"]:
                log(f"      {g['level']:<10} risk to {g['to']:.3f}: typically {g['miss']}% off, 8 in 10 within {g['far']}% (n={g['n']})")
            log("      would it have been right: " + ", ".join(f"{k} {v['miss']}% off, {v['in_range']}% in its range (n={v['n']})" for k, v in t["check"].items()))


def main():
    a = argparse.ArgumentParser()
    a.add_argument("--backtest", action="store_true")
    a.add_argument("--dry", action="store_true")
    a = a.parse_args()
    report = build(write=not (a.backtest or a.dry))
    show(report)
    return 0


if __name__ == "__main__":
    sys.exit(main())

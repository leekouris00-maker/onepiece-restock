"""How sure is a price? One answer for every part of OneMate (2 Jan 2027).

Until now the OneMate price's confidence came from how many sale days a card had and how old the newest was, and nothing
else. Measured on the real history, every English group came out "Moderate", from cards that later sold within 9% of the
price to cards that missed by 66%. A word that is the same for every card says nothing.

What decides it now. Three things about a card's OWN sales, each of which was tested against what the card went on to sell
for, using only what was known on the day:
  spread   how far its sales of the last 90 days sit from each other (1.4826 x the median distance from their middle, in
           log units: 0.10 is about 10%). The strongest signal there is.
  days     on how many different days it sold (more is better, with less and less to gain: 1 / sqrt(days))
  age      how long ago the newest sale was
They are weighed by a straight-line fit to past misses (fit()), refitted on every run. Nobody picks the weights.

Tested and NOT used, because they did not help to tell a good price from a bad one (2 Jan 2027, about 2,000 English
checkpoints): how closely the price guides agree with the sales, the card's price, how many printings share its number,
the share of its sales with a matched photo. Printing certainty is not a matter of confidence here at all: a sale that
isn't proven to be this printing never reaches this file (printing_identity.py, sealed_sales.py, market_intel.py).

What the words mean. Past prices are sorted by that risk and cut into groups; each group's typical miss against later sales
decides its word (LIMITS). For scale: split one English card's own next two weeks of sales in half, and the two halves
typically differ by 12.5%. "High" is therefore as close as the card's sales are to each other, and nothing can promise
much better. If no group earns "Very high", no card gets it.
  very_high     typically within 8%
  high          typically within 12.5%
  moderate      typically within 20%
  low           further off than that
  insufficient  under MIN_DAYS sale days, or none: the sales are shown as evidence, never as a market value

Two cases get no price at all (agree()): sales so far apart that they can hardly all be the same thing, and sales that
every guide contradicts unless there are many of them and they agree with each other.

Pure maths: no network, no files, no clock.
"""
import math
import statistics

LEVELS = ("very_high", "high", "moderate", "low", "insufficient")
LIMITS = {"very_high": 8.0, "high": 12.5, "moderate": 20.0}      # typical (median) miss, %, measured
MIN_DAYS = 3                  # sale days for a price of its own
MIN_SPREAD_N = 3              # sales needed to measure their spread
TOO_WIDE = 0.7                # spread at or over this (about a factor of two either way): not one market
ALONE_SPREAD = 0.35           # a card whose guides all contradict its sales keeps its own figure only when the sales
ALONE_DAYS = 2 * MIN_DAYS     # agree this well, on at least this many days
GROUP_MIN = 100               # past prices a group needs before it may decide a word
MAX_GROUPS = 8
# what the older app version calls the same thing (its file field "c")
OLD_WORD = {"very_high": "high", "high": "high", "moderate": "moderate", "low": "limited", "insufficient": "low"}


def spread(prices):
    """How far apart these sale prices are (log units), or None with too few."""
    logs = [math.log(p) for p in prices if p and p > 0]
    if len(logs) < MIN_SPREAD_N:
        return None
    mid = statistics.median(logs)
    return round(1.4826 * statistics.median(abs(x - mid) for x in logs), 4)


def agree(sold, guides_far=False):
    """May a price rest on these sales? None = yes, else why not: "sales_disagree" | "sources_disagree".
    sold: {"days", "spread"}. guides_far: every price guide is a long way from them."""
    s = sold.get("spread")
    if s is not None and s >= TOO_WIDE:
        return "sales_disagree"
    if guides_far and (s is None or s > ALONE_SPREAD or sold["days"] < ALONE_DAYS):
        return "sources_disagree"
    return None


# ------------------------------------------------------------------------------------------------------------- the risk
def _x(sold):
    return [1.0, float(sold["spread"]), 1.0 / math.sqrt(max(1, sold["days"])), min(90, sold["age"]) / 90.0]


def rateable(sold):
    return bool(sold) and sold.get("days", 0) >= MIN_DAYS and sold.get("spread") is not None


def _solve(a, b):
    n = len(b)
    m = [row[:] + [b[i]] for i, row in enumerate(a)]
    for i in range(n):
        q = max(range(i, n), key=lambda r: abs(m[r][i]))
        if abs(m[q][i]) < 1e-12:
            return None
        m[i], m[q] = m[q], m[i]
        for r in range(n):
            if r != i:
                f = m[r][i] / m[i][i]
                for c in range(i, n + 1):
                    m[r][c] -= f * m[i][c]
    return [m[i][n] / m[i][i] for i in range(n)]


def fit(rows):
    """rows: [(sold view, miss)], miss = |ln(actual / price)|. The weights, or None with too few rows. A miss counts as at
    most 1 (a factor of 2.7), so a handful of wild ones can't steer it; a light ridge keeps it steady on small samples.
    A weight is never below zero: wider, fewer or older sales can't make a price surer."""
    rows = [(_x(s), min(1.0, abs(e))) for s, e in rows if rateable(s)]
    if len(rows) < GROUP_MIN:
        return None
    use = [0, 1, 2, 3]
    while True:
        a = [[sum(x[i] * x[j] for x, _y in rows) + (1.0 if i == j and i else 0.0) for j in use] for i in use]
        w = _solve(a, [sum(x[i] * y for x, y in rows) for i in use])
        if w is None:
            return None
        bad = [i for i, v in zip(use, w) if i and v < 0]
        if not bad:
            out = [0.0] * 4
            for i, v in zip(use, w):
                out[i] = round(v, 5)
            return out
        use = [i for i in use if i not in bad]


def risk(sold, weights):
    return sum(w * v for w, v in zip(weights, _x(sold)))


# ------------------------------------------------------------------------------------------------------------ the words
def word(miss):
    return next((name for name in ("very_high", "high", "moderate") if miss <= LIMITS[name]), "low")


def _q(xs, q):
    xs = sorted(xs)
    pos = (len(xs) - 1) * q
    lo = int(pos)
    return xs[lo] + (xs[min(lo + 1, len(xs) - 1)] - xs[lo]) * (pos - lo)


def groups(rows):
    """rows: [(risk, actual / price)] of past prices. Equal-sized groups by risk, neighbours merged until a riskier group
    never has the smaller typical miss. [{"to": highest risk in it, "level", "miss": typical %, "far": 8 in 10 were within
    this %, "lo", "hi": the middle half of what they went on to sell for, as a share of the price, "n"}]."""
    rows = sorted(r for r in rows if r[1] > 0)
    k = min(MAX_GROUPS, len(rows) // GROUP_MIN)
    if not k:
        return []
    parts = [rows[i * len(rows) // k:(i + 1) * len(rows) // k] for i in range(k)]

    def miss(p):
        return statistics.median(abs(1 / r - 1) * 100 for _x1, r in p)         # the price against the sales, as every score here
    done = []
    for p in parts:
        done.append(p)
        while len(done) > 1 and miss(done[-2]) >= miss(done[-1]):
            done[-2:] = [done[-2] + done[-1]]
    return [{"to": round(p[-1][0], 5), "level": word(miss(p)), "miss": round(miss(p), 1),
             "far": round(_q([abs(1 / r - 1) * 100 for _x1, r in p], 0.8), 1),
             "lo": round(_q([r for _x1, r in p], 0.25), 4), "hi": round(_q([r for _x1, r in p], 0.75), 4), "n": len(p)} for p in done]


def rate(sold, model):
    """A card's rating: {"level", "miss", "far", "lo", "hi"} (the last four None when it is "insufficient").
    model: {"weights", "groups", "check"} from the card's own language. A risk beyond anything seen gets the last group, and
    never better than "low". A language whose ratings couldn't be checked against later sales yet (proven()) gets "low" and
    no range: a word nobody has tested isn't shown as if it had been."""
    none = {"level": "insufficient", "miss": None, "far": None, "lo": None, "hi": None}
    if not rateable(sold):
        return none
    if not proven(model):
        return dict(none, level="low")
    r = risk(sold, model["weights"])
    for g in model["groups"]:
        if r <= g["to"]:
            return {k: g[k] for k in none}
    g = model["groups"][-1]
    return dict({k: g[k] for k in none}, level="low")


def proven(model):
    """Have this language's ratings been held against enough later sales (GROUP_MIN of them) to mean something?"""
    return bool(model and model.get("weights") and model.get("groups")) and sum(v["n"] for v in (model.get("check") or {}).values()) >= GROUP_MIN


def learn(results):
    """results: [(day, known on day, sold view, actual / price)], a past price and what followed. Each is rated by weights
    learnt only from outcomes already in on its day, and the groups are cut from those ratings; the weights handed back are
    learnt from everything. Returns {"weights", "groups", "rated": [(day, known, sold, ratio, risk)]}."""
    rows = [r for r in results if rateable(r[2])]
    rated = []
    for day in sorted({r[0] for r in rows}):
        w = fit([(s, math.log(a)) for _d, known, s, a in rows if known <= day])
        if w:
            rated += [(d, known, s, a, risk(s, w)) for d, known, s, a in rows if d == day]
    return {"weights": fit([(s, math.log(a)) for _d, _k, s, a in rows]), "groups": groups([(x[4], x[3]) for x in rated]), "rated": rated}


def check(rated):
    """Would the words have been right? Every past price gets its word and range from groups cut only from outcomes already
    in on its day, and is then held against what followed. {level: {"n", "miss", "within20", "in_range": % of them that
    landed in the range shown (the range is the middle half, so about 50 is right)}}."""
    got = {}
    for day in sorted({r[0] for r in rated}):
        g = groups([(x[4], x[3]) for x in rated if x[1] <= day])
        if not g:
            continue
        for _d, _k, _s, ratio, r in (x for x in rated if x[0] == day):
            hit = next((q for q in g if r <= q["to"]), dict(g[-1], level="low"))
            got.setdefault(hit["level"], []).append((abs(1 / ratio - 1) * 100, hit["lo"] <= ratio <= hit["hi"]))
    return {lv: {"n": len(v), "miss": round(statistics.median(m for m, _in in v), 1),
                 "within20": round(100 * sum(1 for m, _in in v if m <= 20) / len(v)),
                 "in_range": round(100 * sum(1 for _m, inside in v if inside) / len(v))} for lv, v in got.items()}

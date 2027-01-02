"""Experiments for the OneMate price (1 Jan 2027). Measurements only: nothing here changes a price or writes a file
the app reads.

    python omp_experiments.py            print every table
    python omp_experiments.py --json F   also save the numbers to F

Three questions, each answered from the sales ledger alone (market_ledger/, through the same printing-safety rules the
price uses), with no look-ahead: a figure for a day is worked out from the sales up to that day and scored against the
middle of that card's sale days in the following two weeks.

  1. figure    Is there a better way to turn a card's own sales into "what it sells for now" than the rule in use
               (the middle of the last five sale days)? Each other rule is scored on the same checkpoints.
  2. offers    Would counting accepted Best Offers at the price shown make the figure more accurate, and for how many
               more cards would it give one? Scored against firm sales only, so the target is the same either way.
  3. where     How far off is the OneMate price itself by price band (A$) and by kind of card?
  4. australia Do a card's Australian eBay sales run above or below its other eBay sales? Only for cards au_sales.py
               has asked about (their Australian sales are marked in the ledger); empty until it has run.

No rule is fitted to the data: the only choice is which rule to use, and that choice is made on the earlier part of
the history ("chosen on") and checked on the later part ("held out"), which the choice never saw. A rule that only wins
on the part it was chosen on has not won.
"""
import argparse
import collections
import json
import math
import os
import re
import statistics
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import onemate_price as op  # noqa: E402

HELD_OUT = 0.3          # the newest share of checkpoint days, kept away from the choice
# the brief's starting weights by age of a sale (days: weight); older than 90 days is outside the price's window
STEPS = [(7, 1.0), (14, 0.85), (30, 0.65), (60, 0.40), (90, 0.25)]
AUD_BANDS = [(5, "under A$5"), (20, "A$5-20"), (50, "A$20-50"), (100, "A$50-100"), (500, "A$100-500"), (math.inf, "A$500+")]


# ------------------------------------------------------------------------------------------------------------ the rules
def weighted_median(pairs):
    """[(value, weight)] -> the value where half the weight lies on each side (None when there is no weight)."""
    pairs = sorted((v, w) for v, w in pairs if w > 0)
    total = sum(w for _v, w in pairs)
    if not pairs or total <= 0:
        return None
    run = 0.0
    for i, (v, w) in enumerate(pairs):
        run += w
        if run > total / 2 + 1e-12:
            return v
        if abs(run - total / 2) <= 1e-12:                       # exactly half: between this value and the next
            return (v + pairs[i + 1][0]) / 2 if i + 1 < len(pairs) else v
    return pairs[-1][0]


def _window(sales, asof, cfg):
    return [(d, p) for d, p in sales if asof - cfg["sales_window_days"] < d <= asof]


def last_n(n):
    def rule(sales, asof, cfg):
        dm = op.day_medians(sales, asof - cfg["sales_window_days"], asof)
        p = [x[1] for x in dm]
        return None if not p else statistics.median(p[-n:]) if len(p) >= 3 else statistics.median(p)
    return rule


def all_days(sales, asof, cfg):
    dm = op.day_medians(sales, asof - cfg["sales_window_days"], asof)
    return statistics.median([x[1] for x in dm]) if dm else None


def stepped(sales, asof, cfg):
    def w(age):
        for days, weight in STEPS:
            if age <= days:
                return weight
        return 0.0
    return weighted_median([(p, w(asof - d)) for d, p in _window(sales, asof, cfg)])


def decay(half_life):
    def rule(sales, asof, cfg):
        return weighted_median([(p, 0.5 ** ((asof - d) / half_life)) for d, p in _window(sales, asof, cfg)])
    return rule


def trimmed(sales, asof, cfg):
    """The average of the last 30 days' sales with the top and bottom fifth left out (all 90 days when under five)."""
    win = _window(sales, asof, cfg)
    p = sorted(x[1] for x in win if asof - x[0] <= 30)
    if len(p) < 5:
        p = sorted(x[1] for x in win)
    if not p:
        return None
    k = len(p) // 5
    return statistics.fmean(p[k:len(p) - k] if len(p) - 2 * k > 0 else p)


RULES = {
    "in use: middle of the last 5 sale days": last_n(5),
    "middle of the last 3 sale days": last_n(3),
    "middle of the last 8 sale days": last_n(8),
    "middle of every sale day (90 days)": all_days,
    "brief's age steps (weighted middle)": stepped,
    "fading by half every 7 days": decay(7),
    "fading by half every 14 days": decay(14),
    "fading by half every 30 days": decay(30),
    "trimmed average, last 30 days": trimmed,
}
IN_USE = next(iter(RULES))


# ------------------------------------------------------------------------------------------------------- the checkpoints
def load_sales(here=HERE, today=None):
    """({key: [(day, price)] firm raw sales}, {key: [(day, price)] the same plus accepted offers}) from the ledger,
    through the price's own printing-safety rules."""
    import market_intel as mi
    import market_value as mv
    import datetime as dt
    cat = op._load(os.path.join(here, "market_catalog.json"), {}) or {}
    jp = op._load(os.path.join(here, "jp_catalog.json"), {}) or {}
    ledger = mi.Ledger(here, cat, jp, today=today or dt.date.today()).load_all()
    keep, _amb = mi.resolved(ledger)
    raw = mv.norm_grade("Raw")
    firm, both = {}, {}
    for key, rows in keep.items():
        if "|" in key or op.lang_of(key) is None:
            continue
        ok = [r for r in rows if r.get("day") and r.get("price") and mv.norm_grade(r.get("grade")) == raw]
        f = sorted((r["day"].toordinal(), float(r["price"])) for r in ok if not r.get("offer"))
        b = sorted((r["day"].toordinal(), float(r["price"])) for r in ok)
        if f:
            firm[key] = f
        if b:
            both[key] = b
    return firm, both, cat


def checkpoints(firm, today, cfg):
    """[(key, day, what it went on to sell for)]: one a week per printing, as onemate_price.Data.checkpoints makes them."""
    last = today - cfg["horizon_days"]
    out = []
    for key, sales in firm.items():
        first = sales[0][0]
        d = last - ((last - first) // cfg["step_days"]) * cfg["step_days"]
        for asof in range(d, last + 1, cfg["step_days"]):
            actual = op.outcome(sales, asof, cfg)
            if actual is not None:
                out.append((key, asof, actual))
    return out


def split_day(cps):
    """The day that parts the history: checkpoints after it are held out."""
    days = sorted({d for _k, d, _a in cps})
    return days[max(0, min(len(days) - 1, int(len(days) * (1 - HELD_OUT)) - 1))] if days else 0


def sale_days(sales, asof, cfg):
    return len(op.day_medians(sales, asof - cfg["sales_window_days"], asof))


# -------------------------------------------------------------------------------------------------------------- 1. figure
def figure_test(firm, today, cfg, rules=RULES):
    cps = checkpoints(firm, today, cfg)
    cut = split_day(cps)
    rows = []
    for key, day, actual in cps:
        vals = {name: rule(firm[key], day, cfg) for name, rule in rules.items()}
        if all(v for v in vals.values()):                         # every rule scored on the same checkpoints
            rows.append({"key": key, "lang": op.lang_of(key), "day": day, "actual": actual, "vals": vals,
                         "days": sale_days(firm[key], day, cfg)})
    out = {"checkpoints": len(rows), "split_day": cut, "langs": {}}
    for lang in ("en", "ja"):
        mine = [r for r in rows if r["lang"] == lang]
        parts = {"chosen on": [r for r in mine if r["day"] <= cut], "held out": [r for r in mine if r["day"] > cut],
                 "held out, 3+ sale days": [r for r in mine if r["day"] > cut and r["days"] >= 3],
                 "held out, 1-2 sale days": [r for r in mine if r["day"] > cut and r["days"] < 3]}
        table = {part: {name: op.score([(r["vals"][name], r["actual"]) for r in rs]) for name in rules} for part, rs in parts.items()}
        best = min((n for n in rules if table["chosen on"][n].get("n")), key=lambda n: table["chosen on"][n]["mae"], default=None)
        held = table["held out"]
        verdict = None
        if best and held.get(best, {}).get("n") and held[IN_USE].get("n"):
            gain = round(held[IN_USE]["mae"] - held[best]["mae"], 1)
            verdict = {"chosen": best, "held_out_gain": gain, "n": held[best]["n"],
                       "wins": best != IN_USE and gain >= 0.5}     # under half a point is not a win worth a change
        out["langs"][lang] = {"table": table, "verdict": verdict}
    return out


# -------------------------------------------------------------------------------------------------------------- 2. offers
def offers_test(firm, both, today, cfg):
    """The rule in use, fed firm sales only or firm sales plus accepted offers, scored against firm sales only."""
    rule = RULES[IN_USE]
    cps = checkpoints(firm, today, cfg)
    cut = split_day(cps)
    out = {"split_day": cut, "langs": {}}
    for lang in ("en", "ja"):
        same, gained, thin = [], 0, 0
        for key, day, actual in cps:
            if op.lang_of(key) != lang:
                continue
            a, b = rule(firm[key], day, cfg), rule(both.get(key, firm[key]), day, cfg)
            da, db = sale_days(firm[key], day, cfg), sale_days(both.get(key, firm[key]), day, cfg)
            if not a and b:
                gained += 1                                       # a figure only because offers were counted
            if da < 3 <= db:
                thin += 1                                         # lifted from under three sale days to three or more
            if a and b:
                same.append((day, a, b, actual, db > da))
        held = [x for x in same if x[0] > cut]
        moved = [x for x in held if x[4]]                         # checkpoints where offers added at least one sale day
        out["langs"][lang] = {
            "held_out": {"firm only": op.score([(a, act) for _d, a, _b, act, _m in held]),
                         "with offers": op.score([(b, act) for _d, _a, b, act, _m in held])},
            "held_out_where_offers_added_days": {"firm only": op.score([(a, act) for _d, a, _b, act, _m in moved]),
                                                 "with offers": op.score([(b, act) for _d, _a, b, act, _m in moved])},
            "checkpoints": len(same), "figure_only_with_offers": gained, "lifted_to_3_sale_days": thin}
    firm_n = sum(len(v) for v in firm.values())
    out["sales"] = {"firm": firm_n, "offers": sum(len(v) for v in both.values()) - firm_n,
                    "cards_with_firm_sales": len(firm), "cards_with_only_offers": len(set(both) - set(firm))}
    return out


def offers_price_test(here, today, cfg, log=lambda *a: None):
    """The whole OneMate price (walk-forward) built with and without accepted offers, on the same checkpoints, both
    scored against firm sales. The switch itself is market_config.json > onemate_price > count_offers."""
    may = tuple(s for s in ("sold", "tcg") if s in ((cfg.get("sources") or {}).get("en") or op.SOURCES))
    res = {}
    for name, flag in (("firm only", False), ("with offers", True)):
        data = op.Data(here, today, log=log, offers=flag)
        wf = op.walk_forward(data.level_rows(cfg), data.checkpoints(cfg), cfg, allowed=may)
        res[name] = {(x["row"]["key"], x["row"]["day"]): x for x in wf if x["blend"] and x["blend"].get("p")}
    both = sorted(set(res["firm only"]) & set(res["with offers"]))
    cut = split_day([(k, d, 0) for k, d in both])
    out = {"split_day": cut, "langs": {}}
    for lang in ("en", "ja"):
        mine = [c for c in both if op.lang_of(c[0]) == lang]
        out["langs"][lang] = {part: {name: op.score([(res[name][c]["blend"]["p"], res[name][c]["row"]["actual"]) for c in cs]) for name in res}
                              for part, cs in (("every checkpoint", mine), ("held out", [c for c in mine if c[1] > cut]))}
    return out


# --------------------------------------------------------------------------------------------------------------- 3. where
def kind_of(name, set_kind):
    """A card's kind from its catalogue name and its set: one of manga / sp / alt art / promo / regular."""
    tags = " ".join(re.findall(r"\(([^)]*)\)", name or "")).lower()
    if "manga" in tags:
        return "manga"
    if re.search(r"\bsp\b", tags):
        return "sp"
    if re.search(r"alternate art|parallel|full art", tags):
        return "alt art"
    if set_kind in ("promo", "event", "pre-release"):
        return "promo"
    return "regular"


def where_test(here, today, cfg, log=lambda *a: None):
    """The OneMate price as built (walk-forward), by A$ price band of what the card went on to sell for and by kind."""
    data = op.Data(here, today, log=log)               # as the price is built today (offers as the config says)
    rows, levels = data.checkpoints(cfg), data.level_rows(cfg)
    may = tuple(s for s in ("sold", "tcg") if s in ((cfg.get("sources") or {}).get("en") or op.SOURCES))
    res = [x for x in op.walk_forward(levels, rows, cfg, allowed=may) if x["blend"] and x["blend"].get("p")]
    fx = (data.cat.get("meta") or {}).get("fx") or 1.5
    sets = {str(s.get("id")): s.get("kind") for s in data.cat.get("sets") or []}
    meta = {"t:" + str(c[0]): (c[3], sets.get(str(c[1]))) for c in data.cat.get("cards") or [] if len(c) > 5}

    def band(usd):
        return next(label for top, label in AUD_BANDS if usd * fx < top)
    out = {"fx": fx, "langs": {}}
    for lang in ("en", "ja"):
        mine = [x for x in res if x["row"]["lang"] == lang]
        by_band, by_kind = collections.defaultdict(list), collections.defaultdict(list)
        for x in mine:
            pair = (x["blend"]["p"], x["row"]["actual"])
            by_band[band(x["row"]["actual"])].append(pair)
            if lang == "en":
                name, kind = meta.get(x["row"]["key"], ("", None))
                by_kind[kind_of(name, kind)].append(pair)
        out["langs"][lang] = {"all": op.score([(x["blend"]["p"], x["row"]["actual"]) for x in mine]),
                              "by_band": {label: op.score(by_band[label]) for _t, label in AUD_BANDS if by_band.get(label)},
                              "by_kind": {k: op.score(v) for k, v in sorted(by_kind.items())}}
    return out


# ----------------------------------------------------------------------------------------------------------- 4. australia
AU_MIN = 3              # Australian sales, and other sales, a printing needs before the two are compared


def australia_test(rows_by_key, asked, fx, window=90):
    """rows_by_key: {key: [(day ordinal, price, region)]} firm raw sales; asked: {key: the day au_sales.py asked}.
    Per printing: the middle of its Australian sales over the middle of its other sales, in the 90 days before it was
    asked about (sales outside that window were never checked, so they can't be called "not Australian").
    Above 1 = dearer in Australia. Never a multiplier to apply: a measurement of whether one is needed."""
    import datetime as dt
    per = []
    for key, day in asked.items():
        hi = dt.date.fromisoformat(day).toordinal()
        rows = [r for r in rows_by_key.get(key) or [] if hi - window < r[0] <= hi]
        au = [p for _d, p, reg in rows if reg == "AU"]
        rest = [p for _d, p, reg in rows if reg != "AU"]
        if len(au) >= AU_MIN and len(rest) >= AU_MIN:
            per.append({"key": key, "lang": op.lang_of(key), "au": len(au), "other": len(rest),
                        "ratio": statistics.median(au) / statistics.median(rest), "usd": statistics.median(rest)})

    def block(items):
        if not items:
            return {"n": 0}
        r = sorted(x["ratio"] for x in items)
        q = lambda f: round(r[min(len(r) - 1, int(f * (len(r) - 1) + 0.5))], 3)  # noqa: E731
        return {"n": len(r), "middle": round(statistics.median(r), 3), "low_quarter": q(0.25), "high_quarter": q(0.75),
                "dearer_in_australia": round(100 * sum(1 for x in r if x > 1) / len(r)),
                "australian_sales": sum(x["au"] for x in items), "other_sales": sum(x["other"] for x in items)}
    out = {"asked": len(asked), "compared": len(per), "langs": {}}
    for lang in ("en", "ja"):
        mine = [x for x in per if x["lang"] == lang]
        by = collections.defaultdict(list)
        for x in mine:
            by[next(label for top, label in AUD_BANDS if x["usd"] * fx < top)].append(x)
        out["langs"][lang] = {"all": block(mine), "by_band": {label: block(by[label]) for _t, label in AUD_BANDS if by.get(label)}}
    return out


def load_regions(here=HERE, today=None):
    """{key: [(day, price, region)]} firm raw sales, through the price's own printing-safety rules."""
    import market_intel as mi
    import market_value as mv
    import datetime as dt
    cat = op._load(os.path.join(here, "market_catalog.json"), {}) or {}
    jp = op._load(os.path.join(here, "jp_catalog.json"), {}) or {}
    keep, _amb = mi.resolved(mi.Ledger(here, cat, jp, today=today or dt.date.today()).load_all())
    raw = mv.norm_grade("Raw")
    return {key: [(r["day"].toordinal(), float(r["price"]), r.get("region")) for r in rows
                  if r.get("day") and r.get("price") and not r.get("offer") and mv.norm_grade(r.get("grade")) == raw]
            for key, rows in keep.items() if "|" not in key and op.lang_of(key)}


# ---------------------------------------------------------------------------------------------------------------- output
def _line(name, s):
    if not s.get("n"):
        return f"      {name:<40} no checkpoints"
    return (f"      {name:<40} n={s['n']:<5} off by {s['mae']:>5}% (middle)  average {s['mean']:>5}%  runs {s['bias']:+}%  "
            f"too high {s['over']}% of the time  within 5/10/20%: {s['w5']}/{s['w10']}/{s['w20']}")


def run(here=HERE, today=None, log=print):
    import datetime as dt
    today = today or dt.date.today()
    cfg = op.config(here)
    op.CFG = cfg
    firm, both, _cat = load_sales(here, today)
    t = today.toordinal()
    rep = {"built": today.isoformat(), "figure": figure_test(firm, t, cfg), "offers": offers_test(firm, both, t, cfg),
           "offers_price": offers_price_test(here, today, cfg), "where": where_test(here, today, cfg)}
    asked = {k: v["at"] for k, v in ((op._load(os.path.join(here, "au_lookups.json"), {}) or {}).get("cards") or {}).items() if v.get("at")}
    rep["australia"] = australia_test(load_regions(here, today), asked, rep["where"]["fx"]) if asked else {"asked": 0, "compared": 0, "langs": {}}
    log(f"OneMate price experiments, {rep['built']}. Nothing is changed by this.")
    log(f"\n1. The sales figure ({rep['figure']['checkpoints']} checkpoints every rule can price)")
    for lang, blk in rep["figure"]["langs"].items():
        for part, table in blk["table"].items():
            if any(s.get("n") for s in table.values()):
                log(f"  {lang}, {part}")
                for name, s in table.items():
                    log(_line(name, s))
        v = blk["verdict"]
        if v:
            log(f"  {lang}: best on the earlier part: \"{v['chosen']}\". On the held-out part it is {abs(v['held_out_gain'])} points "
                f"{'better' if v['held_out_gain'] >= 0 else 'worse'} than the rule in use (n={v['n']}): "
                f"{'a win' if v['wins'] else 'no reason to change'}.")
    o = rep["offers"]
    log(f"\n2. Accepted offers ({o['sales']['firm']} firm sales, {o['sales']['offers']} accepted offers; "
        f"{o['sales']['cards_with_only_offers']} printings have offers only)")
    for lang, blk in o["langs"].items():
        log(f"  {lang}: {blk['checkpoints']} checkpoints; a figure only with offers: {blk['figure_only_with_offers']}; "
            f"lifted to 3+ sale days: {blk['lifted_to_3_sale_days']}")
        for title, key in (("held out, every checkpoint", "held_out"), ("held out, where offers added a sale day", "held_out_where_offers_added_days")):
            log(f"    {title}")
            for name, s in blk[key].items():
                log(_line(name, s))
    log("  the whole OneMate price, built each way and scored against firm sales")
    for lang, blk in rep["offers_price"]["langs"].items():
        for part, table in blk.items():
            if any(s.get("n") for s in table.values()):
                log(f"    {lang}, {part}")
                for name, s in table.items():
                    log(_line(name, s))
    log("\n3. The OneMate price as built, by what the card went on to sell for and by kind")
    for lang, blk in rep["where"]["langs"].items():
        log(f"  {lang}")
        log(_line("all", blk["all"]))
        for label, s in blk["by_band"].items():
            log(_line(label, s))
        for label, s in blk["by_kind"].items():
            log(_line(label, s))
    au = rep["australia"]
    log(f"\n4. Australian sales against the same card's other sales ({au['asked']} cards asked about, {au['compared']} with {AU_MIN}+ of each)")
    if not au["asked"]:
        log("  not run yet: au_sales.py hasn't asked about any card")
    for lang, blk in au["langs"].items():
        for label, s in [("all", blk["all"])] + list(blk["by_band"].items()):
            if s.get("n"):
                log(f"  {lang} {label:<12} {s['n']:>4} cards: Australian middle is {s['middle']:.2f}x the others' (half of cards between "
                    f"{s['low_quarter']:.2f}x and {s['high_quarter']:.2f}x); dearer in Australia on {s['dearer_in_australia']}% of cards "
                    f"({s['australian_sales']} Australian sales, {s['other_sales']} others)")
    return rep


def main():
    a = argparse.ArgumentParser()
    a.add_argument("--json", help="also save the numbers to this file")
    a = a.parse_args()
    rep = run()
    if a.json:
        with open(a.json, "w", encoding="utf-8") as f:
            json.dump(rep, f, indent=1, sort_keys=True)
            f.write("\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())

"""What happens to the OneMate price when a source goes quiet (2 Jan 2027)? Prints, writes nothing.

    python omp_outage_test.py

Every weekly checkpoint where a card had both its own sales and a TCGplayer figure, now and a week before. One source is
taken away "today", and three ways of carrying on are compared with the price as it is, each using only what was known
that day (the same walk-forward model as the price itself):
  remaining only   the other source on its own: what the price did before the outage guard
  like for like    last week's price, moved by as much as the remaining source moved (onemate_price.bridge)
Scored on how close each lands to the sales of the next two weeks, and on how far the price moved in that week: a move
the market didn't make is the harm an outage does. Then: how much worse is a TCGplayer figure used N days late?
"""
import math
import statistics
import sys

import onemate_price as op


def run(log=print):
    cfg = op.CFG = op.config()
    data = op.Data(log=lambda *_a: None)
    rows, levels = data.checkpoints(cfg), data.level_rows(cfg)
    days = sorted({r["day"] for r in rows})
    out = []
    for day in days:
        train = [r for r in rows if r["day"] + cfg["horizon_days"] <= day]
        if len(train) < cfg["min_train"]:
            continue
        model = op.fit([r for r in levels if r["day"] <= day], train, cfg)
        for r in rows:
            if r["day"] != day or not r.get("tcg") or not r.get("sold"):
                continue
            prev = data.comps(r["key"], day - 7)
            if not prev.get("sold") or not prev.get("tcg"):
                continue

            def price(c, allowed):
                return (op.predict(c, r["lang"], model, cfg, allowed) or {}).get("p")
            full, was = price(r, ("sold", "tcg")), price(prev, ("sold", "tcg"))
            for gone, rest in (("tcg", ("sold",)), ("sold", ("tcg",))):
                left, left_was = price(r, rest), price(prev, rest)
                if None not in (full, was, left, left_was):
                    out.append((gone, {"as it is": full, "remaining only": left, "like for like": was * left / left_was}, was, r["actual"]))
    report = {}
    for gone in ("tcg", "sold"):
        x = [q for q in out if q[0] == gone]
        report[gone] = {"n": len(x)}
        log(f"{op.LABEL[gone]} goes quiet: {len(x)} checkpoints")
        for way in ("as it is", "remaining only", "like for like"):
            miss = statistics.median(abs(q[1][way] / q[3] - 1) * 100 for q in x)
            move = [abs(math.log(q[1][way] / q[2])) * 100 for q in x]
            report[gone][way] = (round(miss, 1), round(statistics.median(move), 1), round(100 * sum(m > 10 for m in move) / len(x)))
            log(f"   {way:<15} off by {miss:5.1f}%   moved {statistics.median(move):4.1f}% in the week   over 10%: {report[gone][way][2]}% of cards")
    log("A TCGplayer figure used late (English, the newer half of the checkpoints):")
    for late in (0, 7, 14, 28):
        errs = []
        for r in rows:
            v = op.at(data.tcg.get(r["key"]), r["day"] - late) if r["lang"] == "en" and r["day"] >= days[len(days) // 2] else None
            if v:
                errs.append(abs(v / r["actual"] - 1) * 100)
        report[f"late {late}"] = round(statistics.median(errs), 1)
        log(f"   {late:>2} days late: off by {statistics.median(errs):.1f}%  (n={len(errs)})")
    return report


if __name__ == "__main__":
    run()
    sys.exit(0)

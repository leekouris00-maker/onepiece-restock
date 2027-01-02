"""The price engine before and after (2 Jan 2027), on the same saved sales. Offline; writes only its own report.

    python audit/price-trust/compare.py [--ref origin/master] [--out audit/price-trust/benchmark.md]

The old engine is the code at --ref, read with `git show` into a temporary folder and run on this folder's data files, so
both see identical sales. Every past price uses only what was known on its day; it is scored against the middle of the
card's sale days in the next 14 days. A method that prices fewer cards can look better for that alone, so the table
that counts is the one where both price the same card on the same day against the same outcome.
"""
import argparse
import collections
import contextlib
import importlib.util
import io
import json
import os
import statistics
import subprocess
import sys
import tempfile

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
CODE = ("onemate_price", "market_intel", "market_value", "sealed_sales", "source_log")


def run(folder):
    """walk-forward results of the engine whose code is in `folder`, on ROOT's data: {(key, day): (price, row)}, its Data"""
    saved, path = {m: sys.modules.pop(m, None) for m in CODE + ("price_confidence",)}, list(sys.path)
    sys.path.insert(0, folder)
    try:
        spec = importlib.util.spec_from_file_location("onemate_price", os.path.join(folder, "onemate_price.py"))
        op = importlib.util.module_from_spec(spec)
        sys.modules["onemate_price"] = op
        spec.loader.exec_module(op)
        cfg = op.CFG = op.config(ROOT)
        with contextlib.redirect_stdout(io.StringIO()):
            data = op.Data(ROOT)
        rows, levels = data.checkpoints(cfg), data.level_rows(cfg)
        out = {}
        for x in op.walk_forward(levels, rows, cfg):
            b = x["blend"]
            out[(x["row"]["key"], x["row"]["day"])] = ((b or {}).get("p"), x["row"], x["display"])
        return op, data, out
    finally:
        sys.path[:] = path
        for m in CODE + ("price_confidence",):
            sys.modules.pop(m, None)
            if saved.get(m):
                sys.modules[m] = saved[m]


def line(name, pairs, op):
    s = op.score(pairs)
    return f"| {name} | " + (f"{s['n']} | {s['mae']}% | {s['mean']}% | {s['bias']:+}% | {s['w10']}% | {s['w20']}% |" if s.get("n") else "0 | | | | | |")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--ref", default="origin/master")
    ap.add_argument("--out", default=os.path.join(ROOT, "audit", "price-trust", "benchmark.md"))
    a = ap.parse_args()
    sys.path.insert(0, ROOT)
    with tempfile.TemporaryDirectory() as tmp:
        for m in CODE:
            with open(os.path.join(tmp, m + ".py"), "w", encoding="utf-8") as f:
                f.write(subprocess.run(["git", "show", f"{a.ref}:{m}.py"], cwd=ROOT, check=True, capture_output=True, text=True).stdout)
        _o, old_data, old = run(tmp)
    op, data, new = run(ROOT)
    cat = json.load(open(os.path.join(ROOT, "market_catalog.json"), encoding="utf-8"))
    info = {"t:" + str(c[0]): (c[5], str(c[4] or ""), str(c[3] or "")) for c in cat["cards"]}
    sealed = {k for k, v in info.items() if v[0] == "sealed"}
    head = "| | Prices checked | Typical miss | Average miss | Runs | Within 10% | Within 20% |\n|---|---|---|---|---|---|---|"
    out = ["# Price engine: before and after", "", f"Data as saved {data.today.isoformat()}. Old engine: `{a.ref}`. Made by `python audit/price-trust/compare.py`.", "",
           "Typical miss = the middle one, either direction. Runs = the direction, plus means too high. Each price uses only what was",
           "known on its day and is scored on the card's next 14 days of sales. Checks are weekly and overlap, so they are not independent.", ""]
    for lang, title in (("en", "English"), ("ja", "Japanese")):
        o = {k: v for k, v in old.items() if v[1]["lang"] == lang and k[0] not in sealed}
        n = {k: v for k, v in new.items() if v[1]["lang"] == lang}
        both = [k for k in o if k in n and o[k][0] and n[k][0]]
        same = [k for k in both if abs(o[k][1]["actual"] - n[k][1]["actual"]) < 1e-9]
        gone = [k for k in o if o[k][0] and not (n.get(k) or (None,))[0]]
        out += [f"## {title}", "", "### The same cards on the same days (the fair comparison)", "", head,
                line("Old engine", [(o[k][0], o[k][1]["actual"]) for k in same], op), line("New engine", [(n[k][0], n[k][1]["actual"]) for k in same], op),
                line("What the card page shows today", [(n[k][2], n[k][1]["actual"]) for k in same if n[k][2]], op)]
        if lang == "en":
            out.append(line("TCGplayer alone", [(n[k][1]["tcg"]["v"], n[k][1]["actual"]) for k in same if n[k][1].get("tcg")], op))
        out += ["", "### Prices the new engine no longer gives (sealed products apart)", "", head, line("What the old engine said for them", [(o[k][0], o[k][1]["actual"]) for k in gone], op), "",
                f"{len(gone)} of {sum(1 for v in o.values() if v[0])} past prices, on {len({k[0] for k in gone})} cards.", ""]

        def cut(name, of):
            by = collections.defaultdict(list)
            for k, v in n.items():
                if v[0]:
                    by[of(k[0], v[1])].append((v[0], v[1]["actual"]))
            return ["### " + name, "", head] + [line(str(g), by[g], op) for g in sorted(by, key=str)] + [""]
        fx = float(cat["meta"]["fx"])
        out += cut("New engine by price (A$, what it went on to sell for)", lambda k, r: next(t for lim, t in ((5, "1. under 5"), (20, "2. 5 to 20"), (50, "3. 20 to 50"), (100, "4. 50 to 100"), (500, "5. 100 to 500"), (9e9, "6. 500 and up")) if r["actual"] * fx < lim))
        out += cut("New engine by days with a sale", lambda k, r: next(t for lim, t in ((3, "1 or 2"), (6, "3 to 5"), (16, "6 to 15"), (999, "over 15")) if (r.get("sold") or {"days": 0})["days"] < lim))
        if lang == "en":
            out += cut("New engine by rarity", lambda k, r: "DON!!" if info[k][0] == "don" else info[k][1] or "none given")
    s_old = [(v[0], v[1]["actual"]) for k, v in old.items() if k[0] in sealed and v[0]]
    was = sum(1 for k in old_data.sales if k in sealed)
    out += ["## Sealed products", "", head, line("Old engine, scored on the same unread sales", s_old, op), "",
            f"{was} sealed products had a price resting on sales whose titles nobody had read (packs, cases, Japanese boxes and single cards among them). "
            f"Now a sealed sale counts only after its own title check; {sum(1 for k in data.sales if k in sealed)} products have such sales so far, and they fill up as the daily job looks them up again.", ""]
    with open(a.out, "w", encoding="utf-8") as f:
        f.write("\n".join(out))
    print("\n".join(out))
    return 0


if __name__ == "__main__":
    sys.exit(main())

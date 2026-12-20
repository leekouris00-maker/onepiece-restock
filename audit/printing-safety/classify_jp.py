"""Every Japanese Deal Checker price the 19 Dec 2026 code showed, classified against today's table (20 Dec 2026).

Builds the "before" table with the code of commit 6ab0d99 (the last one before the printing-safety work) on the data
files as they are now, compares it with deal_check.json, and writes jp_price_classification.md. Offline.

    python audit/printing-safety/classify_jp.py            (from the repository root; needs git)
"""
import collections
import json
import os
import subprocess
import sys
import tempfile

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
BEFORE = "6ab0d99"
DATA = ("market_catalog.json", "ebay_value.json", "jp_catalog.json", "top_pick_checks.json")
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "jp_price_classification.md")
ORDER = ("Kept", "Safely recoverable (restored)", "Requires additional evidence", "Incorrectly pooled", "Genuinely unavailable")


def before_table():
    """deal_check_data.build() of the old code, on the sold prices as they were before the quarantine."""
    d = tempfile.mkdtemp()
    tar = subprocess.run(["git", "-C", ROOT, "archive", BEFORE, "--", "*.py", "ebay_comps.json", "ebay_sold", "ebay_checked_sold.json"], capture_output=True, check=True).stdout
    subprocess.run(["tar", "-x", "-C", d], input=tar, check=True)
    for f in DATA:
        os.symlink(os.path.join(ROOT, f), os.path.join(d, f))
    code = "import json,deal_check_data as d; print(json.dumps(d.build()['cards']))"
    return json.loads(subprocess.run([sys.executable, "-c", code], cwd=d, capture_output=True, text=True, check=True).stdout)


def main():
    sys.path.insert(0, ROOT)
    import checked_sold
    import printing_identity as pid
    a, b = before_table(), json.load(open(os.path.join(ROOT, "deal_check.json"), encoding="utf-8"))["cards"]
    ident = pid.load(ROOT)
    held = json.load(open(os.path.join(ROOT, pid.QUARANTINE), encoding="utf-8"))["items"]
    blocked = checked_sold.mixed_artwork(json.load(open(os.path.join(ROOT, "ebay_value.json"), encoding="utf-8")))
    was = {k for k in a if k.startswith("ja|") and a[k][3]}
    now = {k for k in b if k.startswith("ja|") and b[k][3]}
    by_card = collections.defaultdict(list)
    for k in now:
        by_card[b[k][0]].append(k)
    rows, n = [], collections.Counter()
    for k in sorted(was):
        _, num, tg = k.split("|")
        r, old = ident.resolve("ja", num, [t for t in tg.split(",") if t]), a[k]
        if k in now:
            cat, note = "Kept", "same key"
        elif old[0] and by_card.get(old[0]):
            cat, note = ORDER[1], "now under its catalogue words: " + by_card[old[0]][0]
        elif k in blocked:
            cat, note = ORDER[3], "listing photos under these words show different printings"
        elif r.why == "multiple":
            cat, note = ORDER[3], f"these words fit {len(r.candidates)} printings: " + ", ".join(c[2:] for c in r.candidates[:5])
        elif r.key and r.key in held:
            cat, note = ORDER[2], f"{r.key[2:]}: its sales are on hold ({held[r.key]['why']})"
        elif r.key:
            cat, note = ORDER[4], f"{r.key[2:]}: fewer than 3 verified sales in 90 days"
        elif ident.ja.get(num):
            cat, note = ORDER[2], f"no catalogue printing of {num} has these words ({len(ident.ja[num])} printings listed)"
        else:
            cat, note = ORDER[4], "number not in the Japanese catalogue"
        n[cat] += 1
        rows.append((k, old[3][0], old[3][1], cat, note))
    new = sorted(now - was)
    md = ["# Japanese Deal Checker prices: every price shown on 19 Dec 2026, classified", "",
          f"Made by `audit/printing-safety/classify_jp.py` on the saved data. \"Before\" = the table the code of {BEFORE} builds (pooled).", "",
          "| Class | Prices |", "|---|---|"] + [f"| {c} | {n[c]} |" for c in ORDER]
    md += [f"| **Total shown before** | **{len(was)}** |",
           f"| Shown now | {len(now)} ({len(now & was)} of the old keys + {len(new)} printings that had no key of their own before) |", ""]
    for c in ORDER[1:]:
        md += [f"## {c} ({n[c]})", "", "| Key (language, number, words) | Old price A$ | Old sales | Why |", "|---|---|---|---|"]
        md += [f"| `{k}` | {p} | {s} | {note} |" for k, p, s, cat, note in rows if cat == c] + [""]
    md += [f"## New: printings priced under their own catalogue words ({len(new)})", "", "| Key | Catalogue printing | A$ | Sales |", "|---|---|---|---|"]
    md += [f"| `{k}` | {b[k][0]} | {b[k][3][0]} | {b[k][3][1]} |" for k in new]
    with open(OUT, "w", encoding="utf-8") as f:
        f.write("\n".join(md) + "\n")
    print({c: n[c] for c in ORDER}, "before", len(was), "now", len(now), "new", len(new))


if __name__ == "__main__":
    main()

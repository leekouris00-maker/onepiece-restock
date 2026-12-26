"""Offline eligibility report, never publishes, downloads or sends anything."""
import collections
import json
from pathlib import Path
import top_pick as tp


def main():
    root = Path(__file__).resolve().parent

    def read(name):
        return json.loads((root / name).read_text(encoding="utf-8"))

    feed = read("ebay_value.json")
    cat = read("market_catalog.json")
    comps = tp.load_comps(str(root))
    saved = read("top_pick_checks.json")
    checks = saved["checks"]
    now = feed["updated"]
    rows = tp.catalog_rows(cat)
    print("Retained feed", now, len(feed["items"]))
    print("Set files available", len(list((root / "ebay_sold").glob("*.json"))))
    for tier in (1, 2):
        counts = collections.Counter()
        for x in feed["items"]:
            if x.get("gone"):
                counts["gone"] += 1
                continue
            score, reason = tp.assess(x, tier, rows, comps, cat["meta"]["fx"], now, checks=checks)
            counts["eligible for live verification" if score is not None else reason] += 1
        print("Tier", tier, "first rejection per retained listing", counts.most_common(12))
    print("Candidates before live verification", len(tp.ranked(feed["items"], cat, comps, now, checks=checks)))
    for x in sorted((saved.get("withheld") or {}).values(), key=lambda v: -v["at"])[:20]:
        print(f"  held back at {x['stage']}: {x['num']} A${x['total']} x{x['times']}: {x['why']}")
    print("No live checks performed. Saved aggregates alone cannot verify any pick.")


if __name__ == "__main__":
    main()

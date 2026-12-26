"""Algorithm versions (upgrade 6B, 20 Dec 2026): one place that names the version of each moving part, so every
recommendation and every pipeline run can say which rules produced it and performance can be compared by version.

    python algo_versions.py            print the versions in force
    python algo_versions.py --sync     also record them in Supabase (algorithm_versions), first seen once each

BUMP A NUMBER HERE WHEN THE PART'S BEHAVIOUR CHANGES, in the same commit, with a line in NOTES. A larger number of
recommendations is not an improvement on its own: compare versions on the owner page by outcome, not by volume.
Where a part already carries its own version number, that number is read from it so the two can't drift.
"""
import argparse
import datetime as dt
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

COMPONENTS = {
    "printing_matcher": "Printing matcher (title, version words and catalogue)",
    "image_matcher": "Image matcher (listing photo against OneMate's card pictures)",
    "valuation_engine": "Valuation engine (market_value.py)",
    "deal_checker": "Deal Checker",
    "top_pick": "Top Pick scoring and evidence check",
    "solid_value": "Solid Value scoring",
    "alerts": "Intelligent alerts",
}
# parts with no version number of their own yet
FIXED = {"printing_matcher": 4, "image_matcher": 2, "solid_value": 2, "alerts": 1}
NOTES = {
    "printing_matcher": "4: conflicting proof for a shared transaction holds both printings (22 Dec 2026)",
    "image_matcher": "2: the scanner's matcher has the say over the older point count (19 Dec 2026)",
    "valuation_engine": "2: per-sale printing proof, dated observations below three sales, first-seen replay (22 Dec 2026)",
    "deal_checker": "1: rules file deal_check.json v1 (16 Dec 2026)",
    "top_pick": "4: 7-day window, value capped at the next cheapest copy instead of refused (27 Dec 2026)",
    "solid_value": "2: filter offers and thin detailed sale rows (22 Dec 2026)",
    "alerts": "1: intelligent alerts (upgrade 5, 20 Dec 2026)",
}
TOP_PICK_EVIDENCE = 4            # pick_evidence.py stamps the same number on each pick as evidence_version


def current(here=HERE):
    """{component: version number} in force now."""
    v = dict(FIXED)
    import market_value as mv
    v["valuation_engine"] = int(mv.ENGINE_VERSION)
    try:
        with open(os.path.join(here, "deal_check.json"), encoding="utf-8") as f:
            v["deal_checker"] = int((json.load(f) or {}).get("v") or 1)
    except (OSError, ValueError, TypeError):
        v["deal_checker"] = 1
    v["top_pick"] = TOP_PICK_EVIDENCE
    return v


def stamp(here=HERE):
    """A short text form for a record: 'printing_matcher=3 image_matcher=2 ...' as a dict of strings."""
    return {k: f"v{n}" for k, n in sorted(current(here).items())}


def rows(here=HERE, now=None):
    now = (now or dt.datetime.now(dt.timezone.utc)).isoformat(timespec="seconds")
    return [{"component": k, "version": f"v{n}", "label": COMPONENTS[k], "notes": NOTES.get(k), "first_seen": now}
            for k, n in sorted(current(here).items())]


def sync(sb=None, log=print, here=HERE):
    """Record each (component, version) once; a version already known keeps its first-seen time. Never raises."""
    try:
        if sb is None:
            if not os.environ.get("SUPABASE_URL") or not os.environ.get("SUPABASE_SERVICE_KEY"):
                return False
            import push_alerts as pa
            sb = pa.sb
        sb("POST", "algorithm_versions?on_conflict=component,version", rows(here), prefer="resolution=ignore-duplicates,return=minimal")
        return True
    except Exception as e:  # noqa: BLE001
        log(f"::notice::algorithm versions not saved ({type(e).__name__}: {str(e)[:140]})")
        return False


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--sync", action="store_true")
    a = ap.parse_args()
    for r in rows():
        print(f"{r['component']:<18} {r['version']:<4} {r['notes']}")
    if a.sync:
        print("saved" if sync() else "not saved (no database secrets, or the SQL hasn't been run)")
    return 0


if __name__ == "__main__":
    sys.exit(main())

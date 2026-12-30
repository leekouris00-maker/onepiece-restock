"""Deal rejection analytics (upgrade 6, 20 Dec 2026): why hundreds of listings can end as zero deals.

Counting only. Nothing here decides anything: ebay_value.py makes exactly the same choices with or without it, and
no rule is loosened to make the numbers look better. Two views are kept:

  intake   every listing this run's eBay searches returned, and the first check that stopped each one, on the way
           from "retrieved" to "kept in the good-value feed".
  feed     every listing in the feed after the run: is it a Top Pick, Solid value, on the board, or what stops it?
           The first reason is the Top Pick rules' own first rejection (top_pick.assess, tier 2); "all reasons" adds
           what the photo check and the listing checks say about the same listing.

Reason codes (REASONS) are the owner's list from the upgrade brief, plus a few the pipeline has that the brief
didn't name. Each count keeps up to EXAMPLES example listings (id, title, price, the pipeline's own words).

    python deal_funnel.py            print the feed view of the saved ebay_value.json (offline; writes nothing)

Saved by ebay_value.py to Supabase (deal_funnel_days, owner only), one row a day: intake counts added up over the
day's runs, the feed view of the latest run. Without the database secrets it only prints.
"""
import collections
import datetime as dt
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

EXAMPLES = 3
STAGES = (("retrieved", "Retrieved"), ("parsed", "Successfully parsed"), ("numbered", "Matched to a card number"),
          ("printing", "Matched to an exact printing"), ("kept", "Kept as good value"))
REASONS = {
    "language": "Rejected for language", "condition": "Rejected for condition", "grading": "Rejected for grading",
    "bundle": "Rejected for bundles", "postage": "Rejected for missing postage", "artwork": "Rejected for ambiguous artwork",
    "no_sales": "Rejected for missing sales evidence", "stale": "Rejected for stale data",
    "savings": "Rejected for insufficient savings", "profit": "Rejected for insufficient estimated profit",
    "seller": "Rejected for seller requirements",
    # not in the brief, but real stops in the pipeline:
    "no_number": "No single card number in the title", "no_printing": "Card number didn't match one exact printing",
    "low_value": "Card worth too little to be a deal", "too_cheap": "Too cheap to trust", "not_card": "Not a genuine single card",
    "price": "No Australian-dollar price", "falling": "Price falling", "gone": "Sold or ended", "other": "Other",
    # upgrade 6B (20 Dec 2026): finer names for stops that used to share a code
    "proxy": "Suspected proxy or custom card", "dispersion": "Rejected for prices too spread out",
    "photo_unsure": "Photo match inconclusive", "owner_rejected": "Rejected by the owner",
}
ACCEPTED = {"top": "Accepted as Top Pick", "solid": "Accepted as Solid Value", "board": "On the deals board (lower tier)",
            "eligible": "Passes the rules, waiting for a live check", "pending": "Waiting for the owner's approval"}

# top_pick.assess / verify wording -> reason code (first match wins)
ASSESS = (
    (r"photo shows another version|photo can't tell it from|artwork", "artwork"),
    (r"^title says '(used|wear|worn|scuff|stain|dirty|played|damage)", "condition"),
    (r"^title says '(pre-?order|presale)", "stale"),
    (r"^title says", "condition"),
    (r"too cheap to trust", "too_cheap"),
    (r"postage not shown", "postage"),
    (r"language not confirmed", "language"),
    (r"seller feedback|new seller", "seller"),
    (r"listed over \d+ hours ago", "stale"),
    (r"too spread", "dispersion"),
    (r"too few Japanese copies|needs \d+\+ eBay sales|nothing to value it on|no price history|"
     r"recent sales too spread out|nothing selling|not enough to go on", "no_sales"),
    (r"card not in the catalog|name doesn't match|differs between the title|reprint|a different version", "no_printing"),
    (r"price falling", "falling"),
    (r"card not worth enough", "low_value"),
    (r"saving too small|not far enough under|not under|priced at or above|not a candidate", "savings"),
    (r"profit|resale", "profit"),
)
TRUST = {"going": "savings", "over": "savings", "cheap": "too_cheap", "nosales": "no_sales", "photo": "artwork",
         "lang": "language", "post": "postage", "seller": "seller"}


def reason_of(text):
    t = str(text or "")
    for rx, code in ASSESS:
        if re.search(rx, t, re.I):
            return code
    return "other"


def _eg(item, words=None):
    return {"id": str(item.get("id") or item.get("itemId") or ""), "title": str(item.get("title") or "")[:110],
            "total": item.get("total"), "num": item.get("num"), "lang": item.get("lang"), "why": str(words or "")[:140] or None}


class Funnel:
    def __init__(self):
        self.stages = collections.Counter()
        self.first = collections.Counter()
        self.all = collections.Counter()
        self.words = {}
        self.examples = {}
        self._seen = set()
        self.hits = 0                # every search result, repeats inside the run included
        self.first_of = {}           # listing id -> the first reason that stopped it (for the "never seen before" view)

    def new(self, item):
        """A listing the search returned: True the first time it is seen this run."""
        iid = str((item or {}).get("itemId") or (item or {}).get("id") or "")
        self.hits += 1
        if not iid or iid in self._seen:
            return False
        self._seen.add(iid)
        self.stages["retrieved"] += 1
        return True

    def stage(self, name):
        self.stages[name] += 1

    def reject(self, item, reasons, words=None):
        """reasons: [code, ...] in the pipeline's order: the first is what stopped it, all are counted as applicable."""
        reasons = [r if r in REASONS else "other" for r in reasons] or ["other"]
        first = reasons[0]
        self.first[first] += 1
        self.first_of.setdefault(str((item or {}).get("itemId") or (item or {}).get("id") or ""), first)
        for r in dict.fromkeys(reasons):
            self.all[r] += 1
        if words:
            self.words.setdefault(first, collections.Counter())[str(words)[:80]] += 1
        eg = self.examples.setdefault(first, [])
        if len(eg) < EXAMPLES:
            eg.append(_eg(item, words))

    def to_json(self):
        return {"stages": dict(self.stages), "first": dict(self.first), "all": dict(self.all),
                "words": {k: dict(v.most_common(5)) for k, v in self.words.items()}, "examples": self.examples}


def basics_why(item, junk_parts, seller_ok, cost):
    """Why ebay_value.basics() returns None for a search result: every reason that applies, in its own order.
    junk_parts(title) -> the title checks that fire (codes), seller_ok(item) -> bool, cost(item) -> tuple or None."""
    out = []
    title = str(item.get("title") or "")
    if not title:
        out.append("other")
    if item.get("itemGroupType") or item.get("itemGroupHref"):
        out.append("bundle")                       # one listing, several variations: no single card or price
    out += junk_parts(title)
    if not seller_ok(item):
        out.append("seller")
    c = cost(item)
    if c is None:
        out.append("price")
    elif c[1] is None:
        out.append("postage")                      # not a stop on its own here (a guess is used); counted as applicable
    return out or ["other"]


def feed_view(out, cat, comps, checks, now, reviews=None):
    """The saved feed, listing by listing: accepted (and as what), or the Top Pick rules' first rejection plus every
    other concern on record. Pure: reads `out` (ebay_value.json), changes nothing."""
    import top_pick as tp
    f = Funnel()
    rows = tp.catalog_rows(cat)
    fx = float((cat.get("meta") or {}).get("fx") or 1.5)
    pick = (out.get("pick") or {}).get("id")
    solid = {p.get("id") for p in out.get("solid") or []}
    board = {p.get("id") for p in out.get("board") or []}
    queue = {p.get("id") for p in out.get("queue") or []}
    acc = collections.Counter()
    for x in out.get("items") or []:
        f.stages["feed"] += 1
        if x.get("gone"):
            f.reject(x, ["gone"])
            continue
        if x["id"] == pick:
            acc["top"] += 1
            continue
        if x["id"] in ((reviews or {}).get("rejected") or ()):
            f.reject(x, ["owner_rejected"], "you rejected this listing")
            continue
        score, why = None, "not a candidate"
        for tier in (1, 2):
            score, why = tp.assess(x, tier, rows, comps, fx, now, None, checks)
            if score is not None:
                break
        extra = [TRUST[w] for w in ((x.get("tr") or {}).get("w") or []) if w in TRUST]
        pv = (x.get("pcheck") or {}).get("v")
        if pv in ("other", "unsure", "none"):
            extra.append("artwork" if pv == "other" else "photo_unsure")
        if x["id"] in solid:
            acc["solid"] += 1
        elif x["id"] in board:
            acc["board"] += 1
        elif score is not None:
            acc["pending" if x["id"] in queue else "eligible"] += 1
        else:
            f.reject(x, [reason_of(why)] + extra, why)
    j = f.to_json()
    j["accepted"] = dict(acc)
    return j


def populations(funnel, out, now, new_ids=None):
    """The four populations of one run, kept apart so no percentage mixes them (upgrade 6B):
      results        every search result, repeats inside the run included
      duplicates     the same listing returned again by another search in the same run
      unique         different listings the run's searches returned
      new            of those, never returned by any earlier run (None when the database couldn't say)
      seen_before    of those, returned by an earlier run as well: looked at again, not a new listing
      feed / feed_new / feed_retained   listings in the saved feed after the run: found this run, or kept from before
      first_new      the first-stop counts for the never-seen-before listings only (None when "new" is unknown)"""
    unique = len(funnel._seen)
    items = (out or {}).get("items") or []
    fresh = sum(1 for x in items if (x.get("found") or 0) >= now)
    pop = {"results": funnel.hits, "duplicates": funnel.hits - unique, "unique": unique, "new": None, "seen_before": None,
           "feed": len(items), "feed_new": fresh, "feed_retained": len(items) - fresh, "first_new": None}
    if new_ids is not None:
        new_ids = set(new_ids) & funnel._seen
        first = collections.Counter(funnel.first_of[i] for i in new_ids if i in funnel.first_of)
        pop.update(new=len(new_ids), seen_before=unique - len(new_ids), first_new=dict(first))
    return pop


def run_row(funnel, out, feed, now, new_ids=None, usage=None, versions=None, took=None):
    """One pipeline run for Supabase (pipeline_runs): populations, where listings stopped, what was accepted and what
    the run used. usage: measured counts only ({"ebay_calls", "sold_calls", "photo_checks", ...})."""
    j = funnel.to_json()
    return {"run_at": dt.datetime.fromtimestamp(now, dt.timezone.utc).isoformat(), "job": "ebay-value",
            "populations": populations(funnel, out, now, new_ids), "stages": j["stages"], "first_stop": j["first"], "any_stop": j["all"],
            "examples": j["examples"], "accepted": (feed or {}).get("accepted") or {}, "feed_first": (feed or {}).get("first") or {},
            "usage": usage or {}, "versions": versions or {}, "seconds": round(took, 1) if took is not None else None}


def save_run(funnel, out, feed, now, usage=None, versions=None, took=None, log=print, sb=None):
    """Tell the database which listings this run saw (it answers which were never seen before), then save the run's
    row. Returns the row, or None when the database isn't set up. Never raises; saving twice keeps the first row."""
    try:
        if sb is None:
            if not os.environ.get("SUPABASE_URL") or not os.environ.get("SUPABASE_SERVICE_KEY"):
                return None
            import push_alerts as pa
            sb = pa.sb
        new_ids = None
        try:
            got = sb("POST", "rpc/funnel_seen", {"p_ids": sorted(funnel._seen)})
            new_ids = (got or {}).get("new") if isinstance(got, dict) else None
        except Exception as e:  # noqa: BLE001
            log(f"::notice::new-listing count not available ({type(e).__name__}: {str(e)[:120]})")
        row = run_row(funnel, out, feed, now, new_ids, usage, versions, took)
        sb("POST", "pipeline_runs?on_conflict=job,run_at", row, prefer="resolution=ignore-duplicates,return=minimal")
        return row
    except Exception as e:  # noqa: BLE001
        log(f"::notice::pipeline run not saved ({type(e).__name__}: {str(e)[:140]})")
        return None


def merge_day(old, intake, feed, run_at):
    """One day's row: intake counts add up over the day's runs; the feed view and examples are the latest run's."""
    old = old or {}
    prev = old.get("intake") or {}
    tot = {}
    for part in ("stages", "first", "all"):
        c = collections.Counter(prev.get(part) or {})
        c.update(intake.get(part) or {})
        tot[part] = dict(c)
    tot["examples"] = {**(prev.get("examples") or {}), **(intake.get("examples") or {})}
    tot["words"] = {**(prev.get("words") or {}), **(intake.get("words") or {})}
    return {"day": dt.datetime.fromtimestamp(run_at, dt.timezone.utc).date().isoformat(), "runs": int(old.get("runs") or 0) + 1,
            "intake": tot, "feed": feed, "updated_at": dt.datetime.fromtimestamp(run_at, dt.timezone.utc).isoformat()}


def save(intake, feed, run_at, log=print, sb=None):
    """Upsert today's row. Never raises."""
    try:
        if sb is None:
            if not os.environ.get("SUPABASE_URL") or not os.environ.get("SUPABASE_SERVICE_KEY"):
                return False
            import push_alerts as pa
            sb = pa.sb
        day = dt.datetime.fromtimestamp(run_at, dt.timezone.utc).date().isoformat()
        old = sb("GET", f"deal_funnel_days?select=day,runs,intake&day=eq.{day}") or []
        row = merge_day(old[0] if old else None, intake, feed, run_at)
        sb("POST", "deal_funnel_days?on_conflict=day", row, prefer="resolution=merge-duplicates,return=minimal")
        return True
    except Exception as e:  # noqa: BLE001
        log(f"::notice::deal funnel not saved ({type(e).__name__}: {str(e)[:140]})")
        return False


def text(view, title, total_key):
    total = (view.get("stages") or {}).get(total_key) or 0
    lines = [f"{title}: {total} listing(s)"]
    for k, label in STAGES:
        if k in (view.get("stages") or {}) and k != total_key:
            n = view["stages"][k]
            lines.append(f"  {label:<34} {n:>5}  {n / total * 100:5.1f}% of {total}" if total else f"  {label} {n}")
    for k, n in sorted((view.get("accepted") or {}).items(), key=lambda kv: -kv[1]):
        lines.append(f"  {ACCEPTED.get(k, k):<34} {n:>5}  {n / total * 100:5.1f}% of {total}" if total else f"  {k} {n}")
    for k, n in sorted((view.get("first") or {}).items(), key=lambda kv: -kv[1]):
        also = (view.get("all") or {}).get(k, n)
        lines.append(f"  {REASONS.get(k, k):<42} first {n:>5} ({n / total * 100:4.1f}% of {total}), applies to {also}" if total else f"  {k} {n}")
    return "\n".join(lines)


def main():
    import top_pick as tp
    def read(name, default=None):
        try:
            return json.load(open(os.path.join(HERE, name), encoding="utf-8"))
        except (OSError, ValueError):
            return default
    out = read("ebay_value.json", {})
    view = feed_view(out, read("market_catalog.json", {}), tp.load_comps(HERE), (read("top_pick_checks.json", {}) or {}).get("checks") or {},
                     out.get("updated") or 0)
    print(text(view, "Feed", "feed"))
    for k, egs in view["examples"].items():
        for e in egs[:1]:
            print(f"  e.g. {REASONS.get(k, k)}: {e['title']} (A${e['total']}) - {e['why']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

"""Offline replay and diagnostics for card matching, sold prices and the Deals pipeline (20 Dec 2026).

Phase 1 of the card-matching audit: measure before anything is changed. This reads the JSON files the scheduled jobs
already save (ebay_value.json, ebay_comps.json, ebay_sold/, top_pick_checks.json, ebay_checked_sold.json,
deal_check.json, the two catalogues) and runs the matching code AS IT IS over them.

It never calls eBay, CompsAPI, Supabase or any other service (sockets are refused while it runs), never writes to a
production data file, and changes no matching behaviour. Its only output is the report it prints and, with --out, a
Markdown and a JSON file in the folder you name.

Run from the repository root:
    python audit/replay.py                    # print the report
    python audit/replay.py --out audit/out    # also write baseline.md and baseline.json there

What it reports
  1. Deals funnel: retained feed listings -> candidates -> valued on sold evidence -> pass every rule -> published,
     for the board's rules, Solid value, Best right now and the Top pick.
  2. Why listings drop out: the FIRST rule that stops each listing (sequential, they add up to the total) and EVERY
     rule each listing fails (overlapping, they don't).
  3. Sold-price integrity: the same eBay sale saved under two different cards, cards priced with no title check,
     saved sales that today's check would reject, different cards sharing one pool of sales, entries whose sales
     read as more than one printing.
  4. Identity gaps in the catalogues: cards that titles alone cannot tell apart.

What it cannot see: the raw eBay search results (junk, duplicates, unrecognised cards and low-feedback sellers are
dropped before the feed is saved and are not counted anywhere yet), and the close look each run gives a few listings
(it needs live eBay calls). Both are named in the report.
"""
import argparse
import collections
import datetime
import json
import os
import re
import socket
import statistics
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, ROOT)


class _NoNetwork(socket.socket):
    def connect(self, *a, **k):
        raise RuntimeError("audit/replay.py is offline: it must not open a network connection")
    connect_ex = connect


def offline():
    """Refuse every outgoing connection for the rest of this process."""
    socket.socket = _NoNetwork


def load(name, default=None, root=ROOT):
    try:
        with open(os.path.join(root, name), encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {} if default is None else default


def sale_id(url):
    m = re.search(r"/itm/(?:[^/?]*/)?(\d{9,})", str(url or ""))
    return m.group(1) if m else None


# ------------------------------------------------------------------------------------------------ the Deals funnel
def reason_kind(why):
    """A rejection sentence from top_pick.solid / assess -> a short, countable reason."""
    w = str(why or "")
    table = [("title says", "title red flag (graded, damaged, lot, proxy, pre-order)"),
             ("too cheap to trust (the card alone", "too cheap to trust (card alone, before postage)"),
             ("too cheap to trust", "too cheap to trust"),
             ("postage not shown", "postage not shown"),
             ("language not confirmed", "language not confirmed"),
             ("photo shows another version", "photo shows another version"),
             ("printing not confirmed", "printing not confirmed"),
             ("seller feedback", "seller feedback"),
             ("listed over", "listing too old for this tier"),
             ("card not in the catalog", "card not in the catalogue"),
             ("card name doesn't match", "card name doesn't match the number"),
             ("price falling", "price falling"),
             ("no price history", "no price history"),
             ("not under TCGplayer market", "not under TCGplayer market"),
             ("too few Japanese copies", "too few Japanese copies to compare"),
             ("Japanese prices too spread", "Japanese asking prices too spread out"),
             ("not under the cheaper Japanese", "not under the cheaper Japanese copies"),
             ("lots listed but nothing selling", "lots listed but nothing selling"),
             ("nothing to value it on yet", "nothing to value it on yet"),
             ("not a candidate", "not a candidate (value or discount outside the range, before sales)"),
             ("needs ", "no sold evidence for this exact card"),
             ("recent sales too spread", "recent sales too spread out (mixed versions)"),
             ("card not worth enough", "card not worth enough"),
             ("priced at or above", "priced at or above what it's worth"),
             ("not far enough under", "not far enough under what it's worth"),
             ("not under the cheaper recent sales", "not under the cheaper recent sales"),
             ("saving too small", "saving too small"),
             ("not enough to go on", "trust score too low (few sales, new seller or unmatched photo)")]
    for start, kind in table:
        if w.startswith(start):
            return kind
    if "differs between the title" in w:
        return "different version (a chase word in only one of title and card)"
    return "different printing (reprint)" if w else "passes"


def all_reasons(x, tp, rows, comps, fx, now, others, supply, checks, rules):
    """EVERY board / Solid value rule this listing fails, in the order top_pick.solid applies them (it stops at the
    first). The same numbers and helpers as solid(); self_check() below proves the first one always agrees with it."""
    t, out = rules, []
    ja = x.get("lang") == "ja"
    if tp.red_flag(x.get("title")):
        out.append("title red flag (graded, damaged, lot, proxy, pre-order)")
    if x.get("warn"):
        out.append("too cheap to trust")
    if x.get("post_guess"):
        out.append("postage not shown")
    if x.get("lang_by") not in tp.LANG_TRUST:
        out.append("language not confirmed")

    if (x.get("photo") or {}).get("verdict") == "other":
        out.append("photo shows another version")
    if tp.printing_unconfirmed(x, comps):        # 20 Dec 2026: printing_identity.py
        out.append("printing not confirmed")
    try:
        sp, sn = float((x.get("seller") or [0, 0])[0] or 0), int((x.get("seller") or [0, 0])[1] or 0)
    except (TypeError, ValueError):
        sp, sn = 0.0, 0
    if sp < t["seller_pct"] or sn < t["seller_n"]:
        out.append("seller feedback")
    total, item = float(x.get("total") or 0), float(x.get("price") or 0)
    hours = tp.age_hours(x, now)
    caps = {}
    if ja:
        ref = float((x.get("ask_med") if x.get("ref_kind") == "sold" else x.get("ref")) or 0)
        p25, n_ask = x.get("ref_p25"), x.get("ref_n") or 0
        if n_ask >= tp.TIERS[2]["ja_min_n"] and p25 and ref and p25 >= ref * tp.TIERS[2]["ja_tight"]:
            caps["ja_listings"] = min(ref * 0.85, float(p25))
    else:
        row = rows.get(x.get("card") or "")
        if not row:
            out.append("card not in the catalogue")
        else:
            if not tp.name_ok(x.get("title"), x.get("ref_name")):
                out.append("card name doesn't match the number")
            if tp.chase_flag(x.get("title"), x.get("ref_name")):
                out.append("different version (a chase word in only one of title and card)")
            if tp.reprint_flag(x.get("title"), x.get("ref_name"), x.get("num")):
                out.append("different printing (reprint)")
            market, points = row
            d30, d7 = tp.trend(market, points, 25), tp.trend(market, points, 6)
            if (d30 is not None and d30 < t["drop_30"]) or (d7 is not None and d7 < t["drop_7"]):
                out.append("price falling")
            if x.get("ref"):
                caps["tcgplayer"] = float(x["ref"])
    going = tp.going_price(others, total)
    if going:
        caps["going"] = going
    if tp.not_selling(x.get("card") or tp.ja_key(x, comps), comps, supply):
        out.append("lots listed but nothing selling")
    sold = tp.sold_for(x, 2, comps, checks, fx, now, tp.KEEP_CHECK_DAYS)
    if not sold:
        out.append("no sold evidence for this exact card")
        return out
    if sold.get("p25") and sold.get("p75") and sold["p75"] > tp.SPREAD * sold["p25"]:
        out.append("recent sales too spread out (mixed versions)")
    caps["sold"] = sold["median"]
    worth = min(caps.values())
    if worth < t["min_value"]:
        out.append("card not worth enough")
    pct = round((worth - total) / worth * 100, 1) if worth else 0
    if pct >= t["max_pct"]:
        out.append("too cheap to trust")
    elif item and worth and (worth - item) / worth * 100 >= t["alone_pct"]:
        out.append("too cheap to trust (card alone, before postage)")
    if pct < t["min_pct"]:
        out.append("priced at or above what it's worth" if pct <= 0 else "not far enough under what it's worth")
    elif worth - total < t["min_save"]:
        out.append("saving too small")
    if pct >= t["min_pct"] and worth - total >= t["min_save"] and pct < t["max_pct"]:
        c, _parts = tp.trust(x, sold, sp, sn, hours)
        if round(pct * c, 2) < t["min_score"]:
            out.append("trust score too low (few sales, new seller or unmatched photo)")
    return out


def funnel(root=ROOT):
    """The saved feed run through the pick rules as they are. Returns a dict (see report())."""
    import top_pick as tp
    import ebay_value as ev
    data, cat = load("ebay_value.json", root=root), load("market_catalog.json", root=root)
    comps, checks = tp.load_comps(root), tp.load_checks(root)
    supply = load("supply_history.json", root=root)
    now = float(data.get("updated") or 0)
    fx = float((cat.get("meta") or {}).get("fx") or 1.5)
    rows = tp.catalog_rows(cat)
    items = [x for x in data.get("items") or [] if not x.get("gone")]
    others = {x["id"]: ev.feed_copies(x, items) for x in items}
    res = {"feed_updated": datetime.datetime.fromtimestamp(now, datetime.timezone.utc).strftime("%Y-%m-%d %H:%M UTC") if now else None,
           "retained": len(items), "gone": len(data.get("items") or []) - len(items),
           "by_language": dict(collections.Counter(x.get("lang") for x in items)),
           "language_from": dict(collections.Counter(x.get("lang_by") for x in items)),
           "photo_check": dict(collections.Counter((x.get("pcheck") or {}).get("v") or "not looked at" for x in items)),
           "trust_grade": dict(collections.Counter((x.get("tr") or {}).get("g") or "none" for x in items)),
           "plain_japanese": sum(1 for x in items if tp.plain_ja(x)),
           "age": dict(collections.Counter(
               "age unknown" if h is None else f"under {tp.PICK_HOURS} hours" if h < tp.PICK_HOURS else
               f"{tp.PICK_HOURS} to {tp.LOOSE_HOURS} hours" if h < tp.LOOSE_HOURS else f"over {tp.LOOSE_HOURS} hours"
               for h in (tp.age_hours(x, now) for x in items))),
           "published": {"top_pick": 1 if data.get("pick") else 0, "waiting_for_approval": len(data.get("queue") or []),
                         "solid": len(data.get("solid") or []), "board": len(data.get("board") or []),
                         "board_kinds": dict(collections.Counter(r.get("kind") for r in data.get("board") or []))},
           "top_pick_hours": tp.PICK_HOURS, "loose_hours": tp.LOOSE_HOURS, "paths": {}}
    paths = [("Deals board (Fair price rules)", "solid", ev.BOARD), ("Solid value", "solid", tp.SOLID),
             ("Best right now (tier 2)", 2, None), ("Top pick (tier 1)", 1, None)]
    for name, kind, rules in paths:
        first, overlap, mismatch = collections.Counter(), collections.Counter(), 0
        cand = valued = passed = 0
        langs = collections.Counter()
        for x in items:
            if kind == "solid":
                score, why = tp.solid(x, rows, comps, fx, now, others[x["id"]], supply, checks, rules=rules)
                pre, _ = tp.solid(x, rows, comps, fx, now, others[x["id"]], supply, checks, presold=True, rules=rules)
                has_sold = bool(tp.sold_for(x, 2, comps, checks, fx, now, tp.KEEP_CHECK_DAYS))
                every = all_reasons(x, tp, rows, comps, fx, now, others[x["id"]], supply, checks, rules)
                k = "passes" if score is not None else reason_kind(why)
                if (every[0] if every else "passes") != k:
                    mismatch += 1
                for r in set(every):
                    overlap[r] += 1
            else:
                score, why = tp.assess(x, kind, rows, comps, fx, now, supply, checks)
                pre, _ = tp.assess(x, kind, rows, comps, fx, now, supply, checks, presold=True)
                has_sold = bool(tp.sold_for(x, kind, comps, checks, fx, now))
                k = "passes" if score is not None else reason_kind(why)
            first[k] += 1
            cand += pre is not None
            valued += has_sold
            if score is not None:
                passed += 1
                langs[x.get("lang")] += 1
        res["paths"][name] = {"candidates_before_sales": cand, "have_sold_evidence": valued, "pass_every_rule": passed,
                              "pass_by_language": dict(langs), "first_rejection": dict(first.most_common()),
                              "every_rejection": dict(overlap.most_common()) if kind == "solid" else None,
                              "self_check_mismatches": mismatch if kind == "solid" else None}
    # caution listings never fill the board; how many of the passing ones that removes
    caution = {x["id"] for x in items if (x.get("tr") or {}).get("g") == "C"}
    ok = [x for x in items if tp.solid(x, rows, comps, fx, now, others[x["id"]], supply, checks, rules=ev.BOARD)[0] is not None]
    res["board_pass_but_caution"] = sum(1 for x in ok if x["id"] in caution)
    res["board_pass_distinct_cards"] = len({tp.check_key(x) for x in ok if x["id"] not in caution})
    res["checks"] = {"saved": len(checks), "plain_japanese_keys": sum(1 for k in checks if k.startswith("ja|") and k.endswith("|")),
                     "with_no_sales": sum(1 for c in checks.values() if not c.get("sales"))}
    return res


# ------------------------------------------------------------------------------------------ sold-price integrity
def base_key(k):
    return str(k).split("|")[0]


def sold_integrity(root=ROOT):
    import top_pick as tp
    import ebay_comps as ec
    import checked_sold as cs
    cat, jp = load("market_catalog.json", root=root), load("jp_catalog.json", root=root)
    jpc = ec.jp_cards(jp, cat)
    tg = ec.targets(cat, jpc)
    comps = tp.load_comps(root)
    items = comps.get("items") or {}
    names = {"t:" + str(c[0]): c[3] for c in cat.get("cards") or []}
    names.update({k: f"{v[1]} {v[0]} (Japanese{', ' + v[2] if v[2] else ''})" for k, v in jpc.items()})
    names.update({"t:" + x["id"]: x.get("name") or x["id"] for x in load("extra_cards.json", root=root).get("cards") or []})
    res = {"entries": len(items), "with_sale_titles": 0, "with_sales_no_titles": 0, "summary_only": 0}

    # 1. the same eBay sale under two different cards
    seen = collections.defaultdict(set)
    title_of = {}
    for k, e in items.items():
        sales = e.get("sales") or []
        if not sales:
            res["summary_only"] += 1
        elif all("title" in s for s in sales):
            res["with_sale_titles"] += 1
        else:
            res["with_sales_no_titles"] += 1
        for s in sales:
            sid = sale_id(s.get("url"))
            if sid:
                seen[sid].add(base_key(k))
                title_of.setdefault(sid, s.get("title"))
    dup = {sid: sorted(ks) for sid, ks in seen.items() if len(ks) > 1}
    res["sales_saved"] = len(seen)

    def dup_kind(ks):
        nums = {(tg.get(k) or {}).get("num") or None for k in ks}
        if len(nums) == 1 and None not in nums:
            return "Japanese versions of one card number" if all(k.startswith("j:") for k in ks) else \
                "English printings of one card number" if all(k.startswith("t:") for k in ks) else "one card number, both languages"
        return "different cards (no shared card number)"
    res["duplicate_sales"] = [{"sale": sid, "title": title_of.get(sid), "kind": dup_kind(ks), "cards": [{"k": k, "name": names.get(k)} for k in ks]}
                              for sid, ks in sorted(dup.items(), key=lambda kv: (dup_kind(kv[1]).startswith("Japanese"), kv[0]))]
    res["duplicate_kinds"] = dict(collections.Counter(d["kind"] for d in res["duplicate_sales"]))

    # 2. cards priced from sales with no check on the title at all
    unchecked = []
    for k, e in items.items():
        if "|" in k or ec.target_of(k, tg) or not (e.get("count") or 0):
            continue
        kind = "sealed product" if (next((c[5] for c in cat.get("cards") or [] if "t:" + str(c[0]) == k), "") == "sealed") else \
            "card outside TCGplayer (extra_cards.json)" if k.startswith("t:x-") else "custom item" if k.startswith("u:") else "card"
        unchecked.append({"k": k, "name": names.get(k), "kind": kind, "count": e.get("count"), "q": e.get("q")})
    res["no_title_check"] = dict(collections.Counter(u["kind"] for u in unchecked))
    res["no_title_check_cards"] = [u for u in unchecked if u["kind"] != "sealed product"]

    # 3. saved sales that today's title check would not accept (old data waiting for its next lookup)
    stale, stale_n, why_n = [], 0, collections.Counter()
    for k, e in items.items():
        t = ec.target_of(k, tg)
        sales = [s for s in e.get("sales") or [] if "title" in s]
        if not t or not sales:
            continue
        bad = [(s.get("title"), ec.sale_why(s.get("title"), s.get("price"), t, "|" in k)) for s in sales]
        bad = [(ti, w) for ti, w in bad if w]
        if bad:
            stale_n += len(bad)
            why_n.update(w for _t, w in bad)
            stale.append({"k": k, "name": names.get(base_key(k)), "bad": len(bad), "of": len(sales), "count": e.get("count"),
                          "median": e.get("median"), "v": e.get("v"), "examples": [f"{w}: {ti}" for ti, w in bad[:3]]})
    stale.sort(key=lambda r: -r["bad"])
    res["stale"] = {"entries": len(stale), "sales": stale_n, "by_reason": dict(why_n.most_common()), "worst": stale[:25]}

    # 4. different cards sharing one pool of sales (same search, same middle price, same number of sales)
    pools = collections.defaultdict(list)
    for k, e in items.items():
        if "|" not in k and e.get("median") is not None and (e.get("count") or 0) >= 2:
            pools[(e.get("q"), e.get("median"), e.get("count"))].append(k)
    twins = [{"q": q, "median": m, "count": n, "cards": [{"k": k, "name": names.get(k)} for k in sorted(ks)]}
             for (q, m, n), ks in pools.items() if len(ks) > 1]
    twins.sort(key=lambda r: -(r["median"] or 0))
    res["shared_pools"] = {"pools": len(twins), "cards": sum(len(t["cards"]) for t in twins), "list": twins}

    # 5. entries whose own saved titles read as more than one printing
    mixed = []
    for k, e in items.items():
        t = ec.target_of(k, tg)
        sales = [s for s in e.get("sales") or [] if s.get("title")]
        if len(sales) < 2:
            continue
        if t and t.get("num"):
            vs = {",".join(sorted(ec._norm_tags(tp.version_of(s["title"], t["num"])))) or "(plain)" for s in sales}
        else:
            vs = {",".join(sorted(set(m.group(1).upper() + m.group(2) for m in ec.DON_CODE.finditer(s["title"])))) or "(no set named)" for s in sales}
        if len(vs) > 1:
            mixed.append({"k": k, "name": names.get(base_key(k)), "versions_in_titles": sorted(vs), "sales": len(sales)})
    res["mixed_titles"] = {"entries": len(mixed), "list": sorted(mixed, key=lambda r: -len(r["versions_in_titles"]))[:40]}

    # 6. checked sold prices (the board's checks laid under card pages): do they carry their sales?
    chk = load("ebay_checked_sold.json", root=root).get("items") or {}
    res["checked_sold"] = {"entries": len(chk), "without_sales_list": sum(1 for e in chk.values() if not e.get("sales")),
                           "cards": sorted(chk)}

    # 7. live sold checks: which catalogue cards each key can mean
    vers = cs.versions(jp, cat)
    checks = tp.load_checks(root)
    fits = collections.Counter()
    for key in checks:
        lang, _, rest = key.partition("|")
        num, _, tags = rest.partition("|")
        if lang != "ja":
            fits["English (keyed by product)"] += 1
            continue
        want = sorted(t for t in tags.split(",") if t)
        n = sum(1 for _k, tg_ in vers.get(num.upper(), []) if tg_ == want)
        fits["plain card (no version words)" if not want else "exactly one catalogue version" if n == 1
             else "no catalogue version" if n == 0 else "2+ catalogue versions share these words"] += 1
    res["check_keys"] = dict(fits)

    # 8. the two sold prices for one Japanese card: the board's live check against the daily sweep on the card's page
    both = []
    for key, c in checks.items():
        lang, _, rest = key.partition("|")
        num, _, tags = rest.partition("|")
        prices = [float(x[1]) for x in c.get("sales") or []]
        if lang != "ja" or len(prices) < 3:
            continue
        want = sorted(t for t in tags.split(",") if t)
        for k, tg_ in vers.get(num.upper(), []):
            e = items.get(k) or {}
            if tg_ == want and e.get("median") and (e.get("count") or 0) >= 3:
                a_, b_ = statistics.median(prices), float(e["median"])
                both.append({"check": key, "card": k, "check_median": round(a_, 2), "check_n": len(prices), "sweep_median": b_,
                             "sweep_n": e.get("count"), "ratio": round(max(a_, b_) / min(a_, b_), 1)})
    both.sort(key=lambda r: -r["ratio"])
    res["check_vs_sweep"] = {"pairs": len(both), "differ_1_5x": sum(1 for r in both if r["ratio"] >= 1.5),
                             "differ_2x": sum(1 for r in both if r["ratio"] >= 2), "widest": both[:12]}
    return res, tg, jpc, cat


def identity_gaps(tg, jpc, cat, root=ROOT):
    """Cards the title rules cannot tell apart: same number, same language, same version words."""
    import ebay_value as ev
    groups = collections.defaultdict(list)
    for k, t in tg.items():
        if t.get("num"):
            groups[(t["lang"], t["num"], tuple(sorted(t["tags"])))].append(k)
    res = {}
    for lang, label in (("ja", "japanese"), ("en", "english")):
        g = {key: ks for key, ks in groups.items() if key[0] == lang and len(ks) > 1}
        res[label] = {"cards": sum(1 for key in groups if key[0] == lang for _ in groups[key]),
                      "groups_sharing_words": len(g), "cards_in_those_groups": sum(len(v) for v in g.values()),
                      "numbers": len({key[1] for key in g}),
                      "biggest": [{"num": key[1], "words": ",".join(key[2]) or "(plain)", "cards": sorted(ks)}
                                  for key, ks in sorted(g.items(), key=lambda kv: -len(kv[1]))[:8]]}
    # English: what "the cheapest of the printings that share these words" costs in accuracy
    idx = ev.catalog_index(cat)
    spread = []
    for num, rows in idx.items():
        by = collections.defaultdict(list)
        for tags, m, k, n in rows:
            if m:
                by[tuple(sorted(tags))].append((m, k, n))
        for tags, fits in by.items():
            if len(fits) > 1:
                lo, hi = min(fits), max(fits)
                spread.append({"num": num, "words": ",".join(tags) or "(plain)", "printings": len(fits), "cheapest": lo[0], "dearest": hi[0],
                               "ratio": round(hi[0] / lo[0], 1) if lo[0] else None, "cheapest_name": lo[2], "dearest_name": hi[2]})
    res["english_cheapest_rule"] = {"groups": len(spread), "dearest_2x_or_more": sum(1 for s in spread if (s["ratio"] or 0) >= 2),
                                    "dearest_10x_or_more": sum(1 for s in spread if (s["ratio"] or 0) >= 10),
                                    "widest": sorted(spread, key=lambda s: -(s["ratio"] or 0))[:10]}
    dc = load("deal_check.json", root=root).get("cards") or {}
    res["deal_checker_rows"] = {"rows": len(dc), "english_rows": sum(1 for k in dc if k.startswith("en|")),
                                "english_rows_shared_by_2plus": sum(1 for k, r in dc.items() if k.startswith("en|") and len(r) > 5 and r[5])}
    return res


# ------------------------------------------------------------------------------------------------------- report
def _table(head, rows):
    out = ["| " + " | ".join(head) + " |", "|" + "|".join("---" for _ in head) + "|"]
    out += ["| " + " | ".join(str(c) for c in r) + " |" for r in rows]
    return "\n".join(out)


def report(f, s, g):
    L = []
    a = L.append
    a("# OneMate card-matching baseline")
    a("")
    a(f"Made by `audit/replay.py` from the saved data files, offline. Feed saved {f['feed_updated']}. "
      "Nothing here is fixed yet: this is how the pipeline behaves today.")
    a("")
    a("## 1. Deals funnel")
    a("")
    a(f"- Listings kept in the feed: **{f['retained']}** ({', '.join(f'{k}: {v}' for k, v in sorted(f['by_language'].items(), key=lambda kv: -kv[1]))}).")
    a(f"- Language decided by: {', '.join(f'{k}: {v}' for k, v in sorted(f['language_from'].items(), key=lambda kv: -kv[1]))}.")
    a(f"- Photo check so far: {', '.join(f'{k}: {v}' for k, v in sorted(f['photo_check'].items(), key=lambda kv: -kv[1]))}.")
    a(f"- Trust grade: {', '.join(f'{k}: {v}' for k, v in sorted(f['trust_grade'].items()))}.")
    a(f"- Japanese listings with no version words (never given a live sold check): {f['plain_japanese']}.")
    a(f"- Listing age when the feed was saved: {', '.join(f'{k}: {v}' for k, v in sorted(f['age'].items()))} "
      f"(the Top pick takes listings under {f['top_pick_hours']} hours old, Best right now under {f['loose_hours']}).")
    p = f["published"]
    a(f"- Published in that run: top pick {p['top_pick']}, waiting for approval {p['waiting_for_approval']}, "
      f"Solid value {p['solid']}, board rows {p['board']} ({', '.join(f'{k}: {v}' for k, v in p['board_kinds'].items())}).")
    a(f"- Live sold checks saved: {f['checks']['saved']} ({f['checks']['with_no_sales']} found no sales).")
    a("")
    a("**Not recorded anywhere yet:** raw eBay search results, and what is dropped before the feed is saved "
      "(duplicates, titles with no single card number, junk titles, sellers under the feedback floor, cards under the value floor). "
      "Counting those needs a few counters in `ebay_value.run`, which is a change to a production script (Phase 2).")
    a("")
    a(_table(["Path", "Kept listings", "Candidates before sales", "Have sold evidence", "Pass every rule"],
             [[n, f["retained"], d["candidates_before_sales"], d["have_sold_evidence"],
               f"{d['pass_every_rule']} ({', '.join(f'{k}: {v}' for k, v in d['pass_by_language'].items()) or 'none'})"]
              for n, d in f["paths"].items()]))
    a("")
    a(f"Of the listings that pass the board's rules, {f['board_pass_but_caution']} are grade C (caution) and never fill the board; "
      f"the rest are {f['board_pass_distinct_cards']} different cards. The close look that follows (live eBay calls: still listed, "
      "photo, other sellers) can't be replayed offline.")
    for n, d in f["paths"].items():
        a("")
        a(f"### {n}: the first rule that stops each listing")
        a("")
        a(_table(["First rejection", "Listings", "% of kept"],
                 [[k, v, f"{v / max(1, f['retained']) * 100:.1f}%"] for k, v in d["first_rejection"].items()]))
        if d["every_rejection"] is not None:
            a("")
            a(f"### {n}: every rule each listing fails (overlapping)")
            a("")
            a("A listing with no sold evidence stops there: the value rules after it can't be worked out, so they aren't counted for it.")
            a("")
            a(_table(["Rule failed", "Listings", "% of kept"],
                     [[k, v, f"{v / max(1, f['retained']) * 100:.1f}%"] for k, v in d["every_rejection"].items()]))
            a("")
            a(f"Self-check: the first overlapping reason disagreed with the pipeline's own reason for {d['self_check_mismatches']} listings (should be 0).")
    a("")
    a("## 2. Sold-price integrity")
    a("")
    a(f"- Sold-price entries: **{s['entries']}** ({s['with_sale_titles']} keep their sales with titles, {s['with_sales_no_titles']} keep sales "
      f"without titles, {s['summary_only']} keep only the price). Individual sales saved: {s['sales_saved']}.")
    a(f"- **The same eBay sale saved under two or more different cards: {len(s['duplicate_sales'])}** "
      f"({', '.join(f'{k}: {v}' for k, v in s['duplicate_kinds'].items()) or 'none'}).")
    for d in s["duplicate_sales"][:14]:
        a(f"  - {d['sale']} {('“' + d['title'] + '”') if d['title'] else '(title not saved)'} → "
          + "; ".join(f"`{c['k']}` {c['name'] or ''}".strip() for c in d["cards"]))
    a(f"- Entries priced with **no title check at all**: {', '.join(f'{k}: {v}' for k, v in s['no_title_check'].items()) or 'none'}.")
    for u in s["no_title_check_cards"][:20]:
        a(f"  - `{u['k']}` {u['name'] or ''} ({u['count']} sales, search “{u['q']}”)")
    st = s["stale"]
    a(f"- Saved sales that today's title check would reject: **{st['sales']} sales in {st['entries']} entries** "
      f"({', '.join(f'{k}: {v}' for k, v in st['by_reason'].items()) or 'none'}). These are older lookups; each is cleaned at its next lookup.")
    for r in st["worst"][:12]:
        a(f"  - `{r['k']}` {r['name'] or ''}: {r['bad']} of {r['of']} saved sales (entry says {r['count']} sales, median US${r['median']})")
        for ex in r["examples"][:2]:
            a(f"    - {ex}")
    sp = s["shared_pools"]
    a(f"- **Different cards sharing one pool of sales** (same search words, same median, same count): {sp['pools']} pools covering {sp['cards']} cards.")
    for t in sp["list"][:15]:
        a(f"  - US${t['median']} from {t['count']} sales, “{t['q']}”: " + ", ".join(f"`{c['k']}`" for c in t["cards"]))
    mx = s["mixed_titles"]
    a(f"- Entries whose own saved titles read as more than one printing: {mx['entries']}.")
    for r in mx["list"][:10]:
        a(f"  - `{r['k']}` {r['name'] or ''}: {', '.join(r['versions_in_titles'])}")
    cs_ = s["checked_sold"]
    a(f"- Checked sold prices under card pages: {cs_['entries']} cards, {cs_['without_sales_list']} of them with no list of sales "
      "(the card page shows “Last sold” only when an entry carries its sales).")
    a(f"- Live sold check keys: {', '.join(f'{k}: {v}' for k, v in s['check_keys'].items())}.")
    cv = s["check_vs_sweep"]
    a(f"- **Two sold prices for one Japanese card** (the board's live check and the daily sweep on the card's page, both with 3+ sales): "
      f"{cv['pairs']} card-and-check pairs; {cv['differ_1_5x']} differ by 1.5x or more, {cv['differ_2x']} by 2x or more.")
    for r in cv["widest"][:8]:
        a(f"  - `{r['card']}`: check `{r['check']}` US${r['check_median']} ({r['check_n']} sales) vs sweep US${r['sweep_median']} ({r['sweep_n']} sales): {r['ratio']}x")
    a("")
    a("## 3. Cards that titles alone cannot tell apart")
    a("")
    for label in ("japanese", "english"):
        d = g[label]
        a(f"- {label.capitalize()}: {d['groups_sharing_words']} groups ({d['cards_in_those_groups']} cards on {d['numbers']} numbers) "
          "share a number and the same version words.")
        for b in d["biggest"][:4]:
            a(f"  - {b['num']} {b['words']}: {len(b['cards'])} cards ({', '.join(b['cards'][:6])}{'…' if len(b['cards']) > 6 else ''})")
    e = g["english_cheapest_rule"]
    a(f"- English deal-finding (`ebay_value.en_value`) values a listing as the **cheapest** printing that shares its title words: {e['groups']} groups; "
      f"in {e['dearest_2x_or_more']} the dearest printing is 2x the cheapest or more, in {e['dearest_10x_or_more']} it is 10x or more. "
      "The chase-word and reprint checks that run afterwards stop a listing whose title names the dearer printing; "
      "a title that names nothing is valued as the cheapest, so a real deal on a dearer printing is never seen as one.")
    for w in e["widest"][:6]:
        a(f"  - {w['num']} {w['words']}: US${w['cheapest']} ({w['cheapest_name']}) to US${w['dearest']} ({w['dearest_name']})")
    d = g["deal_checker_rows"]
    a(f"- Deal Checker table: {d['english_rows_shared_by_2plus']} of {d['english_rows']} English rows are shared by two or more printings.")
    a("")
    return "\n".join(L)


def run(root=ROOT):
    f = funnel(root)
    s, tg, jpc, cat = sold_integrity(root)
    g = identity_gaps(tg, jpc, cat, root)
    return f, s, g


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--out", help="folder for baseline.md and baseline.json (never a production data file)")
    a = ap.parse_args()
    offline()
    f, s, g = run()
    text = report(f, s, g)
    print(text)
    if a.out:
        out = os.path.abspath(a.out)
        if out == ROOT:
            sys.exit("--out must be its own folder, not the repository root")
        os.makedirs(out, exist_ok=True)
        with open(os.path.join(out, "baseline.md"), "w", encoding="utf-8") as fh:
            fh.write(text + "\n")
        with open(os.path.join(out, "baseline.json"), "w", encoding="utf-8") as fh:
            json.dump({"funnel": f, "sold": s, "identity": g}, fh, ensure_ascii=False, indent=1, sort_keys=True, default=list)
    return 0


if __name__ == "__main__":
    sys.exit(main())

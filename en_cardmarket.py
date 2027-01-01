"""
English card prices from Cardmarket's public price guide (1 Jan 2027): a second guide price, from Europe, for the
OneMate price. Sits beside jp_cardmarket.py (Japanese cards, 13 Dec 2026) and reads the same three files the daily
job already downloads.

    python en_cardmarket.py [market_catalog.json] [en_cardmarket.json] [--files DIR]

Nothing in the app reads en_cardmarket.json yet. It is collected first (source_log.py keeps each day's reading) and
only counts towards a OneMate price once it has been collected long enough and a backtest says it helps.

How a Cardmarket product is matched to one of our English printings
- English expansions: every expansion that is not one of Cardmarket's Japanese ones (jp_cardmarket.jp_expansions).
- Each of our main sets (boosters, extra boosters, starter decks, premium boosters: not promo, event or pre-release
  sets) is paired, code by code, with the English expansion holding the most of its card numbers. A set sold as two
  codes (OP14-EB04) is paired once per code.
- Cardmarket's names don't say which version a product is, so a number is matched only when both sides list the
  same number of versions:
    one version each          -> that card (match 0: certain)
    two or more each          -> in price order (the plain card is the cheapest on both markets), and only when the
                                 order is clear on both sides (each version at least CLEAR times the one below it) and
                                 each pair's two prices are within FAR of each other (match 2: by price order)
  Anything else is left out and counted. A wrong price is worse than none.
- Result: en_cardmarket.json {"meta": {...}, "items": {"t:<TCGplayer product id>": [avg30, trend, low, avg7,
  Cardmarket idProduct, match]}} in EUR, with meta.eur_usd.
- If the download fails or fewer than MIN_ITEMS cards match, the old file is kept.
"""
import argparse
import collections
import datetime as dt
import json
import os
import re
import sys

import jp_cardmarket as jc

OWN_CODE = re.compile(r"(?:OP|EB|ST|PRB)-?\d+")
SKIP_KINDS = ("promo", "event", "pre-release")
MIN_ITEMS = 1500
MIN_SHARED = 5            # card numbers a set and an expansion must share to be paired
CLEAR = 1.25              # versions in price order: each at least this many times the one below
FAR = 4.0                 # a pair matched by price order may differ by at most this factor (after EUR -> US$)


def our_units(catalog):
    """(set id, code) -> {card number: [rows]} for the main English sets, one unit per code a set is sold under."""
    out = collections.defaultdict(lambda: collections.defaultdict(list))
    own = {}
    for s in catalog.get("sets") or []:
        if s.get("kind") in SKIP_KINDS:
            continue
        codes = {c.replace("-", "") for c in OWN_CODE.findall(str(s.get("code") or "").upper())}
        if codes:
            own[str(s["id"])] = codes
    for r in catalog.get("cards") or []:
        pid, g, num, kind = str(r[0]), str(r[1]), str(r[2] or "").upper(), r[5]
        pre = num.split("-")[0]
        if kind != "card" or not num or pid.startswith("x-") or pre not in own.get(g, ()):
            continue
        out[(g, pre)][num].append(r)
    return out


def _price(p):
    for f in ("trend", "avg30"):
        try:
            v = float((p or {}).get(f) or 0)
        except (TypeError, ValueError):
            v = 0
        if v > 0:
            return v
    return None


def _clear(vals):
    return all(b >= a * CLEAR for a, b in zip(vals, vals[1:]))


def match(files, catalog, rate):
    """{'t:<pid>': (Cardmarket idProduct, match)} and stats."""
    jpx = jc.jp_expansions(files["sealed"])
    by_exp = collections.defaultdict(lambda: collections.defaultdict(list))
    for x in files["singles"] or []:
        if x.get("idExpansion") in jpx:
            continue
        m = jc.NUM.search(x.get("name") or "")
        if m:
            by_exp[x["idExpansion"]][m.group(1).upper()].append(x["idProduct"])
    pg = {x["idProduct"]: x for x in files["prices"] or []}
    out, stats, sets = {}, collections.Counter(), {}
    for (g, code), cards in sorted(our_units(catalog).items()):
        e, shared = max(((e, sum(1 for n in cards if n in nums)) for e, nums in by_exp.items()), key=lambda t: t[1], default=(None, 0))
        if shared < max(MIN_SHARED, len(cards) / 2):
            stats["sets_without_expansion"] += 1
            continue
        got = 0
        for num, rows in cards.items():
            pids = sorted(by_exp[e].get(num) or [])
            if not pids:
                stats["card_not_on_cardmarket"] += 1
                continue
            if len(pids) != len(rows):
                stats["versions_differ"] += 1
                continue
            if len(rows) == 1:
                out["t:" + str(rows[0][0])] = (pids[0], 0)
                got += 1
                continue
            ours = sorted(((r[6], r) for r in rows if r[6]), key=lambda t: t[0])
            theirs = sorted(((_price(pg.get(p)), p) for p in pids if _price(pg.get(p))), key=lambda t: t[0])
            if len(ours) != len(rows) or len(theirs) != len(pids):
                stats["version_without_price"] += 1
                continue
            if not _clear([v for v, _ in ours]) or not _clear([v for v, _ in theirs]):
                stats["order_unclear"] += 1
                continue
            if any(not (1 / FAR <= (tv * rate) / ov <= FAR) for (ov, _), (tv, _) in zip(ours, theirs)):
                stats["far_apart"] += 1
                continue
            for (_ov, r), (_tv, p) in zip(ours, theirs):
                out["t:" + str(r[0])] = (p, 2)
                got += 1
        sets[f"{code}"] = sets.get(code, 0) + got
    stats["matched"] = len(out)
    stats["certain"] = sum(1 for _p, g in out.values() if g == 0)
    return out, stats, sets


def build(files, catalog, rate, rate_src):
    pairs, stats, sets = match(files, catalog, rate)
    pg = {x["idProduct"]: x for x in files["prices"] or []}

    def r2(v):
        return round(float(v), 2) if v not in (None, "") and float(v) > 0 else None
    items = {}
    for k, (pid, g) in pairs.items():
        p = pg.get(pid) or {}
        row = [r2(p.get("avg30")), r2(p.get("trend")), r2(p.get("low")), r2(p.get("avg7")), pid, g]
        if row[0] is not None or row[1] is not None:
            items[k] = row
    stats["priced"] = len(items)
    meta = {"source": "Cardmarket price guide (English expansions)", "file_date": files.get("created", ""),
            "updated": dt.date.today().isoformat(), "currency": "EUR", "eur_usd": rate, "fx_src": rate_src,
            "fields": ["avg30", "trend", "low", "avg7", "idProduct", "match"], "items": len(items),
            "stats": dict(sorted(stats.items()))}
    return {"meta": meta, "items": items}, stats, sets


def main():
    a = argparse.ArgumentParser()
    a.add_argument("catalog", nargs="?", default="market_catalog.json")
    a.add_argument("out", nargs="?", default="en_cardmarket.json")
    a.add_argument("--files", help="folder with saved Cardmarket files (test runs)")
    a = a.parse_args()
    old = {}
    if os.path.exists(a.out):
        try:
            old = jc.load_local(a.out)
        except (OSError, ValueError):
            old = {}
    try:
        files = jc.get_files(a.files)
    except Exception as e:  # noqa: BLE001
        print(f"::warning::Cardmarket files didn't download ({e}); kept the old {a.out}")
        return 0
    catalog = jc.load_local(a.catalog)
    rate, src = jc.eur_usd(old) if not a.files else (jc.FALLBACK_EUR_USD, "fallback (test)")
    data, stats, sets = build(files, catalog, rate, src)
    print(f"Cardmarket English {files.get('created', '')}: {dict(stats)}; €1 = US${rate} ({src})")
    print("sets:", " ".join(f"{c}:{n}" for c, n in sorted(sets.items())))
    if len(data["items"]) < MIN_ITEMS:
        print(f"::warning::only {len(data['items'])} English cards priced (need {MIN_ITEMS}); kept the old {a.out}")
        return 0
    with open(a.out, "w", encoding="utf-8") as f:
        f.write('{"meta": ' + json.dumps(data["meta"], ensure_ascii=False) + ',\n "items": {\n')
        f.write(",\n".join(f"  {json.dumps(k)}: {json.dumps(v)}" for k, v in sorted(data["items"].items())))
        f.write("\n }\n}\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())

"""
English card prices from Cardmarket's public price guide (1 Jan 2027): a second market (Europe) beside TCGplayer (US)
for the OneMate price. The Japanese side of the same files is jp_cardmarket.py; this reads the other half.

Second version, the same evening. The first paired each set with an expansion by its code, which sent the Anniversary
sets (OP05 ANN, OP09 ANN, OP13 ANN) to the ordinary OP05 / OP09 / OP13 expansions: 223 cards tied as certain to another
printing (the Anniversary Nico Robin, US$300 on TCGplayer, to the 6 cent common). Cardmarket keeps those in expansions
of their own, so sets are now paired by the card numbers they share, and the rules were checked on Cardmarket's real
file of 11 Dec 2026 (5,361 of 7,221 English cards tied; the first version tied 3,655).

    python en_cardmarket.py [market_catalog.json] [en_cardmarket.json] [--files DIR]

What has to be true before a Cardmarket product is tied to one of our printings (a wrong tie would put another
printing's price on a card, which is the one thing a price here must never do):

- Sets: each of our TCGplayer sets is paired with the one English Cardmarket expansion that holds the same card numbers
  (at least PAIR_MIN of the numbers in either, each expansion used once). Sets with no such expansion are left out
  (the big promo set, pre-release kits).
- One version on both sides: that card number has one product in our set and one in the expansion. Tied, quality 1.
- Several versions on both sides, the same count: Cardmarket's names don't say which version a product is
  ("Roronoa Zoro (OP01-001)" twice), so they are tied by price order, and only when the prices themselves leave no
  room for doubt: on both sides each version costs at least SEPARATION times the one below it, and every tied pair's
  Cardmarket price is within RATIO of its TCGplayer price. Tied, quality 2. Otherwise none of that number's versions
  are tied.
- A different count of versions: left out.

Result: en_cardmarket.json {"meta": {...}, "items": {"t:<TCGplayer id>": [avg30, trend, low, avg7, idProduct, quality]}}
in EUR, with meta.eur_usd. If the download fails or fewer than MIN_ITEMS cards are tied, the old file is kept.
"""
import argparse
import collections
import datetime as dt
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import jp_cardmarket as cm  # noqa: E402

PAIR_MIN = 0.5            # shared card numbers / all card numbers of the two, to pair a set with an expansion
SEPARATION = 2.0          # several versions: each must cost at least this many times the next cheaper one, on both sides
RATIO = (0.2, 3.0)        # several versions: Cardmarket price (in US$) / TCGplayer price must fall inside this
MIN_ITEMS = 2500
EXACT, BY_PRICE = 1, 2


def our_sets(cat):
    """set id -> {card number: [catalogue rows]} for single cards that have a number."""
    out = collections.defaultdict(lambda: collections.defaultdict(list))
    for r in cat.get("cards") or []:
        if len(r) > 5 and r[5] == "card" and r[2]:
            out[str(r[1])][str(r[2]).upper()].append(r)
    return out


def their_expansions(files):
    """English expansion id -> {card number: [idProduct]} (Japanese expansions are jp_cardmarket.py's)."""
    jpx = cm.jp_expansions(files.get("sealed"))
    out = collections.defaultdict(lambda: collections.defaultdict(list))
    for x in files.get("singles") or []:
        if x.get("idExpansion") in jpx:
            continue
        m = cm.NUM.search(x.get("name") or "")
        if m:
            out[x["idExpansion"]][m.group(1).upper()].append(x["idProduct"])
    return out


def pair_sets(ours, theirs):
    """{our set id: expansion id}: best overlap first, each side used once."""
    scored = []
    for g, nums in ours.items():
        a = set(nums)
        for e, en in theirs.items():
            b = set(en)
            inter = len(a & b)
            if inter:
                scored.append((inter / len(a | b), inter, str(g), e))
    scored.sort(key=lambda t: (-t[0], -t[1], t[2], t[3]))
    pairs, used = {}, set()
    for share, _n, g, e in scored:
        if share < PAIR_MIN:
            break
        if g in pairs or e in used:
            continue
        pairs[g] = e
        used.add(e)
    return pairs


def _price(p):
    for k in ("avg30", "trend"):
        v = (p or {}).get(k)
        if isinstance(v, (int, float)) and v > 0:
            return float(v)
    return None


def _ours(r):
    for v in (r[6], r[7]):
        if isinstance(v, (int, float)) and v > 0:
            return float(v)
    return None


def by_price(rows, pids, guide, rate):
    """[(row, idProduct)] tied cheapest to cheapest ... dearest to dearest, or None when the prices leave any doubt."""
    a = [(_ours(r), r) for r in rows]
    b = [(_price(guide.get(p)), p) for p in pids]
    if any(v is None for v, _ in a + b):
        return None
    a.sort(key=lambda t: t[0])
    b.sort(key=lambda t: t[0])
    for side in (a, b):
        if any(side[i + 1][0] < side[i][0] * SEPARATION for i in range(len(side) - 1)):
            return None
    if any(not RATIO[0] <= (y[0] * rate) / x[0] <= RATIO[1] for x, y in zip(a, b)):
        return None
    return [(x[1], y[1]) for x, y in zip(a, b)]


def match(files, cat, rate):
    """({'t:<id>': (idProduct, quality)}, stats, {our set id: [expansion id, cards tied]})."""
    ours, theirs = our_sets(cat), their_expansions(files)
    guide = {x["idProduct"]: x for x in files.get("prices") or []}
    pairs = pair_sets(ours, theirs)
    out, stats, sets = {}, collections.Counter(), {}
    stats["sets_without_expansion"] = len(ours) - len(pairs)
    for g, e in pairs.items():
        got = 0
        for num, rows in ours[g].items():
            pids = theirs[e].get(num) or []
            if not pids:
                stats["card_not_on_cardmarket"] += len(rows)
            elif len(pids) != len(rows):
                stats["versions_differ"] += len(rows)
            elif len(rows) == 1:
                out["t:" + str(rows[0][0])] = (pids[0], EXACT)
                got += 1
            else:
                tied = by_price(rows, pids, guide, rate)
                if not tied:
                    stats["versions_unclear"] += len(rows)
                    continue
                for r, pid in tied:
                    out["t:" + str(r[0])] = (pid, BY_PRICE)
                    got += 1
        sets[g] = [e, got]
    stats["tied_one_version"] = sum(1 for _p, q in out.values() if q == EXACT)
    stats["tied_by_price"] = sum(1 for _p, q in out.values() if q == BY_PRICE)
    return out, stats, sets


def build(files, cat, rate, rate_src):
    pairs, stats, sets = match(files, cat, rate)
    guide = {x["idProduct"]: x for x in files.get("prices") or []}

    def r2(v):
        return round(float(v), 2) if isinstance(v, (int, float)) and v > 0 else None
    items = {}
    for k, (pid, q) in pairs.items():
        p = guide.get(pid) or {}
        row = [r2(p.get("avg30")), r2(p.get("trend")), r2(p.get("low")), r2(p.get("avg7")), pid, q]
        if row[0] is not None or row[1] is not None:
            items[k] = row
    stats["priced"] = len(items)
    meta = {"source": "Cardmarket price guide (English expansions)", "file_date": files.get("created", ""),
            "updated": dt.date.today().isoformat(), "currency": "EUR", "eur_usd": rate, "fx_src": rate_src,
            "fields": ["avg30", "trend", "low", "avg7", "idProduct", "quality"],
            "quality": {"1": "the only version of that number in the set on both sides",
                        "2": "several versions, tied by price order with clear gaps"},
            "items": len(items)}
    return {"meta": meta, "items": items}, stats, sets


def write(path, data):
    with open(path, "w", encoding="utf-8") as f:
        f.write('{"meta": ' + json.dumps(data["meta"], ensure_ascii=False) + ',\n "items": {\n')
        f.write(",\n".join(f"  {json.dumps(k)}: {json.dumps(v)}" for k, v in sorted(data["items"].items())))
        f.write("\n }\n}\n")


def main():
    a = argparse.ArgumentParser()
    a.add_argument("cat", nargs="?", default="market_catalog.json")
    a.add_argument("out", nargs="?", default="en_cardmarket.json")
    a.add_argument("--files", help="folder with saved Cardmarket files (the Japanese step's --keep folder, or a test run)")
    a.add_argument("--rate", type=float, help="EUR to USD, for runs from saved files")
    a = a.parse_args()
    old = {}
    if os.path.exists(a.out):
        try:
            old = cm.load_local(a.out)
        except (OSError, ValueError):
            old = {}
    try:
        files = cm.get_files(a.files if a.files and os.path.isdir(a.files) and os.listdir(a.files) else None)
    except Exception as e:  # noqa: BLE001
        print(f"::warning::Cardmarket files didn't download ({e}); kept the old {a.out}")
        return 0
    cat = cm.load_local(a.cat)
    rate, src = (a.rate, "given") if a.rate else cm.eur_usd(old)
    data, stats, sets = build(files, cat, rate, src)
    print(f"Cardmarket {files.get('created', '')}: {dict(stats)}; €1 = US${rate} ({src})")
    if len(data["items"]) < MIN_ITEMS:
        print(f"::warning::only {len(data['items'])} English cards priced (need {MIN_ITEMS}); kept the old {a.out}")
        return 0
    write(a.out, data)
    return 0


if __name__ == "__main__":
    sys.exit(main())

"""
Japanese card prices from Cardmarket's public price guide (13 Dec 2026).

    python jp_cardmarket.py [jp_catalog.json] [jp_cardmarket.json] [--files DIR]

Cardmarket publishes a price guide and product catalog for every game, free for every user to download
(https://downloads.s3.cardmarket.com/productCatalog/...; One Piece is game 18). Since 2024 it keeps Japanese One Piece
cards in their own expansions, so those prices are sales of Japanese copies (in Europe, in EUR).

- Japanese expansions: the ones whose sealed products are named "(Non-English)", "(Asia Region Legal)" or "(Japanese)".
- Each of our Japanese booster / extra booster / starter deck sets is paired with the Japanese expansion holding the
  most card numbers of that set.
- Versions: Cardmarket's names don't say which version a product is ("Shanks (OP01-120)" three times), so a card
  number is matched only when Cardmarket and Bandai list the same number of versions, in order (Cardmarket product id
  order = Bandai's: the card, then _p1, _p2...). Reprints, promos and limited-product cards aren't matched.
- Result: jp_cardmarket.json {"meta": {...}, "items": {"j:<Bandai id>": [avg30, trend, low, avg7, idProduct]}} in EUR,
  with meta.eur_usd so the app can show A$. The app prices a Japanese card from avg30 (else trend).
- If the download fails or matches fewer than MIN_ITEMS cards, the old file is kept.
"""
import argparse
import collections
import datetime as dt
import gzip
import json
import os
import re
import sys
import urllib.request

BASE = "https://downloads.s3.cardmarket.com/productCatalog"
GAME = 18
FILES = {"singles": f"productList/products_singles_{GAME}.json", "sealed": f"productList/products_nonsingles_{GAME}.json",
         "prices": f"priceGuide/price_guide_{GAME}.json"}
UA = "OneMate price check (hello@onemate.au)"
JP_EXP = re.compile(r"Non-English|Asia Region Lega|\(Japanese\)", re.I)
NUM = re.compile(r"\(([A-Z]{1,4}\d{0,2}-\d{3})\)")
SET_CODE = re.compile(r"^(OP|EB|ST)\d+$")
SKIP_VER = ("Reprint", "Promo", "Limited product")
MIN_ITEMS = 1500
FX_SOURCES = [("frankfurter", "https://api.frankfurter.dev/v1/latest?base=EUR&symbols=USD", lambda j: j["rates"]["USD"]),
              ("open.er-api", "https://open.er-api.com/v6/latest/EUR", lambda j: j["rates"]["USD"])]
FALLBACK_EUR_USD = 1.08


def fetch_json(url, timeout=60):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        data = r.read()
    if data[:2] == b"\x1f\x8b":
        data = gzip.decompress(data)
    return json.loads(data)


def load_local(path):
    op = gzip.open if path.endswith(".gz") else open
    with op(path, "rt", encoding="utf-8") as f:
        return json.load(f)


def get_files(folder=None, keep=None):
    """{'singles': [...], 'sealed': [...], 'prices': [...], 'created': '...'} from Cardmarket (or a folder of saved copies).
    keep: a folder to leave the downloaded files in, so en_cardmarket.py reads the same copies instead of asking again."""
    out = {}
    for k, rel in FILES.items():
        name = os.path.basename(rel)
        if folder:
            p = os.path.join(folder, name)
            j = load_local(p if os.path.exists(p) else p + ".gz")
        else:
            j = fetch_json(f"{BASE}/{rel}")
            if keep:
                os.makedirs(keep, exist_ok=True)
                with open(os.path.join(keep, name), "w", encoding="utf-8") as f:
                    json.dump(j, f)
        out[k] = j.get("priceGuides") if k == "prices" else j.get("products")
        if k == "singles":
            out["created"] = j.get("createdAt", "")
    return out


def eur_usd(old):
    for name, url, pick in FX_SOURCES:
        try:
            return round(float(pick(fetch_json(url, 20))), 4), name
        except Exception as e:  # noqa: BLE001
            print(f"  ! {name}: {e}")
    if (old.get("meta") or {}).get("eur_usd"):
        return old["meta"]["eur_usd"], "last file"
    return FALLBACK_EUR_USD, "fallback"


def jp_expansions(sealed):
    return {x["idExpansion"] for x in sealed or [] if JP_EXP.search(x.get("name") or "")}


def our_sets(jp):
    """set code ('OP01', 'ST13') -> {card number: [our rows: the card, then _p1, _p2...]} (no reprints/promos)."""
    code = {s["id"]: str(s.get("code") or "").replace("-", "").upper() for s in jp.get("sets") or []}
    out = collections.defaultdict(lambda: collections.defaultdict(list))
    for r in jp.get("cards") or []:
        cid, g, num, ver = r[0], r[1], r[2], (r[8] if len(r) > 8 else "") or ""
        c = code.get(g, "")
        if not SET_CODE.match(c) or ver in SKIP_VER or not str(num).upper().startswith(c):
            continue
        out[c][str(num).upper()].append(r)
    def order(r):
        m = re.search(r"_p(\d+)$", str(r[0]))
        return int(m.group(1)) if m else (0 if str(r[0]).upper() == str(r[2]).upper() else 99)
    for d in out.values():
        for k in d:
            d[k].sort(key=order)
    return out


def match(files, jp):
    """{'j:<id>': idProduct} for Japanese cards whose versions line up with a Japanese Cardmarket expansion, and stats."""
    jpx = jp_expansions(files["sealed"])
    by_exp = collections.defaultdict(lambda: collections.defaultdict(list))
    for x in files["singles"] or []:
        if x.get("idExpansion") not in jpx:
            continue
        m = NUM.search(x.get("name") or "")
        if m:
            by_exp[x["idExpansion"]][m.group(1).upper()].append(x["idProduct"])
    ours = our_sets(jp)
    out, stats, sets = {}, collections.Counter(), {}
    for code, cards in ours.items():
        best = max(((e, sum(1 for n in nums if n.startswith(code))) for e, nums in by_exp.items()), key=lambda t: t[1], default=(None, 0))
        if not best[1]:
            stats["sets_without_expansion"] += 1
            continue
        e = best[0]
        got = 0
        for num, rows in cards.items():
            pids = sorted(by_exp[e].get(num) or [])
            if not pids:
                stats["card_not_on_cardmarket"] += 1
                continue
            if len(pids) != len(rows):
                stats["versions_differ"] += 1
                continue
            for pid, r in zip(pids, rows):
                out["j:" + str(r[0])] = pid
                got += 1
        sets[code] = [e, got]
    stats["matched"] = len(out)
    return out, stats, sets


def build(files, jp, rate, rate_src):
    pairs, stats, sets = match(files, jp)
    pg = {x["idProduct"]: x for x in files["prices"] or []}
    def r2(v):
        return round(float(v), 2) if v not in (None, "") and float(v) > 0 else None
    items = {}
    for k, pid in pairs.items():
        p = pg.get(pid) or {}
        row = [r2(p.get("avg30")), r2(p.get("trend")), r2(p.get("low")), r2(p.get("avg7")), pid]
        if row[0] is not None or row[1] is not None:
            items[k] = row
    stats["priced"] = len(items)
    meta = {"source": "Cardmarket price guide (Japanese expansions)", "file_date": files.get("created", ""),
            "updated": dt.date.today().isoformat(), "currency": "EUR", "eur_usd": rate, "fx_src": rate_src,
            "fields": ["avg30", "trend", "low", "avg7", "idProduct"], "items": len(items)}
    return {"meta": meta, "items": items}, stats, sets


def main():
    a = argparse.ArgumentParser()
    a.add_argument("jp", nargs="?", default="jp_catalog.json")
    a.add_argument("out", nargs="?", default="jp_cardmarket.json")
    a.add_argument("--files", help="folder with saved Cardmarket files (test runs)")
    a.add_argument("--keep", help="folder to leave the downloaded files in for en_cardmarket.py")
    a = a.parse_args()
    old = {}
    if os.path.exists(a.out):
        try:
            old = load_local(a.out)
        except (OSError, ValueError):
            old = {}
    try:
        files = get_files(a.files, a.keep)
    except Exception as e:  # noqa: BLE001
        print(f"::warning::Cardmarket files didn't download ({e}); kept the old {a.out}")
        return 0
    jp = load_local(a.jp)
    rate, src = eur_usd(old) if not a.files else (FALLBACK_EUR_USD, "fallback (test)")
    data, stats, sets = build(files, jp, rate, src)
    print(f"Cardmarket {files.get('created', '')}: {dict(stats)}; €1 = US${rate} ({src})")
    print("sets:", " ".join(f"{c}:{n}" for c, (_e, n) in sorted(sets.items())))
    if len(data["items"]) < MIN_ITEMS:
        print(f"::warning::only {len(data['items'])} Japanese cards priced (need {MIN_ITEMS}); kept the old {a.out}")
        return 0
    with open(a.out, "w", encoding="utf-8") as f:
        f.write('{"meta": ' + json.dumps(data["meta"], ensure_ascii=False) + ',\n "items": {\n')
        f.write(",\n".join(f"  {json.dumps(k)}: {json.dumps(v)}" for k, v in sorted(data["items"].items())))
        f.write("\n }\n}\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())

#!/usr/bin/env python3
"""
Riftbound (League of Legends TCG) prices for OneMate, from TCGCSV (tcgcsv.com, a free daily copy of
TCGplayer's catalogue and prices). The same pipeline as One Piece, for a second game.

    python riftbound_catalog.py            sync today's prices, then write riftbound_catalog.json
    python riftbound_catalog.py --build    only rebuild riftbound_catalog.json from riftbound_prices.json
    python riftbound_catalog.py --force    sync even if TCGCSV hasn't changed
    python riftbound_catalog.py --backfill once: the last 35 days of prices from tcgcsv.com's daily archives
                                           (so 7-day moves and price lines work from the first day; needs 7z)

Files (both in the repo, committed by the "Market data prices" workflow):
  riftbound_prices.json    the saved copy: every product with its market price whenever it changed (35 days)
  riftbound_catalog.json   what the app reads, same layout as market_catalog.json:
      {"meta": {...}, "sets": [...], "cards": [[id, set_id, number, name, rarity, type, market, low, [[days_ago, price], ...], card type?], ...]}
    The app keys these cards 'r:<TCGplayer product id>' (One Piece is 't:'), so a collection item says which
    game it belongs to by its card key alone.

Card numbers: TCGplayer gives "076a/298"; the app shows "OGN-076a" (set code + number), the way players write them.
No Discord, no secrets.
"""
import argparse
import datetime as dt
import glob
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request

import tcgplayer as tp

HERE = os.path.dirname(os.path.abspath(__file__))
CATEGORY = 89                       # "Riftbound: League of Legends Trading Card Game" on TCGplayer
CATEGORY_NAME = "riftbound"
PRICES = os.path.join(HERE, "riftbound_prices.json")
OUT = os.path.join(HERE, "riftbound_catalog.json")

# The main sets (booster sets). Anything else is a promo set or a special product (bundles, Proving Grounds…).
BOOSTERS = {"OGN", "SFD", "UNL", "VEN", "RAD", "LGC", "SGN"}


def kind_of(abbr, name):
    a, n = (abbr or "").upper(), (name or "").lower()
    if "promo" in n or a in {"PR", "OPP", "JDG"}:
        return "promo"
    if a in BOOSTERS:
        return "booster"
    return "other"


def find_category(log=print):
    try:
        for c in tp.get_json(f"{tp.TCGCSV}/tcgplayer/categories").get("results") or []:
            if CATEGORY_NAME in f"{c.get('name', '')} {c.get('displayName', '')}".lower():
                return int(c["categoryId"])
    except Exception as e:  # noqa: BLE001
        log(f"   ! Riftbound: couldn't read the category list ({e}); using {CATEGORY}")
    return CATEGORY


def card_num(abbr, number):
    """'OGN', '076a/298' -> 'OGN-076a'. No number (sealed) -> ''."""
    n = str(number or "").strip()
    if not n:
        return ""
    n = n.split("/")[0].strip().upper()
    n = re.sub(r"(\d)([A-Z]+)$", lambda m: m.group(1) + m.group(2).lower(), n)   # 076A -> 076a (alternate art)
    return f"{abbr.upper()}-{n}" if abbr and not n.startswith(abbr.upper()) else n


def note_types(store, products):
    """Riftbound card type (Legend, Champion Unit, Rune, Battlefield…) on each price row: the app uses Legend as a
    deck's leader."""
    items = store["items"]
    for p in products or []:
        ct = str(tp.extended(p).get("Card Type") or tp.extended(p).get("CardType") or "").strip()
        if not ct:
            continue
        pid = str(p.get("productId"))
        for k in (pid, pid + ":Normal", pid + ":Foil"):
            if k in items:
                items[k]["ct"] = ct


def sync(store, force=False, log=print, sleep=time.sleep):
    """Like tcgplayer.sync, for Riftbound. -> 'same', 'done' or 'partial'."""
    stamp = tp._get(f"{tp.TCGCSV}/last-updated.txt").decode("utf-8", "replace").strip()
    if not force and stamp and stamp == store.get("updated"):
        log(f"   (Riftbound: TCGCSV still has {stamp}, already synced)")
        return "same"
    cat = find_category(log)
    store["category"] = cat
    groups = tp.get_json(f"{tp.TCGCSV}/tcgplayer/{cat}/groups").get("results") or []
    if not groups:
        raise OSError("TCGCSV returned no sets for Riftbound")
    day = tp.day_of(stamp)
    seen, failed = set(), set()
    t0 = time.time()
    for g in groups:
        gid = g.get("groupId")
        try:
            products = tp.get_json(f"{tp.TCGCSV}/tcgplayer/{cat}/{gid}/products").get("results") or []
            sleep(tp.GAP)
            prices = tp.get_json(f"{tp.TCGCSV}/tcgplayer/{cat}/{gid}/prices").get("results") or []
            sleep(tp.GAP)
        except Exception as e:  # noqa: BLE001
            log(f"   ! Riftbound: {g.get('name')}: {e}")
            failed.add(str(gid))
            continue
        tp.apply_group(store, g, products, prices, day, seen)
        note_types(store, products)
    for k in [k for k, it in store["items"].items() if k not in seen and it.get("g") not in failed]:
        del store["items"][k]
    tp.prune(store, day)
    tp.get_fx(store, {}, log)
    store["synced"] = round(time.time())
    store["day"] = day
    ok = len(failed) <= tp.MAX_FAILED_SHARE * len(groups)
    if ok:
        store["updated"] = stamp
    log(f"   (Riftbound: {len(seen):,} prices from {len(groups) - len(failed)}/{len(groups)} sets in "
        f"{time.time() - t0:.0f}s; US$1 = A${store['fx']['rate']:g})")
    return "done" if ok else "partial"


def _insert(h, day, price):
    """Put an older price into a history list (sorted by day, a point only where the price changed)."""
    if price is None:
        return
    price = round(float(price), 2)
    i = 0
    while i < len(h) and h[i][0] < day:
        i += 1
    if i < len(h) and h[i][0] == day:
        return                                     # the live sync already has this day
    h.insert(i, [day, price])
    # drop points that repeat the price before them
    j = 1
    while j < len(h):
        if h[j][1] == h[j - 1][1]:
            h.pop(j)
        else:
            j += 1


def backfill(store, days=35, every=2, log=print):
    """Market prices of the last `days` days from tcgcsv.com's daily archives (7z, one per day, all games;
    only Riftbound's folder is unpacked). Their guidelines: custom User-Agent, each archive downloaded once."""
    if not shutil.which("7z"):
        raise SystemExit("7z is needed for --backfill (apt install p7zip-full)")
    cat = int(store.get("category") or CATEGORY)
    items = store["items"]
    today = dt.date.fromordinal(int(store.get("day") or dt.date.today().toordinal()))
    tmp = tempfile.mkdtemp()
    n = 0
    try:
        for back in range(days, 0, -every):
            day = today - dt.timedelta(days=back)
            name = f"prices-{day.isoformat()}.ppmd.7z"
            arc = os.path.join(tmp, name)
            try:
                req = urllib.request.Request(f"{tp.TCGCSV}/archive/tcgplayer/{name}", headers={"User-Agent": tp.UA})
                with urllib.request.urlopen(req, timeout=120) as r, open(arc, "wb") as f:
                    shutil.copyfileobj(r, f)
            except Exception as e:  # noqa: BLE001
                log(f"  ! {day}: {e}")
                continue
            out = os.path.join(tmp, "x")
            subprocess.run(["7z", "x", "-y", f"-o{out}", arc, f"-ir!*/{cat}/*"], check=False, capture_output=True)
            found = 0
            for pf in glob.glob(os.path.join(out, "*", str(cat), "*", "prices")):
                try:
                    rows = json.load(open(pf)).get("results") or []
                except Exception:  # noqa: BLE001
                    continue
                for r in rows:
                    if r.get("productId") is None:
                        continue
                    pid, sub = str(r["productId"]), str(r.get("subTypeName") or "Normal")
                    k = pid if pid in items else f"{pid}:{sub}"
                    if k not in items:
                        continue
                    _insert(items[k].setdefault("h", []), day.toordinal(), r.get("marketPrice"))
                    found += 1
            shutil.rmtree(out, ignore_errors=True)
            os.remove(arc)
            n += 1
            log(f"  {day}: {found} prices")
            time.sleep(1.0)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    tp.prune(store, today.toordinal())
    log(f"read {n} archives")


def iso(day):
    try:
        return dt.date.fromordinal(int(day)).isoformat()
    except (TypeError, ValueError, OverflowError):
        return ""


def build(store, out=OUT):
    today = int(store.get("day") or dt.date.today().toordinal())
    groups = store.get("groups") or {}
    sets = [{"id": str(gid), "code": g.get("a", ""), "name": g.get("n", ""), "date": g.get("d", ""),
             "kind": kind_of(g.get("a", ""), g.get("n", ""))} for gid, g in groups.items()]
    # the set's printed size: the most common "/298" on its cards (overnumbered cards go past it; the scanner and the
    # box maths use it)
    sizes = {}
    for it in (store.get("items") or {}).values():
        m = re.search(r"/(\d{2,3})$", str(it.get("num") or ""))
        if m:
            c = sizes.setdefault(str(it.get("g")), {})
            c[m.group(1)] = c.get(m.group(1), 0) + 1
    for s in sets:
        if sizes.get(s["id"]):
            s["size"] = int(max(sizes[s["id"]].items(), key=lambda kv: kv[1])[0])
    sets.sort(key=lambda s: (s["date"], s["code"]), reverse=True)
    abbr = {gid: g.get("a", "") for gid, g in groups.items()}
    # A product with two price rows (Normal and Foil) is saved as '<id>:Normal' and '<id>:Foil'. The app keys
    # cards by product id, so one row per product: the Normal price when there is one (the usual copy), else Foil.
    best = {}
    for key, it in (store.get("items") or {}).items():
        pid, _, sub = str(key).partition(":")
        rank = 0 if sub in ("", "Normal") else 1
        if pid not in best or rank < best[pid][0] or (rank == best[pid][0] and it.get("m") is not None and best[pid][1].get("m") is None):
            best[pid] = (rank, it, sub)
    uniq = []
    for pid, (_rank, it, sub) in best.items():
        hist = [[today - d, p] for d, p in (it.get("h") or []) if today - d <= 35 and p is not None]
        g = str(it.get("g", ""))
        name = re.sub(r"\s+", " ", it.get("n", "")).strip()
        if sub:
            name = re.sub(r"\s*\(" + re.escape(sub) + r"\)$", "", name) + (" (Foil)" if sub == "Foil" and "foil" not in name.lower() else "")
        row = [pid, g, card_num(abbr.get(g, ""), it.get("num")), name, it.get("r") or "", it.get("t") or "card",
               it.get("m"), it.get("l"), hist]
        if it.get("ct"):
            row.append(it["ct"])          # 10th place: the card type (the app reads it as `ct`)
        uniq.append(row)
    uniq.sort(key=lambda r: (r[1], r[2], r[3]))
    fx = store.get("fx") or {}
    meta = {"game": "riftbound", "source": "TCGplayer market prices via tcgcsv.com", "updated": iso(today),
            "fx": fx.get("rate"), "fx_date": fx.get("date", ""), "cards": len(uniq), "sets": len(sets)}
    tmp = out + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write('{"meta": ' + json.dumps(meta, ensure_ascii=False) + ",\n")
        f.write(' "sets": ' + json.dumps(sets, ensure_ascii=False, separators=(",", ":")) + ",\n")
        f.write(' "cards": [\n')
        f.write(",\n".join(json.dumps(r, ensure_ascii=False, separators=(",", ":")) for r in uniq))
        f.write("\n]}\n")
    os.replace(tmp, out)
    print(f"riftbound_catalog.json: {len(uniq):,} products in {len(sets)} sets, prices of {meta['updated']}")
    return meta


def main():
    ap = argparse.ArgumentParser(description="Riftbound prices from TCGCSV for OneMate")
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--build", action="store_true", help="only rebuild riftbound_catalog.json")
    ap.add_argument("--backfill", action="store_true", help="once: add the last 35 days from tcgcsv.com's archives")
    a = ap.parse_args()
    store = tp.load_store(PRICES)
    store["category"] = CATEGORY
    if not a.build:
        try:
            result = sync(store, force=a.force)
        except Exception as e:  # noqa: BLE001
            print(f"   ! Riftbound sync failed: {e}")
            return 0 if os.path.exists(OUT) else 1      # keep yesterday's file rather than failing the whole job
        if result != "same":
            tp.save_store(store, PRICES)
    if a.backfill and store["items"]:
        backfill(store)
        tp.save_store(store, PRICES)
    if not store["items"]:
        print("   ! Riftbound: no prices yet")
        return 1
    build(store)
    return 0


if __name__ == "__main__":
    sys.exit(main())

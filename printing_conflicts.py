"""Printing conflict monitor (upgrade 6B, 20 Dec 2026): finds sold transactions that sit under more than one
catalogue printing, and graded sales sitting in a raw card's price.

    python printing_conflicts.py            audit the saved data, print the conflicts, save them for the owner
    python printing_conflicts.py --dry      print only; write nothing

An eBay item is one sale of one card. When the same item number is filed under two printings, at least one of the
two prices is built on evidence that isn't its own. Two pipelines are audited, separately:

  ledger   market_ledger/ : the permanent sales record behind Market intelligence and the Top Pick follow-ups.
           The valuation engine (market_value.resolve_shared) already leaves a shared sale out of every printing
           unless its photo matched exactly one of them. So here a conflict is evidence ON HOLD ("quarantined"),
           and the impact is what the value would have been with it.
  comps    ebay_comps.json : the "last sold on eBay" prices on card pages, which the deal rules also read.

Nothing is deleted and no price is changed by this file. It writes printing_conflicts.json (keys whose price leans
on shared evidence; pick_tracker stamps a recommendation made on one of them) and, with the database secrets, one
row per conflict to Supabase (printing_conflicts, owner only), where the owner records a resolution.

Kinds (the first that applies):
  language          an English and a Japanese printing share a sale
  don               a DON!! card is involved
  jp_parallel       Japanese printings of one card number (base / parallels) share a sale
  promo_regular     one card number, a promo / prize printing and a regular one
  alt_art           one card number, different artwork versions
  different_card    different card numbers share a sale
  graded_in_raw     a graded (slabbed) sale counted in a raw card's price        (comps pipeline only)
"""
import argparse
import datetime as dt
import hashlib
import json
import os
import re
import statistics
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import market_value as mv   # noqa: E402
import market_intel as mi   # noqa: E402

VERSION = 1
OUT = "printing_conflicts.json"
MAX_IDS = 40                 # sale ids kept per conflict (the count is always exact)
SLAB = re.compile(r"\b(psa|bgs|cgc|tgs|ars|beckett|graded|slab(bed)?)\b", re.I)
PROMO = re.compile(r"promo|prize|tournament|championship|winner|finalist|judge|event|anniversary|pre-?release|gift|"
                   r"magazine|jump|film|sealed battle|treasure cup|regional|serial", re.I)
ALT = re.compile(r"alternate art|alt art|parallel|manga|\bsp\b|special|full art|treasure rare|\(.*\)", re.I)
RESOLUTION = {
    "language": "Check the language on each sale's photo; a sale belongs to one language only. Keep them on hold until the photo decides.",
    "don": "DON!! cards share names across sets: open each sale and file it under the set and artwork in its photo.",
    "jp_parallel": "Japanese parallels share one card number. Keep only sales whose photo matches this parallel; the rest stay on hold.",
    "promo_regular": "A promo and the regular card share a number. File each sale by the stamp or artwork in its photo.",
    "alt_art": "Different artwork of one number. File each sale by its photo; a title without version words can't decide.",
    "different_card": "Two different card numbers share a sale: likely a lot or a title naming both. Leave it out of both.",
    "graded_in_raw": "A slabbed copy is priced with raw copies. Move it to the card's graded record or leave it out.",
}


def card_info(cat, jp):
    """key -> {"num", "name", "set", "rarity", "kind", "lang"} for every catalogue printing."""
    def names(doc):
        return {str(x.get("id")): " ".join(str(v) for v in (x.get("code"), x.get("name")) if v) for x in doc.get("sets") or [] if isinstance(x, dict)}
    sets, jsets = names(cat), names(jp)
    out = {}
    for c in cat.get("cards") or []:
        out["t:" + str(c[0])] = {"num": str(c[2] or ""), "name": str(c[3] or ""), "set": str(sets.get(str(c[1])) or c[1]),
                                 "rarity": str(c[4] or ""), "kind": c[5] if len(c) > 5 else "card", "lang": "en",
                                 "price_usd": c[6] if len(c) > 6 else None}
    for r in jp.get("cards") or []:
        out["j:" + str(r[0])] = {"num": str(r[2] or str(r[0]).split("_")[0]), "name": str(r[3] or "") + (f" ({r[8]})" if len(r) > 8 and r[8] else ""),
                                 "set": str(jsets.get(str(r[1])) or r[1] or ""),
                                 "rarity": str(r[4] or ""), "kind": "card", "lang": "ja",
                                 "version": str(r[0]).split("_", 1)[1] if "_" in str(r[0]) else "", "price_usd": None}
    return out


def lang_of(key):
    return "ja" if str(key).startswith("j:") else "en" if str(key).startswith("t:") else "?"


def kind_of(keys, info):
    """Which kind of conflict a group of printing keys is (see the list at the top)."""
    cards = [info.get(k) or {} for k in keys]
    if len({lang_of(k) for k in keys} - {"?"}) > 1:
        return "language"
    if any(c.get("kind") == "don" or "don!!" in str(c.get("name")).lower() for c in cards):
        return "don"
    nums = {str(c.get("num") or "").upper() for c in cards}
    if len(nums) > 1 or "" in nums:
        return "different_card"
    if all(str(k).startswith("j:") for k in keys):
        return "jp_parallel"
    promo = [bool(PROMO.search(f"{c.get('name')} {c.get('set')}")) for c in cards]
    if any(promo) and not all(promo):
        return "promo_regular"
    return "alt_art"


def conflict_key(pipeline, kind, keys):
    return f"{pipeline}:{kind}:" + "+".join(sorted(keys))


def _sig(ids):
    return hashlib.sha1(",".join(sorted(ids)).encode()).hexdigest()[:16]


def _median(xs):
    xs = [x for x in xs if x is not None]
    return round(statistics.median(xs), 2) if xs else None


def _impact(with_shared, without):
    """{"with", "without", "pct"}: the median counting the shared sales against the median leaving them out."""
    a, b = _median(with_shared), _median(without)
    return {"with": a, "without": b, "n_with": len(with_shared), "n_without": len(without),
            "pct": round((a - b) / b * 100, 1) if a is not None and b else None}


def _row(pipeline, kind, keys, ids, info, impact, held, today):
    keys = sorted(keys)
    return {"conflict_key": conflict_key(pipeline, kind, keys), "pipeline": pipeline, "kind": kind, "printing_keys": keys,
            "cards": [dict({"key": k}, **{f: (info.get(k) or {}).get(f) for f in ("num", "name", "set", "rarity", "lang")}) for k in keys],
            "sale_ids": sorted(ids)[:MAX_IDS], "sale_count": len(ids), "sale_sig": _sig(ids), "impact": impact,
            "quarantined": bool(held), "recommended": RESOLUTION[kind], "detector": VERSION, "last_seen": today}


def ledger_conflicts(ledger, info, today):
    """Shared sales in the permanent record. The engine holds them out, so every one is quarantined."""
    raw = {k: ledger.rows(k) for k in ledger.keys()}
    keep, _amb = mv.resolve_shared(raw)
    owners = {}
    for key, rows in raw.items():
        base = str(key).split("|")[0]
        for s in rows:
            if s.get("id"):
                owners.setdefault(s["id"], set()).add(base)
    groups = {}
    for sid, bases in owners.items():
        if len(bases) > 1:
            groups.setdefault(frozenset(bases), set()).add(sid)
    out = []
    for bases, ids in groups.items():
        impact = {}
        for b in bases:
            every = [s["price"] for s in raw.get(b, []) if s.get("grade", "RAW") == "RAW" and not s.get("offer")]
            kept = [s["price"] for s in keep.get(b, []) if s.get("grade", "RAW") == "RAW" and not s.get("offer")]
            impact[b] = _impact(every, kept)
        out.append(_row("ledger", kind_of(bases, info), bases, ids, info, impact, True, today))
    return out


def comps_conflicts(comps, info, today):
    """Shared sales, and slabs in raw prices, in the card pages' sold prices (ebay_comps.json "items")."""
    items = (comps or {}).get("items") or {}
    owners, sales_of = {}, {}
    out = []
    for key, e in items.items():
        if "|" in str(key) or not isinstance(e, dict):
            continue                                     # a card's own slab entries ('t:1|PSA 10') are graded on purpose
        rows = []
        for s in e.get("sales") or []:
            sid = mv.item_id(s.get("url"))
            if not sid:
                continue
            rows.append((sid, s.get("price"), s))
            owners.setdefault(sid, set()).add(key)
        sales_of[key] = rows
        slabs = {sid for sid, _p, s in rows if str(s.get("grade") or "Raw").lower() != "raw" or SLAB.search(str(s.get("title") or ""))}
        if slabs and key in info:
            every = [p for _sid, p, _s in rows]
            out.append(_row("comps", "graded_in_raw", [key], slabs, info, {key: _impact(every, [p for sid, p, _s in rows if sid not in slabs])},
                            False, today))
    groups = {}
    for sid, keys in owners.items():
        if len(keys) > 1:
            groups.setdefault(frozenset(keys), set()).add(sid)
    for keys, ids in groups.items():
        impact = {k: _impact([p for _sid, p, _s in sales_of[k]], [p for sid, p, _s in sales_of[k] if sid not in ids]) for k in keys}
        out.append(_row("comps", kind_of(keys, info), keys, ids, info, impact, False, today))
    return out


def audit(here=HERE, today=None, cat=None, jp=None, comps=None, ledger=None):
    """Every conflict in the saved data, biggest valuation impact first."""
    cat = cat if cat is not None else mi._load(os.path.join(here, "market_catalog.json"), {})
    jp = jp if jp is not None else mi._load(os.path.join(here, "jp_catalog.json"), {})
    comps = comps if comps is not None else mi._load(os.path.join(here, "ebay_comps.json"), {})
    today = (mv.day_of(today) or dt.datetime.now(dt.timezone.utc).date()).isoformat()
    info = card_info(cat, jp)
    for k, e in ((comps or {}).get("items") or {}).items():      # cards outside both catalogues: named by their search
        if k not in info and isinstance(e, dict) and e.get("q"):
            info[k] = {"num": "", "name": str(e["q"]).replace("one piece ", "", 1), "set": "", "rarity": "", "kind": "other", "lang": None}
    if ledger is None:
        ledger = mi.Ledger(here, cat, jp).load_all()
    rows = ledger_conflicts(ledger, info, today) + comps_conflicts(comps, info, today)

    def size(r):
        return max([abs(v["pct"]) for v in r["impact"].values() if v.get("pct") is not None] or [0])
    return sorted(rows, key=lambda r: (-size(r), r["conflict_key"]))


def affected(rows, resolved=()):
    """{printing key: [conflict_key, ...]} for conflicts that still let shared evidence into a price: the comps
    pipeline's (the ledger's are already held out by the engine), minus the ones the owner has settled."""
    out = {}
    for r in rows:
        if r["quarantined"] or r["conflict_key"] in set(resolved):
            continue
        for k in r["printing_keys"]:
            out.setdefault(k, []).append(r["conflict_key"])
    return out


def save_local(rows, here=HERE, resolved=()):
    doc = {"v": VERSION, "at": dt.datetime.now(dt.timezone.utc).isoformat(timespec="minutes"), "n": len(rows),
           "by_kind": {}, "affected": affected(rows, resolved)}
    for r in rows:
        doc["by_kind"][r["kind"]] = doc["by_kind"].get(r["kind"], 0) + 1
    old = mi._load(os.path.join(here, OUT), {}) or {}
    if {k: v for k, v in old.items() if k != "at"} != {k: v for k, v in doc.items() if k != "at"}:    # no churn when nothing moved
        with open(os.path.join(here, OUT), "w", encoding="utf-8") as f:
            json.dump(doc, f, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
    return doc


def held_keys(here=HERE):
    """Printing keys whose card-page price leans on shared evidence (from the last audit). {} when never audited."""
    return (mi._load(os.path.join(here, OUT), {}) or {}).get("affected") or {}


def save(rows, sb=None, log=print):
    """Upsert the detection side of each conflict. The owner's status, note and resolution are never sent, so a
    re-run can't overwrite them (the database reopens a settled conflict by itself when new shared sales appear).
    Returns the conflict keys the owner has settled, or None when the database isn't reachable. Never raises."""
    try:
        if sb is None:
            if not os.environ.get("SUPABASE_URL") or not os.environ.get("SUPABASE_SERVICE_KEY"):
                return None
            import push_alerts as pa
            sb = pa.sb
        for i in range(0, len(rows), 200):
            sb("POST", "printing_conflicts?on_conflict=conflict_key", rows[i:i + 200], prefer="resolution=merge-duplicates,return=minimal")
        done = sb("GET", "printing_conflicts?select=conflict_key&status=in.(resolved,not_a_conflict)&limit=5000") or []
        return [r["conflict_key"] for r in done]
    except Exception as e:  # noqa: BLE001
        log(f"::notice::printing conflicts not saved ({type(e).__name__}: {str(e)[:160]})")
        return None


def text(rows, top=12):
    by = {}
    for r in rows:
        by[(r["pipeline"], r["kind"])] = by.get((r["pipeline"], r["kind"]), 0) + 1
    lines = [f"printing conflicts: {len(rows)}"] + [f"  {p:<7} {k:<15} {n}" for (p, k), n in sorted(by.items())]
    for r in rows[:top]:
        names = " / ".join(f"{c['num'] or c['key']} {c['name']}"[:38] for c in r["cards"])
        worst = max([abs(v["pct"]) for v in r["impact"].values() if v.get("pct") is not None] or [0])
        lines.append(f"  [{r['pipeline']}/{r['kind']}] {names}: {r['sale_count']} sale(s), up to {worst}% on the median"
                     f"{' (on hold)' if r['quarantined'] else ''}")
    return "\n".join(lines)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry", action="store_true")
    a = ap.parse_args()
    rows = audit()
    print(text(rows))
    if not a.dry:
        settled = save(rows)
        save_local(rows, resolved=settled or ())
    return 0


if __name__ == "__main__":
    sys.exit(main())

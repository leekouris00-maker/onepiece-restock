"""Checked sold prices for card pages (16 Dec 2026).

Lee, looking at the Tashigi OP12-031 Flagship Battle deal: the board said "sells for A$54" while the card's own page
said "no price yet". The board's live sold checks (top_pick_checks.json: recent eBay sales of one exact Japanese
printing, raw copies only) were never shown on the card they belong to. The daily sweep (ebay_comps.py) only reaches
a few promo printings a day, so prize and promo cards sat without a price.

This writes ebay_checked_sold.json: {"items": {"j:<card id>": {median, count, newest, p25, p75, at, v, check}}} in US$,
the same shape as an ebay_comps.json entry, which the app lays under the sweep (the sweep wins when it has a price).

A check is keyed by number + version words ("ja|OP12-031|tournament"), a card page by catalogue id. A check is only
given to a card when EXACTLY ONE Japanese version of that number has those version words: two parallels, or a card and
its reprint, share words, so those are left alone. Never another printing's sales (Lee, 12 Dec).

Two more guards, from reading the first run's output by eye:
  - A check with NO version words (the plain card) is never used. Sellers leave "parallel" out of titles all the
    time, so those pools mix in dearer printings (Nami EB05-055 plain "sold" for US$71, Boa Hancock ST17-004 for
    US$471). Plain cards get their price from Cardmarket or the sweep.
  - At least MIN_SALES sales (5, not the board's 3): this number is shown as the card's price, not used as one check
    among several.

Run:  python checked_sold.py          (after ebay_value.py)
"""
import datetime
import json
import os
import re
import statistics
import sys
import time

import printing_identity as pid
import top_pick as tp

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = "ebay_checked_sold.json"
MIN_SALES = 5
KEEP_SALES = 10           # sales kept with each price (what ebay_comps.py keeps for a looked-up card)
KEEP_DAYS = 30            # a price stays this long after the check that made it (checks themselves are dropped sooner)


def _load(here, name):
    try:
        return json.load(open(os.path.join(here, name), encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def versions(jp, catalog):
    """NUMBER -> [(app key, sorted version words)]: printing_identity.versions (20 Dec 2026: one copy, shared)."""
    import printing_identity as pid
    return pid.versions(jp, catalog)


def has_price(item, now):
    """The daily sweep already prices this card (same test as top_pick.sold_for)."""
    return bool(item and (item.get("v") or 0) >= 2 and (item.get("count") or 0) >= tp.LOOSE_MIN_SOLD and item.get("median")
                and tp._days_ago(item.get("newest") or item.get("at"), now) <= tp.LOOSE_SOLD_DAYS)


def entry(check, now):
    """One check -> a price entry in US$, or None (too few recent sales, or a spread too wide to be one printing)."""
    sales = [s for s in check.get("sales") or [] if tp._days_ago(s[0], now) <= tp.LOOSE_SOLD_DAYS]
    prices = [float(s[1]) for s in sales]
    if len(prices) < MIN_SALES:
        return None
    lo, hi = tp._quartiles(prices)
    if lo and hi > tp.SPREAD * lo:
        return None
    at = datetime.datetime.fromtimestamp(check.get("at") or now, datetime.timezone.utc)
    # 20 Dec 2026: the sales themselves go along (newest first, the 10 the card page shows from), in the shape of a
    # sweep entry's sales. Without them the page showed the price with no "Last sold" list and no price guide. A
    # check keeps the day and the price of each sale, not its eBay address, so these rows have no link.
    newest = sorted(sales, key=lambda s: s[0], reverse=True)[:KEEP_SALES]
    return {"median": round(statistics.median(prices), 2), "count": len(prices), "newest": max(s[0] for s in sales),
            "p25": round(lo, 2), "p75": round(hi, 2), "at": at.strftime("%Y-%m-%dT%H:%M+00:00"), "v": 3, "check": True,
            "q": check.get("q") or "",
            "sales": [{"price": round(float(s[1]), 2), "sold": s[0], "offer": False, "grade": "Raw"} for s in newest]}


def mixed_artwork(feed):
    """A single title group with conflicting identified pictures is unsafe.
    20 Dec 2026: a photo result made with the exact-printing test (pcheck "x") counts by the ONE printing it shows
    ("k"), and not at all when it shows none. The older results only name the best-scoring picture, and two printings
    that share an artwork (a stamped anniversary copy and the parallel it was made from) score level, so the "best"
    flips between them from photo to photo and looked like a conflict (Nami OP11-054 anniversary). Old results still
    count by name until they are made again."""
    names = {}
    for item in feed.get("items") or []:
        pic = item.get("pcheck") or {}
        if item.get("lang") != "ja" or pic.get("v") != "match":
            continue
        shown = pic.get("k") if pic.get("x") else pic.get("name")
        if shown:
            names.setdefault(tp.check_key(item), set()).add(shown)
    return {key for key, pictures in names.items() if len(pictures) > 1}


def build(checks, vers, comps, old, now, *, blocked=frozenset()):
    """{app key: entry}. old: the entries from the last run (kept KEEP_DAYS, while their newest sale is still recent)."""
    items, skipped = {}, {"plain": 0, "shared": 0, "unknown": 0, "few": 0, "swept": 0}
    sweep = (comps or {}).get("items") or {}
    for key, check in (checks or {}).items():
        lang, _, rest = key.partition("|")
        num, _, tg = rest.partition("|")
        if lang != "ja":
            continue                      # English checks are keyed by TCGplayer product: the sweep already covers those
        want = sorted(t for t in tg.split(",") if t)
        if not want:
            skipped["plain"] += 1
            continue
        # 20 Dec 2026: the same answer the board and the Deal Checker get (printing_identity.by_words): the one
        # printing with these words, or the one printing they still fit when the title says less ("promo" for the
        # only promo). Several fit: left alone.
        r = pid.by_words(vers.get(num.upper(), []), want, "j:" + num.upper())
        fits = [r.key] if r.key else list(r.candidates)
        if not r.key or key in blocked:
            skipped["shared" if fits else "unknown"] += 1
            continue
        if has_price(sweep.get(fits[0]), now):
            skipped["swept"] += 1
            continue
        e = entry(check, now)
        if not e:
            skipped["few"] += 1
            continue
        e["source_key"] = key
        items[fits[0]] = e
    # Historical summaries expire immediately if the catalogue gains a rival
    # printing or changes the product associated with the original check.
    eligible = {}
    for num, variants in vers.items():
        for product, tags in variants:
            if tags:
                source = f"ja|{num}|{','.join(sorted(tags))}"
                eligible.setdefault(source, []).append(product)
    for k, e in (old or {}).items():
        if k in items or has_price(sweep.get(k), now) or not isinstance(e, dict) or e.get("source_key") in blocked:
            continue
        try:
            made = datetime.datetime.strptime(e["at"], "%Y-%m-%dT%H:%M%z").timestamp()
        except (KeyError, ValueError):
            continue
        if now - made <= KEEP_DAYS * 86400 and tp._days_ago(e.get("newest"), now) <= tp.LOOSE_SOLD_DAYS and (e.get("count") or 0) >= MIN_SALES \
                and eligible.get(e.get("source_key")) == [k]:
            items[k] = e
    return items, skipped


def main(here=HERE, now=None):
    now = now or time.time()
    vers = versions(_load(here, "jp_catalog.json"), _load(here, "market_catalog.json"))
    if not vers:
        print("::warning::Checked sold prices: no Japanese catalogue; the old file is kept.")
        return 0
    old = (_load(here, OUT).get("items") or {})
    blocked = mixed_artwork(_load(here, "ebay_value.json"))
    items, skipped = build(tp.load_checks(here), vers, tp.load_comps(here), old, now, blocked=blocked)
    with open(os.path.join(here, OUT), "w", encoding="utf-8") as f:
        json.dump({"updated": int(now), "items": items}, f, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
    print(f"Checked sold prices: {len(items)} cards priced from the board's sold checks "
          f"(left out: {skipped['plain']} plain cards, {skipped['shared']} share version words with another printing, {skipped['unknown']} not in the catalogue, "
          f"{skipped['few']} too few or too mixed sales, {skipped['swept']} already priced by the sweep)")
    return 0


if __name__ == "__main__":
    sys.exit(main())

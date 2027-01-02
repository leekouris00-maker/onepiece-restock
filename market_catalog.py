"""
Builds market_catalog.json for the One Piece market-data page from tcgplayer_prices.json.

    python market_catalog.py [tcgplayer_prices.json] [market_catalog.json]

Every English One Piece set on TCGplayer (boosters, extra boosters, premium boosters, starter decks,
promos, pre-release cards), each card's TCGplayer market and low price (USD) and its price changes
over the last 35 days. Sealed products are kept too. No Discord, no secrets.

Layout (one record per line, so diffs stay small):
  {"meta": {...}}
  {"sets": [...]}
  {"c": [id, set_id, number, name, rarity, type, market, low, [[days_ago, price], ...]]}

Hand-added cards (extra_cards.json, ids "x-...") get three more fields: language ("EN"/"JP"), the official card that
has since replaced them ("t:123" / "j:P-163", "" while there is none: retire()) and their card number. Their number
field itself stays empty, so every job that goes by card number keeps leaving them alone; only the app and the
sold-price check made for them (ebay_comps.extra_targets) read the last one.
"""
import datetime as dt
import json
import os
import re
import sys

KINDS = [
    (re.compile(r"\bPR$|PROMO", re.I), "promo"),
    (re.compile(r"\sRE$|RELEASE EVENT", re.I), "event"),
    (re.compile(r"PRE\b|PRERELEASE", re.I), "pre-release"),
    (re.compile(r"^PRB", re.I), "premium"),
    (re.compile(r"^EB", re.I), "extra"),
    (re.compile(r"^OP", re.I), "booster"),
    (re.compile(r"^ST", re.I), "starter"),
]


def kind_of(abbr, name):
    for rx, k in KINDS:
        if rx.search(abbr or "") or (k == "promo" and rx.search(name or "")):
            return k
    return "other"


def iso(day):
    try:
        return dt.date.fromordinal(int(day)).isoformat()
    except (TypeError, ValueError, OverflowError):
        return ""


def retire(x, rows, jp_cards):
    """The official card that has replaced this hand-added one, as an app key ("t:123", "j:P-163"), or "" while the
    official lists don't have it. x["until"]: {"en": number, "words": text} = a TCGplayer card with that number and the
    words in its name; {"jp": Bandai id}; {"jp_src": number, "words": text} = a Japanese card with that number whose
    source (English label or Bandai's own wording) says the words. "a|b" = either; no words = any card of the number."""
    u = x.get("until") or {}
    words = [w.strip().lower() for w in str(u.get("words") or "").split("|") if w.strip()]
    said = lambda text: not words or any(w in str(text).lower() for w in words)   # noqa: E731
    up = lambda v: str(v or "").strip().upper()                                    # noqa: E731
    if u.get("en"):
        hits = [r for r in rows if up(r[2]) == up(u["en"]) and r[5] != "sealed" and not str(r[0]).startswith("x-") and said(r[3])]
        if hits:
            return "t:" + str(min(hits, key=lambda r: (len(str(r[3])), str(r[0])))[0])
    if u.get("jp"):
        if any(str(c[0]) == str(u["jp"]) for c in jp_cards):
            return "j:" + str(u["jp"])
    if u.get("jp_src") and words:
        for c in jp_cards:
            if up(c[2]) == up(u["jp_src"]) and len(c) > 9 and said(" ".join(str(v) for v in c[9:11])):
                return "j:" + str(c[0])
    return ""


def extra_rows(extra, rows, jp_cards):
    """The catalogue rows of the hand-added cards: see the layout at the top."""
    return [[x["id"], x["set"], "", x["name"], x.get("rarity", ""), x.get("kind", "card"), None, None, [], x.get("lang", ""),
             retire(x, rows, jp_cards), str(x.get("num") or "").upper()]
            for x in (extra or {}).get("cards") or [] if str(x.get("id", "")).startswith("x-")]


def main(src="tcgplayer_prices.json", out="market_catalog.json"):
    store = json.load(open(src, encoding="utf-8-sig"))
    today = int(store.get("day") or dt.date.today().toordinal())
    fx = store.get("fx") or {}
    groups = store.get("groups") or {}
    sets = []
    for gid, g in groups.items():
        sets.append({"id": str(gid), "code": g.get("a", ""), "name": g.get("n", ""),
                     "date": g.get("d", ""), "kind": kind_of(g.get("a", ""), g.get("n", ""))})
    sets.sort(key=lambda s: (s["date"], s["code"]), reverse=True)

    rows = []
    for pid, it in (store.get("items") or {}).items():
        hist = [[today - d, p] for d, p in (it.get("h") or []) if today - d <= 35 and p is not None]
        rows.append([str(pid).split(":")[0], str(it.get("g", "")), it.get("num") or "", it.get("n", ""),
                     it.get("r") or "", it.get("t") or "card", it.get("m"), it.get("l"), hist])
    rows.sort(key=lambda r: (r[1], r[2], r[3]))

    # cards TCGplayer doesn't sell (extra_cards.json, e.g. the Nike x One Piece DON!! cards): no TCGplayer price,
    # the app prices them from eBay sold prices (ebay_comps.py looks each one up)
    try:
        extra = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "extra_cards.json"), encoding="utf-8"))
    except (OSError, ValueError):
        extra = {}
    have = {s["id"] for s in sets}
    sets += [s for s in extra.get("sets") or [] if s.get("id") not in have]
    # a hand-added card retires once the official lists have it; the Japanese list is yesterday's (jp_catalog.py runs
    # after this and needs this file), so a Japanese card retires a day after Bandai's list shows it
    try:
        jp_cards = json.load(open(os.path.join(os.path.dirname(os.path.abspath(out)), "jp_catalog.json"), encoding="utf-8")).get("cards") or []
    except (OSError, ValueError):
        jp_cards = []
    rows += extra_rows(extra, rows, jp_cards)

    meta = {"source": "TCGplayer market prices via tcgcsv.com", "updated": iso(today),
            "fx": fx.get("rate"), "fx_date": fx.get("date", ""), "cards": len(rows), "sets": len(sets)}
    if store.get("rates"):
        meta["rates"] = store["rates"]          # US$1 in GBP / EUR / NZD, for the app's currency choice
    with open(out, "w", encoding="utf-8") as f:
        f.write('{"meta": ' + json.dumps(meta, ensure_ascii=False) + ",\n")
        f.write(' "sets": ' + json.dumps(sets, ensure_ascii=False, separators=(",", ":")) + ",\n")
        f.write(' "cards": [\n')
        f.write(",\n".join(json.dumps(r, ensure_ascii=False, separators=(",", ":")) for r in rows))
        f.write("\n]}\n")
    print(f"market_catalog.json: {len(rows):,} products in {len(sets)} sets, prices of {meta['updated']}")


if __name__ == "__main__":
    main(*sys.argv[1:3])

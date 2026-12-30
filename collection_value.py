"""What one collection item is worth, for the notifications (30 Dec 2026): the same answer the app gives on the weekly
report (market-app/src/data.js ownVal / rawVal / refPrice, and jpList for Japanese cards), worked out from the same files.

The Monday notification used to price TCGplayer cards only, so Japanese cards, slabs and items with your own value were
missing from its total, and the report it opened showed a different number. Two things the app also knows are left out,
because they'd need everyone's logged sales read for a handful of items: a median of your own logged sales, and cards
you added yourself (those count when you gave them a value).

Prices are US$ inside, A$ out. No network."""
import json
import os
import re

from sold_now import sold_before, sold_now

GRADE = re.compile(r"^\s*(PSA|BGS|BECKETT|CGC|TAG|SGC)\s*(\d+(?:\.\d)?)", re.I)
ITEM = re.compile(r"/itm/(?:[^/?]+/)?(\d{9,})")
EUR_USD = 1.08                       # only when the Cardmarket file doesn't say (data.js uses the same)


def grade_key(cond):
    """'Beckett 9.5' -> 'BGS 9.5'; raw, sealed or a slab with no number -> None (data.js gradeKey)."""
    m = GRADE.match(cond or "")
    if not m:
        return None
    by = m.group(1).upper()
    return f"{'BGS' if by == 'BECKETT' else by} {float(m.group(2)):g}"


def evidence(e):
    """Is a sold price good enough to value something on? (printingSafety.js collectionEvidence)"""
    if not e or e.get("none") or e.get("held") or (e.get("count") or 0) < 3 or not (e.get("median") or 0) > 0:
        return False
    if not isinstance(e.get("sales"), list):
        return True                  # the compact Japanese entries carry only the count
    if any(not s or not (s.get("price") or 0) > 0 for s in e["sales"]):
        return False
    if ((e.get("firm") or {}).get("n") or 0) >= 3:      # ordinary sales over all 90 days, accepted offers left out
        return True
    ids = set()
    for s in e["sales"]:
        if s.get("offer") or s.get("best_offer"):
            continue                 # 30 Dec 2026: left out, it doesn't throw the card out (printingSafety.js)
        m = ITEM.search(str(s.get("url") or ""))
        if s.get("id") or m:
            ids.add(str(s.get("id") or m.group(1)))
    return len(ids) >= 3


def jp_words(name):
    """Does the matched English printing's name make this a special version? (data.js jpWords)"""
    v = " ".join(re.findall(r"\([^)]*\)", name or "")).lower()
    return bool(re.search(r"manga|\(sp\)|alternate art|alt art|parallel|super[ -]?(?:alternate|alt)[ -]?art", v))


class Values:
    """cat: market_catalog.json, jp: jp_catalog.json, cm: jp_cardmarket.json, comps: {key: sold entry} already guarded."""

    def __init__(self, cat, jp=None, cm=None, comps=None):
        self.fx = float((cat.get("meta") or {}).get("fx") or 1.5)
        self.comps = comps or {}
        self.en = {"t:" + str(c[0]): c for c in cat.get("cards") or []}
        self.jp = {"j:" + str(r[0]): r for r in (jp or {}).get("cards") or []}
        self.cm = (cm or {}).get("items") or {}
        self.eur = float(((cm or {}).get("meta") or {}).get("eur_usd") or EUR_USD)

    def _en_m(self, key):
        c = self.en.get(key)
        return c[6] if c and len(c) > 6 else None

    def japanese(self, key):
        """(US$, where from) for a Japanese card: Cardmarket's Japanese copies, else 3+ eBay sales of that version, else
        the English price as a guide for a plain card. (None, None) when there's no price to go on."""
        r = self.jp.get(key)
        if not r:
            return None, None
        r = list(r) + [None] * 11
        enid, ver = r[6], str(r[8] or "")
        en = self.en.get("t:" + str(enid)) if enid else None
        special = jp_words(en[3] if en else "")
        row = self.cm.get(key)
        eur = (row[0] if row[0] is not None else row[1]) if row else None
        if eur is not None:
            return eur * self.eur, "cardmarket"
        e = self.comps.get(key)
        if evidence(e) and (not special or (e.get("v") or 0) >= 3):
            return sold_now(e), "ebay"
        if special or ver.lower().startswith("parallel"):
            return None, None
        m = en[6] if en else None
        return (m, "english") if m is not None else (None, None)

    def raw(self, key, lang="EN", tracked=None):
        """(US$, where from) for an ungraded copy. tracked: the language this person tracks the card in ('en' / 'ja'), or None."""
        if key.startswith("j:"):
            return self.japanese(key)
        e = self.comps.get(key)
        if key.startswith("t:x-"):
            return (sold_now(e), "ebay") if evidence(e) else (None, None)
        foreign = (lang or "EN") != "EN"
        want = (e or {}).get("want")         # which copies the lookup was for (ebay_comps.py); older entries don't say
        if (tracked or want or (e or {}).get("always")) and evidence(e) and foreign == ((want or tracked) == "ja"):
            return sold_now(e), "ebay"
        m = self._en_m(key)
        return (m, "tcgplayer") if m is not None else (None, None)

    def item(self, o, tracked=None):
        """(A$ each, where from) for one `owned` row, or (None, None)."""
        v = o.get("value")
        if v not in (None, ""):
            return float(v), "yours"
        key = o.get("card") or ""
        g = grade_key(o.get("cond"))
        e = self.comps.get(f"{key}|{g}") if g else None
        usd, src = (sold_now(e), "ebay") if evidence(e) else self.raw(key, o.get("lang"), tracked)
        return (usd * self.fx, src) if usd is not None else (None, None)

    def before(self, o, day):
        """A$ each on an earlier day (date.toordinal()) for a row item() valued on eBay sales: from the sales up to then
        (data.js unitAt). None when there weren't enough by then."""
        key, g = o.get("card") or "", grade_key(o.get("cond"))
        e = self.comps.get(f"{key}|{g}") if g else None
        usd = sold_before(e if evidence(e) else self.comps.get(key), day)
        return usd * self.fx if usd is not None else None


def load(here):
    """Values from the repo's files. Sold prices go through printing_identity's guard (top_pick.load_comps), so a price two
    printings share never counts; without it there are no sold prices, never unguarded ones."""
    def read(name):
        try:
            return json.load(open(os.path.join(here, name), encoding="utf-8"))
        except (OSError, ValueError):
            return {}
    comps = {}
    try:
        import top_pick as tp
        safe = tp.load_comps(here)
        # the app reads the compact entry in ebay_comps.json, not the full one in ebay_sold/: same here
        comps = {k: e for k, e in (read("ebay_comps.json").get("items") or {}).items() if k in safe["items"]}
        for k, e in (read("ebay_checked_sold.json").get("items") or {}).items():
            if k.startswith("j:") and not evidence(comps.get(k)) and k not in (safe.get("held") or {}) and (not e.get("check") or e.get("source_key")):
                comps[k] = e
    except Exception as e:  # noqa: BLE001
        print(f"::warning::collection values: sold prices not loaded ({type(e).__name__}: {e})")
    return Values(read("market_catalog.json"), read("jp_catalog.json"), read("jp_cardmarket.json"), comps)

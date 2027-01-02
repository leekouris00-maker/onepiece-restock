"""Deal Checker data (16 Dec 2026): everything the OneMate app needs to judge one listing on the spot.

Lee: "I like the deal checker". A Pro member pastes an eBay link (or the title and price of a listing anywhere else)
and gets a verdict: Good buy / Fair / Overpriced / Can't tell. The verdict has to come back in a second or two, so the
maths runs in the app. To keep ONE set of rules, this file hands the app the rules themselves and a ready-made table:

  deal_check.json
    rules   the patterns and numbers the deals feed uses to read a title (card number, version words, printing
            words, language, red flags), copied from deal_finder.py / top_pick.py / ebay_value.py / ebay_watch.py
            as they stand when this runs. The app applies them (market-app/src/dealcheck.js); tests/test_deal_check.py
            checks the app reads every title in the feed exactly as read_title() below does.
    cards   "en|OP05-119|aa" / "ja|OP05-119|aa,manga" -> [app key, name, market A$, sold, asking]
              sold    [median A$, sales, lower quartile, upper quartile] of that exact card (top_pick.sold_for, the
                      "Best right now" window: 3+ raw sales in 90 days, same number, language, version, printing)
              asking  [[delivered A$, seller, eBay item number], ...] the cheapest copies from established sellers in
                      the feed right now, one per seller (up to 6)
              English rows shared by 2+ products also carry [others, set]: others = [[app key, name, market, sold,
              set name], ...] (the other printings with the same number and version words), set = the row's own set.
              market  English: TCGplayer market. Japanese: median delivered price of the other Japanese listings.

    sealed  "t:<id>" -> [app key, name, market A$, sold, kind, set]   (1 Jan 2027; Lee: "It should also include boxes.
            Any sealed products"). Every sealed product in the catalogue, for the checker's "pick the item" step.
              sold    as above, but ONLY from a lookup whose sales were read title by title (sealed_sales.py, the
                      entry's "sv"). The older figures took the search as it came (packs, Japanese boxes and cases
                      in a box's price), so they are never used: until a product is looked up again it has no sold
                      price and the app says "Can't tell".
              kind    box / pack / sleeved / double / deck / display / case / other

Which sales count for which card is decided here, in Python, by the same functions the board uses. The app only
looks a row up.

Run:  python deal_check_data.py          (after ebay_value.py; writes deal_check.json)
"""
import glob
import json
import os
import re
import sys
import time

import checked_sold
import printing_identity as pid
import deal_finder as df
import ebay_value as ev
import ebay_watch as ew
import top_pick as tp

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "deal_check.json")
ASKING_MAX = 6
ALTS_MAX = 11                    # other products sharing a row's number + version words (row[5])
# The verdict lines (the app's dealcheck.js verdict() reads these; change them here only)
GOOD_PCT = ev.SOLID_UNDER        # % under the exact card's sales for "Good buy" (the feed's grade A line)
OVER_PCT = 10.0                  # % over the sales median before it says "Overpriced" (inside that it's "Fair")
OFFER_PCT = 10.0                 # "try offering": the price that lands this far under the sales median


def _rx(r):
    """A compiled pattern as [source, flags] for JavaScript ('i' is the only flag the rules use)."""
    return [r.pattern, "i" if r.flags & re.I else ""]


def rules(fx):
    return {
        "v": 1,
        "fx": fx,
        "num": _rx(df.NUM_RE),
        "tags": [[t, r.pattern] for t, r in df._TAG_RES],
        "imply_aa": sorted(df.IMPLY_AA),
        "printings": [[t, r.pattern] for t, r in tp._PRINT_RES],
        "promo": _rx(tp.PROMO),
        "red": _rx(tp.RED_FLAGS), "grade_num": _rx(tp.GRADE_NUM), "bundle": _rx(tp.BUNDLE), "card_only": _rx(tp.CARD_ONLY),
        "chase": _rx(tp.CHASE), "reprint": _rx(tp.REPRINT),
        "junk": [_rx(r) for r in (df.GRADED, df.LOTS, df.DAMAGED, df.FAKES, ev.MORE_JUNK)],
        "skip_all": list(ew.SKIP_ALL), "half": _rx(ew._HALF),
        "lang": {"kana": _rx(ev.KANA), "kanji": _rx(ev.KANJI), "hangul": _rx(ev.HANGUL), "ja": _rx(ev.JA_WORDS),
                 "en": _rx(ev.EN_WORDS), "other": _rx(ev.OTHER_WORDS), "ja_only": _rx(ev.JA_ONLY),
                 "en_anniv": _rx(ev.EN_ANNIV), "asia": sorted(ev.ASIA)},
        "gst": ew.GST_RATE, "post_guess": 8.0, "countries": ew.COUNTRY,
        "trusted": list(ev.TRUSTED), "seller_min": [ev.SELLER["min_pct"], ev.SELLER["min_n"]],
        "good_pct": GOOD_PCT, "over_pct": OVER_PCT, "offer_pct": OFFER_PCT,
        "max_pct": tp.SOLID["max_pct"], "spread": tp.SPREAD, "much_less": ev.MUCH_LESS, "going": ev.GOING_PRICE,
        "sold_days": tp.LOOSE_SOLD_DAYS, "min_sold": tp.LOOSE_MIN_SOLD,
    }


def read_title(title, country="", aspects=None, ref_name=None):
    """How the deals feed reads one listing title. The app's readTitle() must return exactly this.
    ref_name: the English version it would be valued as (adds the "different version" checks)."""
    nums = sorted(df.card_numbers(title))
    num = nums[0] if len(nums) == 1 else ""
    lang, by = ev.language(title, country, aspects)
    out = {"nums": nums, "tags": sorted(df.tags_of(title)), "ptags": sorted(tp.printing_tags(title, num)),
           "lang": lang, "by": by, "red": tp.red_flag(title), "junk": bool(ev.junk(title))}
    if ref_name is not None:
        out["chase"] = tp.chase_flag(title, ref_name)
        out["reprint"] = tp.reprint_flag(title, ref_name, num)
    return out


def key_of(lang, num, tags):
    return f"{lang}|{str(num or '').upper()}|{','.join(sorted(tags))}"


def _sold(x, comps, checks, fx, now):
    s = tp.sold_for(x, 2, comps, checks, fx, now, tp.KEEP_CHECK_DAYS)
    if not s:
        return None
    return [s["median"], s["n"], s.get("p25"), s.get("p75")]


def _sweep_sold(item, fx, now):
    """One sweep entry's own sales (the sweep half of top_pick.sold_for, without guessing the key from words)."""
    t = tp.TIERS[2]
    if not item or (item.get("v") or 0) < 2 or (item.get("count") or 0) < t["min_sold"] or not item.get("median"):
        return None
    if tp._days_ago(item.get("newest") or item.get("at"), now) > t["sold_days"]:
        return None
    p25, p75 = item.get("p25"), item.get("p75")
    return [round(float(item["median"]) * fx, 2), int(item["count"]),
            round(float(p25) * fx, 2) if p25 else None, round(float(p75) * fx, 2) if p75 else None]


def _item_no(iid):
    m = re.match(r"v1\|(\d+)\|", str(iid or ""))
    return m.group(1) if m else ""


def table(cat, comps, checks, feed, names, now, *, jp=None):
    """key -> [app key, name, market A$, sold, asking]."""
    fx = float((cat.get("meta") or {}).get("fx") or 1.5)
    out = {}
    # English: every version in the catalogue with a market price, valued on the daily sweep of that exact product.
    # 16 Dec 2026 (Lee: "Got the card wrong"): nearly half the keys are shared by 2+ products (Nami OP01-016 with no
    # version words is six: the OP01 printing, two reprints with new art, a gift collection, two deck reprints).
    # The row is the printing from the number's own set (OP01-016 -> the OP01 set) when there is one, else the
    # cheapest, as before; the others ride along as row[5] so the app can offer them with their pictures.
    sets = {str(x.get("id")): x for x in (cat.get("sets") or []) if isinstance(x, dict)}
    group = {"t:" + str(c[0]): str(c[1]) for c in (cat.get("cards") or [])}

    def set_of(k):
        st = sets.get(group.get(k, "")) or {}
        return str(st.get("code") or ""), str(st.get("name") or "")
    for num, rows in ev.catalog_index(cat).items():
        home = str(num).split("-")[0].upper()
        by = {}
        for tags, market, k, name in rows:
            by.setdefault(tuple(sorted(tags)), []).append((set_of(k)[0].replace("-", "").upper() != home, market, k, name))
        for t, vs in by.items():
            vs.sort()
            full = [[k, name, market, _sold({"lang": "en", "card": k, "num": num, "title": ""}, comps, None, fx, now), set_of(k)[1] or set_of(k)[0]]
                    for _away, market, k, name in vs]
            k, name, market, sold, where = full[0]
            out[key_of("en", num, t)] = [k, name, market, sold, None] + ([full[1:ALTS_MAX + 1], where] if len(full) > 1 else [])
    # Japanese. 20 Dec 2026: one rule for which printing a row is (printing_identity.Catalogue.resolve, the function
    # the board and the sold-prices job use). A row's key is the words a title would use:
    #   one printing has those words            -> that printing, with its own sweep sales
    #   the title only says "parallel" and the number has one parallel -> that parallel (an alias row)
    #   several printings share the words       -> NO price on the row; the printings ride along as row[5]
    #                                              ([app key, version, None, that printing's own proven sales, set])
    #                                              so the app can show their pictures and the member can choose
    # Sold prices are read through printing_identity.guard, so a pooled price can't reach a row either way.
    blocked = checked_sold.mixed_artwork(feed)
    items = comps.get("items") or {}
    ident = comps.get("ident")
    if jp is not None:
        if ident is None:
            ident = pid.Catalogue(cat, jp)
            items, _held = pid.guard(items, ident)
            comps = dict(comps, items=items, ident=ident)
        jsets = {str(x.get("id")): str(x.get("name") or "") for x in (jp.get("sets") or []) if isinstance(x, dict)}

        def alt(k):
            row = ident.jpc.get(k) or ("", "", "", None, "")
            return [k, f"{row[1]} ({row[2]})" if row[2] else str(row[1]), None, _sweep_sold(items.get(k), fx, now), jsets.get(jp_set.get(k), "")]
        jp_set = {"j:" + str(r[0]): str(r[1]) for r in jp.get("cards") or []}
        import itertools
        for num, vs in ident.ja.items():
            # every title a printing's words could be cut down to ("promo" for a "promo, tournament" card), + "parallel"
            words = {frozenset(c) for _k, t in vs for n in range(len(t) + 1) for c in itertools.combinations(sorted(t), n)}
            for t in words | {frozenset(["aa"])}:
                key, r = key_of("ja", num, t), ident.resolve("ja", num, t)
                if r.key:
                    s = _sweep_sold(items.get(r.key), fx, now)
                    if s:
                        out[key] = [r.key, names.get(num) or "", None, s, None]
                elif r.why == "multiple":
                    out[key] = [None, names.get(num) or "", None, None, None, [alt(k) for k in r.candidates][:ALTS_MAX + 1], ""]
    else:
        # no Japanese catalogue (tests on hand-made data): the plain card and the parallel, from the daily sweep
        for k in items:
            m = re.fullmatch(r"j:([A-Z0-9-]+?)(_p1)?", str(k))
            if not m:
                continue
            num, tags = m.group(1), (["aa"] if m.group(2) else [])
            s = _sold({"lang": "ja", "num": num, "vtags": tags}, comps, None, fx, now)
            if s:
                out[key_of("ja", num, tags)] = [k, names.get(num) or "", None, s, None]
    # Japanese asking prices kept by the feed (median of the other Japanese listings of that number + version)
    for rk, ref in (feed.get("refs") or {}).items():
        num, _, tg = rk.partition("|")
        row = out.setdefault(key_of("ja", num, [t for t in tg.split(",") if t]), [None, names.get(num.upper()) or "", None, None, None])
        # (the asking median of every listing with these words: only a price for the row when the words are one printing)
        if ref and ref[0] and (ref[1] or 0) >= tp.MIN_ACTIVE_JA and (jp is None or len(row) < 6):
            row[2] = ref[0]
    # Every card with a listing in the feed: its live sold check (if one was made) and what established sellers ask
    groups = {}
    for x in feed.get("items") or []:
        if x.get("gone") or not x.get("num") or x.get("lang") not in ("en", "ja"):
            continue
        groups.setdefault(key_of(x["lang"], x["num"], tp.version_of(x.get("title"), x.get("num"))), []).append(x)
    for key, xs in groups.items():
        x = xs[0]
        row = out.setdefault(key, [x.get("card") or (tp.ja_key(x, comps) if x["lang"] == "ja" else None),
                                   x.get("ref_name") or names.get(str(x["num"]).upper()) or "", None, None, None])
        # Keep the per-product sweep intact for English reprints. Never put
        # the first feed item's sales or all sellers' asks on a shared row.
        if x["lang"] == "en":
            if (len(row) > 5 and row[5]) or not row[0] or any(i.get("card") != row[0] for i in xs):
                continue
        elif jp is not None:
            r = ident.resolve("ja", x["num"], tp.version_of(x.get("title"), x.get("num")))
            if not r.key or key in blocked:
                # several printings fit these words (or the listings' photos show different ones): no price, no
                # asking prices; the printings to choose from stay on the row
                out[key] = [None, names.get(x["num"]) or "", None, None, None] + (row[5:7] if len(row) > 5 else [])
                continue
            row[0] = r.key
            x = {k: v for k, v in x.items() if k != "pcheck"}      # the row is for the WORDS: no one listing's photo
        s = _sold(x, comps, checks, fx, now)
        if s:
            row[3] = s
        best = {}
        for i in xs:
            if not ev._comparable(i):
                continue
            who = str(i.get("seller_id") or "").lower()
            if who and (who not in best or i["total"] < best[who][0]):
                best[who] = [i["total"], who, _item_no(i.get("id"))]
        if best:
            row[4] = sorted(best.values())[:ASKING_MAX]
    if jp is not None:
        for key, row in out.items():
            if key.startswith("ja|") and not row[0]:
                row[2] = row[3] = row[4] = None
    return out


def sealed_table(cat, items, now):
    """"t:<id>" -> [app key, name, market A$, sold, kind, set name] for every sealed product in the catalogue."""
    import sealed_sales as ss
    fx = float((cat.get("meta") or {}).get("fx") or 1.5)
    sets = {str(x.get("id")): x for x in (cat.get("sets") or []) if isinstance(x, dict)}
    out = {}
    for c in cat.get("cards") or []:
        t = ss.target(c, sets)
        if not t:
            continue
        k = "t:" + str(c[0])
        e = (items or {}).get(k)
        st = sets.get(str(c[1])) or {}
        out[k] = [k, t["name"], round(t["market"] * fx, 2) if t["market"] else None,
                  _sweep_sold(e, fx, now) if ss.checked(e) else None, t["kind"], str(st.get("name") or st.get("code") or "")]
    return out


def shaky(here=HERE):
    """card key -> 1 or 2, from the OneMate price's own rating (onemate_price.py, price_confidence.py), for cards whose sales
    can't carry a firm verdict. 2: no price at all, its sales are too far apart or contradicted by every guide. 1: low
    confidence, or sales on fewer than three days. A card that isn't here is fine, or isn't rated (sealed, slabs)."""
    out = {}
    for path in glob.glob(os.path.join(here, "onemate_price", "*.json")):
        try:
            with open(path, encoding="utf-8") as f:
                items = json.load(f).get("items") or {}
        except (OSError, ValueError):
            continue
        for k, e in items.items():
            if e.get("no") in ("sales_disagree", "sources_disagree"):
                out[k] = 2
            elif e.get("no") or e.get("cf") in ("low", "insufficient"):
                out[k] = 1
    return dict(sorted(out.items()))


def build(here=HERE, now=None):
    now = now or time.time()

    def load(name):
        try:
            return json.load(open(os.path.join(here, name), encoding="utf-8"))
        except (OSError, ValueError):
            return {}
    cat, feed = load("market_catalog.json"), load("ebay_value.json")
    fx = float((cat.get("meta") or {}).get("fx") or 1.5)
    comps = tp.load_comps(here)
    cards = table(cat, comps, tp.load_checks(here), feed, ev.jp_names(os.path.join(here, "jp_catalog.json")), now, jp=load("jp_catalog.json"))
    return {"printingSchema": 2, "algo": pid.ALGO, "updated": int(now), "feed": feed.get("updated"), "rules": rules(fx), "cards": cards,
            "trust": shaky(here),
            "sealed": sealed_table(cat, comps.get("items") or {}, now)}


def main():
    out = build()
    n = len(out["cards"])
    if not n:
        print("::warning::Deal Checker: no cards to write (no catalogue?); the old file is kept.")
        return 0
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    sold = sum(1 for r in out["cards"].values() if r[3])
    ask = sum(1 for r in out["cards"].values() if r[4])
    sealed = out.get("sealed") or {}
    print(f"Deal Checker: {n} cards ({sold} with recent sales of the exact card, {ask} with other sellers' prices), "
          f"{len(sealed)} sealed products ({sum(1 for r in sealed.values() if r[3])} with checked sales), "
          f"{os.path.getsize(OUT) // 1024} KB")
    return 0


if __name__ == "__main__":
    sys.exit(main())

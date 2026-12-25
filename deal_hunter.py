"""OneMate Deal Hunter (upgrade 7, 20 Dec 2026): personalised deal matching on top of the shared eBay feed.

One shared pass, then one cheap pass per person. No eBay or CompsAPI call is made here:

    ebay_value.json  (the listings ebay_value.py already fetched, photo-checked and language-checked)
        -> eligible()   shared safety checks, once per listing (exact printing, language, delivered cost, ...)
        -> appraise()   shared value, once per listing, from market_intel/<set>.json (market_value.py's engine)
        -> hunt()       one profile against the shared results: preferences, budget, deal thresholds, ranking
        -> coverage     what was checked for the profile and where the listings stopped

    python deal_hunter.py --replay            synthetic collectors over the saved feed (no database, no network)
    python deal_hunter.py --run [--write]     real profiles from Supabase; writes only with --write

Money is A$ unless a name ends in _usd. A "deal" needs a market value from confirmed sales of the exact printing;
a listing that fits someone's preferences and budget without one is a "match" and is never ranked as a deal, never
shown with a saving, and never used for Top Picks for You. Scores are a 0-100 ordering aid, not a probability.
"""
import argparse
import datetime as dt
import json
import math
import os
import re
import sys
from hunter_pages import pages
import unicodedata

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import top_pick as tp  # noqa: E402  (version words, chase / reprint conflicts: the same rules the Top Pick uses)
from alert_rules import NM  # noqa: E402

ENGINE = 1
ITEM_URL = re.compile(r"^https://(?:www\.)?ebay\.com(?:\.au)?/itm/(?:[\w-]+/)?(\d{9,15})(?:[/?#]|$)", re.I)
CONF = ["insufficient", "limited", "moderate", "high", "very_high"]
LIQ = {"very_active": 1.0, "active": 0.8, "moderate": 0.6, "slow": 0.3, "rare": 0.1, "none": 0.0}
VARIANTS = ("regular", "aa", "sp", "manga", "promo", "reprint")     # what the catalogue can tell apart
DEFAULTS = {
    # Starting values, not proven settings. Change them in market_config.json ("deal_hunter"), not here.
    "weights": {"financial": 30, "relevance": 25, "evidence": 15, "activity": 10, "seller": 10, "freshness": 5, "completion": 5},
    "feed_max_age_h": 3, "seen_max_age_h": 6,
    "hunt_seen_max_age_h": 8,        # listings from hunt_search.py: each card is searched again within 6 hours
    "suspect_pct": 55.0,             # this far under the value of its own printing: wrong version, proxy or counterfeit until shown otherwise
    "fresh_full_h": 24, "fresh_zero_h": 336,
    "full_marks_pct": 40.0,          # % under the market value that earns the whole financial score
    "full_marks_roi": 50.0,          # resale ROI % that earns it (profiles that ask for a resale profit)
    "top_picks": 5,
    "min_deal_pct": 10.0,            # under this, a listing is "at about market": a match, not a deal (unless the profile sets its own %)
    "limits": {"free_profiles": 1, "pro_profiles": 10, "free_preview": 1, "max_rows": 60},
    "schedule": {"users": 3.0, "age": 1.0, "watch": 1.5, "activity": 0.5, "effect": 1.0, "interval_h": 6, "fair_share": 0.2,
                 "max_retries": 4, "backoff_h": 1.0, "backoff_cap_h": 24.0},
}

# ---------------------------------------------------------------------------------------------- text helpers


def norm(s):
    """Monkey.D.Luffy / "Monkey D. Luffy" / monkey-d-luffy -> 'monkey d luffy'. Japanese text is kept."""
    s = unicodedata.normalize("NFKC", str(s or "")).lower()
    s = re.sub(r"[.\"'’`\-・･]", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def label(s):
    return re.sub(r"\s+", " ", unicodedata.normalize("NFKC", str(s or "")).strip().lower())


def base_name(name):
    """The card's own name without what TCGplayer adds: (Alternate Art), [Winner], ' - OP09-119'."""
    s = re.sub(r"\s*\([^)]*\)", "", str(name or ""))
    s = re.sub(r"\s*\[[^\]]*\]", "", s)
    s = re.sub(r"\s+-\s+[A-Z]{1,4}\d{0,2}-\d{3}.*$", "", s)
    return s.strip()


# People can follow anyone in the catalogue by full name. These are only the short forms and other spellings.
ALIASES = {
    "monkey d luffy": ["luffy", "ルフィ", "モンキー d ルフィ"],
    "roronoa zoro": ["zoro", "zolo", "ゾロ", "ロロノア ゾロ"],
    "trafalgar law": ["law", "trafalgar d water law", "ロー", "トラファルガー ロー"],
    "nami": ["ナミ"],
    "portgas d ace": ["ace", "エース", "ポートガス d エース"],
    "boa hancock": ["hancock", "ハンコック", "ボア ハンコック"],
    "shanks": ["シャンクス"],
    "sabo": ["サボ"],
    "yamato": ["ヤマト"],
    "sanji": ["vinsmoke sanji", "サンジ"],
    "nico robin": ["robin", "ロビン", "ニコ ロビン"],
    "tony tony chopper": ["chopper", "チョッパー"],
    "usopp": ["ウソップ"],
    "eustass captain kid": ["kid", "eustass kid", "キッド"],
    "donquixote doflamingo": ["doflamingo", "ドフラミンゴ"],
    "edward newgate": ["whitebeard", "白ひげ", "エドワード ニューゲート"],
    "marshall d teach": ["blackbeard", "teach", "黒ひげ"],
    "charlotte katakuri": ["katakuri", "カタクリ"],
    "dracule mihawk": ["mihawk", "ミホーク"],
}
_ALIAS_TO_ID = {}
for _cid, _al in ALIASES.items():
    _ALIAS_TO_ID[_cid] = _cid
    for _a in _al:
        _ALIAS_TO_ID[norm(_a)] = _cid


# ---------------------------------------------------------------------------------------------- catalogue


class Catalogue:
    """Every exact printing OneMate knows: t:<TCGplayer id> (English) and j:<Bandai id> (Japanese)."""

    def __init__(self, en=None, jp=None):
        self.p, self.by_num, self.jp_label, self.sets = {}, {}, {}, {}
        self.jnames = {}
        for s in (en or {}).get("sets") or []:
            self.sets[str(s["id"])] = {"code": s.get("code") or "", "kind": s.get("kind") or "", "lang": "en"}
        for s in (jp or {}).get("sets") or []:
            self.sets[str(s["id"])] = {"code": s.get("code") or "", "kind": s.get("kind") or "", "lang": "ja"}
        for c in (en or {}).get("cards") or []:
            pid, g, num, name, rarity, kind = (list(c) + [""] * 6)[:6]
            if kind != "card" or not num:          # sealed products and DON!! cards have no number: not in the listing feed
                continue
            self._add("t:" + str(pid), "en", num, name, name, str(g), rarity, "")
        for c in (jp or {}).get("cards") or []:
            cid, g, num, name, rarity, jname = (list(c) + [""] * 6)[:6]
            ver = c[8] if len(c) > 8 else ""
            full = f"{name} ({ver})" if ver else name
            p = self._add("j:" + str(cid), "ja", num, name, full, str(g), rarity, ver)
            if p:
                lab = p["num"] + "|" + label(full)
                self.jp_label[lab] = None if lab in self.jp_label else p["key"]     # a label two printings share proves nothing
                if jname:
                    self.jnames.setdefault(norm(jname), set()).add(p["char"])

    def _add(self, key, lang, num, name, full, g, rarity, ver):
        num = str(num).upper().strip()
        if not num or not name:
            return None
        tags = set(tp.version_of(full, num))
        r = str(rarity or "").upper()
        if lang == "ja":
            if r == "SP":
                tags.add("sp")
            if ver == "Promo" or r == "P":
                tags.add("promo")
            if ver == "Reprint":
                tags.add("reprint")
        else:
            if re.search(r"\(Reprint\)", full):
                tags.add("reprint")
            if r == "PR":
                tags.add("promo")
        kind = (self.sets.get(g) or {}).get("kind")
        if kind in ("promo", "event", "pre-release"):
            tags.add("promo")
        base = base_name(name)
        parts = [norm(x) for x in re.split(r"\s+&\s+", base)] if " & " in base else []
        # Bandai lists a Japanese SP as "Name (Parallel)" with rarity SP: say so, or every honest "SP" title would
        # look like a chase word the printing doesn't have
        flag = full + " (SP)" if lang == "ja" and r == "SP" and "sp" not in tp.version_of(full, num) else full
        p = {"key": key, "lang": lang, "num": num, "name": full, "flag": flag, "base": base, "set": g,
             "set_code": (self.sets.get(g) or {}).get("code") or "", "rarity": r, "tags": frozenset(tags),
             "leader": r == "L", "char": norm(base), "parts": tuple(parts)}
        self.p[key] = p
        self.by_num.setdefault(num, []).append(p)
        return p

    def character(self, text):
        """What a person typed -> the catalogue's character id (a normalised full name), or None.
        Exact names and listed short forms only: 'law' never matches 'Dragon Claw' or 'Eleclaw'."""
        n = norm(text)
        if not n:
            return None
        if n in _ALIAS_TO_ID:
            return _ALIAS_TO_ID[n]
        if n in self.jnames and len(self.jnames[n]) == 1:
            return next(iter(self.jnames[n]))
        return n if any(p["char"] == n for p in self.p.values()) else None

    def features(self, p, cid):
        """'primary' when the card is this character, 'multi' when it is one of several named on it, else None.
        Artwork cameos are not in any data OneMate has, so they are never matched."""
        if p["char"] == cid:
            return "primary"
        if any(_ALIAS_TO_ID.get(x, x) == cid for x in p["parts"]):
            return "multi"
        return None


def load_catalogue(root=HERE):
    def read(name):
        try:
            with open(os.path.join(root, name), encoding="utf-8-sig") as f:
                return json.load(f)
        except (OSError, ValueError):
            return None
    return Catalogue(read("market_catalog.json"), read("jp_catalog.json"))


def load_intel(root=HERE):
    """key -> (entry, fx) from market_intel/*.json. Values in those files are US$; fx turns them into A$."""
    out, folder = {}, os.path.join(root, "market_intel")
    for name in sorted(os.listdir(folder)) if os.path.isdir(folder) else []:
        try:
            with open(os.path.join(folder, name), encoding="utf-8") as f:
                d = json.load(f)
        except (OSError, ValueError):
            continue
        fx = d.get("fx")
        for k, e in (d.get("items") or {}).items():
            out[k] = (e, fx)
    return out


# ---------------------------------------------------------------------------------------------- shared checks

REASONS = {
    "item": "listing link or id is not a normal eBay item",
    "gone": "listing has ended",
    "stale": "not seen in the latest searches",
    "cost": "delivered cost is not known (postage guessed or the parts don't add up)",
    "photo": "photo did not match one catalogue picture",
    "language": "language is not confirmed on the listing",
    "printing": "exact printing could not be identified",
    "conflict": "title and matched printing disagree about the version",
    "suspect": "priced far below every sale of this card (possible wrong version, proxy or counterfeit)",
}


def _cents(v):
    return int(round(v * 100)) if isinstance(v, (int, float)) and not isinstance(v, bool) and 0 <= v <= 1e6 else None


def eligible(x, cat, now, cfg=DEFAULTS, pchecks=None):
    """Mandatory checks, the same for everyone. (printing or None, reason or None).
    Nothing personal is looked at here, so no preference can make up for a failed check."""
    m = ITEM_URL.match(str(x.get("url") or ""))
    if not m or x.get("id") not in (m.group(1), "v1|" + m.group(1) + "|0"):
        return None, "item"
    if x.get("gone"):
        return None, "gone"
    seen = x.get("seen")
    max_age = cfg["hunt_seen_max_age_h"] if x.get("src") == "hunt" else cfg["seen_max_age_h"]
    if not isinstance(seen, (int, float)) or seen > now + 300 or now - seen > max_age * 3600:
        return None, "stale"
    parts = [_cents(x.get(k)) for k in ("price", "post", "gst")]
    total = _cents(x.get("total"))
    if x.get("post_guess") or not total or not parts[0] or None in parts or abs(sum(parts) - total) > 1:
        return None, "cost"
    pc = x.get("pcheck") or {}
    if pc.get("v") != "match" or not pc.get("name"):
        return None, "photo"
    if x.get("lang") not in ("en", "ja") or x.get("lang_by") not in ("title", "ebay", "photo"):
        return None, "language"
    num = str(x.get("num") or "").upper()
    if x["lang"] == "ja":
        key = cat.jp_label.get(num + "|" + label(pc["name"]))
    else:
        key = x.get("card") if str(x.get("card") or "").startswith("t:") else None
    p = cat.p.get(key) if key else None
    if not p or p["num"] != num or p["lang"] != x["lang"]:
        return None, "printing"
    # The photo check's own record (feed "pchecks") names the printing it matched. When it is there it must be for
    # this listing's picture and agree with the printing worked out above; it never picks between two printings.
    rec = (pchecks or {}).get(x.get("id"))
    if rec and (rec.get("v") != "match" or rec.get("img") != x.get("image") or (rec.get("best") and rec["best"] != p["key"])):
        return None, "printing"
    if rec and rec.get("x") and rec["x"] != p["key"]:
        return None, "printing"
    if x["lang"] == "en" and label(p["name"]) != label(pc["name"]):
        return None, "printing"
    title = x.get("title") or ""
    said = set(x.get("vtags") or []) if x.get("vtags") is not None else set(tp.version_of(title, num))
    if not said <= p["tags"] or tp.chase_flag(title, p["flag"]) or tp.reprint_flag(title, p["flag"], num):
        return None, "conflict"
    if "cheap" in ((x.get("tr") or {}).get("w") or []):
        return None, "suspect"
    return p, None


def appraise(x, p, intel, cfg_market=None):
    """Market value for the listing's exact printing, or None. Shared: computed once per listing.
    Raw (ungraded) sales only, which is all the feed carries; needs market_value.py's minimum of confirmed sales."""
    e, fx = intel.get(p["key"]) or (None, None)
    w = e and e.get("ok") and (e.get("w") or {}).get("90")
    if not w or not fx or not w.get("estimate") or int(w.get("n") or 0) < 3:
        return None
    conf = e.get("conf") or {}
    sc = e.get("sc") or {}
    v = {"value": round(w["estimate"] * fx, 2), "low": round((w.get("low") or w["estimate"]) * fx, 2),
         "high": round((w.get("high") or w["estimate"]) * fx, 2), "sales": int(w.get("n") or 0),
         "conf": int(conf.get("score") or 0), "band": conf.get("band") or "insufficient",
         "liq": (e.get("liq") or {}).get("code") or "none", "last": e.get("last"),
         "warn": [c for c, _ in e.get("warn") or []],
         "resale": {k: round(sc[k] * fx, 2) for k in ("conservative", "typical", "optimistic") if sc.get(k)}}
    total = float(x["total"])
    v["save"] = round(v["value"] - total, 2)
    v["pct"] = round(v["save"] / v["value"] * 100, 1) if v["value"] > 0 else None
    return v


def resale(value, total, a):
    """What's left after selling at `value`: the same arithmetic as market-app/src/buycalc.js (outcome)."""
    fees = value * float(a.get("fee_pct", 0)) / 100 + float(a.get("fee_fixed", 0))
    costs = float(a.get("postage", 0)) + float(a.get("packaging", 0)) + float(a.get("other", 0))
    proceeds = value - fees - costs
    profit = proceeds - total
    return {"proceeds": round(proceeds, 2), "profit": round(profit, 2), "break_even": round(max(0.0, proceeds), 2),
            "roi": round(profit / total * 100, 1) if total > 0 else None}


def resale_defaults(market_cfg):
    s = ((market_cfg or {}).get("selling") or {}).get((market_cfg or {}).get("default_selling") or "") or {}
    return {"fee_pct": s.get("fee_pct", 0), "fee_fixed": s.get("fee_fixed", 0), "postage": (market_cfg or {}).get("postage_out", 0),
            "packaging": (market_cfg or {}).get("packaging", 0), "other": (market_cfg or {}).get("other", 0)}


def shared_pass(feed, cat, intel, now, cfg=DEFAULTS):
    """Everything that does not depend on who is asking. One row per listing id."""
    rows, seen = [], set()
    for x in feed.get("items") or []:
        if not isinstance(x, dict) or x.get("id") in seen:
            continue
        seen.add(x.get("id"))
        p, why = eligible(x, cat, now, cfg, feed.get("pchecks"))
        v = appraise(x, p, intel) if p else None
        if v and v["pct"] is not None and v["pct"] >= cfg["suspect_pct"]:
            p, why, v = None, "suspect", None
        rows.append({"x": x, "p": p, "why": why, "v": v})
    return rows


# ---------------------------------------------------------------------------------------------- profiles

TEMPLATES = {
    "collector": {"name": "The Collector", "targets": {"watchlist": True, "missing_sets": []}, "deal": {"min_pct": 10, "min_conf": "moderate"}, "owned": "exclude"},
    "bargain": {"name": "The Bargain Hunter", "targets": {}, "deal": {"min_pct": 20, "min_save": 15, "min_conf": "moderate"}},
    "master_set": {"name": "The Master Set Builder", "targets": {"missing_sets": []}, "deal": {}, "owned": "exclude", "variants": ["regular", "aa", "sp", "manga"]},
    "character": {"name": "The Character Collector", "targets": {"characters": []}, "deal": {}, "include_multi": False},
    "reseller": {"name": "The Reseller", "targets": {}, "deal": {"min_profit": 15, "min_conf": "moderate", "min_sales": 5}, "owned": "include"},
    "high_end": {"name": "The High-End Collector", "targets": {}, "budget": {"min": 200}, "deal": {"min_conf": "high"}, "rarities": ["SEC", "SP", "L"], "variants": ["aa", "sp", "manga"]},
}

# Filters the data can enforce today, and the ones it can't (the app hides or marks those; the engine refuses them).
CAPABILITIES = {
    "supported": ["budget.max", "budget.min", "deal.min_pct", "deal.min_save", "deal.min_profit", "deal.min_conf", "deal.min_sales",
                  "targets.printings", "targets.numbers", "targets.characters", "targets.sets", "targets.missing_sets",
                  "targets.watchlist", "rarities", "variants", "leaders_only", "lang", "condition.nm_stated",
                  "seller.au_only", "seller.min_pct", "seller.min_count", "seller.exclude", "listing.best_offer",
                  "listing.max_post", "listing.free_post", "listing.max_age_h", "owned", "copies", "include_multi"],
    "unavailable": {
        "don": "DON!! cards have no card number, and the listing feed is searched by number",
        "card_type": "the catalogue has no Character / Event / Stage field (Leaders are known from their rarity)",
        "graded": "the feed and the sales record are raw cards only; no exact graded evidence",
        "lightly_played": "condition is the seller's wording; there is no reliable lightly-played data",
        "auctions": "the feed is Buy It Now only",
        "decks": "cards needed for a deck are not wired into the hunter yet",
        "artwork_appearance": "no data says which characters appear in a card's artwork",
    },
}


def clean_profile(raw, cat):
    """A stored profile -> the shape hunt() uses. Unknown keys are dropped; (profile, problems)."""
    raw = raw if isinstance(raw, dict) else {}
    bad = []

    def num(v, lo=0, hi=1e6):
        if v in (None, ""):
            return None
        try:
            f = float(v)
        except (TypeError, ValueError):
            return None
        return f if math.isfinite(f) and lo <= f <= hi else None

    def strs(v, cap=500):
        return [str(s).strip() for s in v if str(s).strip()][:cap] if isinstance(v, (list, tuple)) else []

    t = raw.get("targets") if isinstance(raw.get("targets"), dict) else {}
    chars = []
    for c in strs(t.get("characters"), 50):
        cid = cat.character(c)
        (chars if cid else bad).append(cid or f"character not in the catalogue: {c}")
    budget = raw.get("budget") if isinstance(raw.get("budget"), dict) else {}
    deal = raw.get("deal") if isinstance(raw.get("deal"), dict) else {}
    seller = raw.get("seller") if isinstance(raw.get("seller"), dict) else {}
    lst = raw.get("listing") if isinstance(raw.get("listing"), dict) else {}
    for k in CAPABILITIES["unavailable"]:
        if raw.get(k):
            bad.append(f"{k}: {CAPABILITIES['unavailable'][k]}")
    variants = [v for v in strs(raw.get("variants")) if v in VARIANTS]
    p = {
        "name": str(raw.get("name") or "Deal hunt")[:60], "enabled": raw.get("enabled", True) is not False,
        "budget": {"max": num(budget.get("max")), "min": num(budget.get("min"))},
        "deal": {"min_pct": num(deal.get("min_pct"), 0, 95), "min_save": num(deal.get("min_save")), "min_profit": num(deal.get("min_profit")),
                 "min_conf": deal.get("min_conf") if deal.get("min_conf") in CONF else None, "min_sales": num(deal.get("min_sales"), 0, 1000)},
        "targets": {"printings": [k for k in strs(t.get("printings")) if k in cat.p], "numbers": [n.upper() for n in strs(t.get("numbers"))],
                    "characters": chars, "sets": [str(s) for s in strs(t.get("sets"), 100)],
                    "missing_sets": [str(s) for s in strs(t.get("missing_sets"), 100)], "watchlist": bool(t.get("watchlist"))},
        "rarities": [r.upper() for r in strs(raw.get("rarities"), 20)], "variants": variants,
        "leaders_only": bool(raw.get("leaders_only")), "include_multi": bool(raw.get("include_multi")),
        "lang": raw.get("lang") if raw.get("lang") in ("en", "ja") else "both",
        "nm_stated": bool((raw.get("condition") or {}).get("nm_stated")) if isinstance(raw.get("condition"), dict) else False,
        "seller": {"au_only": bool(seller.get("au_only")), "min_pct": num(seller.get("min_pct"), 0, 100),
                   "min_count": num(seller.get("min_count")), "exclude": {s.lower() for s in strs(seller.get("exclude"))}},
        "listing": {"best_offer": lst.get("best_offer") if lst.get("best_offer") in ("only", "exclude") else "any",
                    "max_post": num(lst.get("max_post")), "free_post": bool(lst.get("free_post")), "max_age_h": num(lst.get("max_age_h"))},
        "owned": "include" if raw.get("owned") == "include" else "exclude", "copies": int(num(raw.get("copies"), 1, 99) or 1),
        "resale": raw.get("resale") if isinstance(raw.get("resale"), dict) else None,
    }
    if p["budget"]["max"] is not None and p["budget"]["min"] is not None and p["budget"]["min"] > p["budget"]["max"]:
        bad.append("minimum price is above the maximum")
    return p, bad


def _in_set(p, ids):
    return p["set"] in ids or (p["set_code"] and p["set_code"] in ids)


def _variant_ok(p, wanted):
    if not wanted:
        return True
    special = p["tags"] & set(VARIANTS)
    if not p["tags"]:
        return "regular" in wanted
    return bool(special & set(wanted))


def relevance(p, prof, ctx, cat):
    """Why this printing matters to this person: (score 0-1, [reasons]) or (0, []) when it is not wanted.
    Exact keys throughout: a regular printing never stands in for an alternate art, nor Japanese for English."""
    t, why, best = prof["targets"], [], 0.0

    def hit(score, text):
        nonlocal best
        best = max(best, score)
        why.append(text)
    if t["watchlist"] and p["key"] in ctx.get("watch", ()):
        hit(1.0, "You are watching this exact printing.")
    if p["key"] in t["printings"]:
        hit(1.0, "One of the printings you chose for this hunt.")
    if t["missing_sets"] and _in_set(p, t["missing_sets"]) and not ctx.get("owned", {}).get(p["key"]):
        hit(0.9, f"Missing from your {p['set_code'] or 'chosen'} collection.")
    if p["num"] in t["numbers"]:
        hit(0.8, f"Matches card number {p['num']} in your hunt.")
    for cid in t["characters"]:
        f = cat.features(p, cid)
        if f == "primary":
            hit(0.8, f"Matches your {p['base']} hunt.")
        elif f == "multi" and prof["include_multi"]:
            hit(0.5, f"{p['base']}: a multi-character card that includes one you follow.")
    if t["sets"] and _in_set(p, t["sets"]):
        hit(0.6, f"From {p['set_code'] or 'a set'} you chose.")
    open_hunt = not (t["watchlist"] or t["printings"] or t["missing_sets"] or t["numbers"] or t["characters"] or t["sets"])
    if open_hunt:
        hit(0.4, "Fits this hunt's card filters.")
    if not why:
        return 0.0, []
    if prof["rarities"] and p["rarity"] not in prof["rarities"]:
        return 0.0, []
    if prof["leaders_only"] and not p["leader"]:
        return 0.0, []
    if not _variant_ok(p, prof["variants"]):
        return 0.0, []
    return best, why


def wanted_numbers(prof, ctx, cat):
    """Card numbers (with language) any printing this profile could want sits under: the loose first cut,
    and what the shared search plan is built from. None = an open hunt (anything)."""
    t = prof["targets"]
    if not (t["watchlist"] or t["printings"] or t["missing_sets"] or t["numbers"] or t["characters"] or t["sets"]):
        return None
    out = set()
    candidates = cat.p.values()
    if not (t["characters"] or t["sets"] or t["missing_sets"]):
        keys = set(t["printings"])
        if t["watchlist"]:
            keys.update(ctx.get("watch", ()))
        for num in t["numbers"]:
            keys.update(p["key"] for p in cat.by_num.get(num, ()))
        candidates = (cat.p[k] for k in keys if k in cat.p)
    for p in candidates:
        if prof["lang"] != "both" and p["lang"] != prof["lang"]:
            continue
        if relevance(p, prof, ctx, cat)[0] > 0:
            out.add((p["num"], p["lang"]))
    return out


# ---------------------------------------------------------------------------------------------- one person


def _seller_score(x):
    s = x.get("seller") or []
    try:
        pct, n = float(s[0]), int(s[1])
    except (IndexError, TypeError, ValueError):
        return 0.0
    return round(max(0.0, min(1.0, (pct - 97.0) / 3.0)) * min(1.0, math.log10(max(n, 1)) / 3.0), 3)


def _fresh_score(x, now, cfg):
    listed = x.get("listed")
    if not isinstance(listed, (int, float)):
        return 0.0
    h = max(0.0, (now - listed) / 3600)
    a, b = cfg["fresh_full_h"], cfg["fresh_zero_h"]
    return 1.0 if h <= a else 0.0 if h >= b else round(1 - (h - a) / (b - a), 3)


def score(parts, weights):
    """0-100 from the named parts (each 0-1). Every weight is used once; nothing is counted twice."""
    tot = sum(max(0.0, float(w)) for w in weights.values()) or 1.0
    return round(sum(max(0.0, float(weights.get(k, 0))) * max(0.0, min(1.0, v)) for k, v in parts.items()) / tot * 100, 1)


def hunt(rows, prof, ctx, cat, now, cfg=DEFAULTS, market_cfg=None):
    """One profile against the shared rows. ctx: {'watch': set(keys), 'owned': {key: qty}, 'hidden': set(listing ids),
    'hidden_sellers': set(seller ids)}. Returns {'recs': [...], 'coverage': {...}}.

    Coverage counts follow one listing through one path, so the numbers add up:
      checked -> basic (language + card number you could want) -> verified (shared checks + exact printing wanted)
      -> prefs (seller / listing / condition / owned) -> budget -> value (enough sales) -> deal (your thresholds)."""
    cov = {k: 0 for k in ("checked", "basic", "verified", "prefs", "budget", "withheld", "deals", "matches")}
    stops, recs = {}, []
    nums = wanted_numbers(prof, ctx, cat)
    weights = cfg["weights"]
    ra = dict(resale_defaults(market_cfg), **(prof["resale"] or {}))
    by_profit = prof["deal"]["min_profit"] is not None
    excluded = prof["seller"]["exclude"] | {s.lower() for s in ctx.get("hidden_sellers", ())}

    def stop(code):
        stops[code] = stops.get(code, 0) + 1

    for r in rows:
        x, p = r["x"], r["p"]
        cov["checked"] += 1
        lang, num = x.get("lang"), str(x.get("num") or "").upper()
        if prof["lang"] != "both" and lang != prof["lang"]:
            continue
        if nums is not None and (num, lang) not in nums:
            continue
        cov["basic"] += 1
        if not p:
            stop("check:" + r["why"])
            continue
        rel, why = relevance(p, prof, ctx, cat)
        if rel <= 0:
            stop("other_printing")
            continue
        cov["verified"] += 1
        if x.get("id") in ctx.get("hidden", ()):
            stop("dismissed")
            continue
        if ctx.get("known", {}).get(x.get("id"), p["key"]) != p["key"]:
            stop("changed")                           # saved or reported as one printing, now matched as another: say nothing
            continue
        have = int(ctx.get("owned", {}).get(p["key"], 0) or 0)
        if prof["owned"] == "exclude" and have >= prof["copies"]:
            stop("owned")
            continue
        s = x.get("seller") or []
        sid = str(x.get("seller_id") or "").lower()
        try:
            spct, sn = float(s[0]), int(s[1])
        except (IndexError, TypeError, ValueError):
            spct, sn = None, None
        sp, lp = prof["seller"], prof["listing"]
        if (sid and sid in excluded) or (sp["au_only"] and x.get("where") != "Australia") \
                or (sp["min_pct"] is not None and (spct is None or spct < sp["min_pct"])) \
                or (sp["min_count"] is not None and (sn is None or sn < sp["min_count"])):
            stop("seller")
            continue
        age_h = (now - x["listed"]) / 3600 if isinstance(x.get("listed"), (int, float)) else None
        if (lp["best_offer"] == "only" and not x.get("offers")) or (lp["best_offer"] == "exclude" and x.get("offers")) \
                or (lp["free_post"] and x["post"] > 0) or (lp["max_post"] is not None and x["post"] > lp["max_post"]) \
                or (lp["max_age_h"] is not None and (age_h is None or age_h > lp["max_age_h"])):
            stop("listing")
            continue
        if prof["nm_stated"] and not NM.search(x.get("title") or ""):
            stop("condition")
            continue
        cov["prefs"] += 1
        total = float(x["total"])
        b = prof["budget"]
        if (b["max"] is not None and total > b["max"]) or (b["min"] is not None and total < b["min"]):
            stop("over_budget" if b["max"] is not None and total > b["max"] else "under_minimum")
            continue
        cov["budget"] += 1
        v = r["v"]
        d = prof["deal"]
        asks = any(d[k] is not None for k in ("min_pct", "min_save", "min_profit", "min_conf", "min_sales"))
        rs = resale(v["value"], total, ra) if v else None
        kind, miss = "match", None
        if not v:
            cov["withheld"] += 1
            stop("no_value")
            if asks:
                continue                              # a deal threshold can't be met without a value: nothing to show
        else:
            if d["min_conf"] and CONF.index(v["band"]) < CONF.index(d["min_conf"]):
                miss = "confidence"
            elif d["min_sales"] is not None and v["sales"] < d["min_sales"]:
                miss = "confidence"
            elif v["save"] <= 0:
                miss = "not_below_market"
            elif v["pct"] < (d["min_pct"] if d["min_pct"] is not None else cfg["min_deal_pct"]):
                miss = "discount"
            elif d["min_save"] is not None and v["save"] < d["min_save"]:
                miss = "saving"
            elif by_profit and rs["profit"] < d["min_profit"]:
                miss = "profit"
            if miss == "confidence":
                cov["withheld"] += 1
            if miss:
                stop(miss)
                if asks or miss not in ("not_below_market", "discount"):
                    continue
            else:
                kind = "deal"
        if kind == "deal":
            fin = min(1.0, max(0.0, rs["roi"]) / cfg["full_marks_roi"]) if by_profit else min(1.0, v["pct"] / cfg["full_marks_pct"])
        else:
            fin = 0.0
        completion = 1.0 if not have and (prof["targets"]["missing_sets"] and _in_set(p, prof["targets"]["missing_sets"])) else 0.0
        parts = {"financial": fin, "relevance": rel, "evidence": (v["conf"] / 100) if kind == "deal" else 0.0,
                 "activity": LIQ.get(v["liq"], 0.0) if kind == "deal" else 0.0, "seller": _seller_score(x),
                 "freshness": _fresh_score(x, now, cfg), "completion": completion}
        money = {"price": x["price"], "post": x["post"], "gst": x["gst"], "total": total,
                 "budget_left": round(b["max"] - total, 2) if b["max"] is not None else None}
        if kind == "deal":
            money.update(value=v["value"], low=v["low"], high=v["high"], save=v["save"], pct=v["pct"],
                         resale=rs, sales=v["sales"], conf=v["conf"], band=v["band"], last_sale=v["last"])
        fin_why = []
        if kind == "deal":
            fin_why.append(f"{v['pct']:.0f}% below the market estimate (A${v['value']:,.2f} from {v['sales']} confirmed sale{'s' if v['sales'] != 1 else ''} of this exact printing).")
            if by_profit:
                fin_why.append(f"Estimated resale profit A${rs['profit']:,.2f} after fees and postage, if it sells at the estimate.")
            for wcode in v["warn"]:
                if wcode in ("few", "inconsistent", "outlier_high", "outlier_low", "stale", "printing"):
                    fin_why.append({"few": "Only a few sales back this value.", "inconsistent": "Recent sale prices are inconsistent.",
                                    "outlier_high": "An unusually high sale may be lifting the estimate.", "outlier_low": "An unusually low sale may be lowering the estimate.",
                                    "stale": "The sales behind this value are old.", "printing": "Some sales could not be tied to this printing by photo."}[wcode])
        else:
            fin_why.append("No market value yet: not enough confirmed sales of this exact printing. This is a match, not a verified deal." if not v
                           else "At or near the market estimate. This is a match, not a deal.")
        if money["budget_left"] is not None:
            why = why + [f"A${money['budget_left']:,.2f} under your maximum price (your budget, not a market saving)."]
        recs.append({"listing_id": x["id"], "printing_key": p["key"], "kind": kind, "score": score(parts, weights), "parts": parts,
                     "why_personal": why, "why_financial": fin_why, "money": money, "have": have,
                     "card": {"num": p["num"], "name": p["name"], "lang": p["lang"], "set": p["set_code"], "rarity": p["rarity"]},
                     "listing": {"title": x.get("title"), "url": x.get("url"), "image": x.get("image"), "where": x.get("where"),
                                 "seller_id": x.get("seller_id"), "seller": x.get("seller"), "offers": bool(x.get("offers")),
                                 "listed": x.get("listed"), "seen": x.get("seen"), "nm": bool(NM.search(x.get("title") or ""))}})
        cov["deals" if kind == "deal" else "matches"] += 1
    recs.sort(key=lambda r: (r["kind"] != "deal", -r["score"], r["money"]["total"], r["listing_id"]))
    # "cheapest verified matching listing currently observed": only among deals for the same printing in this feed
    low = {}
    for r in recs:
        if r["kind"] == "deal":
            k = r["printing_key"]
            low[k] = min(low.get(k, 1e12), r["money"]["total"])
    for r in recs:
        r["cheapest_seen"] = r["kind"] == "deal" and r["money"]["total"] == low.get(r["printing_key"])
    cov["stops"] = dict(sorted(stops.items(), key=lambda kv: -kv[1]))
    cov["asks"] = any(prof["deal"][k] is not None for k in ("min_pct", "min_save", "min_profit", "min_conf", "min_sales"))
    return {"recs": recs, "coverage": cov}


def top_picks(recs, n=5):
    """Top Picks for You: verified deals only, one per printing, never padded with matches."""
    out, seen = [], set()
    for r in recs:
        if r["kind"] != "deal" or r["printing_key"] in seen:
            continue
        seen.add(r["printing_key"])
        out.append(r)
        if len(out) >= n:
            break
    return out


def explain(cov, ok=True, ran=True):
    """One honest sentence for the coverage panel. A failed or missing search is never worded as 'no results'."""
    if not ran:
        return "This hunt has not been searched yet."
    if not ok:
        return "The latest search did not finish, so there is nothing new to show. The previous results may be out of date."
    c, s = cov, cov.get("stops") or {}
    head = f"We checked {c['checked']:,} listing{'s' if c['checked'] != 1 else ''} from the latest completed search."
    if c["deals"]:
        return f"{head} {c['deals']} passed every check and your deal requirements."
    if not c["basic"]:
        return f"{head} None were for cards in this hunt."
    if not c["verified"]:
        return f"{head} {c['basic']} looked like your cards, but none could be confirmed as the exact printing and language."
    if not c["prefs"]:
        return f"{head} {c['verified']} matched your printing, but none passed your seller, listing, condition or already-owned settings."
    if not c["budget"]:
        return f"{head} {c['verified']} matched your printing, but all were {'above your budget' if s.get('over_budget') else 'below your minimum price'}."
    w = c["withheld"]
    if c["matches"] and not c.get("asks"):
        return (f"{head} {c['matches']} matched your preferences and budget. None is priced clearly below a market estimate from confirmed sales, "
                f"so they are shown as matches, not deals.")
    if w >= c["budget"]:
        return f"{head} {c['budget']} matched your preferences and budget, but none had enough confirmed sales to establish a market value."
    what = "resale profit" if s.get("profit") else "discount"
    if w:
        return (f"{head} {c['budget']} matched your preferences and budget: {w} did not have enough confirmed sales for a market value, "
                f"and the other {c['budget'] - w} did not meet your {what} requirements.")
    return f"{head} {c['budget']} matched your preferences and budget, but none met your {what} requirements."


# ---------------------------------------------------------------------------------------------- shared search plan


def search_units(prof, ctx, cat):
    """What this profile needs searched, as shareable units. Two people who follow the same card share one unit."""
    if not prof["enabled"]:
        return set()
    nums = wanted_numbers(prof, ctx, cat)
    if nums is None:
        return {("broad", "", lang) for lang in (("en", "ja") if prof["lang"] == "both" else (prof["lang"],))}
    return {("num", n, lang) for n, lang in nums}


def plan_searches(demand, state, budget, now, cfg=DEFAULTS):
    """demand: {unit: {'users': n, 'watch': n}}; state: {unit: {'last_ok', 'last_try', 'fails', 'listings', 'hits', 'runs'}}.
    Returns the units to search this run, best first, at most `budget`. No unit is searched for two people.

    Priority = people waiting + age of the last result + watchlist demand + recent listings + how often it found something.
    A fifth of every run (fair_share) goes to the longest-waiting units whatever their demand, so a card one
    collector follows is still searched. A unit that keeps failing backs off (doubling, capped) and stops after max_retries
    until it is asked for again."""
    s = cfg["schedule"]
    ready = []
    for unit, d in demand.items():
        st = state.get(unit) or {}
        fails = int(st.get("fails") or 0)
        if fails:
            if fails > s["max_retries"]:
                continue
            wait = min(s["backoff_cap_h"], s["backoff_h"] * 2 ** (fails - 1)) * 3600
            if now - (st.get("last_try") or 0) < wait:
                continue
        last = st.get("last_ok")
        age_h = (now - last) / 3600 if last else 1e6                       # never searched: oldest of all
        if last and age_h < s["interval_h"] and not fails:
            continue                                                         # still fresh: cached result stands
        runs = int(st.get("runs") or 0)
        effect = (int(st.get("hits") or 0) / runs) if runs else 0.5         # unknown: neither favoured nor punished
        pr = (s["users"] * math.log1p(d.get("users", 1)) + s["age"] * min(age_h / s["interval_h"], 8.0)
              + s["watch"] * math.log1p(d.get("watch", 0)) + s["activity"] * math.log1p(int(st.get("listings") or 0))
              + s["effect"] * effect)
        ready.append((unit, pr, age_h))
    budget = max(0, int(budget))
    fair_n = min(len(ready), int(math.ceil(budget * s["fair_share"]))) if budget else 0
    oldest = sorted(ready, key=lambda r: (-r[2], r[0]))[:fair_n]
    chosen = {r[0] for r in oldest}
    rest = [r for r in sorted(ready, key=lambda r: (-r[1], r[0])) if r[0] not in chosen]
    order = sorted(oldest + rest[:max(0, budget - len(oldest))], key=lambda r: (-r[1], r[0]))
    return [{"unit": u, "priority": round(p, 3), "age_h": None if a >= 1e6 else round(a, 1), "users": demand[u].get("users", 1),
             "fair": u in chosen} for u, p, a in order]


def search_done(state, unit, now, ok, listings=0, hits=0):
    """Record one search of one unit (in memory; the job saves the table). Returns the unit's new state."""
    st = dict(state.get(unit) or {})
    st["last_try"] = now
    if ok:
        st.update(last_ok=now, fails=0, listings=listings, runs=int(st.get("runs") or 0) + 1, hits=int(st.get("hits") or 0) + (1 if hits else 0))
    else:
        st["fails"] = int(st.get("fails") or 0) + 1
    state[unit] = st
    return st


# ---------------------------------------------------------------------------------------------- notifications (rules only)


def notify_decision(rec, prefs, sent, now, tz_offset_h=0.0):
    """Should this recommendation be announced? Pure rules; nothing is sent from here (phase 3 wires it up).
    sent: [{'listing_id', 'printing_key', 'event', 'price', 'at'}] already announced to this person.
    Returns (event or None, reason)."""
    if prefs.get("paused") or rec["kind"] != "deal":
        return None, "paused" if prefs.get("paused") else "not a verified deal"
    seen_h = (now - (rec["listing"].get("seen") or 0)) / 3600
    if seen_h > float(prefs.get("max_stale_h", 3)):
        return None, "stale"
    if rec["score"] < float(prefs.get("min_score", 0)) or rec["money"]["save"] < float(prefs.get("min_save", 0)) \
            or rec["money"]["pct"] < float(prefs.get("min_pct", 0)):
        return None, "below the person's notification thresholds"
    q = prefs.get("quiet")                                    # [start_hour, end_hour) in the person's local time
    if q:
        h = ((now / 3600) + tz_offset_h) % 24
        a, b = q
        if (a <= h < b) if a <= b else (h >= a or h < b):
            return None, "quiet hours"
    day = [e for e in sent if now - e["at"] < 86400]
    if len(day) >= int(prefs.get("max_per_day", 5)):
        return None, "daily limit"
    prev = [e for e in sent if e["listing_id"] == rec["listing_id"]]
    if not prev:
        return "new", "first time this listing qualified"
    last = min(e["price"] for e in prev)
    drop = (last - rec["money"]["total"]) / last * 100 if last else 0
    if drop >= float(prefs.get("redrop_pct", 10)):
        return "price_drop", f"{drop:.0f}% lower than when last announced"
    return None, "already announced, price unchanged"


# ---------------------------------------------------------------------------------------------- replay and job


def load_feeds(root=HERE):
    """The good-value feed and the hunt searches as one feed. A listing in both is taken from whichever saw it last."""
    out = {"updated": 0, "items": [], "pchecks": {}}
    by = {}
    for name in ("ebay_value.json", "hunt_listings.json"):
        try:
            with open(os.path.join(root, name), encoding="utf-8") as f:
                d = json.load(f)
        except (OSError, ValueError):
            continue
        if isinstance(d.get("updated"), (int, float)):
            out["updated"] = max(out["updated"], d["updated"])
        for x in d.get("items") or []:
            old = by.get(x.get("id"))
            if not old or (x.get("seen") or 0) > (old[0].get("seen") or 0):
                by[x.get("id")] = (x, (d.get("pchecks") or {}).get(x.get("id")))
    for x, pc in by.values():
        out["items"].append(x)
        if pc:
            out["pchecks"][x["id"]] = pc
    return out


def config(root=HERE):
    cfg = json.loads(json.dumps(DEFAULTS))
    try:
        with open(os.path.join(root, "market_config.json"), encoding="utf-8") as f:
            market = json.load(f)
    except (OSError, ValueError):
        market = {}
    for k, v in (market.get("deal_hunter") or {}).items():
        if isinstance(v, dict) and isinstance(cfg.get(k), dict):
            cfg[k].update(v)
        else:
            cfg[k] = v
    return cfg, market


def synthetic_users(cat):
    """Collectors with different tastes, narrow to broad, for replaying one feed."""
    def first_set(code, lang):
        return next((sid for sid, s in cat.sets.items() if s["code"] == code and s["lang"] == lang), code)
    law = [p["key"] for p in cat.p.values() if p["char"] == "trafalgar law" and "aa" in p["tags"] and p["lang"] == "en"]
    op05_ja = first_set("OP05", "ja")
    return [
        ("Narrow: English Trafalgar Law alt arts under A$150, 20% below market, NM stated",
         {"targets": {"printings": law}, "budget": {"max": 150}, "deal": {"min_pct": 20}, "lang": "en", "condition": {"nm_stated": True}}, {}),
        ("Character: Trafalgar Law, both languages, any version",
         {"targets": {"characters": ["Law"]}, "include_multi": True}, {}),
        ("Character: Monkey D. Luffy, Japanese, alt art / SP only, under A$100",
         {"targets": {"characters": ["Luffy"]}, "lang": "ja", "variants": ["aa", "sp"], "budget": {"max": 100}}, {}),
        ("Master set: Japanese OP-05, missing cards only (owns nothing)",
         {"targets": {"missing_sets": [op05_ja]}, "lang": "ja"}, {}),
        ("Bargain hunter: anything 20% and A$15 below market, moderate confidence",
         dict(TEMPLATES["bargain"]), {}),
        ("Reseller: A$15 profit after fees, 5+ sales, moderate confidence",
         dict(TEMPLATES["reseller"]), {}),
        ("High-end: SEC / SP / Leader chase versions from A$200, high confidence",
         dict(TEMPLATES["high_end"]), {}),
        ("Broad: every Japanese card under A$50, Australian sellers only",
         {"targets": {}, "lang": "ja", "budget": {"max": 50}, "seller": {"au_only": True}}, {}),
        ("Broad: everything, no thresholds",
         {"targets": {}}, {}),
        ("Very narrow: one card number nobody is selling (OP01-999)",
         {"targets": {"numbers": ["OP01-999"]}}, {}),
    ]


def replay(root=HERE, out=print):
    cfg, market = config(root)
    cat, intel = load_catalogue(root), load_intel(root)
    feed = load_feeds(root)
    now = float(feed.get("updated") or 0)                    # replay "as of" the feed, so nothing is stale by the clock
    rows = shared_pass(feed, cat, intel, now, cfg)
    ok = [r for r in rows if r["p"]]
    why = {}
    for r in rows:
        if r["why"]:
            why[r["why"]] = why.get(r["why"], 0) + 1
    out(f"Feed of {dt.datetime.fromtimestamp(now, dt.timezone.utc):%Y-%m-%d %H:%M} UTC: {len(rows)} listings, "
        f"{len(ok)} pass the shared checks ({sum(1 for r in ok if r['x']['lang'] == 'en')} English), {sum(1 for r in ok if r['v'])} of those have a market value.")
    out("Shared check stops: " + ", ".join(f"{k} {v}" for k, v in sorted(why.items(), key=lambda kv: -kv[1])))
    results = []
    for name, raw, ctx in synthetic_users(cat):
        prof, bad = clean_profile(raw, cat)
        res = hunt(rows, prof, ctx, cat, now, cfg, market)
        c = res["coverage"]
        picks = top_picks(res["recs"], cfg["top_picks"])
        out(f"\n{name}\n  checked {c['checked']}, basic {c['basic']}, exact printing {c['verified']}, preferences {c['prefs']}, "
            f"budget {c['budget']}, withheld (evidence) {c['withheld']}, deals {c['deals']}, matches without a value {c['matches']}")
        out("  stops: " + (", ".join(f"{k} {v}" for k, v in c["stops"].items()) or "none"))
        out("  " + explain(c))
        for r in picks[:3]:
            out(f"  pick {r['score']:5.1f}  {r['card']['num']} {r['card']['name']} ({r['card']['lang']})  A${r['money']['total']:.2f} vs A${r['money']['value']:.2f}"
                f" ({r['money']['pct']:.0f}% under, {r['money']['sales']} sales, {r['money']['band']})")
        if bad:
            out("  profile notes: " + "; ".join(bad))
        results.append((name, c, len(picks)))
    return results


def run(write=False, out=print):
    """Real profiles. Reads with the service key; writes hunt_recommendations / hunt_coverage only with write=True.
    Sends nothing: notifications are not wired in this phase."""
    import push_alerts as P
    cfg, market = config()
    cat, intel = load_catalogue(), load_intel()
    feed = load_feeds()
    now = dt.datetime.now(dt.timezone.utc).timestamp()
    feed_ok = isinstance(feed.get("updated"), (int, float)) and now - feed["updated"] <= cfg["feed_max_age_h"] * 3600
    try:
        profiles = list(pages(P.sb, "hunting_profiles?select=id,user_id,name,enabled,filters&enabled=is.true&order=created_at,id"))
    except RuntimeError as e:
        out(f"Deal Hunter tables not found (run supabase/2026-12-20c-deal-hunter.sql): {str(e)[:120]}")
        return 0
    if not profiles:
        out("No hunting profiles.")
        return 0
    live, members = P.pro_state()
    testers = {r["user_id"] for r in pages(P.sb, "testers?select=user_id&order=user_id")}
    owners = {r["user_id"] for r in pages(P.sb, "owners?select=user_id&order=user_id")}
    setting = P.sb("GET", "app_settings?select=value&key=eq.hunt_live") or []
    open_to_all = bool(setting) and setting[0].get("value") is True
    users = sorted({p["user_id"] for p in profiles})
    watch, owned, hidden, sellers, known = {}, {}, {}, {}, {}
    stamp_now = dt.datetime.now(dt.timezone.utc).isoformat()

    def fetch(table, query):
        """Every row for these people, 100 accounts and 1,000 rows at a time (a long id list won't fit in one address)."""
        for i in range(0, len(users), 100):
            ids, offset = ",".join(users[i:i + 100]), 0
            while True:
                got = P.sb("GET", f"{table}?{query}&user_id=in.({ids})&limit=1000&offset={offset}") or []
                yield from got
                if len(got) < 1000:
                    break
                offset += 1000
    for r in fetch("watchlist", "select=user_id,card&order=user_id,card"):
        watch.setdefault(r["user_id"], set()).add(r["card"])
    for r in fetch("owned", "select=user_id,card,qty,status&status=eq.owned&order=id"):
        if r.get("card"):
            o = owned.setdefault(r["user_id"], {})
            o[r["card"]] = o.get(r["card"], 0) + int(r.get("qty") or 1)
    for r in fetch("hunt_feedback", "select=user_id,listing_id,printing_key,seller_id,action,expires_at&order=id"):
        if r.get("expires_at") and r["expires_at"] < stamp_now:
            continue
        if r["action"] in ("save", "interested", "bought") and r.get("printing_key"):
            known.setdefault(r["user_id"], {})[r["listing_id"]] = r["printing_key"]
        if r["action"] == "hide_seller" and r.get("seller_id"):
            sellers.setdefault(r["user_id"], set()).add(r["seller_id"])
        elif r["action"] in ("not_interested", "own", "too_expensive", "wrong_printing", "wrong_language", "bought", "fewer"):
            hidden.setdefault(r["user_id"], set()).add(r["listing_id"])
    for r in fetch("hunt_saved", "select=user_id,listing_id,printing_key:snapshot->>printing_key&order=listing_id"):
        if r.get("printing_key"):
            known.setdefault(r["user_id"], {})[r["listing_id"]] = r["printing_key"]
    for r in fetch("hunt_purchases", "select=user_id,listing_id&order=id"):
        hidden.setdefault(r["user_id"], set()).add(r["listing_id"])               # bought: no longer a recommendation
    rows = shared_pass(feed, cat, intel, now, cfg) if feed_ok else []
    lim = cfg["limits"]
    done = 0
    per_user = {}
    coverage, recommendations = [], []
    stamp = stamp_now.replace("+00:00", "Z")

    def flush():
        if not coverage:
            return
        prefer = "resolution=merge-duplicates,return=minimal"
        if feed_ok:
            for i in range(0, len(recommendations), 100):
                P.sb("POST", "hunt_recommendations?on_conflict=user_id,profile_id,listing_id",
                     recommendations[i:i + 100], prefer=prefer)
            # Only expire older results after the replacement rows succeeded.
            ids = ",".join(row["profile_id"] for row in coverage)
            P.sb("PATCH", f"hunt_recommendations?profile_id=in.({ids})&status=eq.live&last_checked=lt.{stamp}",
                 {"status": "expired"}, prefer="return=minimal")
        P.sb("POST", "hunt_coverage?on_conflict=profile_id", coverage.copy(), prefer=prefer)
        coverage.clear()
        recommendations.clear()

    for pr in profiles:
        uid = pr["user_id"]
        if not (open_to_all or uid in testers or uid in owners):
            continue                                                         # still being tested: testers and the owner only
        pro = (not live) or uid in members or uid in owners
        per_user[uid] = per_user.get(uid, 0) + 1
        if per_user[uid] > (lim["pro_profiles"] if pro else lim["free_profiles"]):
            continue
        prof, _ = clean_profile(dict(pr.get("filters") or {}, name=pr.get("name")), cat)
        ctx = {"watch": watch.get(uid, set()), "owned": owned.get(uid, {}), "hidden": hidden.get(uid, set()), "hidden_sellers": sellers.get(uid, set()), "known": known.get(uid, {})}
        res = hunt(rows, prof, ctx, cat, now, cfg, market) if feed_ok else {"recs": [], "coverage": {}}
        recs = res["recs"][:lim["max_rows"]]
        shown = recs if pro else recs[:lim["free_preview"]]
        cov = dict(res["coverage"], held_back=len(recs) - len(shown), note=explain(res["coverage"], ok=feed_ok) if feed_ok else explain({}, ok=False))
        out(f"profile {pr['id'][:8]}: {len(recs)} rows ({sum(1 for r in recs if r['kind'] == 'deal')} deals), shown {len(shown)}")
        done += 1
        if not write:
            continue
        coverage.append({"profile_id": pr["id"], "user_id": uid, "ran_at": stamp, "ok": feed_ok, "counts": cov})
        recommendations.extend(
            {"user_id": uid, "profile_id": pr["id"], "listing_id": r["listing_id"], "printing_key": r["printing_key"],
             "kind": r["kind"], "score": r["score"], "total": r["money"]["total"], "snapshot": r,
             "last_checked": stamp, "status": "live"} for r in shown)
        if len(coverage) >= 50:
            flush()
    flush()
    out(f"{done} profile(s) processed; feed {'fresh' if feed_ok else 'too old: results left as they were and marked not updated'}; {'written' if write else 'dry run, nothing written'}.")
    return done


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--replay", action="store_true")
    ap.add_argument("--run", action="store_true")
    ap.add_argument("--write", action="store_true")
    a = ap.parse_args()
    if a.run:
        run(write=a.write)
    else:
        replay()

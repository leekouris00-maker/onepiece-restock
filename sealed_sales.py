"""Sealed products: which eBay sales are really THIS product (1 Jan 2027).

Lee, on the price check: "It should also include boxes. Any sealed products". A card's sales have had every title
checked since 12 Dec (the exact printing only); a sealed product's never were: its lookup took the search's own
figures as they came. Measured on the saved files that day: of 199 sealed products with 3+ sales, 125 had an eBay
median over 1.5x or under two thirds of TCGplayer's price. "Pillars of Strength - Booster Box": US$467 on TCGplayer,
eBay median US$80 from 181 "sales", lower quartile US$29. The search for a box also returns single packs, Japanese
boxes, cases, opened boxes and cards pulled from it.

So every sale's title is read here and kept only when it is one sealed copy of the same product:
  kind      a box is not a pack, a sleeved pack, a case, a deck or a display (target["kind"])
  set       the set's code (OP-05 / OP05) or its name; another set's code anywhere in the title is a no
  volume    "Vol. 2" in one and not the other is a no (Premium Booster / Premium Booster Vol. 2)
  language  the catalogue is English products: Japanese, Korean, Chinese and other-language copies are out
  one, sealed  no lots or multiples, nothing opened / empty / resealed / damaged, no box-break spots, no pre-orders
  not a card   a card number, a grade, "alt art", "box topper"...
  price     not under a fifth or over five times the TCGplayer price

Cautious on purpose: a real sale with a sloppy title is left out; a wrong one is never counted. No network here.
ebay_comps.py uses entry() for sealed lookups and marks those entries "sv": CHECK; anything that prices a sealed
product from sales (deal_check_data.py) asks for that mark, so the old unfiltered figures are never used.
"""
import re

# entries["sv"]: sales read by this file. Raise it when the rules change (forces a re-lookup).
# 2 (2 Jan 2027, after the first real run): a set with two codes ("OP14-EB04", "OP15-EB04") is its FIRST code, the
#   second is shared between sets; "Mini Case Set ... Display Case" is a case of displays, not one display.
CHECK = 2
PRICE_BAND = (0.2, 5.0)       # a sale this far from TCGplayer's price is another product

KINDS = ("case", "display", "box", "sleeved", "double", "pack", "deck", "other")
KIND_NAMES = {"case": "Case", "display": "Display", "box": "Booster box", "sleeved": "Sleeved pack", "double": "Double pack",
              "pack": "Booster pack", "deck": "Starter deck", "other": "Sealed product"}

_CODE = re.compile(r"\b(op|eb|st|prb)\s*-?\s*0?(\d{1,2})\b", re.I)
_CARD_NO = re.compile(r"\b(?:op|eb|st|prb)\s*-?\s*\d{1,2}\s*-\s*\d{3}\b|\bp\s*-\s*\d{3}\b", re.I)
_VOL = re.compile(r"\bvol(?:ume)?\b\.?\s*(\d{1,2})\b", re.I)
_GRADED = re.compile(r"\b(psa|bgs|cgc|beckett|sgc|graded|slab(bed)?)\b", re.I)
_NOT_SEALED = re.compile(
    r"\b(opened|open\s*box|unsealed|re-?sealed|empty|box\s*only|case\s*only|tins?\s*only|no\s*cards?|no\s*packs?|"
    r"wrappers?|damaged?|dented|crushed|torn|ripped|water\s*damage|read\s*desc(ription)?|as\s*is|"
    r"breaks?|rip\s*(and|&|n)\s*ship|live\s*(rip|open|break)|spots?|random\s*team|mystery|repack(ed)?|"
    r"pre-?\s*orders?|presale|pre-?\s*sale|"
    r"proxy|proxies|custom|fan\s*-?\s*made|replica|unofficial|digital|code\s*cards?|"
    r"sleeves|playmat|binder|toploader|deck\s*box|storage\s*box|figure|figurine|poster|acrylic|"
    r"pokemon|pok[eé]mon|yu-?gi-?oh|dragon\s*ball|lorcana|magic\s*the|mtg|digimon|union\s*arena)\b", re.I)
_CARD_WORDS = re.compile(
    r"\b(singles?|you\s*pick|pick\s*your|choose\s*your|select\s*your|box\s*topper|topper|near\s*mint|nm|nm-m|mint\s*condition|"
    r"alt\s*art|alternate\s*art|parallel|manga\s*rare|pack\s*fresh|pulled|card\s*#|holo|foil\s*card|"
    r"(?:super|secret)\s*rare|\bsec\b|\bsr\b|uncommon|common)\b", re.I)
_OTHER_LANG = re.compile(
    r"\b(japanese|japan|jpn?|jap|korean|korea|chinese|china|simplified|traditional|taiwan|thai|asia|asian|"
    r"french|fran[cç]ais|german|deutsch|italian|spanish)\b|[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]", re.I)
_MULTI = re.compile(
    r"\b(lots?|bundle|bulk|pair|two|three|four|five|six|both|each|per\s*(pack|box)|choose|pick)\b"
    r"|\bx\s?(\d{1,3})\b|\b(\d{1,3})\s?x\b|\b(\d{1,3})\s*(?:booster\s*|sealed\s*)?(boxes|packs|decks|cases|displays|sets)\b"
    r"|\bset\s*of\s*(\d{1,3})\b", re.I)
# what a title's words say the thing is
_T_CASE = re.compile(r"\b(?<!mini )cases?\b(?!\s*fresh)", re.I)
_T_DISPLAY = re.compile(r"\bdisplays?\b", re.I)
_T_BOX = re.compile(r"\b(booster\s*)?box(es)?\b|\b24\s*(booster\s*)?packs\b", re.I)
_T_SLEEVED = re.compile(r"\b(sleeved|blister|hanger)\b", re.I)
_T_DOUBLE = re.compile(r"\bdouble\s*pack\b", re.I)
_T_PACK = re.compile(r"\bpacks?\b", re.I)
_T_DECK = re.compile(r"\b(starter\s*)?decks?\b|\bst\s*-?\s*\d{2}\b", re.I)
# words that say nothing about WHICH product a title is
_GENERIC = frozenset("""one piece card cards game tcg ccg bandai the of a an in on and for to new sealed factory english en eng
    booster box boxes pack packs case display sleeved starter deck decks set sets vol volume edition official trading opcg
    op eb st prb extra""".split())


def _plain(s):
    return " " + re.sub(r"[^a-z0-9]+", " ", re.sub("['\u2019\u2018\u02bc`]", "", str(s or "").lower())).strip() + " "


def _words(s):
    """The words that say which product it is; numbers without their leading zeros ("DP-04" and "DP 4" are one)."""
    return [str(int(w)) if w.isdigit() else w for w in _plain(s).split() if w not in _GENERIC]


def _code_list(text):
    """Set codes in the order they are written: "OP14-EB04" -> ['op14', 'eb04']."""
    out = []
    for m in _CODE.finditer(str(text or "")):
        c = f"{m.group(1).lower()}{int(m.group(2)):02d}"
        if c not in out:
            out.append(c)
    return out


def _codes(text):
    """Set codes written in a text, as 'op05': 'OP-05', 'OP05', 'op 5', and 'Starter Deck 24' -> 'st24'."""
    out = set(_code_list(text))
    for m in re.finditer(r"\bstarter\s*deck\s*(\d{1,2})\b", str(text or ""), re.I):
        out.add(f"st{int(m.group(1)):02d}")
    return out


def kind_of(name):
    """What a catalogue product is, from its name."""
    n = _plain(name)
    if " case " in n.replace(" mini case ", " mini "):      # "Mini Case Set Vol. 3 Display Case" is a case; "... Display" is not
        return "case"
    if " display " in n:
        return "display"
    if " sleeved " in n:
        return "sleeved"
    if " double pack " in n:
        return "double"
    if " booster box " in n or (" extra booster " in n and n.rstrip().endswith(" box")):
        return "box"
    if " booster pack " in n or (" extra booster " in n and n.rstrip().endswith(" pack")):
        return "pack"
    if " starter deck " in n and " set of " not in n and " bonus pack " not in n and " pre release " not in n:
        return "deck"
    return "other"


def target(row, sets):
    """A catalogue row ([id, set id, number, name, rarity, 'sealed', market US$, ...]) -> what its sales must say.
    sets: {set id: {"code", "name"}}. None for anything that isn't a sealed product."""
    if not row or len(row) < 6 or row[5] != "sealed":
        return None
    name = re.sub(r"\s*\((?:\d{3})\)", "", str(row[3] or ""))
    st = sets.get(str(row[1])) or {}
    kind = kind_of(name)
    # "" for promos ("OP-PR") and other odd sets. A set written with two codes ("OP14-EB04: The Azure Sea's Seven") is
    # its first; the second is shared with another set ("OP15-EB04"), so it says nothing about which one a title is.
    written = _code_list(st.get("code")) or _code_list(str(st.get("name") or "").split(":")[0])
    code, also = (written[0] if written else ""), set(written[1:])
    set_name = re.sub(r"^[A-Z0-9 -]+:\s*", "", str(st.get("name") or ""))
    vol = _VOL.search(name) or _VOL.search(set_name)
    wave = re.search(r"\(wave\s*(\d)\s*-\s*(\w+)\)", name, re.I)
    # What picks this product out. A booster box, pack or deck is its SET (the code or the set's name). Anything else
    # (a double pack, a gift collection, a tournament pack) is filed under a set it only came out beside, so its own
    # name decides, numbers included ("2025", "DP-04"); the volume is checked apart.
    base = _VOL.sub(" ", re.sub(r"\([^)]*\)", " ", name))
    own = _words(base)
    set_words = _words(_VOL.sub(" ", set_name)) if code else []
    n = _plain(name)
    by_set = bool(code) and (kind in ("box", "pack", "sleeved", "deck") or (kind in ("case", "display") and (" booster " in n or " starter deck " in n)))
    market = row[6] if isinstance(row[6], (int, float)) and not isinstance(row[6], bool) and row[6] > 0 else None
    return {"kind": kind, "code": code, "name": name, "also": sorted(also), "own": _plain(name + " " + set_name), "words": own, "set_words": set_words, "by_set": by_set, "own_kinds": _title_kinds(n),
            "vol": int(vol.group(1)) if vol else None,
            "wave": (wave.group(1), wave.group(2).lower()) if wave else None, "market": market}


def targets(catalog):
    """{"t:<id>": target} for every sealed product in the catalogue."""
    sets = {str(s.get("id")): s for s in (catalog.get("sets") or []) if isinstance(s, dict)}
    out = {}
    for c in catalog.get("cards") or []:
        t = target(c, sets)
        if t:
            out["t:" + str(c[0])] = t
    return out


def _title_kinds(p):
    k = set()
    for name, rx in (("case", _T_CASE), ("display", _T_DISPLAY), ("box", _T_BOX), ("sleeved", _T_SLEEVED),
                     ("double", _T_DOUBLE), ("pack", _T_PACK), ("deck", _T_DECK)):
        if rx.search(p):
            k.add(name)
    return k


def _kind_why(t, kinds):
    want = t["kind"]
    if want == "case":
        return None if "case" in kinds else "kind"
    if "case" in kinds:
        return "kind"
    if want == "display":
        return None if "display" in kinds or ("box" in kinds and "deck" in kinds) else "kind"
    if want == "box":                            # "booster box 24 packs" is a box; a "display" is what some sellers call one
        return None if ("box" in kinds or "display" in kinds) and not kinds & {"sleeved", "double", "deck"} else "kind"
    if "display" in kinds or "box" in kinds and want in ("pack", "sleeved", "deck"):
        return "kind"
    if want == "sleeved":
        return None if "sleeved" in kinds else "kind"
    if want == "double":
        return None if "double" in kinds else "kind"
    if want == "pack":
        return None if "pack" in kinds and not kinds & {"sleeved", "double", "deck"} else "kind"
    if want == "deck":
        return None if "deck" in kinds else "kind"
    # "other" (a gift collection, a tournament pack): its own words decide (below), but a title that is a box, a case,
    # a display or a deck when the product's own name is none of those is something else
    return "kind" if (kinds - t.get("own_kinds", kinds)) & {"case", "display", "box", "sleeved", "double", "deck"} else None


def _hit(rx, text, own):
    """The pattern matches on a word the product's own name doesn't have ("Two Legends" is not a lot of two)."""
    for m in rx.finditer(text):
        if f" {_plain(m.group(0)).strip()} " not in own:
            return True
    return False


def sale_why(title, price, t):
    """Why this sold listing is NOT one sealed copy of the target (a short word), or None when it is."""
    raw = str(title or "")
    p = _plain(raw)
    own = t.get("own") or _plain(t["name"])
    if not p.strip():
        return "title"
    if _GRADED.search(p):
        return "graded"
    if _hit(_NOT_SEALED, p, own):
        return "not sealed"
    if _CARD_NO.search(raw) or _hit(_CARD_WORDS, p, own):
        return "card"
    if _hit(_OTHER_LANG, raw, own):
        return "language"
    # one copy: "x2", "lot of 3", "2 boxes". A box's own "24 packs" and a case's "12 boxes" are what it is, not a lot;
    # "Set of 4" is fine when the product itself is a set of four.
    own_n = {m.group(1) for m in re.finditer(r"\bset of (\d{1,3})\b", _plain(t["name"]))}
    for m in _MULTI.finditer(p):
        word, x1, x2, n, unit, setn = m.group(1), m.group(3), m.group(4), m.group(5), m.group(6), m.group(7)
        if setn:
            if setn not in own_n:
                return "lot"
        elif n:
            inside = (t["kind"] in ("box", "display") and unit == "packs") or (t["kind"] == "case" and unit in ("boxes", "displays", "packs")) \
                or (t["kind"] == "display" and unit == "decks") or (t["kind"] == "double" and unit == "packs" and n == "2") \
                or (unit == "sets" and n == "1")
            if int(n) > 1 and not inside and n not in own_n:
                return "lot"
        elif x1 or x2:
            if int(x1 or x2) > 1 and (x1 or x2) not in own_n:
                return "lot"
        elif word and f" {word.lower()} " not in own:
            return "lot"
    if own_n and not any(f" {n} " in p for n in own_n):
        return "lot"                             # the product is a set of four: one on its own is another product
    why = _kind_why(t, _title_kinds(p))
    if why:
        return why
    # which set / product
    said, has = _codes(raw) - set(t.get("also") or ()), set(_words(raw))
    v = _VOL.search(p)
    tv = int(v.group(1)) if v else None
    if t["by_set"]:
        if said and t["code"] not in said:
            return "set"
        if t["code"] not in said and not (t["set_words"] and all(w in has for w in t["set_words"])):
            return "set"
        if (tv or 1) != (t["vol"] or 1) and t["code"] not in said:
            return "volume"
    else:
        if not t["words"] or not all(w in has for w in t["words"]):
            return "set"
        # its volume has to be SAID ("Event Pack Vol. 1" is not every pack from an event), as "Vol 4" or a bare 4
        if t["vol"] is None:
            if tv not in (None, 1):
                return "volume"
        elif tv != t["vol"] and not (tv is None and str(t["vol"]) in has):
            return "volume"
    if t["wave"] and not (f" wave {t['wave'][0]} " in p or f" {t['wave'][1]} " in p):
        return "wave"
    try:
        price = float(price)
    except (TypeError, ValueError):
        return "price"
    if price <= 0 or (t["market"] and not PRICE_BAND[0] * t["market"] <= price <= PRICE_BAND[1] * t["market"]):
        return "price"
    return None


def keep(items, t):
    """/sold rows -> (the sales that count, as ebay_comps keeps them; {reason: how many were left out})."""
    rows, out = [], {}
    for it in items or []:
        price = it.get("price")
        if isinstance(price, dict):
            price = price.get("value")
        try:
            price = float(price)
        except (TypeError, ValueError):
            continue
        card = it.get("card") or {}
        why = "graded" if card.get("graded") else sale_why(it.get("title"), price, t)
        if why:
            out[why] = out.get(why, 0) + 1
            continue
        rows.append({"title": (it.get("title") or "")[:140], "url": it.get("url") or "", "price": round(price, 2),
                     "sold": (it.get("last_sold") or it.get("sold") or "")[:10], "offer": bool(it.get("best_offer")),
                     "grade": "Raw", "units": 1})
    rows.sort(key=lambda x: x["sold"], reverse=True)
    return rows, out


def entry(items, t, summarize):
    """The saved entry for a sealed lookup: ebay_comps.summarize() of the kept sales, marked with this check."""
    rows, out = keep(items, t)
    e = dict(summarize(rows), sv=CHECK, kind=t["kind"])
    if out:
        e["left_out"] = dict(sorted(out.items()))
    return e


def checked(e):
    """True when an entry's sales were read by this file (and by the current rules)."""
    return bool(e) and (e.get("sv") or 0) >= CHECK

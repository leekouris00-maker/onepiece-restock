"""Offline gates for OneMate eBay AU notifications."""
import re
from decimal import Decimal
from urllib.parse import urlsplit

import art_match
import deal_finder
import top_pick

NM = re.compile(r"\b(?:nm|near[ -]?mint)\b", re.I)
RISK = re.compile(
    r"\b(?:sgc|tag\s*\d+|graded|grading|slabs?|signed|autograph|altered|damaged|lightly|excellent|"
    r"fair|heavy|poor|good|played|vg|edgewear|whitening|creases?|scratches?|dents?|"
    r"mint\s*10|non[- ]?nm|not|read|digital|packs?|lots?|bundles?|playsets?|choose|"
    r"\d+\s*(?:cards|copies|pcs)|x\s*\d+|\d+\s*x)\b", re.I)
EN = re.compile(r"\b(?:en|eng|english)\b", re.I)
JP = re.compile(r"\b(?:ja|jp|jpn|jap|japanese)\b|日本語", re.I)
OTHER = re.compile(r"\b(?:chinese|cn|korean|kr|french|fr|italian|german|spanish|thai)\b", re.I)


def cents(value):
    if not re.fullmatch(r"\d{1,7}(?:\.\d{1,2})?", str(value)):
        return None
    return int(Decimal(str(value)) * 100)


def delivered(item):
    p = item.get("price") or {}
    price = cents(p.get("value"))
    if not price or p.get("currency") != "AUD":
        return None
    costs = []
    for option in item.get("shippingOptions") or []:
        ship = option.get("shippingCost") or {}
        if option.get("shippingCostType") not in (None, "FIXED"):
            continue
        cost = cents(ship.get("value"))
        if cost is not None and ship.get("currency") == "AUD":
            costs.append(cost)
    return price + min(costs) if costs else None


def silent(title):
    """The title names no language at all: eBay's own Language field has to say (deal_alerts.stated_language)."""
    return not (EN.search(title) or JP.search(title) or OTHER.search(title))


def eligible(it, num, lang, stated=False):
    """Why a listing can't be alerted on, or None. stated: eBay's Language field gave the language for a title that
    names none (the title check is then skipped; a title that does name one is always held to it)."""
    title = it.get("title") or ""
    if "FIXED_PRICE" not in (it.get("buyingOptions") or []) or "AUCTION" in it["buyingOptions"]:
        return "format"
    if (it.get("itemLocation") or {}).get("country") != "AU":
        return "location"
    if deal_finder.card_numbers(title) != {num}:
        return "number"
    if stated and silent(title):
        pass
    elif (bool(EN.search(title)), bool(JP.search(title))) != (lang == "en", lang == "jp") or OTHER.search(title):
        return "language"
    condition = str(it.get("condition") or "")
    if (top_pick.red_flag(title) or RISK.search(title) or RISK.search(condition)
            or top_pick.red_flag(condition) or condition.lower().strip() not in {"ungraded", "new", "near mint or better"}):
        return "condition"
    if not re.fullmatch(r"v1\|\d{9,15}\|0", str(it.get("itemId"))):
        return "item"
    image = urlsplit((it.get("image") or {}).get("imageUrl") or "")
    if image.scheme != "https" or not (image.hostname or "").endswith(".ebayimg.com"):
        return "image"
    return None


def exact(result, key):
    names = result.get("names") or {}
    return (key in names and result.get("compared") == len(names)
            and result.get("k") == key and art_match.shown(result) == [key])


def destination(it):
    item = it["itemId"].split("|")[1]
    for key in ("itemAffiliateWebUrl", "itemWebUrl"):
        link = it.get(key) or ""
        url = urlsplit(link)
        if (url.scheme == "https" and url.netloc in ("www.ebay.com.au", "www.ebay.com")
                and re.fullmatch(r"/itm/(?:[^/]+/)?" + item + "/?", url.path)):
            return link
    return "https://www.ebay.com.au/itm/" + item


def consistent(title, num, description):
    """Explicit version clues may veto a photo. Missing clues cannot prove a printing."""
    tags = top_pick.version_of(title, num)
    expected = top_pick.version_of(description, num)
    if not tags.issubset(expected):
        return False
    codes = re.compile(r"\b(OP|EB|PRB|ST)[ -]?(\d{2})\b", re.I)
    extra = set(codes.findall(deal_finder.NUM_RE.sub(" ", title.upper())))
    return extra.issubset(set(codes.findall(description.upper())))

"""Listing fields and photo check for eBay SOLD sales (16 Dec 2026).

Lee: "Build 1 and 2" (1 = match the sale's photo to our own card pictures, 2 = read the listing's own fields before the
title). Until now a sold sale counted for a card only when its TITLE had the same version words (ebay_comps.sale_why).
Titles are often wrong or silent: "Alt Art" on a plain SEC, no version words on a real alt art, no language on a Japanese
copy. 82% of the eBay deals had no exact-card sales to compare with.

Fields (what the sale itself says, beyond the title's version words)
  - CompsAPI's `card` object on every sale (asked for with cards=1): language (en/ja/zh/ko/...), signed, and the
    lot / mystery / accessory / replica flags. CompsAPI works these out from the title with its own rules; they catch
    Chinese and Korean copies and signed cards, which our own hints didn't look for.
  - eBay's item specifics (Language, Graded, Autographed, Card Number), from eBay's own item lookup, for the newest kept
    sales of a card. eBay only returns an ended listing for a while, so this is best effort: a sale it can't see stays
    as it was. Needs EBAY_CLIENT_ID / EBAY_CLIENT_SECRET; without them it's skipped.

Photo (pick_photo's ORB matcher, as for the eBay deals)
  - The sale's main photo is compared with the official picture of every version of its number.
  - A sale the title put on this card, whose photo is clearly ANOTHER version's artwork -> left out.
  - A sale the title or the price rule left out, whose photo is clearly THIS card's artwork -> counted, but only when no
    other version shares that artwork (SP gold / silver, reprints and stamped copies look the same in a photo: for
    those the title still decides).
  - No clear answer (sleeve glare, card back, picture didn't load) -> nothing changes.

Results are kept in ebay_sold_checks.json by eBay item number (a sold listing never changes), so each photo is
downloaded once however many versions of the number are looked up, and a refresh only checks the new sales.
Never raises: any failure leaves the sale as the title check had it.
"""
import datetime as dt
import json
import os
import re
import time
import urllib.parse
import urllib.request

import pick_photo

FILE = "ebay_sold_checks.json"
KEEP_DAYS = 120            # sales are searched 90 days back
# photo checking stops after this long in one run. SOLD_PHOTO_SECONDS (a repository variable) overrides it: the first
# runs after 20 Dec 2026 have about 190 held cards to prove sale by sale (printing_identity.py), 14 photos each
PHOTO_SECONDS = int(os.environ.get("SOLD_PHOTO_SECONDS") or 540)
PHOTO_PER_CARD = 14        # new photos downloaded per card looked up (saved results don't count)
SAME_ART = 60              # two official pictures matching each other this well are the same artwork
STRICT = 1.5               # "this card's artwork": its picture must beat every other artwork by this much
FIELDS_PER_RUN = 300       # eBay item lookups per run (the free key allows 5,000 a day, shared with the deals feed)
FIELDS_PER_CARD = 8
GONE_STOP = 25             # this many lookups in a row that eBay no longer has: stop asking this run
ERR_STOP = 5               # eBay errors (sign-in, daily limit, network) before giving up for the run
BAD_FLAGS = {"lot", "mystery", "accessory", "replica"}
ITEM_URL = "https://api.ebay.com/buy/browse/v1/item/"


def item_id(it):
    """The eBay item number of a CompsAPI sale."""
    i = str(it.get("item_id") or "").strip()
    if not i:
        m = re.search(r"/itm/(?:[^/?]*/)?(\d{9,})", str(it.get("url") or ""))
        i = m.group(1) if m else ""
    return i


def card_reason(it, t, graded=False):
    """Why CompsAPI's own reading of the sale rules it out for card t, or None."""
    card = it.get("card") or {}
    if not isinstance(card, dict):
        return None
    flags = {str(f).lower() for f in card.get("flags") or []} & BAD_FLAGS
    if flags:
        return "flag " + sorted(flags)[0]
    if not graded and card.get("is_autographed"):
        return "signed"
    lg = str(card.get("language") or "").strip().lower()
    if lg and lg != t.get("lang"):
        return "language " + lg
    cond = str(card.get("condition") or it.get("condition") or "").strip().lower()
    if not graded and cond in ("dmg", "hp"):
        return "condition " + cond
    return None


def aspects_reason(aspects, t, graded=False, numbers=None):
    """Why eBay's item specifics rule the sale out for card t, or None. numbers(text) -> card numbers in it."""
    for a in aspects or []:
        name = str((a or {}).get("name") or "").strip().lower()
        val = str((a or {}).get("value") or "").strip().lower()
        if not name or not val:
            continue
        if name in ("language", "card language"):
            ja, en = "japan" in val, "english" in val
            field = None if ja and en else "ja" if ja else "en" if en else "other"
            if field and field != t.get("lang"):
                return "language " + val[:20]
        elif name == "graded" and val.startswith("yes") and not graded:
            return "graded"
        elif name in ("autographed", "signed") and val.startswith("yes") and not graded:
            return "signed"
        elif name == "card number" and numbers:
            nums = numbers(val)
            if nums and t.get("num") not in nums:
                return "number " + val[:20]
    return None


def _feats(img, cv2):
    kp, des = cv2.ORB_create(nfeatures=2500).detectAndCompute(img, None)
    if des is None or len(kp) < 8:
        return None
    return [k.pt for k in kp], des


def _inliers(fa, fb, cv2, np):
    """pick_photo.inliers on features worked out once per picture."""
    if fa is None or fb is None:
        return 0
    pairs = cv2.BFMatcher(cv2.NORM_HAMMING).knnMatch(fa[1], fb[1], k=2)
    good = [p[0] for p in pairs if len(p) == 2 and p[0].distance < 0.75 * p[1].distance]
    if len(good) < 8:
        return 0
    src = np.float32([fa[0][m.queryIdx] for m in good]).reshape(-1, 1, 2)
    dst = np.float32([fb[0][m.trainIdx] for m in good]).reshape(-1, 1, 2)
    _h, mask = cv2.findHomography(src, dst, cv2.RANSAC, 6.0)
    return int(mask.sum()) if mask is not None else 0


def judge(scores, key, group):
    """'match' | 'other' | 'unsure' for card `key` from {version key: inliers}. group = the versions that share its
    artwork (itself included)."""
    if not scores or key not in scores:
        return "unsure"                   # this card's own picture wasn't compared: can't say it's another
    mine = max(scores.get(k, 0) for k in group)
    other = max([v for k, v in scores.items() if k not in group] or [0])
    if other >= pick_photo.MATCH and other >= pick_photo.CLEAR * max(mine, 1):
        return "other"
    if mine >= pick_photo.MATCH and mine >= STRICT * other:
        return "match"
    return "unsure"


class Checker:
    """One per run. cat / jpc as ebay_comps has them. fetch(url) -> bytes and ebay(item id) -> item dict | None can be
    passed in (tests)."""

    def __init__(self, cat, jpc, saved=None, now=None, fetch=None, ebay=None, log=print, seconds=PHOTO_SECONDS,
                 numbers=None):
        self.cat, self.jpc, self.log = cat, jpc, log
        self.fetch = fetch or pick_photo._get
        self.ebay = ebay
        self.numbers = numbers
        self.now = now or time.time()
        self.day = dt.datetime.fromtimestamp(self.now, dt.timezone.utc).date().isoformat()
        saved = saved or {}
        self.photos = dict(saved.get("photos") or {})     # item id -> [day, {version key: inliers}]
        self.fields = dict(saved.get("fields") or {})     # item id -> [day, reason | "" (fine) | "gone"]
        self.seconds, self.t0 = seconds, time.time()
        self.arts = {}                                    # (lang, num) -> (feats {key: f}, groups {key: frozenset})
        self.n = {"photos": 0, "fields": 0, "gone": 0, "gone_run": 0, "err": 0}
        try:
            import cv2
            import numpy as np
            self.cv2, self.np = cv2, np
        except ImportError:
            self.cv2 = self.np = None

    # ---- photos
    def time_left(self):
        return time.time() - self.t0 < self.seconds

    def art(self, t):
        """Official pictures of every version of t's number: (features by key, same-artwork group by key)."""
        k = (t.get("lang"), t.get("num"))
        if k in self.arts:
            return self.arts[k]
        cv2, np = self.cv2, self.np
        versions, _ = pick_photo.version_images(self.cat, self.jpc, {"num": t.get("num"), "lang": t.get("lang")})
        feats = {}
        for key, (url, _name) in versions.items():
            try:
                img = pick_photo._decode(self.fetch(url), cv2, np, size=700)
                f = _feats(img, cv2) if img is not None else None
            except Exception as e:  # noqa: BLE001
                self.log(f"  picture {key}: {type(e).__name__}")
                f = None
            if f is not None:
                feats[key] = f
        keys = sorted(feats)
        same = {a: {a} for a in keys}
        for i, a in enumerate(keys):
            for b in keys[i + 1:]:
                if _inliers(feats[a], feats[b], cv2, np) >= SAME_ART:
                    same[a].add(b)
                    same[b].add(a)
        for a in keys:                                     # A~B and B~C: one group
            for b in list(same[a]):
                same[a] |= same[b]
        self.arts[k] = (feats, {a: frozenset(s) for a, s in same.items()})
        return self.arts[k]

    def worth_checking(self, t, key):
        """Photos only help when this number has another artwork to confuse it with."""
        if not self.cv2 or not key or not t.get("others"):
            return False
        if (t.get("lang"), t.get("num")) not in self.arts and not self.time_left():
            return False                  # out of time: the official pictures aren't downloaded either
        feats, groups = self.art(t)
        return key in feats and len(set(groups.values())) > 1

    def scores(self, it, t, may_fetch=True):
        """{version key: inliers} for the sale's main photo: saved, or worked out now. None = not checked."""
        iid = item_id(it)
        if iid and iid in self.photos:
            return self.photos[iid][1]
        url = it.get("image")
        if isinstance(url, dict):
            url = url.get("imageUrl") or url.get("url")
        if not (may_fetch and iid and url and self.cv2 and self.time_left()):
            return None
        feats, _groups = self.art(t)
        try:
            img = pick_photo._decode(self.fetch(re.sub(r"s-l\d+", "s-l800", str(url))), self.cv2, self.np)
            f = _feats(img, self.cv2) if img is not None else None
        except Exception as e:  # noqa: BLE001
            self.log(f"  photo {iid}: {type(e).__name__}")
            return None
        s = {k: _inliers(ref, f, self.cv2, self.np) for k, ref in feats.items()} if f is not None else {}
        self.photos[iid] = [self.day, {k: v for k, v in s.items() if v >= 8} if s else {}]
        self.n["photos"] += 1
        return self.photos[iid][1]

    def verdict(self, it, t, key, may_fetch=True):
        """('match' | 'other' | 'unsure' | None (not checked), is this card's artwork its own?)"""
        s = self.scores(it, t, may_fetch)
        if s is None:
            return None, False
        feats, groups = self.art(t)
        if key not in feats:
            return "unsure", False
        full = {k: s.get(k, 0) for k in feats}             # scores under 8 aren't saved: they count as 0
        return judge(full, key, groups[key]), groups[key] == frozenset([key])

    # ---- eBay's item specifics
    def field_reason(self, it, t, graded=False, lookup=True):
        """eBay's own fields for this sale: a reason it's out, "" (fine / can't tell), or None (not looked up).
        lookup=False: only a saved answer."""
        iid = item_id(it)
        if not iid:
            return None
        if iid in self.fields:
            r = self.fields[iid][1]
            return "" if r == "gone" else r
        if (not lookup or not self.ebay or self.n["fields"] >= FIELDS_PER_RUN or self.n["gone_run"] >= GONE_STOP
                or self.n["err"] >= ERR_STOP):
            return None
        self.n["fields"] += 1
        try:
            full = self.ebay(iid)
        except Exception as e:  # noqa: BLE001
            self.n["err"] += 1
            self.log(f"  eBay item {iid}: {type(e).__name__}: {str(e)[:80]}")
            return None
        if not full or full.get("_gone"):
            self.n["gone"] += 1
            self.n["gone_run"] += 1
            self.fields[iid] = [self.day, "gone"]
            return ""
        self.n["gone_run"] = 0
        r = aspects_reason(full.get("localizedAspects"), t, graded, self.numbers) or ""
        self.fields[iid] = [self.day, r]
        return r

    # ---- saving
    def dump(self):
        cut = (dt.date.fromisoformat(self.day) - dt.timedelta(days=KEEP_DAYS)).isoformat()
        return {"photos": {k: v for k, v in self.photos.items() if v[0] >= cut},
                "fields": {k: v for k, v in self.fields.items() if v[0] >= cut}}

    def summary(self):
        n = self.n
        gone = f" ({n['gone']} no longer on eBay)" if n["gone"] else ""
        return f"{n['photos']} sale photos compared, {n['fields']} eBay listings read{gone}"


def ebay_lookup(cid, secret, now=None):
    """ebay(item id) -> eBay's item (with localizedAspects), {"_gone": True} when eBay no longer has it."""
    import ebay_watch as ew

    def get(iid):
        req = urllib.request.Request(ITEM_URL + urllib.parse.quote(f"v1|{iid}|0", safe="|"), headers={
            "Authorization": f"Bearer {ew._get_token(cid, secret, now or time.time())}",
            "X-EBAY-C-MARKETPLACE-ID": "EBAY_US", "Accept": "application/json"})
        try:
            return ew._call(req)
        except ew.EbayError as e:
            if re.search(r"HTTP 4(00|04|09)", str(e)):
                return {"_gone": True}   # ended and removed, or a listing with options (needs a variation id)
            raise                        # sign-in, daily limit, network: not an answer about this sale
    return get


def load(path=FILE):
    try:
        return json.load(open(path, encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def save(checker, path=FILE):
    with open(path, "w", encoding="utf-8") as f:
        json.dump(checker.dump(), f, separators=(",", ":"))
    return os.path.getsize(path)

"""Shop catalogues (2 Jan 2027): reading a shop's list of singles without fooling ourselves.

What went wrong before:
  * A list that came back half read still stamped the shop as "read now", so prices from days ago looked fresh.
  * On 10 Nov 2026 Good Games' old address started answering with an empty list. That was taken as a complete read:
    all 1,256 singles were marked "no longer listed" in one go, and the next ten empty reads as fresh ones.
  * A copy labelled "NM" wasn't recognised as near mint, so the cheapest (often damaged) copy could be quoted instead.

So every read gets a verdict:
  complete   every page read, and about as many products as last time
  partial    a page failed or the list was longer than we read: what was seen is noted, nothing is taken as gone and
             the shop is not stamped as read
  suspect    every page read but under half of last time's products: treated as partial until three reads over a day agree
  empty      no products at all: nothing is changed (the address has probably moved)
  failed     the first page couldn't be read, or the prices weren't in Australian dollars
"""
import gzip
import hashlib
import json
import os
import re
import time

COMPLETE, PARTIAL, SUSPECT, EMPTY, FAILED = "complete", "partial", "suspect", "empty", "failed"
SUSPECT_SHARE, SUSPECT_MIN = 0.5, 50        # under half of last time's products (when there were at least 50)
SUSPECT_TIMES, SUSPECT_SPAN = 3, 24 * 3600

# ---------------------------------------------------------------- conditions
_COND = [
    ("Damaged", r"damaged|dmg|poor|\bdm\b"),
    ("HP", r"heav(?:y|ily)[\s-]*play(?:ed)?|\bhp\b"),
    ("MP", r"moderate(?:ly)?[\s-]*play(?:ed)?|\bmp\b"),
    ("LP", r"light(?:ly)?[\s-]*play(?:ed)?|slight(?:ly)?[\s-]*play(?:ed)?|\blp\b|\bexcellent\b"),
    ("NM", r"near[\s-]*mint|\bnm(?:[\s/-]*m(?:t|int)?)?\b|\bm[\s/-]*nm\b|\bmint\b"),
]
_COND = [(k, re.compile(p, re.I)) for k, p in _COND]
GRADED_RE = re.compile(r"\b(?:psa|bgs|cgc|beckett|tag|ars|ace)\s*(?:black label\s*)?\d{1,2}(?:\.5)?\b|\bgraded\b|\bslab(?:bed)?\b", re.I)
JP_RE = re.compile(r"\b(?:japanese|japan|jpn|jp)\b|[぀-ヿ]", re.I)
OTHER_LANG_RE = re.compile(r"\b(?:chinese|korean|simplified|traditional|thai|french|italian|german|spanish)\b", re.I)


def condition(label):
    """"NM", "LP", "MP", "HP", "Damaged", or "" when the label isn't a condition ("Default Title", "Foil"). Reads the
    short forms shops use ("NM", "NM/M", "NM-Mint", "M/NM") as well as the words. The worst one named wins: "NM-LP"
    is not sold as near mint."""
    t = str(label or "")
    return next((k for k, rx in _COND if rx.search(t)), "")


def language(title, label=""):
    """"ja", "other" or "en" for a shop listing: the shops' own titles say so when a card isn't English."""
    t = f"{title or ''} {label or ''}"
    return "other" if OTHER_LANG_RE.search(t) else "ja" if JP_RE.search(t) else "en"


def graded(title, label=""):
    return bool(GRADED_RE.search(f"{title or ''} {label or ''}"))


# ---------------------------------------------------------------- the verdict
def verdict(sh, n, finished, now):
    """(status, reason) for a read of n products. sh is the shop's entry in the record: "full_n" is how many the last
    complete read had, "low" remembers reads that came back short."""
    if not finished:
        return PARTIAL, "a page failed or the list was longer than we read"
    if n == 0:
        return EMPTY, "the list answered with no products at all: the address may have moved"
    last = int(sh.get("full_n") or 0)
    if last >= SUSPECT_MIN and n < SUSPECT_SHARE * last:
        low = sh.get("low") or {"first": now, "times": 0}
        low = {"first": low["first"], "times": int(low["times"]) + 1, "n": n}
        sh["low"] = low
        if low["times"] < SUSPECT_TIMES or now - low["first"] < SUSPECT_SPAN:
            return SUSPECT, f"{n} products, {last} last time"
    return COMPLETE, ""


def next_gap(sh, base=6 * 3600, slow=12 * 3600, fast=3 * 3600):
    """Seconds until this shop's whole list is worth reading again, from how much the last complete read changed: a
    list that barely moves is read half as often, a busy one twice as often."""
    share = sh.get("moved")
    if share is None:
        return base
    return slow if share < 0.01 else fast if share > 0.10 else base


# ---------------------------------------------------------------- not downloading what hasn't changed
class PageCache:
    """The last copy of each catalogue page on disk, with the shop's ETag / Last-Modified, so the next read can ask
    "has it changed?" and a page that hasn't costs the shop almost nothing. Kept across restarts. Not committed."""

    def __init__(self, folder, keep_days=14):
        self.folder, self.keep = folder, keep_days * 86400

    def _path(self, url):
        return os.path.join(self.folder, hashlib.sha256(url.encode()).hexdigest()[:32] + ".json.gz")

    def get(self, url):
        """({"etag", "last-modified"}, body) or None."""
        try:
            p = self._path(url)
            if time.time() - os.path.getmtime(p) > self.keep:
                return None
            with gzip.open(p, "rb") as f:
                head, body = f.read().split(b"\n", 1)
            head = json.loads(head)
            return (head["v"], body) if head.get("url") == url else None
        except (OSError, ValueError, KeyError, EOFError):
            return None

    def since(self, url, t):
        """The page's body if it was read at or after t, else None: a read that had to stop half way carries on from
        where it was instead of asking for the same pages again."""
        try:
            if not t or os.path.getmtime(self._path(url)) < t:
                return None
        except OSError:
            return None
        got = self.get(url)
        return got[1] if got else None

    def touch(self, url):
        """The shop said the page hasn't changed: it counts as read now."""
        try:
            os.utime(self._path(url))
        except OSError:
            pass

    def put(self, url, headers, body):
        v = {k: headers[k] for k in ("etag", "last-modified") if headers.get(k)}
        try:
            os.makedirs(self.folder, exist_ok=True)
            p = self._path(url)
            tmp = f"{p}.{os.getpid()}.tmp"
            with gzip.open(tmp, "wb") as f:
                f.write(json.dumps({"url": url, "v": v}).encode() + b"\n" + body)
            os.replace(tmp, p)
            return True
        except OSError:
            return False


def market(headers):
    """The currency or country a Shopify shop answered for, from its own cookies ("cart_currency=AUD",
    "localization=AU"). "" when it doesn't say. Some shops show overseas visitors converted prices, and a US dollar
    price must never be saved as an Australian one."""
    c = str((headers or {}).get("set-cookie") or "")
    m = re.search(r"\bcart_currency=([A-Z]{3})\b", c)
    if m:
        return m.group(1)
    m = re.search(r"\blocalization=([A-Z]{2})\b", c)
    return {"AU": "AUD"}.get(m.group(1), "not AUD (" + m.group(1) + ")") if m else ""

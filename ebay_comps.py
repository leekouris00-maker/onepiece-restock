"""
eBay sold prices (comps) for the cards Lee tracks on the OneMate app, from CompsAPI
(compsapi.com, free tier: 100 searches a month).

    COMPSAPI_KEY=... python ebay_comps.py [--max N] [--dry-run]

- Tracked cards: ebay_comps_watch.json, a list of {"id", "q", "lang", "graded"} written from the
  page's "Track eBay sold" button (the daily Claude task copies it here).
- Results: ebay_comps.json, {"updated", "usage", "items": {id: {...}}}.
- Each run refreshes at most --max cards (default 3): never-fetched ones first, then the stalest,
  and only those older than REFRESH_DAYS. It checks the month's remaining quota first (that call is
  free) and keeps RESERVE searches spare. Prices from CompsAPI are USD.
- Japanese cards (jp_catalog.json, keys "j:<Bandai id>") are searched with Japanese listings only.
  Order: tracked cards, then owned cards (weekly), then every other Japanese card worth about A$20+
  (every JP_VALUABLE_DAYS), then the rest (every JP_CHEAP_DAYS). The sweep of other cards only runs
  on a paid plan (more than 150 searches left); set the repo variable COMPS_PER_RUN to use it.
- 9 Dec 2026: bulk left out (owned cards under OWNED_MIN, Japanese sweep under JP_BULK; tracked and graded always
  count); tracked and owned cards refresh every REFRESH_DAYS (3).
- 13 Dec 2026: Japanese versions. A Japanese card matched to an English printing is searched and checked with that
  printing's version words (manga, SP gold/silver, super alt art...), so the Manga Shanks no longer takes the plain
  parallel's sales. Those entries are marked "v": JP_VERSION_CHECK; older Japanese parallel entries are looked up again
  (the app ignores them). Valuable Japanese cards go before the English sweep (tier JP_TIER): English cards already have
  TCGplayer's price, Japanese ones have nothing else.
- 8 Dec 2026 (Starter plan, 5,000 a month, COMPS_PER_RUN 160): owned cards up to AUTO_MAX (600, most valuable first),
  and an English sweep: every English card and sealed product worth EN_SWEEP_MIN (US$20) or more, every EN_SWEEP_DAYS,
  so most cards people look at show a "Last sold". Sweeps keep SWEEP_SALES sales each.
- 16 Dec 2026: listing fields and photos (sold_photo.py). Each sale's own fields (language, signed, lot flags from
  CompsAPI's card object; eBay's item specifics for the newest ones) and its photo, compared with our card pictures,
  can overrule the title: an "Alt Art" title with the plain card in the photo is left out, and an alt art sold with no
  version words is counted. Results are saved by eBay item number in ebay_sold_checks.json. Entries gain
  "pc": [photo matched, photo out, photo in, fields out] and matched sales "ph": 1. SOLD_CHECKS=off: titles only.
- 1 Jan 2027, English first (Lee: "with the lookups we should prioritise English cards"). The English sweep now goes
  before the valuable Japanese cards (EN_TIER 1.5, JP_TIER 2: the 13 Dec order the other way round) and reaches
  English cards worth EN_SWEEP_MIN US$10+ (was 20). A sweep card is looked up again by what its last lookup found
  (sweep_refresh): an English card with SELLING or more sales every EN_SELLING_DAYS, so "selling for now" stays
  current; a card whose lookup kept no sale waits NONE_DAYS (English 56, Japanese 84) instead of 28, because in
  December 1,070 of the 1,830 Japanese cards looked up kept none and were due again four weeks later.
- 1 Jan 2027: hand-added cards with a number (extra_cards.json "num": the English P-163 Mihawk) get their own title
  check (extra_sale_why: number, "must" words, language), and one the official lists have caught up with
  (market_catalog.retire) is no longer looked up.
"""
import argparse
import datetime as dt
import json
import math
import statistics
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

API = "https://api.compsapi.com/v1"
UA = "onepiece-market/1.0 (personal price tracker)"
REFRESH_DAYS = 3          # tracked and owned cards (9 Dec 2026: was 7; the Starter plan has room once bulk is left out)
OWNED_MIN = 3.3           # US$ (about A$5): owned cards worth less aren't looked up (bulk: TCGplayer's daily price is enough)
JP_BULK = 2.0             # US$ (about A$3): Japanese cards whose English guide is under this aren't swept
RESERVE = 5
# 12 Dec 2026: the COMPS_PER_RUN variable was never set, so every run used the free plan's 3 lookups and the sweep
# never ran (49 of 5,000 used this month). "auto" (the default) spreads what's left over the rest of the month, keeping
# PICK_RESERVE a day for the top pick's live sold checks (ebay_value.py), up to AUTO_DAILY_MAX a run.
PICK_RESERVE = 60
AUTO_DAILY_MAX = 250        # 13 Dec 2026: was 160, which left ~600 of the month unused
JP_VALUABLE = 13          # US$ (about A$20): Japanese cards whose English guide price is this or more
JP_VALUABLE_DAYS = 28      # 9 Dec 2026: was 18; with the English sweep both run on a 4-week cycle
JP_CHEAP_DAYS = 90
JP_TIER = 2               # valuable Japanese sweep cards: after the English sweep (1 Jan 2027; was 1.5, before it)
EN_TIER = 1.5             # the English sweep (cards, sealed, unpriced prize cards): after owned cards, before Japanese
EN_SELLING_DAYS = 21      # an English sweep card with SELLING+ sales at its last lookup: looked up again this soon
SELLING = 3
NONE_DAYS = {"en": 56, "ja": 84}   # a sweep card whose last lookup kept no sale waits this long
JP_VERSION_CHECK = 3      # entries["v"] for Japanese lookups made with the English printing's version words
JP_WORDS_CHECK = 4        # ...and for a card whose words changed with the shared reading of 20 Dec 2026 (see targets())
SWEEP_SALES = 5           # sales kept for sweep lookups (keeps ebay_comps.json small enough for phones)
WATCH, OUT = "ebay_comps_watch.json", "ebay_comps.json"
SOLD_DIR = "ebay_sold"      # sweep cards' sales, one small file per set (the app loads a card's set when its page opens)
# what a Japanese sweep card keeps in ebay_comps.json (its price). 20 Dec 2026: + the printing-identity fields (xp/pv:
# every sale photo-proven for a card with a twin printing; held/n/found: on hold and why; raw: sales the search found)
COMPACT = ("median", "count", "newest", "none", "at", "q", "v", "xp", "pv", "held", "n", "found", "raw")


def call(path, key, **params):
    url = f"{API}/{path}" + ("?" + urllib.parse.urlencode(params) if params else "")
    req = urllib.request.Request(url, headers={"X-API-Key": key, "User-Agent": UA, "Accept": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        try:
            body = json.loads(e.read().decode("utf-8"))
        except Exception:  # noqa: BLE001
            body = {}
        return {"ok": False, "error": body.get("error") or f"HTTP {e.code}"}


def remaining(usage):
    """Searches left this month, from /v1/usage (field names guessed defensively)."""
    q, u = usage.get("monthly_quota"), usage.get("monthly_used")      # what /v1/usage actually returns (Dec 2026)
    if isinstance(q, (int, float)) and isinstance(u, (int, float)):
        return int(q - u)
    for k in ("requests_remaining", "remaining", "requests_left"):
        if isinstance(usage.get(k), (int, float)):
            return int(usage[k])
    for k in ("requests", "quota", "usage"):
        v = usage.get(k)
        if isinstance(v, dict):
            for a, b in (("remaining", None), ("left", None)):
                if isinstance(v.get(a), (int, float)):
                    return int(v[a])
            lim, used = v.get("limit"), v.get("used")
            if isinstance(lim, (int, float)) and isinstance(used, (int, float)):
                return int(lim - used)
    return None


def load(path, default):
    try:
        return json.load(open(path, encoding="utf-8-sig"))
    except (FileNotFoundError, json.JSONDecodeError):
        return default


def slim(resp):
    st = resp.get("stats") or {}
    sales = []
    for it in (resp.get("items") or [])[:10]:
        card = it.get("card") or {}
        sales.append({"title": (it.get("title") or "")[:140], "url": it.get("url") or "", "price": it.get("price"),
                      "sold": (it.get("last_sold") or "")[:10], "offer": bool(it.get("best_offer")),
                      "grade": " ".join(str(x) for x in (card.get("grader"), card.get("grade")) if x) if card.get("graded") else "Raw"})
    return {"count": st.get("count", resp.get("count", 0)), "median": st.get("median"), "p25": st.get("p25"),
            "p75": st.get("p75"), "min": st.get("min"), "max": st.get("max"), "newest": (st.get("newest_sale") or "")[:10],
            "sales": sales, "none": bool(resp.get("no_results"))}


def supabase_watch():
    """Tracked cards from the iPhone app's database (Supabase), if SUPABASE_URL and SUPABASE_SERVICE_KEY are set."""
    url, key = os.environ.get("SUPABASE_URL", "").rstrip("/"), os.environ.get("SUPABASE_SERVICE_KEY", "").strip()
    if not (url and key):
        return []
    req = urllib.request.Request(f"{url}/rest/v1/watch?select=card,q,lang,graded,updated_at,user_id",
                                 headers={"apikey": key, "Authorization": f"Bearer {key}", "User-Agent": UA, "Accept": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            rows = json.loads(r.read().decode("utf-8"))
    except Exception as e:  # noqa: BLE001
        print(f"  ! couldn't read tracked cards from the app's database: {e}")
        return []
    pro = pro_members(url, key)
    return [{"id": x["card"], "q": x["q"], "lang": x.get("lang"), "graded": x.get("graded"), "asked": x.get("updated_at"),
             "pro": x.get("user_id") in pro} for x in rows if x.get("card") and x.get("q")]


def pro_members(url, key):
    """While Pro is switched on in the app: the people with Pro (members + owners), whose tracked cards go first."""
    def get(path):
        req = urllib.request.Request(f"{url}/rest/v1/{path}", headers={"apikey": key, "Authorization": f"Bearer {key}", "User-Agent": UA, "Accept": "application/json"})
        with urllib.request.urlopen(req, timeout=30) as r:
            return json.loads(r.read().decode("utf-8"))
    try:
        s = get("app_settings?select=value&key=eq.pro_live")
        if not (s and s[0].get("value") is True):
            return set()
        now = urllib.parse.quote(dt.datetime.now(dt.timezone.utc).isoformat())
        return {r["user_id"] for r in get(f"members?select=user_id&until=gt.{now}")} | {r["user_id"] for r in get("owners?select=user_id")}
    except Exception:  # noqa: BLE001  (Pro not set up: nobody goes first)
        return set()


AUTO_MAX = 600       # owned cards looked up automatically (most valuable first; a small plan's budget simply reaches fewer)
EN_SWEEP_MIN = 10    # US$: English cards and sealed worth this or more get a regular lookup on a paid plan (1 Jan 2027: was 20)
EN_SWEEP_DAYS = 28


def supabase_owned():
    """Cards people own in the app (TCGplayer cards only), so their eBay sold prices are looked up without
    anyone pressing Track. Needs the same SUPABASE_URL / SUPABASE_SERVICE_KEY secrets."""
    url, key = os.environ.get("SUPABASE_URL", "").rstrip("/"), os.environ.get("SUPABASE_SERVICE_KEY", "").strip()
    if not (url and key):
        return []
    req = urllib.request.Request(f"{url}/rest/v1/owned?select=card,lang,qty,cond&status=eq.owned&or=(card.like.t%3A*,card.like.j%3A*)",
                                 headers={"apikey": key, "Authorization": f"Bearer {key}", "User-Agent": UA, "Accept": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return json.loads(r.read().decode("utf-8"))
    except Exception as e:  # noqa: BLE001
        print(f"  ! couldn't read owned cards from the app's database: {e}")
        return []


class JpCards(dict):
    """jp_cards()' result. .src: each card's source column ("Flagship Battle Oct 2025 Top 8 prize"), which names the
    printing as much as the version column does (20 Dec 2026, read by targets())."""
    src = {}


def jp_cards(jp, catalog):
    """Japanese cards -> {"j:<id>": (number, English name, version, guide price US$ or None, matched English printing's
    catalogue name or "")}."""
    en = {str(c[0]): (c[6], c[3]) for c in (catalog.get("cards") or [])}
    out = JpCards()
    out.src = {}
    for r in jp.get("cards") or []:
        cid, _g, num, name, _r, _jn, enid, _eg, ver, src = (list(r) + [None] * 10)[:10]
        m, ename = en.get(str(enid), (None, "")) if enid else (None, "")
        out["j:" + str(cid)] = (num or "", name or "", ver or "", m, ename or "")
        if src:
            out.src["j:" + str(cid)] = str(src)
    return out


def jp_words(ename):
    """Search words for a Japanese card's version, from its English printing's name: 'manga', 'sp gold', 'super', or
    'parallel'. "" when the English printing is the plain card (or there is none)."""
    tags = _norm_tags(_tp().df.tags_of(_vers(ename))) if ename else frozenset()
    low = _vers(ename).lower()           # the brackets only ("Silvers Rayleigh (SP)" isn't a silver SP)
    if "manga" in tags:
        return "manga"
    if "sp" in tags:
        return "sp" + (" gold" if "gold" in low else " silver" if "silver" in low else "")
    if "saa" in tags:
        return "super"
    return "parallel" if "aa" in tags else ""


def jp_query(num, name, ver, ename=""):
    words = jp_words(ename) or ("parallel" if str(ver).startswith("Parallel") else "")
    q = re.sub(r"[\[\]()!]", " ", f"one piece {num} {name} japanese" + (f" {words}" if words else ""))
    return re.sub(r"\s+", " ", q).strip()


def jp_sweep(jpc, skip):
    """Every Japanese card nobody owns or tracks, valuable ones refreshed more often. Lowest priority."""
    out = []
    for k, (num, name, ver, m, ename) in jpc.items():
        if k in skip or not num:
            continue
        rich = (m or 0) >= JP_VALUABLE or (m is None and ver)      # parallels with no English guide: likely worth a look
        if not rich and (m or 0) < JP_BULK:                         # bulk (or no guide and no special version): skip
            continue
        out.append({"id": k, "q": jp_query(num, name, ver, ename), "lang": "ja", "graded": False, "auto": True, "sweep": True,
                    "refresh": JP_VALUABLE_DAYS if rich else JP_CHEAP_DAYS, "tier": JP_TIER if rich else 3, "value": m or 0})
    return out


GRADE_RE = re.compile(r"^\s*(PSA|BGS|BECKETT|CGC|TAG|SGC)\s*(\d+(?:\.5)?)\b", re.I)


def grade_of(cond):
    """'PSA 10' / 'BGS 9.5' / 'Beckett 9' -> 'PSA 10' / 'BGS 9.5' / 'BGS 9'; raw, sealed or 'Other graded' -> None."""
    m = GRADE_RE.match(cond or "")
    if not m:
        return None
    by = m.group(1).upper()
    return f"{'BGS' if by == 'BECKETT' else by} {m.group(2)}"


def graded_watch(owned, catalog, skip, jpc=None):
    """Graded copies people own (PSA 10, BGS 9.5…): their own eBay lookup, key '<card>|<grade>', graded sales only."""
    jpc = jpc or {}
    cards = {"t:" + str(c[0]): c for c in (catalog.get("cards") or [])}
    by = {}
    for o in owned:
        g, k = grade_of(o.get("cond")), o.get("card")
        if not g or not k:
            continue
        e = by.setdefault(f"{k}|{g}", {"k": k, "g": g, "qty": 0, "langs": set()})
        e["qty"] += int(o.get("qty") or 1)
        e["langs"].add((o.get("lang") or "EN").upper())
    out = []
    for wid, e in by.items():
        if wid in skip:
            continue
        k, g = e["k"], e["g"]
        if k.startswith("j:"):
            if k not in jpc:
                continue
            num, name, ver, m, ename = jpc[k]
            q, lang = f"{jp_query(num, name, ver, ename)} {g}", "ja"
        else:
            c = cards.get(k)
            if not c or c[5] == "sealed":
                continue
            num, name, m = c[2], re.sub(r"\s*\((?:\d{3})\)", "", c[3]), c[6]
            q = re.sub(r"[\[\]()!]", " ", f"one piece {num} {name} {g}" if num else f"one piece {name} {g}")
            lang = "ja" if e["langs"] == {"JP"} else None
        # graded copies are usually worth several times the raw price: rank them that way among owned cards
        out.append({"id": wid, "q": re.sub(r"\s+", " ", q).strip(), "lang": lang, "graded": True, "grade": g, "auto": True,
                    "value": max(m or 0, 5) * 3 * e["qty"]})
    return out


GRADE_EV_CARDS = int(os.environ.get("GRADE_EV_CARDS", "40") or 0)   # 12 Dec 2026: most valuable cards with PSA 9/10 prices
GRADE_EV_MIN_AUD = 40.0
GRADE_EV_DAYS = 30                    # looked up again after this many days


def grading_watch(catalog, skip):
    """PSA 10 and PSA 9 lookups for the most valuable English cards, for Pro's grading calculator (card_signals.py).
    Same keys as owned slabs ('<card>|PSA 10'), so a card someone owns graded isn't looked up twice."""
    fx = float((catalog.get("meta") or {}).get("fx") or 1.5)
    rows = [c for c in catalog.get("cards") or [] if c[5] == "card" and c[2] and c[6] and c[6] * fx >= GRADE_EV_MIN_AUD]
    rows.sort(key=lambda c: -c[6])
    out = []
    for c in rows[:GRADE_EV_CARDS]:
        name = re.sub(r"\s*\((?:\d{3})\)", "", c[3])
        for g in ("PSA 10", "PSA 9"):
            wid = f"t:{c[0]}|{g}"
            if wid in skip:
                continue
            q = re.sub(r"[\[\]()!]", " ", f"one piece {c[2]} {name} {g}")
            out.append({"id": wid, "q": re.sub(r"\s+", " ", q).strip(), "lang": None, "graded": True, "grade": g, "ev": True,
                        "tier": 2, "refresh": GRADE_EV_DAYS, "value": c[6]})
    return out


# ---- Exact printing only (12 Dec 2026) ----
# A search like "one piece EB03-024 Nefeltari Vivi" also finds the Alt Art and SP (same number), and /comps worked
# its count and median out over all of them, so the plain Vivi showed Alt Art sales. Cards with a number are now
# looked up with /sold (one request, up to 200 sales with titles) and a sale only counts when its title has the
# card's number and exactly the card's version words (alt art, SP, manga, gold/silver, reprint, pre-release…), and,
# for raw copies, its price isn't nearer another printing of the same number than this one. Stats are worked out
# from the sales that count. Entries made before this ("v" missing) are cleaned and looked up again first.
VERSION_CHECK = 2          # entries["v"]: 2 = looked up with the version check; 1 = old entry cleaned, re-look-up due
# 20 Dec 2026 (market_intel.py): when set, called with (card key, grade or None, every sale counted for the card) at
# each lookup, so the sales ledger keeps all of them and not only the newest ten saved for the app. None: nothing changes.
SALES_SINK = None
SOLD_SIZE = 200


def _tp():
    import top_pick as tp     # lazy: ebay_value.py imports this file and top_pick too
    return tp


def _pid():
    import printing_identity as pid
    return pid


def _norm_tags(tags):
    """Sellers add "alt art" to SPs, mangas and super alt arts: those imply it."""
    tags = set(tags)
    if tags & _tp().df.IMPLY_AA:
        tags.discard("aa")
    return frozenset(tags)


def _vers(name):
    """'Monkey.D.Luffy (Alternate Art) (Manga)' -> 'Alternate Art Manga' (number-only brackets dropped)."""
    return " ".join(v for v in re.findall(r"\(([^)]*)\)", name or "") if not re.fullmatch(r"\s*\d+\s*", v))


# ---------------------------------------------------------------- DON!! cards (19 Dec 2026)
# Lee: "how has this card showed up on the eb05 gold don" (a Trafalgar Law gold DON!! from PRB-01 at A$131 as the
# EB05 Gold DON!!'s last sale). A DON!! card has no card number, so it had no title check at all, and a set's own
# DON!! cards share one bare name: the search for EB05's was "one piece DON Card Gold", and every gold DON!! sold on
# eBay (PRB-01, PRB-02, EB03, slabs, a "Leader + 10 DON!! Set") counted as that card. Now each DON!! sale's title
# has to be a single raw DON!! card, gold or not as the card is, from the card's set (its code, or the set's own
# words where sellers use those), and of the right character where the set has several.
#
# 3 Jan 2027, after reading 192 titles this check had kept (18 cards): five kinds of sale still got in.
#   - Japanese copies that don't say so. "DON !! Card Gold Frame ... ONE PIECE CARD THE BEST" is the Japanese set's own
#     name (the English one is "Premium Booster -The Best-"). The ones seen sold for US$35-63, the English card for US$98-180.
#   - another DON!! with the same character on it: "Gold Big Mom Kaido Shanks" as PRB-01's gold Kaido. A gold DON!!'s title
#     has to name its set now, and may not name the set's other characters as well (a "pick one" listing, or a set of them).
#   - "Don Krieg": whole decks and 2005 cards, on the promo DON!! cards that are only called by a colour.
#   - decks, shoes and sets that come with a DON!! card.
#   - Chinese copies, as English.
# Prefer no sale to a doubtful one: a card left without sales shows its TCGplayer price.
DON_CHECK = 4             # entries["v"] for DON!! lookups made with this check
DON_RX = re.compile(r"don\s*!!|don\s*card|\bdon\b|ドン", re.I)
DON_CODE = re.compile(r"\b(OP|EB|ST|PRB)[\s-]?(\d{2})(?!\d)", re.I)
DON_JUNK = re.compile(r"\b(lot|lots|bundle|bulk|playset|set of|\d+\s?(?:x|pcs|cards)|x\s?\d+|pre-?order|choose|you pick|custom|"
                      r"orica|fan\s?art|sticker|sleeves?|playmat|damaged)\b|prox(?:y|ies)|\+\s*\d+\s*don|\d+\s*枚", re.I)
DON_KRIEG = re.compile(r"\bdon\s+krieg", re.I)
# a deck, a pair of shoes or a set with a DON!! in it. A word that is in the card's own name doesn't count against it
DON_WITH = re.compile(r"\b(decks?|binder|complete|leader|nike|air max|trainers|sneakers|shoes|uk size|full set|promo pack|don!*\s+sets?)\b", re.I)
DON_PLUS = re.compile(r"\+\s*(?:\d+|foil)\s+(?:red|blue|green|purple|black|yellow|don)\b", re.I)
# "10 Don Cards", "10 Blue Don!!", but not "PRB-02 DON!!", "Vol. 2 DON!!" or "Gear 5 DON!!"
DON_MANY = re.compile(r"(?<![\w-])(?<!vol )(?<!vol\. )(?<!volume )(?<!gear )(?<!op )(?<!eb )(?<!st )(?<!prb )(?:[2-9]|[1-9]\d)\s+"
                      r"(?:(?:red|blue|green|purple|black|yellow|foil|theme|gold)\s+)?don\b", re.I)
DON_JAPANESE = re.compile(r"\b(japan\w*|japon\w*|giappon\w*|jpn?|jap)\b|[\u3040-\u30ff]", re.I)      # also as other languages write it
DON_FOREIGN = re.compile(r"\b(chinese|china|korean|korea|thai|indonesian|french|fran[cç]ais|cn|kr)\b|[\u4e00-\u9fff\uac00-\ud7af]", re.I)
DON_JP_NAME = re.compile(r"gold\s+frame|one\s+piece\s+card\s+the\s+best", re.I)             # how Japanese copies are listed
DON_EN_NAME = re.compile(r"premium\s+booster|\benglish\b|\beng?\b", re.I)
DON_COLOURS = {"red", "blue", "green", "purple", "black", "yellow", "silver", "white"}
DON_PROMO = re.compile(r"promotion cards|\bop-?pr\b", re.I)
# Two Red Bull DON!! cards were handed out at an event itself called "Red Bull Double Don!!", so nearly every title of either
# says it. The dear one is the red foil; the other is the blue one every participant got. {name: (must say, must not say)}
DON_ONLY = {"DON!! Card (Red Bull Double Don!!)": (re.compile(r"\bfoil\b", re.I), re.compile(r"particip|\bblue\b|luffy|\bsets?\b", re.I))}
DON_SLAB = re.compile(r"\b(PSA|BGS|CGC|SGC|TAG|ARS)\b", re.I)
DON_ALT = re.compile(r"\balt\b|alternate|parallel|パラレル", re.I)
DON_BARE = re.compile(r"^DON!! Card((?: \((?:Alternate Art|Gold)\))*)$")
# who is on a set's own DON!! (market-app/src/don.js keeps the same list; only entries checked against the picture)
DON_ART = {"OP18|alt": "Luffy live", "OP04|alt": "Vivi", "EB05|std": "Nami Nico Robin", "EB05|alt": "Maid"}
# sets whose DON!! cards sellers name by the set's words instead of its code: (must say, must not say), and the
# word that goes in the search
DON_SET_WORDS = {"EB03": (r"heroines", r"vol(?:ume)?\.?\s*2"), "EB05": (r"heroines.*vol(?:ume)?\.?\s*2", None),
                 "PRB01": (r"the best|premium booster", r"vol(?:ume)?\.?\s*2"),
                 "PRB02": (r"(?:the best|premium).*vol(?:ume)?\.?\s*2", None)}
DON_SET_Q = {"EB03": "Heroines", "EB05": "Heroines"}
DON_STOP = set("don card the and set vol volume pack special collection double version edition promo tournament anniversary "
               "english japanese art alternate foil normal gold championship celebration official pocket binder text fruit "
               "fruits devil tin treasure cup judge one piece day with for".split())


def set_codes(catalog):
    """set id -> the set's codes as sellers write them: "OP14-EB04" -> {"OP14", "EB04"}, "ST-10" -> {"ST10"}."""
    out = {}
    for g in catalog.get("sets") or []:
        if isinstance(g, dict):
            out[str(g.get("id"))] = {(a + b).upper() for a, b in DON_CODE.findall(str(g.get("code") or ""))}
    return out


def _don_words(text):
    return {w for w in re.findall(r"[a-z]+|\d+", str(text or "").lower()) if w not in DON_STOP and (len(w) >= 3 or w.isdigit())}


def _don_who(name, codes):
    """The words that say which DON!! this is: its own brackets, or (a set's bare-named one) who is on it."""
    m = DON_BARE.match(name)
    if m:
        kind = "alt" if "Alternate Art" in m.group(1) else "std"
        return set().union(*[_don_words(DON_ART.get(f"{c}|{kind}")) for c in codes] or [set()])
    return _don_words(" ".join(re.findall(r"[(\[]([^)\]]*)[)\]]", name)))


def don_targets(catalog):
    """lookup key -> target for DON!! cards (no number) that can be checked: ones with a set code or naming words."""
    codes_of, rows = set_codes(catalog), []
    names_of = {}
    for g in catalog.get("sets") or []:
        if isinstance(g, dict) and ":" in str(g.get("name") or ""):
            nm = " ".join(re.findall(r"[a-z0-9]+", str(g["name"]).split(":", 1)[1].lower()))
            if len(nm) >= 10:
                names_of[str(g.get("id"))] = nm
    for c in catalog.get("cards") or []:
        pid, g, num, name, _r, kind, m = (list(c) + [None] * 7)[:7]
        if kind != "don" or num or str(pid).startswith("x-") or not str(name).startswith("DON!! Card"):
            continue
        name, codes = str(name), codes_of.get(str(g), set())
        rows.append({"k": "t:" + str(pid), "g": str(g), "name": name, "codes": codes, "gold": "(gold)" in name.lower(),
                     "alt": "alternate art" in name.lower(), "bare": bool(DON_BARE.match(name)), "who": _don_who(name, codes), "m": m})
    out = {}
    for r in rows:
        if not r["codes"] and not r["who"]:
            continue                          # a promo with nothing to tell it by: left as it was
        same = [x for x in rows if x is not r and x["gold"] == r["gold"]]
        sib = [x for x in same if x["g"] == r["g"]]
        special = "special set" in r["name"].lower()
        d = {"gold": r["gold"], "alt": r["alt"],
             # 3 Jan 2027: the set's one DON!! with all its characters ("Heroines Special Set") against its single ones
             "special": special, "single": not special and any("special set" in x["name"].lower() for x in sib),
             # the set's other characters by name, leaving out words of the set's own name ("heroines")
             "others": sorted({tuple(sorted(w)) for w in ((x["who"] - r["who"] - set(names_of.get(r["g"], "").split())) for x in sib) if w}),
             "colour": not r["codes"] and r["who"] <= DON_COLOURS, "codes": sorted(r["codes"]), "who": sorted(r["who"]),
             # the set's only DON!! with this gold / alt art combination, and the set's name as sellers copy it from
             # TCGplayer ("The Dominance of God"): see don_sale_why (20 Dec 2026)
             "only": not any(x["alt"] == r["alt"] for x in sib), "set": names_of.get(r["g"], ""),
             "rivals": [sorted(x["who"]) for x in sib if x["who"]],
             # another set has a DON!! of the same character (Nami: EB03 and PRB-02): the title must say which set
             "shared": any(x["g"] != r["g"] and x["who"] & r["who"] for x in same),
             # a bare-named pair with nobody known on them: "alt art" in the title is all that tells them apart
             "pair": r["bare"] and not r["who"] and any(x["bare"] and x["alt"] != r["alt"] for x in sib)}
        out[r["k"]] = {"num": "", "tags": frozenset(), "ref": r["name"], "lang": "en", "market": r["m"], "others": [],
                       "don": d, "jv": DON_CHECK}
    return out


def don_sale_why(title, t, graded=False):
    """Why this sale's title doesn't put it on exactly this DON!! card, or None when it does."""
    tp, d = _tp(), t["don"]
    s = DON_KRIEG.sub("krieg", str(title or ""))       # Don Krieg is a character, not a DON!! card
    low = s.lower()
    if not DON_RX.search(s):
        return "number"
    if DON_JUNK.search(low) or DON_PLUS.search(low) or DON_MANY.search(low):
        return "junk"
    if any(w not in t["ref"].lower() for w in (m.lower() for m in DON_WITH.findall(s))):
        return "junk"
    if not graded and DON_SLAB.search(s):
        return "flag"
    want = t.get("want")                       # the language the lookup is for (set per lookup)
    if (want == "en" and tp.JA_HINT.search(low)) or (want == "ja" and tp.EN_HINT.search(tp.plain(s))):
        return "language"
    if want == "en" and (DON_JAPANESE.search(s) or DON_FOREIGN.search(s) or (DON_JP_NAME.search(s) and not DON_EN_NAME.search(s))):
        return "language"
    if bool(re.search(r"gold|ゴールド", low)) != d["gold"]:
        return "version"
    must, never = DON_ONLY.get(t["ref"]) or (None, None)
    if must and (not must.search(s) or never.search(s)):
        return "version"
    mine, said = set(d["codes"]), {(a + b).upper() for a, b in DON_CODE.findall(s)}
    named = False                              # the title names this card's set outright (its code, or its name)
    if said:
        if not (said & mine):
            return "version"
        in_set = named = True
    else:
        def says(code):
            must, never = DON_SET_WORDS.get(code) or (None, None)
            return bool(must and re.search(must, low) and not (never and re.search(never, low)))
        in_set = any(says(c) for c in mine)
        if not in_set and any(says(c) for c in DON_SET_WORDS if c not in mine):
            return "version"
        if not in_set and d.get("set") and d["set"] in " ".join(re.findall(r"[a-z0-9]+", low)):
            in_set = named = True
    words, who = set(re.findall(r"[a-z]+|\d+", low)), set(d["who"])
    if d.get("colour") and not (who <= words and DON_PROMO.search(s)):
        return "version"                       # "red" alone is in half the titles there are
    if d["gold"] and mine and not in_set:
        # other sets have gold DON!! cards with the same characters on them, so the set has to be said, or the card's own
        # full name as the catalogue has it ("DON!! Card (Trafalgar Law) (Gold)") when no other set has one by that name
        def flat(x):
            return " ".join(re.findall(r"[a-z0-9]+", str(x).lower()))
        if d["shared"] or not who or flat(t["ref"]) not in flat(s):
            return "version"
    n_others = sum(1 for o in d.get("others") or () if set(o) <= words)
    if d.get("special"):
        if "special" not in words and n_others < 3:
            return "version"
    elif n_others or (d.get("single") and re.search(r"special\s+set", low)):
        return "version"                       # it names another of the set's characters as well
    if who:
        if not (who & words):
            # 20 Dec 2026: the OP18 gold alt art DON!! ("Luffy live") lost all its own sales to this line: sellers write
            # "OP18 Gold Alternate Art", not who is on it. A title that names the set, says "alt art" and is gold can
            # only be this card when it is the set's one gold alt art DON!!. A title that doesn't say "alt art" could
            # be either of a set's two, so those still need the character.
            if not (d["alt"] and d.get("only") and named and DON_ALT.search(s)):
                return "version"
        for r in d["rivals"]:
            r = set(r)
            if (r - who) & words and not ((who - r) & words):
                return "version"               # it names the other character of the set, and nothing of ours alone
        if d["shared"] and mine and not in_set:
            return "version"
    else:
        if not in_set:
            return "version"
        if d["pair"] and bool(DON_ALT.search(s)) != d["alt"]:
            return "version"
    return None


# ------------------------------------------------- cards outside TCGplayer (extra_cards.json), 20 Dec 2026
# The six Nike x One Piece DON!! cards (ids "x-...") had no title check at all: a "3 DON!! Cards Set Gomu Mera Ope"
# bundle was saved as a sale of each of the three cards, a "(Japanese)" Ope Ope under the English card, and a
# sealed Gomu Gomu with no language at Japanese money under the English one (English copies sell for about three
# times the Japanese). Now a sale has to be one raw card, name the collaboration, name this card and none of its
# set-mates, and say its language.
EXTRA_CHECK = 3           # entries["v"] for lookups made with this check
EXTRA_EN = re.compile(r"\b(english|eng|en)\b", re.I)
EXTRA_SKIP = {"x", "one", "piece", "english", "japanese", "card", "cards", "don", "the", "and"}


def extra_retired(catalog):
    """The ids ("x-...") of hand-added cards the official lists have caught up with (market_catalog.retire): no longer
    looked up, and given no target."""
    return {str(c[0]) for c in catalog.get("cards") or [] if str(c[0]).startswith("x-") and len(c) > 10 and c[10]}


def extra_targets(catalog, extra=None):
    """lookup key -> target for the catalogue's own extra cards (id "x-...").
    1 Jan 2027: numbered ones too (P-163 Mihawk, the Promotion Pack Vol. 10 versions, the Nike P-099 Luffy). Their
    number is the row's 12th field (the number field itself stays empty, so targets() and every other by-number job
    leave them alone); "must" and "say_lang" come from extra_cards.json. See extra_sale_why."""
    if extra is None:
        extra = load(os.path.join(os.path.dirname(os.path.abspath(__file__)), "extra_cards.json"), {})
    info = {str(x.get("id")): x for x in (extra or {}).get("cards") or []}
    rows, numbered = [], {}
    for c in catalog.get("cards") or []:
        pid, g, num, name = (list(c) + [None] * 4)[:4]
        if not str(pid).startswith("x-") or num or (len(c) > 10 and c[10]):
            continue
        name = str(name or "")
        if len(c) > 11 and c[11]:
            x = info.get(str(pid)) or {}
            lang = "ja" if str(c[9] or "").upper() == "JP" else "en"
            numbered["t:" + str(pid)] = {
                "num": "", "tags": frozenset(), "ref": name, "lang": lang, "market": None, "others": [],
                "extra": {"num": str(c[11]).upper(), "must": [str(m).lower() for m in x.get("must") or []], "lang": lang,
                          # a Japanese copy has to say so (a title with no language reads as English everywhere else);
                          # an English one only where the other language's copies are the common ones ("say_lang")
                          "say": lang == "ja" or bool(x.get("say_lang")), "don": False, "own": [], "coll": [], "mates": []},
                "jv": EXTRA_CHECK}
            continue
        inside = re.findall(r"\(([^)]*)\)", name)
        toks = lambda text: [w for w in re.findall(r"[a-z0-9]+", str(text).lower()) if w not in EXTRA_SKIP]   # noqa: E731
        lang = "ja" if any(x.strip().lower() == "japanese" for x in inside) else "en" if any(x.strip().lower() == "english" for x in inside) else ""
        rows.append({"k": "t:" + str(pid), "g": str(g), "name": name, "own": sorted(set(toks(name.split("(")[0]))),
                     "coll": sorted(set(w for x in inside for w in toks(x))), "lang": lang, "don": c[5] == "don" if len(c) > 5 else False})
    out = {}
    for r in rows:
        if not r["own"]:
            continue                          # nothing to tell it by: left unchecked
        mates = {w for x in rows if x["g"] == r["g"] for w in x["own"]} - set(r["own"])
        out[r["k"]] = {"num": "", "tags": frozenset(), "ref": r["name"], "lang": r["lang"] or "en", "market": None, "others": [],
                       "extra": {"own": r["own"], "coll": r["coll"], "mates": sorted(mates), "lang": r["lang"], "don": r["don"]},
                       "jv": EXTRA_CHECK}
    out.update(numbered)
    return out


def extra_sale_why(title, t, graded=False):
    """Why this sale's title doesn't put it on exactly this extra card, or None when it does."""
    tp, e = _tp(), t["extra"]
    s = str(title or "")
    low = s.lower()
    words = set(re.findall(r"[a-z0-9]+", low))
    if e.get("num"):
        # a numbered extra card: one raw card of exactly this number, every "must" word there ("promotion|promo" =
        # either; they are what sets this printing apart from the number's others), and the language
        df = tp.df
        nums = df.card_numbers(s)
        if e["num"] not in nums or len(nums) > 1:
            return "number"
        if any(not set(m.split("|")) & words for m in e["must"]):
            return "version"
        if any(rx.search(tp.plain(s)) for rx in (df.LOTS, df.FAKES, df.DAMAGED)):
            return "junk"
        if not graded and (DON_SLAB.search(s) or tp.red_flag(s)):
            return "flag"
        en, ja = bool(EXTRA_EN.search(low)), bool(tp.JA_HINT.search(low))
        if (en and ja) or (e["lang"] == "en" and ja) or (e["lang"] == "ja" and en) or (e["say"] and not (ja if e["lang"] == "ja" else en)):
            return "language"
        return None
    if e["don"] and not DON_RX.search(s):
        return "number"
    if not e["don"] and DON_RX.search(s):
        return "version"                      # a character card of the collaboration: a DON!! card's sale is never its sale
    if not set(e["own"]) <= words or (e["coll"] and not set(e["coll"]) & words):
        return "version"
    if DON_JUNK.search(low) or set(e["mates"]) & words:      # a lot, a damaged card, or several cards of the set at once
        return "junk"
    if not graded and DON_SLAB.search(s):
        return "flag"
    if e["lang"]:
        en, ja = bool(EXTRA_EN.search(low)), bool(tp.JA_HINT.search(low))
        if (en and ja) or (e["lang"] == "en" and not en) or (e["lang"] == "ja" and not ja):
            return "language"                 # the other language, both, or none said: not counted
    return None


def don_q(q, c, sets_codes):
    """The search for a set's bare-named DON!! card: the set added, so it isn't every DON!! there is. Where it's known
    who is on the card, "Alternate Art" is dropped: sellers name the picture ("Maid"), and the title check sorts them."""
    if c[5] != "don" or c[2] or not DON_BARE.match(str(c[3])):
        return q
    codes = sorted((sets_codes or {}).get(str(c[1]), ()))
    if _don_who(str(c[3]), codes):
        q = re.sub(r"(?i)\balternate art\b", " ", q)
    return q + " " + next((DON_SET_Q[x] for x in codes if x in DON_SET_Q), codes[0] if codes else "")


def targets(catalog, jpc):
    """lookup key -> {num, tags, ref, lang, market, others: [(tags, market US$)]} for cards with a number.
    ref = the catalogue name (for gold/silver/manga words); others = the other printings of that number."""
    tp, df = _tp(), _tp().df
    sets = set_names(catalog)
    out, by_num = {}, {}
    for c in catalog.get("cards") or []:
        pid, g, num, name, _r, kind, m = (list(c) + [None] * 7)[:7]
        if kind != "card" or not num or "japanese" in str(name).lower():
            continue
        num = str(num).upper()
        tags = _norm_tags(df.tags_of(_vers(name)) | tp.printing_tags(f"{_vers(name)} {sets.get(str(g), '')}", num))
        e = {"num": num, "tags": tags, "ref": name, "lang": "en", "market": m}
        out["t:" + str(pid)] = e
        by_num.setdefault(("en", num), []).append(e)
    for k, (num, name, ver, m, ename) in (jpc or {}).items():
        if not num:
            continue
        num = str(num).upper()
        # 20 Dec 2026: ONE reading of a Japanese printing's words, shared with the board's checks and the Deal Checker
        # (printing_identity.printing_words: version + source columns + the matched English printing's brackets).
        # Before, a "Promo" printing was read from its version column alone as having no words, so the sweep gave a
        # Flagship prize card every plain-titled sale of the ordinary card. Where the reading changed, "jv" says the
        # entry must be from a lookup made with it (JP_WORDS_CHECK); older ones are held and looked up again.
        src = getattr(jpc, "src", {}).get(k, "")
        words = _pid().printing_words(ver, src, ename, num)
        # (the source goes into "ref" too: its chase words, "Flagship", "Championship", are checked against the title)
        if ename and jp_words(ename):        # matched to an English printing with version words: check sales by those
            was = _norm_tags(df.tags_of(_vers(ename)))
            e = {"num": num, "tags": words, "ref": ename + (f" ({src})" if src else ""), "lang": "ja", "market": None,
                 "jp_ver": ver or "", "jv": JP_VERSION_CHECK}
        else:
            was = _norm_tags(df.tags_of(ver or ""))
            e = {"num": num, "tags": words, "ref": (f"{name} ({ver})" if ver else name) + (f" ({src})" if src else ""),
                 "lang": "ja", "market": None, "jp_ver": ver or ""}
        e["_was"] = was
        out[k] = e
        by_num.setdefault(("ja", num), []).append(e)
    for e in out.values():
        sib = [x for x in by_num.get((e["lang"], e["num"]), []) if x is not e]
        e["others"] = [(x["tags"], x["market"]) for x in sib]
        was = e.pop("_was", None)
        if was is not None and was != e["tags"] and not _pid().title_fits(was, e["tags"], [x["tags"] for x in sib]):
            e["jv"] = JP_WORDS_CHECK         # its old lookups took titles that fit a sibling: held, looked up again
        # 20 Dec 2026: a twin = another printing of this number whose sale titles read the same (same version words
        # and chase words). No title can put a sale on one of them: sale_why says "ambiguous" (printing_identity.py).
        # Not a twin: a sibling whose market price is known and clearly different (2x or more), which the price rule
        # in sale_why already tells apart sale by sale (English only: Japanese cards have no market price here).
        mine, own = (e["tags"], frozenset(tp._chase_words(e["ref"]))), e["market"]
        for x in sib:
            if (x["tags"], frozenset(tp._chase_words(x["ref"]))) == mine and not (
                    own and x["market"] and max(own, x["market"]) / min(own, x["market"]) >= 2):
                e["twin"] = True
                break
    out.update(don_targets(catalog))          # DON!! cards: no number, their own title check (don_sale_why)
    out.update(extra_targets(catalog))        # cards outside TCGplayer (the Nike DON!! cards): extra_sale_why
    return out


def target_of(wid, tg):
    """The lookup's card ('t:123|PSA 10' -> the 't:123' target), or None (sealed, custom 'u:' items, no number)."""
    return tg.get(str(wid).split("|")[0])


def sale_why(title, price, t, graded=False):
    """Why this sale's TITLE doesn't put it on exactly this card, or None when it does:
    "number" | "junk" | "flag" | "language" (never this card) or "version" | "price" (the title's version words or the
    price point at another printing: the two a photo of the card can overrule, see sold_photo.py), or "ambiguous"
    (20 Dec 2026: the title fits this card AND a twin printing with the same words, e.g. Nami EB05-055 Parallel 1 and
    2. Counted for neither on the title; only the sale's own photo can place it, see version_entry)."""
    if t.get("don"):
        return don_sale_why(title, t, graded)
    if t.get("extra"):
        return extra_sale_why(title, t, graded)
    tp, df = _tp(), _tp().df
    title = str(title or "")
    nums = df.card_numbers(title)
    if t["num"] not in nums or len(nums) > 1:
        # 20 Dec 2026: a title with a second card number is a listing of several cards, and was being saved under
        # each of them (Brook EB01-046 and Laboon EB01-048 shared one sale)
        return "number"
    pl = tp.plain(title)
    if any(rx.search(pl) for rx in (df.LOTS, df.FAKES, df.DAMAGED)):
        return "junk"
    if not graded and tp.red_flag(title):
        return "flag"
    if t["lang"] == "ja" and tp.EN_HINT.search(pl):
        return "language"
    if t["lang"] == "en" and tp.JA_HINT.search(title.lower()):
        return "language"
    # the title's words are this printing's; or it says less, and what it says fits no other printing of the number
    # (20 Dec 2026, printing_identity.title_fits: a number with one printing is that printing)
    if not _pid().title_fits(_norm_tags(tp.version_of(title, t["num"])), t["tags"], [o[0] for o in t.get("others") or []]) \
            or tp.chase_flag(title, t["ref"]):
        return "version"
    # a plain-looking title priced like another printing of this number is that printing (e.g. "EB03-024 R Foil"
    # selling at the Alt Art's price). Printings with the same version words (a release-event stamp, a promo or
    # starter-deck reprint) only count when their price is clearly different (2x or more). Raw only: graded prices
    # are several times any raw market.
    own = t.get("market")
    if not graded and own and price:
        d = abs(math.log(float(price) / float(own)))
        for tags, m in t.get("others") or []:
            if not m or (tags == t["tags"] and max(m, own) / min(m, own) < 2):
                continue
            if abs(math.log(float(price) / float(m))) < d:
                return "price"
    return "ambiguous" if t.get("twin") else None


def sale_ok(title, price, t, graded=False):
    """Does this sale belong to exactly this card, going by its title and price alone?"""
    return sale_why(title, price, t, graded) is None


def _q(prices, f):
    return prices[min(len(prices) - 1, int(f * len(prices)))]


def _grade_norm(t):
    """"PSA 10" / "psa 10.0" / "Beckett 9.5" -> ("PSA", 10.0); anything else None."""
    m = re.match(r"\s*([A-Za-z]+)\s*(\d+(?:\.\d)?)", str(t or ""))
    return (("BGS" if m.group(1).upper() == "BECKETT" else m.group(1).upper()), float(m.group(2))) if m else None


def _under_described(title, t):
    """The title has no version words this card doesn't have (a seller who wrote less, not something else)."""
    return _norm_tags(_tp().version_of(title, t["num"])) <= t["tags"]


def version_entry(items, t, graded=False, grade=None, ph=None, key=None, proof=False):
    """/sold rows -> the entry fields (count, median, p25, p75, min, max, newest, 10 newest sales), exact card only
    (and, for a slab lookup, exactly that grade).
    ph (sold_photo.Checker) and key (this card's key) add the listing-fields and photo checks (16 Dec 2026): a sale the
    title puts here is left out when its fields or photo say it's another card, and a sale the title's version words or
    the price rule left out is counted when its photo is this card's own artwork. Without ph: titles only, as before.
    proof (20 Dec 2026, printing_identity.py): this card has a twin printing that titles can't tell it from, so a sale
    counts only when its own photo is this card's artwork and no other printing's. The entry then carries "xp" and
    "pv" (sales proven); with none proven it has no price and says why ("held", and "found": title matches left out)."""
    import sold_photo as sp
    rows = []
    n_field = n_out = n_in = n_ok = n_unproven = 0
    for it in items or []:
        card = it.get("card") or {}
        price = it.get("price")
        if isinstance(price, dict):
            price = price.get("value")
        try:
            price = float(price)
        except (TypeError, ValueError):
            continue
        if price <= 0 or bool(card.get("graded")) != bool(graded):
            continue
        # a DON!! card has no number for the field check below, so the language eBay's own fields gave is read here
        if t.get("don") and t.get("want") == "en" and str(card.get("language") or "en").lower()[:2] != "en":
            continue
        why = sale_why(it.get("title"), price, t, graded)
        if why not in (None, "version", "price", "ambiguous"):
            continue
        if ph and sp.card_reason(it, t, graded):
            n_field += why in (None, "ambiguous")
            continue
        rows.append((it, price, why))
    rows.sort(key=lambda r: str(r[0].get("last_sold") or r[0].get("sold") or ""), reverse=True)
    photos = (bool(ph) and not graded and any(it.get("image") and sp.item_id(it) for it, _p, _w in rows)
              and ph.worth_checking(t, key))
    keep, fresh, looked = [], 0, 0
    for it, price, why in rows:
        card = it.get("card") or {}
        v, own = None, False
        if photos:
            had = sp.item_id(it) in ph.photos
            may = fresh < sp.PHOTO_PER_CARD and (why != "version" or _under_described(it.get("title"), t))
            v, own = ph.verdict(it, t, key, may_fetch=may)
            fresh += (not had) and sp.item_id(it) in ph.photos
        if why in (None, "ambiguous"):
            if v == "other":                 # titled as this card, photographed as another version
                n_out += 1
                continue
            if (proof or why == "ambiguous") and not (v == "match" and own):
                n_unproven += 1              # could be the twin printing: never counted on the title alone
                continue
        elif not (v == "match" and own):     # the title or price said no, and the photo doesn't prove otherwise
            continue
        if ph:                               # eBay's own fields: the newest kept sales are looked up, older ones if saved
            r = ph.field_reason(it, t, graded, lookup=looked < sp.FIELDS_PER_CARD)
            looked += 1
            if r:
                n_field += 1
                continue
        n_in += why not in (None, "ambiguous")
        n_ok += v == "match"
        keep.append({"title": (it.get("title") or "")[:140], "url": it.get("url") or "", "price": round(price, 2),
                     "sold": (it.get("last_sold") or it.get("sold") or "")[:10], "offer": bool(it.get("best_offer")),
                     "grade": " ".join(str(x) for x in (card.get("grader"), card.get("grade")) if x) if card.get("graded") else "Raw",
                     "units": int(it.get("units_sold") or 1), **({"ph": 1} if v == "match" else {}),
                     # 1 Jan 2027: was it sold on eBay's US site (the service says so on every row)? Kept in the ledger
                     # only, for telling Australian and overseas sales apart later; the app's files don't carry it.
                     **({"us": int(it["us_sale"])} if isinstance(it.get("us_sale"), bool) else {}),
                     **({"exact": 1} if proof and v == "match" and own else {})})
    if grade:
        keep = [x for x in keep if _grade_norm(x["grade"]) == _grade_norm(grade)]
    pc = {"pc": [n_ok, n_out, n_in, n_field]} if (n_ok or n_out or n_in or n_field) else {}
    if SALES_SINK is not None and key:
        try:
            SALES_SINK(key, grade, keep)
        except Exception as e:  # noqa: BLE001  (the ledger is extra: a lookup never fails because of it)
            print(f"::warning::sales ledger skipped for {key}: {type(e).__name__}")
    out = {**summarize(keep), **({"grade": grade} if grade else {}), **pc}
    if proof or t.get("twin"):
        import printing_identity as pid
        if keep:
            out.update(xp=1, pv=len(keep))
        else:
            same = False
            if ph and getattr(ph, "cv2", None) and not graded and key:
                try:
                    same = len(ph.art(t)[1].get(key) or ()) > 1
                except Exception:  # noqa: BLE001
                    same = False
            out.update(held=pid.HELD_SAME_ART if same else pid.HELD_UNPROVEN, found=n_unproven)
    return out


def by_day(keep):
    """{"from": first day, "p": [[days after it, that day's median price], ...]} oldest first, for the app's sales
    chart (16 Dec 2026). Only the 10 newest sales are kept in full, and for a card that sells every day those are all
    from the last day or two, so the chart had nothing older to draw. This is every sale that counts, one short row a
    day (about 1 KB for a card that sells daily for 90 days). None when there are no dated sales."""
    days = {}
    for x in keep:
        d = str(x.get("sold") or "")[:10]
        try:
            day = dt.date.fromisoformat(d)
        except ValueError:
            continue
        if x.get("price") is not None:
            days.setdefault(day, []).append(float(x["price"]))
    if not days:
        return None
    first = min(days)
    return {"from": first.isoformat(), "p": [[(d - first).days, round(statistics.median(v), 2)] for d, v in sorted(days.items())]}


def summarize(keep):
    """Stats from the sales that count (odd ones over 3x / under a third of the median left out once there are 5+)."""
    keep = sorted(keep, key=lambda x: x.get("sold") or "", reverse=True)
    prices = sorted(float(x["price"]) for x in keep)
    if len(prices) >= 5:
        mid = statistics.median(prices)
        keep = [x for x in keep if mid / 3 <= float(x["price"]) <= mid * 3]
        prices = sorted(float(x["price"]) for x in keep)
    n = sum(int(x.get("units") or 1) for x in keep)
    # 25 Dec 2026: the same figures without accepted offers, one per eBay item, from EVERY sale found (only the 10
    # newest rows are saved): what top_pick.sold_for values a listing on when a card has offers among its sales
    firm = {}
    for x in keep:
        i = re.search(r"/itm/(?:[^/?]*/)?(\d{9,})", str(x.get("url") or ""))
        if i and not x.get("offer"):
            firm.setdefault(i.group(1), x)
    fp = sorted(float(x["price"]) for x in firm.values())
    firm = {"firm": {"n": len(fp), "median": round(statistics.median(fp), 2), "p25": _q(fp, 0.25), "p75": _q(fp, 0.75),
                     "newest": max(x.get("sold") or "" for x in firm.values())}} \
        if fp and any(x.get("offer") for x in keep) else {}
    return {"count": n, "median": round(statistics.median(prices), 2) if prices else None,
            "p25": _q(prices, 0.25) if prices else None, "p75": _q(prices, 0.75) if prices else None,
            "min": prices[0] if prices else None, "max": prices[-1] if prices else None,
            "newest": max((x.get("sold") or "" for x in keep), default=""),
            "sales": [{k: v for k, v in x.items() if k not in ("units", "us")} for x in keep[:10]], "none": not keep,
            **({"days": by_day(keep)} if by_day(keep) else {}), "v": VERSION_CHECK, **firm}


def clean_old(items, tg):
    """Entries from before the version check: keep only their sales that pass it (and mark them for a new lookup);
    a card whose number has other printings but whose saved sales have no titles to check is dropped until then."""
    dropped = cleaned = 0
    for k in list(items):
        e, t = items[k], target_of(k, tg)
        if not t:                                # sealed / custom items: nothing to tell apart
            e.setdefault("v", VERSION_CHECK)
            continue
        # DON!! entries from before their check (19 Dec 2026), and extra cards' from before theirs (20 Dec): cleaned the same way
        don = bool(t.get("don") or t.get("extra"))
        if (e.get("v") or 0) >= (DON_CHECK if don else 1) or (don and e.get("dc")):
            continue
        graded = "|" in k
        sales = e.get("sales") or []
        if sales and all("title" in x for x in sales):
            keep = [dict(x) for x in sales if sale_ok(x.get("title"), x.get("price"), t, graded)]
            items[k] = {**{f: e[f] for f in ("q", "at", "auto", "always", "sweep", "grade") if f in e}, **summarize(keep), "v": 1}
            if t.get("extra"):
                # 20 Dec 2026: every sale left has a title that passed this card's own check (extra_sale_why), so the
                # entry is as good as a new lookup's on the sales it kept, and shows now instead of waiting for one
                # (the English Nike Ope Ope: 8 of its 10 saved sales, without the Japanese copy and the one that
                # doesn't say a language). "cleaned" keeps it first in line for a full lookup all the same (age()
                # below): only the 10 newest sales had titles saved, so its count is smaller than the real one.
                items[k].update(v=EXTRA_CHECK, cleaned=1)
            elif don:
                items[k].update(v=2, dc=1)       # cleaned once; still due for a new lookup (v under DON_CHECK)
            cleaned += 1
        elif don or t["others"]:
            del items[k]
            dropped += 1
        else:
            e["v"] = 1
    return cleaned, dropped


def only_grade(r, grade):
    """Keep the sales of exactly this grade (a PSA 10 search also finds PSA 9s) and work out their median."""
    def norm(t):                      # "PSA 10" / "psa 10.0" / "Beckett 9.5" -> ("PSA", 10.0)
        m = re.match(r"\s*([A-Za-z]+)\s*(\d+(?:\.\d)?)", str(t or ""))
        return (("BGS" if m.group(1).upper() == "BECKETT" else m.group(1).upper()), float(m.group(2))) if m else None
    want = norm(grade)
    keep = [x for x in r["sales"] if norm(x.get("grade")) == want and x.get("price") is not None]
    prices = sorted(float(x["price"]) for x in keep)
    n = len(prices)
    med = (prices[n // 2] if n % 2 else (prices[n // 2 - 1] + prices[n // 2]) / 2) if n else None
    r = {k: v for k, v in r.items() if k != "days"}      # the days are every grade's; the chart falls back to these sales
    return {**r, "grade": grade, "sales": keep, "count": n, "median": round(med, 2) if med is not None else None,
            "p25": prices[n // 4] if n else None, "p75": prices[(3 * n) // 4] if n else None,
            "min": prices[0] if n else None, "max": prices[-1] if n else None,
            "newest": max((x.get("sold") or "" for x in keep), default=""), "none": not n}


def set_names(catalog):
    sets = {}
    for g in catalog.get("sets") or []:
        if isinstance(g, dict):
            sets[str(g.get("id"))] = g.get("name") or ""
        elif isinstance(g, (list, tuple)) and len(g) > 1:
            sets[str(g[0])] = str(g[1])
    return sets


def en_query(c, sets, codes=None):
    """eBay search words for a TCGplayer catalogue row (same words the owned-card lookups use)."""
    _pid, g, num, name = c[:4]
    name = re.sub(r"\s*\((?:\d{3})\)", "", name)
    q = re.sub(r"[\[\]()!]", " ", f"one piece {num} {name}" if num else f"one piece {name}")
    setname = sets.get(str(g), "").lower()   # special printings share the number: say which one
    for word, extra in (("pre-release", "pre-release"), ("release event", "release event"), ("treasure cup", "treasure cup")):
        if word in setname and extra not in q.lower():
            q += " " + extra
    q = don_q(q, c, codes)
    return re.sub(r"\s+", " ", q).strip()


def en_sweep(catalog, skip):
    """English cards and sealed worth EN_SWEEP_MIN+ that nobody owns or tracks: looked up every EN_SWEEP_DAYS on a paid
    plan (tier 2, with the valuable Japanese cards), so their card pages show a last sold price."""
    sets, out, codes = set_names(catalog), [], set_codes(catalog)
    for c in catalog.get("cards") or []:
        k, m, kind = "t:" + str(c[0]), c[6], c[5]
        if k in skip or str(c[0]).startswith("x-") or (m or 0) < EN_SWEEP_MIN:
            continue
        out.append({"id": k, "q": en_query(c, sets, codes), "lang": None, "graded": None if kind == "sealed" else False, "auto": True,
                    "sweep": True, "refresh": EN_SWEEP_DAYS, "tier": EN_TIER, "value": m})
    return out


PROMO_KINDS = ("promo", "event", "pre-release")
PROMO_SWEEP_DAYS = 28


def promo_sweep(catalog, skip, tg=None):
    """English promo and prize cards TCGplayer has no market price for (1 Jan 2027: 83 of them, and they are the dearest:
    serial-numbered cards, Championship, Treasure Cup and Top Player Pack prizes). en_sweep goes by market price, so it
    never reached them and their pages said "no price yet". Looked up every PROMO_SWEEP_DAYS like the sweep.
    Only where the title check can tell the card from every other printing of its number: it needs version words of its
    own, and no other printing may carry the same ones (the two "Finalist" regional cards of one number can't be told
    apart by title, so neither is looked up: no price is better than the other card's price)."""
    sets, out, codes = set_names(catalog), [], set_codes(catalog)
    kinds = {str(s.get("id")): s.get("kind") for s in catalog.get("sets") or [] if isinstance(s, dict)}
    tg = targets(catalog, {}) if tg is None else tg
    for c in catalog.get("cards") or []:
        k = "t:" + str(c[0])
        if k in skip or str(c[0]).startswith("x-") or c[5] != "card" or c[6] is not None or kinds.get(str(c[1])) not in PROMO_KINDS:
            continue
        t = tg.get(k)
        if not t or not t["tags"] or any(o[0] == t["tags"] for o in t["others"]):
            continue
        out.append({"id": k, "q": en_query(c, sets, codes), "lang": None, "graded": False, "auto": True,
                    "sweep": True, "refresh": PROMO_SWEEP_DAYS, "tier": EN_TIER, "value": c[7] or 0})
    return out


def auto_watch(owned, catalog, skip, jpc=None):
    """[{id, q, lang, graded, auto}] for the most valuable owned cards nobody tracks yet."""
    jpc = jpc or {}
    cards = {"t:" + str(c[0]): c for c in (catalog.get("cards") or [])}
    sets = {}
    for g in catalog.get("sets") or []:
        if isinstance(g, dict):
            sets[str(g.get("id"))] = g.get("name") or ""
        elif isinstance(g, (list, tuple)) and len(g) > 1:
            sets[str(g[0])] = str(g[1])
    by, out, codes = {}, [], set_codes(catalog)
    for k in sorted({o.get("card") for o in owned if str(o.get("card") or "").startswith("j:")}):
        if k in skip or k not in jpc:
            continue
        num, name, ver, m, ename = jpc[k]
        if m is not None and m < OWNED_MIN and not ver:    # a Japanese common/uncommon: bulk (parallels always count)
            continue
        q = sum(int(o.get("qty") or 1) for o in owned if o.get("card") == k)
        out.append({"id": k, "q": jp_query(num, name, ver, ename), "lang": "ja", "graded": False, "auto": True,
                    "value": max(m or 0, 5) * q})   # no English guide: still worth a search
    for o in owned:
        c = cards.get(o.get("card"))
        if not c or o["card"] in skip:
            continue
        e = by.setdefault(o["card"], {"qty": 0, "langs": set(), "c": c})
        e["qty"] += int(o.get("qty") or 1)
        e["langs"].add((o.get("lang") or "EN").upper())
    for k, e in by.items():
        pid, _g, num, name, _r, kind, m = e["c"][:7]
        if (m or 0) < OWNED_MIN:              # bulk: not worth a search
            continue
        name = re.sub(r"\s*\((?:\d{3})\)", "", name)
        q = re.sub(r"[\[\]()!]", " ", f"one piece {num} {name}" if num else f"one piece {name}")
        setname = sets.get(str(_g), "").lower()   # special printings share the number: say which one
        for word, extra in (("pre-release", "pre-release"), ("release event", "release event"), ("treasure cup", "treasure cup")):
            if word in setname and extra not in q.lower():
                q += " " + extra
        q = don_q(q, e["c"], codes)
        jp = e["langs"] == {"JP"}             # only Japanese copies owned: search Japanese sales
        out.append({"id": k, "q": re.sub(r"\s+", " ", q).strip(), "lang": "ja" if jp else None,
                    "graded": None if kind == "sealed" else False, "auto": True, "value": (m or 0) * e["qty"]})
    return sorted(out, key=lambda w: -w["value"])[:AUTO_MAX]


def sweep_refresh(w, e):
    """Days before a watched card is looked up again. Tracked and owned cards: their own figure, as before. A sweep
    card goes by what its last lookup found: no sale kept -> NONE_DAYS for its language (never sooner than its own
    figure); an English card that sells -> EN_SELLING_DAYS. A card on hold or cleaned is never made to wait."""
    base = w.get("refresh", REFRESH_DAYS)
    if not w.get("sweep") or not e or not e.get("at") or e.get("held") or e.get("cleaned"):
        return base
    ja = str(w.get("id", "")).startswith("j:")
    n = e.get("count") or 0
    if not n:
        return max(base, NONE_DAYS["ja" if ja else "en"])
    if not ja and n >= SELLING:
        return min(base, EN_SELLING_DAYS)
    return base


def auto_budget(left, now):
    """Lookups for today's run: what's left this month (less PICK_RESERVE a day) over the days left, capped at
    AUTO_DAILY_MAX. Free plan or unknown quota: 3."""
    if left is None or left <= 150:
        return 3
    nxt = (now.replace(day=28) + dt.timedelta(days=4)).replace(day=1)
    days = max(1, (nxt.date() - now.date()).days)
    return max(0, min(AUTO_DAILY_MAX, (left - RESERVE - PICK_RESERVE * days) // days))


def when(t):
    """ISO time from the app or this file -> aware datetime (bad values sort as long ago)."""
    try:
        d = dt.datetime.fromisoformat(str(t).replace("Z", "+00:00"))
        return d if d.tzinfo else d.replace(tzinfo=dt.timezone.utc)
    except ValueError:
        return dt.datetime(2000, 1, 1, tzinfo=dt.timezone.utc)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--max", default="auto", help="lookups this run, or 'auto' (share of what's left this month)")
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()
    key = os.environ.get("COMPSAPI_KEY", "").strip()
    watch = load(WATCH, [])
    # catalogue cards TCGplayer doesn't sell (extra_cards.json): always looked up, for everyone
    catalog = load("market_catalog.json", {})
    have = {w.get("id") for w in watch}
    retired = extra_retired(catalog)          # the official lists have these now: the official card is looked up instead
    watch += [{"id": "t:" + x["id"], "q": x["q"], "lang": x.get("ebay_lang"), "graded": False, "always": True}
              for x in load("extra_cards.json", {}).get("cards") or []
              if x.get("q") and "t:" + x["id"] not in have and x["id"] not in retired]
    seen = {w.get("id") for w in watch}
    watch += [w for w in supabase_watch() if w["id"] not in seen and str(w["id"]).split("|")[0][2:] not in retired]   # the app's tracked cards
    jpc = jp_cards(load("jp_catalog.json", {}), catalog)
    owned = supabase_owned()
    watch += auto_watch(owned, catalog, {w["id"] for w in watch}, jpc)
    watch += graded_watch(owned, catalog, {w["id"] for w in watch}, jpc)
    watch += grading_watch(catalog, {w["id"] for w in watch})
    watch += en_sweep(catalog, {w["id"] for w in watch})
    watch += promo_sweep(catalog, {w["id"] for w in watch})
    watch += jp_sweep(jpc, {w["id"] for w in watch})
    out = load(OUT, {"items": {}})
    items = out.setdefault("items", {})
    for f in (os.listdir(SOLD_DIR) if os.path.isdir(SOLD_DIR) else []):       # full sweep entries win over compact copies
        if f.endswith(".json"):
            items.update(load(os.path.join(SOLD_DIR, f), {}).get("items") or {})
    ids = {w["id"] for w in watch if w.get("id") and w.get("q")}
    for gone in [k for k in items if k not in ids]:
        del items[gone]                       # untracked on the page
    now = dt.datetime.now(dt.timezone.utc)
    today = now.date().isoformat()
    tg = targets(catalog, jpc)
    # 1 Jan 2027 (sealed_sales.py): a sealed product's sales are read title by title too (a box is not a pack, a case
    # or a Japanese box). Entries saved before that carry no "sv" and are looked up again.
    import sealed_sales as ss
    sealed_t = ss.targets(catalog)
    had_don = {k for k, e in items.items() if (target_of(k, tg) or {}).get("don") and e.get("count") and (e.get("v") or 0) < DON_CHECK}
    cleaned, dropped = clean_old(items, tg)
    taken_down = {k for k in had_don if k not in items}       # DON!! prices from older title rules, gone until looked up again
    if cleaned or dropped:
        print(f"version check: {cleaned} older entries cleaned, {dropped} dropped until they're looked up again")
    # 20 Dec 2026 (printing_identity.py): priced entries of cards with a twin printing and no per-sale proof, and
    # entries sharing a sale with another card, go on hold. Their evidence moves to ebay_quarantine.json, the sales
    # the saved photo results already prove stay, and the cards are looked up again first, with the proof rule.
    import printing_identity as pid
    catl = pid.Catalogue(catalog, load("jp_catalog.json", {}))
    quarantined, nq = pid.quarantine(items, catl, (load("ebay_sold_checks.json", {}) or {}).get("photos"),
                                     (load(pid.QUARANTINE, {}) or {}).get("items"), now.timestamp())
    if nq["held"]:
        print(f"printing identity: {nq['held']} entries put on hold ({nq['twins']} with a twin printing, {nq['shared']} sharing a sale "
              f"with another card); {nq['proven']} keep their photo-proven sales")
    if not a.dry_run and (nq["held"] or quarantined):
        with open(pid.QUARANTINE, "w", encoding="utf-8") as f:
            json.dump({"updated": int(now.timestamp()), "algo": pid.ALGO, "items": quarantined}, f, ensure_ascii=False,
                      separators=(",", ":"), sort_keys=True)

    def age(w):
        e = items.get(w["id"]) or {}
        at = e.get("at")
        q_changed = e.get("q") != w["q"]
        t = target_of(w["id"], tg)
        if not at or q_changed or (t and (e.get("v") or 0) < t.get("jv", VERSION_CHECK)) or e.get("cleaned"):
            return 10 ** 6
        if not t and not w.get("grade") and str(w["id"]).split("|")[0] in sealed_t and not ss.checked(e):
            return 10 ** 6                       # a sealed product's figures from before its sales were read
        if w.get("asked") and when(w["asked"]) > when(at):   # "Refresh" pressed in the app since the last lookup
            return 10 ** 6
        return (now.date() - dt.date.fromisoformat(at[:10])).days

    # Pro members' tracked cards first (only while Pro is on), then other tracked cards, then owned cards
    # (most valuable first), stalest first within each
    # (sweep: every Japanese card, valuable ones before cheap ones)
    # Graded copies with no graded price yet go first of all: until they're looked up the app can only show the raw
    # price, which is badly off for a slab (owned cards already have a TCGplayer price to fall back on).
    def no_slab_price(w):
        return bool(w.get("grade")) and not w.get("ev") and not (items.get(w["id"]) or {}).get("at")

    def on_hold(w):                              # a price was taken down: put it back (properly) before anything new
        return w["id"] in taken_down or (items.get(w["id"]) or {}).get("held") in (pid.HELD_TWINS, pid.HELD_SHARED, pid.HELD_WORDS)
    due = sorted((w for w in watch if w.get("id") and w.get("q") and age(w) >= sweep_refresh(w, items.get(w["id"]))),
                 key=lambda w: (not no_slab_price(w), not on_hold(w), not w.get("pro"), w.get("tier", 1 if w.get("auto") else 0), -min(age(w), 10 ** 5), -w.get("value", 0)))
    n_sweep = sum(1 for w in watch if w.get("sweep"))
    n_auto = sum(1 for w in watch if w.get("auto")) - n_sweep
    print(f"{len(ids)} card(s): {len(ids) - n_auto - n_sweep} tracked + {n_auto} owned (automatic) + {n_sweep} sweep cards (valuable English + Japanese); "
          f"{len(due)} due for a refresh ({sum(1 for w in due if w.get('sweep'))} of them sweep cards: "
          f"{sum(1 for w in due if w.get('sweep') and not str(w['id']).startswith('j:'))} English, "
          f"{sum(1 for w in due if w.get('sweep') and str(w['id']).startswith('j:'))} Japanese)")
    def save_held():
        """Nothing is being looked up this run, but entries were put on hold above: save that, so the files and the
        quarantine never disagree."""
        if nq["held"] and not a.dry_run:
            save_split(out, items, {w["id"] for w in watch if w.get("sweep")}, buckets(catalog, load("jp_catalog.json", {})))
    if not key:
        print("::notice::COMPSAPI_KEY isn't set, so no eBay prices were fetched. Add it under Settings > Secrets > Actions.")
        save_held()
        return 0
    if not due:
        save_held()
        return 0
    usage = call("usage", key)
    left = remaining(usage)
    out["usage"] = {k: v for k, v in usage.items() if k not in ("ok",)} if usage.get("ok", True) else {"error": usage.get("error")}
    paid = left is not None and left > 150      # more than the free plan's 100 a month: paid plans allow 120 a minute
    budget = auto_budget(left, now) if str(a.max).strip().lower() in ("", "auto") else int(a.max)
    budget = budget if left is None else max(0, min(budget, left - RESERVE))
    if not paid:                                # free plan: only tracked and owned cards (the sweep needs a paid plan)
        due = [w for w in due if not w.get("sweep")]
    print(f"searches left this month: {left if left is not None else 'unknown'}; using up to {budget}")
    ph = None
    if not a.dry_run and os.environ.get("SOLD_CHECKS", "on").strip().lower() != "off":
        import sold_photo as sp
        cid, secret = os.environ.get("EBAY_CLIENT_ID", "").strip(), os.environ.get("EBAY_CLIENT_SECRET", "").strip()
        ph = sp.Checker(catalog, jpc, sp.load(), now.timestamp(), numbers=_tp().df.card_numbers,
                        ebay=sp.ebay_lookup(cid, secret) if cid and secret else None)
    ledger = None
    if not a.dry_run:
        try:                                     # 20 Dec 2026: every counted sale also goes to market_ledger/
            import market_intel as mi
            global SALES_SINK
            # the folder this run reads and writes everything else in, so a test in a temporary one can't reach the real ledger
            ledger = mi.Ledger(os.getcwd(), cat=catalog, jp=load("jp_catalog.json", {}), today=now.date()).load_all()
            SALES_SINK = ledger.sink
        except Exception as e:  # noqa: BLE001
            print(f"::warning::sales ledger not available: {type(e).__name__}")
    for w in due[:budget]:
        params = {"q": w["q"][:300], "days": 90, "exclude": "junk", "best_offer": 1}   # accepted-offer prices
        if w.get("lang") in ("ja", "zh", "ko"):      # "en" would drop titles that don't say English
            params["lang"] = w["lang"]
        if w.get("graded") in (True, False):
            params["graded"] = "true" if w["graded"] else "false"
        if a.dry_run:
            print("would search:", params)
            continue
        t = target_of(w["id"], tg)
        st = None if t or w.get("grade") else sealed_t.get(str(w["id"]).split("|")[0])
        if t:                                    # a card with a number: every sale's title checked (exact printing)
            params.pop("exclude", None)
            resp = call("sold", key, **params, size=SOLD_SIZE, cards=1)   # cards=1: each sale's language / signed / flags
        elif st:                                 # a sealed product: every sale's title checked (the same product, one, sealed)
            params.pop("exclude", None)
            resp = call("sold", key, **params, size=SOLD_SIZE, cards=1)
        else:
            resp = call("comps", key, **params)
        if not resp.get("ok", True):
            print(f"  ! {w['q']}: {resp.get('error')}")
            continue
        if t and t.get("don"):                   # a DON!! card: titles only (no number for the photo and field checks)
            t = dict(t, want=w.get("lang") or "en")
        got = (version_entry(resp.get("items"), t, bool(w.get("graded")), w.get("grade"), None if t.get("don") or t.get("extra") else ph,
                             str(w["id"]).split("|")[0], proof=catl.needs_proof(w["id"]))
               if t else ss.entry(resp.get("items"), st, summarize) if st else {**slim(resp), "v": VERSION_CHECK})
        items[w["id"]] = {"q": w["q"], "at": now.isoformat(timespec="minutes"), **({"auto": True} if w.get("auto") else {}),
                          **({"always": True} if w.get("always") else {}),
                          # 30 Dec 2026: which copies were looked up, so the app can value an English card on this without
                          # its owner having to track it (a Japanese-only search on an English card is somebody's own)
                          "want": w.get("lang") or "en", **got}
        if st and SALES_SINK is not None:        # every sale that passed, not only the few the entry keeps (2 Jan 2027)
            try:
                SALES_SINK(str(w["id"]).split("|")[0], None, ss.keep(resp.get("items"), st)[0])
            except Exception as e:  # noqa: BLE001  (the ledger is extra, as in version_entry)
                print(f"::warning::sales ledger skipped for {w['id']}: {type(e).__name__}")
        if w.get("grade") and not t:
            items[w["id"]] = only_grade(items[w["id"]], w["grade"])
        r = items[w["id"]]
        if t and t.get("jv"):
            r["v"] = t["jv"]
        if w.get("sweep"):
            r["sales"] = [{k: v for k, v in x.items() if k != "title"} for x in r["sales"][:SWEEP_SALES]]
            r["sweep"] = True
        found = len(resp.get("items") or [])
        r["raw"] = found                        # none + raw 0: nothing sold; none + raw > 0: sales found, none matched
        note = f" of this exact printing ({found} found)" if t else ""
        if st:
            note = f" of this sealed product ({found} found; left out: {r.get('left_out') or 'none'})"
        pc = r.get("pc")
        if pc:
            note += f"; photo matched {pc[0]}, photo out {pc[1]}, photo in {pc[2]}, fields out {pc[3]}"
        if r.get("xp"):
            note += f"; {r['pv']} photo-proven for this printing (it has a twin)"
        elif r.get("held"):
            note += f"; ON HOLD ({r['held']}): {r.get('found', 0)} title matches, none photo-proven for this printing"
        print(f"  {w['q']}: {r['count']} sales{note}, median US${r['median']}")
        time.sleep(0.6 if paid else 7)        # free tier: 10 searches a minute; paid: 120
    out["updated"] = today
    if ph:
        import sold_photo as sp
        print(f"sold checks: {ph.summary()}; {sp.save(ph) // 1024} KB saved")
    if not a.dry_run:
        save_split(out, items, {w["id"] for w in watch if w.get("sweep")}, buckets(catalog, load("jp_catalog.json", {})))
        if ledger is not None:
            SALES_SINK = None
            print(f"sales ledger: {ledger.added} new sale(s), {ledger.save()} file(s)")
    return 0


def buckets(catalog, jp):
    """card key -> its sweep file name: the TCGplayer set id, or 'jp-' + the Japanese set."""
    b = {"t:" + str(c[0]): str(c[1]) for c in catalog.get("cards") or []}
    b.update({"j:" + str(r[0]): "jp-" + str(r[1]) for r in jp.get("cards") or []})
    return b


def save_split(out, items, sweep_ids, bucket_of):
    """ebay_comps.json: tracked, owned and graded cards in full, plus a compact price for Japanese sweep cards (the app
    prices Japanese cards from it). ebay_sold/<set>.json: every sweep card in full, loaded by the app per set."""
    main, files = {}, {}
    for k, v in items.items():
        if k in sweep_ids or v.get("sweep"):
            b = bucket_of.get(k)
            if b:
                files.setdefault(b, {})[k] = v
            if k.startswith("j:"):
                main[k] = {x: v[x] for x in COMPACT if x in v} | {"sweep": True}
        else:
            main[k] = v
    out["items"] = main
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    os.makedirs(SOLD_DIR, exist_ok=True)
    keep = set()
    for b, its in files.items():
        name = re.sub(r"[^A-Za-z0-9_-]", "_", b) + ".json"
        keep.add(name)
        with open(os.path.join(SOLD_DIR, name), "w", encoding="utf-8") as f:
            json.dump({"items": its}, f, ensure_ascii=False, separators=(",", ":"))
    for f in os.listdir(SOLD_DIR):
        if f.endswith(".json") and f not in keep:
            os.remove(os.path.join(SOLD_DIR, f))


if __name__ == "__main__":
    sys.exit(main())

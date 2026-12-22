"""Printing identity (20 Dec 2026): the ONE place that says which catalogue printing a sale or a listing belongs to.

Lee: "Every catalogue printing must have an independent sold-price identity. EB05-055 Parallel 1, 2 and 3 must never
share sales unless the individual transactions have been verified against their respective printings."

What was wrong. A sold sale was put on a card by its TITLE: same number, same language, same version words. Two
printings that a title can't tell apart (Nami EB05-055 Parallel 1 / 2 / 3: all "parallel") ran the same search, kept the
same sales and showed the same price: 50 such pools covered 115 cards on the 19 Dec data, and another 90 cards held
near-copies of a sibling's pool looked up on a different day. Four parts of the app then each had their own way of
going from a title to a card (the sweep's key, the board's live check key, the Deal Checker's table, the card page),
and they disagreed.

The rules, used by everything (ebay_comps.py, top_pick.py, ebay_value.py, checked_sold.py, deal_check_data.py, and
through the files those write, the app):

  twins          Catalogue printings of one number and language whose sale titles read the same (same version words,
                 same chase words). Title words can never separate them.
  proof          A sold sale counts for a card that has twins only when the sale's own PHOTO matched that card's
                 artwork and no other printing's (sold_photo.py), sale by sale. An entry made that way carries "xp".
                 Never the cheapest, never the most common, never "the first one".
  guard          Anything that reads sold prices goes through guard(): a priced entry for a card with twins and no
                 "xp" is on hold, and so is an entry that shares a sale with a different card. Held evidence is moved
                 to ebay_quarantine.json, not deleted, and the card is looked up again first.
  resolve        Title words (and, when there is one, the printing a listing's photo matched) -> the one catalogue
                 printing, or None with the reason. Several printings fit and no photo settles it: None.

Offline. Nothing here calls eBay or CompsAPI. `python printing_identity.py` prints the audit; `--apply` rewrites the
saved sold prices through quarantine() (the sold-prices job does the same at the start of every run); `--restore`
puts the held evidence back (rollback only).
"""
import collections
import datetime as dt
import json
import os
import re
import statistics
import sys
import time

ALGO = "printing-identity/1"          # recorded with what it produces; bump when a rule here changes
HERE = os.path.dirname(os.path.abspath(__file__))
QUARANTINE = "ebay_quarantine.json"
QUARANTINE_DAYS = 120                 # held evidence is kept this long (sold sales are searched 90 days back)
HELD_V = 1                            # a marker's "v": under every version check, so the card is due for a new lookup
MIN_PRICE_SALES = 3                   # the app shows a sold PRICE from this many verified sales (top_pick.LOOSE_MIN_SOLD)

# why an entry is on hold -> what the app says (market-app/src/pricestatus.js has the same words)
HELD_TWINS = "twins"                  # looked up before the proof rule: its sales may be a sibling's
HELD_SHARED = "shared"                # one of its sales is also saved under a different card
HELD_WORDS = "words"                  # looked up before its printing's words were read from the source column too
HELD_SAME_ART = "same-art"            # a sibling shares its artwork AND its title words: no sale can be proven
HELD_UNPROVEN = "unproven"            # sales matched the title, none of their photos proved the artwork


def _tp():
    import top_pick as tp             # lazy: top_pick imports this file
    return tp


def _ec():
    import ebay_comps as ec
    return ec


def printing_words(ver, src, ename, num):
    """The words a title uses for one Japanese catalogue printing, as the frozenset every title is read into
    (top_pick.version_of): from its version and source columns and the brackets of the English printing it is matched
    to. THE reading: the sold-prices job's sale check, the board's live checks, checked sold prices and the Deal
    Checker's table all key a printing by this."""
    tp = _tp()
    brackets = " ".join(v for v in re.findall(r"\(([^)]*)\)", ename or "") if not re.fullmatch(r"\s*\d+\s*", v))
    tags = set(tp.version_of(f"{ver or ''} {src or ''} {brackets}", num))
    if tags & tp.df.IMPLY_AA:
        tags.discard("aa")
    return frozenset(tags)


def title_fits(said, mine, others):
    """Do a title's words (`said`) put it on the printing whose words are `mine`, given the words of the number's
    other printings? Yes when they are the same words; or when the title says LESS and what it says fits no other
    printing (a number with one printing is that printing whatever the title leaves out; "promo" alone is the one
    promo). A title that says less and could also be a sibling is never this card on its words."""
    said, mine = frozenset(said), frozenset(mine)
    if said == mine:
        return True
    return said < mine and not any(said <= frozenset(o) for o in others)


def versions(jp, catalog):
    """NUMBER -> [(app key, sorted version words)] for every Japanese card in the catalogue: what a TITLE would say.
    The words come from the version and source columns ("Promo", "Flagship Battle Oct 2025 Top 8 prize") and the
    brackets of the English printing it's matched to ("(SP)", "(Manga)"), read by top_pick.version_of, the function
    listing titles and live sold checks are read with. (Moved here from checked_sold.py, unchanged.)"""
    tp = _tp()
    en = {str(c[0]): c[3] or "" for c in (catalog.get("cards") or [])}
    out = {}
    for r in jp.get("cards") or []:
        cid, _g, num, _name, _r, _jn, enid, _eg, ver, src = (list(r) + [None] * 10)[:10]
        if not cid or not num:
            continue
        tags = sorted(printing_words(ver, src, en.get(str(enid), "") if enid else "", num))
        out.setdefault(str(num).upper(), []).append(("j:" + str(cid), tags))
    return out


Resolution = collections.namedtuple("Resolution", "key how why candidates")
Resolution.__doc__ = """key: the catalogue printing, or None. how: 'words' (the only printing with those words) |
'only-fit' (the title says less, and fits no other printing) | 'only-parallel' (the title says parallel and the number
has one) | 'picture' (the photo's printing, not contradicted by the title). why (when key is None): 'multiple' | 'nomatch' | 'conflict'. candidates: the printings it could be."""


class Catalogue:
    """The printings of every number, built once from market_catalog.json and jp_catalog.json."""

    def __init__(self, cat, jp):
        ec, tp = _ec(), _tp()
        cat, jp = cat or {}, jp or {}
        self.jpc = ec.jp_cards(jp, cat)
        self.targets = ec.targets(cat, self.jpc)
        # twins: the same signature the sale title check uses (ebay_comps.sale_why): version words + chase words
        groups = collections.defaultdict(list)
        for k, t in self.targets.items():
            if t.get("num") and not t.get("don") and not t.get("extra"):
                groups[(t["lang"], t["num"], t["tags"], frozenset(tp._chase_words(t.get("ref") or "")))].append(k)
        # (targets() marks "twin" only where the price rule can't split the siblings: see ebay_comps.targets)
        self.twins = {k: tuple(o for o in ks if o != k) for ks in groups.values() if len(ks) > 1 for k in ks
                      if self.targets[k].get("twin")}
        self.ja = {num: [(k, frozenset(t)) for k, t in vs] for num, vs in versions(jp, cat).items()}
        # ...and the printings a LISTING title can't tell apart (the words resolve() goes by). The two readings differ
        # for a few cards (a source column the sale check doesn't read), and a card is a twin under either.
        for num, vs in self.ja.items():
            by = collections.defaultdict(list)
            for k, t in vs:
                by[t].append(k)
            for ks in by.values():
                for k in ks if len(ks) > 1 else ():
                    self.twins[k] = tuple(sorted(set(self.twins.get(k, ())) | {o for o in ks if o != k}))
        self.en = {}                  # NUMBER -> [(app key, version words)] as the deals feed reads English titles
        import ebay_value as ev
        for num, rows in ev.catalog_index(cat).items():
            self.en[str(num).upper()] = [(k, frozenset(tags)) for tags, _m, k, _n in rows]

    def needs_proof(self, key):
        """Does this card have a sibling its sales can't be told from by title?"""
        return str(key or "").split("|")[0] in self.twins

    def _parallels(self, num):
        """The non-base, non-reprint printings of a Japanese number that Bandai itself lists as "Parallel"."""
        base = "j:" + num
        fancy = [k for k, _t in self.ja.get(num, []) if k != base and not re.search(r"_r\d+$", k)]
        return fancy if all(str((self.jpc.get(k) or ("", "", ""))[2]).startswith("Parallel") for k in fancy) else []

    def resolve(self, lang, num, tags, picture=None):
        """The one catalogue printing for these title words (see Resolution). picture: the catalogue key a photo
        matched exactly (its artwork and no other printing's), when there is one."""
        num, tags = str(num or "").upper(), frozenset(tags or ())
        vs = (self.ja if lang == "ja" else self.en).get(num, [])
        base = ("j:" + num) if lang == "ja" else None
        exact = [k for k, t in vs if t == tags]
        if picture:
            mine = dict(vs).get(picture)
            if mine is None:
                return Resolution(None, None, "conflict", tuple(exact))
            # the title must not contradict the photo: the printing's own words, fewer of them, or the bare
            # "parallel" sellers use for any non-base Japanese printing. A title with no words is the base card.
            fits = tags == mine or (tags and tags <= mine) or (lang == "ja" and tags == {"aa"} and picture != base)
            if fits and (tags or lang != "ja" or picture == base):
                return Resolution(picture, "picture", None, tuple(exact))
            return Resolution(None, None, "conflict", tuple(exact))
        r = by_words(vs, tags, base)
        if r.key or r.why == "multiple":
            return r
        if lang == "ja" and tags == {"aa"}:
            fancy = self._parallels(num)
            if len(fancy) == 1:
                return Resolution(fancy[0], "only-parallel", None, tuple(fancy))
            if fancy:
                return Resolution(None, None, "multiple", tuple(fancy))
        return Resolution(None, None, "nomatch", ())

    def listing(self, x):
        """resolve() for a deals-feed listing: its title's words (or vtags) and its photo's exact printing (pcheck.k)."""
        tp = _tp()
        if x.get("title"):
            tags = tp.version_of(x.get("title"), x.get("num"))
        else:
            tags = frozenset(x.get("vtags") or ())
        return self.resolve(x.get("lang"), x.get("num"), tags, (x.get("pcheck") or {}).get("k"))


def by_words(vs, tags, base=None):
    """The printing among vs = [(key, words)] that a title with these words is, going by words alone (Resolution).
    base: the number's own base card's key (Japanese), the only printing a title with no words may be when one
    printing has no words."""
    tags = frozenset(tags or ())
    vs = [(k, frozenset(t)) for k, t in vs]
    exact = [k for k, t in vs if t == tags]
    if len(exact) == 1:
        # no version words is the least a title can say: only ever the number's own base card (never a reprint id
        # that happens to be the one product with no words)
        if base and not tags and exact[0] != base:
            return Resolution(None, None, "nomatch", ())
        return Resolution(exact[0], "words", None, tuple(exact))
    if len(exact) > 1:
        return Resolution(None, None, "multiple", tuple(exact))
    # the title says less than any printing's words: the one printing it still fits (title_fits)
    fewer = [k for k, t in vs if tags < t]
    if len(fewer) == 1:
        return Resolution(fewer[0], "only-fit", None, tuple(fewer))
    return Resolution(None, None, "multiple" if fewer else "nomatch", tuple(fewer))


_CACHE = {}


def load(here=HERE):
    """The Catalogue for the files in `here` (built once per folder and file dates)."""
    paths = [os.path.join(here, n) for n in ("market_catalog.json", "jp_catalog.json")]
    stamp = tuple(os.path.getmtime(p) if os.path.exists(p) else 0 for p in paths)
    hit = _CACHE.get(here)
    if hit and hit[0] == stamp:
        return hit[1]

    def read(p):
        try:
            return json.load(open(p, encoding="utf-8"))
        except (OSError, ValueError):
            return {}
    c = Catalogue(read(paths[0]), read(paths[1]))
    _CACHE[here] = (stamp, c)
    return c


# ---------------------------------------------------------------- the guard
def priced(e):
    return isinstance(e, dict) and not e.get("none") and e.get("median") is not None


def _sale_id(s):
    m = re.search(r"/itm/(?:[^/?]*/)?(\d{9,})", str((s or {}).get("url") or ""))
    return m.group(1) if m else ""


def shared_sales(items):
    """{eBay item number: sorted card keys} for every sale saved under two or more DIFFERENT cards ('t:1' and
    't:1|PSA 10' are one card)."""
    by = collections.defaultdict(set)
    for k, e in (items or {}).items():
        if not priced(e):
            continue
        for s in e.get("sales") or []:
            i = _sale_id(s)
            if i:
                by[i].add(str(k).split("|")[0])
    return {i: sorted(ks) for i, ks in by.items() if len(ks) > 1}


def guard(items, catl):
    """(safe, held). safe: the entries anything may read. held: {key: why} for priced entries that can't be shown or
    used: a card with twins whose entry has no proof, or an entry sharing a sale with a different card that has a
    number (sealed products and custom items have no printing to protect and are only reported by audit())."""
    safe, held = {}, {}
    cards = catl.targets
    shared = set()
    # Even an exact-proof flag cannot assign one transaction to two printings.
    proofs = collections.defaultdict(set)
    for key, entry in (items or {}).items():
        if priced(entry) and entry.get("xp"):
            for sale in entry.get("sales") or []:
                item = _sale_id(sale)
                if item:
                    proofs[item].add(str(key).split("|")[0])
    conflicting = {k for keys in proofs.values() if len(keys) > 1 for k in keys}
    for ks in shared_sales(items).values():
        if sum(1 for k in ks if (cards.get(k) or {}).get("num")) >= 2:
            shared.update(k for k in ks if (cards.get(k) or {}).get("num"))
    # one pool of sales saved under two printings of a number, whatever their words (same middle price, same count,
    # same newest sale): neither is that pool's card
    pools = collections.defaultdict(list)
    for k, e in (items or {}).items():
        num = (cards.get(str(k)) or {}).get("num")
        if num and priced(e) and not e.get("xp"):
            pools[(str(k)[0], num, e.get("median"), e.get("count"), e.get("newest"))].append(k)
    for ks in pools.values():
        if len(ks) > 1:
            shared.update(ks)
    for k, e in (items or {}).items():
        base = str(k).split("|")[0]
        if priced(e) and not e.get("xp") and base in catl.twins:
            held[k] = HELD_TWINS
        elif priced(e) and (e.get("v") or 0) < ((cards.get(base) or {}).get("jv") or 0) and (cards.get(base) or {}).get("jv") == _ec().JP_WORDS_CHECK:
            held[k] = HELD_WORDS          # looked up when this printing's words were read differently
        elif priced(e) and (base in conflicting or (not e.get("xp") and base in shared)):
            held[k] = HELD_SHARED
        else:
            safe[k] = e
    return safe, held


# ---------------------------------------------------------------- proof from saved photo results
def proven_sales(key, entry, photos):
    """The entry's saved sales whose saved photo result (ebay_sold_checks.json: item -> {version key: matched points})
    proves this printing: its picture matched, and beat every other printing's by sold_photo.STRICT. A printing that
    shares its artwork with another scores level with it, so it can never pass."""
    import pick_photo
    import sold_photo as sp
    base, out = str(key).split("|")[0], []
    for s in (entry or {}).get("sales") or []:
        got = (photos or {}).get(_sale_id(s))
        scores = got[1] if got else None
        if not scores:
            continue
        mine = scores.get(base, 0)
        other = max([v for k, v in scores.items() if k != base] or [0])
        if mine >= pick_photo.MATCH and mine >= sp.STRICT * other:
            out.append(dict(s, ph=1))
    return out


def proven_entry(old, sales):
    """An entry rebuilt from proven sales only (the stats ebay_comps.summarize makes, from these sales alone)."""
    ec = _ec()
    fresh = ec.summarize([dict(s, units=1) for s in sales])
    keep = {f: old[f] for f in ("q", "at", "auto", "always", "sweep", "grade", "v") if f in old}
    return {**keep, **fresh, "v": max(old.get("v") or 0, ec.VERSION_CHECK), "xp": 1, "pv": len(sales)}


def marker(old, why):
    """What stays in place of a held entry: no price, the reason, and a "v" that puts the card first in the queue."""
    keep = {f: old[f] for f in ("q", "at", "auto", "always", "sweep", "grade") if f in old}
    return {**keep, "held": why, "n": int(old.get("count") or 0), "v": HELD_V}


def quarantine(items, catl, photos=None, old=None, now=None):
    """Move every held entry out of `items` (in place). Its saved sales that the photo results prove stay as a new,
    proven entry; otherwise a marker stays. Returns (the quarantine file's items, counts). old: the file's items from
    the last run (kept QUARANTINE_DAYS)."""
    now = now or time.time()
    day = dt.datetime.fromtimestamp(now, dt.timezone.utc).date().isoformat()
    cut = (dt.date.fromisoformat(day) - dt.timedelta(days=QUARANTINE_DAYS)).isoformat()
    kept = {k: v for k, v in (old or {}).items() if isinstance(v, dict) and str(v.get("held_on") or "") >= cut}
    _safe, held = guard(items, catl)
    n = {"held": len(held), "twins": 0, "shared": 0, "words": 0, "proven": 0, "priced": 0}
    for k, why in held.items():
        e = items[k]
        n[why] += 1
        sales = proven_sales(k, e, photos) if "|" not in str(k) and why != HELD_WORDS else []
        kept[k] = {"why": why, "held_on": day, "algo": ALGO, "entry": e}
        if sales:
            items[k] = proven_entry(e, sales)
            n["proven"] += 1
            n["priced"] += len(sales) >= MIN_PRICE_SALES
        else:
            items[k] = marker(e, why)
    return kept, n


def restore(items, kept):
    """ROLLBACK ONLY: put held evidence back where a marker (or an entry rebuilt from proven sales) still stands in
    its place, as it was before quarantine(). Returns how many were put back. An entry looked up again since (no
    marker, no "xp" from this file) is newer than the evidence and is left alone."""
    n = 0
    for k, q in (kept or {}).items():
        cur = items.get(k)
        if isinstance(q, dict) and isinstance(q.get("entry"), dict) and (cur is None or cur.get("held") or (cur.get("xp") and cur.get("at") == q["entry"].get("at"))):
            items[k] = q["entry"]
            n += 1
    return n


# ---------------------------------------------------------------- the audit (what the conflict monitor reads)
def audit(items, catl):
    """Everything that looks like two printings sharing evidence, without changing anything:
    pools (entries with the same search, median and count), shared sale ids, priced twins with no proof."""
    pools = collections.defaultdict(list)
    for k, e in (items or {}).items():
        if priced(e) and "|" not in str(k):
            pools[(e.get("q"), e.get("median"), e.get("count"))].append(k)
    pools = [sorted(ks) for ks in pools.values() if len(ks) > 1]
    shared = shared_sales(items)
    _safe, held = guard(items, catl)
    return {"algo": ALGO, "pools": pools, "pool_cards": sum(len(p) for p in pools),
            "shared_sales": shared, "shared_cards": sorted({k for ks in shared.values() for k in ks}),
            "held": held, "proven": sorted(k for k, e in (items or {}).items() if priced(e) and e.get("xp"))}


def _read(here, name, default):
    try:
        return json.load(open(os.path.join(here, name), encoding="utf-8"))
    except (OSError, ValueError):
        return default


def main(argv=None, here=HERE):
    argv = sys.argv[1:] if argv is None else argv
    ec, tp = _ec(), _tp()
    catl = load(here)
    out = _read(here, ec.OUT, {"items": {}})
    items = dict(tp.load_comps(here, raw=True).get("items") or {})
    a = audit(items, catl)
    print(f"{ALGO}: {len(items)} sold entries; {len(a['pools'])} pools covering {a['pool_cards']} cards; "
          f"{len(a['shared_sales'])} sales saved under 2+ cards ({len(a['shared_cards'])} cards); "
          f"{len(a['held'])} entries to hold; {len(a['proven'])} proven entries")
    if "--restore" in argv:                    # rollback: see audit/PRINTING_SAFETY.md
        n = restore(items, (_read(here, QUARANTINE, {}) or {}).get("items"))
        sweep = {k for k, e in items.items() if e.get("sweep")}
        cwd = os.getcwd()
        os.chdir(here)
        try:
            ec.save_split(out, items, sweep, ec.buckets(_read(here, "market_catalog.json", {}), _read(here, "jp_catalog.json", {})))
        finally:
            os.chdir(cwd)
        print(f"ROLLBACK: {n} held entries put back as they were. The guard in top_pick.load_comps still hides them "
              f"until the code is rolled back too.")
        return 0
    if "--apply" not in argv:
        return 0
    photos = (_read(here, "ebay_sold_checks.json", {}) or {}).get("photos") or {}
    cleaned, dropped = ec.clean_old(items, catl.targets)       # what the sold-prices job does first, on saved titles
    if cleaned or dropped:
        print(f"title checks: {cleaned} older entries cleaned to the sales that pass today's check, {dropped} dropped")
    kept, n = quarantine(items, catl, photos, (_read(here, QUARANTINE, {}) or {}).get("items"))
    with open(os.path.join(here, QUARANTINE), "w", encoding="utf-8") as f:
        json.dump({"updated": int(time.time()), "algo": ALGO, "items": kept}, f, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
    jp = _read(here, "jp_catalog.json", {})
    cat = _read(here, "market_catalog.json", {})
    sweep = {k for k, e in items.items() if e.get("sweep")}
    cwd = os.getcwd()
    os.chdir(here)
    try:
        ec.save_split(out, items, sweep, ec.buckets(cat, jp))
    finally:
        os.chdir(cwd)
    print(f"held {n['held']} entries ({n['twins']} with a twin printing, {n['shared']} sharing a sale with another card, "
          f"{n['words']} looked up before their printing words were read in full); "
          f"{n['proven']} kept on their photo-proven sales ({n['priced']} of them with {MIN_PRICE_SALES}+); "
          f"evidence kept in {QUARANTINE}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

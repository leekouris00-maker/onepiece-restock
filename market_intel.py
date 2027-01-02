"""Market intelligence for OneMate card pages (upgrade 6, 20 Dec 2026).

    python market_intel.py              add any new sales to the ledger, then rebuild market_intel/<set>.json
    python market_intel.py --dry        print a summary; write nothing
    python market_intel.py --backtest   check the value against what cards went on to sell for (prints; writes nothing)

Two folders, both committed like ebay_sold/ (no database, no API call, nothing paid):

  market_ledger/<set>.json   the permanent record of completed sales per exact printing. ebay_comps.py keeps only
                             the newest 5-10 sales of a card and forgets the rest at the next lookup; the ledger
                             keeps every sale it was ever shown, one row per eBay item. Rows are only ever added
                             (a later copy of a sale can add its photo match, nothing else changes).
  market_intel/<set>.json    what a card page shows, worked out once here by market_value.py: fair value for 7 / 30 /
                             90 days, confidence and its reasons, sales activity, movement, warnings and the newest
                             sales behind it. The app loads one small file per set when a card opens.

Sales reach the ledger two ways: ebay_comps.py hands over every sale it counted at lookup time (SALES_SINK), and
each build also reads the sales already saved in ebay_comps.json and ebay_sold/, so nothing depends on the hook.
A Japanese parallel's sales from before the 13 Dec version check (entries under "v" 3) mixed printings; the app
ignores them and so does the ledger.

Sealed products (2 Jan 2027): a search for a booster box also returns packs, cases, Japanese boxes and cards, and until
1 Jan their sales were saved unread. The ledger had 1,160 of them, and a booster box was valued at US$35 from "sales" of
US$15 to US$200. A sealed sale now counts only when its own title was read and passed (sealed_sales.py), remembered sale by
sale and per version of those rules. The old rows stay in the ledger as a record; nothing is valued from them.

DON!! cards (3 Jan 2027): the same, and for the same reason. They have no card number, so the title is all there is, and the
rules before ebay_comps.DON_CHECK 4 let in Japanese copies, other DON!! cards, decks and shoes.

Prices are US$ item prices as CompsAPI reports them (no postage); the app converts with the catalogue's rate, the
same way every other sold price is shown.
"""
import argparse
import datetime as dt
import json
import os
import re
import statistics
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import market_value as mv  # noqa: E402

LEDGER_DIR, OUT_DIR = "market_ledger", "market_intel"
OTHER = "other"               # cards with no set file (tracked odd cards, DON!! cards)
EVIDENCE = 12                 # newest sales listed per card in the app file
JP_VERSION_CHECK = 3          # same as ebay_comps.JP_VERSION_CHECK


def _load(path, default):
    try:
        with open(path, encoding="utf-8-sig") as f:
            return json.load(f)
    except (OSError, ValueError):
        return default


def _name(bucket):
    return re.sub(r"[^A-Za-z0-9_-]", "_", str(bucket)) + ".json"


def buckets(cat, jp):
    """card key -> set file name (the same split as ebay_sold/ and card_signals/)."""
    b = {"t:" + str(c[0]): str(c[1]) for c in cat.get("cards") or []}
    b.update({"j:" + str(r[0]): "jp-" + str(r[1]) for r in jp.get("cards") or []})
    return b


def versions(cat, jp):
    """card key -> how many printings share its card number in its language (1 = only one, nothing to mix up)."""
    nums, out = {}, {}
    for c in cat.get("cards") or []:
        if len(c) > 5 and c[5] == "card" and c[2]:
            nums.setdefault(("t", str(c[2]).upper()), []).append("t:" + str(c[0]))
    for r in jp.get("cards") or []:
        nums.setdefault(("j", str(r[0]).split("_")[0].upper()), []).append("j:" + str(r[0]))
    for keys in nums.values():
        for k in keys:
            out[k] = len(keys)
    return out


def trusted(key, entry, don=False):
    """Is this ebay_comps entry's printing match one the app itself shows? The same rules as the app's printing
    safety (market-app/src/printingSafety.js, displayableSale): looked up with the version check (v 2+); a DON!! card
    or a card outside TCGplayer (ids "x-...") only once looked up with its own title check (v 3, and not an old entry
    cleaned once, "dc"); a Japanese parallel only from the 13 Dec version check on (v 3). Anything else stays out of
    the ledger, so a price the card page has on hold can never come back as a market value."""
    base = str(key).split("|")[0]
    v = int(entry.get("v") or 0)
    if v < 2:
        return False
    if (don or base.startswith("t:x-")) and (v < 3 or entry.get("dc")):
        return False
    if base.startswith("j:") and "_p" in base and v < JP_VERSION_CHECK:
        return False
    return True


class Ledger:
    """market_ledger/: {"v": 1, "cards": {key: {"s": {item id: [day, price, offer, photo, first seen, grade, region]},
    (region, 1 Jan 2027: "US", "INT" = another eBay site, "AU" = eBay Australia; rows saved before that have six fields)
    "d": {day: that day's median}, "at": last lookup, "n90": the provider's 90-day count at that lookup}}}"""

    def __init__(self, here=HERE, cat=None, jp=None, today=None):
        self.here = here
        import printing_identity as identity
        import ebay_comps
        self.identity = identity.load(here)
        self.reworded = {k for k, t in self.identity.targets.items()
                         if k.startswith("j:") and t.get("jv") == ebay_comps.JP_WORDS_CHECK}
        self.words_version = ebay_comps.JP_WORDS_CHECK
        self.quarantine = (_load(os.path.join(here, "ebay_quarantine.json"), {}) or {}).get("items", {})
        self.dir = os.path.join(here, LEDGER_DIR)
        cat = cat if cat is not None else _load(os.path.join(here, "market_catalog.json"), {})
        jp = jp if jp is not None else _load(os.path.join(here, "jp_catalog.json"), {})
        self.bucket_of = buckets(cat, jp)
        import sealed_sales
        self.sealed_check = sealed_sales.checked
        self.sealed_field = f"sv{sealed_sales.CHECK}"     # new rules, new field: a sale has to pass the rules in force
        self.sealed = {"t:" + str(c[0]) for c in cat.get("cards") or [] if len(c) > 5 and c[5] == "sealed"}
        self.don_check, self.don_field = ebay_comps.DON_CHECK, f"dv{ebay_comps.DON_CHECK}"
        self.don_read = {k for k, t in ebay_comps.don_targets(cat or {}).items()}      # the DON!! cards whose titles can be checked
        self.don = {"t:" + str(c[0]) for c in cat.get("cards") or [] if len(c) > 5 and c[5] == "don"}
        self.today = mv.day_of(today) or dt.datetime.now(dt.timezone.utc).date()
        self.files, self.dirty, self.added = {}, set(), 0

    def read_field(self, key):
        """Where a card remembers which of its sales passed today's title rules, for products that have no card number to go
        by (sealed ones and DON!! cards). None: every other card, which has its own proof."""
        base = str(key).split("|")[0]
        return self.sealed_field if base in self.sealed else self.don_field if base in self.don_read else None

    def bucket(self, key):
        return self.bucket_of.get(str(key).split("|")[0], OTHER)

    def _file(self, b):
        if b not in self.files:
            self.files[b] = _load(os.path.join(self.dir, _name(b)), None) or {"v": 1, "cards": {}}
        return self.files[b]

    def card(self, key, make=False):
        cards = self._file(self.bucket(key))["cards"]
        if key not in cards and make:
            cards[key] = {"s": {}}
        return cards.get(key)

    def add(self, key, sales, grade=None, at=None, n90=None, days=None, exact=False, version=0, read=False):
        """Add sale rows (ebay_comps rows: url, price, sold, offer, grade, ph) under a printing key. Returns how many
        were new. A row without an eBay item number or a price isn't a record of anything and is skipped.
        read: these rows passed today's title rules for a product without a card number (read_field())."""
        field = self.read_field(key) if read else None
        key = f"{str(key).split('|')[0]}|{grade}" if grade and "|" not in str(key) else str(key)
        c = self.card(key, make=True)
        new = 0
        if field and field not in c:
            # the day medians and the count saved so far came from sales nobody had read
            c[field] = {}
            c.pop("d", None), c.pop("n90", None)
            self.dirty.add(self.bucket(key))
        for raw in sales or []:
            s = mv.norm_sale(raw)
            if not s or not s["id"]:
                continue
            # Evidence belongs to an item, never to all historical sales of a card.
            base = key.split("|")[0]
            if exact and s["ph"] and self.identity.needs_proof(base):
                self._record(key, c, "exact", s["id"])
            if base in self.reworded and version >= self.words_version:
                self._record(key, c, "words", s["id"])
            if field:
                self._record(key, c, field, s["id"])
            row = c["s"].get(s["id"])
            if row:
                if s["ph"] and not row[3]:
                    row[3] = 1
                    self.dirty.add(self.bucket(key))
                # where it was sold is filled in when a later lookup says so; "AU" is the more exact answer and is kept
                if s.get("region") and (len(row) < 7 or (row[6] != s["region"] and row[6] != "AU")):
                    while len(row) < 6:
                        row.append("RAW")
                    row[6:] = [s["region"]]
                    self.dirty.add(self.bucket(key))
                continue
            c["s"][s["id"]] = [s["day"].isoformat() if s["day"] else "", s["price"], int(s["offer"]), int(s["ph"]),
                               self.today.isoformat(), s["grade"]] + ([s["region"]] if s.get("region") else [])
            new += 1
        d = (days or {})
        first = mv.day_of(d.get("from"))
        if first and isinstance(d.get("p"), list):
            dm = c.setdefault("d", {})
            for off, price in d["p"]:
                try:
                    day = (first + dt.timedelta(days=int(off))).isoformat()
                    if dm.get(day) != float(price):
                        dm[day] = float(price)
                        self.dirty.add(self.bucket(key))
                except (TypeError, ValueError):
                    continue
        if at and str(at) > str(c.get("at") or ""):
            c["at"] = str(at)
            if n90 is not None:
                c["n90"] = int(n90)
            self.dirty.add(self.bucket(key))
        if new:
            self.added += new
            self.dirty.add(self.bucket(key))
        return new

    def _record(self, key, card, field, item):
        dates = card.setdefault(field, {})
        if item not in dates:
            dates[item] = self.today.isoformat()
            self.dirty.add(self.bucket(key))

    def sink(self, key, grade, keep):
        """ebay_comps.SALES_SINK: every sale counted for a card at lookup time (not only the newest ten)."""
        # The live sale check marks strict artwork wins individually.
        for sale in keep:
            self.add(key, [sale], grade=grade, exact=sale.get("exact") == 1, version=self.words_version,
                     read=True)                      # ebay_comps.py hands over sales after the title check

    def absorb(self):
        """Read the sales already saved for the app (ebay_comps.json and ebay_sold/). Safe to repeat."""
        skipped = 0
        import printing_identity as identity
        photos = None
        srcs = [(_load(os.path.join(self.here, "ebay_comps.json"), {}) or {}).get("items") or {}]
        sold = os.path.join(self.here, "ebay_sold")
        for f in sorted(os.listdir(sold)) if os.path.isdir(sold) else []:
            if f.endswith(".json"):
                srcs.append((_load(os.path.join(sold, f), {}) or {}).get("items") or {})
        for items in srcs:
            for key, e in items.items():
                if not isinstance(e, dict) or not e.get("at"):
                    continue
                if str(key).split("|")[0] in self.don_read and int(e.get("v") or 0) < self.don_check:
                    skipped += 1                          # its titles were read under older rules
                    continue
                if not trusted(key, e, str(key).split("|")[0] in self.don):
                    # Some rebuilt parallel entries retained the old version number.
                    # Only recover individual sales independently confirmed by saved artwork scores.
                    if key.startswith("j:") and e.get("xp") and self.identity.needs_proof(key) and "|" not in key:
                        if photos is None:
                            photos = (_load(os.path.join(self.here, "ebay_sold_checks.json"), {}) or {}).get("photos", {})
                        proven = identity.proven_sales(key, e, photos)
                        if proven:
                            self.add(key, proven, at=e["at"], exact=True)
                            continue
                    skipped += 1
                    continue
                sealed = str(key).split("|")[0] in self.sealed
                if sealed and not self.sealed_check(e):  # looked up before its titles were read, or under older rules
                    skipped += 1
                    continue
                if "sales" not in e:                     # a compact price-only copy (Japanese sweep): the set file has the sales
                    continue
                self.add(key, e.get("sales"), at=e.get("at"), n90=e.get("count"), days=e.get("days"),
                         exact=e.get("xp") == 1, version=int(e.get("v") or 0), read=True)
        return skipped

    def load_all(self):
        if os.path.isdir(self.dir):
            for f in os.listdir(self.dir):
                if f.endswith(".json"):
                    self._file(f[:-5])
        return self

    def keys(self):
        return [k for f in self.files.values() for k in f["cards"]]

    def rows(self, key):
        """A card's sales as engine rows."""
        c = self.card(key) or {"s": {}}
        return [{"id": i, "price": r[1], "day": mv.day_of(r[0]), "offer": bool(r[2]), "ph": bool(r[3]),
                 "grade": r[5] if len(r) > 5 else "RAW", "seen": r[4], "src": "compsapi",
                 "region": r[6] if len(r) > 6 else None} for i, r in c["s"].items()]

    def eligible_rows(self, key):
        """Preserve the raw ledger. A generic photo match can include shared artwork."""
        base = key.split("|")[0]
        card = self.card(key) or {}
        if self.read_field(base):
            # Unread rows aren't doubtful sales of this product, they are mostly other products: not counted as
            # "ambiguous" (that would hold down the confidence of the checked ones for good), just not evidence.
            passed = card.get(self.read_field(base)) or {}
            rows = [r for r in self.rows(key) if r["id"] in passed]
            for r in rows:
                r["seen"] = max(r["seen"], passed[r["id"]])
            return rows, 0
        twin = self.identity.needs_proof(base)
        words = base in self.reworded
        held = self.quarantine.get(key, {})
        for raw in (held.get("entry") or {}).get("sales", []):
            item = mv.item_id(raw.get("url"))
            if item and item in card.get("s", {}):
                self._record(key, card, "held", item)
        rows = self.rows(key)
        kept = []
        for r in rows:
            item = r["id"]
            exact = card.get("exact", {}).get(item) if twin else None
            checked = card.get("words", {}).get(item) if words else None
            if (twin and not exact) or (words and not checked):
                continue
            if item in card.get("held", {}) and not (exact or checked):
                continue
            r["seen"] = max(r["seen"], exact or "", checked or "")
            kept.append(r)
        return kept, len(rows) - len(kept)

    def tag(self, base, ids, region):
        """Say where sales already in the ledger were made (au_sales.py): every row of this printing (raw and each
        grade) whose eBay item number is in `ids` gets the region. Never adds a sale and never touches a price, so a
        lookup used only for this can't put another printing's sale here. Returns how many rows changed."""
        if region not in mv.REGIONS:
            return 0
        ids, n = {str(i) for i in ids}, 0
        base = str(base).split("|")[0]
        for key, c in self._file(self.bucket(base))["cards"].items():
            if key.split("|")[0] != base:
                continue
            for i in ids & c["s"].keys():
                row = c["s"][i]
                if len(row) > 6 and row[6] == region:
                    continue
                while len(row) < 6:
                    row.append("RAW")
                row[6:] = [region]
                n += 1
        if n:
            self.dirty.add(self.bucket(base))
        return n

    def save(self):
        os.makedirs(self.dir, exist_ok=True)
        for b in sorted(self.dirty):
            with open(os.path.join(self.dir, _name(b)), "w", encoding="utf-8") as f:
                json.dump(self.files[b], f, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
        n, self.dirty = len(self.dirty), set()
        return n


def grade_of(key):
    return str(key).split("|", 1)[1] if "|" in str(key) else "Raw"


def resolved(ledger):
    """({key: rows that stay}, {key: ambiguous count}) across every printing in the ledger."""
    candidates, excluded = {}, {}
    for key in ledger.keys():
        candidates[key], excluded[key] = ledger.eligible_rows(key)
    # A held sibling is still a competing identity. Its removal alone must
    # never upgrade an unverified duplicate on another printing to a match.
    held_by = {}
    for key, rows in candidates.items():
        if excluded[key]:
            ids = {s["id"] for s in rows}
            for item in ledger.card(key)["s"].keys() - ids:
                held_by.setdefault(item, set()).add(key.split("|")[0])
    for key, rows in candidates.items():
        base = key.split("|")[0]
        candidates[key] = [s for s in rows if s["ph"] or not (held_by.get(s["id"], set()) - {base})]
        excluded[key] += len(rows) - len(candidates[key])
    keep, ambiguous = mv.resolve_shared(candidates)
    return keep, {k: ambiguous[k] + excluded[k] for k in keep}


def snapshot(key, rows, ambiguous, asof, meta=None, n_versions=1, supply=None, seen_by=None):
    """One printing's full picture as of a date. seen_by: only sales the ledger had been shown by that date count
    (used for point-in-time records, so a later lookup can't leak into an earlier valuation)."""
    asof = mv.day_of(asof)
    meta = meta or {}
    if ambiguous:
        # Historical daily medians and provider counts may include the withheld sales.
        meta = {"at": meta.get("at")}
    if seen_by is not None:
        rows = [r for r in rows if str(r.get("seen") or "") <= mv.day_of(seen_by).isoformat()]
    val = mv.valuation(rows, asof, grade_of(key), ambiguous)
    looked = mv.day_of(str(meta.get("at") or "")[:10])
    lookup_age = (asof - looked).days if looked and looked <= asof else None
    listings = ask_low = None
    if supply:
        last = supply[-1]
        if len(last) > 1 and isinstance(last[0], int) and 0 <= asof.toordinal() - last[0] <= 5:
            listings, ask_low = last[1], (last[2] if len(last) > 2 else None)
    conf = mv.confidence(val, n_versions, lookup_age)
    liq = mv.liquidity(val, meta.get("n90") if lookup_age is not None and lookup_age <= 90 else None, lookup_age, listings)
    mom = mv.momentum(val, sorted((meta.get("d") or {}).items()))
    return {"val": val, "conf": conf, "liq": liq, "mom": mom, "lookup_age": lookup_age, "ask_low_aud": ask_low}


def compact(key, snap, fx):
    """The app's copy of a snapshot (US$ like the other sold-price files; ask prices are A$ in supply_history)."""
    val, conf, liq, mom = snap["val"], snap["conf"], snap["liq"], snap["mom"]
    v = val["value"]
    ask_usd = snap["ask_low_aud"] / fx if snap["ask_low_aud"] and fx else None
    warn = mv.warnings(val, mom, ask_usd)
    win = {d: ({k: w[k] for k in ("n", "median", "estimate", "low", "high", "range_kind", "iqr", "dispersion", "min", "max")} if w else None)
           for d, w in val["windows"].items()}
    out = {"ok": val["ok"], "w": win, "n": val["counts"], "last": val["last"], "age": val["age"],
           "conf": {k: conf[k] for k in ("score", "band", "label", "why", "cap")},
           "liq": {k: liq[k] for k in ("n30", "n90", "held90", "partial", "at_least", "gap", "since", "code", "label", "listings")},
           "mom": {"c": {d: (c["pct"] if c else None) for d, c in mom["change"].items()}, "code": mom["code"], "label": mom["label"],
                   "basis": mom["basis"], "vol": mom["volatility"], "hi": mom["high"], "lo": mom["low"],
                   "days": mom["history_days"], "act": mom["activity"]},
           "warn": warn, "looked": snap["lookup_age"],
           "sc": mv.scenarios(val),
           "ev": [[s["day"].isoformat(), s["price"], int(s["offer"]), int(s["ph"]), s["id"]] for s in val["completed"][:EVIDENCE]]}
    if not v and val["priced"]:
        out["observations"] = [[s["day"].isoformat(), s["price"]] for s in val["priced"]]
    if ask_usd and v:
        out["ask"] = {"low": round(ask_usd, 2), "gap": round((ask_usd - v["median"]) / v["median"] * 100, 1)}
    return out


def build(here=HERE, today=None, ledger=None, log=print, write=True):
    cat = _load(os.path.join(here, "market_catalog.json"), {})
    jp = _load(os.path.join(here, "jp_catalog.json"), {})
    today = mv.day_of(today) or dt.datetime.now(dt.timezone.utc).date()
    ledger = ledger or Ledger(here, cat, jp, today).load_all()
    skipped = ledger.absorb()
    nver = versions(cat, jp)
    supply = _load(os.path.join(here, "supply_history.json"), {}) or {}
    fx = float((cat.get("meta") or {}).get("fx") or 0) or None
    keep, amb = resolved(ledger)
    files, stats = {}, {"cards": 0, "valued": 0, "ambiguous": sum(amb.values()), "bands": {}, "liq": {}}
    for key in sorted(keep):
        meta = ledger.card(key) or {}
        field = ledger.read_field(key)
        if field and field not in meta:
            stats["unread"] = stats.get("unread", 0) + 1     # nothing known about it: say nothing, not "rarely traded"
            continue
        snap = snapshot(key, keep[key], amb.get(key, 0), today, meta, nver.get(key.split("|")[0], 1), supply.get(key))
        if not snap["val"]["completed"] and snap["lookup_age"] is None and not amb.get(key):
            continue
        e = compact(key, snap, fx)
        files.setdefault(ledger.bucket(key), {})[key] = e
        stats["cards"] += 1
        stats["valued"] += e["ok"]
        stats["bands"][e["conf"]["band"]] = stats["bands"].get(e["conf"]["band"], 0) + 1
        stats["liq"][e["liq"]["code"]] = stats["liq"].get(e["liq"]["code"], 0) + 1
    if write:
        saved = ledger.save()
        out = os.path.join(here, OUT_DIR)
        os.makedirs(out, exist_ok=True)
        names = set()
        for b, items in files.items():
            names.add(_name(b))
            body = {"updated": today.isoformat(), "fx": fx, "engine": mv.ENGINE_VERSION, "min_sales": mv.MIN_SALES, "items": items}
            text = json.dumps(body, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
            path = os.path.join(out, _name(b))
            old = _load(path, None)
            if old is None or {**old, "updated": None} != {**body, "updated": None}:      # no commit when only the date moved
                with open(path, "w", encoding="utf-8") as f:
                    f.write(text)
        for f in os.listdir(out):
            if f.endswith(".json") and f not in names:
                os.remove(os.path.join(out, f))
        log(f"ledger: {ledger.added} new sale(s), {saved} file(s) saved")
    log(f"market intel: {stats['cards']} printing(s), {stats['valued']} with a value, "
        f"{stats['ambiguous']} sale record(s) left out for uncertain printing, "
        f"{skipped} source entr{'ies' if skipped != 1 else 'y'} not trusted, "
        f"{stats.get('unread', 0)} sealed product(s) and DON!! card(s) waiting for a checked lookup")
    log("  confidence: " + ", ".join(f"{k} {v}" for k, v in sorted(stats["bands"].items())))
    log("  activity: " + ", ".join(f"{k} {v}" for k, v in sorted(stats["liq"].items())))
    return stats


def backtest(here=HERE, ledger=None, log=print, horizon=30):
    """Every printing with enough history: the value at past dates against the next `horizon` days of sales.
    Prints what it finds, including how thin the sample is. Nothing here is a promise about accuracy."""
    ledger = ledger or Ledger(here).load_all()
    ledger.absorb()
    keep, _amb = resolved(ledger)
    rows, observed = [], []
    for key, sales in keep.items():
        for r in mv.backtest(sales, grade_of(key), horizon=horizon, known_through=ledger.today):
            observed.append(dict(r, key=key))
        for r in mv.backtest(sales, grade_of(key), horizon=horizon):
            rows.append(dict(r, key=key))
    cards = len({r["key"] for r in rows})
    log(f"backtest ({horizon}-day horizon): {len(rows)} checkpoint(s) on {cards} printing(s) out of {len(keep)} in the ledger")
    log("  Historical replay uses sale dates. Checkpoints can overlap and include sales learned later.")
    live = {"n": len(observed), "cards": len({r["key"] for r in observed})}
    if observed:
        live.update(bias=statistics.median(r["error"] for r in observed),
                    median_abs_error=statistics.median(abs(r["error"]) for r in observed))
        log(f"  First-seen replay: {live['n']} mature checkpoints, signed error {live['bias']:+.1f}%, absolute error {live['median_abs_error']:.1f}%")
    else:
        log("  First-seen replay: no mature checkpoints. There is no forward accuracy estimate yet.")
    if not rows:
        log("  not enough history yet: a checkpoint needs 3+ confirmed sales before a date and 3+ in the days after it")
        return {"n": 0, "cards": cards, "first_seen": live}
    err = sorted(abs(r["error"]) for r in rows)
    per_card = [statistics.median(r["error"] for r in rows if r["key"] == k) for k in {r["key"] for r in rows}]
    out = {"n": len(rows), "cards": cards, "first_seen": live, "card_bias": statistics.median(per_card), "median_abs_error": statistics.median(err),
           "within_10": sum(1 for e in err if e <= 10), "within_20": sum(1 for e in err if e <= 20),
           "median_abs_error_plain_median": statistics.median(sorted(abs(r["error_median"]) for r in rows)),
           "bias": statistics.median(r["error"] for r in rows), "bands": {}}
    log(f"  recency-weighted estimate: median absolute error {out['median_abs_error']:.1f}% "
        f"(plain median: {out['median_abs_error_plain_median']:.1f}%), median signed error {out['bias']:+.1f}%")
    log(f"  Median signed error with one vote per printing: {out['card_bias']:+.1f}%")
    log(f"  within 10%: {out['within_10']} of {len(rows)}; within 20%: {out['within_20']} of {len(rows)}")
    for r in rows:
        out["bands"].setdefault(mv.band(r["score"])[0], []).append(abs(r["error"]))
    for code, errs in sorted(out["bands"].items()):
        log(f"  confidence {code}: {len(errs)} checkpoint(s), median absolute error {statistics.median(errs):.1f}%")
        out["bands"][code] = {"n": len(errs), "median_abs_error": statistics.median(errs)}
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry", action="store_true")
    ap.add_argument("--backtest", action="store_true")
    a = ap.parse_args()
    if a.backtest:
        backtest()
        return 0
    build(write=not a.dry)
    return 0


if __name__ == "__main__":
    sys.exit(main())

"""Final Top Pick check. Discovery prices are never proof of a particular printing."""
import datetime as dt
import math
import re
import statistics
import time
from urllib.parse import urlsplit

import market_value as mv
import pick_photo
import art_match
import deal_finder as df
import ebay_comps as ec
import ebay_watch as ew
import sold_photo
import top_pick as tp


def image_url(value):
    if isinstance(value, dict):
        value = value.get("imageUrl") or value.get("url")
    url = urlsplit(str(value or ""))
    if url.scheme == "https" and (url.hostname or "").endswith(".ebayimg.com"):
        return value


def exact_picture(result):
    keys = art_match.shown(result)
    names = result.get("names") or {}
    if len(keys) == 1 and keys[0] in names and result.get("compared") == len(names):
        return keys[0]


def raw_title(title, num):
    return (df.card_numbers(title) == {num} and not tp.red_flag(title)
            and not any(rx.search(df._plain(title)) for rx in (df.GRADED, df.LOTS, df.DAMAGED, df.FAKES))
            and not re.search(r"\b(?:sgc|slabs?|signed|autograph|\d+\s*cards|lot|bundle)\b", title, re.I))


def single_language(title, lang, language, fields=()):
    # Treat disagreement and a language inferred only from seller location as unresolved.
    stated, source = language(title, "")
    if source != "guess" and stated != lang:
        return False
    for a in fields:
        if str(a.get("name", "")).lower().strip() in ("language", "card language"):
            if language(title, "", [a])[0] != lang:
                return False
    actual, by = language(title, "", fields)
    return actual == lang and by in ("title", "ebay")


def sold_row(it, x, language, today):
    card = it.get("card") or {}
    title = str(it.get("title") or "")
    iid = sold_photo.item_id(it)
    if not re.fullmatch(r"\d{9,15}", iid) or iid in str(x["id"]).split("|"):
        return
    # 20 Dec 2026: an accepted best offer is not a price anybody is known to have paid, so it can't value a pick.
    # The same rule as the card pages' value (market_value.split). The sold search still asks for them (best_offer=1)
    # so they can be seen and left out here, not silently mixed in.
    if it.get("best_offer") or it.get("offer") or it.get("accepted_offer"):
        return
    if card.get("graded") not in (False, 0) or card.get("grader") or card.get("grade"):
        return
    if sold_photo.card_reason(it, x) or not raw_title(title, x["num"]):
        return
    if not single_language(title, x["lang"], language):
        if not (card.get("language") == x["lang"] and language(title, "")[1] == "guess"):
            return
    if tp.version_of(title, x["num"]) != tp.version_of(x["title"], x["num"]):
        return
    if str(it.get("units_sold", 1)) != "1":
        return
    price = it.get("price")
    currency = (price.get("currency") if isinstance(price, dict) else None) or it.get("currency") or "USD"
    usd = tp._price(price)
    if currency != "USD" or not usd or not math.isfinite(usd) or usd <= 0:
        return
    try:
        day = dt.date.fromisoformat(str(it.get("last_sold") or it.get("sold") or "")[:10])
    except ValueError:
        return
    age = (today - day).days
    url = image_url(it.get("image"))
    seller = it.get("seller")
    if isinstance(seller, dict):
        seller = seller.get("username") or seller.get("name")
    # 20 Dec 2026 (Lee): a sale with no seller named still counts. None of the 2,136 sales saved from that week's
    # sold checks carried one, so requiring it would have rejected every sale. When the seller IS named it is still
    # used: the listing's own seller is left out, and one seller counts once (see evaluate).
    seller = str(seller or "").strip().lower()
    if seller and seller == str(x.get("seller_id") or "").lower():
        return
    if url and 0 <= age <= 90:
        return (age, iid, usd, url, seller)


def market_snapshot(matched, today, fx):
    """What the pick's own sales say, worked out by the same engine as the card pages (market_value.py), frozen with
    the pick so the Top Pick card can show its evidence. matched: Evidence.evaluate's rows (age in days, eBay item,
    US$, seller), every one photo-matched to this printing, ungraded, one per transaction, offers already left out.
    Prices stay in US$ with the rate used (fx), like market_intel's files. Never raises into the pick: None instead."""
    try:
        sales = [mv.norm_sale(dict(id=r[1], price=r[2], day=today - dt.timedelta(days=r[0]), grade="Raw", ph=True))
                 for r in matched]
        val = mv.valuation(sales, today)
        conf = mv.confidence(val)
        keep = ("n", "median", "estimate", "low", "high", "range_kind")
        return dict(v=1, day=today.isoformat(), fx=fx, ok=val["ok"], age=val["age"], last=val["last"],
                    w={d: ({k: w[k] for k in keep} if w else None) for d, w in val["windows"].items()},
                    n=val["counts"]["confirmed"],
                    conf={k: conf[k] for k in ("score", "band", "label", "why", "cap")},
                    warn=mv.warnings(val), sc=mv.scenarios(val),
                    ev=[[s["day"].isoformat(), s["price"], s["id"]] for s in val["priced"]])
    except Exception:  # noqa: BLE001
        return None


class Evidence:
    def __init__(self, cat, jpc, comps, checked, api_key, language, limit, log=print, reserved=True):
        self.cat, self.jpc, self.comps = cat, jpc, comps
        self.checked, self.api_key, self.language = checked, api_key, language
        self.limit, self.log = limit, log
        # reserved: this run kept one sold search back for the final check (ebay_value.main); without it the
        # run's six are already spoken for, and the check waits for the next run
        self.reserved = reserved
        # Japanese number -> English name, so the search is worded like every other sold check (check_query)
        self.names = {}
        for row in (jpc or {}).values():
            if row[0] and row[1]:
                self.names.setdefault(str(row[0]).upper(), str(row[1]))
        self.card_names = {"t:" + str(c[0]): str(c[3]) for c in cat.get("cards") or [] if len(c) > 3}
        self.calls = self.photos = 0
        self.deadline = None
        self.refs = {}
        self.rows = tp.catalog_rows(cat)
        self.fx = float(cat.get("meta", {}).get("fx") or 0)

    def label(self, key):
        """A printing in words for the "why" lines members read: never the catalogue key itself."""
        row = self.jpc.get(key) if self.jpc else None
        if row:
            return f"{row[1]} {row[0]}" + (f" ({row[2]})" if row[2] else "") + ", Japanese"
        return self.card_names.get(key) or "This exact printing"

    def restore(self, old, now):
        # A failed high-ranking candidate must not monopolise the one search slot.
        self.checked["pick_retry"] = {k: v for k, v in (old.get("pick_retry") or {}).items()
                                      if isinstance(v, (float, int)) and now < v <= now + 7200}

    def defer(self, x, now):
        self.checked.setdefault("pick_retry", {})[x["id"]] = int(now + 7200)

    def deferred(self, x, now):
        return self.checked.get("pick_retry", {}).get(x["id"], 0) > now

    def picture(self, x, url):
        if not url or self.photos >= 16 or time.monotonic() >= self.deadline:
            return
        self.photos += 1
        def remaining():
            left = self.deadline - time.monotonic()
            if left < 1:
                raise TimeoutError("photo budget exhausted")
            return left

        result = art_match.check(dict(x, image=url), self.cat, self.jpc, refs=self.refs, log=self.log,
                                 fetch=lambda u: pick_photo._get(u, timeout=min(8, remaining())),
                                 run=lambda job: art_match._run(job, seconds=min(12, remaining())))
        return exact_picture(result)

    def evaluate(self, x, live, now):
        if self.deadline is None:
            self.deadline = time.monotonic() + 90
        full = live.get("item") or {}
        title = str(full.get("title") or "")
        fields = full.get("localizedAspects") or []
        if (full.get("itemId") != x["id"] or not raw_title(title, x["num"])
                or re.sub(r"[\[\]]", "", title).strip() != x["title"]
                or full.get("itemGroupHref") or full.get("itemGroupType")
                or not single_language(title, x["lang"], self.language, fields)):
            return "listing identity or language unresolved"
        if not live.get("search_ok") or not math.isfinite(self.fx) or self.fx <= 0:
            return "missing competitor search or exchange rate"
        availability = full.get("estimatedAvailabilities") or []
        if not availability or availability[0].get("estimatedAvailabilityStatus") not in ("IN_STOCK", "LIMITED_STOCK"):
            return "stock unconfirmed"
        cost = ew.cost(full, add_gst=True)
        if not cost or cost[1] is None or cost[3] != x["total"] or not (full.get("itemLocation") or {}).get("country"):
            return "delivered cost changed or incomplete"
        seller = full.get("seller") or {}
        if not seller.get("username") or seller["username"] != x.get("seller_id"):
            return "seller unavailable"
        if "FIXED_PRICE" not in (full.get("buyingOptions") or []):
            return "not fixed price"
        condition = str(full.get("condition") or "").lower()
        if not re.search(r"\b(ungraded|raw|near mint|mint)\b", condition) or re.search(r"(?<!un)graded|damaged|played|poor", condition):
            return "raw condition unresolved"
        url = image_url(full.get("image"))
        key = self.picture(x, url)
        if not key or (x.get("card") and key != x["card"]):
            return "missing, ambiguous or conflicting artwork"
        if x["lang"] == "ja" and not key.startswith("j:"):
            return "Japanese product mismatch"
        if x["lang"] == "en" and key != x.get("card"):
            return "English product mismatch"
        today = dt.datetime.fromtimestamp(now, dt.timezone.utc).date()
        used = self.checked["used"]
        if (not self.api_key or not self.reserved or self.calls or used[1] >= self.limit or used[0] != today.isoformat()
                or time.monotonic() >= self.deadline):
            return "sold evidence budget unavailable"
        used[1] += 1
        self.calls += 1
        resp = ec.call("sold", self.api_key, q=tp.check_query(x, self.names)[:300], days=90,
                       cards=1, best_offer=1, graded="false", size=ec.SOLD_SIZE,
                       **({"lang": "ja"} if x["lang"] == "ja" else {}))
        if not resp.get("ok", True):
            return "sold lookup failed"
        rows = [sold_row(it, x, self.language, today) for it in resp.get("items") or []]
        seen, sellers, matched = set(), set(), []
        for row in sorted(r for r in rows if r):
            age, iid, usd, photo, who = row
            if iid in seen or (who and who in sellers):
                continue
            seen.add(iid)
            if self.picture(x, photo) == key:
                if who:
                    sellers.add(who)
                matched.append((age, iid, usd, who))
        current = dict(x, price=cost[0], post=cost[1], gst=cost[2], image=url,
                       seller=[seller.get("feedbackPercentage"), seller.get("feedbackScore")],
                       where=(full["itemLocation"]["country"] if full["itemLocation"]["country"] != "JP" else "Japan"),
                       lang_by=self.language(title, "", fields)[1])
        # Broad asking groups cannot establish a Japanese printing's value.
        if x["lang"] == "ja":
            current.update(ref_n=0, ref_p25=None, ref=None, ask_med=None)
        else:
            current["ref"] = round(self.rows[key][0] * self.fx, 2)
        reason = "insufficient independent photo-matched sales"
        for tier, rules in tp.TIERS.items():
            recent = [r for r in matched if r[0] <= rules["sold_days"]]
            if len(recent) < rules["min_sold"]:
                continue
            prices = [r[2] * self.fx for r in recent]
            lo, hi = tp._quartiles(prices)
            proof = dict(median=round(statistics.median(prices), 2), n=len(prices),
                         p25=round(lo, 2), p75=round(hi, 2), src="photo")
            score, facts = tp.assess(current, tier, self.rows, self.comps, self.fx, now, exact_sales=proof)
            if score is None:
                reason = facts
                continue
            # Competing asks can veto a deal, never increase its price.
            if live.get("next") is not None and live["next"] < facts["worth"]:
                return "another seller may undercut the valuation"
            p = tp.make(tier, score, current, facts, now)
            named = sum(1 for r in recent if r[3])
            p.update(printing_key=key, sale_ids=[r[1] for r in recent], evidence_version=2, sellers_named=named)
            market = market_snapshot(matched, today, self.fx)     # shown on the pick; decides nothing
            if market:
                p["market"] = market
            if x["lang"] == "ja":
                p["ref"] = facts["sold"]
                p["ref_kind"] = "sold"
                p["ref_n"] = facts["sold_n"]
                if key in self.jpc:
                    row = self.jpc[key]
                    p["ref_name"] = " ".join(str(v) for v in row[1:3] if v)
            whose = " from different sellers" if named == len(recent) else ""
            p["why"].insert(0, f"{self.label(key)}: the photo matches our picture, and so do {len(recent)} sales{whose} in the last {rules['sold_days']} days")
            return p
        return reason

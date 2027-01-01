"""CompsAPI source test (1 Jan 2027): which of the service's other options hold One Piece sales worth adding to the
OneMate price. Run by hand (Actions > "CompsAPI source test" > Run workflow); nothing in the app reads its output.

    COMPSAPI_KEY=... python comps_probe.py [--dry]

What it asks, for a handful of cards OneMate already looks up (their saved search words, so the comparison is fair):
  ebay     the lookup as it is made today (2 cards), for the shape of an answer
  au       the same search on eBay Australia alone (site=AU), with the price in its own currency
  all      every other marketplace in one call (source=all: Mercari, TCGplayer, Goldin, Fanatics, PSA and the rest)
  one      TCGplayer and Mercari on their own (2 cards each)
  year     a year back instead of 90 days (2 cards): does this plan allow it
  active   live eBay listings (3 cards)
  offers   ten accepted Best Offer sales from the ledger by item number: the price eBay showed against the real one

It stops at MAX_REQUESTS counted requests (the service says how many each answer cost) and never starts with fewer
than MIN_LEFT lookups left this month. Writes comps_probe.json and prints a summary. The key is sent in a header and
is never printed.
"""
import argparse
import collections
import glob
import json
import os
import sys
import time
import urllib.parse

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import ebay_comps  # noqa: E402

MAX_REQUESTS = 45
MIN_LEFT = 500
PAUSE = 0.7
OUT = "comps_probe.json"


def _load(path, default=None):
    try:
        with open(path, encoding="utf-8-sig") as f:
            return json.load(f)
    except (OSError, ValueError):
        return default


def pick_cards(here=HERE):
    """Eight saved lookups: five English (dear, mid, cheap, and two that sell a lot), three Japanese that sell."""
    cat = _load(os.path.join(here, "market_catalog.json"), {}) or {}
    price = {"t:" + str(c[0]): c[6] for c in cat.get("cards") or [] if len(c) > 6 and c[5] == "card" and c[6]}
    en, ja = [], []
    for path in sorted(glob.glob(os.path.join(here, "ebay_sold", "*.json"))):
        for k, e in ((_load(path, {}) or {}).get("items") or {}).items():
            if "|" in k or e.get("held") or not e.get("q") or (e.get("count") or 0) < 8:
                continue
            if k.startswith("t:") and k in price:
                en.append((k, e["q"], e["count"], price[k]))
            elif k.startswith("j:"):
                ja.append((k, e["q"], e["count"], None))
    out = []

    def take(rows):
        for r in rows:
            if r[0] not in {x[0] for x in out}:
                out.append(r)
                return
    take(sorted((r for r in en if r[3] >= 300), key=lambda r: -r[2]))
    take(sorted((r for r in en if 60 <= r[3] < 300), key=lambda r: -r[2]))
    take(sorted((r for r in en if 10 <= r[3] < 30), key=lambda r: -r[2]))
    take(sorted(en, key=lambda r: -r[2]))
    take(sorted(en, key=lambda r: -r[2]))
    for _ in range(3):
        take(sorted(ja, key=lambda r: -r[2]))
    return [{"key": k, "q": q, "saved_count": n, "tcg_usd": p} for k, q, n, p in out]


def pick_offers(keys, here=HERE, n=10):
    """The newest accepted-offer sales in the ledger for these cards: [(item id, card key, day, price shown)]."""
    rows = []
    for path in glob.glob(os.path.join(here, "market_ledger", "*.json")):
        for k, card in ((_load(path, {}) or {}).get("cards") or {}).items():
            if k in keys:
                rows += [(str(i), k, r[0], r[1]) for i, r in (card.get("s") or {}).items() if len(r) > 2 and r[2] and str(i).isdigit()]
    return sorted(rows, key=lambda r: r[2], reverse=True)[:n]


def host(url):
    h = urllib.parse.urlparse(str(url or "")).netloc.lower()
    return h[4:] if h.startswith("www.") else h or "?"


def brief(resp, rows=4):
    """What matters from one answer, small enough to read."""
    items = resp.get("items") or []
    out = {k: resp.get(k) for k in ("ok", "error", "count", "count_before_filters", "no_results", "requests_counted", "days",
                                    "window", "plan_limit", "note", "source", "start_moved", "cached") if resp.get(k) is not None}
    out["returned"] = len(items)
    out["hosts"] = dict(collections.Counter(host(it.get("url")) for it in items).most_common(8))
    days = sorted(str(it.get("last_sold") or "")[:10] for it in items if it.get("last_sold"))
    if days:
        out["oldest"], out["newest"] = days[0], days[-1]
    out["row_fields"] = sorted({k for it in items[:20] for k in it})
    out["offers"] = sum(1 for it in items if it.get("best_offer"))
    out["sample"] = [{"title": str(it.get("title") or "")[:90], "price": it.get("price"), "native": [it.get("native_price"), it.get("native_currency")],
                      "sold": str(it.get("last_sold") or "")[:10], "offer": it.get("best_offer"), "us": it.get("us_sale"),
                      "host": host(it.get("url")), "id": it.get("item_id")} for it in items[:rows]]
    if resp.get("ids"):
        out["ids"] = resp["ids"]
    return out


class Probe:
    def __init__(self, key, call=None, pause=PAUSE, log=print):
        self.key, self.call, self.pause, self.log = key, call or ebay_comps.call, pause, log
        self.counted, self.calls, self.stopped = 0, [], False

    def ask(self, label, card, path="sold", **params):
        if self.stopped or self.counted >= MAX_REQUESTS:
            self.stopped = True
            return None
        resp = self.call(path, self.key, **params) or {}
        n = resp.get("requests_counted")
        self.counted += n if isinstance(n, (int, float)) else 1     # an answer that doesn't say is taken as one
        b = brief(resp)
        self.calls.append({"test": label, "card": card, "path": path, "params": params, "answer": b})
        self.log(f"  {label:<7} {str(card)[:18]:<18} {b.get('returned', 0):>3} rows  counted {n}  "
                 f"{b.get('error') or ''} {json.dumps(b.get('hosts') or {})}")
        time.sleep(self.pause)
        return resp


def run(key, here=HERE, dry=False, call=None, pause=PAUSE, log=print):
    cards = pick_cards(here)
    offers = pick_offers({c["key"] for c in cards}, here)
    log(f"{len(cards)} cards, {len(offers)} accepted offers to look up")
    for c in cards:
        log(f"  {c['key']}: {c['q']} (saved: {c['saved_count']} sales)")
    if dry:
        return {"cards": cards, "offers": offers}
    usage = (call or ebay_comps.call)("usage", key)
    left = ebay_comps.remaining(usage or {})
    log(f"lookups left this month: {left}")
    if left is not None and left < MIN_LEFT:
        log(f"::warning::fewer than {MIN_LEFT} lookups left; the test was not run")
        return {"skipped": "low quota", "left": left}
    p = Probe(key, call, pause, log)

    def q(c):
        return {"q": c["q"][:300], "days": 90, "size": 60}
    for c in cards[:2]:
        p.ask("ebay", c["key"], **q(c), best_offer=1)
    for c in cards:
        p.ask("au", c["key"], **q(c), site="AU", native_price=1, best_offer=1)
    for c in cards:
        p.ask("all", c["key"], **q(c), source="all")
    for c in cards[:2]:
        p.ask("tcg", c["key"], **q(c), source="tcgplayer")
    for c in cards[2:4]:
        p.ask("mercari", c["key"], **q(c), source="mercari")
    for c in (cards[0], cards[-1]):
        p.ask("year", c["key"], **dict(q(c), days=365, size=240))
    for c in (cards[0], cards[3], cards[-1]):
        p.ask("active", c["key"], path="active", q=c["q"][:300], size=60)
    if offers and p.counted + len(offers) <= MAX_REQUESTS:
        resp = p.ask("offers", "ledger", ids=",".join(o[0] for o in offers), best_offer="verify") or {}
        real = {str(it.get("item_id")): it for it in resp.get("items") or []}
        p.calls[-1]["compare"] = [{"id": i, "card": k, "day": d, "shown": shown, "real": (real.get(i) or {}).get("price"),
                                   "asking": (real.get(i) or {}).get("asking_price"), "offer": (real.get(i) or {}).get("best_offer")}
                                  for i, k, d, shown in offers]
    after = (call or ebay_comps.call)("usage", key)
    report = {"cards": cards, "calls": p.calls, "counted": p.counted, "stopped_at_cap": p.stopped,
              "left_before": left, "left_after": ebay_comps.remaining(after or {})}
    with open(os.path.join(here, OUT), "w", encoding="utf-8") as f:
        json.dump(report, f, indent=1, ensure_ascii=False)
        f.write("\n")
    log(f"requests counted: {p.counted}; lookups left: {report['left_before']} -> {report['left_after']}")
    return report


def main():
    a = argparse.ArgumentParser()
    a.add_argument("--dry", action="store_true", help="show the cards and offers that would be asked about; no request is made")
    a = a.parse_args()
    key = (os.environ.get("COMPSAPI_KEY") or "").strip()
    if not key and not a.dry:
        print("::error::COMPSAPI_KEY isn't set")
        return 1
    run(key, dry=a.dry)
    return 0


if __name__ == "__main__":
    sys.exit(main())

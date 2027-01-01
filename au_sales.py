"""Which sales were made on eBay Australia (1 Jan 2027). Lee: "Go ahead" to labelling Australian sales, starting with
the cards that sell most.

    COMPSAPI_KEY=... python au_sales.py [--max N] [--dry]

The sold lookups OneMate already makes merge every eBay site, and a sale's row only says "US site or not". This asks
the same service for the same card on eBay Australia alone (site=AU) and uses the answer for one thing: the eBay item
numbers in it. Every sale ALREADY in the ledger for that exact printing with one of those numbers is marked "AU".

What it never does: add a sale, change a price, or read a title. A sale gets into the ledger only through the normal
lookup and its printing checks (ebay_comps.py); this can only say where an accepted sale was made. An Australian sale
the ledger doesn't hold is counted ("not held") and left alone.

Budget: one lookup a card. It stops at --max (default PER_RUN), never starts with fewer than MIN_LEFT lookups left this
month, and doesn't ask about a card again for REPEAT_DAYS. Cards are taken in order of sales held in the last 90 days,
English and Japanese together: the more sales a card has, the more one lookup labels.

Writes market_ledger/ (the region only) and au_lookups.json (what was asked and when). Nothing the app reads changes.
"""
import argparse
import datetime as dt
import glob
import json
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import ebay_comps  # noqa: E402

PER_RUN = 100            # cards a run when --max isn't given
MIN_LEFT = 500           # never start with fewer lookups than this left in the month
REPEAT_DAYS = 28         # a card is asked about again after this long
MIN_SALES = 5            # sales held in the last 90 days before a card is worth a lookup
WINDOW = 90
SIZE = 240               # one page: every Australian sale of a card in 90 days fits (the test on 1 Jan saw 8 to 25)
PAUSE = 0.7
STATE = "au_lookups.json"


def _load(path, default=None):
    try:
        with open(path, encoding="utf-8-sig") as f:
            return json.load(f)
    except (OSError, ValueError):
        return default


def searches(here=HERE):
    """{printing key: the search words its own sold lookup uses} from the saved lookups."""
    out = {}
    files = [os.path.join(here, "ebay_comps.json")] + sorted(glob.glob(os.path.join(here, "ebay_sold", "*.json")))
    for path in files:
        for k, e in ((_load(path, {}) or {}).get("items") or {}).items():
            if "|" not in k and isinstance(e, dict) and e.get("q") and not e.get("held"):
                out.setdefault(k, e["q"])
    return out


def pick(ledger, qs, state, today, n):
    """The next cards to ask about: [(key, search words, sales held in the window)], most sales first."""
    lo = (today - dt.timedelta(days=WINDOW)).isoformat()
    rows = []
    for key in ledger.keys():
        if "|" in key or key not in qs or not (key.startswith("t:") or key.startswith("j:")):
            continue
        last = ((state.get("cards") or {}).get(key) or {}).get("at")
        if last and (today - dt.date.fromisoformat(last)).days < REPEAT_DAYS:
            continue
        held = sum(1 for r in ledger.card(key)["s"].values() if r[0] and r[0] >= lo)
        if held >= MIN_SALES:
            rows.append((key, qs[key], held))
    return sorted(rows, key=lambda r: (-r[2], r[0]))[:max(0, n)]


def run(key, here=HERE, max_cards=PER_RUN, dry=False, call=None, pause=PAUSE, today=None, log=print):
    import market_intel as mi
    call = call or ebay_comps.call
    today = today or dt.datetime.now(dt.timezone.utc).date()
    ledger = mi.Ledger(here, today=today).load_all()
    state = _load(os.path.join(here, STATE), None) or {"v": 1, "cards": {}}
    cards = pick(ledger, searches(here), state, today, max_cards)
    log(f"eBay Australia labels: {len(cards)} card(s) to ask about (at most {max_cards})")
    if dry:
        for k, q, held in cards[:20]:
            log(f"  would ask: {k} ({held} sales held): {q}")
        return {"dry": True, "cards": len(cards)}
    left = ebay_comps.remaining(call("usage", key) or {})
    if left is None or left < MIN_LEFT:
        log(f"::warning::{left} lookups left this month (under {MIN_LEFT}, or unknown): not run")
        return {"skipped": "low quota", "left": left}
    asked = tagged = found = unheld = failed = 0
    for k, q, held in cards:
        resp = call("sold", key, q=q[:300], days=WINDOW, size=SIZE, site="AU") or {}
        asked += 1
        if resp.get("ok") is False or resp.get("error"):
            failed += 1
            log(f"  {k}: {resp.get('error') or 'no answer'}")
            if failed >= 3 and failed == asked:          # nothing is working: stop spending
                break
            continue
        ids = {str(it.get("item_id")) for it in resp.get("items") or [] if it.get("item_id")}
        n = ledger.tag(k, ids, "AU")
        mine = set()
        for key2 in ledger.keys():
            if key2.split("|")[0] == k:
                mine |= ledger.card(key2)["s"].keys()
        missing = len(ids - mine)
        state["cards"][k] = {"at": today.isoformat(), "found": len(ids), "tagged": n, "not_held": missing}
        tagged, found, unheld = tagged + n, found + len(ids), unheld + missing
        time.sleep(pause)
    state["updated"] = today.isoformat()
    files = ledger.save()
    with open(os.path.join(here, STATE), "w", encoding="utf-8") as f:
        json.dump(state, f, indent=0, sort_keys=True)
        f.write("\n")
    after = ebay_comps.remaining(call("usage", key) or {})
    log(f"asked about {asked} card(s): {found} Australian sales found, {tagged} marked in the ledger, {unheld} not held "
        f"(left alone), {failed} failed; {files} ledger file(s) saved; lookups left: {left} -> {after}")
    return {"asked": asked, "found": found, "tagged": tagged, "not_held": unheld, "failed": failed, "left_before": left, "left_after": after}


def main():
    a = argparse.ArgumentParser()
    a.add_argument("--max", type=int, default=PER_RUN, help="cards to ask about this run")
    a.add_argument("--dry", action="store_true", help="show the cards that would be asked about; no request is made")
    a = a.parse_args()
    key = (os.environ.get("COMPSAPI_KEY") or "").strip()
    if not key and not a.dry:
        print("::error::COMPSAPI_KEY isn't set")
        return 1
    run(key, max_cards=a.max, dry=a.dry)
    return 0


if __name__ == "__main__":
    sys.exit(main())

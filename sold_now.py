"""What a card sells for now, from its eBay sold entry (30 Dec 2026): the middle of the last five days that had a sale.
The same rule as the app's market-app/src/recent.js, so a notification and the page it opens show one number;
tests/sold_now_cases.json holds the cases both have to pass. Why this rule: see the top of recent.js. US$. No network."""
import datetime
import statistics

NOW_DAYS, NOW_MIN = 5, 3


def _good(p):
    return isinstance(p, (int, float)) and not isinstance(p, bool) and p > 0


def day_prices(e):
    """[(day number, price)], one a day, oldest first: the saved "days", else worked out from the newest sales (slabs)."""
    d = e.get("days") or {}
    if d.get("p"):
        first = datetime.date.fromisoformat(d["from"]).toordinal()
        saved = [(first + x[0], x[1]) for x in d["p"] if _good(x[1])]
        if saved:
            return saved
    by = {}
    for s in e.get("sales") or []:
        day = str((s or {}).get("sold") or "")[:10]
        if day and _good(s.get("price")):
            by.setdefault(day, []).append(s["price"])
    return [(datetime.date.fromisoformat(k).toordinal(), statistics.median(v)) for k, v in sorted(by.items())]


def _mid(p):
    return round(statistics.median(p[-NOW_DAYS:]) + 1e-9, 2)


def sold_now(e):
    if not e or e.get("none") or e.get("held") or not _good(e.get("median")):
        return None
    p = [x[1] for x in day_prices(e)]
    return _mid(p) if len(p) >= NOW_MIN else e["median"]


def sold_before(e, day):
    """The same price from the sales up to `day` (date.toordinal()), or None when there weren't enough by then."""
    if sold_now(e) is None:
        return None
    p = [x[1] for x in day_prices(e) if x[0] <= day]
    return _mid(p) if len(p) >= NOW_MIN else None

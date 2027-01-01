"""
Keeps what each price source said, day by day (1 Jan 2027), so a new source can be judged before it counts.

    python source_log.py [--dir source_log]

Lee: OneMate's own price should appear "after a certain amount of time of data collection from majority of sources".
TCGplayer's history is already kept (price_history/) and eBay sales carry their own dates (ebay_sold/, market_ledger/).
Cardmarket's file is replaced every day, so nothing could be checked against it later. This keeps it.

Sources logged (SOURCES): the two Cardmarket files. Each source gets one file a month:
  source_log/<source>/<YYYY-MM>.json
    {"source", "month", "currency", "fields": ["trend", "avg30"], "days": ["2027-01-02", ...],
     "items": {"<card key>": [[day index, trend, avg30], ...]}}
  An entry is written on the month's first day, and after that only when a value moved by more than MOVE (1%) and a
  cent, so a quiet card costs one line a month. A card's reading on a day is its last entry on or before that day;
  None, None = the source stopped listing it.
  The day is the source file's own date, and a day already logged is never written twice.
  "rates": {day: EUR -> US$} rides along (from the source file's meta), so a reading can be turned into US$ as of its
  own day. snapshots() puts each day back together for onemate_price.py.
source_log/status.json says, per source, when collecting began, how many days there are, and the day it has been
collected for WAIT_DAYS (30): before then it must not count towards a OneMate price.
"""
import argparse
import datetime as dt
import json
import os
import sys

WAIT_DAYS = 30            # a new source counts only after this many days of readings (Lee, 1 Jan 2027)
MOVE = 0.01
SOURCES = {
    # name: (file, index of trend, index of avg30)
    "cardmarket-jp": ("jp_cardmarket.json", 1, 0),
    "cardmarket-en": ("en_cardmarket.json", 1, 0),
}


def load(path, default=None):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return default


def save(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        head = {k: v for k, v in data.items() if k != "items"}
        f.write(json.dumps(head, ensure_ascii=False)[:-1] + ',\n "items": {\n')
        f.write(",\n".join(f"  {json.dumps(k)}: {json.dumps(v, separators=(',', ':'))}" for k, v in sorted(data["items"].items())))
        f.write("\n }\n}\n")


def day_of(meta):
    """The source file's own day (Cardmarket's createdAt), else the day we wrote our copy."""
    for f in ("file_date", "updated"):
        v = str((meta or {}).get(f) or "")[:10]
        try:
            return dt.date.fromisoformat(v).isoformat()
        except ValueError:
            continue
    return ""


def moved(old, new):
    if old is None or new is None:
        return old != new
    return abs(new - old) > max(0.01, abs(old) * MOVE)


def add_day(log, day, readings):
    """Adds one day's readings {key: (trend, avg30)} to a month log. Returns how many entries were written
    (0 when the day was already there)."""
    days, items = log.setdefault("days", []), log.setdefault("items", {})
    if day in days or (days and day < days[-1]):
        return 0
    days.append(day)
    i, first, n = len(days) - 1, len(days) == 1, 0
    for k, (trend, avg30) in readings.items():
        last = items.get(k)
        if first or not last or moved(last[-1][1], trend) or moved(last[-1][2], avg30):
            items.setdefault(k, []).append([i, trend, avg30])
            n += 1
    for k, last in items.items():                     # the source dropped the card: say so once
        if k not in readings and last[-1][1:] != [None, None]:
            last.append([i, None, None])
            n += 1
    return n


def reading(log, key, day):
    """(trend, avg30) a month log held for a card on a day, or None."""
    days = log.get("days") or []
    idx = max((i for i, d in enumerate(days) if d <= day), default=None)
    if idx is None:
        return None
    got = None
    for e in (log.get("items") or {}).get(key) or []:
        if e[0] <= idx:
            got = (e[1], e[2])
    return None if got is None or got == (None, None) else got


def all_days(folder):
    out = []
    for f in sorted(os.listdir(folder)) if os.path.isdir(folder) else []:
        if f.endswith(".json"):
            out += (load(os.path.join(folder, f), {}) or {}).get("days") or []
    return sorted(set(out))


def snapshots(root, name, out="source_log"):
    """Every logged day of a source, oldest first: [(day, {card key: (trend, avg30)}, EUR -> US$ rate or None)].
    The month files hold changes only; this puts each day back together (a card the source dropped is left out)."""
    folder = os.path.join(root, out, name)
    res = []
    for f in sorted(os.listdir(folder)) if os.path.isdir(folder) else []:
        if not f.endswith(".json"):
            continue
        log = load(os.path.join(folder, f), {}) or {}
        days, rates = log.get("days") or [], log.get("rates") or {}
        at = [dict() for _ in days]
        for k, entries in (log.get("items") or {}).items():
            j = 0
            cur = None
            for i in range(len(days)):
                while j < len(entries) and entries[j][0] <= i:
                    cur = (entries[j][1], entries[j][2])
                    j += 1
                if cur and cur != (None, None):
                    at[i][k] = cur
        res += [(d, at[i], rates.get(d)) for i, d in enumerate(days)]
    return sorted(res, key=lambda t: t[0])


def status(root, name, today=None, out="source_log"):
    """A source's standing today: {"days", "first", "ready_on", "ready"} (see status_of)."""
    today = today or dt.date.today().isoformat()
    return status_of(all_days(os.path.join(root, out, name)), 0, str(today)[:10])


def status_of(days, items, today):
    if not days:
        return {"days": 0, "ready": False}
    first = dt.date.fromisoformat(days[0])
    ready_on = first + dt.timedelta(days=WAIT_DAYS)
    return {"first": days[0], "last": days[-1], "days": len(days), "items": items,
            "ready_on": ready_on.isoformat(), "ready": dt.date.fromisoformat(today) >= ready_on and len(days) >= WAIT_DAYS * 0.8}


def run(root=".", out="source_log", today=None):
    today = today or dt.date.today().isoformat()
    status, notes = {}, []
    for name, (fname, ti, ai) in SOURCES.items():
        src = load(os.path.join(root, fname))
        folder = os.path.join(root, out, name)
        if src and src.get("items"):
            day = day_of(src.get("meta"))
            if day:
                path = os.path.join(folder, day[:7] + ".json")
                log = load(path) or {"source": name, "month": day[:7], "currency": (src.get("meta") or {}).get("currency", ""),
                                     "fields": ["trend", "avg30"], "days": [], "items": {}}
                n = add_day(log, day, {k: (v[ti], v[ai]) for k, v in src["items"].items()})
                rate = (src.get("meta") or {}).get("eur_usd")
                if day in log["days"] and rate and day not in log.setdefault("rates", {}):
                    log["rates"][day] = rate                 # EUR -> US$ on the day, for onemate_price.py
                    n = n or -1
                if n:
                    save(path, log)
                n = max(n, 0)
                notes.append(f"{name}: {day}, {n} entries written ({len(src['items'])} cards)" if n else f"{name}: {day} already logged")
            else:
                notes.append(f"{name}: {fname} has no date; not logged")
        else:
            notes.append(f"{name}: no {fname} yet")
        status[name] = status_of(all_days(folder), len((src or {}).get("items") or {}), today)
    os.makedirs(os.path.join(root, out), exist_ok=True)
    with open(os.path.join(root, out, "status.json"), "w", encoding="utf-8") as f:
        json.dump({"wait_days": WAIT_DAYS, "updated": today, "sources": status}, f, indent=1, sort_keys=True)
        f.write("\n")
    return status, notes


def main():
    a = argparse.ArgumentParser()
    a.add_argument("--dir", default="source_log")
    a = a.parse_args()
    status, notes = run(".", a.dir)
    for n in notes:
        print(n)
    for name, s in status.items():
        print(f"{name}: {s.get('days', 0)} day(s) collected" + (f", counts from {s['ready_on']}" if s.get("ready_on") and not s["ready"] else ", ready" if s.get("ready") else ""))
    return 0


if __name__ == "__main__":
    sys.exit(main())

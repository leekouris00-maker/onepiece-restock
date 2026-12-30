"""
Keeps the parts of ebay_value.json that aren't for everyone out of the public repo (30 Dec 2026): Our top pick, the deals
board, Solid value, the suggested pick and Lee's review list. Anyone could read them by opening the file on GitHub.

They live in one row of the database instead (deal_private, supabase/2026-12-30-audit-fixes.sql); the app asks
deals_private(), which only answers testers and the owner. The list of good-value listings ("items") stays public.

Two steps, so nothing goes missing on the way:
  1. every run also saves the private parts to the database (nothing changes in the file);
  2. once the website and the iPhone app both read them from there, set the repo variable PRIVATE_DEALS = on, and the
     file is saved without them ("private": true). Delete the variable to go back.
"""
import json
import os

FIELDS = ("pick", "pending", "queue", "solid", "board", "suggest", "suggest_queue", "suggest_checks", "recorded",
          "review_at", "review_sent", "pick_sent", "suggest_sent", "pending_sent")
EMPTY = {"queue": [], "solid": [], "board": [], "suggest_queue": [], "suggest_checks": {}}
TABLE = "deal_private"


def switched_on():
    return (os.environ.get("PRIVATE_DEALS") or "").strip().lower() == "on"


def _sb():
    if not os.environ.get("SUPABASE_URL") or not os.environ.get("SUPABASE_SERVICE_KEY"):
        return None
    import push_alerts as pa
    return pa.sb


def split(out):
    """(what everyone may read, what they may not)."""
    return {**{k: v for k, v in out.items() if k not in FIELDS}, "private": True}, {k: out[k] for k in FIELDS if k in out}


def load(path, sb=None):
    """The saved file with its private parts back in. Raises when they can't be read: carrying on without them would
    forget Lee's review list and which picks he has been told about."""
    data = json.load(open(path, encoding="utf-8"))
    if not data.get("private"):
        return data
    sb = sb or _sb()
    if not sb:
        raise RuntimeError("ebay_value.json has no private parts and there's no database key to fetch them with")
    rows = sb("GET", f"{TABLE}?id=eq.1&select=data")
    if not rows:
        raise RuntimeError("deal_private is empty")
    return {**{k: v for k, v in data.items() if k != "private"}, **rows[0]["data"]}


def save(path, out, sb=None, log=print):
    """Writes the file. True when it was saved without the private parts."""
    sb = sb or _sb()
    public, private = split(out)
    stored = False
    if sb:
        try:
            sb("POST", f"{TABLE}?on_conflict=id", [{"id": 1, "data": private, "listing_time": out.get("updated")}],
               prefer="resolution=merge-duplicates,return=minimal")
            stored = True
        except Exception as e:  # noqa: BLE001
            log(f"::notice::private deals not saved to the database (2026-12-30-audit-fixes.sql run?): {type(e).__name__}: {str(e)[:120]}")
    if switched_on() and not stored:
        raise RuntimeError("PRIVATE_DEALS is on but the database didn't take the private parts; the last file is kept")
    hide = switched_on()
    with open(path, "w", encoding="utf-8") as f:
        json.dump(public if hide else out, f, ensure_ascii=False, separators=(",", ":"))
    return hide

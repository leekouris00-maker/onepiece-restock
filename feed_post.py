"""Send the restock bot's finds to the OneMate app's Restocks feed (27 Nov 2026).

Only shop stock that anyone could buy goes out: booster boxes, sealed and new listings that are buyable,
One Piece only. Never singles, deal-finder picks, watched links or anything to do with auto-buy, and never
shops that are refusing the bot (only shops that let it in).

The bot uses its own feed key (config "app_feed_token", or env APP_FEED_TOKEN), not the database's master key.
The database only accepts it once the key's fingerprint is saved as app_keys 'bot_feed_sha'.
Call post(cfg, finds, refused_shops) after the Discord alerts; it never raises.

v2.36 (2 Jan 2027): only what can be bought right now goes out (a "New listing" that was sold out, or not open yet,
used to go out as a restock), and sync() tells the feed what is still in stock and what has sold out since, so a post
says when it was last checked and comes down when it's gone. sync() needs 2027-01-02b-restock-sync.sql.
"""
import datetime
import json
import os
import re
import urllib.error
import urllib.request

SUPABASE_URL = "https://drcrswtieglukyfgotgj.supabase.co"


def kind_of(name, bot_kind=""):
    n = (name or "").lower()
    if bot_kind == "Booster box":
        return "case" if "case" in n else "box"
    if "case" in n:
        return "case"
    if re.search(r"booster box|display|\bbox\b", n):
        return "box"
    if re.search(r"starter deck|\bdeck\b", n):
        return "deck"
    if re.search(r"pack|sleeve|blister", n):
        return "pack"
    if "promo" in n:
        return "promo"
    return "other"


def rows_for(finds, refused=(), today=None):
    """Feed rows for finds the public can buy. refused = shop names refusing the bot right now (skipped)."""
    today = today or datetime.date.today().isoformat()
    refused = {str(s).lower() for s in refused or ()}
    out, seen = [], set()
    for f in finds or ():
        kind = f.get("kind")
        if kind not in ("Booster box", "Sealed", "New listing"):
            continue                                        # singles, value picks, price drops: not restocks
        if f.get("game") not in (None, "", "onepiece", "op") or f.get("link_watch") or f.get("value_pick") or f.get("auto_buy"):
            continue
        if f.get("available") is False or (kind == "New listing" and not f.get("opened") and not f.get("available")):
            continue                                        # listed but not buyable: not a restock
        if not f.get("price"):
            continue                                        # nothing to judge it by
        url = str(f.get("url") or "")
        if not url.startswith("https://") or str(f.get("shop", "")).lower() in refused:
            continue
        ext = f"bot:{f.get('id') or url}:{today}"
        if ext in seen:
            continue
        seen.add(ext)
        name = str(f.get("name") or "").strip()
        if f.get("group") == "jp" and "japanese" not in name.lower():
            name = "Japanese " + name
        out.append({"ext_id": ext[:200], "title": name[:120], "kind": kind_of(name, kind),
                    "price": f"{float(f['price']):.2f}" if f.get("price") else "",
                    "store": str(f.get("shop") or "")[:80], "state": "ONLINE", "url": url,
                    "note": "Pre-order" if PREORDER.search(f"{name} {f.get('note') or ''}") else ""})
    return out


PREORDER = re.compile(r"pre[\s-]?(order|sale)", re.I)
LIVE_KEEP = 48 * 3600          # a post is followed for this long
SYNC_EVERY = 9 * 60            # "still in stock" is sent at most this often; a sell-out goes straight away
SYNC_RETRY = 6 * 3600          # the database update isn't there yet: ask again after this


def remember(live, rows, now):
    """live = {address: {"t": posted, "in": bool}} kept in status.json: the posts sync() follows."""
    for r in rows:
        live[r["url"]] = {"t": round(now), "in": True}
    for u in [u for u, e in live.items() if now - float(e.get("t") or 0) > LIVE_KEEP]:
        live.pop(u)


def changes(live, by_shop):
    """(still in stock, sold out) addresses among the live posts, from what this check really read. A shop that
    wasn't read says nothing, and neither does an older reading shown again ("quiet")."""
    seen, gone = [], []
    for listings in (by_shop or {}).values():
        for l in listings or []:
            u = str(l.get("url") or "")
            if u not in live or (l.get("quiet") and not l.get("now")) or u in seen or u in gone:
                continue
            (seen if l.get("available") else gone).append(u)
    return seen, gone


def sync(cfg, status, by_shop, now, opener=None):
    """Tell the feed what's still in stock and what sold out. Returns how many posts changed, or None if nothing was
    sent. Never raises. A product that sold out is forgotten here; if it comes back, the bot posts it again."""
    live = status.get("feed_live") or {}
    token, key = _token(cfg), _anon_key(cfg)
    if not live or not token or not key or not (cfg or {}).get("app_feed", True) or now < float(status.get("feed_sync_after") or 0):
        return None
    seen, gone = changes(live, by_shop)
    if not gone and (not seen or now - float(status.get("feed_sync_ts") or 0) < SYNC_EVERY):
        return None
    try:
        n = _call(cfg, "bot_sync_restocks", {"token": token, "seen": seen[:200], "gone": gone[:200]}, opener)
    except urllib.error.HTTPError as e:
        e.close()
        if e.code == 404:
            print("   app feed: sold-out updates need 2027-01-02b-restock-sync.sql (Supabase)")
            status["feed_sync_after"] = round(now + SYNC_RETRY)
        else:
            print("   app feed: update not sent:", str(e)[:120])
        return None
    except Exception as e:  # noqa: BLE001 - the feed must never break the bot's own alerts
        print("   app feed: update not sent:", str(e)[:120])
        return None
    status["feed_sync_ts"] = round(now)
    for u in gone[:200]:
        live.pop(u, None)
    return n


def _token(cfg):
    return (cfg or {}).get("app_feed_token") or os.environ.get("APP_FEED_TOKEN") or ""


def _anon_key(cfg):
    return (cfg or {}).get("app_anon_key") or os.environ.get("APP_ANON_KEY") or ""


def _call(cfg, fn, body, opener=None):
    key = _anon_key(cfg)
    req = urllib.request.Request(
        ((cfg or {}).get("app_url") or SUPABASE_URL).rstrip("/") + "/rest/v1/rpc/" + fn, data=json.dumps(body).encode(),
        headers={"apikey": key, "Authorization": "Bearer " + key, "Content-Type": "application/json"}, method="POST")
    with (opener or urllib.request.urlopen)(req, timeout=15) as r:
        return int(json.loads(r.read().decode() or "0") or 0)


def post(cfg, finds, refused=(), opener=None):
    """Send to the feed. Returns how many new posts were added, or None if switched off / failed."""
    token, key = _token(cfg), _anon_key(cfg)
    if not token or not key or not (cfg or {}).get("app_feed", True):
        return None
    rows = rows_for(finds, refused)
    if not rows:
        return 0
    try:
        return _call(cfg, "bot_post_restock", {"token": token, "rows": rows[:50]}, opener)
    except Exception as e:  # noqa: BLE001 - the feed must never break the bot's own alerts
        print("app feed: not sent:", str(e)[:160])
        return None

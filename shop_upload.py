"""Send the singles shops' prices to the OneMate app (16 Dec 2026): "the cards in this deck can be found here".

The bot already reads each singles shop's whole One Piece list about once an hour (singles_prices.json). After a
reading, this sends what is in stock at that shop (handle, title, near-mint price, variant) to the app's database,
where shop_prices.py turns it into the file the deck pages open.

Only shops the bot was let into are sent: a shop that is refusing the bot has no fresh reading to send, and one in
"refused" is skipped outright. Only what the shop shows everyone (price, in stock, the link); nothing is bought.

It uses the same feed key as the Restocks feed (config "app_feed_token" / "app_anon_key", see feed_post.py). The
database only accepts it once that key's fingerprint is saved as app_keys 'bot_feed_sha' and
market-app/supabase/2026-12-16b-shop-reads.sql has been run. Switch it off with "shop_upload": false in config.json.
Call send(cfg, store, names) after a reading is saved; it never raises.

Try it by hand (sends every shop read in the last day, prints what happened):
    py -3 shop_upload.py
"""
import json
import os
import sys
import time
import urllib.parse
import urllib.request

SUPABASE_URL = "https://drcrswtieglukyfgotgj.supabase.co"
HERE = os.path.dirname(os.path.abspath(__file__))
MAX_AGE = 26 * 3600          # a reading older than this isn't sent
MAX_ROWS = 12000


def rows_for(store, names=None, refused=(), now=None):
    """[(shop, base, read, [[handle, title, price, variant], ...])] for the shops in names (None = every shop)
    whose last reading is fresh. refused = hosts or shop names refusing the bot (never sent)."""
    now = now or time.time()
    refused = {str(r).lower() for r in refused or ()}
    out = []
    shops = (store or {}).get("shops") or {}
    for name in sorted(shops):
        s = shops[name]
        base = str(s.get("base") or "").rstrip("/")
        scans = s.get("scans") or []
        host = (urllib.parse.urlsplit(base).hostname or "").lower()
        if names is not None and name not in names:
            continue
        if not scans or not base.startswith("https://") or name.lower() in refused or host in refused:
            continue
        read = int(scans[-1])
        if now - read > MAX_AGE:
            continue
        items = []
        for key, it in ((store or {}).get("items") or {}).items():
            shop, _, handle = key.partition("|")
            if shop != name or not handle or it.get("gone") or not it.get("p"):
                continue
            last = it["p"][-1]
            if len(last) < 3 or not last[2]:
                continue                                    # sold out at the last reading
            row = [handle, str(it.get("n") or "")[:160], last[1], it.get("v")]
            items.append(row + [it["c"]] if it.get("c") else row)       # v2.35: 5th = the condition, when it isn't near mint
        if items:
            out.append((name, base, read, sorted(items)[:MAX_ROWS]))
    return out


def send(cfg, store, names=None, refused=(), opener=None, now=None, done=None):
    """Send the fresh readings. Returns how many shops were sent, or None if switched off / not set up. done: a dict
    that gets {shop: reading time} for each one the database took."""
    cfg = cfg or {}
    token = cfg.get("app_feed_token") or os.environ.get("APP_FEED_TOKEN") or ""
    key = cfg.get("app_anon_key") or os.environ.get("APP_ANON_KEY") or ""
    if not token or not key or not cfg.get("shop_upload", True):
        return None
    sent = 0
    for name, base, read, items in rows_for(store, names, refused, now):
        req = urllib.request.Request(
            (cfg.get("app_url") or SUPABASE_URL).rstrip("/") + "/rest/v1/rpc/bot_put_shop_prices",
            data=json.dumps({"p_token": token, "p_shop": name, "p_base": base, "p_read_at": read, "p_items": items}).encode(),
            headers={"apikey": key, "Authorization": "Bearer " + key, "Content-Type": "application/json"}, method="POST")
        try:
            with (opener or urllib.request.urlopen)(req, timeout=30) as r:
                r.read()
            sent += 1
            if done is not None:
                done[name] = read
        except Exception as e:  # noqa: BLE001 - the app must never break the bot's own checks
            print(f"shop prices: {name} not sent:", str(e)[:160])
    return sent


def send_due(cfg, store, status, guard=None, now=None, opener=None):
    """v2.35: called by the bot after each catalogue read, and again every check until it has worked. Sends each shop's
    newest COMPLETE reading once. Only shops that have said yes to OneMate using their prices
    (python retailer_guard.py --permission <host> granted), unless config.json says "shop_upload_without_permission": true.
    -> True when nothing is left to send."""
    cfg = cfg or {}
    sent = status.setdefault("shop_sent", {})
    left = []
    for name, base, read, _items in rows_for(store, None, now=now):
        host = (urllib.parse.urlsplit(base).hostname or "").lower()
        if sent.get(name) == read:
            continue
        if cfg.get("shop_upload_without_permission") is not True and not (guard and guard.permitted(host)):
            continue
        left.append(name)
    if not left:
        return True
    done = {}
    if send(cfg, store, left, opener=opener, now=now, done=done) is None:
        return True                         # not set up, or switched off: nothing to retry
    sent.update(done)
    return len(done) == len(left)


def main():
    def load(name):
        with open(os.path.join(HERE, name), encoding="utf-8-sig") as f:
            return json.load(f)
    try:
        cfg, store = load("config.json"), load("singles_prices.json")
    except (OSError, ValueError) as e:
        print("Couldn't read config.json / singles_prices.json:", e)
        return 1
    fresh = rows_for(store)
    if not fresh:
        print("No shop has been read in the last day, so there is nothing to send. Start the bot and try again in an hour.")
        return 0
    n = send(cfg, store)
    if n is None:
        print("NOT SET UP: config.json needs app_feed_token and app_anon_key (the Restocks feed's), and shop_upload must not be false.")
        return 1
    print(f"Sent {n} of {len(fresh)} shop(s): " + ", ".join(f"{name} ({len(items):,} in stock)" for name, _, _, items in fresh))
    if n < len(fresh):
        print("NOT YET: run market-app/supabase/2026-12-16b-shop-reads.sql in Supabase, then try again.")
    return 0 if n == len(fresh) else 1


if __name__ == "__main__":
    sys.exit(main())

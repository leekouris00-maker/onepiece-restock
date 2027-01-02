"""
Copies the price files the app reads into OneMate's own Cloudflare storage, beside the card pictures (30 Dec 2026):
https://img.onemate.au/data/<file>. The app reads them from GitHub, which limits how much one internet connection may
download; this is the second copy (market-app/src/files.js decides which goes first).

    python data_publish.py [--dry]

Only files that changed are sent (compared by their MD5, which the storage keeps as the "etag"). ready.json goes last,
with the time: the app stops using this copy when that is over a day old, so a stopped job can never mean old prices.
Needs the same secrets as card_images.py; without them it says so and does nothing.
The deals file is left out while PRIVATE_DEALS is off, because it still holds the deals board (private_feed.py).
"""
import argparse
import glob
import hashlib
import json
import os
import sys
import time
from concurrent.futures import ThreadPoolExecutor

import card_images

PREFIX = "data/"
FILES = ["market_catalog.json", "ebay_comps.json", "jp_catalog.json", "ebay_checked_sold.json", "jp_cardmarket.json", "card_images.json",
         "game.json", "meta.json", "price_signals.json", "shop_prices.json", "card_demand.json", "market_config.json", "deal_check.json",
         "push_public_key.txt", "onemate_price_model.json", "onemate_prices.json"]
FOLDERS = ["ebay_sold", "price_history", "card_signals", "market_intel", "onemate_price"]
CACHE = "public, max-age=300"


def wanted(here="."):
    out = [f for f in FILES if os.path.exists(os.path.join(here, f))]
    for d in FOLDERS:
        out += sorted(os.path.relpath(p, here).replace(os.sep, "/") for p in glob.glob(os.path.join(here, d, "*.json")))
    feed = os.path.join(here, "ebay_value.json")
    if os.path.exists(feed) and json.load(open(feed, encoding="utf-8")).get("private") is True:
        out.append("ebay_value.json")
    return out


def shard(key):
    """Which of the 100 name files a card is in (same sum in cloudflare/worker.js)."""
    n = 0
    for c in key:
        n = (n * 31 + ord(c)) % 100
    return "%02d" % n


def link_files(market, jp):
    """What a shared link needs to know, in small files: names/NN.json {card: [name, number, set, A$]} and sitemap.xml."""
    fx, sets = float((market.get("meta") or {}).get("fx") or 0), {s["id"]: s for s in market.get("sets") or []}
    names, urls = {}, []
    for r in market.get("cards") or []:
        g = sets.get(r[1]) or {}
        names["t:" + str(r[0])] = [r[3], r[2] or None, g.get("name"), round(r[6] * fx, 2) if r[6] and fx else None]
        if r[5] == "card" and r[6]:
            urls.append("/card/t:" + str(r[0]))
    jsets = {s["id"]: s.get("name") for s in jp.get("sets") or []}
    for r in jp.get("cards") or []:
        names["j:" + str(r[0])] = [(r[3] or r[2]) + " (Japanese)", r[2], jsets.get(r[1]), None]
    count = {}
    for r in market.get("cards") or []:
        count[r[1]] = count.get(r[1], 0) + 1
    for s in sets.values():
        if s.get("code") and count.get(s["id"]):
            names["s:" + s["code"].upper()] = [s["name"], None, count[s["id"]]]
            if " " not in s["code"]:
                urls.append("/set/" + s["code"])
    out = {}
    for k, v in names.items():
        out.setdefault(shard(k), {})[k] = v
    files = {f"names/{n}.json": json.dumps(d, ensure_ascii=False, separators=(",", ":"), sort_keys=True).encode() for n, d in sorted(out.items())}
    pages = ["/", "/market", "/search", "/movers", "/decks", "/meta", "/promos", "/pro"] + sorted(set(urls))
    files["sitemap.xml"] = ('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
                            + "".join(f"<url><loc>https://onemate.au{u}</loc></url>" for u in pages[:49000]) + "</urlset>\n").encode()
    return files


def there(client, bucket):
    """{file: md5} of what's in the storage now."""
    out, token = {}, None
    while True:
        kw = {"Bucket": bucket, "Prefix": PREFIX, "MaxKeys": 1000}
        if token:
            kw["ContinuationToken"] = token
        r = client.list_objects_v2(**kw)
        out.update({o["Key"][len(PREFIX):]: o["ETag"].strip('"') for o in r.get("Contents", [])})
        if not r.get("IsTruncated"):
            return out
        token = r.get("NextContinuationToken")


def publish(here, have, put, now, at_once=16):
    """Sends what changed, then ready.json. -> the files sent. Every file is checked before the first one goes."""
    files = {}
    for f in wanted(here):
        body = open(os.path.join(here, f), "rb").read()
        if f.endswith(".json"):
            json.loads(body)                 # a broken file never goes out: this raises and ready.json isn't sent
        files[f] = body
    try:
        files.update(link_files(*[json.load(open(os.path.join(here, f), encoding="utf-8")) for f in ("market_catalog.json", "jp_catalog.json")]))
    except OSError:
        pass
    sent = [f for f, body in files.items() if have.get(f) != hashlib.md5(body).hexdigest()]
    with ThreadPoolExecutor(at_once) as pool:      # one at a time took about a second each: ten minutes for them all
        list(pool.map(lambda f: put(f, files[f]), sent))      # list(): one that failed raises here, before ready.json
    put("ready.json", json.dumps({"at": int(now)}).encode())
    return sent


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry", action="store_true", help="list what would be sent")
    a = ap.parse_args(argv)
    if a.dry:
        w = wanted()
        print(len(w), "files,", sum(os.path.getsize(f) for f in w) // 1024, "KB")
        return 0
    if not all(os.environ.get(v) for v in ("R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY")):
        print("::notice::Price files: the R2 secrets aren't set, nothing copied.")
        return 0
    bucket, client = os.environ.get("R2_BUCKET") or "onemate-images", card_images.r2_client()

    def put(name, body):
        client.put_object(Bucket=bucket, Key=PREFIX + name, Body=body, CacheControl=CACHE,
                          ContentType={"json": "application/json", "xml": "application/xml"}.get(name.rsplit(".", 1)[-1], "text/plain"))
    sent = publish(".", there(client, bucket), put, time.time())
    print(f"{len(sent)} file(s) sent: {', '.join(sent[:12])}{' …' if len(sent) > 12 else ''}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

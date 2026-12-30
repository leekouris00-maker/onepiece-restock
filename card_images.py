"""
Copies every card picture the OneMate app shows into OneMate's own Cloudflare R2 bucket, so the app
loads pictures from img.onemate.au instead of from TCGplayer's and Bandai's servers.

    python card_images.py [--max N] [--dry-run N]

English cards (market_catalog.json): TCGplayer's 400-wide picture.
Japanese cards (jp_catalog.json): Bandai's own picture from its official card list; if Bandai refuses
the request, the same picture through the wsrv.nl resizer at full size.

Extra cards (extra_cards.json, 'x-…' ids TCGplayer doesn't sell, e.g. the Nike DON!! cards): the picture
address in the card's "img" (Bandai's own picture of the card), asked for directly and then through the
wsrv.nl resizer. Only kept if it is card-shaped, so a banner or a broken address never shows as a card.
These are tried every run until they're copied (never parked in "miss" for a week).

Each picture is saved twice as WebP: small (200 wide, lists) and large (Japanese 600, English 400,
card pages), plus a middle size (280 wide) for the tiles in the app's rows (30 Dec 2026: a tile was loading the
large one, about twice the download). Older pictures get theirs from the large copy already in the bucket, up to
MID_PER_RUN a run; "mid": true tells the app every picture has one. Keys:  en/<TCGplayer product id>-s.webp  en/<id>-l.webp  jp/<Bandai id>-s.webp  jp/<id>-l.webp
Pictures never change, so they're stored with a one-year immutable cache.

The bucket is listed first and only missing pictures are copied, newest sets first, at most --max per run
(default 4000, or env IMAGES_PER_RUN), 8 at a time. card_images.json tells the app what's there:
  {"base": "https://img.onemate.au", "updated": "...", "count": N, "left": N,
   "all": true}                                   when every picture is copied, else
   "en": [product ids], "jp": [Bandai ids]          the ones that are
   "miss": {"jp/OP01-001": "2026-11-30"}            pictures that couldn't be downloaded (retried after 7 days)

Needs secrets R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY; variables R2_BUCKET (default
onemate-images) and IMG_BASE (default https://img.onemate.au). Without the secrets it prints a notice and
does nothing (exit 0). --dry-run N downloads and converts N pictures without uploading anything.
"""
import argparse
import concurrent.futures as cf
import datetime as dt
import io
import json
import os
import sys
import time
import urllib.parse
import urllib.request

UA = "onemate-card-images/1.0 (github.com/leekouris00-maker/onepiece-restock)"
TCG = "https://tcgplayer-cdn.tcgplayer.com/product/{}_400w.jpg"
BANDAI = "www.onepiece-cardgame.com/images/cardlist/card/{}.png"
WSRV = "https://wsrv.nl/?url={}"
SMALL = 200
MIDDLE = 280
MID_PER_RUN = 6000
LARGE = {"en": 400, "jp": 600}
CACHE = "public, max-age=31536000, immutable"
RETRY_MISS_DAYS = 7
THREADS = 8


def todo_keys(market, jp):
    """Every picture key ('en/<id>' / 'jp/<id>'), newest sets first."""
    order = {}
    sets = sorted(market.get("sets", []), key=lambda s: s.get("date") or "", reverse=True)
    for i, s in enumerate(sets):
        order[s["id"]] = i
    en = sorted(market.get("cards", []), key=lambda c: order.get(c[1], len(order)))
    jorder = {s["id"]: i for i, s in enumerate(jp.get("sets", []))}      # already newest first
    jc = sorted(jp.get("cards", []), key=lambda c: jorder.get(c[1], len(jorder)))
    out, seen = [], set()
    # alternate English and Japanese so both get pictures from the first run
    a, b = ["en/" + str(c[0]) for c in en], ["jp/" + str(c[0]) for c in jc]
    for i in range(max(len(a), len(b))):
        for lst in (a, b):
            if i < len(lst) and lst[i] not in seen:
                seen.add(lst[i])
                out.append(lst[i])
    return out


def have_keys(names):
    """Bucket object names -> picture keys that have both sizes."""
    s = {n[:-7] for n in names if n.endswith("-s.webp")}
    l = {n[:-7] for n in names if n.endswith("-l.webp")}
    return s & l


def get(url, referer=None, timeout=40):
    h = {"User-Agent": UA}
    if referer:
        h["Referer"] = referer
    with urllib.request.urlopen(urllib.request.Request(url, headers=h), timeout=timeout) as r:
        return r.read()


EXTRA = {}          # picture key ('en/x-…') -> the card's own picture address, from extra_cards.json
CARD_SHAPE = (0.66, 0.76)   # width / height of a card picture (a card is 63 x 88 mm = 0.716)


def extra_sources(extra):
    """{'en/<id>': picture address} for the extra cards that have one ("img")."""
    return {"en/" + x["id"]: x["img"] for x in (extra or {}).get("cards") or []
            if str(x.get("id", "")).startswith("x-") and str(x.get("img") or "").startswith("https://")}


def card_shaped(raw):
    from PIL import Image
    im = Image.open(io.BytesIO(raw))
    return im.height > 0 and CARD_SHAPE[0] <= im.width / im.height <= CARD_SHAPE[1]


def download_extra(url, fetch=get, shaped=card_shaped):
    bare = url.split("://", 1)[1]
    host = bare.split("/", 1)[0]
    try:
        raw = fetch(url, referer=f"https://{host}/")
    except Exception:
        raw = fetch(WSRV.format(urllib.parse.quote(bare, safe="")))
    if not shaped(raw):
        raise ValueError("picture isn't card-shaped")
    return raw


def download(key, fetch=get):
    lang, ident = key.split("/", 1)
    if key in EXTRA:
        return download_extra(EXTRA[key], fetch)
    if lang == "en":
        return fetch(TCG.format(ident))
    try:
        return fetch("https://" + BANDAI.format(ident), referer="https://www.onepiece-cardgame.com/cardlist/")
    except Exception:
        return fetch(WSRV.format(urllib.parse.quote(BANDAI.format(ident), safe="")))


def to_webp(raw, width):
    from PIL import Image
    im = Image.open(io.BytesIO(raw))
    im = im.convert("RGBA" if im.mode in ("RGBA", "LA", "P") else "RGB")
    if im.width > width:
        im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
    out = io.BytesIO()
    im.save(out, "WEBP", quality=82, method=4)
    return out.getvalue()


def copy_one(key, put, fetch=get, convert=to_webp):
    raw = download(key, fetch)
    lang = key.split("/", 1)[0]
    small, mid, large = convert(raw, SMALL), convert(raw, MIDDLE), convert(raw, LARGE[lang])
    if put:
        put(key + "-m.webp", mid)
        put(key + "-l.webp", large)
        put(key + "-s.webp", small)       # small last: a key counts once both are there
    return len(small) + len(mid) + len(large)


def add_middle(names, base, put, limit=MID_PER_RUN, fetch=get, convert=to_webp, threads=THREADS, log=print):
    """Makes the middle size of pictures copied before it existed. -> True when every picture has one."""
    need = sorted(have_keys(names) - {n[:-7] for n in names if n.endswith("-m.webp")})
    todo, failed = need[:limit], 0

    def one(key):
        put(key + "-m.webp", convert(fetch(f"{base}/{key}-l.webp"), MIDDLE))
    with cf.ThreadPoolExecutor(threads) as pool:
        for f in cf.as_completed([pool.submit(one, k) for k in todo]):
            try:
                f.result()
            except Exception as e:
                failed += 1
                if failed <= 5:
                    log(f"  middle size: {type(e).__name__} {str(e)[:80]}")
    log(f"middle size: {len(todo) - failed} made, {len(need) - len(todo) + failed} left")
    return len(need) == len(todo) and not failed


def r2_client():
    import boto3
    from botocore.config import Config
    return boto3.client("s3", endpoint_url=f"https://{os.environ['R2_ACCOUNT_ID']}.r2.cloudflarestorage.com",
                        aws_access_key_id=os.environ["R2_ACCESS_KEY_ID"], aws_secret_access_key=os.environ["R2_SECRET_ACCESS_KEY"],
                        region_name="auto", config=Config(retries={"max_attempts": 5, "mode": "standard"}))


def list_bucket(client, bucket):
    names, token = [], None
    while True:
        kw = {"Bucket": bucket, "MaxKeys": 1000}
        if token:
            kw["ContinuationToken"] = token
        r = client.list_objects_v2(**kw)
        names += [o["Key"] for o in r.get("Contents", [])]
        if not r.get("IsTruncated"):
            return names
        token = r.get("NextContinuationToken")


def summary(base, all_keys, have, miss, today, mid=False):
    left = [k for k in all_keys if k not in have and k not in miss]
    out = {"base": base, "updated": today, "count": len(have), "left": len(left)}
    if not left:
        out["all"] = True
    else:
        out["en"] = sorted(k[3:] for k in have if k.startswith("en/"))
        out["jp"] = sorted(k[3:] for k in have if k.startswith("jp/"))
    if mid:
        out["mid"] = True
    if miss:
        out["miss"] = dict(sorted(miss.items()))
    return out


def serving(base, have, fetch=None):
    """True if the picture address (img.onemate.au) hands back one of the copied pictures.
    Until the custom domain is connected to the bucket, the app is told about no pictures, so it
    doesn't try a dead address before TCGplayer's for every card."""
    if not have:
        return True
    url = f"{base}/{sorted(have)[0]}-s.webp"
    try:
        if fetch:
            return bool(fetch(url))
        req = urllib.request.Request(url, headers={"User-Agent": "OneMate card pictures"})
        with urllib.request.urlopen(req, timeout=20) as r:
            return r.status == 200 and len(r.read(64)) > 0
    except Exception:
        return False


def run(all_keys, have, old_miss, put, limit, today, fetch=get, convert=to_webp, threads=THREADS, log=print):
    """Copies up to `limit` missing pictures. Returns (have, miss)."""
    have = set(have)
    cutoff = (dt.date.fromisoformat(today) - dt.timedelta(days=RETRY_MISS_DAYS)).isoformat()
    miss = {k: d for k, d in old_miss.items() if d > cutoff and k not in have and k not in EXTRA}
    todo = [k for k in all_keys if k not in have and k not in miss][:limit]
    log(f"{len(have)} pictures in the bucket, copying {len(todo)} now")
    done = bytes_ = 0
    with cf.ThreadPoolExecutor(threads) as pool:
        futs = {pool.submit(copy_one, k, put, fetch, convert): k for k in todo}
        for f in cf.as_completed(futs):
            k = futs[f]
            try:
                bytes_ += f.result()
                have.add(k)
                done += 1
            except Exception as e:
                miss[k] = today
                log(f"  {k}: {type(e).__name__} {str(e)[:80]}")
    log(f"copied {done}, couldn't get {len(todo) - done}, {bytes_ / 1e6:.1f} MB")
    return have, miss


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--max", type=int, default=int(os.environ.get("IMAGES_PER_RUN") or 4000))
    ap.add_argument("--dry-run", type=int, default=0, metavar="N")
    ap.add_argument("--market", default="market_catalog.json")
    ap.add_argument("--jp", default="jp_catalog.json")
    ap.add_argument("--out", default="card_images.json")
    ap.add_argument("--extra", default="extra_cards.json")
    a = ap.parse_args(argv)
    today = dt.date.today().isoformat()
    market, jp = json.load(open(a.market, encoding="utf-8")), json.load(open(a.jp, encoding="utf-8"))
    keys = todo_keys(market, jp)
    try:
        EXTRA.clear()
        EXTRA.update(extra_sources(json.load(open(a.extra, encoding="utf-8"))))
    except (OSError, ValueError):
        pass
    # extra cards first: there are only a handful, and they're the ones someone asked for
    keys = [k for k in keys if k in EXTRA] + [k for k in keys if k not in EXTRA]
    print(f"{len(keys)} pictures in the catalogues")

    if a.dry_run:
        t = time.time()
        have, miss = run(keys, set(), {}, None, a.dry_run, today)
        print(f"dry run: {len(have)} converted, {len(miss)} failed, {time.time() - t:.0f}s")
        return 0

    if not all(os.environ.get(v) for v in ("R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY")):
        print("::notice::Card pictures: R2 secrets aren't set yet (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY). Nothing copied.")
        return 0
    bucket = os.environ.get("R2_BUCKET") or "onemate-images"
    base = (os.environ.get("IMG_BASE") or "https://img.onemate.au").rstrip("/")
    client = r2_client()
    names = list_bucket(client, bucket)
    have = have_keys(names)
    try:
        old_miss = json.load(open(a.out, encoding="utf-8")).get("miss", {})
    except Exception:
        old_miss = {}

    def put(name, body):
        client.put_object(Bucket=bucket, Key=name, Body=body, ContentType="image/webp", CacheControl=CACHE)

    mid = add_middle(names, base, put)
    have, miss = run(keys, have, old_miss, put, a.max, today)
    shown = have & set(keys)
    if not serving(base, shown):
        print(f"::warning::Card pictures: {base} isn't serving the copied pictures yet (custom domain not "
              "connected to the bucket?). Pictures are in the bucket; the app keeps using TCGplayer/Bandai until it works.")
        shown = set()
    out = summary(base, keys, shown, miss, today, mid and bool(shown))
    with open(a.out, "w", encoding="utf-8") as f:
        json.dump(out, f, separators=(",", ":"))
    print(f"card_images.json: {out['count']} copied, {out['left']} left, {len(miss)} couldn't be downloaded")
    return 0


if __name__ == "__main__":
    sys.exit(main())

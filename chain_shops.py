#!/usr/bin/env python3
"""
Chain retailers for the One Piece restock bot (v2.14)
=====================================================

JB HI-FI. JB's website is a Shopify shop, but its One Piece section and its search can't be read like
the other shops' (the section feeds come back empty, and its robots.txt asks bots to stay out of
search). So the bot finds JB's One Piece card products two other ways, and then reads each one's own
stock file:

  * NEW PRODUCTS - JB's product feed lists the newest products first (about 250 every 8 hours). The bot
    reads the first page and picks out anything with "one piece" in it. These alert as new listings.
  * OLDER PRODUCTS - JB's sitemap lists every product it sells (110 files). The bot reads two files each
    round, newest first, until it has been through them all (about 9 hours), then keeps going round.
    What it finds this way is remembered quietly: it only alerts when it's buyable within your max.
  * STOCK - for each One Piece card product: /products/<handle>.js (price and in stock or not, per
    seller: JB sells some lines itself and lists others for marketplace sellers such as SuperGamers).

Only titles that say "card game", "TCG" or "trading card" count, so One Piece Blu-rays, manga and
figures are left out. Everything then goes through the same rules as every other shop (booster boxes
at or under your max, your sealed watch list, new sealed listings, English only).

How often (v2.35.1): 12 products each check, taking turns, and 24 every 2 minutes in a drop window. New
products go first, and booster boxes come round three times as often as the rest. Each product keeps its own
last reading for up to 3 hours, so nothing alerts twice and nothing "sells out" just because it wasn't re-read.
(Before, one reading was all ~85 products or nothing. On 2 Jan 2027 that no longer fitted in the shops' shared
5-minute allowance, so it started again every check, never finished, and left nothing for singles or Pokémon.)

Settings (config.json, optional): "chain_shops": false switches this off (so does the environment
variable BOT_CHAIN_SHOPS=off). "pause_shops" works for
"JB Hi-Fi" like any other shop. What it has found is kept in chain_state.json.

Not here yet: Toymate (answered 429/403 to the bot from GitHub's computers on 10 Nov 2026), Kmart,
Target and Big W (their pages show price but not stock), EB Games.
"""
import html
import json
import os
import re
import time

JB_NAME = "JB Hi-Fi"
JB_BASE = "https://www.jbhifi.com.au"
JB_FEED = JB_BASE + "/products.json?limit=250"
JB_SITEMAP = JB_BASE + "/sitemap.xml"
# known One Piece card products, so the first reading has something (found 10 Nov 2026)
JB_SEEDS = ["one-piece-card-game-extra-booster-display-heroines-edition-box-24-pack-eb-03"]

STATE_NAME = "chain_state.json"
REFRESH = 10 * 60               # read JB again this often...
FAST_REFRESH = 100              # ...or this often when the release-code sweep runs (every 2 min in a drop window)
STALE = 3 * 3600                # JB can't be read: keep the last reading this long
ROUND = 270                     # ...while products are still waiting for their turn: the next check carries on
PER_ROUND = 12                  # most products to read in one round (twice that in a drop window)
MAX_NEW = 6                     # most never-seen-before products to look at in one round
BACKFILL_FILES = 2              # sitemap files read per round
GONE_AFTER = 3                  # a product that answers "not found" this many rounds running is dropped

TCG_RE = re.compile(r"card game|\btcg\b|trading card", re.I)
ONE_PIECE_RE = re.compile(r"one[\s-]*piece", re.I)
LOC_RE = re.compile(r"<loc>\s*([^<\s]+)\s*</loc>")
PRODUCT_LOC_RE = re.compile(r"/products/([a-z0-9][a-z0-9\-_.]*)$", re.I)
SITEMAP_NO_RE = re.compile(r"sitemap_products_(\d+)\.xml")
NO_SELLER = {"", "default title", "default", "jb hi-fi", "jb hifi"}


def enabled(cfg, tb):
    if (cfg or {}).get("chain_shops", True) is False:
        return False
    if os.environ.get("BOT_CHAIN_SHOPS", "").strip().lower() in ("0", "off", "false", "no"):
        return False                    # used by the test run, so older tests never reach the real JB site
    return JB_NAME not in tb.paused_shops(cfg)


def hosts():
    """{host: shop name} for the shop-health posts."""
    return {"www.jbhifi.com.au": JB_NAME}


def state_path(tb):
    return os.path.join(tb.HERE, STATE_NAME)


def load_state(tb):
    st = tb.read_json(state_path(tb), {})
    return st if isinstance(st, dict) else {}


def save_state(tb, st):
    try:
        tb.atomic_write_json(state_path(tb), st, sort_keys=True)
    except OSError as e:
        print(f"   ! couldn't save {STATE_NAME} ({e})")


def _text(tb, url):
    """A page's text, or None if it couldn't be read (says why once, like the other shops)."""
    try:
        return tb.HTTP.fetch(url).decode("utf-8", "replace")
    except tb.SkipHost:
        return None
    except tb.RobotsDisallowed:
        tb._say_once(("robots", tb.short(url)), f"   ! skipped {tb.short(url)}: the shop's robots.txt asks bots not to read it")
        return None
    except Exception as e:  # noqa: BLE001
        tb._fail(url, e)
        return None


def _product(tb, handle):
    """("ok", product) / ("gone", None) when JB says it doesn't exist / ("fail", None)."""
    url = f"{JB_BASE}/products/{handle}.js"
    try:
        raw = tb.HTTP.fetch(url)
    except tb.HttpError as e:
        if e.status in (404, 410):
            return "gone", None
        tb._fail(url, e)
        return "fail", None
    except (tb.SkipHost, tb.RobotsDisallowed):
        return "fail", None
    except Exception as e:  # noqa: BLE001
        tb._fail(url, e)
        return "fail", None
    try:
        p = json.loads(raw.decode("utf-8", "replace"))
    except ValueError:
        return "fail", None
    return ("ok", p) if isinstance(p, dict) and p.get("title") else ("fail", None)


def handles_in_sitemap(text):
    """One Piece product handles in a Shopify product sitemap."""
    out = []
    for loc in LOC_RE.findall(text or ""):
        m = PRODUCT_LOC_RE.search(html.unescape(loc).split("?", 1)[0])
        if m and ONE_PIECE_RE.search(m.group(1)):
            out.append(m.group(1))
    return out


def product_sitemaps(index_text):
    """Product sitemap addresses from the sitemap index, newest (highest number) first."""
    found = {}
    for loc in LOC_RE.findall(index_text or ""):
        url = html.unescape(loc)
        m = SITEMAP_NO_RE.search(url)
        if m:
            found[int(m.group(1))] = url
    return [found[n] for n in sorted(found, reverse=True)]


def _discover(tb, st, handles, first, now):
    """Add One Piece products the bot hasn't seen: the newest from the feed (these alert as new listings,
    except on the very first reading) and older ones from the sitemap (remembered quietly). True if the
    feed answered."""
    tb.HTTP.gzip_urls.add(JB_FEED.split("?", 1)[0])
    feed = tb.fetch_json(JB_FEED)
    feed_ok = isinstance(feed, dict)
    for p in (feed.get("products") or []) if feed_ok else []:
        h = str(p.get("handle") or "")
        if h and h not in handles and (ONE_PIECE_RE.search(h) or ONE_PIECE_RE.search(str(p.get("title") or ""))):
            handles[h] = {"q": 1} if first else {}
    if now - float(st.get("bf_ts") or 0) < REFRESH - 30:
        return feed_ok
    index = _text(tb, JB_SITEMAP)
    files = product_sitemaps(index) if index else []
    if not files:
        return feed_ok
    st["bf_ts"] = round(now)
    cursor = int(st.get("cursor") or 0)
    for _ in range(min(BACKFILL_FILES, len(files))):
        url = files[cursor % len(files)]
        tb.HTTP.gzip_urls.add(url.split("?", 1)[0])
        text = _text(tb, url)
        if text is None:
            break                                   # try this file again next round
        for h in handles_in_sitemap(text):
            handles.setdefault(h, {"q": 1})
        cursor += 1
    st["cursor"] = cursor % len(files)
    st["files"] = len(files)
    return feed_ok


def _seller(p, vid):
    """The marketplace seller of the variant the price is from, or ""."""
    if not any(str(o.get("name") or "").lower() == "seller" for o in p.get("options") or [] if isinstance(o, dict)):
        return ""
    for v in p.get("variants") or []:
        if v.get("id") == vid:
            s = str(v.get("public_title") or v.get("title") or "").strip()
            return "" if s.lower() in NO_SELLER else s
    return ""


def _rows(tb, p, max_price, watch):
    """(find or None, listing or None) for one JB product, by the same rules as shopify_boxes."""
    title = str(p.get("title") or "")
    if not TCG_RE.search(title) or not ONE_PIECE_RE.search(title):
        return None, None
    variants = [v for v in p.get("variants") or [] if isinstance(v, dict)]
    c = tb.classify(title, watch, max_price, variants)
    if not c:
        return None, None
    kind, prefix, group, limit, w = c
    handle = p.get("handle")
    page = f"{JB_BASE}/products/{handle}"
    price, vid = tb.cheapest_available(variants, cents=True)
    all_prices = [float(v["price"]) / 100 for v in tb.unit_variants(variants) if v.get("price")]
    seller = _seller(p, vid) if vid else ""
    note = ", ".join(x for x in ((w["name"] if w else ""), ("pre-order" if tb.is_preorder(title, p.get("tags", "")) else ""),
                                 (f"sold by {seller} on JB Marketplace" if seller else "")) if x)
    cart = tb.shopify_cart_link(JB_BASE, vid) if vid else ""
    listing = {"id": f"list|{JB_NAME}|{handle}", "box_id": f"{prefix}|{JB_NAME}|{handle}", "group": group,
               "kind": "New listing", "name": title, "shop": JB_NAME,
               "price": price if price is not None else (min(all_prices) if all_prices else 0.0),
               "available": price is not None, "url": page, "cart": cart, "note": note, "max": limit, "page": 1}
    find = None
    if group not in ("new", "jp") and price is not None and price <= limit:
        find = {"id": f"{prefix}|{JB_NAME}|{handle}", "kind": kind, "name": title, "shop": JB_NAME,
                "price": price, "url": page, "cart": cart, "note": note}
    return find, listing


def _handle(listing):
    return str(listing.get("id") or "").rsplit("|", 1)[-1]


def _replay(prod, now, just_read=()):
    """(finds, listings) from each product's own last reading, leaving out any older than STALE. Listings not read
    this round are quiet, so nothing is announced twice; the ones read this round say so ("now")."""
    finds, listings = [], []
    for h, e in prod.items():
        if now - float(e.get("t") or 0) > STALE or not e.get("l"):
            continue
        listings.append(dict(e["l"], now=True) if h in just_read else dict(e["l"], quiet=True))
        if e.get("f"):
            finds.append(dict(e["f"]))
    return finds, listings


def _turn(handles, prod, now, fast):
    """Who is read this round, and how many more are waiting: never-seen products first, then the longest unread.
    A booster box or something buyable at your max counts as waiting three times as long."""
    after = (FAST_REFRESH if fast else REFRESH) - 30
    fresh = [h for h, e in handles.items() if "ok" not in e]
    age = {h: now - float((prod.get(h) or {}).get("t") or 0) for h, e in handles.items() if e.get("ok")}
    hot = {h for h in age if (prod.get(h) or {}).get("f") or ((prod.get(h) or {}).get("l") or {}).get("group") == "box"}
    due = sorted((h for h in age if age[h] >= after), key=lambda h: -age[h] * (3 if h in hot else 1))
    todo = (fresh[:MAX_NEW] + due)[:PER_ROUND * (2 if fast else 1)]
    return todo, len(fresh) + len(due) - len(todo)


def jb_boxes(tb, max_price, watch, fast=False, now=None):
    """(finds, listings) for JB Hi-Fi, like shopify_boxes; listings is None if JB couldn't be read and
    there's no recent reading to fall back on."""
    now = now or time.time()
    all_st = load_state(tb)
    st = all_st.setdefault(JB_NAME, {})
    handles = st.setdefault("handles", {})
    ts = float(st.get("ts") or 0)
    if "prod" not in st:                             # before v2.35.1 there was one reading for all products together
        old = st.pop("cache", None) or {}
        finds = {f.get("id", "").rsplit("|", 1)[-1]: f for f in old.get("finds") or []}
        st["prod"] = {_handle(l): {"t": ts, "l": l, "f": finds.get(_handle(l))} for l in old.get("listings") or []}
    prod = st["prod"]
    gap = FAST_REFRESH if fast else ROUND if st.get("left") else REFRESH
    if ts and now - ts < gap:
        return _replay(prod, now)

    first = not ts
    for h in JB_SEEDS:
        handles.setdefault(h, {"q": 1})
    feed_ok = True
    if now - float(st.get("feed_ts") or 0) >= (FAST_REFRESH if fast else REFRESH - 30):
        feed_ok = _discover(tb, st, handles, first, now)
        if feed_ok:
            st["feed_ts"] = round(now)

    todo, left = _turn(handles, prod, now, fast)
    results = dict(zip(todo, tb.pmap(lambda h: _product(tb, h), todo)))
    read, lost = set(), False
    for h in todo:
        state, p = results[h]
        e = handles[h]
        if state == "gone":
            prod.pop(h, None)
            e["miss"] = int(e.get("miss") or 0) + 1
            if e["miss"] >= GONE_AFTER:
                handles[h] = {"ok": False}
            read.add(h)
            continue
        if state != "ok":                            # its last reading stands; it's first in line next round
            left += 1
            lost = lost or ("ok" in e and now - float((prod.get(h) or {}).get("t") or 0) > STALE)
            continue
        read.add(h)
        e.pop("miss", None)
        find, listing = _rows(tb, p, max_price, watch)
        known = "ok" in e                            # only a product JB has just added is news (v2.36)
        if not known:
            e["ok"] = listing is not None
            if listing is None:
                e.pop("q", None)
                continue
        if listing is None:
            prod.pop(h, None)                        # e.g. taken off the watch list
            continue
        if e.pop("q", None) or known:
            listing["quiet"] = True                  # from the back catalogue, or read before: never announced as new
        prod[h] = {"t": round(now), "l": listing, "f": find}
    st["left"] = left
    if read or (not todo and feed_ok):
        st["ts"] = round(now)
    save_state(tb, all_st)                           # what was read counts, even when the rest has to wait
    if not read and (lost or not feed_ok):
        finds, listings = _replay(prod, now)
        if not listings:
            return [], None
        print(f"   ! {JB_NAME} didn't answer; using its last reading")
        return finds, listings
    if lost:
        return [], None
    return _replay(prod, now, read)

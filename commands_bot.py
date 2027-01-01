#!/usr/bin/env python3
"""
Discord slash commands for the One Piece restock bot - v2
=========================================================

Type these in your Discord server:

    /deals            everything buyable now within your limits, plus today's value picks
    /boxes            every English booster box in stock (any price), cheapest first
    /sealed           other sealed products in stock (starter decks, collections...)
    /card <search>    look a card up at Elemental Arcade, Good Games and Mayhem
    /history <search> price history of a box or sealed product, and the lowest price seen
    /value <card>     what a single's worth at the shops now, with a price chart for the last week (value.py)
    /tcgp <search>    TCGplayer's US market price for a card or sealed product, in US$ and A$ (tcgplayer.py)
    /pricecheck deck <deck>   what a whole deck costs at the shops now, and at TCGplayer (deck_price.py)
    /pricecheck save | list | remove   keep decklists to price later (decks.json)
    /stats            restocks in the last 30 days: which shops, what hours, how long stock lasts
    /pricedrops       singles that got the most cheaper in the last 6 hours (hours: to change)
    /drops            releases and drop windows coming up
    /recap            the daily recap, right now
    /status           is the bot healthy? last check, speed, shops not loading, Discord posts failing
    /missed <link>    someone posted it before the bot? paste the link and see what happened (misses.py)
    /scorecard        is the bot good enough to charge for? Every alert in the feed channel graded (scorecard.py)
    /misses           which kind of miss happens most, over the last 30 days
    /help             this list

  One Piece in-store (v2.10, onepiece_instore.py):
    /onepiece releases       the English release calendar and drop windows
    /onepiece report         spotted stock in a store? posts it in #onepiece-in-store and pings
    /onepiece instore        One Piece sightings from the last 24 hours
    /onepiece setup          (admins) make #onepiece-in-store; the section is quiet until it exists

  Pokémon (pokemon_watch.py):
    /pokemon releases        upcoming releases and in-store days
    /pokemon stock           what the shops have for the watched releases (✅ within your max)
    /pokemon report          spotted stock in a store? posts it in #pokemon-in-store and pings Pokémon Ping
    /pokemon instore         sightings from the last 24 hours

  v2.5 (admins):
    /watch add <link> [max] [name]   watch any product page; alerts when it's buyable at or under max (link_watch.py)
    /watch list | remove             what's watched and what each page said last check
    /ebay list | check | max | add | remove   the eBay watch (ebay_watch.json) without editing files
    /bought <card> [qty]             log a pickup; the card stops alerting once you have them all
  v2.6 (admins):
    /desk on [hours] | off           the PC opens the checkout tab itself for target finds (fast_lane.py)
  v2.11 (admins):
    /autobuy set mode:<off|test|live> [per_order] [per_day] [per_week] [per_month] [hours]   auto-checkout (auto_buy.py)
    /autobuy list | add code:<OP-15>|match:<words> max:<A$> [qty] | remove   what it buys (v2.11.1)
    /autobuy panel                   buttons and forms for all of it (v2.11.2)
    /autobuy try link:<product page> a test checkout now (never pays) · /autobuy status

  Admin only (people with Manage Server, or listed in "admin_user_ids" under "alerts"):
    /want list | add | remove | enable   change the singles want list without editing config.json
    /boxmax <price>                      change the booster box max price
    /mute <hours>, /unmute               no @pings or phone pushes for a while (finds still post)
    /captcha [resume:<shop>]             shops asking the bot for human verification; resume one after you've looked
    /pokemon max <type> <price>          the most you'd pay for a Pokémon product type
    /pokemon setup                       make the Pokémon role and channels (safe to run again)

v2: /deals, /boxes and /sealed answer instantly from the restock bot's last check (latest.json,
at most a few minutes old) and say how old it is. Add fresh:True to check the shops live; live
checks are shared, so ten people asking at once cause one check, not ten.

Setup (once):
    py -3 -m pip install discord.py
    put your bot token in config.json under "alerts" as "discord_bot_token" (or in secrets.json)
    (Discord Developer Portal > your app > Bot > Reset Token). Keep it secret.

Runs on your PC next to tcg_bot.py (start_bot_hidden.vbs starts both). It only
reads shop websites - it never buys anything or logs in anywhere.
"""
import asyncio
import io
import json
import os
import re
import statistics
import sys
import threading
import time
from collections import Counter
from datetime import datetime
from typing import Optional

try:
    import discord
    from discord import app_commands
except ImportError:
    sys.exit("discord.py isn't installed. Run:  py -3 -m pip install discord.py")

import tcg_bot as tb

try:
    import misses as ms        # v2.4.1: /missed and /misses
except ImportError:
    ms = None
try:
    import pokemon_watch as pw
except ImportError:          # no pokemon_watch.py next to the bot: no /pokemon commands
    pw = None
try:
    import add_pokemon_channels as apc
except ImportError:
    apc = None
try:
    import onepiece_instore as oi   # v2.10: /onepiece
except ImportError:
    _fetch_missing_later = ["onepiece_instore"]
    oi = None
else:
    _fetch_missing_later = []
try:
    import add_channels as ac       # v2.10: /onepiece setup makes #onepiece-in-store
except ImportError:
    ac = None
try:
    import link_watch as lw    # v2.5: /watch
except ImportError:
    lw = None
try:
    import ebay_watch as ew    # v2.5: /ebay
except ImportError:
    ew = None
try:
    import value as cv         # v2.7: /value
except ImportError:
    cv = None
try:
    import flip as fp          # v2.22: /flip
except ImportError:
    fp = None
try:
    import tcgplayer as tp     # v2.8: /tcgp, and the TCGplayer line in /value
except ImportError:
    tp = None


def _fetch_missing(module):
    """v2.9: an update_bot.bat from before v2.9 doesn't know about new files, so it updates this file but not
    the module next to it. Get that one file from the bot's own GitHub repo (the same place update_bot.bat
    downloads from), once; if that doesn't work the command is just left out."""
    path = os.path.join(tb.CODE_DIR, module + ".py")
    if os.path.exists(path) or tb.IN_CONTAINER:
        return
    try:
        body = tb.HTTP.fetch(f"{tb.REPO_RAW_URL}/{module}.py", tries=2, robots=False, memo=False)
        text = body.decode("utf-8")
        compile(text, path, "exec")                       # only keep it if it's real Python
        tb.atomic_write_text(path, text)
        print(f"   fetched {module}.py from GitHub (your update_bot.bat is older than it)", flush=True)
    except Exception as e:  # noqa: BLE001
        print(f"   ! {module}.py is missing and couldn't be downloaded ({tb.redact(e)}): "
              "run update_bot.bat again", flush=True)


try:
    import auto_buy as ab      # v2.11: /autobuy
except ImportError:
    _fetch_missing("auto_buy")
    try:
        import auto_buy as ab
    except ImportError:
        ab = None
try:
    import deck_price as dk    # v2.9: /pricecheck
except ImportError:
    _fetch_missing("deck_price")
    try:
        import deck_price as dk
    except ImportError:
        dk = None
try:
    import restock_trend as rt  # v2.18: /restocks
except ImportError:
    _fetch_missing("restock_trend")
    try:
        import restock_trend as rt
    except ImportError:
        rt = None
try:
    import scorecard as sc     # v2.19: /scorecard and the Fellowship feed
except ImportError:
    _fetch_missing("scorecard")
    try:
        import scorecard as sc
    except ImportError:
        sc = None
if oi is None and "onepiece_instore" in _fetch_missing_later:
    _fetch_missing("onepiece_instore")
    try:
        import onepiece_instore as oi
    except ImportError:
        oi = None

if not hasattr(tb, "VERSION"):
    sys.exit("This commands_bot.py needs the v2 tcg_bot.py next to it - copy both files.")

GOLD, TEAL, ORANGE, BLUE, PURPLE, GREY = 0xE9C46A, 0x2A9D8F, 0xF4A261, 0x457B9D, 0x9B5DE5, 0x6C757D
STALE_AFTER = 15 * 60        # a snapshot older than this triggers a live check instead
LIVE_REUSE = 60              # a live check this recent is reused instead of starting another
FRESH_COOLDOWN = 30          # per person, for fresh:True / live checks
AUDIT_PATH = os.path.join(tb.HERE, "audit.log")


def cfg_now():
    return tb.load_config()


def link(f):
    """Buy link if we have one, else the product page."""
    return f.get("cart") or f.get("url") or ""


def lines_field(name, items, empty, limit=10):
    return {"name": name, "value": tb._lines(items, limit) if items else empty}


def ago(ts):
    if not ts:
        return "never"
    s = max(0, int(time.time() - ts))
    if s < 90:
        return f"{s}s ago"
    if s < 5400:
        return f"{s // 60} min ago"
    return f"{s / 3600:.1f} h ago"


def embed(title, fields, color=GOLD, description=None, footer=None):
    e = discord.Embed(title=title[:256], color=color, description=description)
    for f in fields[:25]:
        e.add_field(name=f["name"][:256], value=(f["value"] or "-")[:1024], inline=False)
    e.set_footer(text=footer or f"Checked {datetime.now():%a %d %b, %I:%M %p} · tap a name to open, ⚡ links go to checkout")
    return e


# ---------------------------------------------------------------- where the data comes from
class Live:
    """One live check at a time; everyone asking while it runs gets the same result."""

    def __init__(self):
        self.task = None
        self.result = None
        self.t = 0.0

    async def get(self, cfg):
        if self.result is not None and time.time() - self.t < LIVE_REUSE:
            return self.result, self.t
        if self.task is None or self.task.done():
            self.task = asyncio.ensure_future(asyncio.to_thread(self._run, cfg))
        result = await asyncio.shield(self.task)
        return result, self.t

    def _run(self, cfg):
        # same settings as the restock bot (user agent, robots.txt cache from its status.json), but no
        # skipping of down shops: someone asking for a fresh check wants every shop tried
        tb.begin_check(cfg, None, skip_down=False)
        (finds, by_shop), singles = tb.run_checks(cfg)
        self.result = {"sealed": {"finds": finds, "listings": [l for ls in by_shop.values() for l in (ls or [])],
                                  "down": sorted(n for n, ls in by_shop.items() if ls is None)},
                       "singles": {"finds": singles}}
        self.t = time.time()
        return self.result


LIVE = Live()
_cooldown = {}


def snapshot():
    return tb.read_json(tb.SNAPSHOT_PATH, {}) or {}


def snapshot_age(snap):
    """As-of time of a snapshot that has both boxes and singles, or 0 if it can't be used."""
    if "sealed" not in snap or "singles" not in snap:
        return 0
    return min(snap["sealed"].get("ts", 0), snap["singles"].get("ts", 0))


def snapshot_usable(snap):
    ts = snapshot_age(snap)
    return bool(ts) and time.time() - ts < STALE_AFTER


async def get_data(cfg, fresh, user_id=None, snap=None):
    """(data, as-of time, 'snapshot'|'live', note). Uses the last check unless it's stale or fresh=True."""
    snap = snapshot() if snap is None else snap
    if not fresh and snapshot_usable(snap):
        return snap, snapshot_age(snap), "snapshot", ""
    note = "" if fresh else "The restock bot hasn't checked recently, so this is a live check."
    if fresh and user_id is not None:
        left = _cooldown.get(user_id, 0) - time.time()
        if left > 0 and LIVE.result is not None:
            return LIVE.result, LIVE.t, "live", f"Fresh checks are limited to one per {FRESH_COOLDOWN}s each; this one is from {ago(LIVE.t)}."
        _cooldown[user_id] = time.time() + FRESH_COOLDOWN
    data, t = await LIVE.get(cfg)
    return data, t, "live", note


def footer(kind, ts):
    if kind == "snapshot":
        return f"From the bot's last check, {ago(ts)} · add fresh:True to check the shops now · ⚡ links go to checkout"
    return f"Checked live {ago(ts)} · tap a name to open, ⚡ links go to checkout"


# ---------------------------------------------------------------- what each command builds
def build_deals(cfg, data, kind, ts, note=""):
    boxes = data.get("sealed", {}).get("finds", [])
    singles = data.get("singles", {}).get("finds", [])
    picks = [f for f in singles if f.get("value_pick")]
    wants = [f for f in singles if not f.get("value_pick")]
    order = {"Booster box": 0, "Sealed": 1}
    sealed = sorted(boxes, key=lambda f: (order.get(f["kind"], 2), f["price"]))
    icon = {"Booster box": "📦", "Sealed": "🎁"}
    want_lines = [f"🧺 [One cart at {c['shop']}: {c['n']} cards]({c['link']}) **{tb.money(c['total'])}**"
                  for c in tb.combined_carts(wants)]
    want_lines += [f"{'⭐' if f.get('priority') else '🃏'} [{tb._short(f['name'])}]({link(f)}) **{tb.price_label(f)}** · "
                   f"{f['shop']} · want x{f['qty']}" for f in sorted(wants, key=lambda f: (not f.get('priority'), f['price']))]
    fields = [
        lines_field(f"📦 Sealed within your limits ({len(sealed)})",
                    [f"{icon.get(f['kind'], '📦')} [{tb._short(f['name'])}]({link(f)}) **{tb.money(f['price'])}** · {f['shop']}" for f in sealed],
                    "No boxes or sealed products in stock under your max right now."),
        lines_field(f"🃏 Your want list in stock ({len(wants)})", want_lines,
                    "Nothing on your want list is in stock under your max."),
    ]
    if picks or os.path.exists(tb.PICKS_PATH):          # (no network call: this path must stay instant)
        fields.append(lines_field(f"💎 Value picks buyable now ({len(picks)})",
                                  [f"💎 [{tb._short(f['name'])}]({link(f)}) **{tb.price_label(f)}** · {f['shop']}" for f in picks],
                                  "None of today's value picks are buyable at or under market right now."))
    total = len(sealed) + len(wants) + len(picks)
    return embed(f"🛒 Best buys right now ({total})", fields, TEAL if total else GREY, note or None, footer(kind, ts))


def build_listings(cfg, data, kind, ts, group, note=""):
    """All in-stock listings of booster boxes (group 'box') or other sealed ('watch', plus v2.4's 'new':
    every other English sealed product), any price."""
    max_box = cfg["sealed"]["max_price"]
    groups = ("box",) if group == "box" else ("watch", "new")
    seen, items = set(), []
    for l in data.get("sealed", {}).get("listings", []):
        if l.get("group", "box") in groups and l["available"] and l["price"] > 0 and l["id"] not in seen:
            seen.add(l["id"])            # a product found by both the shop's section and the sweep: once
            items.append(l)
    items.sort(key=lambda l: l["price"])
    lines = []
    for l in items:
        ok = (l.get("max") or 0) > 0 and l["price"] <= l["max"]
        extra = f" · {l['note']}" if l.get("note") else ""
        lines.append(f"{'✅' if ok else '▫️'} [{tb._short(l['name'], 55)}]({link(l) if ok else l['url']}) "
                     f"**{tb.money(l['price'])}** · {l['shop']}{extra if group == 'watch' else ''}")
    down = data.get("sealed", {}).get("down", [])
    if group == "box":
        title = f"📦 English booster boxes in stock ({len(items)})"
        empty = "No English booster boxes in stock at any of the shops right now."
        desc = f"✅ = at or under your A${max_box:g} max (link goes to checkout)."
    else:
        title = f"🎁 Other sealed in stock ({len(items)})"
        empty = "None of the watched sealed products are in stock right now."
        desc = "✅ = at or under its max price (link goes to checkout)."
    if note:
        desc += "\n" + note
    fields = [lines_field("Cheapest first", lines, empty, limit=15)]
    if down:
        fields.append({"name": "⚠️ Couldn't check", "value": ", ".join(down)})
    return embed(title, fields, ORANGE if group == "box" else TEAL, desc, footer(kind, ts))


_card_cache = {}


def build_card(cfg, query):
    """Search the singles shops for a card (number or name). Results are reused for 2 minutes."""
    key = query.lower()
    hit = _card_cache.get(key)
    if hit and time.time() - hit[0] < 120:
        return hit[1]
    shops = cfg["singles"]["shops"]
    per_shop = tb.pmap(lambda s: (s[0], s[1], tb.suggest(s[1], query)), list(shops.items()))
    rows = []
    for shop, base, products in per_shop:
        for p in products:
            price = float(p.get("price_min") or p.get("price") or 0)
            if price <= 0 or not p.get("handle"):
                continue
            rows.append({"name": p.get("title", ""), "price": price, "available": bool(p.get("available")), "cond": "",
                         "url": f"{base}/products/{p['handle']}", "shop": shop, "base": base, "handle": p["handle"]})
    # Search results only give the cheapest condition's price, sold out or not, so read the in-stock
    # ones' pages for the copy you can actually buy: near mint if it's in stock, else the cheapest left.
    live = [r for r in rows if r["available"]]
    for r, page in zip(live, tb.pmap(lambda r: tb.product_js(r["base"], r["handle"]), live)):
        price, _, cond = tb.nm_copy((page or {}).get("variants"), cents=True)
        if price is not None:
            r["price"], r["cond"] = price, cond
        elif page:
            r["available"] = False           # the page says none are left after all
    rows.sort(key=lambda r: (not r["available"], r["price"]))
    stock = [f"✅ [{tb.link_text(r['name'], 60)}]({r['url']}) **{tb.price_label(r)}** · {r['shop']}" for r in rows if r["available"]]
    gone = [f"▫️ [{tb.link_text(r['name'], 60)}]({r['url']}) · {r['shop']}" for r in rows if not r["available"]]
    fields = [lines_field(f"In stock ({len(stock)})", stock, "None in stock.", 10)]
    if gone:
        fields.append(lines_field(f"Sold out ({len(gone)})", gone, "-", 6))
    e = embed(f"🔎 “{query}” at {', '.join(shops)}"[:256], fields, BLUE,
              "Search results can include other versions (alt art, SP, manga), so check the name. "
              "Prices are for near mint when it's in stock, otherwise the cheapest condition left (in brackets).")
    _card_cache[key] = (time.time(), e)
    if len(_card_cache) > 200:
        _card_cache.clear()
    return e


def build_pricedrops(cfg, hours=0):
    """The singles that got the most cheaper over the last few hours, from the restock bot's own record
    of every single's price (singles_prices.json). Instant: nothing is fetched."""
    s = tb.drops_settings(cfg)
    hours = max(1, min(int(hours or s["every_hours"]), tb.DROPS_KEEP_HOURS))
    store = tb.load_drops_store()
    drops = tb.best_drops(store, time.time(), hours, float(s["min_pct"]), float(s["min_drop"]), 15, s["rank_by"])
    e = tb.drops_embed(drops, hours, store, s)
    if not store.get("items"):
        e["description"] = ("No prices recorded yet: the restock bot reads the singles lists about once an hour, "
                            "so give it an hour or two." if s["enabled"] and s["shops"]
                            else "Price drops are switched off (\"price_drops\" in config.json).")
    else:
        reads = [max(sh.get("scans") or [0]) for sh in store.get("shops", {}).values()]
        if reads and max(reads):
            e["footer"]["text"] += f" · last read {ago(max(reads))}"
    return discord.Embed.from_dict(e)


def build_drops(cfg):
    now = datetime.now()
    soon = []
    for r in cfg.get("releases", tb.DEFAULT_RELEASES) or []:
        try:
            d = datetime.strptime(r["date"], "%Y-%m-%d")
        except (KeyError, ValueError, TypeError):
            continue
        days = (d.date() - now.date()).days
        if 0 <= days <= 120:
            soon.append((d, f"📅 **{d:%a %d %b}** {r['name']}" + (" (today!)" if days == 0 else f" · in {days} days")))
    windows = []
    for w in tb.parse_windows(cfg):
        if w["end"] > now:
            live = " **(ON NOW)**" if w["start"] <= now else ""
            windows.append((w["start"], f"🚨 {w['name']}: {w['start']:%a %d %b %I:%M %p} to {w['end']:%I:%M %p}, "
                                        f"every {w['every']}s{live}"))
    soon.sort(key=lambda x: x[0])
    windows.sort(key=lambda x: x[0])
    fields = [lines_field("Releases (next 4 months)", [x[1] for x in soon], "Nothing in the next 4 months.", 12)]
    if pw:
        fields.append(lines_field("⚡ Pokémon in-store days", [x[1] for x in pw.calendar_lines(cfg, now, 120)],
                                  "None in the next 4 months.", 8))
    fields.append(lines_field("Drop-mode windows (PC checks every minute)", [x[1] for x in windows], "None set.", 8))
    return embed("🗓️ Coming up", fields, PURPLE)


def build_recap(cfg):
    e = tb.run_recap(cfg, post=False, save=False)
    d = discord.Embed.from_dict(e)
    d.set_footer(text=f"Checked {datetime.now():%a %d %b, %I:%M %p} · price changes compare with this morning's recap")
    return d


def build_status(cfg):
    st = tb.load_status()
    snap = snapshot()
    names = tb.shop_names(cfg)
    down = [names.get(h, h) for h in st.get("shop_down", [])]
    last = st.get("last_check")
    when = ""
    if last:
        try:
            mins = int((datetime.now() - datetime.strptime(last, "%Y-%m-%d %H:%M:%S")).total_seconds() // 60)
            when = f" ({mins} min ago)" + (" ⚠️ that's a while, is the restock bot running?" if mins > 20 else "")
        except ValueError:
            pass
    run = st.get("last_run") or snap.get("metrics") or {}
    speed = (f"{run['secs']:.1f}s · {run['requests']} requests · {run['new_connections']} new connections · "
             f"{run['kb_wire']} KB" if run.get("secs") is not None else "no timing yet")
    slow = sorted(((h, v["p50_ms"]) for h, v in (run.get("hosts") or {}).items()), key=lambda x: -x[1])[:3]
    if slow:
        speed += "\nSlowest shops: " + ", ".join(f"{names.get(h, h)} {ms} ms" for h, ms in slow)
    win = tb.active_window(cfg)
    nxt = [w for w in tb.parse_windows(cfg) if w["start"] > datetime.now()]
    picks = tb.load_picks_file(cfg) or {}
    cols, prods, woo, search = tb.sealed_shops(cfg)
    n_shops = len({s["name"] for s in cols + prods + woo + search})
    mute = float(tb.read_controls().get("mute_until", 0) or 0)
    fields = [
        {"name": "Last restock check", "value": (last or "none yet") + when},
        {"name": "Speed (last check)", "value": speed},
        {"name": "Watching", "value": f"{n_shops} sealed shops · {len(cfg['singles']['shops'])} singles shops · "
                                      f"{sum(1 for c in cfg['singles']['cards'] if c.get('enabled', True))} cards on your want list · "
                                      f"{len(tb.load_value_picks(cfg))} value picks"
                                      + (f" (from {picks.get('date')})" if isinstance(picks, dict) and picks.get("date") else "")},
        {"name": "Not loading", "value": (", ".join(down) + " (retried every "
                                          f"{int(tb._num(cfg.get('down_retry_minutes', tb.DOWN_RETRY_MIN)) or 0)} min)")
         if down else "All shops loading ✅"},
        {"name": "Drop mode", "value": f"ON: {win['name']} until {win['end']:%I:%M %p}" if win else
         (f"Next: {nxt[0]['name']}, {nxt[0]['start']:%a %d %b %I:%M %p}" if nxt else "No windows set")},
        {"name": "Pings", "value": f"🔕 muted until {datetime.fromtimestamp(mute):%a %I:%M %p}" if mute > time.time() else "🔔 on"},
    ]
    desk = float(tb.read_controls().get("desk_until", 0) or 0)
    fl = st.get("fast_lane") or {}
    lane = ("off" if cfg.get("fast_lane", True) is False else
            (f"{fl.get('targets', 0)} target(s) for {fl.get('window')} · {fl.get('alerts', 0)} alert(s) so far"
             + (f" · paused (429): {', '.join(fl['paused'])}" if fl.get("paused") else "")
             + (f" · slow, top targets only: {', '.join(fl['slow'])}" if fl.get("slow") else "")
             if win and fl.get("window") else "on, runs during drop windows"))
    # v2.11.3: no auto-buy line here: /status is public and friends are in the server (/autobuy status is private)
    fields.append({"name": "⚡ Fast lane · 🖥️ Desk mode",
                   "value": f"{lane}\nDesk mode: " + (f"on until {datetime.fromtimestamp(desk):%a %I:%M %p}"
                                                     if desk > time.time() else "off (`/desk on`)")})
    ds = tb.drops_settings(cfg)
    if ds["enabled"] and ds["shops"]:
        store = tb.load_drops_store()
        reads = [max(sh.get("scans") or [0]) for sh in store.get("shops", {}).values()]
        fields.append({"name": "📉 Price drops", "value": f"tracking {len(store.get('items') or {}):,} singles at "
                       f"{', '.join(x['name'] for x in ds['shops'])} · last read {ago(max(reads, default=0))} · "
                       f"best drops posted every {ds['every_hours']} hours (`/pricedrops` any time)"})
    else:
        fields.append({"name": "📉 Price drops", "value": "off"})
    if pw:
        pc = pw.settings(cfg)
        secs = [s["name"] for s in pc["sections"] if s["enabled"] and s["queries"]]
        live = bool(pw.hooks(cfg.get("alerts") or {}))
        fields.append({"name": "Pokémon", "value": (f"{', '.join(secs)} · last check {ago((snap.get('pokemon') or {}).get('ts'))} · "
                                                     if pc["enabled"] and secs else "off · ")
                       + ("channels live ✅" if live else "quiet: no Pokémon channels yet (`/pokemon setup`)")})
    bad = [(k, h) for k, h in (st.get("discord_health") or {}).items() if isinstance(h, dict) and h.get("fails")]
    fields.append({"name": "Discord posts", "value": "\n".join(
        f"⚠️ {tb.hook_label(k)}: failing for {h['fails']} check(s), first {ago(h.get('since'))} · {h.get('error', '')[:120]}"
        for k, h in bad)[:1000] if bad else "All channels taking the bot's posts ✅"})
    try:                                      # v2.31: the shops' own back-in-stock emails
        import inbox_watch
        fields.append({"name": "📧 Inbox watch", "value": inbox_watch.status_line(cfg)[:1000]})
    except Exception:  # noqa: BLE001
        pass
    try:                                      # v2.22: both copies' health in one place
        fields.append({"name": "Both copies (last 24 h)", "value": "\n".join(tb.copies_health(cfg))[:1000]})
    except Exception:  # noqa: BLE001
        pass
    if tb.CONFIG_WARNINGS:
        fields.append({"name": "⚠️ config.json", "value": "\n".join("• " + w for w in tb.CONFIG_WARNINGS)[:1000]})
    return embed(f"🩺 Bot status (PC, v{tb.VERSION})", fields, GREY)


def _refused_retry_text(cfg):
    """How often refusing shops are tried again, from the restock bot's own setting (v2.30)."""
    try:
        secs = tb.refused_retry_secs(cfg)
    except Exception:  # noqa: BLE001
        return "the bot keeps retrying each shop"
    every = tb.retry_text(secs) if hasattr(tb, "retry_text") else f"{secs / 3600:g} h"
    if secs >= 86400:
        return f"refusing 2+ h: left alone {every}, then 1 test; newer ones every 2-30 min"
    return f"refusing 2+ h: tried every {every}; newer ones every 2-30 min"


def build_refused(cfg):
    """/refused: how many shops are refusing the bot right now ("slow down" or a bot check on every try),
    from the restock bot's status.json (`shop_refused`: host -> when the refusing started)."""
    st = tb.load_status()
    names = tb.shop_names(cfg)
    since = {h: float(t) for h, t in (st.get("shop_refused") or {}).items() if h in names}
    locked = set(st.get("shop_locked") or [])
    down = [h for h in (st.get("shop_down") or []) if h in names and h not in since]
    total = len(names)
    rows = sorted(since, key=lambda h: since[h])
    lines = [f"🚧 **{names[h]}** · refusing since {datetime.fromtimestamp(since[h]):%a %d %b %I:%M %p} ({ago(since[h])})"
             + (" · store locked" if h in locked else "") for h in rows]
    reading = total - len(since) - len(down)
    head = (f"**{len(since)} of {total} shops are refusing the bot** as of the last check"
            f" ({st.get('last_check') or 'none yet'}). {reading} are reading normally"
            + (f", {len(down)} aren't loading (`/status`)" if down else "") + ".") if since else \
           f"**No shops are refusing the bot** as of the last check ({st.get('last_check') or 'none yet'}). ✅"
    fields = []
    for i in range(0, len(lines), 8):          # 8 a field keeps each under Discord's 1024 characters
        fields.append({"name": "Refusing now (longest first)" if i == 0 else "\u200b", "value": "\n".join(lines[i:i + 8])})
    return embed("🚧 Shops refusing the bot", fields, ORANGE if since else TEAL, description=head,
                 footer=f"Checked {datetime.now():%a %d %b, %I:%M %p} · {_refused_retry_text(cfg)} · "
                        f"#bot-status says when one reads again")


SPARK = "▁▂▃▄▅▆▇█"


def spark(values):
    if not values:
        return ""
    lo, hi = min(values), max(values)
    return "".join(SPARK[0 if hi == lo else int((v - lo) / (hi - lo) * (len(SPARK) - 1))] for v in values)


def build_history(cfg, query):
    hist = tb.read_json(tb.HISTORY_PATH, {}) or {}
    toks = [t for t in re.split(r"\W+", query.lower()) if t]
    rows = []
    for key, h in hist.items():
        hay = f"{h.get('name', '')} {h.get('shop', '')}".lower()
        if toks and all(t in hay for t in toks):
            rows.append((key, h))
    rows.sort(key=lambda kv: (not kv[1].get("avail"), kv[1]["points"][-1][1] if kv[1].get("points") else 0))
    lines = []
    for key, h in rows[:8]:
        pts = h.get("points") or []
        cur = pts[-1] if pts else None
        low = tb.lowest_seen(hist, key, days=365)
        trend = spark([p[1] for p in pts[-14:] if p[1] > 0])
        lines.append(f"{'✅' if h.get('avail') else '▫️'} [{tb._short(h['name'], 50)}]({h['url']}) · {h['shop']}\n"
                     f"   now **{tb.money(cur[1]) if cur else '?'}**"
                     + (f" · lowest in stock {tb.money(low[0])} ({low[1]})" if low else " · never in stock while watched")
                     + (f" · {trend}" if len(trend) > 1 else "") + f" · tracked {len(pts)} day(s)")
    return embed(f"📈 Price history: “{query}”"[:256],
                 [lines_field(f"Matches ({len(rows)})", lines, "Nothing matches. Try a set code like OP-13, or a shop name.", 8)],
                 BLUE, "Booster boxes and watched sealed products, one price per day (lowest in-stock price that day).",
                 footer="✅ in stock now · ▫️ not buyable · the sparkline is the last two weeks")


def build_stats(cfg):
    ev = tb.read_events(30)
    ins = [e for e in ev if e.get("event") == "in_stock"]
    outs = [e for e in ev if e.get("event") == "sold_out" and e.get("was")]
    by_shop = Counter(e["shop"] for e in ins)
    hours = Counter(datetime.fromtimestamp(e["t"]).hour for e in ins)
    lasted = [e["was"] / 60 for e in outs]
    fields = [
        lines_field(f"🔁 Back-in-stock events, last 30 days ({len(ins)})",
                    [f"**{s}**: {n}" for s, n in by_shop.most_common(8)], "None recorded yet - give it a few days."),
        {"name": "⏱️ How long stock lasted", "value": (f"median {statistics.median(lasted):.0f} min, "
                                                     f"shortest {min(lasted):.0f} min over {len(lasted)} sell-outs")
         if lasted else "No sell-outs recorded yet."},
        {"name": "🕐 Busiest hours for restocks", "value": ", ".join(f"{h:02d}:00 ({n})" for h, n in hours.most_common(4))
         if hours else "Not enough data yet."},
    ]
    return embed("📊 Restock stats", fields, PURPLE,
                 "From the bot's own price history (booster boxes and watched sealed products).")


HELP = (
    "`/deals` everything buyable now within your limits, plus value picks\n"
    "`/boxes` every English booster box in stock, any price, cheapest first\n"
    "`/sealed` other sealed products in stock\n"
    "`/card <search>` look up a card, e.g. `/card OP13-120` or `/card sabo`\n"
    "`/history <search>` price history and lowest price seen, e.g. `/history op-18`\n"
    "`/value <card>` a single's value at the shops now + its price chart for the last week, e.g. `/value OP13-120`\n"
    "`/flip <set code> [price]` what a booster box is worth (US market in A$) and what a resale would leave, e.g. `/flip OP-18 215`\n"
    "`/tcgp <search>` TCGplayer's US market price in US$ and A$, e.g. `/tcgp OP13-120` or `/tcgp op13 booster box`\n"
    "`/pricecheck deck <deck>` what a whole deck costs at the shops now and at TCGplayer: a saved deck, a want-list "
    "deck, or paste a list (`1xOP12-001 4xOP12-016 ...`). `/pricecheck save` keeps one · `/pricecheck list`\n"
    "`/stats` restock patterns over the last 30 days\n"
    "`/restocks` each shop's restock trend: how often, up or down, how long stock lasts · `/restocks shop:<name>` "
    "for one shop's weekly chart, busiest day and hour and recent restocks\n"
    "`/pricedrops` singles that got the most cheaper in the last 6 hours (`hours:` to change)\n"
    "`/drops` releases and drop windows coming up\n"
    "`/recap` the daily recap, right now\n"
    "`/status` last check, speed, shops not loading, drop mode\n"
    "`/refused` how many shops are refusing the bot right now, and since when\n"
    "`/missed <link>` someone posted it before the bot? paste the link: the bot says what happened\n"
    "`/misses` what kind of misses happen most, over the last 30 days\n"
    "📊 `/scorecard show` is the bot good enough to charge for? Graded against every alert in the feed channel "
    "(`/scorecard feed` picks it; right-click a message > Apps > **Grade against bot** for one)\n\n"
    "`/deals`, `/boxes` and `/sealed` answer instantly from the last check; add `fresh:True` to check the shops now.\n\n"
    "📍 **In store**: `/onepiece releases` · `/onepiece report` (spotted One Piece stock on a shelf? it pings "
    "everyone in #onepiece-in-store) · `/onepiece instore` (last 24 hours). Release days get a post the night "
    "before and at 7am.\n"
    "⚡ **Pokémon**: `/pokemon releases` · `/pokemon stock` · `/pokemon report` (spotted stock in a store? it pings "
    "everyone in #pokemon-in-store) · `/pokemon instore`\n\n"
    "🔗 **Watch any link**: `/watch add link:<product page> max:<price>` alerts the moment it's buyable at or "
    "under your max · `/watch list` · `/watch remove`\n"
    "🛒 **eBay**: `/ebay list` · `/ebay check` (cheapest listed now) · `/ebay max` · `/ebay add` · `/ebay remove`\n"
    "🎉 `/bought <card>` picked some up? logs it and stops the alerts once you've got them all (works for "
    "eBay watch items too)\n"
    "🃏 DON!! cards have no number: `/want add num:Gomu Gomu DON max:<price>`\n"
    "🖥️ `/desk on` the PC opens the checkout tab itself when a target comes in stock (`/desk off`)\n"
    "⚡ In drop windows the bot also checks that release's listings and your /watch links every 15 seconds.\n\n"
    "Admins: `/want list|add|remove|enable`, `/boxmax`, `/mute`, `/unmute`, `/captcha`, `/pokemon max`, `/pokemon setup`, "
    "`/onepiece setup`, "
    "and the /watch, /ebay and /bought commands."
)


# ---------------------------------------------------------------- admin: safe config edits
_cfg_lock = threading.Lock()


def is_admin(inter, cfg):
    ids = {str(x) for x in ((cfg.get("alerts") or {}).get("admin_user_ids") or [])}
    perms = getattr(inter.user, "guild_permissions", None)
    return str(inter.user.id) in ids or bool(perms and (perms.manage_guild or perms.administrator))


def edit_config(change, who, what):
    """Change config.json safely: re-read the file itself (not the merged settings, so secrets from
    secrets.json or the environment are never written into it), keep a backup, write atomically,
    and note who changed what in audit.log."""
    with _cfg_lock:
        with open(tb.CONFIG_PATH, encoding="utf-8-sig") as f:
            raw = json.load(f)
        result = change(raw)
        problems = tb.check_config(json.loads(json.dumps(raw)))
        with open(tb.CONFIG_PATH, encoding="utf-8-sig") as f:
            old = f.read()
        with open(tb.CONFIG_PATH + ".bak", "w", encoding="utf-8") as f:
            f.write(old)
        tb.atomic_write_json(tb.CONFIG_PATH, raw, indent=1, ensure_ascii=False)
        tb.append_text(AUDIT_PATH, f"{datetime.now():%Y-%m-%d %H:%M:%S}  {who}  {what}\n", 500_000)
        return result, problems


def norm_num(num):
    n = re.sub(r"\s+", "", num.upper())
    m = re.fullmatch(r"([A-Z]{1,4})(\d{2})-?(\d{3})", n)
    if m:
        return f"{m.group(1)}{m.group(2)}-{m.group(3)}"
    m = re.fullmatch(r"P-?(\d{3})", n)
    if m:
        return f"P-{m.group(1)}"
    return None


def don_entry(num, name=""):
    """v2.7.1: a DON!! card has no number, so /want add takes its name instead ('Gomu Gomu DON').
    -> (key, match words) e.g. ('DON-GOMU-GOMU', ['gomu']), or (None, None) if this isn't a DON!! card."""
    text = f"{num} {name}"
    if not re.search(r"\bdon\b", text, re.I):
        return None, None
    words = tb.don_words(num) or tb.don_words(name)
    if not words:
        return None, None
    return tb.don_key(words), list(dict.fromkeys(words))


def find_want(cards, text):
    """The want-list card someone means: its number or DON!! key (what autocomplete sends), a typed
    DON!! name like 'gomu gomu don', or its name."""
    t = str(text or "").strip()
    keys = {norm_num(t) or t.upper()}
    key, _ = don_entry(t)
    if key:
        keys.add(key)
    for c in cards:
        if str(c.get("num", "")).upper() in keys:
            return c
    for c in cards:
        if t and str(c.get("name", "")).strip().lower() == t.lower():
            return c
    return None


def ebay_matches(raw, text):
    """eBay watch entries someone means by name: an exact name, or every word they typed (words in
    brackets left out) in the entry's name. Returns a list: two means 'which one?'."""
    cards = [c for c in (raw.get("cards") or []) if isinstance(c, dict)]
    t = str(text or "").strip().lower()
    if t.startswith("ebay:"):
        t = t[5:].strip()
    exact = [c for c in cards if str(c.get("name", "")).lower() == t]
    if exact:
        return exact[:1]
    words = [w for w in tb.don_words(t) if len(w) > 1]
    if not words:
        return []
    return [c for c in cards if all(w in re.sub(r"[^a-z0-9]+", " ", str(c.get("name", "")).lower()).split() for w in words)]


# ---------------------------------------------------------------- Discord wiring
class Bot(discord.Client):
    def __init__(self):
        # v2.15: in the container the only way out is the VPN container's proxy
        proxy = os.environ.get("HTTPS_PROXY") or os.environ.get("https_proxy") or None
        intents = discord.Intents.default()
        # v2.19: reading the scorecard feed channel needs the Message Content intent (Developer Portal > Bot >
        # Privileged Gateway Intents). Only asked for when a feed channel is set, and dropped (with a note) if
        # Discord refuses it, so the slash commands always start.
        intents.message_content = bool(sc and feed_channel() and not os.environ.get("BOT_NO_CONTENT_INTENT"))
        super().__init__(intents=intents, **({"proxy": proxy} if proxy else {}))
        self.tree = app_commands.CommandTree(self)
        self.synced = False

    async def on_ready(self):
        if not getattr(self, "watching", False):
            self.watching = True
            asyncio.create_task(watch_discord_health())
            if sc:
                asyncio.create_task(scorecard_loop())
            asyncio.create_task(ensure_deals_channel())
        if not self.synced:
            for g in self.guilds:                  # per-server commands appear instantly
                self.tree.copy_global_to(guild=g)
                await self.tree.sync(guild=g)
            self.synced = True
        print(f"[{datetime.now():%H:%M:%S}] commands ready as {self.user} in: {', '.join(g.name for g in self.guilds)}",
              flush=True)


def feed_channel():
    try:
        return sc.settings(tb.load_config())["feed_channel_id"] if sc else None
    except Exception:  # noqa: BLE001
        return None


bot = Bot()
_dm_sent = set()


async def ensure_deals_channel():
    """v2.19.3: the eBay deal finder's singles used to post in 🔒・auto-buy when there was no deals channel,
    so singles looked like auto-buy items. Make 🔒・deals (owner + "autobuy_user_ids" only) once, if missing."""
    await bot.wait_until_ready()
    try:
        cfg = cfg_now()
        alerts = cfg.get("alerts") or {}
        if (alerts.get("discord_webhook_deals") or tb.IN_ACTIONS or ac is None or not hasattr(ac, "DEALS_KEY")
                or not (cfg.get("deal_finder") or {}).get("enabled", True) or not bot.guilds):
            return
        token = os.environ.get("DISCORD_BOT_TOKEN") or alerts.get("discord_bot_token")
        g = bot.guilds[0]
        people = {str(x) for x in (alerts.get("autobuy_user_ids") or [])} | ({str(g.owner_id)} if g.owner_id else set())
        res = await asyncio.to_thread(ac.make_private, token, g.id, sorted(people), ac.DEALS_NAME, ac.DEALS_KEY)
        await asyncio.to_thread(ac.save, res["hooks"])
        print(f"   made the private {ac.DEALS_NAME} channel: eBay deals post there now, not in 🔒・auto-buy", flush=True)
    except Exception as e:  # noqa: BLE001
        print(f"   ! couldn't make the private 🔒・deals channel ({tb.redact(e)}); deals stay in bot_output.log", flush=True)


async def watch_discord_health():
    """v2.4.1: the restock bot posts through webhooks; this bot logs in with its own token, so it can still
    reach you when a webhook has been deleted. Every 2 minutes it reads status.json and DMs the server
    owner (and "admin_user_ids") once about each channel whose posts keep failing."""
    await bot.wait_until_ready()
    while not bot.is_closed():
        try:
            health = tb.load_status().get("discord_health") or {}
            for k, h in health.items():
                if not isinstance(h, dict) or not h.get("warned") or (k, h["warned"]) in _dm_sent:
                    continue
                _dm_sent.add((k, h["warned"]))
                text = (f"⚠️ The restock bot can't post in **{tb.hook_label(k)}** ({h.get('copy', 'PC copy')}): "
                        f"`{str(h.get('error', ''))[:200]}`\n"
                        + ("That channel's webhook seems to be deleted or reset: make a new one (channel settings > "
                           "Integrations > Webhooks) and put it in the bot's settings. "
                           if h.get("code") in tb.HOOK_GONE else "")
                        + "Finds for that channel are being kept and will post once it works.")
                ids = {str(x) for x in ((cfg_now().get("alerts") or {}).get("admin_user_ids") or [])}
                ids |= {str(g.owner_id) for g in bot.guilds if g.owner_id}
                for uid in ids:
                    try:
                        user = bot.get_user(int(uid)) or await bot.fetch_user(int(uid))
                        await user.send(text)
                    except Exception as e:  # noqa: BLE001
                        print(f"   ! couldn't DM {uid} about Discord posts failing ({tb.redact(e)})", flush=True)
        except Exception as e:  # noqa: BLE001
            print(f"   ! Discord health check skipped ({tb.redact(e)})", flush=True)
        await asyncio.sleep(120)


async def fail(inter, e):
    print(f"   ! command failed: {tb.redact(e)}", flush=True)
    msg = f"⚠️ That didn't work: `{tb.redact(str(e))[:300]}`"
    if inter.response.is_done():
        await inter.followup.send(msg)
    else:
        await inter.response.send_message(msg, ephemeral=True)


async def respond(inter, builder, *args):
    """For commands that always go to the shops: acknowledge straight away (Discord allows 3s),
    do the slow part in a thread, then reply."""
    await inter.response.defer(thinking=True)
    try:
        cfg = cfg_now()
        result = await asyncio.to_thread(builder, cfg, *args)
        await inter.followup.send(embed=result)
    except Exception as e:  # noqa: BLE001
        await fail(inter, e)


async def respond_data(inter, builder, fresh, *args):
    """For /deals, /boxes, /sealed: instant from the last check, or a shared live check."""
    try:
        cfg = cfg_now()
        snap = snapshot()
        if fresh or not snapshot_usable(snap):     # going to the shops: tell Discord we're on it first
            await inter.response.defer(thinking=True)
        data, t, kind, note = await get_data(cfg, fresh, inter.user.id, snap)
        e = builder(cfg, data, kind, t, *args, note=note)
        if inter.response.is_done():
            await inter.followup.send(embed=e)
        else:
            await inter.response.send_message(embed=e)
    except Exception as e:  # noqa: BLE001
        await fail(inter, e)


@bot.tree.command(name="deals", description="Everything buyable right now within your limits, plus value picks")
@app_commands.describe(fresh="Check the shops right now instead of using the last check")
async def deals_cmd(inter: discord.Interaction, fresh: bool = False):
    await respond_data(inter, build_deals, fresh)


@bot.tree.command(name="boxes", description="Every English booster box in stock right now, cheapest first")
@app_commands.describe(fresh="Check the shops right now instead of using the last check")
async def boxes_cmd(inter: discord.Interaction, fresh: bool = False):
    await respond_data(inter, build_listings, fresh, "box")


@bot.tree.command(name="sealed", description="Starter decks, collections and other sealed products in stock")
@app_commands.describe(fresh="Check the shops right now instead of using the last check")
async def sealed_cmd(inter: discord.Interaction, fresh: bool = False):
    await respond_data(inter, build_listings, fresh, "watch")


async def want_autocomplete(inter: discord.Interaction, current: str):
    try:
        cards = cfg_now()["singles"]["cards"]
    except Exception:  # noqa: BLE001
        return []
    cur = current.lower()
    out = []
    for c in cards:
        label = tb.card_label(c) + ("" if c.get("enabled", True) else " (off)")
        if cur in label.lower():
            out.append(app_commands.Choice(name=label[:100], value=str(c.get("num", ""))[:100]))
    return out[:25]


@bot.tree.command(name="card", description="Look up a card at Elemental Arcade, Good Games and Mayhem")
@app_commands.describe(search="Card number or name, e.g. OP13-120 or sabo")
@app_commands.autocomplete(search=want_autocomplete)
async def card_cmd(inter: discord.Interaction, search: str):
    await respond(inter, build_card, search.strip()[:60])


@bot.tree.command(name="history", description="Price history and lowest price seen for a box or sealed product")
@app_commands.describe(search="e.g. op-18, eb-05 gameology, illustration box")
async def history_cmd(inter: discord.Interaction, search: str):
    try:
        await inter.response.send_message(embed=build_history(cfg_now(), search.strip()[:60]))
    except Exception as e:  # noqa: BLE001
        await fail(inter, e)


if cv:
    async def value_autocomplete(inter: discord.Interaction, current: str):
        try:
            store = await asyncio.to_thread(cv.load_store)
            return [app_commands.Choice(name=label, value=key) for label, key in cv.suggestions(store, current)]
        except Exception:  # noqa: BLE001
            return []

    @bot.tree.command(name="value", description="What a single's worth at the shops now, with its price chart for the last week")
    @app_commands.describe(card="Card number or name, e.g. OP13-120 or sabo wanted (pick a version from the list)",
                           days="How many days to chart, 1 to 7 (default 7)")
    @app_commands.autocomplete(card=value_autocomplete)
    async def value_cmd(inter: discord.Interaction, card: str, days: app_commands.Range[int, 1, 7] = 7):
        await inter.response.defer(thinking=True)
        try:
            cfg = cfg_now()
            tcg = None
            if tp:
                try:
                    tcg = await asyncio.to_thread(tp.load_for, cfg)
                except Exception:  # noqa: BLE001
                    tcg = None
            e, png = await asyncio.to_thread(cv.build, cfg, card.strip()[:100], days, None, None, tcg)
            d = discord.Embed.from_dict(e)
            if png:
                await inter.followup.send(embed=d, file=discord.File(io.BytesIO(png), filename="value.png"))
            else:
                await inter.followup.send(embed=d)
        except Exception as e:  # noqa: BLE001
            await fail(inter, e)


if tp:
    @bot.tree.command(name="tcgp", description="TCGplayer (US) market price for a card or sealed product, in US$ and A$")
    @app_commands.describe(search="Card number, name or product, e.g. OP13-120, sabo wanted, op13 booster box")
    async def tcgp_cmd(inter: discord.Interaction, search: str):
        await inter.response.defer(thinking=True)
        try:
            store = await asyncio.to_thread(tp.load_for, cfg_now())
            await inter.followup.send(embed=discord.Embed.from_dict(tp.lookup_embed(store, search.strip()[:100])))
        except Exception as e:  # noqa: BLE001
            await fail(inter, e)


def build_flip(cfg, item, price):
    store = fp.refresh(tb, cfg)
    title, lines = fp.report(cfg, item, price, store=store)
    return embed(f"💱 {title}", [], BLUE, description="\n".join(lines)[:4000],
                 footer="An estimate from TCGplayer's US market price. Your costs: config.json > \"flip\".")


if fp:
    @bot.tree.command(name="flip", description="What a booster box is worth vs what you'd pay: market price and what a resale leaves")
    @app_commands.describe(item="A set code for its English booster box (OP-18, EB-05), or a TCGplayer product number",
                           price="What you'd pay for it, in A$ (leave out to just see the market and break-even)")
    async def flip_cmd(inter: discord.Interaction, item: str, price: Optional[float] = None):
        await respond(inter, build_flip, item.strip()[:60], price)


if dk:
    pricecheck = app_commands.Group(name="pricecheck", description="What a whole deck costs to buy right now")

    async def deck_autocomplete(inter: discord.Interaction, current: str):
        try:
            return [app_commands.Choice(name=a, value=b) for a, b in dk.suggestions(cfg_now(), current)]
        except Exception:  # noqa: BLE001
            return []

    @pricecheck.command(name="deck", description="What a deck costs at the shops now, and at TCGplayer")
    @app_commands.describe(deck="A saved deck or want-list deck (pick from the list), or paste a decklist")
    @app_commands.autocomplete(deck=deck_autocomplete)
    async def pricecheck_deck(inter: discord.Interaction, deck: str):
        await inter.response.defer(thinking=True)
        try:
            cfg = cfg_now()
            tcg = None
            if tp:
                try:
                    tcg = await asyncio.to_thread(tp.load_for, cfg)
                except Exception:  # noqa: BLE001
                    tcg = None
            e = await asyncio.to_thread(dk.build, cfg, deck.strip()[:4000], None, tcg)
            await inter.followup.send(embed=discord.Embed.from_dict(e))
        except Exception as e:  # noqa: BLE001
            await fail(inter, e)

    @pricecheck.command(name="save", description="Keep a decklist so you can price it any time")
    @app_commands.describe(name="What to call it, e.g. Red/Black Sabo",
                           list="The decklist, e.g. 1xOP12-001 4xOP12-016 4xOP05-015 ...",
                           file="Or attach a .txt decklist export instead")
    async def pricecheck_save(inter: discord.Interaction, name: str, list: str = "",
                              file: Optional[discord.Attachment] = None):
        try:
            text = list
            if file is not None:
                if file.size > 50_000:
                    await inter.response.send_message("That file's too big for a decklist.", ephemeral=True)
                    return
                text += "\n" + (await file.read()).decode("utf-8", "replace")
            cards, warn = dk.parse(text)
            if not cards:
                await inter.response.send_message("No card numbers in that. Paste it like `1xOP12-001 4xOP12-016 ...` "
                                                  "or attach the deck builder's .txt export.", ephemeral=True)
                return
            old = dk.load_decks()["decks"].get(dk._key(name))
            if old and str(old.get("by")) != str(inter.user) and not is_admin(inter, cfg_now()):
                await inter.response.send_message(f"**{old.get('name')}** was saved by {old.get('by')}: pick another "
                                                  "name (or ask an admin).", ephemeral=True)
                return
            what = await asyncio.to_thread(dk.save_deck, name, cards, str(inter.user))
            _audit(_who(inter), f"pricecheck save {name!r} ({sum(q for _, q in cards)} cards)")
        except ValueError as e:
            await inter.response.send_message(f"⚠️ {e}", ephemeral=True)
            return
        except Exception as e:  # noqa: BLE001
            await fail(inter, e)
            return
        n = sum(q for _, q in cards)
        await inter.response.send_message(
            f"✅ {what.capitalize()} **{name.strip()[:60]}**: {n} cards, {len(cards)} different."
            + "".join(f"\n⚠️ {w}" for w in warn) + f"\n`/pricecheck deck deck:{name.strip()[:60]}` to price it.")

    @pricecheck.command(name="list", description="The saved decks, and the decks on your want list")
    async def pricecheck_list(inter: discord.Interaction):
        try:
            await inter.response.send_message(embed=discord.Embed.from_dict(dk.list_embed(cfg_now())))
        except Exception as e:  # noqa: BLE001
            await fail(inter, e)

    @pricecheck.command(name="remove", description="Forget a saved deck (admins, or whoever saved it)")
    @app_commands.autocomplete(deck=deck_autocomplete)
    async def pricecheck_remove(inter: discord.Interaction, deck: str):
        try:
            old = dk.load_decks()["decks"].get(dk._key(deck))
            if old is None:
                await inter.response.send_message("That isn't a saved deck (want-list decks change with `/want`).",
                                                  ephemeral=True)
                return
            if str(old.get("by")) != str(inter.user) and not is_admin(inter, cfg_now()):
                await inter.response.send_message(f"Only {old.get('by')} or an admin can remove that one.",
                                                  ephemeral=True)
                return
            await asyncio.to_thread(dk.remove_deck, deck)
            _audit(_who(inter), f"pricecheck remove {deck!r}")
            await inter.response.send_message(f"🗑️ Removed **{old.get('name')}**.", ephemeral=True)
        except Exception as e:  # noqa: BLE001
            await fail(inter, e)

    bot.tree.add_command(pricecheck)


@bot.tree.command(name="stats", description="Restocks over the last 30 days: shops, hours, how long stock lasted")
async def stats_cmd(inter: discord.Interaction):
    try:
        await inter.response.send_message(embed=build_stats(cfg_now()))
    except Exception as e:  # noqa: BLE001
        await fail(inter, e)


if rt:
    def build_restocks(cfg, shop="", days=30, game="all", now=None):
        """/restocks: every shop's restock trend, or one shop in detail (restock_trend.py)."""
        now = now or time.time()
        ev = tb.read_events(days * 2 + 1)
        g = rt.GAMES.get(game)
        stats = rt.shop_stats(rt.restocks(ev, g), days, now, rt.data_since(ev))
        what = {"onepiece": "One Piece", "pokemon": "Pokémon"}.get(game, "One Piece and Pokémon")
        foot = ("One restock = a shop putting stock up (products within an hour count once) · "
                "from this copy's own log, booster boxes, watched sealed and Pokémon")
        if shop.strip():
            s = rt.find_shop(stats, shop)
            if not s:
                return embed(f"📦 Restocks: {shop.strip()}"[:256], [], GREY,
                             f"No {what} restocks logged for a shop matching **{shop.strip()[:60]}** in the last "
                             f"{days * 2} days. `/restocks` lists the shops that have restocked.", footer=foot)
            return embed(f"📦 Restock trend: {s['shop']}"[:256],
                         [{"name": n, "value": v} for n, v in rt.detail_fields(s, days, now)], PURPLE,
                         f"{what}, last {days} days against the {days} before.", footer=foot)
        since = rt.data_since(ev)
        note = ""
        if since and now - since < days * 2 * 86400:
            note = (f"\nThe log starts {datetime.fromtimestamp(since):%d %b}, so the up/down comparison shows "
                    f"\"building history\" until it covers {days * 2} days.")
        lines = rt.overview_text(stats, days, now)
        return embed(f"📦 Restock trends by shop, last {days} days",
                     [lines_field(f"Shops ({len(stats)})", lines,
                                  "No restocks logged yet. Give it a few days.", limit=12)],
                     PURPLE, f"{what}. Busiest first; the bars are restocks per week.{note}\n"
                             "`/restocks shop:<name>` for one shop in detail.", footer=foot)

    async def restock_shop_autocomplete(inter: discord.Interaction, current: str):
        try:
            names = await asyncio.to_thread(lambda: rt.shop_names(tb.read_events(180)))
        except Exception:  # noqa: BLE001
            return []
        cur = current.lower()
        return [app_commands.Choice(name=n[:100], value=n[:100]) for n in names if cur in n.lower()][:25]

    @bot.tree.command(name="restocks", description="How often each shop restocks, whether it's going up or down, and how long stock lasts")
    @app_commands.describe(shop="One shop in detail (leave empty for every shop)",
                           days="Period to look at, 7 to 90 days (default 30), compared with the one before",
                           game="One Piece, Pokémon or both (default both)")
    @app_commands.choices(game=[app_commands.Choice(name="Both", value="all"),
                                app_commands.Choice(name="One Piece", value="onepiece"),
                                app_commands.Choice(name="Pokémon", value="pokemon")])
    @app_commands.autocomplete(shop=restock_shop_autocomplete)
    async def restocks_cmd(inter: discord.Interaction, shop: str = "", days: app_commands.Range[int, 7, 90] = 30,
                           game: Optional[app_commands.Choice[str]] = None):
        try:
            e = await asyncio.to_thread(build_restocks, cfg_now(), shop[:60], days, game.value if game else "all")
            await inter.response.send_message(embed=e)
        except Exception as e:  # noqa: BLE001
            await fail(inter, e)


@bot.tree.command(name="pricedrops", description="Singles that got the most cheaper in the last few hours")
@app_commands.describe(hours="How far back to compare, 1 to 168 hours (default 6)")
async def pricedrops_cmd(inter: discord.Interaction, hours: int = 0):
    try:
        await inter.response.send_message(embed=build_pricedrops(cfg_now(), hours))
    except Exception as e:  # noqa: BLE001
        await fail(inter, e)


@bot.tree.command(name="drops", description="Releases and drop windows coming up")
async def drops_cmd(inter: discord.Interaction):
    try:
        await inter.response.send_message(embed=build_drops(cfg_now()))
    except Exception as e:  # noqa: BLE001
        await fail(inter, e)


@bot.tree.command(name="recap", description="The daily recap, right now")
async def recap_cmd(inter: discord.Interaction):
    await respond(inter, build_recap)


@bot.tree.command(name="status", description="Is the bot healthy? Last check, speed, shops not loading, drop mode")
async def status_cmd(inter: discord.Interaction):
    try:
        await inter.response.send_message(embed=build_status(cfg_now()))
    except Exception as e:  # noqa: BLE001
        await fail(inter, e)


def build_missed(cfg, link, minutes_ago, note, who):
    reported = time.time() - max(0.0, float(minutes_ago or 0)) * 60
    res = ms.explain(tb, cfg, link, reported=reported)
    if res.get("kind") == "error":
        return embed("🤔 Not a product link", [], GREY, description=res["headline"])
    ms.record(tb, res, who, note)
    lines = [res["headline"]] + res.get("lines", [])
    if res.get("title"):
        lines.append(f"Shop's title: *{res['title'][:200]}*")
    color = {"first": TEAL, "late": ORANGE, "seen": BLUE, "not_found": PURPLE, "filtered": ORANGE,
             "not_watched": GREY}.get(res["kind"], GREY)
    return embed(f"{ms.ICON.get(res['kind'], '•')} {ms.NAME.get(res['kind'], 'Miss')}", [], color,
                 description="\n\n".join(lines)[:4000] + f"\n\n{res['link']}",
                 footer="Logged for /misses. Thanks: this is how the bot learns where it's weak.")


def build_misses(cfg, days):
    head, lines = ms.summary(tb, days)
    return embed(f"🧭 {head}", [], BLUE, description="\n".join(lines)[:4000])


if ms:
    @bot.tree.command(name="missed", description="Someone posted it before the bot? Paste the link and see why")
    @app_commands.describe(link="The product page link", minutes_ago="How many minutes ago you saw it elsewhere (0 = now)",
                           note="Where you saw it, e.g. Fellowship")
    async def missed_cmd(inter: discord.Interaction, link: str, minutes_ago: float = 0.0, note: str = ""):
        await respond(inter, build_missed, link, minutes_ago, note, str(inter.user))

    @bot.tree.command(name="misses", description="What kind of misses happen most (last 30 days)")
    async def misses_cmd(inter: discord.Interaction, days: int = 30):
        await respond(inter, build_misses, max(1, min(365, days)))


# ---------------------------------------------------------------- v2.19: the scorecard
async def post_grades(results):
    """Reply under each graded feed post with its one-line result."""
    for item, res in results:
        ref = item.get("ref") or {}
        if not ref.get("channel_id"):
            continue
        try:
            ch = bot.get_channel(int(ref["channel_id"])) or await bot.fetch_channel(int(ref["channel_id"]))
            mref = discord.MessageReference(message_id=int(ref["message_id"]), channel_id=int(ref["channel_id"]),
                                            fail_if_not_exists=False) if ref.get("message_id") else None
            await ch.send(sc.one_line(res) + f"\n<{item['link']}>", reference=mref,
                          allowed_mentions=discord.AllowedMentions.none())
        except Exception as e:  # noqa: BLE001
            print(f"   ! couldn't post a scorecard grade ({tb.redact(e)})", flush=True)


def build_scorecard(cfg, days):
    title, lines = sc.render(sc.summary(tb, cfg, days))
    color = TEAL if title.startswith("🟢") else ORANGE
    return embed(title, [], color, description="\n".join(lines)[:4000],
                 footer="Targets are in config.json under \"scorecard\" > \"ready\" · /scorecard feed sets the feed")


async def scorecard_loop():
    """Every minute: grade feed links whose wait is over and reply under them. Monday 9am: the weekly scorecard."""
    await bot.wait_until_ready()
    while not bot.is_closed():
        try:
            cfg = cfg_now()
            await post_grades(await asyncio.to_thread(sc.grade_due, tb, cfg))
            s = sc.settings(cfg)
            where = s["post_channel_id"] or s["feed_channel_id"]
            if where and await asyncio.to_thread(sc.weekly_due, tb, cfg):
                e = await asyncio.to_thread(build_scorecard, cfg, 28)
                ch = bot.get_channel(where) or await bot.fetch_channel(where)
                await ch.send(embed=e)
        except Exception as e:  # noqa: BLE001
            print(f"   ! scorecard round skipped ({tb.redact(e)})", flush=True)
        await asyncio.sleep(60)


@bot.event
async def on_message(message):
    if not sc or message.author == bot.user or not message.guild:
        return
    cid = feed_channel()
    if not cid or message.channel.id != cid:
        return
    links, when = sc.message_links(message)
    if not links:
        return
    ref = {"channel_id": message.channel.id, "message_id": message.id}
    added = await asyncio.to_thread(sc.queue, tb, cfg_now(), links, when, ref, "feed", str(message.author))
    if added:
        try:
            await message.add_reaction("⏳")
        except Exception:  # noqa: BLE001
            pass


if sc:
    @bot.tree.context_menu(name="Grade against bot")
    async def grade_menu(inter: discord.Interaction, message: discord.Message):
        await inter.response.defer(ephemeral=True, thinking=True)
        try:
            cfg = cfg_now()
            links, when = sc.message_links(message)
            if not links:
                await inter.followup.send("No product links in that message.", ephemeral=True)
                return
            added = await asyncio.to_thread(sc.queue, tb, cfg, links, when, None, "feed", str(inter.user))
            if not added:
                await inter.followup.send("Already graded (or waiting to be): the same link was posted for this drop.",
                                          ephemeral=True)
                return
            results = await asyncio.to_thread(sc.grade_due, tb, cfg)
            mine = [res for it, res in results if it["link"] in added and not (it.get("ref") or {}).get("channel_id")]
            await post_grades([(it, res) for it, res in results if (it.get("ref") or {}).get("channel_id")])
            wait = round((when + sc.settings(cfg)["grade_after_minutes"] * 60 - time.time()) / 60)
            text = "\n".join(sc.one_line(r) for r in mine) if mine else (
                f"Queued. It's graded {wait} min from now, so a bot alert in the next few minutes still counts.")
            await inter.followup.send(text[:1900], ephemeral=True)
        except Exception as e:  # noqa: BLE001
            await fail(inter, e)

    scorecard_group = app_commands.Group(name="scorecard", description="Is the bot good enough to charge for?")

    @scorecard_group.command(name="show", description="The scorecard: head to head against the feed, uptime, verdict")
    @app_commands.describe(days="How many days back (28 by default)")
    async def scorecard_show(inter: discord.Interaction, days: int = 28):
        cfg = await admin_only(inter)
        if cfg is None:
            return
        await inter.response.defer(ephemeral=True, thinking=True)
        try:
            e = await asyncio.to_thread(build_scorecard, cfg, max(1, min(120, days)))
            if sc.settings(cfg)["feed_channel_id"] and not bot.intents.message_content:
                e.description = ("⚠️ The feed channel is set but the bot can't read messages: turn on **Message Content "
                                 "Intent** (discord.com/developers > your bot > Bot > Privileged Gateway Intents), "
                                 "then run restart_bot.bat.\n\n" + (e.description or ""))[:4000]
            await inter.followup.send(embed=e, ephemeral=True)
        except Exception as ex:  # noqa: BLE001
            await fail(inter, ex)

    @scorecard_group.command(name="feed", description="Pick the channel where another group's alerts arrive")
    @app_commands.describe(channel="Where Fellowship's alerts are followed or forwarded to")
    async def scorecard_feed(inter: discord.Interaction, channel: discord.TextChannel):
        if await admin_only(inter) is None:
            return

        def change(raw):
            raw.setdefault("scorecard", {})["feed_channel_id"] = str(channel.id)

        try:
            _, problems = await asyncio.to_thread(edit_config, change, str(inter.user), f"scorecard feed -> #{channel.name}")
            msg = (f"✅ Feed channel set to {channel.mention}. Next:\n"
                   "1. Turn on **Message Content Intent**: discord.com/developers > your bot > Bot > Privileged "
                   "Gateway Intents.\n"
                   "2. Run **restart_bot.bat** so the bot starts reading the channel.\n"
                   "3. In Fellowship's server, press **Follow** on their alert channel and pick this channel. If "
                   "they don't offer Follow, forward their alerts here instead.\n"
                   "Grade every alert, not only the ones the bot missed, or the numbers come out worse than the bot is.")
            if problems:
                msg += "\n\n⚠️ " + "; ".join(problems)[:500]
            await inter.response.send_message(msg, ephemeral=True)
        except Exception as e:  # noqa: BLE001
            await fail(inter, e)

    bot.tree.add_command(scorecard_group)


@bot.tree.command(name="refused", description="How many shops are refusing the bot right now, and since when")
async def refused_cmd(inter: discord.Interaction):
    try:
        await inter.response.send_message(embed=build_refused(cfg_now()))
    except Exception as e:  # noqa: BLE001
        await fail(inter, e)


@bot.tree.command(name="help", description="What the restock bot's commands do")
async def help_cmd(inter: discord.Interaction):
    await inter.response.send_message(embed=discord.Embed(title="🏴‍☠️ Restock bot commands", description=HELP,
                                                          color=GOLD))


# ---- admin commands
want = app_commands.Group(name="want", description="Your singles want list (admins)",
                          default_permissions=discord.Permissions(manage_guild=True))


async def admin_only(inter):
    cfg = cfg_now()
    if is_admin(inter, cfg):
        return cfg
    await inter.response.send_message("Only server admins can change the bot's settings.", ephemeral=True)
    return None


@want.command(name="list", description="Show the want list")
async def want_list(inter: discord.Interaction):
    cfg = await admin_only(inter)
    if cfg is None:
        return
    cards = cfg["singles"]["cards"]
    on = [c for c in cards if c.get("enabled", True)]
    lines = [f"{'⭐' if c.get('priority') else '🃏'} **{tb.card_label(c)}** x{c['qty']} · max "
             f"{tb.money(c['max'])}" + (f" · {c['deck']}" if c.get("deck") else "") for c in on]
    await inter.response.send_message(embed=embed(f"📝 Want list ({len(on)} on, {len(cards) - len(on)} off)",
                                                  [lines_field("Watching", lines, "Nothing switched on.", 20)], BLUE),
                                      ephemeral=True)


@want.command(name="add", description="Add a card, or change one already on the list")
@app_commands.describe(num="Card number, e.g. OP13-120. DON!! cards have none: type its name, e.g. Gomu Gomu DON",
                       max="Most you'd pay each (AUD)", qty="How many you want",
                       name="Card name (used to search Good Games and Mayhem)", deck="Which deck it's for",
                       priority="Show it first and highlight it")
async def want_add(inter: discord.Interaction, num: str, max: float, qty: int = 1, name: str = "", deck: str = "",
                   priority: bool = False):
    cfg = await admin_only(inter)
    if cfg is None:
        return
    n, match = norm_num(num), None
    if not n:
        n, match = don_entry(num, name)
        if n and not name:
            name = " ".join(w.capitalize() for w in tb.don_words(num)) + " DON!!"
    if not n or max <= 0 or not 1 <= qty <= 50:
        await inter.response.send_message("Use a card number like OP13-120 (or P-105), or for a DON!! card its name "
                                          "with DON in it (e.g. `Gomu Gomu DON`), a max above $0 and a qty from 1 to "
                                          "50.", ephemeral=True)
        return

    def change(raw):
        cards = raw.setdefault("singles", {}).setdefault("cards", [])
        for c in cards:
            if str(c.get("num", "")).upper() == n:
                c.update({"max": max, "qty": qty, "enabled": True})
                if match:
                    c["match"] = match
                if name:
                    c["name"] = name
                if deck:
                    c["deck"] = deck
                if priority:
                    c["priority"] = True
                return "updated", c
        c = {"name": name or n, "num": n, "qty": qty, "max": max, "deck": deck, "priority": priority, "enabled": True}
        if match:
            c["match"] = match
        cards.append(c)
        return "added", c
    try:
        (what, c), problems = await asyncio.to_thread(edit_config, change, f"{inter.user} ({inter.user.id})",
                                                      f"want {num} max={max} qty={qty} name={name!r}")
    except Exception as e:  # noqa: BLE001
        await fail(inter, e)
        return
    if match:
        tip = (f" It's a DON!! card, so a listing counts when its title says DON!! and has: "
               f"`{'`, `'.join(match)}`.")
    else:
        tip = "" if name or c.get("name") != n else " Tip: add name:... so Good Games and Mayhem can be searched too."
    await inter.response.send_message(f"✅ {what.capitalize()} **{tb.card_label(c)}**: x{qty}, max {tb.money(max)}. "
                                      f"The restock bot picks it up on its next check.{tip}", ephemeral=True)


async def _set_enabled(inter, num, on):
    cfg = await admin_only(inter)
    if cfg is None:
        return
    n = norm_num(num) or num.upper()

    def change(raw):
        c = find_want(raw.get("singles", {}).get("cards", []), num)
        if c is not None:
            c["enabled"] = on
        return c
    try:
        c, _ = await asyncio.to_thread(edit_config, change, f"{inter.user} ({inter.user.id})",
                                       f"want {'enable' if on else 'remove'} {n}")
    except Exception as e:  # noqa: BLE001
        await fail(inter, e)
        return
    if c is None:
        await inter.response.send_message(f"{n} isn't on the want list.", ephemeral=True)
    else:
        await inter.response.send_message(f"{'✅ Watching' if on else '⏸️ Stopped watching'} **{tb.card_label(c)}**"
                                          + ("" if on else " (kept on the list switched off; /want enable to bring it back)."),
                                          ephemeral=True)


@want.command(name="remove", description="Stop watching a card (kept on the list, switched off)")
@app_commands.autocomplete(num=want_autocomplete)
async def want_remove(inter: discord.Interaction, num: str):
    await _set_enabled(inter, num, False)


@want.command(name="enable", description="Start watching a switched-off card again")
@app_commands.autocomplete(num=want_autocomplete)
async def want_enable(inter: discord.Interaction, num: str):
    await _set_enabled(inter, num, True)


bot.tree.add_command(want)


@bot.tree.command(name="boxmax", description="Set the most you'd pay for a booster box (AUD)")
@app_commands.default_permissions(manage_guild=True)
async def boxmax_cmd(inter: discord.Interaction, price: float):
    cfg = await admin_only(inter)
    if cfg is None:
        return
    if not 20 <= price <= 5000:
        await inter.response.send_message("Pick a price between $20 and $5,000.", ephemeral=True)
        return
    try:
        await asyncio.to_thread(edit_config, lambda raw: raw.setdefault("sealed", {}).__setitem__("max_price", price),
                                f"{inter.user} ({inter.user.id})", f"boxmax {price}")
    except Exception as e:  # noqa: BLE001
        await fail(inter, e)
        return
    await inter.response.send_message(f"✅ Booster box max is now **{tb.money(price)}**.", ephemeral=True)


@bot.tree.command(name="mute", description="No @pings or phone pushes for a while (finds still post)")
@app_commands.default_permissions(manage_guild=True)
@app_commands.describe(hours="How long, up to 72 hours")
async def mute_cmd(inter: discord.Interaction, hours: float = 8.0):
    cfg = await admin_only(inter)
    if cfg is None:
        return
    hours = min(max(hours, 0.25), 72)
    until = time.time() + hours * 3600
    controls = tb.read_controls()
    controls["mute_until"] = round(until)
    tb.atomic_write_json(tb.CONTROLS_PATH, controls)
    tb.append_text(AUDIT_PATH, f"{datetime.now():%Y-%m-%d %H:%M:%S}  {inter.user} ({inter.user.id})  mute {hours}h\n", 500_000)
    await inter.response.send_message(f"🔕 Pings off until **{datetime.fromtimestamp(until):%a %I:%M %p}**. "
                                      f"Finds still post in the channels. `/unmute` to turn them back on.", ephemeral=True)


@bot.tree.command(name="unmute", description="Turn @pings and phone pushes back on")
@app_commands.default_permissions(manage_guild=True)
async def unmute_cmd(inter: discord.Interaction):
    cfg = await admin_only(inter)
    if cfg is None:
        return
    controls = tb.read_controls()
    controls.pop("mute_until", None)
    tb.atomic_write_json(tb.CONTROLS_PATH, controls)
    await inter.response.send_message("🔔 Pings are back on.", ephemeral=True)


# ---------------------------------------------------------------- v2.16: shops asking for human verification
def build_captcha(cfg, resume=""):
    """/captcha: the shops paused because they asked the bot for human verification; resume:<shop> tries one again.
    The bot never solves or gets round a challenge - Resume only means "I've looked, try the shop again"."""
    ng = getattr(tb, "netguard", None)
    if ng is None:
        return "CAPTCHA detection isn't installed on this copy (netguard.py is missing)."
    if ng.settings(cfg)["enabled"]:
        return "Security is switched on here, so paused shops and their Resume buttons are on the Security page (open_security.bat)."
    if not ng.captcha_watch.settings(cfg)["enabled"]:
        return 'CAPTCHA detection is switched off in config.json ("security" > "captcha" > "enabled").'
    out = []
    if str(resume or "").strip():
        done = ng.resume_matching(tb, resume, cfg)
        out.append(f"▶️ Trying again on the next check: **{', '.join(done)}**. If a shop challenges the bot again it'll be "
                   f"paused again." if done else f"No paused shop matches “{str(resume)[:60]}”.")
    rows = ng.watch_list(tb, cfg)
    if not rows:
        out.append("🧩 No shop is asking the bot for human verification right now.")
        return "\n".join(out)
    out.append(f"🧩 **{len(rows)} shop(s) paused** (the bot isn't checking them and won't try to get round it):")
    for r in rows[:30]:
        since = f"<t:{int(r['since'])}:R>" if r.get("since") else "recently"
        if r["needs_you"]:
            what = f"waiting for you - open https://{r['host']} in your browser, then `/captcha resume:{r['name']}`"
            if r.get("try_at") and float(r["try_at"]) > time.time():      # v2.20
                what += f" (the bot also tries once by itself <t:{int(r['try_at'])}:R>)"
        else:
            what = f"asked to slow down; the bot tries again by itself <t:{int(r['until'])}:R>"
        out.append(f"• **{ng.captcha_watch.shop_link(r['name'], r['host'])}** ({r['kind']}, since {since}): {what}")
    if len(rows) > 30:
        out.append(f"…and {len(rows) - 30} more")
    return "\n".join(out)[:1900]


@bot.tree.command(name="captcha", description="Shops asking the bot for human verification; resume one after you've checked it")
@app_commands.default_permissions(manage_guild=True)
@app_commands.describe(resume="A paused shop to try again (its name or web address), or 'all'")
async def captcha_cmd(inter: discord.Interaction, resume: str = ""):
    cfg = await admin_only(inter)
    if cfg is None:
        return
    try:
        text = build_captcha(cfg, resume)
        if str(resume or "").strip():
            tb.append_text(AUDIT_PATH, f"{datetime.now():%Y-%m-%d %H:%M:%S}  {inter.user} ({inter.user.id})  captcha resume {resume[:80]}\n", 500_000)
        await inter.response.send_message(text, ephemeral=True)
    except Exception as e:  # noqa: BLE001
        await fail(inter, e)


# ---------------------------------------------------------------- Pokémon
POKE_YELLOW = 0xFFCB05
POKE_STALE = 30 * 60             # a Pokémon snapshot older than this gets a live check instead
REPORTS_PATH = os.path.join(tb.HERE, "instore_reports.jsonl")
REPORT_COOLDOWN = 120            # seconds between two /pokemon report posts from the same person
_report_cd = {}


class PokeLive(Live):
    """A live Pokémon check, shared by everyone asking at the same time."""

    def _run(self, cfg):
        tb.begin_check(cfg, None, skip_down=False)
        res = pw.check(cfg, tb)
        self.result = {"finds": res.finds, "listings": res.all_listings(),
                       "down": sorted({shop for (shop, _), ls in res.listings.items() if ls is None})}
        self.t = time.time()
        return self.result


POKE_LIVE = PokeLive()


async def poke_data(cfg, fresh, user_id):
    snap = snapshot().get("pokemon") or {}
    if not fresh and snap.get("ts") and time.time() - snap["ts"] < POKE_STALE:
        return snap, snap["ts"], "snapshot", ""
    note = "" if fresh else "The restock bot hasn't checked Pokémon in the last half hour, so this is a live check."
    if fresh:
        left = _cooldown.get(("poke", user_id), 0) - time.time()
        if left > 0 and POKE_LIVE.result is not None:
            return POKE_LIVE.result, POKE_LIVE.t, "live", f"Fresh checks are limited to one per {FRESH_COOLDOWN}s each."
        _cooldown[("poke", user_id)] = time.time() + FRESH_COOLDOWN
    data, t = await POKE_LIVE.get(cfg)
    return data, t, "live", note


def build_poke_stock(cfg, data, kind, ts, note=""):
    pc = pw.settings(cfg)
    listings = data.get("listings") or []
    fields = []
    for s in pc["sections"]:
        if not (s["enabled"] and s["queries"]):
            continue
        rows = [l for l in listings if l.get("section") == s["slug"]]

        def within(l):
            return l.get("available") and 0 < l.get("price", 0) <= (l.get("max") or 0)

        buy = sorted([l for l in rows if within(l)], key=lambda l: l["price"])
        pre = sorted([l for l in rows if not l.get("available")], key=lambda l: (l.get("ptype", ""), l.get("price", 0)))
        over = sorted([l for l in rows if l.get("available") and not within(l)], key=lambda l: l.get("price", 0))
        lines = [f"✅ [{tb._short(l['name'], 55)}]({link(l)}) **{tb.money(l['price'])}** · {l['shop']}" for l in buy]
        lines += [f"⏳ [{tb._short(l['name'], 55)}]({l['url']})" + (f" {tb.money(l['price'])}" if l.get("price") else "")
                  + f" · {l['shop']}" for l in pre]
        lines += [f"▫️ [{tb._short(l['name'], 55)}]({l['url']}) {tb.money(l['price'])} · {l['shop']}" for l in over]
        fields.append(lines_field(f"{s['emoji']} {s['name']}: {len(buy)} within your max · {len(pre)} not buyable yet · "
                                  f"{len(over)} over your max", lines, "Nothing listed at the shops yet.", 10))
    down = data.get("down") or []
    if down:
        fields.append({"name": "⚠️ Couldn't check", "value": ", ".join(down)[:1000]})
    desc = ("✅ in stock at or under your max (link goes to checkout) · ⏳ listed or pre-order, not buyable yet · "
            "▫️ in stock over your max")
    return embed("⚡ Pokémon at the shops", fields, POKE_YELLOW, desc + (f"\n{note}" if note else ""), footer(kind, ts))


def build_poke_releases(cfg):
    now = datetime.now()
    lines = [x[1] for x in pw.calendar_lines(cfg, now, 180)]
    wins = [w for w in tb.parse_windows(cfg) if tb.POKE in w.get("games", []) and w["end"] > now]
    wl = [f"🚨 {w['name']}: {w['start']:%a %d %b %I:%M %p} to {w['end']:%I:%M %p}, every {w['every']}s" for w in wins]
    return embed("⚡ Pokémon releases", [
        lines_field("In-store days (next 6 months)", lines, "Nothing in the next 6 months.", 10),
        lines_field("Drop mode (the PC copy checks those releases every minute)", wl, "None.", 6),
    ], POKE_YELLOW, "Dates can change. #pokemon-in-store gets a post the night before and at 7am on the day.")


def read_reports(hours=24, game="pokemon"):
    """Sightings from instore_reports.jsonl for one game (rows from before v2.10 have no game: Pokémon)."""
    cutoff = time.time() - hours * 3600
    out = []
    try:
        with open(REPORTS_PATH, encoding="utf-8") as fh:
            for line in fh:
                try:
                    r = json.loads(line)
                except ValueError:
                    continue
                if r.get("t", 0) >= cutoff and (r.get("game") or "pokemon") == game:
                    out.append(r)
    except OSError:
        pass
    return out


def save_report(user, store, what, price, game="pokemon"):
    tb.append_text(REPORTS_PATH, json.dumps({"t": int(time.time()), "user": str(user), "user_id": user.id,
                                             "store": store, "what": what, "price": price, "game": game},
                                            ensure_ascii=False) + "\n", 1_000_000)


def clean(text, n):
    """One line of plain text: no @everyone/@here, no role or user mentions, no masked links."""
    t = re.sub(r"\s+", " ", str(text or "")).strip()
    t = re.sub(r"@(everyone|here)", r"@ \1", t)                # embeds never ping, but keep it tidy
    t = re.sub(r"<@[!&]?\d+>", "@someone", t)
    t = t.replace("](", "] (")
    return t[:n]


async def post_report(cfg, hook, user, store, what, price, photo, game="pokemon"):
    """The sighting, as a post in #pokemon-in-store / #onepiece-in-store (with the photo, if one came with it).
    Returns the ping used ("" if none)."""
    import aiohttp       # comes with discord.py
    alerts = cfg.get("alerts") or {}
    if game == "pokemon":
        role = pw.ping(alerts) if tb.ping_allowed(cfg, []) else ""
        color, cmd, name = POKE_YELLOW, "/pokemon report", pw.bot_name(alerts)
    else:
        role = alerts.get("discord_ping", "") if tb.ping_allowed(cfg, []) else ""
        color, cmd, name = (oi.RED if oi else 0xD62828), "/onepiece report", alerts.get("bot_name") or "One Piece Restock"
    e = discord.Embed(title=f"📍 In store now: {what}"[:256], color=color,
                      description=f"Reported <t:{int(time.time())}:R>. Stock goes fast, so it may be gone by the time "
                                  f"you get there.")
    e.add_field(name="Store", value=store or "-", inline=True)
    if price:
        e.add_field(name="Price", value=tb.money(price), inline=True)
    e.add_field(name="Seen by", value=user.mention, inline=True)
    e.set_footer(text=f"Spotted some? {cmd}")
    kwargs = {}
    if photo is not None and (photo.content_type or "").startswith("image/") and photo.size <= 8 * 1024 * 1024:
        fname = re.sub(r"[^\w.-]", "_", photo.filename or "photo.jpg")[:60]
        kwargs["file"] = discord.File(io.BytesIO(await photo.read()), filename=fname)
        e.set_image(url=f"attachment://{fname}")
    async with aiohttp.ClientSession(trust_env=True) as session:
        wh = discord.Webhook.from_url(hook, session=session)
        await wh.send(content=role or None, embed=e, username=name, wait=True,
                      allowed_mentions=discord.AllowedMentions(everyone=False, users=False, roles=bool(role)), **kwargs)
    return bool(role)


# ---------------------------------------------------------------- v2.5: /watch, /ebay, /bought
WATCH_GREEN, WATCH_RED = 0x2A9D8F, 0xE63946


def _who(inter):
    return f"{inter.user} ({inter.user.id})"


def _audit(who, what):
    tb.append_text(AUDIT_PATH, f"{datetime.now():%Y-%m-%d %H:%M:%S}  {who}  {what}\n", 500_000)


if lw:
    watch = app_commands.Group(name="watch", description="Watch any product link until it's buyable under your max (admins)",
                               default_permissions=discord.Permissions(manage_guild=True))

    def _fetch(url):
        return tb.HTTP.fetch(url, tries=2)

    async def watch_autocomplete(inter: discord.Interaction, current: str):
        cur = current.lower()
        out = []
        for it in lw.load():
            label = it["name"] or lw.shop_name(it["url"])
            if cur in label.lower() or cur in it["url"].lower():
                out.append(app_commands.Choice(name=label[:100], value=it["id"]))
        return out[:25]

    @watch.command(name="add", description="Watch a product page; alerts when it's buyable at or under your max")
    @app_commands.describe(link="The product page (any shop)", max="Most you'd pay (AUD). Leave out = any price",
                           name="A short name for it (otherwise the page's own title)",
                           qty="Also give a one-click link to buy this many (e.g. the shop's limit)")
    async def watch_add(inter: discord.Interaction, link: str, max: Optional[float] = None, name: str = "",
                        qty: Optional[app_commands.Range[int, 1, 10]] = None):
        cfg = await admin_only(inter)
        if cfg is None:
            return
        await inter.response.defer(ephemeral=True, thinking=True)
        try:
            url = lw.clean_url(link.strip().strip("<>"))
            r = await asyncio.to_thread(lw.read, url, _fetch)
            title = name.strip() or (r.get("title") or "")[:120]
            item, what = await asyncio.to_thread(lw.add, url, max, title, str(inter.user), None, qty)
            _audit(_who(inter), f"watch add {url} max={max} name={title!r}")
        except ValueError as e:
            await inter.followup.send(f"⚠️ {e}", ephemeral=True)
            return
        except Exception as e:  # noqa: BLE001
            await fail(inter, e)
            return
        label = item.get("name") or lw.shop_name(url)
        mx = f"max **{tb.money(max)}**" if max else "**any price**"
        if (item.get("qty") or 1) > 1:
            mx += f" · alerts include a buy-{item['qty']} link"
        if r.get("ok"):
            within = not max or (r["price"] is not None and r["price"] <= max + 0.001)
            now = f"Right now: **{r['status']}** at **{tb.money(r['price'])}**"
            if r.get("buyable") and within:
                now += " ✅ already within your max, so the alert comes on the bot's next check (within 5 min)."
            elif r.get("buyable"):
                now += " 💸 over your max. You'll hear when the price comes down."
            else:
                now += ". You'll get an alert the moment it's buyable" + (" at or under your max." if max else ".")
            color = WATCH_GREEN
        else:
            now = (f"⚠️ The bot couldn't read a price and stock from that page ({r.get('problem')}). It's on the list "
                   "and will keep trying, but if `/watch list` keeps showing this, that shop can't be watched this way.")
            color = ORANGE
        e = discord.Embed(title=f"🔗 {'Watching' if what == 'added' else 'Updated'}: {label}"[:256], url=url,
                          color=color, description=f"{mx} · checked every 5 minutes by the PC bot\n\n{now}")
        e.set_footer(text="/watch list to see everything watched · /watch remove to stop")
        await inter.followup.send(embed=e, ephemeral=True)

    @watch.command(name="list", description="Everything you're watching, and what each page said last check")
    async def watch_list(inter: discord.Interaction):
        cfg = await admin_only(inter)
        if cfg is None:
            return
        items = lw.load()
        if not items:
            await inter.response.send_message("Nothing watched yet. `/watch add link:<product page> max:<price>`",
                                              ephemeral=True)
            return
        last = (tb.load_status().get("watch_last") or {})
        lines = []
        for it in items:
            r = last.get(it["id"])
            line = lw.describe(it, r)
            if it.get("auto"):
                line += " · 🤖 added by the scorecard (quiet)"
            if r and r.get("ts"):
                line += f" · {datetime.fromtimestamp(r['ts']):%I:%M %p}".replace(" 0", " ")
            lines.append(f"{line}\n<{it['url']}>")
        mine = sum(1 for it in items if not it.get("auto"))
        e = embed(f"🔗 Watched links ({mine}/{lw.MAX_WATCHES})" + (f" + {len(items) - mine} added by the scorecard" if mine < len(items) else ""), [], BLUE, description="\n".join(lines)[:4000],
                  footer="✅ buyable within your max · 💸 buyable but over · ⏳ not buyable yet · ⚠️ page not readable")
        await inter.response.send_message(embed=e, ephemeral=True)

    @watch.command(name="remove", description="Stop watching a link")
    @app_commands.describe(item="Which one (start typing its name)")
    @app_commands.autocomplete(item=watch_autocomplete)
    async def watch_remove(inter: discord.Interaction, item: str):
        cfg = await admin_only(inter)
        if cfg is None:
            return
        try:
            hit = await asyncio.to_thread(lw.remove, item)
        except Exception as e:  # noqa: BLE001
            await fail(inter, e)
            return
        if hit is None:
            await inter.response.send_message("Couldn't find that one. Pick it from the list as you type, or "
                                              "paste its link.", ephemeral=True)
            return
        _audit(_who(inter), f"watch remove {hit.get('url')}")
        await inter.response.send_message(f"🗑️ Stopped watching **{hit.get('name') or lw.shop_name(hit['url'])}**.",
                                          ephemeral=True)

    bot.tree.add_command(watch)


if ew:
    ebay = app_commands.Group(name="ebay", description="The eBay watch list (admins)",
                              default_permissions=discord.Permissions(manage_guild=True))
    _ebay_lock = threading.Lock()
    _ebay_last_check = [0.0]
    EBAY_EXCLUDE = ["proxy", "custom", "replica", "fake", "orica", "reprint", "fan art", "digital", "lot", "bundle"]
    _STOP = {"the", "and", "for", "with", "card", "cards", "new", "x"}

    def edit_ebay(change, who, what):
        """Change ebay_watch.json safely (backup, atomic write, audit.log). The bot reads it every check."""
        with _ebay_lock:
            with open(ew.WATCH_PATH, encoding="utf-8-sig") as f:
                old = f.read()
            raw = json.loads(old)
            result = change(raw)
            with open(ew.WATCH_PATH + ".bak", "w", encoding="utf-8") as f:
                f.write(old)
            tb.atomic_write_json(ew.WATCH_PATH, raw, indent=2, ensure_ascii=False)
            _audit(who, what)
            return result

    def _ebay_cards_raw():
        try:
            with open(ew.WATCH_PATH, encoding="utf-8-sig") as f:
                return json.load(f).get("cards") or []
        except Exception:  # noqa: BLE001
            return []

    async def ebay_autocomplete(inter: discord.Interaction, current: str):
        cur = current.lower()
        out = []
        for c in _ebay_cards_raw():
            n = str(c.get("name") or "")
            label = n + ("" if c.get("enabled", True) else " (off)")
            if cur in label.lower():
                out.append(app_commands.Choice(name=label[:100], value=n[:100]))
        return out[:25]

    def _find_card(raw, name):
        cards = raw.get("cards") or []
        exact = [c for c in cards if str(c.get("name", "")).lower() == name.lower()]
        if exact:
            return exact[0]
        part = [c for c in cards if name.lower() in str(c.get("name", "")).lower()]
        return part[0] if len(part) == 1 else None

    @ebay.command(name="list", description="What the bot watches on eBay, and the max for each")
    async def ebay_list(inter: discord.Interaction):
        cfg = await admin_only(inter)
        if cfg is None:
            return
        cards = _ebay_cards_raw()
        on = [c for c in cards if c.get("enabled", True)]
        off = [c for c in cards if not c.get("enabled", True)]
        lines = [f"🔎 **{c.get('name')}** · max {tb.money(float(c.get('max') or 0))} delivered" for c in on]
        lines += [f"⏸️ ~~{c.get('name')}~~ (off)" for c in off]
        key = "✅ eBay key works" if (tb.load_status().get("ebay_state") == "ok") else "⚠️ eBay key not working yet"
        e = embed(f"🛒 eBay watch ({len(on)} on)", [], BLUE, description="\n".join(lines)[:4000] or "Nothing yet.",
                  footer=f"{key} · /ebay check for what's listed now · /ebay max to change a price")
        await inter.response.send_message(embed=e, ephemeral=True)

    @ebay.command(name="max", description="Change the most you'd pay (delivered) for something on the eBay watch")
    @app_commands.describe(item="Which one (start typing)", price="Most you'd pay in AUD, delivered")
    @app_commands.autocomplete(item=ebay_autocomplete)
    async def ebay_max(inter: discord.Interaction, item: str, price: float):
        cfg = await admin_only(inter)
        if cfg is None:
            return
        if price <= 0:
            await inter.response.send_message("Use a price above $0 (or `/ebay remove` to stop watching).",
                                              ephemeral=True)
            return

        def change(raw):
            c = _find_card(raw, item)
            if c is None:
                return None
            old = c.get("max")
            c["max"], c["enabled"] = round(price, 2), True
            return c.get("name"), old
        try:
            res = await asyncio.to_thread(edit_ebay, change, _who(inter), f"ebay max {item!r} {price}")
        except Exception as e:  # noqa: BLE001
            await fail(inter, e)
            return
        if res is None:
            await inter.response.send_message("That isn't on the eBay watch. Pick it from the list as you type.",
                                              ephemeral=True)
            return
        n, old = res
        await inter.response.send_message(f"✅ **{n}**: max {tb.money(float(old or 0))} → **{tb.money(price)}** "
                                          "delivered. Used from the bot's next eBay check.", ephemeral=True)

    @ebay.command(name="add", description="Watch something new on eBay")
    @app_commands.describe(name="What to call it, e.g. Zoro OP01-025 PSA 10",
                           max="Most you'd pay in AUD, delivered (item + postage + GST)",
                           search="What to type into eBay, e.g. zoro op01-025 psa 10",
                           exclude="Words that mean it's the wrong listing, comma separated, e.g. japanese, psa 9")
    async def ebay_add(inter: discord.Interaction, name: str, max: float, search: str, exclude: str = ""):
        cfg = await admin_only(inter)
        if cfg is None:
            return
        words = [w for w in re.findall(r"[a-z0-9][a-z0-9-]*", search.lower()) if len(w) >= 2 and w not in _STOP]
        if max <= 0 or not words:
            await inter.response.send_message("Give it a max above $0 and some search words.", ephemeral=True)
            return
        extra = [w.strip().lower() for w in exclude.split(",") if w.strip()]
        card = {"name": name.strip()[:100], "max": round(max, 2), "search": [search.strip()[:100]],
                "must_have": words[:8], "exclude": list(dict.fromkeys(EBAY_EXCLUDE + extra)),
                "note": f"Added with /ebay add by {inter.user} on {datetime.now():%d %b %Y}.", "enabled": True}

        def change(raw):
            cards = raw.setdefault("cards", [])
            for c in cards:
                if str(c.get("name", "")).lower() == card["name"].lower():
                    c.update({k: card[k] for k in ("max", "search", "must_have", "enabled")})
                    if extra:
                        c["exclude"] = list(dict.fromkeys((c.get("exclude") or []) + extra))
                    return "updated"
            cards.append(card)
            return "added"
        try:
            what = await asyncio.to_thread(edit_ebay, change, _who(inter), f"ebay add {name!r} max={max} q={search!r}")
        except Exception as e:  # noqa: BLE001
            await fail(inter, e)
            return
        await inter.response.send_message(
            f"✅ {what.capitalize()} **{card['name']}** on the eBay watch: max {tb.money(max)} delivered.\n"
            f"A listing's title must contain all of: `{'`, `'.join(card['must_have'])}`, and none of the skip words. "
            "Run `/ebay check` to see what that catches right now.", ephemeral=True)

    @ebay.command(name="remove", description="Stop watching something on eBay (kept on the list, switched off)")
    @app_commands.autocomplete(item=ebay_autocomplete)
    async def ebay_remove(inter: discord.Interaction, item: str):
        cfg = await admin_only(inter)
        if cfg is None:
            return

        def change(raw):
            c = _find_card(raw, item)
            if c is not None:
                c["enabled"] = False
                return c.get("name")
            return None
        try:
            n = await asyncio.to_thread(edit_ebay, change, _who(inter), f"ebay remove {item!r}")
        except Exception as e:  # noqa: BLE001
            await fail(inter, e)
            return
        await inter.response.send_message(f"⏸️ Stopped watching **{n}** on eBay (`/ebay max` switches it back on)."
                                          if n else "That isn't on the eBay watch.", ephemeral=True)

    def _ebay_live(cfg):
        cards, _ = ew.load_watch()
        cid, secret = ew.credentials(cfg)
        if not cid:
            return None, "No eBay key yet (see the top of ebay_watch.py)."
        out, now = [], time.time()
        for c in cards:
            try:
                hits = ew._search_card(cid, secret, c, now, cap=c["max"] * 1.5)
            except ew.EbayError as e:
                return None, str(e)
            hits.sort(key=lambda h: h[1][3])
            out.append((c, hits))
        return out, None

    @ebay.command(name="check", description="Search eBay right now: the cheapest listing for each watched item")
    async def ebay_check(inter: discord.Interaction):
        cfg = await admin_only(inter)
        if cfg is None:
            return
        if time.time() - _ebay_last_check[0] < 60:
            await inter.response.send_message("eBay was checked under a minute ago. Try again shortly.",
                                              ephemeral=True)
            return
        _ebay_last_check[0] = time.time()
        await inter.response.defer(ephemeral=True, thinking=True)
        try:
            res, problem = await asyncio.to_thread(_ebay_live, cfg)
        except Exception as e:  # noqa: BLE001
            await fail(inter, e)
            return
        if problem:
            await inter.followup.send(f"⚠️ {problem}", ephemeral=True)
            return
        lines = []
        for c, hits in res:
            if not hits:
                lines.append(f"⏳ **{c['name']}** (max {tb.money(c['max'])}): nothing close listed")
                continue
            it, cost = hits[0]
            url = str(it.get("itemWebUrl") or "").split("?")[0]
            mark = "✅" if cost[3] <= c["max"] + 0.001 else "💸"
            under = sum(1 for _, k in hits if k[3] <= c["max"] + 0.001)
            lines.append(f"{mark} **{c['name']}** (max {tb.money(c['max'])}): cheapest [{tb.money(cost[3])} delivered]"
                         f"({url})" + (f" · {under} within your max" if under else ""))
        e = embed("🛒 eBay right now", [], BLUE, description="\n".join(lines)[:4000],
                  footer="✅ within your max · 💸 over your max (shown up to 1.5× it) · prices include postage and GST")
        await inter.followup.send(embed=e, ephemeral=True)

    bot.tree.add_command(ebay)


@bot.tree.command(name="desk", description="Desk mode: the PC opens the checkout tab itself when a target comes in stock")
@app_commands.default_permissions(manage_guild=True)
@app_commands.describe(mode="on or off", hours="How long to stay on (default 12, up to 72)")
@app_commands.choices(mode=[app_commands.Choice(name="on", value="on"), app_commands.Choice(name="off", value="off")])
async def desk_cmd(inter: discord.Interaction, mode: app_commands.Choice[str], hours: Optional[float] = 12.0):
    cfg = await admin_only(inter)
    if cfg is None:
        return
    controls = tb.read_controls()
    if mode.value == "on":
        h = max(0.25, min(72.0, float(hours or 12)))
        until = time.time() + h * 3600
        controls["desk_until"] = round(until)
        msg = (f"🖥️ **Desk mode on** until {datetime.fromtimestamp(until):%a %I:%M %p}. When a booster box, watched "
               "sealed product or /watch link comes in stock within your max, the PC opens its checkout tab in your "
               "browser. At most 2 tabs a minute; never for new-listing alerts. Be signed in to the shops with your "
               "card saved, so all that's left is paying.")
    else:
        controls.pop("desk_until", None)
        msg = "🖥️ Desk mode off. Alerts still post as usual."
    try:
        tb.atomic_write_json(tb.CONTROLS_PATH, controls)
        _audit(_who(inter), f"desk {mode.value} hours={hours}")
    except Exception as e:  # noqa: BLE001
        await fail(inter, e)
        return
    await inter.response.send_message(msg, ephemeral=True)


if ab:
    autobuy = app_commands.Group(name="autobuy", description="Your PC checks out restocks by itself (server owner only)",
                                 default_permissions=discord.Permissions(manage_guild=True))

    # v2.11.3: friends are in the server, so auto-buy is the server owner's alone (plus anyone listed in
    # "autobuy_user_ids" under "alerts"), even if they're admins; and its posts go to a channel only they can see.
    def autobuy_people(inter, cfg):
        ids = {str(x) for x in ((cfg.get("alerts") or {}).get("autobuy_user_ids") or [])}
        owner = getattr(inter.guild, "owner_id", None)
        if owner:
            ids.add(str(owner))
        return ids

    async def autobuy_only(inter):
        cfg = cfg_now()
        if inter.guild is not None and str(inter.user.id) in autobuy_people(inter, cfg):
            return cfg
        await inter.response.send_message("Auto-buy belongs to the server owner, so only they can see or change it.",
                                          ephemeral=True)
        return None

    async def ensure_private(inter, cfg):
        """Make 🔒・auto-buy (only you and the bot can see it) the first time. Returns a line to tell you, or ""."""
        if (cfg.get("alerts") or {}).get("discord_webhook_autobuy"):
            return ""
        if ac is None or not hasattr(ac, "make_private"):
            return "\n⚠️ Run update_bot.bat so the bot can make your private 🔒・auto-buy channel; until then results stay on the PC."
        token = os.environ.get("DISCORD_BOT_TOKEN") or (cfg.get("alerts") or {}).get("discord_bot_token")
        if not inter.response.is_done():
            await inter.response.defer(ephemeral=True, thinking=True)
        try:
            people = autobuy_people(inter, cfg) | {str(inter.user.id)}
            res = await asyncio.to_thread(ac.make_private, token, inter.guild_id, sorted(people))
            await asyncio.to_thread(ac.save, res["hooks"])
            _audit(_who(inter), "autobuy private channel")
        except Exception as e:  # noqa: BLE001
            return (f"\n⚠️ Couldn't make the private 🔒・auto-buy channel ({tb.redact(str(e))[:150]}). Until it exists, "
                    "results stay in bot_output.log on the PC. The bot needs Manage Channels and Manage Webhooks.")
        return "\n🔒 Made **🔒・auto-buy**, a channel only you can see. Results and checkout screenshots go there."

    async def reply(inter, content=None, **kw):
        if inter.response.is_done():
            await inter.followup.send(content, ephemeral=True, **kw)
        else:
            await inter.response.send_message(content, ephemeral=True, **kw)

    def _ab_save(update):
        controls = tb.read_controls()
        cur = dict(controls.get("autobuy") or {})
        cur.update(update)
        controls["autobuy"] = {k: v for k, v in cur.items() if v is not None}
        tb.atomic_write_json(tb.CONTROLS_PATH, controls)

    @autobuy.command(name="set", description="Turn auto-buy on (test or live) or off, and set its limits")
    @app_commands.describe(mode="off, test (everything but paying) or live (really buys)",
                           per_order="Most a single order may cost, postage included (A$)",
                           per_day="Most it may spend in a day (A$)",
                           per_week="Most it may spend Monday to Sunday (A$)",
                           per_month="Most it may spend in a calendar month (A$)",
                           hours="Switch itself off after this many hours (0 = stays on until you turn it off)")
    @app_commands.choices(mode=[app_commands.Choice(name=m, value=m) for m in ("off", "test", "live")])
    async def autobuy_set(inter: discord.Interaction, mode: app_commands.Choice[str], per_order: Optional[float] = None,
                          per_day: Optional[float] = None, per_week: Optional[float] = None,
                          per_month: Optional[float] = None, hours: Optional[float] = None):
        cfg = await autobuy_only(inter)
        if cfg is None:
            return
        upd = {"mode": mode.value}
        if per_order is not None:
            upd["per_order"] = max(0.0, float(per_order))
        for k, v in (("per_day", per_day), ("per_week", per_week), ("per_month", per_month)):
            if v is not None:
                upd[k] = max(0.0, float(v))
        if hours is not None:
            upd["until"] = round(time.time() + float(hours) * 3600) if hours > 0 else 0
        elif mode.value != "off":
            upd["until"] = 0
        try:
            _ab_save(upd)
            _audit(_who(inter), f"autobuy set {upd}")
        except Exception as e:  # noqa: BLE001
            await fail(inter, e)
            return
        s = ab.settings(tb, cfg)
        limits = f"{tb.money(s['per_order'])} an order (postage included), {tb.money(s['per_day'])} a day, " \
                 f"{tb.money(s['per_week'])} a week, {tb.money(s['per_month'])} a month, " \
                 f"{s['orders_per_day']} orders a day"
        items = ab.load_items(tb)
        want = [it for it in items if it["on"] and it["bought"] < it["qty"]]
        what = " + ".join({"boxes": "booster boxes", "watch": "/watch links", "sealed": "watched sealed",
                           "list": f"your list ({len(want)} item(s) still wanted, `/autobuy list`)"}.get(w, w)
                          for w in s["what"]) + ("" if s["preorders"] else ", no pre-orders")
        if s["mode"] == "off":
            msg = "🤖 **Auto-buy off.** Alerts and desk mode carry on as usual."
        else:
            msg = (("🧪 **Auto-buy TEST mode on.** When a restock comes in it goes all the way to the Pay button, "
                    "doesn't press it, and posts a screenshot in your private 🔒・auto-buy channel." if s["mode"] == "test" else
                    "🤖 **Auto-buy LIVE.** The PC will check out restocks by itself and pay.")
                   + f"\nBuys: {what} (Shopify shops, PC copy only).\nLimits: {limits}."
                   + (f"\nSwitches off {datetime.fromtimestamp(s['until']):%a %d %b %I:%M %p}." if s["until"] else "")
                   + "\nNeeds the buyer profile signed in to Shop Pay: run **setup_autobuy.bat** on the PC once.")
            msg += await ensure_private(inter, cfg)
        await reply(inter, msg)

    def phone_text(cfg):
        """v2.23: a fresh 6-digit code for the collection / auto-buy page, without being at the PC."""
        import auto_buy_web as abw
        try:
            d = abw.remote_code(cfg)
        except Exception as e:  # noqa: BLE001
            return ("The page isn't running on the PC right now, so there's no code to give "
                    f"({type(e).__name__}). It starts with the bot; check `/status`.")
        if not d["away_urls"] and not d["lan"]:
            return ("Phone access is off on the PC, so a code wouldn't get you in. Away access has to be switched on "
                    "at the PC itself: open_autobuy.bat > 📱 Phone > Turn on away access (needs the free Tailscale app "
                    "on the PC and your phone).")
        lines = [f"📱 **Code: {d['code'][:3]} {d['code'][3:]}** (works once, for {d['seconds'] // 60} minutes)"]
        if d["away_urls"]:
            lines.append("Anywhere, with Tailscale switched on on your phone:\n" + "\n".join(f"<{u}>" for u in d["away_urls"][:2]))
        elif d["away"]:
            lines.append("⚠️ Away access is on but Tailscale isn't connected on the PC, so from outside your home this "
                         "code can't be used yet.")
        if d["lan"] and d["urls"]:
            lines.append("On your home Wi-Fi:\n" + "\n".join(f"<{u}>" for u in d["urls"][:3]))
        lines.append("Open the same address you used before and type the code. Only you can see this message.")
        return "\n".join(lines)

    @autobuy.command(name="phone", description="A new 6-digit code to open My collection / auto-buy on your phone (only you see it)")
    async def autobuy_phone(inter: discord.Interaction):
        cfg = await autobuy_only(inter)
        if cfg is None:
            return
        await inter.response.defer(ephemeral=True, thinking=True)
        text = await asyncio.to_thread(phone_text, cfg)
        try:
            tb.append_text(os.path.join(tb.HERE, "commands_audit.log"), f"{datetime.now():%Y-%m-%d %H:%M:%S}  {inter.user}  /autobuy phone\n", 500_000)
        except Exception:  # noqa: BLE001
            pass
        await inter.followup.send(text, ephemeral=True)

    @autobuy.command(name="try", description="A test checkout of any Shopify product now (never pays)")
    @app_commands.describe(link="A product page (…/products/…) on a Shopify shop")
    async def autobuy_try(inter: discord.Interaction, link: str):
        cfg = await autobuy_only(inter)
        if cfg is None:
            return
        if not re.match(r"https://[^/]+/(products/|cart/\d)", link.strip()):
            await inter.response.send_message("That needs to be a Shopify product link, like "
                                              "`https://shop.com.au/products/op-13-booster-box`.", ephemeral=True)
            return
        try:
            _ab_save({"try": link.strip()})
            _audit(_who(inter), f"autobuy try {link.strip()}")
        except Exception as e:  # noqa: BLE001
            await fail(inter, e)
            return
        await inter.response.send_message("🧪 Queued. Within a minute the PC opens the checkout, stops before "
                                          "paying and posts what it saw in your private 🔒・auto-buy channel. (The restock bot needs to be "
                                          "running on the PC.)", ephemeral=True)

    @autobuy.command(name="status", description="Auto-buy settings and the last few attempts")
    async def autobuy_status(inter: discord.Interaction):
        cfg = await autobuy_only(inter)
        if cfg is None:
            return
        s = ab.settings(tb, cfg)
        led = ab.load_ledger(tb)
        spent, n = ab.spent_today(led)
        wk, mo = ab.spent(led, "week")[0], ab.spent(led, "month")[0]
        icons = {"paid": "✅", "test": "🧪", "declined": "❌", "unclear": "❓", "bank": "🏦", "paying": "⏳"}
        lines = [f"{icons.get(o.get('status'), '✋')} {datetime.fromtimestamp(o.get('t', 0)):%d %b %I:%M %p} · "
                 f"{str(o.get('name'))[:50]} · {o.get('shop')}"
                 + (f" · {tb.money(o['total'])}" if o.get("total") else "")
                 + (f" · {str(o.get('detail'))[:80]}" if o.get("detail") and o.get("status") not in ("paid", "test") else "")
                 for o in led["orders"][-8:][::-1]]
        e = embed("🤖 Auto-buy", [
            {"name": "Mode", "value": s["mode"] + (f" until {datetime.fromtimestamp(s['until']):%a %I:%M %p}"
                                                  if s["until"] and s["mode"] != "off" else "")},
            {"name": "Limits", "value": f"{tb.money(s['per_order'])}/order · {tb.money(s['per_day'])}/day · "
                                        f"{tb.money(s['per_week'])}/week · {tb.money(s['per_month'])}/month · "
                                        f"{s['orders_per_day']} orders/day"},
            {"name": "Spent", "value": f"today {tb.money(spent)} ({n} order(s)) · this week {tb.money(wk)} · "
                                       f"this month {tb.money(mo)}"},
            lines_field("Last attempts", lines, "None yet.", 8)], BLUE)
        await inter.response.send_message(embed=e, ephemeral=True)

    def _item_line(it):
        state = "✅ done" if it["bought"] >= it["qty"] else ("⏸️ off" if not it["on"] else "🔎 looking")
        how = f"code {it['code']}" if it["code"] else ""
        if it["match"]:
            how += (" + " if how else "") + "words: " + ", ".join(it["match"])
        return f"{state} · **{it['name']}** · up to {tb.money(it['max'])} each · {it['bought']}/{it['qty']} bought · {how}"

    @autobuy.command(name="list", description="What auto-buy looks for, the max for each and how many it has bought")
    async def autobuy_list(inter: discord.Interaction):
        cfg = await autobuy_only(inter)
        if cfg is None:
            return
        items = ab.load_items(tb)
        e = embed(f"📋 Auto-buy list ({len(items)})", [lines_field("Items", [_item_line(it) for it in items],
                                                               "Empty. `/autobuy add code:OP-15 max:240`", 25)], BLUE,
                  footer="Only these are auto-bought. /autobuy add changes an item that's already there.")
        await inter.response.send_message(embed=e, ephemeral=True)

    @autobuy.command(name="add", description="Add (or change) an item auto-buy looks for")
    @app_commands.describe(code="A booster box set code, e.g. OP-15, EB-05, PRB-02",
                           match="Or words that must all be in the product's name, comma separated "
                                 "(use | for either: premium|prb)",
                           max="Most you'd pay per item (A$, before postage)", qty="How many you want in total (default 1)",
                           name="A name for it (optional)", reset="Start the bought count again from 0")
    async def autobuy_add(inter: discord.Interaction, max: float, code: Optional[str] = None,
                          match: Optional[str] = None, qty: Optional[int] = 1, name: Optional[str] = None,
                          reset: Optional[bool] = False):
        cfg = await autobuy_only(inter)
        if cfg is None:
            return
        if code and not ab.norm_code(code):
            await inter.response.send_message("The code should look like `OP-15`, `EB-05` or `PRB-02`.", ephemeral=True)
            return
        new = ab.make_item(code=code or "", match=match, max=max, qty=qty or 1, name=name or "")
        if not new or max <= 0:
            await inter.response.send_message("Give a `code` (like OP-15) or `match` words, and a `max` price.",
                                              ephemeral=True)
            return
        items = ab.load_items(tb)
        old = next((it for it in items if it["id"] == new["id"]), None)
        if old:
            if not name:
                new["name"] = old["name"]
            new["bought"] = 0 if reset else old["bought"]
            items[items.index(old)] = new
        else:
            items.append(new)
        try:
            ab.save_items(tb, items)
            _audit(_who(inter), f"autobuy add {new}")
        except Exception as e:  # noqa: BLE001
            await fail(inter, e)
            return
        await inter.response.send_message(("✏️ Changed: " if old else "➕ Added: ") + _item_line(new), ephemeral=True)

    async def item_autocomplete(inter: discord.Interaction, current: str):
        cur = current.lower()
        return [app_commands.Choice(name=it["name"][:100], value=it["id"]) for it in ab.load_items(tb)
                if cur in it["name"].lower() or cur in it["id"]][:25]

    @autobuy.command(name="remove", description="Take an item off the auto-buy list")
    @app_commands.describe(item="The item")
    @app_commands.autocomplete(item=item_autocomplete)
    async def autobuy_remove(inter: discord.Interaction, item: str):
        cfg = await autobuy_only(inter)
        if cfg is None:
            return
        items = ab.load_items(tb)
        gone = [it for it in items if it["id"] == item]
        if not gone:
            await inter.response.send_message("That isn't on the list (`/autobuy list`).", ephemeral=True)
            return
        try:
            ab.save_items(tb, [it for it in items if it["id"] != item])
            _audit(_who(inter), f"autobuy remove {item}")
        except Exception as e:  # noqa: BLE001
            await fail(inter, e)
            return
        await inter.response.send_message(f"➖ Removed **{gone[0]['name']}** from the auto-buy list.", ephemeral=True)

    # ------------------------------------------------------------ v2.11.2: /autobuy panel (buttons and forms)
    MODE_LOOK = {"off": ("⚪", "Off"), "test": ("🧪", "Test: goes to the Pay button, never pays"),
                 "live": ("🔴", "LIVE: really buys")}

    def panel_embed(note=""):
        snap = ab.snapshot(tb, cfg_now())
        icon, label = MODE_LOOK.get(snap["mode"], ("⚪", snap["mode"]))
        lim, sp = snap["limits"], snap["spend"]
        until = (f" until {datetime.fromtimestamp(snap['until']):%a %d %b %I:%M %p}"
                 if snap["until"] and snap["mode"] != "off" else "")
        lines = [_item_line(it) for it in snap["items"]]
        last = [f"{ {'paid': '✅', 'test': '🧪', 'declined': '❌', 'unclear': '❓', 'bank': '🏦'}.get(o['status'], '✋')} "
                f"{datetime.fromtimestamp(o['t'] or 0):%d %b %I:%M %p} · {str(o['name'])[:40]}"
                + (f" · {tb.money(o['total'])}" if o.get("total") else "") for o in snap["recent"][:4]]
        fields = [
            {"name": "Mode", "value": f"{icon} **{label}**{until}"},
            {"name": "Limits", "value": f"{tb.money(lim['per_order'])}/order · {tb.money(lim['per_day'])}/day · "
                                        f"{tb.money(lim['per_week'])}/week · {tb.money(lim['per_month'])}/month"},
            {"name": "Spent", "value": f"today {tb.money(sp['day']['spent'])} · week {tb.money(sp['week']['spent'])} · "
                                       f"month {tb.money(sp['month']['spent'])}"},
            lines_field("Looking for", lines, "Nothing yet. Press ➕ Add item.", 15),
            lines_field("Last attempts", last, "None yet.", 4)]
        return embed("🤖 Auto-buy", fields, 0xE63946 if snap["mode"] == "live" else BLUE,
                     description=note or None, footer="Only you can see this panel · it stops working after 15 minutes")

    async def _panel_refresh(inter, note=""):
        e = panel_embed(note)
        view = AutoBuyPanel(inter.user.id)
        if inter.response.is_done():
            await inter.edit_original_response(embed=e, view=view)
        else:
            await inter.response.edit_message(embed=e, view=view)

    async def _panel_do(inter, fn, note):
        try:
            await asyncio.to_thread(fn)
            _audit(_who(inter), f"autobuy panel: {note}")
        except ValueError as e:
            await inter.response.send_message(f"⚠️ {e}", ephemeral=True)
            return False
        except Exception as e:  # noqa: BLE001
            await fail(inter, e)
            return False
        return True

    class ItemModal(discord.ui.Modal):
        def __init__(self, panel_inter, item=None):
            super().__init__(title="Change item" if item else "Add an item to look for")
            self.panel_inter, self.item = panel_inter, item
            self.code = discord.ui.TextInput(label="Set code (for a booster box)", placeholder="OP-15, EB-05, PRB-02",
                                             required=False, max_length=10, default=(item or {}).get("code") or None)
            self.words = discord.ui.TextInput(label="Or words in the product name", required=False, max_length=100,
                                              placeholder="premium|prb, english  (comma = all of, | = either)",
                                              default=", ".join((item or {}).get("match") or []) or None)
            self.max = discord.ui.TextInput(label="Most you'd pay each (A$, before postage)", max_length=10,
                                            placeholder="240", default=(f"{item['max']:g}" if item else None))
            self.qty = discord.ui.TextInput(label="How many you want in total", max_length=3, required=False,
                                            default=str(item["qty"]) if item else "1")
            self.nm = discord.ui.TextInput(label="Name (optional)", required=False, max_length=80,
                                           default=(item or {}).get("name") or None)
            for x in ((self.max, self.qty, self.nm) if item else (self.code, self.words, self.max, self.qty, self.nm)):
                self.add_item(x)

        async def on_submit(self, inter: discord.Interaction):
            if self.item:
                fn = lambda: ab.edit_item(tb, self.item["id"], max=self.max.value, qty=self.qty.value or 1,  # noqa: E731
                                          name=self.nm.value)
                note = f"✏️ Changed {self.item['name']}."
            else:
                fn = lambda: ab.upsert_item(tb, code=self.code.value.strip(), match=self.words.value,  # noqa: E731
                                            max=self.max.value, qty=self.qty.value or 1, name=self.nm.value.strip())
                note = "➕ Added (or updated) the item."
            if await _panel_do(inter, fn, note):
                await inter.response.edit_message(embed=panel_embed(note), view=AutoBuyPanel(inter.user.id))

    class LimitsModal(discord.ui.Modal, title="Spend limits (A$)"):
        def __init__(self):
            super().__init__()
            lim = ab.settings(tb, cfg_now())
            self.boxes = {}
            for k, label in (("per_order", "Most one order may cost (postage included)"), ("per_day", "Most a day"),
                             ("per_week", "Most a week (Monday to Sunday)"), ("per_month", "Most a calendar month")):
                self.boxes[k] = discord.ui.TextInput(label=label, default=f"{lim[k]:g}", max_length=10)
                self.add_item(self.boxes[k])

        async def on_submit(self, inter: discord.Interaction):
            vals = {k: b.value.replace("$", "").strip() for k, b in self.boxes.items()}
            if await _panel_do(inter, lambda: ab.set_limits(tb, **vals), f"limits {vals}"):
                await inter.response.edit_message(embed=panel_embed("💰 Limits saved."), view=AutoBuyPanel(inter.user.id))

    class TryModal(discord.ui.Modal, title="Test checkout (never pays)"):
        link = discord.ui.TextInput(label="Shopify product link", placeholder="https://shop.com.au/products/...",
                                    max_length=400)

        async def on_submit(self, inter: discord.Interaction):
            if await _panel_do(inter, lambda: ab.queue_try(tb, self.link.value), f"try {self.link.value}"):
                await inter.response.edit_message(
                    embed=panel_embed("🧪 Test queued: within a minute the PC opens the checkout, stops before paying "
                                      "and posts a screenshot in your private 🔒・auto-buy channel."), view=AutoBuyPanel(inter.user.id))

    class LiveConfirm(discord.ui.View):
        def __init__(self, owner):
            super().__init__(timeout=120)
            self.owner = owner

        @discord.ui.button(label="Yes, go live", style=discord.ButtonStyle.danger, emoji="🔴")
        async def yes(self, inter: discord.Interaction, _b):
            if await _panel_do(inter, lambda: ab.set_mode(tb, "live"), "mode live"):
                await inter.response.edit_message(content="🔴 **Live.** The PC will buy list items that restock within "
                                                          "your limits. Use the panel or `/autobuy set mode:off` to stop.",
                                                  view=None)

        @discord.ui.button(label="Cancel", style=discord.ButtonStyle.secondary)
        async def no(self, inter: discord.Interaction, _b):
            await inter.response.edit_message(content="Cancelled. Nothing changed.", view=None)

    class ItemActions(discord.ui.View):
        def __init__(self, owner, item):
            super().__init__(timeout=600)
            self.owner, self.item = owner, item
            self.toggle.label = "Pause" if item["on"] else "Resume"
            self.toggle.emoji = "⏸️" if item["on"] else "▶️"

        async def _done(self, inter, note):
            await inter.response.edit_message(embed=panel_embed(note), view=AutoBuyPanel(inter.user.id))

        @discord.ui.button(label="Change max / qty", emoji="✏️", style=discord.ButtonStyle.primary)
        async def edit(self, inter: discord.Interaction, _b):
            await inter.response.send_modal(ItemModal(inter, self.item))

        @discord.ui.button(label="Pause", style=discord.ButtonStyle.secondary)
        async def toggle(self, inter: discord.Interaction, _b):
            on = not self.item["on"]
            if await _panel_do(inter, lambda: ab.edit_item(tb, self.item["id"], on=on), f"{self.item['id']} on={on}"):
                await self._done(inter, f"{'▶️ Looking for' if on else '⏸️ Paused'} {self.item['name']}.")

        @discord.ui.button(label="Reset bought count", emoji="🔁", style=discord.ButtonStyle.secondary)
        async def reset(self, inter: discord.Interaction, _b):
            if await _panel_do(inter, lambda: ab.edit_item(tb, self.item["id"], reset=True), f"{self.item['id']} reset"):
                await self._done(inter, f"🔁 {self.item['name']}: bought count back to 0, so it looks for it again.")

        @discord.ui.button(label="Remove", emoji="🗑️", style=discord.ButtonStyle.danger)
        async def remove(self, inter: discord.Interaction, _b):
            if await _panel_do(inter, lambda: ab.edit_item(tb, self.item["id"], remove=True), f"{self.item['id']} remove"):
                await self._done(inter, f"🗑️ Removed {self.item['name']}.")

        @discord.ui.button(label="Back", style=discord.ButtonStyle.secondary)
        async def back(self, inter: discord.Interaction, _b):
            await self._done(inter, "")

    class ItemSelect(discord.ui.Select):
        def __init__(self, items):
            opts = [discord.SelectOption(label=it["name"][:100], value=it["id"][:100],
                                         emoji="✅" if it["bought"] >= it["qty"] else ("⏸️" if not it["on"] else "🔎"),
                                         description=f"up to {tb.money(it['max'])} each · {it['bought']}/{it['qty']} bought"[:100])
                    for it in items[:25]]
            super().__init__(placeholder="Pick an item to change, pause or remove…", options=opts, row=1)

        async def callback(self, inter: discord.Interaction):
            it = next((x for x in ab.load_items(tb) if x["id"] == self.values[0]), None)
            if not it:
                await _panel_refresh(inter, "That item isn't on the list any more.")
                return
            e = embed(f"📋 {it['name']}", [{"name": "Now", "value": _item_line(it)}], BLUE)
            await inter.response.edit_message(embed=e, view=ItemActions(inter.user.id, it))

    class AutoBuyPanel(discord.ui.View):
        def __init__(self, owner):
            super().__init__(timeout=900)
            self.owner = owner
            items = ab.load_items(tb)
            if items:
                self.add_item(ItemSelect(items))
            mode = ab.settings(tb, cfg_now())["mode"]
            for b, m in ((self.off, "off"), (self.test, "test"), (self.live, "live")):
                if m == mode:
                    b.label = "✓ " + b.label
                    b.disabled = True

        async def interaction_check(self, inter: discord.Interaction):
            if inter.user.id != self.owner:
                await inter.response.send_message("Open your own with `/autobuy panel`.", ephemeral=True)
                return False
            return True

        @discord.ui.button(label="Off", emoji="⚪", style=discord.ButtonStyle.secondary, row=0)
        async def off(self, inter: discord.Interaction, _b):
            if await _panel_do(inter, lambda: ab.set_mode(tb, "off"), "mode off"):
                await _panel_refresh(inter, "⚪ Auto-buy off.")

        @discord.ui.button(label="Test", emoji="🧪", style=discord.ButtonStyle.primary, row=0)
        async def test(self, inter: discord.Interaction, _b):
            if await _panel_do(inter, lambda: ab.set_mode(tb, "test"), "mode test"):
                await _panel_refresh(inter, "🧪 Test mode: restocks go to the Pay button and stop, with a screenshot.")

        @discord.ui.button(label="Live", emoji="🔴", style=discord.ButtonStyle.danger, row=0)
        async def live(self, inter: discord.Interaction, _b):
            await inter.response.send_message("🔴 **Go live?** The PC will really pay for list items that restock within "
                                              "your limits.", view=LiveConfirm(inter.user.id), ephemeral=True)

        @discord.ui.button(label="Refresh", emoji="🔄", style=discord.ButtonStyle.secondary, row=0)
        async def refresh(self, inter: discord.Interaction, _b):
            await _panel_refresh(inter)

        @discord.ui.button(label="Add item", emoji="➕", style=discord.ButtonStyle.success, row=2)
        async def add(self, inter: discord.Interaction, _b):
            await inter.response.send_modal(ItemModal(inter))

        @discord.ui.button(label="Limits", emoji="💰", style=discord.ButtonStyle.secondary, row=2)
        async def limits(self, inter: discord.Interaction, _b):
            await inter.response.send_modal(LimitsModal())

        @discord.ui.button(label="Test a link", emoji="🔗", style=discord.ButtonStyle.secondary, row=2)
        async def try_link(self, inter: discord.Interaction, _b):
            await inter.response.send_modal(TryModal())

    @autobuy.command(name="panel", description="Buttons and forms for auto-buy: mode, list, limits")
    async def autobuy_panel(inter: discord.Interaction):
        cfg = await autobuy_only(inter)
        if cfg is None:
            return
        note = (await ensure_private(inter, cfg)).strip()
        await reply(inter, embed=panel_embed(note), view=AutoBuyPanel(inter.user.id))

    bot.tree.add_command(autobuy)


async def bought_autocomplete(inter: discord.Interaction, current: str):
    """The want list first, then the eBay watch (sent as 'ebay:<name>')."""
    out = await want_autocomplete(inter, current)
    if ew:
        cur = current.lower()
        try:
            with open(ew.WATCH_PATH, encoding="utf-8-sig") as f:
                items = json.load(f).get("cards") or []
        except Exception:  # noqa: BLE001
            items = []
        for c in items:
            n = str(c.get("name") or "")
            if n and cur in n.lower():
                label = f"🛒 eBay: {n}" + ("" if c.get("enabled", True) else " (off)")
                out.append(app_commands.Choice(name=label[:100], value=f"ebay:{n}"[:100]))
    return out[:25]


@bot.tree.command(name="bought", description="Picked some up? Logs them so the bot stops alerting for that card")
@app_commands.default_permissions(manage_guild=True)
@app_commands.describe(card="Card number, DON!! card or eBay watch item (start typing)",
                       qty="How many you got (leave out = all you still needed)")
@app_commands.autocomplete(card=bought_autocomplete)
async def bought_cmd(inter: discord.Interaction, card: str, qty: Optional[int] = None):
    cfg = await admin_only(inter)
    if cfg is None:
        return
    n = norm_num(card) or card.strip().upper()
    if qty is not None and not 1 <= qty <= 50:
        await inter.response.send_message("qty has to be from 1 to 50.", ephemeral=True)
        return

    def change(raw):
        c = None if card.strip().lower().startswith("ebay:") else find_want(raw.get("singles", {}).get("cards", []), card)
        if c is None:
            return None
        want_n = int(tb._num(c.get("qty", 1)) or 1)
        have = int(tb._num(c.get("owned")) or 0)
        if qty is None and have >= want_n:
            return c, 0, have, want_n            # already logged as owned: nothing to add
        got = qty if qty is not None else max(1, want_n - have)
        have += got
        c["owned"] = have
        if have >= want_n:
            c["enabled"] = False
        stamp = f"Bought x{got} ({datetime.now():%d %b %Y})."
        c["note"] = (str(c.get("note") or "") + "  " + stamp).strip()[-400:]
        return c, got, have, want_n
    try:
        res, _ = await asyncio.to_thread(edit_config, change, _who(inter), f"bought {n} qty={qty}")
    except Exception as e:  # noqa: BLE001
        await fail(inter, e)
        return
    if res is None:
        # v2.7.1: not on the want list. Maybe it's on the eBay watch (the Nike DON!! cards, the shoes...).
        await bought_ebay(inter, card, qty)
        return
    c, got, have, want_n = res
    label = tb.card_label(c)
    if got == 0:
        msg = (f"You've already logged **{have}/{want_n}** of **{label}**, so it isn't being watched. "
               "Add `qty:` if you picked up extra copies.")
    elif have >= want_n:
        msg = (f"🎉 Logged **{got}× {label}**. You've got **{have}/{want_n}**, so the bot has stopped alerting for it. "
               "Collector versions (Manga, Wanted, Treasure...) still show up as value picks.")
    else:
        msg = (f"✅ Logged **{got}× {label}**: **{have}/{want_n}**. Still watching for the other "
               f"{want_n - have}.")
    await inter.response.send_message(msg, ephemeral=True)


async def bought_ebay(inter, card, qty):
    """/bought for something on the eBay watch: switch it off and note the date."""
    nothing = (f"**{card.strip()[:80]}** isn't on the want list or the eBay watch, so there's nothing to stop. "
               "(`/want add` puts a card on the want list; DON!! cards go in by name, e.g. `Gomu Gomu DON`.)")
    if not ew:
        await inter.response.send_message(nothing, ephemeral=True)
        return

    def change(raw):
        hits = ebay_matches(raw, card)
        if len(hits) != 1:
            return [c.get("name") for c in hits]
        c = hits[0]
        was_on = c.get("enabled", True)
        c["enabled"] = False
        stamp = f"Bought{f' x{qty}' if qty else ''} ({datetime.now():%d %b %Y}); switched off with /bought."
        c["note"] = (str(c.get("note") or "") + "  " + stamp).strip()[-400:]
        return c.get("name"), was_on
    try:
        res = await asyncio.to_thread(edit_ebay, change, _who(inter), f"bought ebay {card!r} qty={qty}")
    except Exception as e:  # noqa: BLE001
        await fail(inter, e)
        return
    if isinstance(res, list):
        if not res:
            await inter.response.send_message(nothing, ephemeral=True)
        else:
            await inter.response.send_message("That matches more than one thing on the eBay watch: "
                                              + ", ".join(f"**{x}**" for x in res[:6])
                                              + ". Run `/bought` again and pick the one you got from the list as you type.",
                                              ephemeral=True)
        return
    name, was_on = res
    await inter.response.send_message((f"🎉 Logged **{name}** as bought. The eBay watch has stopped looking for it "
                                       "(`/ebay max` switches it back on)." if was_on else
                                       f"Noted **{name}** as bought. It was already switched off on the eBay watch."),
                                      ephemeral=True)


if pw:
    pokemon = app_commands.Group(name="pokemon", description="Pokémon releases, stock and in-store drops")

    @pokemon.command(name="releases", description="Upcoming Pokémon releases and in-store days")
    async def poke_releases_cmd(inter: discord.Interaction):
        try:
            await inter.response.send_message(embed=build_poke_releases(cfg_now()))
        except Exception as e:  # noqa: BLE001
            await fail(inter, e)

    @pokemon.command(name="stock", description="What the shops have for the watched Pokémon releases")
    @app_commands.describe(fresh="Check the shops right now instead of using the last check")
    async def poke_stock_cmd(inter: discord.Interaction, fresh: bool = False):
        try:
            cfg = cfg_now()
            snap = snapshot().get("pokemon") or {}
            if fresh or not (snap.get("ts") and time.time() - snap["ts"] < POKE_STALE):
                await inter.response.defer(thinking=True)
            data, t, kind, note = await poke_data(cfg, fresh, inter.user.id)
            e = build_poke_stock(cfg, data, kind, t, note)
            if inter.response.is_done():
                await inter.followup.send(embed=e)
            else:
                await inter.response.send_message(embed=e)
        except Exception as e:  # noqa: BLE001
            await fail(inter, e)

    @pokemon.command(name="report", description="Spotted Pokémon stock in a store? Posts it in #pokemon-in-store and pings")
    @app_commands.describe(store="Which store, e.g. Big W Box Hill", what="What's there, e.g. Delta Reign ETBs",
                           price="Price each in AUD (optional)", photo="A photo of the shelf (optional)")
    async def poke_report_cmd(inter: discord.Interaction, store: str, what: str, price: Optional[float] = None,
                              photo: Optional[discord.Attachment] = None):
        try:
            cfg = cfg_now()
            hook = pw.instore_hook(cfg.get("alerts") or {})
            if not hook:
                await inter.response.send_message("The Pokémon channels aren't set up yet. An admin can run "
                                                  "`/pokemon setup`.", ephemeral=True)
                return
            left = _report_cd.get(inter.user.id, 0) - time.time()
            if left > 0:
                await inter.response.send_message(f"Hang on {int(left) + 1}s before your next report.", ephemeral=True)
                return
            store, what = clean(store, 80), clean(what, 120)
            if not store or not what:
                await inter.response.send_message("Say which store and what's there.", ephemeral=True)
                return
            price = price if price and 0 < price < 10000 else None
            _report_cd[inter.user.id] = time.time() + REPORT_COOLDOWN
            await inter.response.defer(ephemeral=True, thinking=True)
            pinged = await post_report(cfg, hook, inter.user, store, what, price, photo)
            save_report(inter.user, store, what, price)
            await inter.followup.send("✅ Posted in #pokemon-in-store" + (" and pinged Pokémon Ping." if pinged else ".")
                                      + " Thanks!", ephemeral=True)
        except Exception as e:  # noqa: BLE001
            _report_cd.pop(inter.user.id, None)
            await fail(inter, e)

    @pokemon.command(name="instore", description="Pokémon in-store sightings from the last 24 hours")
    async def poke_instore_cmd(inter: discord.Interaction):
        try:
            rows = sorted(read_reports(24), key=lambda r: -r.get("t", 0))
            lines = [f"📍 **{r.get('what', '')}** at {r.get('store', '')}" + (f" · {tb.money(r['price'])}" if r.get("price") else "")
                     + f" · {ago(r.get('t'))} · {r.get('user', '')}" for r in rows]
            await inter.response.send_message(embed=embed("📍 In-store sightings, last 24 hours",
                                                          [lines_field(f"Reports ({len(rows)})", lines,
                                                                       "None yet. Spotted some? `/pokemon report`", 15)],
                                                          POKE_YELLOW))
        except Exception as e:  # noqa: BLE001
            await fail(inter, e)

    @pokemon.command(name="max", description="Set the most you'd pay for one Pokémon product type (admins)")
    @app_commands.describe(product="Which product type", price="Most you'd pay (AUD). 0 = never alert as buyable")
    @app_commands.choices(product=[app_commands.Choice(name=t, value=t) for t in pw.TYPES])
    async def poke_max_cmd(inter: discord.Interaction, product: app_commands.Choice[str], price: float):
        cfg = await admin_only(inter)
        if cfg is None:
            return
        if not 0 <= price <= 5000:
            await inter.response.send_message("Pick a price between $0 and $5,000.", ephemeral=True)
            return

        def change(raw):
            p = raw.get("pokemon")
            if p is False:
                return False
            if not isinstance(p, dict):
                p = raw["pokemon"] = {}
            mx = p.get("max") if isinstance(p.get("max"), dict) else {}
            mx[product.value] = price
            p["max"] = mx
            return True
        try:
            ok, _ = await asyncio.to_thread(edit_config, change, f"{inter.user} ({inter.user.id})",
                                            f"pokemon max {product.value}={price}")
        except Exception as e:  # noqa: BLE001
            await fail(inter, e)
            return
        if not ok:
            await inter.response.send_message("Pokémon is switched off in config.json (\"pokemon\": false).", ephemeral=True)
            return
        await inter.response.send_message(f"✅ Pokémon **{product.value}** max is now **{tb.money(price)}**"
                                          + (" (never alerts as buyable; new listings still post)." if price == 0 else ".")
                                          + " The restock bot uses it from its next check.", ephemeral=True)

    @pokemon.command(name="setup", description="Make the Pokémon role and channels (admins; safe to run again)")
    async def poke_setup_cmd(inter: discord.Interaction):
        cfg = await admin_only(inter)
        if cfg is None:
            return
        if apc is None:
            await inter.response.send_message("add_pokemon_channels.py isn't next to the bot.", ephemeral=True)
            return
        token = os.environ.get("DISCORD_BOT_TOKEN") or (cfg.get("alerts") or {}).get("discord_bot_token")
        await inter.response.defer(ephemeral=True, thinking=True)
        try:
            res = await asyncio.to_thread(apc.setup, token, inter.guild_id, cfg, lambda *a: None, False)
            where = await asyncio.to_thread(apc.save, res["hooks"], res["ping"])
        except apc.SetupError as e:
            await inter.followup.send(f"⚠️ {e}", ephemeral=True)
            return
        except Exception as e:  # noqa: BLE001
            await fail(inter, e)
            return
        tb.append_text(AUDIT_PATH, f"{datetime.now():%Y-%m-%d %H:%M:%S}  {inter.user} ({inter.user.id})  pokemon setup\n",
                       500_000)
        made = ", ".join(res["created"]) if res["created"] else "nothing new (it was all there already)"
        vals = apc.github_values(res["hooks"], res["ping"])
        await inter.followup.send(f"✅ **Pokémon section ready.** Made: {made}. Saved in {where}; the restock bot posts "
                                  f"there from its next check. Give yourself the **Pokémon Ping** role to get pinged.",
                                  ephemeral=True)
        await inter.followup.send("For the **cloud copy**, add these two GitHub secrets (repo Settings > Secrets and "
                                  "variables > Actions > New repository secret). Keep them private: anyone with a "
                                  "link can post in that channel.\n**POKEMON_PING**\n```" + vals["POKEMON_PING"] + "```"
                                  "\n**POKEMON_WEBHOOKS**", ephemeral=True)
        await inter.followup.send("```" + vals["POKEMON_WEBHOOKS"][:1990] + "```", ephemeral=True)

    bot.tree.add_command(pokemon)


# ---------------------------------------------------------------- v2.10: /onepiece (in-store section)
def build_op_releases(cfg):
    now = datetime.now()
    lines = [x[1] for x in oi.calendar_lines(cfg, tb.DEFAULT_RELEASES, now, 180)]
    wins = [w for w in tb.parse_windows(cfg) if tb.ONE_PIECE in (w.get("games") or [tb.ONE_PIECE]) and w["end"] > now]
    wl = [f"🚨 {w['name']}: {w['start']:%a %d %b %I:%M %p} to {w['end']:%I:%M %p}, every {w['every']}s"
          + (" **(ON NOW)**" if w["start"] <= now else "") for w in wins]
    alerts = cfg.get("alerts") or {}
    where = "#onepiece-in-store" if oi.has_channel(alerts) else "#onepiece-in-store (not made yet: `/onepiece setup`)"
    s = oi.settings(cfg)
    return embed("🏴‍☠️ One Piece releases", [
        lines_field("Release days (next 6 months)", lines, "Nothing in the next 6 months.", 12),
        lines_field("Drop mode (the PC copy checks every minute)", wl, "None.", 6),
    ], oi.RED, f"Dates can change. {where} gets a post the night before ({s['evening']}) and at {s['morning']} on the "
               f"day, with what's online right now and where to look: {', '.join(s['stores'])}.")


if oi:
    onepiece = app_commands.Group(name="onepiece", description="One Piece releases and in-store drops")

    @onepiece.command(name="releases", description="The English One Piece release calendar and drop windows")
    async def op_releases_cmd(inter: discord.Interaction):
        try:
            await inter.response.send_message(embed=build_op_releases(cfg_now()))
        except Exception as e:  # noqa: BLE001
            await fail(inter, e)

    @onepiece.command(name="report", description="Spotted One Piece stock in a store? Posts it in #onepiece-in-store and pings")
    @app_commands.describe(store="Which store, e.g. EB Games Doncaster", what="What's there, e.g. OP-18 booster boxes",
                           price="Price each in AUD (optional)", photo="A photo of the shelf (optional)")
    async def op_report_cmd(inter: discord.Interaction, store: str, what: str, price: Optional[float] = None,
                            photo: Optional[discord.Attachment] = None):
        try:
            cfg = cfg_now()
            alerts = cfg.get("alerts") or {}
            hook = oi.instore_hook(alerts)
            if not hook:
                await inter.response.send_message("There's no #onepiece-in-store channel yet. An admin can make it "
                                                  "with `/onepiece setup`.", ephemeral=True)
                return
            left = _report_cd.get(("op", inter.user.id), 0) - time.time()
            if left > 0:
                await inter.response.send_message(f"Hang on {int(left) + 1}s before your next report.", ephemeral=True)
                return
            store, what = clean(store, 80), clean(what, 120)
            if not store or not what:
                await inter.response.send_message("Say which store and what's there.", ephemeral=True)
                return
            price = price if price and 0 < price < 10000 else None
            _report_cd[("op", inter.user.id)] = time.time() + REPORT_COOLDOWN
            await inter.response.defer(ephemeral=True, thinking=True)
            pinged = await post_report(cfg, hook, inter.user, store, what, price, photo, game="onepiece")
            save_report(inter.user, store, what, price, game="onepiece")
            await inter.followup.send("✅ Posted in #onepiece-in-store" + (" and pinged." if pinged else ".") + " Thanks!",
                                      ephemeral=True)
        except Exception as e:  # noqa: BLE001
            _report_cd.pop(("op", inter.user.id), None)
            await fail(inter, e)

    @onepiece.command(name="instore", description="One Piece in-store sightings from the last 24 hours")
    async def op_instore_cmd(inter: discord.Interaction):
        try:
            rows = sorted(read_reports(24, game="onepiece"), key=lambda r: -r.get("t", 0))
            lines = [f"📍 **{r.get('what', '')}** at {r.get('store', '')}" + (f" · {tb.money(r['price'])}" if r.get("price") else "")
                     + f" · {ago(r.get('t'))} · {r.get('user', '')}" for r in rows]
            await inter.response.send_message(embed=embed("📍 One Piece in-store sightings, last 24 hours",
                                                          [lines_field(f"Reports ({len(rows)})", lines,
                                                                       "None yet. Spotted some? `/onepiece report`", 15)],
                                                          oi.RED))
        except Exception as e:  # noqa: BLE001
            await fail(inter, e)

    @onepiece.command(name="setup", description="Make the #onepiece-in-store channel (admins; safe to run again)")
    async def op_setup_cmd(inter: discord.Interaction):
        cfg = await admin_only(inter)
        if cfg is None:
            return
        if ac is None or not hasattr(ac, "setup"):
            await inter.response.send_message("add_channels.py isn't next to the bot (or is an old version): run "
                                              "update_bot.bat, then add_channels.bat.", ephemeral=True)
            return
        token = os.environ.get("DISCORD_BOT_TOKEN") or (cfg.get("alerts") or {}).get("discord_bot_token")
        await inter.response.defer(ephemeral=True, thinking=True)
        try:
            res = await asyncio.to_thread(ac.setup, token, inter.guild_id, set(ac.ONEPIECE_KEYS), lambda *a: None, False)
            where = await asyncio.to_thread(ac.save, res["hooks"])
        except ac.SetupError as e:
            await inter.followup.send(f"⚠️ {e}", ephemeral=True)
            return
        except Exception as e:  # noqa: BLE001
            await fail(inter, e)
            return
        tb.append_text(AUDIT_PATH, f"{datetime.now():%Y-%m-%d %H:%M:%S}  {inter.user} ({inter.user.id})  onepiece setup\n",
                       500_000)
        made = ", ".join(res["created"]) if res["created"] else "nothing new (it was there already)"
        vals = ac.github_values(res["hooks"])
        await inter.followup.send(f"✅ **One Piece in-store section ready.** Made: {made}. Saved in {where}; the restock "
                                  f"bot posts there from its next check (release eves at 6pm, release days at 7am, and "
                                  f"`/onepiece report` sightings).", ephemeral=True)
        for name, val in vals.items():
            await inter.followup.send(f"For the **cloud copy**, add this GitHub secret (repo Settings > Secrets and "
                                      f"variables > Actions > New repository secret). Keep it private.\n**{name}**\n```"
                                      + val + "```", ephemeral=True)

    bot.tree.add_command(onepiece)


def main():
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding="utf-8", errors="replace")
        except Exception:  # noqa: BLE001
            pass
    try:
        cfg = cfg_now()
    except (FileNotFoundError, json.JSONDecodeError) as e:
        sys.exit(f"Couldn't read config.json: {e}")
    token = os.environ.get("DISCORD_BOT_TOKEN") or (cfg.get("alerts") or {}).get("discord_bot_token")
    if not token:
        sys.exit('No bot token. Add "discord_bot_token": "<token>" to the "alerts" section of config.json '
                 '(or to secrets.json).')
    if hasattr(tb, "attach_guard"):         # v2.35: the same shop cooldowns as the restock bot
        tb.attach_guard(cfg)
    if getattr(tb, "netguard", None):       # v2.15: the same allowed-sites and file checks as the restock bot
        try:
            tb.netguard.apply(tb, cfg)
        except Exception as e:  # noqa: BLE001
            print(f"   ! security settings couldn't be applied ({tb.redact(e)})", flush=True)
            if tb.netguard.settings(cfg)["enabled"]:
                sys.exit("Security is switched on but couldn't start, so the commands bot won't run without it.")
    print(f"[{datetime.now():%H:%M:%S}] starting Discord commands (v{tb.VERSION})...", flush=True)
    try:
        bot.run(token.strip(), log_handler=None)
    except discord.PrivilegedIntentsRequired:
        # v2.19: the scorecard feed is set but the Message Content intent isn't switched on for this bot.
        # Start again without it so every other command still works; /scorecard show says how to fix it.
        print("   ! The scorecard feed needs Message Content Intent (discord.com/developers > your bot > Bot > "
              "Privileged Gateway Intents). Starting without it.", flush=True)
        os.environ["BOT_NO_CONTENT_INTENT"] = "1"
        os.execv(sys.executable, [sys.executable] + sys.argv)


if __name__ == "__main__":
    main()

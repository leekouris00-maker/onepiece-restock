#!/usr/bin/env python3
"""
One Piece TCG restock bot (Lee's version) - v2
==============================================

Checks Australian shops for:
  1. English One Piece booster boxes in stock (or buyable on pre-order) at or under your max price
  2. Singles on your want list at Elemental Arcade, Mayhem Collectables and Good Games
  3. Other English sealed products on a watch list (starter decks, double packs, illustration boxes,
     premium collections...) at or under their max price - see DEFAULT_SEALED_WATCH
  4. NEW listings: a box or watched product a shop has just added, even before it's buyable
     (v2.4: any English One Piece sealed product - starter decks, tins, collections... - not just boxes
     and the watch list; plus a "🔓 Now buyable" alert when a listed one's pre-order or stock opens)
  5. eBay: cards and collectibles in ebay_watch.json (e.g. the Nike x One Piece TNs and DON!! cards) listed
     at or under your max, delivered (needs a free eBay key, see the top of ebay_watch.py)
  6. Pokémon (pokemon_watch.py): the upcoming English releases, each in its own Discord channel - new
     listings and pre-orders, stock at or under your max, and in-store release-day posts. Nothing posts
     until the Pokémon channels exist (add_pokemon_channels.bat, or /pokemon setup in Discord).
  7. Price drops (v2.3): every hour it reads Elemental Arcade's and Good Games' whole One Piece singles
     lists and remembers each card's near-mint price; every 6 hours (12am, 6am, 12pm, 6pm) it posts the
     10 singles in stock that got the most cheaper over those 6 hours (10%+ and $1+ off). Settings:
     "price_drops" in config.json; /pricedrops in Discord shows them any time.
  8. Release-code sweep (v2.4): every 15 minutes (every 2 in a One Piece drop window) it also searches
     each shop for the codes in the release calendar (OP-18, EB-05, ST-37...) and pre-order searches,
     so pre-orders a shop keeps outside its One Piece section are seen too (Good Games' OP-18 box was
     only findable that way on 22 Oct 2026). New shops in v2.4: Cherry Collectables, GD Games, Light of
     Cards and Card Bot. Settings (all optional): "sweep": false, "sweep_every_minutes": 15,
     "sweep_queries": ["PEB-01"], "new_sealed": false, "new_sealed_packs": true (single packs too).
     The first v2.4 check only remembers what's listed already, so upgrading doesn't flood Discord.
  9. One Piece in-store (v2.10, onepiece_instore.py): #onepiece-in-store gets "Tomorrow in stores" at 6pm
     the evening before a release and "Out today" at 7am (pinging the One Piece ping role), listing what
     comes out, which shops have it online right now and where to look on a shelf. `/onepiece report` in
     Discord posts a shelf sighting for everyone; `/onepiece instore` lists the last 24 hours; `/onepiece
     releases` the calendar. Channel: add_channels.bat or `/onepiece setup` ("discord_webhook_instore" /
     DISCORD_WEBHOOK_INSTORE); until it exists the posts go to the sealed channel. Settings: "instore" in
     config.json (see the top of onepiece_instore.py).

What's new in v2.4.1 (nothing to change in config.json):
  * The memory files (seen, known_products, status, price_history, singles_prices, recap) keep their last
    good version as <name>.bak. A damaged one is swapped for it automatically (and a status post says so).
  * If Discord stops taking the bot's posts in a channel (webhook deleted: straight away; other errors: 3
    checks in a row), you get one phone push through ntfy ("ntfy_topic" in alerts / NTFY_TOPIC secret), a
    line in /status and a DM from the commands bot, then another push when it works again.
  * Every alert's time goes in events.jsonl, so /missed (commands bot, misses.py) can say whether the bot
    was first, late, saw it without alerting, skipped it (and why), or doesn't read that shop.

Singles prices are for near mint when it's in stock, otherwise the cheapest condition that is (the
alert says which, e.g. "$2.00 (LP)"). Before v2.3 Elemental quoted its cheapest condition's price even
when that copy was sold out.

Every find comes with a one-tap "Buy" link that puts it straight into your cart at
checkout. You still press pay yourself - the bot never buys anything or logs in.

Only needs Python 3.8+ (no extra installs).

    python tcg_bot.py                 check once, show only NEW finds since last run
    python tcg_bot.py --all           check once, show everything that currently matches
    python tcg_bot.py --loop 30       keep running, check every 30 minutes
    python tcg_bot.py --sealed        only check booster boxes
    python tcg_bot.py --singles       only check singles
    python tcg_bot.py --pokemon       only check Pokémon (try: --pokemon --all --dry-run)
    python tcg_bot.py --test-discord  post a test message to your Discord channel and stop
    python tcg_bot.py --recap         post the daily recap (the GitHub copy does this every morning)
    python tcg_bot.py --dry-run       check and print, but post nothing and save nothing (safe to test with)
    python tcg_bot.py --self-test     check config.json, file access and one shop, then stop

What's new in v2 (all optional settings go in config.json; nothing to change if you're happy):
  * Much faster checks: connections to each shop are kept open and reused, replies are gzip-
    compressed, duplicate requests within a check are shared, singles and boxes are checked at the
    same time, and a shop that refuses the bot (401/403) isn't asked again in the same check.
  * Alerts can't get lost: posts wait out Discord's rate limits and retry; anything that still
    doesn't reach Discord is tried again next check instead of being marked as seen. More than 10
    finds go out over several messages instead of being cut off.
  * Shops with more than 250 products are read page by page (page 2, 3...), so nothing is missed.
  * Singles found at the same shop get one combined cart link ("🧺 one cart"), to save on shipping.
  * Box alerts show the lowest price the bot has seen (price_history.json); /history and /stats in
    Discord use it too.
  * Instant Discord commands: every check saves its results to latest.json.
  * Polite by default: follows each shop's robots.txt ("respect_robots": false to switch off), at
    most 4 requests at once per shop, and a shop that's been down 3 checks in a row is retried every
    15 minutes instead of every check ("down_retry_minutes").
  * "singles_every_minutes": 15  - in --loop, check singles less often than boxes (boxes stay fast)
  * "auto_drop_windows": true    - drop mode turns itself on for booster releases in the release list
                                   (the evening before 6pm-midnight, release day 8am-2pm), on top of
                                   any "drop_windows" you add yourself
  * "alerts": {"quiet_hours": "23:00-07:00"} - no @ping or phone push in those hours (still posted),
                                   except booster boxes; /mute in Discord silences pings for a while
  * Webhooks and the bot token can live in secrets.json (same keys as "alerts"), which is never
    committed, instead of config.json.
  * config.json is checked when loaded: a wrong value turns that one item off with a warning
    instead of stopping the bot, and a Notepad "BOM" no longer breaks it.

Drop-day mode (in --loop only): add "drop_windows" to config.json, e.g.
    "drop_windows": [
      {"name": "OP-18 release", "start": "2026-11-20 18:00", "end": "2026-11-20 20:00", "every_seconds": 60}
    ]
Between start and end (your computer's local time) it checks booster boxes every
"every_seconds" (30 at the fastest) instead of the normal --loop gap. Add
"sealed_only": false to a window to check singles too.

New-listing alerts are on by default. To switch them off: "new_listings": false

eBay finds (ebay_watch.json) go to "discord_webhook_ebay" if set, otherwise the singles channel.

Status posts (no ping) go to "discord_webhook_status" if set, otherwise the boxes channel:
bot online, drop mode on/off, a shop not loading for 3 checks / loading again, config.json
typos, failed checks, and (cloud copy) the PC going quiet or coming back.

No double posts: give both copies the same private "heartbeat_topic" (in "alerts" on the PC,
the HEARTBEAT_TOPIC secret in the cloud, plus HEARTBEAT_ROLE=listen there). The PC copy says
"I'm on" through ntfy.sh every 15 minutes; the cloud copy keeps checking and remembering, but
only posts while it hasn't heard from the PC for 20 minutes. When the PC goes quiet, the cloud
copy also posts anything it saw after the PC's last "I'm on", so nothing falls in the gap.

Alert settings can also come from environment variables, which win over config.json.
The cloud copy (GitHub Actions) uses these so the webhooks stay secret:
    DISCORD_WEBHOOK, DISCORD_WEBHOOK_BOXES, DISCORD_WEBHOOK_SINGLES, DISCORD_WEBHOOK_SEALED, DISCORD_PING,
    DISCORD_WEBHOOK_EBAY, DISCORD_WEBHOOK_STATUS, DISCORD_WEBHOOK_RECAP, DISCORD_WEBHOOK_INSTORE,
    NTFY_TOPIC, BOT_NAME (the name the Discord posts show, e.g. "One Piece Restock (cloud)"),
    HEARTBEAT_TOPIC, HEARTBEAT_ROLE, POKEMON_WEBHOOKS (one line of JSON), POKEMON_PING
"""
import argparse
import base64
import gzip
import html
import http.client
import importlib
import json
import os
import random
import calendar
import re
import ssl
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import zlib
from collections import Counter, OrderedDict, defaultdict, deque
from concurrent.futures import Future, ThreadPoolExecutor
from datetime import datetime, timedelta

import catalogue               # v2.35: shop singles lists: conditions, complete or partial, what hasn't changed
import retailer_guard          # v2.35: one memory of how each shop has answered, kept across restarts and copies

try:
    import ebay_watch          # eBay watch list (ebay_watch.json); optional
except ImportError:            # ebay_watch.py not next to the bot: eBay is skipped, everything else as normal
    ebay_watch = None
try:
    import feed_post           # v2.33: shop restocks to the One Piece Market app's Restocks feed; optional
except ImportError:
    feed_post = None
try:
    import link_watch          # any product link you /watch (watches.json); optional
except ImportError:
    link_watch = None
try:
    import neto_shops          # v2.24: shops on Neto (Anime Kaika), read from their pages; optional
except ImportError:
    neto_shops = None
try:
    import flip                # v2.22: market price and flip estimate on booster-box alerts, /flip; optional
except ImportError:
    flip = None
try:
    import rehearsal           # v2.21: readiness card in #bot-status a few hours before a drop window; optional
except ImportError:
    rehearsal = None
try:
    import settings_check      # v2.21: plain-English messages for a settings file with a typo; optional
except ImportError:
    settings_check = None
try:
    import fast_lane           # v2.6: drop-window fast lane, desk mode, quantity links; optional
except ImportError:
    fast_lane = None
try:
    import pokemon_watch       # Pokémon releases; optional
except ImportError:            # pokemon_watch.py not next to the bot: Pokémon is skipped
    pokemon_watch = None
try:
    import onepiece_instore    # v2.10: One Piece in-store section (#onepiece-in-store); optional
except ImportError:
    onepiece_instore = None
try:
    import auto_buy            # v2.11: auto-checkout of restocks (PC copy, /autobuy); optional
except ImportError:
    auto_buy = None
try:
    import inbox_watch         # v2.31: the shops' own back-in-stock emails, read from a mailbox (PC copy); optional
except ImportError:
    inbox_watch = None
try:
    import deal_finder         # v2.12: eBay singles under TCGplayer's market, to the private channel (PC copy)
except ImportError:
    deal_finder = None
try:
    import chain_shops         # v2.14: chain retailers (JB Hi-Fi); optional
except ImportError:
    chain_shops = None
try:
    import shop_upload         # v2.35: sends a shop's prices to the OneMate database once the shop has said yes; optional
except ImportError:
    shop_upload = None
try:
    import netguard            # v2.15: security (network guard, CAPTCHA pause, file checks, log); off unless switched on
except ImportError:
    netguard = None

# 2.28 to 2.33 were written on the PC and never pushed; 2.35 is those plus the shop changes marked "v2.35".
VERSION = "2.36.0"
POKE = "pokemon"
ONE_PIECE = "onepiece"

CODE_DIR = os.path.dirname(os.path.abspath(__file__))
# v2.15: in the container the code is read-only and everything the bot writes goes in BOT_DATA_DIR
HERE = os.environ.get("BOT_DATA_DIR") or CODE_DIR
IN_CONTAINER = str(os.environ.get("BOT_CONTAINER", "")).strip().lower() in ("1", "true", "yes", "on")
CONFIG_PATH = os.path.join(HERE, "config.json")
SECRETS_PATH = os.path.join(HERE, "secrets.json")        # optional; same keys as "alerts"; never commit it
STATE_PATH = os.path.join(HERE, "seen.json")
KNOWN_PATH = os.path.join(HERE, "known_products.json")
STATUS_PATH = os.path.join(HERE, "status.json")
RECAP_PATH = os.path.join(HERE, "recap.json")          # yesterday's prices, for the daily recap
PICKS_PATH = os.path.join(HERE, "market_picks.json")   # optional: value picks from the market ledger
SNAPSHOT_PATH = os.path.join(HERE, "latest.json")      # last check's results, so Discord commands answer instantly
HISTORY_PATH = os.path.join(HERE, "price_history.json")  # one price per listing per day ("lowest seen", /history)
EVENTS_PATH = os.path.join(HERE, "events.jsonl")       # restocks, sell-outs and new listings, for /stats
UPTIME_PATH = os.path.join(HERE, "uptime.json")        # v2.19: which hours each copy finished a check in, for /scorecard
CONTROLS_PATH = os.path.join(HERE, "controls.json")    # switches set from Discord (e.g. /mute)
# The ledger saves its picks (and the cloud copy its recap snapshot) to the GitHub repo; the PC copy
# reads them from there. Override with "repo_raw_url" in config.json.
REPO_RAW_URL = "https://raw.githubusercontent.com/leekouris00-maker/onepiece-restock/master"
_remote_cache = {}
LOG_PATH = os.path.join(HERE, "finds.log")
LOG_MAX_BYTES = 1_000_000       # finds.log rolls over to finds.log.1 past this size

# v2.35 (2 Jan 2027): the bot says what it is at every shop. It used to call itself Chrome on Windows, which Shopify's
# May 2026 notice asks bots not to do. Your own "user_agent" in config.json still wins.
ROBOT_TOKEN = "onepiecerestockbot"
UA = f"Mozilla/5.0 (compatible; {ROBOT_TOKEN}/2.0; +https://onemate.au; hello@onemate.au)"

MIN_DROP_SECONDS = 30
SHOP_DOWN_AFTER = 3             # a shop that fails this many checks in a row gets a "can't reach" status post
OFFLINE_SHARE = 0.8             # if this share of shops fail in the same check, it's the bot's side, not the shops
OFFLINE_MIN_SHOPS = 4           # ...but only judge that when at least this many shops were checked
SINGLES_EVERY_DEFAULT = 15       # singles (3 shops, lots of product pages) every 15 min; boxes every check
DOWN_RETRY_MIN = 15             # ...and is then retried every 15 minutes instead of every check

# per-run record of which shop websites answered: host -> [ok, failed]
_host_results = {}
_host_lock = threading.Lock()
# v2.27: shops that answered "slow down" (429) or a bot check this run, or were skipped because they did
# recently. 429s don't count as "down" (the shop is up), so on their own they never told you anything.
_host_refused = set()
REFUSED_NOTICE_HOURS = 2        # a shop refusing the bot on every try for this long gets a #bot-status post
# v2.30: once a shop has refused every try for REFUSED_NOTICE_HOURS, it's asked once an hour, not every 30 minutes,
# and the time of its next try is kept in status.json, so a restart doesn't start again at 2 minutes. On
# 17 Nov 2026 about 25 shops that had refused for days still got ~1,400 tries by 2pm (22-94 each).
# config.json "refused_retry_minutes" changes it (30 = how it was before).
REFUSED_RETRY_MIN = 60
# v2.32: a QUIET PERIOD instead. A shop refusing for REFUSED_NOTICE_HOURS gets one more try, then nothing at all
# for this many days, then one test request: answered -> back to normal, refused -> another quiet period. The
# refusals didn't lift with an hourly knock; flags like this often fade once an address goes quiet.
# config.json "refused_quiet_days" (0 = no quiet period: the hourly retry above, "refused_retry_minutes").
REFUSED_QUIET_DAYS = 3
PC_GAP_NOTICE_MIN = 15          # the PC copy starting this long after its last check says it was off

# environment variable -> key in config.json "alerts"
ENV_ALERTS = {
    "DISCORD_WEBHOOK": "discord_webhook",
    "DISCORD_WEBHOOK_BOXES": "discord_webhook_boxes",
    "DISCORD_WEBHOOK_SINGLES": "discord_webhook_singles",
    "DISCORD_WEBHOOK_SEALED": "discord_webhook_sealed",
    "DISCORD_WEBHOOK_WATCH": "discord_webhook_watch",
    "DISCORD_PING": "discord_ping",
    "NTFY_TOPIC": "ntfy_topic",
    "BOT_NAME": "bot_name",
    "DISCORD_WEBHOOK_RECAP": "discord_webhook_recap",
    "DISCORD_WEBHOOK_STATUS": "discord_webhook_status",
    "DISCORD_WEBHOOK_EBAY": "discord_webhook_ebay",
    "DISCORD_WEBHOOK_DROPS": "discord_webhook_drops",      # optional: the 6-hourly price drops get their own channel
    "DISCORD_WEBHOOK_PRICES": "discord_webhook_prices",    # optional: v2.8 daily TCGplayer report (tcgplayer.py)
    "DISCORD_WEBHOOK_INSTORE": "discord_webhook_instore",  # optional: v2.10 One Piece in-store posts (onepiece_instore.py)
    "DISCORD_WEBHOOK_RESTOCKS": "discord_webhook_restocks",  # optional: v2.25 quiet over-max restocks get their own channel
    "LEDGER_URL": "ledger_url",
    "HEARTBEAT_TOPIC": "heartbeat_topic",
    "HEARTBEAT_ROLE": "heartbeat_role",
    "POKEMON_WEBHOOKS": "pokemon_webhooks",     # {"<release>": link, "restocks": link, "in-store": link} as JSON
    "POKEMON_PING": "pokemon_ping",
}

# PC and cloud copies share a private ntfy topic. The PC says "I'm on" there now and then;
# the cloud copy reads it and stays quiet while the PC is on, so finds aren't posted twice.
HEARTBEAT_EVERY = 15 * 60       # PC sends at most one "I'm on" message every 15 minutes
HEARTBEAT_FRESH = "20m"         # cloud treats the PC as on if it heard from it in the last 20 minutes
_last_heartbeat = 0.0

# Variant words that mean "not the regular print" (used unless a card overrides it)
DEFAULT_EXCLUDE = [
    "alternate art", "alt art", "parallel", "(sp)", " sp ", "manga", "wanted", "full art",
    "treasure", "pre-release", "prerelease", "release event", "japanese", "promotion",
    "championship", "store treasure", "beginners deck", "anniversary", "sp gold", "sp silver",
    "playmat", "jumbo", "signed",
]
BOX_EXCLUDE = ["japanese", "(jp)", " jp ", "[jp]", "jpn", "asia", "asian", "chinese", "korean",
               "case", "sleeved", "single pack", "booster pack", "display case"]

# v2.26: Japanese booster boxes used to be thrown away. Now they're remembered as their own quiet group:
# a new listing, or one that becomes buyable, posts without a ping (never a loud alert, never auto-bought).
# Off with "japanese_alerts": false in config.json.
JP_WORDS = ("japanese", "(jp)", " jp ", "[jp]", "jpn")
JP_BOX_SKIP = ("case", "sleeved", "single pack", "booster pack", "chinese", "korean", "simplified", "traditional")

BOX_KINDS = ("Booster box", "Sealed", "New listing")

# Other English sealed products to watch (besides booster boxes). Each alerts when it's buyable at or
# under "max" (AUD), and as a new listing when a shop first lists it. Override with "sealed_watch"
# in config.json - same format. "match" is any text in the shop's product title (dashes optional).
DEFAULT_SEALED_WATCH = [
    {"name": "Starter decks ST-37 / ST-38", "match": ["ST-37", "ST-38"], "max": 45},
    {"name": "Double Pack Set DP-13", "match": ["DP-13"], "max": 35},
    # v2.10.2: not plain "Illustration Box" - that matched the older IB-07 too
    {"name": "Illustration Box IB-09 / IB-10", "match": ["IB-09", "IB-10", "Illustration Box Vol.9", "Illustration Box Vol 9",
                                                         "Illustration Box Vol.10", "Illustration Box Vol 10"], "max": 130},
    # v2.19.1: "not" - the older 2023 Gift Collection (and its promo singles) isn't this product
    {"name": "Heroines Gift Collection", "match": ["Gift Collection"], "not": ["2023", "2024", "2025"], "max": 120},
    {"name": "Ace, Sabo & Luffy Premium Card Collection", "match": ["Ace, Sabo", "Sabo & Luffy", "Sabo and Luffy"], "max": 150},
    {"name": "29th Anniversary Premium Card Collection", "match": ["29th Anniversary"], "max": 150},
]
# English release calendar for the recap's "coming up" section. Override with "releases" in config.json.
DEFAULT_RELEASES = [
    {"date": "2026-10-30", "name": "EB-05 Heroines Edition Vol. 2"},
    {"date": "2026-10-30", "name": "TS-03 Mini Case Set Vol. 3"},
    {"date": "2026-11-20", "name": "OP-18 The Dominance of God"},
    {"date": "2026-11-20", "name": "Heroines Gift Collection"},
    {"date": "2026-11-20", "name": "DP-13 Double Pack Set Vol. 13"},
    {"date": "2026-11-27", "name": "Premium Card Collection Live Action Edition Vol. 2 (November, approx.)"},
    {"date": "2026-12-04", "name": "IB-09 / IB-10 Illustration Boxes"},
    {"date": "2026-12-18", "name": "ST-37 / ST-38 Starter Decks"},
    {"date": "2027-01-29", "name": "EB-06 Extra Booster"},
    {"date": "2027-03-01", "name": "29th Anniversary Premium Card Collection (date approx.)"},
    {"date": "2027-03-05", "name": "OP-19 Booster Set"},
    {"date": "2027-04-01", "name": "Ace, Sabo & Luffy Premium Card Collection (April, approx.)"},
]
RECAP_DAYS_AHEAD = 14
RECAP_MOVE_PCT = 5      # price changes smaller than this (%) are left out of the recap

# Extra sealed shops, added on top of config.json (skip with "extra_shops": false in config.json).
# Shops with a One Piece section are read like the others; the rest are read through their search.
EXTRA_SHOPIFY_COLLECTIONS = [
    {"name": "Alpha Gaming", "url": "https://alphagaming.com.au/collections/one-piece-sealed-products/products.json?limit=250"},
    # v2.4 (Oct 2026): specialists that Fellowship of the Ping / CardTracker get One Piece hits from.
    # Both block their search page in robots.txt, so their One Piece section is read instead.
    {"name": "Cherry Collectables", "url": "https://www.cherrycollectables.com.au/collections/one-piece/products.json?limit=250",
     "max_pages": 4, "gzip": True},
    {"name": "GD Games", "url": "https://www.gdgames.com.au/collections/one-piece-tcg/products.json?limit=250"},
    # v2.8.1 (24 Oct 2026): more shops Fellowship of the Ping / CardTracker post from.
    {"name": "Goldfields Games", "url": "https://goldfieldsgames.com.au/collections/one-piece-card-game/products.json?limit=250"},
    {"name": "Rogue Online", "url": "https://rogueonline.com.au/collections/one-piece-tcg/products.json?limit=250"},
    {"name": "The Wandering Collector",
     "url": "https://thewanderingcollector.com.au/collections/one-piece-tcg-english-sealed-products/products.json?limit=250"},
    # v2.16.1 (10 Nov 2026): from the shop audit. GUF (Geelong, Werribee, Ballarat, Bendigo) prices at retail
    # (EB-05 display A$216); its options are its four stores, so "in stock" can mean one store only.
    {"name": "GUF", "url": "https://guf.com.au/collections/one-piece-card-game/products.json?limit=250"},
    # v2.26 (16 Nov 2026): shops Fellowship of the Ping posts from that price ABOVE retail (OP-18 at A$400+).
    # "soft": their new listings and restocks post quietly (no ping, no phone push). A box that really is at
    # or under your max there still alerts loudly, like anywhere else.
    {"name": "Games Empire", "url": "https://gamesempire.com.au/collections/one-piece-card-game/products.json?limit=250",
     "soft": True},
    {"name": "X-Playground", "url": "https://x-playground.com/collections/one-piece-trading-cards/products.json?limit=250",
     "soft": True},
    {"name": "Dropstore", "url": "https://dropstore.com.au/collections/one-piece-tcg/products.json?limit=250", "soft": True},
    {"name": "Lootable", "url": "https://lootable.com.au/collections/one-piece-sealed/products.json?limit=250", "soft": True},
    {"name": "Games Portal", "url": "https://gamesportal.com.au/collections/one-piece-card-game/products.json?limit=250",
     "soft": True},
    {"name": "GB Toys", "url": "https://gbtoys.com.au/collections/one-piece-tcg/products.json?limit=250", "soft": True},
]
# Single products to check directly (Shopify .js), for ones a shop hasn't put in its One Piece section yet.
EXTRA_SHOPIFY_PRODUCTS = [
    # Goldfields lists OP-18 at A$180 but outside its One Piece section, and its search doesn't find it.
    {"name": "Goldfields Games",
     "url": "https://goldfieldsgames.com.au/products/one-piece-card-game-the-dominance-of-god-op-18-booster-box.js"},
    # v2.16.1: a drone shop that lists OP-18 at retail (A$214.99). Its robots.txt closes search, so just this product.
    {"name": "FPV Faster", "url": "https://www.fpvfaster.com.au/products/one-piece-card-game-op-18-booster-box.js"},
]
# WooCommerce shops (their public Store API, the same one their own shop pages use).
EXTRA_WOOCOMMERCE = [
    {"name": "Overhauled Games TCG",
     "url": "https://overhauledgames.com.au/wp-json/wc/store/v1/products?search=one%20piece%20tcg&per_page=100"},
    {"name": "CardPlus TCG", "url": "https://cardplustcg.com.au/wp-json/wc/store/v1/products?search=one%20piece&per_page=100"},
    # v2.16.1: Brisbane shop at retail prices, A$10 flat shipping (some listings are "Pickup Only" and say so in the name).
    {"name": "More Than Meeples", "url": "https://morethanmeeples.com.au/wp-json/wc/store/v1/products?search=one%20piece&per_page=100"},
]
BOX_MIN_PRICE = 80      # a "booster box" listed under this is a pre-order deposit (CardPlus: $35), not the box's price
DEPOSIT_RE = re.compile(r"\bdeposit\b", re.I)
EXTRA_SHOPIFY_SEARCH = [
    {"name": "Grailborne", "base": "https://grailborne.com.au"},
    {"name": "Collectible Madness", "base": "https://collectiblemadness.com.au"},
    # Friendly Collectibles was removed in Oct 2026: its search refused the bot (HTTP 401) on every check.
    {"name": "Light of Cards", "base": "https://lightofcards.com.au"},     # v2.4; mostly Japanese, English kept (paused: see SHOP_PAUSES)
    {"name": "Card Bot", "base": "https://cardbot.com.au"},                # v2.4; mostly Japanese, English kept
    {"name": "Irresistible Force", "base": "https://www.irresistibleforce.com.au"},   # v2.16.1; Brisbane, retail prices
    # v2.27 (16 Nov 2026): Fellowship of the Ping posted its OP-18 pre-order (A$400, above retail); the address
    # comes from a feed post the scorecard read. Quiet like the v2.26 shops, one search per check, no sweep,
    # so it adds 1 request a check to the Shopify load.
    {"name": "Groovy Collectables", "base": "https://groovycollectables.com.au", "soft": True,
     "queries": ["one piece booster box"], "sweep": False},
]
SEARCH_QUERIES = ["one piece booster box", "one piece booster display", "one piece card game"]
# v2.10.1: shops left alone until a date (YYYY-MM-DD; the shop is back on watch from that day). Lee paused Light of
# Cards on 30 Oct 2026 (the shop asks for no bots around the EB-05 release). Your own in config.json win:
#     "pause_shops": {"Light of Cards": "2026-11-01", "Gumnut": "2026-12-25"}   ("pause_shops": false = none)
SHOP_PAUSES = {"Light of Cards": "2026-11-01"}

# v2.10.2: other card games that shops file inside their One Piece section (Rogue Online lists the Gundam
# Card Game there), so their booster boxes don't alert as One Piece ones.
OTHER_GAMES = ("gundam", "pokemon", "pokémon", "yu-gi-oh", "yugioh", "dragon ball", "digimon", "lorcana",
               "magic: the gathering", " mtg ", "union arena", "weiss schwarz", "flesh and blood", "riftbound",
               "star wars unlimited", "naruto", "battle spirits", "duel masters", "vanguard", "hololive",
               "godzilla", "disney", "sorcery", "grand archive", "altered", "final fantasy")

WATCH_EXCLUDE = ["japanese", "(jp)", " jp ", "[jp]", "jpn", "chinese", "korean", "asia", "simplified", "traditional"]

MAX_PAGES = 4                   # Shopify collections: read up to 4 pages of 250 (1,000 products)
PREORDER_RE = re.compile(r"\bpre[\s_-]?(?:orders?|sale)\b", re.I)

# ---- v2.4: every new English sealed product, not just booster boxes and the sealed_watch list
# Before v2.4 a new listing only alerted if its title said "booster box"/"booster display" or matched
# sealed_watch, so new starter decks, tins and collections (e.g. ST-39 to ST-44, TS-03) never showed.
# Now any English One Piece sealed product a shop lists alerts once as a new listing (no price limit:
# it's information, not a buy alert), and again when it becomes buyable (pre-order or stock opens).
# Off with "new_sealed": false. Single booster packs are left out unless "new_sealed_packs": true.
SEALED_WORD_RE = re.compile(r"\b(?:booster|box(?:es)?|display|decks?|double pack|tins?|collections?|gift|sets?|"
                            r"bundles?|premium|illustration|cases?|kit)\b", re.I)
NOT_SEALED = ("sleeve", "playmat", "play mat", "deck box", "deck case", "card case", "storage box", "binder",
              "portfolio", "toploader", "top loader", "figure", "plush", "keyring", "key chain", "keychain",
              "t-shirt", " tee ", "poster", " dice", "counter", "card stand", "graded", " psa ", " cgc ", " bgs ",
              "slab", "proxy", "empty box", "no contents", "fruit only", "display stand", "acrylic", " pin ",
              " pins ", "magnet", "art print", "tournament kit", "prize", "damaged box")
PACK_WORDS = ("booster pack", "single pack")
SINGLE_NUM_RE = re.compile(r"\b(?:OP|EB|ST|PRB)\d{2}-\d{3}\b|\bP-\d{3}\b", re.I)   # a card number = a single
# Shops that sell One Piece merch too (Good Games: Grand Ship models, blind boxes, Pop!s) list it next to
# the cards, so a new sealed listing must also say it's the card game (seen in the first v2.4 cloud run).
TCG_RE = re.compile(r"card game|\btcg\b|card collection|\b(?:OP|EB|ST|DP|PRB|PEB|IB|TS|GC|GB|DF|LD|SD)-?\d{1,2}\b|"
                    r"booster|starter deck|double pack|ultra deck|tin pack", re.I)
SINGLE_HINT_RE = re.compile(r"^\s*don(?:!!|\s+card)|\s-\s*(?:non[\s-]?)?foil\s*$|alternate art|alt art|\((?:common|uncommon|rare|super rare|secret rare|leader|sec|sr)\b|"
                            r"manga rare|#\d{3}\b|\bpsa\b|\bcgc\b|\bbgs\b|graded", re.I)
# v2.19.1: promo singles ("Trafalgar Law - ST03-008 - One Piece Gift Collection 2023 Promo",
# "Boa Hancock (Gift Collection 2023) [One Piece Promotion Cards]") matched the sealed_watch "Gift Collection"
# entry, because the watch list never checked for singles. A promo is a single unless the title says it holds
# several cards ("8 Cards", "Card Collection"); a promo pack or box is still sealed.
PROMO_RE = re.compile(r"\bpromo(?:tion(?:al)?)?(?:\s+cards?)?\b(?!\s*(?:packs?|box(?:es)?|bundles?))", re.I)
MULTI_CARD_RE = re.compile(r"\b\d+\s*cards\b|card collection", re.I)
BRACKETS_RE = re.compile(r"[\(\[][^)\]]*[\)\]]")
PRODUCT_LINE_RE = re.compile(r"one piece|card game|\btcg\b", re.I)   # v2.19.2: see is_sealed_listing
SEALED_OPTS = {"new": True, "packs": False, "jp": True}      # set from config.json in begin_check()

# ---- v2.4: release-code sweep
# A shop's One Piece section doesn't always hold its pre-orders (Good Games' had no OP-18 or EB-05 at all
# on 22 Oct 2026, while its search had the OP-18 box, ST-37/38 and DP-13 pre-orders). So every
# "sweep_every_minutes" (default 15; every 2 in a One Piece drop window) the bot also searches each shop
# for the codes in the release calendar (OP-18, EB-05, ST-37...) plus a few pre-order searches. Extra
# searches: "sweep_queries": ["PEB-01", ...]. Off with "sweep": false. A shop whose robots.txt blocks its
# search page (Pokebox, Cherry Collectables, GD Games) is skipped quietly.
SWEEP_EVERY_DEFAULT = 15
SWEEP_DROP_EVERY = 2
SWEEP_PAGE = 99                 # listings found by the sweep: the first sweep of a shop only remembers them
SWEEP_DAYS_BACK = 21            # release codes from 3 weeks ago...
SWEEP_DAYS_AHEAD = 180          # ...to 6 months ahead
SWEEP_MAX_QUERIES = 16
SWEEP_GENERAL = ["one piece pre-order", "one piece preorder"]
# v2.27: each sweep asks every shop only SWEEP_PER_RUN of the searches, taking turns (a drop window's own
# codes are always asked). With 12 searches x ~25 shops a sweep was ~300 requests in one burst, the biggest
# part of the Shopify load; from 14 Nov 2026 16 Shopify shops answered the PC copy "slow down" on nearly
# every try. Every code is still searched about every 45 minutes (12 searches, 4 a sweep, every 15 min).
# config.json "sweep_per_run": 0 asks all of them every sweep (the old way).
SWEEP_PER_RUN = 2               # v2.35: 4 -> 2. Each one is a search at every Shopify shop, all in the same minute
_SWEEP_ROUND = [0]
SWEEP_CODE_RE = re.compile(r"\b(OP|EB|PRB|PEB|ST|DP|IB|TS)-?(\d{1,2})\b", re.I)

# ---- v2.4: "now buyable" - a listed product (not a booster box or watched item, which alert through
# your max prices already) that was not buyable for at least this long and now is: pre-order or stock opened
OPEN_MIN_GAP = 20 * 60
ALERT_LOG_SINCE = datetime(2026, 10, 23).timestamp()   # v2.4.1: alert times are logged in events.jsonl from here on


# ================================================================ fast, polite HTTP (stdlib only)
# Python's urllib opens a brand-new connection (TCP + TLS handshake) for every request and doesn't
# ask for compression. This small client keeps one warm connection per shop, asks for gzip, shares
# identical requests made within a few seconds, retries only what's worth retrying (with jittered
# backoff, honouring Retry-After), and follows robots.txt.
HTTP_TIMEOUT = 15               # seconds to connect / for each read (v1: 25)
HTTP_TRIES = 2                  # attempts per GET (a retry only for timeouts, 5xx, 408, 425, 429)
PER_HOST = 2                    # most requests in flight to one shop at once (v1 reached 4-5 at Good Games)
SHOPIFY_PER_HOST = 1            # v2.35: ...one at a time at a Shopify shop
SHOPIFY_HOST_GAP = 2.0          # v2.35: ...and at least this many seconds apart
HOST_GAP = 0.5                  # at least this many seconds between two requests to the same shop
COOL_MIN = 120                  # a shop that answers 429 is left alone for at least 2 minutes...
COOL_MAX = 30 * 60              # ...doubling each time it happens again, up to 30 minutes
IDLE_MAX = 20                   # seconds an idle kept-alive connection is trusted for reuse
RETRY_STATUSES = {408, 425, 500, 502, 503, 504}   # 429 is never retried straight away (see cooldown)
MAX_RETRY_AFTER = 8             # a shop asking us to wait longer than this is left until next check
MEMO_TTL = 15                   # identical GETs within 15 s share one request (drop mode is never faster than 30 s)
REFUSED_TTL = 60                # after a 401/403, the same shop+path isn't asked again for a minute
COND_CACHE_BYTES = 24 * 1024 * 1024   # bodies kept for If-None-Match / If-Modified-Since in --loop
ROBOTS_TTL = 24 * 3600          # RFC 9309: don't trust a cached robots.txt for more than 24 hours
BOT_UA = UA
UA_BY_HOST = {}                 # config.json "user_agent_by_shop" adds to this
# ---- v2.19.4: one pace for every Shopify shop. Shopify counts requests per internet address across every
# store it hosts, so ~20 Shopify shops paced one by one still add up to a burst Shopify answers with 429.
# v2.35 (2 Jan 2027): 8 and 4 a second -> 2 and 0.5. On 20 Nov 2026 the cloud copy sent 218 requests to Shopify shops in
# one 48 s check: shops answered normally for the first 19 s, then 25 of them refused within the next 15 s.
SHOPIFY_PER_SEC = 2             # front lane (boxes, sealed, sweep, Pokémon, links, fast lane): across all Shopify shops
SHOPIFY_BG_PER_SEC = 0.5        # background lane (singles, price-drop lists): only when nothing in front is waiting
SHOPIFY_WINDOW_DROP = 2         # a drop window may use this many times the usual 5-minute allowance
BG_MAX_WAIT = 90                # a background request never waits longer than this for a gap
SHOPIFY_SLOW_MAX = 4            # after 429s the pace halves, down to a quarter
SHOPIFY_STRIKE_GAP = 30         # 429s within this many seconds count as one
SHOPIFY_BG_HOLD = 5 * 60        # after a 429, background requests give up at once for this long
SHOPIFY_RECOVER = 10 * 60       # the pace steps back up after this long without a 429
# v2.28: when Shopify refuses this connection at every shop at once, asking again every few minutes keeps the
# refusal going. So every Shopify shop is rested together, then one test request decides what happens next.
SHOPIFY_REST_HOSTS = 6          # this many different Shopify shops saying 429...
SHOPIFY_REST_WINDOW = 15 * 60   # ...within this long, with fewer than a third as many answering, starts a rest
SHOPIFY_REST_MIN = 60 * 60      # first rest: 1 hour, doubling each time the test request is refused...
SHOPIFY_REST_MAX = 6 * 3600     # ...up to 6 hours
SHOPIFY_REST_FORGET = 3 * 3600  # this long reading normally and the next rest starts at 1 hour again
SHOPIFY_PROBE_WAIT = 60         # a test request with no answer after this long lets another one go
SHOPIFY_PATH_RE = re.compile(r"(?:^|/)(?:products\.json|search/suggest\.json|products/[^/?#]+\.js(?:on)?"
                             r"|collections/[^/?#]+/products\.json)(?:$|[?#])", re.I)
SHOPIFY_HEADERS = ("x-shopid", "x-sorting-hat-shopid")
JOB_WORKERS = 16                # shop-level jobs in parallel
LEAF_WORKERS = 24               # individual requests inside a job (product pages, search queries)


class HttpError(Exception):
    """A reply we can't use. Only 'try again later' codes are retried."""

    def __init__(self, status, reason="", retry_after=None):
        super().__init__(status, reason)
        self.status, self.reason, self.retry_after = status, reason, retry_after
        self.own = False                # v2.35: True when it's the bot holding back, not the shop refusing

    def __str__(self):
        return f"HTTP Error {self.status}: {self.reason}" if self.reason else f"HTTP Error {self.status}"


class SkipHost(Exception):
    """This shop failed several checks in a row and is in its quiet period (down_retry_minutes)."""


class RobotsDisallowed(Exception):
    """The shop's robots.txt asks bots not to read this address."""

    def __init__(self, url, unreachable=False):
        super().__init__(url)
        self.url, self.unreachable = url, unreachable


def _retry_after(headers, body=b""):
    """Seconds a server asked us to wait (Retry-After header, or Discord's JSON retry_after)."""
    secs = retailer_guard.retry_after_seconds((headers or {}).get("retry-after"))    # a number or a date (v2.35)
    if secs is not None:
        return secs
    try:
        ra = json.loads(body or b"{}").get("retry_after")
        if ra is not None:
            return max(0.0, float(ra))
    except Exception:  # noqa: BLE001
        pass
    return None


def parse_robots(text, token=ROBOT_TOKEN):
    """RFC 9309 robots.txt -> [[allow 1/0, pattern], ...] for our token's group(s), else the '*' group(s)."""
    groups, agents, rules, in_rules = [], [], [], False
    for raw in text.splitlines()[:20000]:
        line = raw.split("#", 1)[0].strip()
        if ":" not in line:
            continue
        key, val = (s.strip() for s in line.split(":", 1))
        key = key.lower()
        if key == "user-agent":
            if in_rules:
                groups.append((agents, rules))
                agents, rules, in_rules = [], [], False
            agents.append(val.lower())
        elif key in ("allow", "disallow") and agents:
            in_rules = True
            if val:
                rules.append([1 if key == "allow" else 0, val])
    if agents:
        groups.append((agents, rules))
    if any(token in a for a, _ in groups):
        return [r for a, rs in groups if token in a for r in rs]
    return [r for a, rs in groups if "*" in a for r in rs]


_robots_re_cache = {}


def _robots_match(pattern, path):
    rx = _robots_re_cache.get(pattern)
    if rx is None:
        end = pattern.endswith("$")
        body = re.escape(pattern[:-1] if end else pattern).replace(r"\*", ".*")
        rx = _robots_re_cache[pattern] = re.compile(body + ("$" if end else ""))
    return rx.match(path) is not None


def robots_allows(rules, path):
    """Longest matching rule wins; on a tie, allow wins (RFC 9309 section 2.2.2)."""
    best, allowed = -1, True
    for allow, pat in rules:
        if _robots_match(pat, path) and (len(pat) > best or (len(pat) == best and allow)):
            best, allowed = len(pat), bool(allow)
    return allowed


def tls_context(cafile=None):
    """The same TLS handshake urllib (and so v1) sends: ALPN "http/1.1" plus post-handshake auth.
    A bare ssl.create_default_context() leaves both out, and the shops' bot protection answered
    that handshake with 403 Forbidden for every request on 14 Oct 2026."""
    ctx = ssl.create_default_context(cafile=cafile)
    ctx.set_alpn_protocols(["http/1.1"])
    if ctx.post_handshake_auth is not None:
        ctx.post_handshake_auth = True
    return ctx


_lane = threading.local()


def in_background():
    """True on a thread doing background-lane work (singles, price-drop lists)."""
    return bool(getattr(_lane, "bg", False))


def can_wait():
    """v2.35: True on a thread doing searches that can wait for the next check (Pokémon, the release-code sweep)."""
    return bool(getattr(_lane, "low", False))


def _low(fn, *a, **kw):
    """fn(*a, **kw) marked as work that can wait, on whatever thread runs it. pmap carries the mark along."""
    old = can_wait()
    _lane.low = True
    try:
        return fn(*a, **kw)
    finally:
        _lane.low = old


class background:
    """with background(): ... - requests made inside go in the Shopify background lane."""

    def __enter__(self):
        self.old = in_background()
        _lane.bg = True
        return self

    def __exit__(self, *exc):
        _lane.bg = self.old
        return False


def _in_lane(bg, fn, *a, **kw):
    """fn(*a, **kw) in the given lane (True = background), on whatever thread runs it."""
    old = in_background()
    _lane.bg = bool(bg)
    try:
        return fn(*a, **kw)
    finally:
        _lane.bg = old


def _headers(pairs):
    """A reply's headers in lower case. Repeated ones (Set-Cookie) are joined, not overwritten."""
    out = {}
    for k, v in pairs or ():
        k = str(k).lower()
        out[k] = f"{out[k]}; {v}" if k in out else v
    return out


class _Http:
    def __init__(self):
        self.lock = threading.Lock()
        self.idle = defaultdict(list)       # (scheme, host, port) -> [(conn, idle since)]
        self.sems = {}
        self.memo = {}                      # url -> (expires, Future)
        self.cond = OrderedDict()           # url -> (validators, body)
        self.cond_bytes = 0
        self.refused = {}                   # (host, first path part) -> (until, HttpError)
        self.cool = {}                    # host -> [until, strikes]: shops that said 429, left alone
        self.no_room = set()              # v2.35.1: shops a search that can wait had to leave for the next check
        self.long_refused = set()         # v2.30: shops refusing every try for hours: a longer wait between tries
        self.long_wait = REFUSED_RETRY_MIN * 60
        self.next_at = {}                 # host -> earliest time for its next request (HOST_GAP)
        self.skip_hosts = set()
        self.robots = {}                    # host -> {"t": fetched at, "rules": [[allow, pattern], ...]}
        self.robots_on = True
        self.user_agent = UA
        self.gzip_urls = set()              # addresses (no ?query) also asked for gzip in classic mode: the big singles lists
        self.classic = True                 # send requests the v1 way (see _exchange_classic)
        self.reuse = False                  # v2.29: classic requests keep their connection open for the next one
        self.no_reuse = set()               # v2.29: shops that said 403 to a reused connection: one per request again
        self.ua_by_host = dict(UA_BY_HOST)
        self.timeout = HTTP_TIMEOUT
        self._ctx = None
        self.shopify_hosts = set()          # v2.19.4: shops recognised as Shopify from their answers
        self.sp_on = True
        self.sp_rate = SHOPIFY_PER_SEC
        self.sp_bg_rate = SHOPIFY_BG_PER_SEC
        self.sp_slow = 1                    # 1, 2 or 4: how much the pace is cut after 429s
        self.sp_next = 0.0                  # earliest time for the next Shopify request (any lane)
        self.sp_bg_next = 0.0               # ...and for the next background one
        self.sp_front_waiting = 0
        self.sp_strike = 0.0                # last 429 from a Shopify shop
        self.sp_step = 0.0                  # last time the pace changed
        self.sp_hold = 0.0                  # background requests give up until then
        self.sp_host_gap = SHOPIFY_HOST_GAP
        self.guard = None                   # v2.35: retailer_guard.Guard, set by attach_guard() when the bot runs
        self.pages = None                   # v2.35: catalogue.PageCache (big lists that haven't changed)
        self.resume = 0                     # v2.35: pages of a big list read since then are used as they are (a half-read list)
        self.signatures = {}                # v2.35: host -> the access signature that shop made for us (see signed())
        self.market = {}                    # v2.35: host -> the currency its last answer was for ("" = didn't say)
        self.sp_rest_on = True              # v2.28: rest every Shopify shop when they all refuse (see _sp_note)
        self.sp_rest_until = 0.0            # no Shopify request before this
        self.sp_rest_n = 0                  # rests in a row (each one twice as long)
        self.sp_rest_since = 0.0            # when this run of rests began
        self.sp_probing = False             # a rest just ended: one test request at a time until one is answered
        self.sp_probe_at = 0.0              # when the test request in flight was sent (0 = none)
        self.sp_bad = {}                    # Shopify host -> time of its last 429
        self.sp_good = {}                   # Shopify host -> time of its last good answer
        self.sp_events = []                 # ("rest", seconds) / ("back", seconds rested): read by shopify_rest_posts
        self.sp_why = {}                    # what the last 429 looked like (headers worth knowing)
        self.reset_metrics()

    # ------------------------------------------------------------ bookkeeping
    def reset_metrics(self):
        with self.lock:
            self.m = Counter()
            self.sm = Counter()             # v2.19.4: Shopify pace (front, background, waited, held, slowed)
            self.lat = defaultdict(lambda: deque(maxlen=500))   # bounded: the commands bot never resets
            self.refused.clear()

    @property
    def ctx(self):
        if self._ctx is None:
            self._ctx = tls_context()
        return self._ctx

    def _sem(self, host):
        with self.lock:
            s = self.sems.get(host)
            if s is None:
                s = self.sems[host] = threading.BoundedSemaphore(
                    SHOPIFY_PER_HOST if host in self.shopify_hosts else PER_HOST)
            return s

    # ------------------------------------------------------------ connections
    def _new_conn(self, scheme, host, port):
        proxy = None
        try:
            proxy = urllib.request.getproxies().get(scheme)
            if proxy and urllib.request.proxy_bypass(host):
                proxy = None
        except Exception:  # noqa: BLE001
            proxy = None
        if proxy and scheme == "https":     # same proxy settings urllib would have used
            p = urllib.parse.urlsplit(proxy if "://" in proxy else "http://" + proxy)
            hdrs = {}
            if p.username:
                cred = f"{urllib.parse.unquote(p.username)}:{urllib.parse.unquote(p.password or '')}"
                hdrs["Proxy-Authorization"] = "Basic " + base64.b64encode(cred.encode()).decode()
            conn = http.client.HTTPSConnection(p.hostname, p.port or 8080, timeout=self.timeout, context=self.ctx)
            conn.set_tunnel(host, port, headers=hdrs)
            return conn
        if scheme == "https":
            return http.client.HTTPSConnection(host, port, timeout=self.timeout, context=self.ctx)
        return http.client.HTTPConnection(host, port, timeout=self.timeout)

    def _checkout(self, key):
        now = time.time()
        stale = []
        with self.lock:
            pool = self.idle.get(key)
            while pool:
                conn, since = pool.pop()
                if now - since <= IDLE_MAX:
                    self.m["reused"] += 1
                    for c in stale:
                        c.close()
                    return conn, True
                stale.append(conn)
            self.m["connections"] += 1
        for c in stale:
            c.close()
        return self._new_conn(*key), False

    def _checkin(self, key, conn):
        with self.lock:
            pool = self.idle[key]
            if len(pool) <= PER_HOST:
                pool.append((conn, time.time()))
                return
        conn.close()

    def close_idle(self):
        with self.lock:
            pools, self.idle = self.idle, defaultdict(list)
        for pool in pools.values():
            for conn, _ in pool:
                try:
                    conn.close()
                except Exception:  # noqa: BLE001
                    pass

    def _drop_idle(self, key):
        with self.lock:
            pool = self.idle.pop(key, [])
        for conn, _ in pool:
            try:
                conn.close()
            except Exception:  # noqa: BLE001
                pass

    def _exchange(self, method, url, body=None, headers=None):
        """One request on a pooled connection -> (status, headers, body). If a kept-alive connection
        turns out to have been closed by the shop while idle, the request is resent once on a new one."""
        u = urllib.parse.urlsplit(url)
        scheme = (u.scheme or "https").lower()
        host = (u.hostname or "").lower()
        port = u.port or (443 if scheme == "https" else 80)
        if netguard:
            netguard.gate(url)              # raises netguard.Blocked (an OSError): callers treat it as "couldn't send"
        if self.classic and method == "GET" and body is None:
            return self._exchange_classic(url, host, headers)
        target = (u.path or "/") + (("?" + u.query) if u.query else "")
        h = {"User-Agent": self.user_agent, "Accept-Encoding": "gzip, deflate",
             "Accept": "application/json, text/plain, */*"}
        h.update(headers or {})
        if method == "GET":
            h.update(self.signed(host))
        key = (scheme, host, port)
        if method == "GET":
            self._group_gate(host, u.path)
        with self._sem(host):
            if method == "GET":
                self._pace(host)
            status, hdrs, raw, ms = self._round_trip(key, method, target, body, h)
            return self._finish(host, status, hdrs, raw, ms)

    def _round_trip(self, key, method, target, body, h):
        """One request on a pooled connection -> (status, headers, raw body, ms). If a kept-alive connection
        turns out to have been closed by the shop while idle, the request is resent once on a new one."""
        for fresh in (False, True):
            conn, reused = self._checkout(key)
            t0 = time.perf_counter()
            try:
                conn.request(method, target, body=body, headers=h)
                resp = conn.getresponse()
                raw = resp.read()
            except (http.client.RemoteDisconnected, http.client.CannotSendRequest, http.client.BadStatusLine,
                    ConnectionResetError, BrokenPipeError, ssl.SSLEOFError):
                conn.close()
                if reused and not fresh:
                    self._drop_idle(key)     # the idle connection had gone stale; so have its siblings
                    continue
                raise
            except BaseException:
                conn.close()
                raise
            ms = (time.perf_counter() - t0) * 1000
            hdrs = _headers(resp.getheaders())
            if resp.will_close:
                conn.close()
            else:
                self._checkin(key, conn)
            return resp.status, hdrs, raw, ms
        raise http.client.HTTPException("unreachable")  # pragma: no cover

    def _exchange_classic(self, url, host, headers=None):
        """One GET sent exactly the way v1 sent it (urllib: same headers, one connection per request).
        The shops' bot protection refused v2's own request style with 403 on 14-15 Oct 2026 while the
        same PC loaded the same pages fine in a browser and v1 had been fine, so this is the default.
        Set "classic_requests": false in config.json to go back to v2's pooled connections.
        v2.29: with "reuse_connections": true the same request (same headers) goes on a kept-open connection
        instead of a new one each time. A shop that answers that with 403 goes back to one connection per
        request for the rest of the run."""
        ua = self.ua_by_host.get(host) or self.ua_by_host.get(host.removeprefix("www.")) or self.user_agent
        h = {"User-Agent": ua, "Accept": "application/json"}
        h.update(headers or {})
        self._group_gate(host, urllib.parse.urlsplit(url).path)
        with self._sem(host):
            self._pace(host)
            if self.reuse and host not in self.no_reuse:        # one hop at a time, so the signature stays with its shop
                return self._classic_reused(url, host, {**h, **self.signed(host)})
            t0 = time.perf_counter()
            req = urllib.request.Request(url, headers=h)
            for k, v in self.signed(host).items():
                req.add_unredirected_header(k, v)           # that shop's permission never follows a redirect elsewhere
            try:
                with urllib.request.urlopen(req, timeout=self.timeout, context=self.ctx) as r:
                    status, hdrs, raw = r.status, _headers(r.getheaders()), r.read()
                    final = getattr(r, "geturl", str)()     # where urllib's redirects ended up
                    _lane.final = final if isinstance(final, str) else ""
            except urllib.error.HTTPError as e:
                status, hdrs = e.code, _headers((e.headers or {}).items())
                try:
                    raw = e.read()
                except Exception:  # noqa: BLE001
                    raw = b""
            except urllib.error.URLError as e:
                reason = e.reason
                raise reason if isinstance(reason, OSError) else OSError(str(reason))
            ms = (time.perf_counter() - t0) * 1000
            with self.lock:
                self.m["connections"] += 1
            return self._finish(host, status, hdrs, raw, ms)

    def _classic_reused(self, url, host, h):
        """v2.29: the classic request on a kept-open connection. http.client adds the same Host and
        "Accept-Encoding: identity" lines urllib does; only urllib's "Connection: close" is left out."""
        u = urllib.parse.urlsplit(url)
        scheme = (u.scheme or "https").lower()
        key = (scheme, host, u.port or (443 if scheme == "https" else 80))
        target = (u.path or "/") + (("?" + u.query) if u.query else "")
        status, hdrs, raw, ms = self._round_trip(key, "GET", target, None, h)
        if status == 403:
            with self.lock:
                first = host not in self.no_reuse
                self.no_reuse.add(host)
            self._drop_idle(key)
            if first:
                print(f"   ~ {host} said 403 to a reused connection: one connection per request again for this shop")
        return self._finish(host, status, hdrs, raw, ms)

    def _finish(self, host, status, hdrs, raw, ms):
        self._learn_platform(host, hdrs)
        data = raw
        enc = hdrs.get("content-encoding", "").lower()
        if raw and enc == "gzip":         # only when asked for (see gzip_urls); urllib doesn't unpack it itself
            data = gzip.decompress(raw)
        elif raw and enc == "deflate":
            try:
                data = zlib.decompress(raw)
            except zlib.error:
                data = zlib.decompress(raw, -zlib.MAX_WBITS)
        with self.lock:
            self.m["requests"] += 1
            self.m["bytes_wire"] += len(raw)
            self.m["bytes"] += len(data)
            self.lat[host].append(ms)
        return status, hdrs, data

    def signed(self, host):
        """v2.35: the access signature a shop has made for us (Shopify admin > Online Store > Preferences > Crawler
        access), sent with our own name. It is that shop's permission, for that address only; an expired one isn't sent."""
        s = self.signatures.get(host) or {}
        sig = {k: str(s[k]) for k in ("Signature-Input", "Signature", "Signature-Agent") if s.get(k)}
        if len(sig) < 2:
            return {}
        m = re.search(r"expires=(\d+)", sig.get("Signature-Input", ""))
        if m and int(m.group(1)) <= time.time():
            _say_once(("signature", host), f"   ! {host}: the access signature the shop made has expired; ask for a new one")
            return {}
        return {**sig, "User-Agent": BOT_UA}

    # ------------------------------------------------------------ GET with the works
    def fetch(self, url, tries=HTTP_TRIES, conditional=True, robots=True, memo=True):
        """GET -> body bytes. Raises HttpError, SkipHost, RobotsDisallowed or a network error."""
        host = (urllib.parse.urlsplit(url).hostname or "").lower()
        if host in self.skip_hosts:
            raise SkipHost(host)
        if netguard:                    # v2.15: allowed sites, VPN state, CAPTCHA pauses, emergency stop
            try:
                netguard.gate(url)
            except netguard.Blocked:
                raise SkipHost(host) from None
        if robots and self.robots_on and not self.allowed(url):
            raise RobotsDisallowed(url, self.robots.get(host, {}).get("unreachable", False))
        if not memo:
            return self._fetch(url, tries, conditional)
        now = time.time()
        with self.lock:
            hit = self.memo.get(url)
            if hit and hit[0] > now:
                fut, owner = hit[1], False
                self.m["shared"] += 1
            else:
                fut, owner = Future(), True
                self.memo[url] = (now + MEMO_TTL, fut)
                if len(self.memo) > 4000:
                    for k in [k for k, v in self.memo.items() if v[0] <= now]:
                        self.memo.pop(k, None)
        if not owner:
            return fut.result()
        try:
            data = self._fetch(url, tries, conditional)
        except BaseException as e:
            fut.set_exception(e)
            raise
        fut.set_result(data)
        return data

    def _fetch(self, url, tries, conditional):
        u = urllib.parse.urlsplit(url)
        host = (u.hostname or "").lower()
        rkey = (host, (u.path.split("/") + [""])[1])
        self._resting(host, u.path)             # v2.28: every Shopify shop is being rested
        self._cooling(host)
        with self.lock:
            hit = self.refused.get(rkey)
        if hit and hit[0] > time.time():
            raise hit[1]               # the shop said no to this a moment ago - don't ask again
        last = None
        zipped = url.split("?", 1)[0] in self.gzip_urls
        keep = self.pages if zipped else None    # v2.35: big lists are kept on disk, so "has it changed?" works after a restart
        if zipped:
            conditional = False
        if keep and self.resume:
            body = keep.since(url, self.resume)
            if body is not None:
                return body
        guard = self.guard if self.guard and retailer_guard.is_shop(host) else None
        shopify = self.is_shopify(host, u.path)
        for attempt in range(max(1, tries)):
            hdrs, cached = ({"Accept-Encoding": "gzip"} if zipped else {}), None
            if conditional:
                with self.lock:
                    cached = self.cond.get(url)
                if cached:
                    if cached[0].get("etag"):
                        hdrs["If-None-Match"] = cached[0]["etag"]
                    if cached[0].get("last-modified"):
                        hdrs["If-Modified-Since"] = cached[0]["last-modified"]
            elif keep:
                cached = keep.get(url)
                if cached:
                    hdrs.update({h: cached[0][k] for k, h in (("etag", "If-None-Match"),
                                                              ("last-modified", "If-Modified-Since")) if cached[0].get(k)})
            if guard:
                self._ask_guard(guard, host, u.path, shopify)
            try:
                _lane.final = ""
                try:
                    status, h, data = self._get_following(url, hdrs)
                except HttpError:
                    raise                       # refused in the queue (rest or cool-down): nothing was sent
                except BaseException:
                    self._sp_note(host, u.path, None)
                    raise
                self._sp_note(host, u.path, status, h)      # v2.28
                if status == 429 and self.is_shopify(host, u.path):
                    self._shopify_strike()      # v2.19.4: one shop's 429 slows every Shopify shop
                self.market[host] = catalogue.market(h)
                if netguard and netguard.on_response(url, status, h, data):
                    if guard:
                        guard.answered(host, status, _retry_after(h), challenge="challenge", path=u.path, shopify=shopify)
                    raise SkipHost(host)            # a CAPTCHA page: the shop is paused until you say so
            except (OSError, http.client.HTTPException, ssl.SSLError) as e:
                last = e
                if guard:
                    guard.answered(host, None, path=u.path, problem=_net_problem(e))
                with self.lock:
                    self.m["net_errors"] += 1
                if attempt + 1 < tries:
                    self._backoff(attempt, None)
                    continue
                raise
            final = urllib.parse.urlsplit(str(getattr(_lane, "final", "") or url))
            locked = 200 <= status < 300 and final.path.rstrip("/") == "/password"
            if guard:
                guard.answered(host, 401 if locked else status, _retry_after(h), path=u.path, shopify=shopify,
                               problem="password" if locked else None)
            if locked:                       # Shopify sends every address of a closed store to /password
                raise HttpError(401, "the whole store is behind a password page")
            if 200 <= status < 300:
                self._calm(host)
                if conditional:
                    self._remember(url, h, data)
                elif keep:
                    keep.put(url, h, data)
                return data
            if status == 304 and cached:
                self._calm(host)
                if keep:
                    keep.touch(url)
                with self.lock:
                    self.m["not_modified"] += 1
                    if url in self.cond:
                        self.cond.move_to_end(url)
                return cached[1]
            ra = _retry_after(h, data if status == 429 else b"")
            if status == 429:
                wait = self._cool_down(host, ra)
                raise HttpError(429, f"Too Many Requests - leaving this shop alone for {int(wait) // 60 + (wait % 60 > 0)} min", wait)
            if status == 503 and (ra or 0) > MAX_RETRY_AFTER:      # v2.35: "busy, come back in an hour" means an hour
                wait = self._cool_down(host, ra)
                raise HttpError(503, f"Service Unavailable - the shop asked for {int(wait) // 60 + (wait % 60 > 0)} min", wait)
            err = HttpError(status, http.client.responses.get(status, ""), ra)
            if status in RETRY_STATUSES and attempt + 1 < tries and (ra is None or ra <= MAX_RETRY_AFTER):
                last = err
                self._backoff(attempt, ra)
                continue
            if status in (401, 403, 451) or (status == 429 and (ra or 0) > MAX_RETRY_AFTER):
                with self.lock:
                    self.refused[rkey] = (time.time() + REFUSED_TTL, err)
            raise err
        raise last  # pragma: no cover

    def _ask_guard(self, guard, host, path, shopify):
        """v2.35: may this shop be asked now? Raises what fetch() callers already understand: a 429 while it's resting,
        SkipHost when it's suspended or has had its share for today."""
        no = guard.take(host, path, shopify, "low" if can_wait() else "lists" if in_background() else "front")
        if no:
            self._guard_says(host, *no)

    def _guard_says(self, host, why, left):
        with self.lock:
            self.m["guard_" + why] += 1
        if why in ("suspended", "denied", "day_budget"):
            words = {"suspended": "suspended: it has refused access; a person has to lift it (python retailer_guard.py)",
                     "denied": "that part of the shop refused access; not asked again for an hour",
                     "day_budget": "has had its requests for today"}[why]
            _say_once((host, why), f"   ~ {host}: {words}")
            raise SkipHost(host)
        words = {"platform_rest": "Shopify is resting after several shops refused at once",
                 "platform_budget": "Shopify's 5-minute allowance is used"}.get(why, "shop asked us to slow down")
        err = HttpError(429, f"Too Many Requests - {words}, trying again in {int(left) // 60 + 1} min", left)
        err.own = why.startswith("platform")
        if err.own and can_wait():
            self.no_room.add(host)          # v2.35.1: the Pokémon round comes back for it next check
        raise err

    def _cooling(self, host):
        """Raise if this shop said 429 a moment ago and is being left alone."""
        with self.lock:
            cool = self.cool.get(host)
            left = cool[0] - time.time() if cool else 0
            if left > 0:
                self.m["cooling_skips"] += 1
        if left > 0:
            raise HttpError(429, f"Too Many Requests - shop asked us to slow down, trying again in "
                                 f"{int(left) // 60 + 1} min", left)

    def _cool_down(self, host, retry_after):
        """The shop said 429: stop asking it anything (every page) until it's had a rest.
        Honours Retry-After; otherwise 2, 4, 8 ... up to 30 minutes for repeat 429s. v2.35: the 30 minutes caps our own
        guess only. Before, a shop asking for two hours was asked again after 30 minutes."""
        with self.lock:
            until, strikes = self.cool.get(host, [0, 0])
            wait = retailer_guard.rest_for(retry_after, strikes, COOL_MIN, COOL_MAX, rng=lambda: 0.0)
            if host in self.long_refused:           # v2.30: it has said no for hours; ask much less often
                wait = max(wait, self.long_wait)
            self.cool[host] = [max(until, time.time() + wait), strikes + 1]
            self.m["rate_limited"] += 1
        return wait

    def _calm(self, host):
        """A good answer: the shop is happy again, so the next 429 starts back at 2 minutes."""
        with self.lock:
            c = self.cool.get(host)
            if c and c[0] <= time.time():
                del self.cool[host]

    def cooling(self):
        """{host: seconds left} for shops currently being left alone after a 429."""
        now = time.time()
        with self.lock:
            return {h: c[0] - now for h, c in self.cool.items() if c[0] > now}

    # ------------------------------------------------------------ v2.19.4: one pace for all Shopify shops
    def is_shopify(self, host, path=""):
        return host in self.shopify_hosts or bool(SHOPIFY_PATH_RE.search(path or ""))

    def _learn_platform(self, host, headers):
        """A shop that answers with Shopify's headers is Shopify, whatever address was asked."""
        if not host or host in self.shopify_hosts or not headers:
            return
        h = headers
        if (any(k in h for k in SHOPIFY_HEADERS) or any(k.startswith("x-shopify-") for k in h)
                or "shopify" in str(h.get("powered-by", "")).lower()):
            with self.lock:
                self.shopify_hosts.add(host)

    def _sp_recover(self, now):
        if self.sp_slow > 1 and now - self.sp_strike >= SHOPIFY_RECOVER and now - self.sp_step >= SHOPIFY_RECOVER:
            self.sp_slow = max(1, self.sp_slow // 2)
            self.sp_step = now

    def _shopify_strike(self):
        """A Shopify shop said 429: slow every Shopify shop down, and hold the background lane."""
        now = time.time()
        with self.lock:
            if now - self.sp_strike < SHOPIFY_STRIKE_GAP:
                return False                # same burst
            self.sp_strike = self.sp_step = now
            self.sp_slow = min(SHOPIFY_SLOW_MAX, self.sp_slow * 2)
            self.sp_hold = now + SHOPIFY_BG_HOLD
            self.sm["slowed"] += 1
        return True

    # ------------------------------------------------------------ v2.28: resting every Shopify shop at once
    def _resting(self, host, path, claim=False):
        """Raise while Shopify shops are being rested. Straight after a rest only one test request goes out
        at a time (claim=True takes that turn); the rest wait until it has been answered."""
        if not (self.sp_on and self.sp_rest_on) or not self.is_shopify(host, path):
            return
        with self.lock:
            now = time.time()
            left = self.sp_rest_until - now
            if left > 0:
                self.sm["rested"] += 1
                msg = (f"Too Many Requests - Shopify is refusing this connection at every shop, so all Shopify "
                       f"shops are being rested for another {int(left) // 60 + 1} min")
            elif self.sp_probing and self.sp_probe_at and now - self.sp_probe_at < SHOPIFY_PROBE_WAIT:
                self.sm["rested"] += 1
                left, msg = 60, "Too Many Requests - rest over, waiting for one test request to be answered first"
            else:
                if self.sp_probing and claim:
                    self.sp_probe_at = now
                return
        raise HttpError(429, msg, left)

    def _sp_note(self, host, path, status, headers=None):
        """Every answer from a Shopify shop: decides when to rest them all, and when the rest is over."""
        if not (self.sp_on and self.sp_rest_on) or not self.is_shopify(host, path):
            return
        now = time.time()
        with self.lock:
            probing, self.sp_probe_at = self.sp_probing, 0.0
            if status is None or self.sp_rest_until > now:  # no answer, or a late answer to something sent
                return                                      # before the rest began: says nothing either way
            if status == 429:
                h = headers or {}
                self.sp_why = {k: str(h[k])[:60] for k in ("server", "retry-after", "cf-mitigated") if h.get(k)}
                self.sp_bad[host] = now
                self.sp_good.pop(host, None)
                bad = [x for x, t in self.sp_bad.items() if now - t <= SHOPIFY_REST_WINDOW]
                good = [x for x, t in self.sp_good.items() if now - t <= SHOPIFY_REST_WINDOW]
                if probing or (len(bad) >= SHOPIFY_REST_HOSTS and 3 * len(good) < len(bad)):
                    if self.sp_rest_n and now - self.sp_rest_until > SHOPIFY_REST_FORGET:
                        self.sp_rest_n = 0
                    if not self.sp_rest_n:
                        self.sp_rest_since = now
                    wait = min(SHOPIFY_REST_MAX, max(SHOPIFY_REST_MIN * 2 ** self.sp_rest_n,
                                                     float(_retry_after(h) or 0)))
                    self.sp_rest_until, self.sp_rest_n = now + wait, self.sp_rest_n + 1
                    self.sp_probing = True                  # when it ends, one test request goes first
                    self.sp_bad.clear()
                    self.sp_good.clear()
                    if self.sp_rest_n == 1:
                        self.sp_events.append(("rest", wait))
            elif 200 <= status < 400:
                self.sp_good[host] = now
                self.sp_bad.pop(host, None)
                if probing:                                 # the test request was answered: start again, gently
                    self.sp_probing = False
                    self.sp_slow, self.sp_step = SHOPIFY_SLOW_MAX, now
                    self.cool = {h_: c for h_, c in self.cool.items() if h_ not in self.shopify_hosts}
                    self.sp_events.append(("back", now - self.sp_rest_since))

    def rest_state(self):
        """What to remember across a restart (status.json "shopify_rest"), or None when there's nothing."""
        with self.lock:
            if not self.sp_rest_n and not self.sp_probing:
                return None
            return {"until": round(self.sp_rest_until), "n": self.sp_rest_n, "since": round(self.sp_rest_since),
                    "probing": self.sp_probing, "why": dict(self.sp_why)}

    def load_rest(self, saved):
        """Pick a rest back up after a restart, unless this process already knows better."""
        if not isinstance(saved, dict):
            return
        with self.lock:
            if self.sp_rest_n or self.sp_probing or self.sp_rest_until:
                return
            self.sp_rest_until = float(_num(saved.get("until")) or 0)
            self.sp_rest_n = int(_num(saved.get("n")) or 0)
            self.sp_rest_since = float(_num(saved.get("since")) or 0)
            self.sp_probing = bool(saved.get("probing"))

    def _group_gate(self, host, path):
        """Wait for this request's turn in the shared Shopify pace (before the shop's own slot)."""
        if not self.sp_on or not self.is_shopify(host, path):
            return
        if in_background():
            self._bg_gate()
        else:
            self._front_gate()
        # v2.28: requests queue here for minutes. If the shop (or Shopify as a whole) said 429 while this one
        # waited, don't send it: before this, ~5 queued requests per shop still went out after its 429.
        # v2.35: the same for what the guard has learned meanwhile (its allowance was already taken before the queue).
        self._cooling(host)
        self._resting(host, path, claim=True)
        no = self.guard.blocked(host, path, True) if self.guard else None
        if no and no[0] not in ("platform_budget", "day_budget"):
            self._guard_says(host, *no)

    def _front_gate(self):
        with self.lock:
            now = time.time()
            self._sp_recover(now)
            at = max(now, self.sp_next)
            self.sp_next = at + self.sp_slow / max(0.1, self.sp_rate)
            self.sm["front"] += 1
            self.sm["waited"] += at - now
            self.sp_front_waiting += 1
        try:
            if at > now:
                time.sleep(at - now)
        finally:
            with self.lock:
                self.sp_front_waiting -= 1

    def _bg_gate(self):
        t0 = time.time()
        while True:
            with self.lock:
                now = time.time()
                if self.sp_hold > now:
                    self.sm["held"] += 1
                    raise HttpError(429, f"Too Many Requests - singles wait: Shopify asked the bot to slow down, "
                                         f"trying again in {int(self.sp_hold - now) // 60 + 1} min", self.sp_hold - now)
                self._sp_recover(now)
                overdue = now - t0 >= BG_MAX_WAIT
                ready = max(self.sp_next, self.sp_bg_next)
                if (overdue or self.sp_front_waiting == 0) and now >= ready:
                    self.sp_next = now + self.sp_slow / max(0.1, self.sp_rate)
                    self.sp_bg_next = now + self.sp_slow / max(0.1, self.sp_bg_rate)
                    self.sm["background"] += 1
                    self.sm["waited"] += now - t0
                    return
                nap = min(0.25, max(0.01, ready - now))
            time.sleep(nap)

    def shopify_metrics(self):
        with self.lock:
            m = self.sm
            return {"on": self.sp_on, "front": m["front"], "background": m["background"],
                    "waited_s": round(m["waited"], 1), "held": m["held"], "slowed": m["slowed"],
                    "rested": m["rested"], "rest_left": max(0, round(self.sp_rest_until - time.time())),
                    "pace": round(self.sp_rate / self.sp_slow, 2)}

    def _pace(self, host):
        """Space requests to one shop at least HOST_GAP seconds apart (call while holding its slot)."""
        with self.lock:
            now = time.time()
            at = max(now, self.next_at.get(host, 0))
            self.next_at[host] = at + (max(HOST_GAP, self.sp_host_gap) if self.sp_on and host in self.shopify_hosts else HOST_GAP)
        if at > now:
            time.sleep(at - now)

    def _get_following(self, url, hdrs):
        for _ in range(6):                       # urllib followed redirects; so do we (up to 5)
            status, h, data = self._exchange("GET", url, headers=hdrs)
            loc = h.get("location")
            if status in (301, 302, 303, 307, 308) and loc:
                url = _lane.final = urllib.parse.urljoin(url, loc)
                hdrs = {k: v for k, v in hdrs.items() if not k.startswith("If-")}
                continue
            return status, h, data
        return status, h, data

    def _backoff(self, attempt, retry_after):
        with self.lock:
            self.m["retries"] += 1
        # exponential backoff with full jitter (AWS Builders' Library), or exactly what the server asked
        time.sleep(retry_after if retry_after is not None else random.uniform(0.25, 0.6 * (2 ** attempt)))

    def _remember(self, url, h, data):
        v = {k: h[k] for k in ("etag", "last-modified") if h.get(k)}
        if not v:
            return
        with self.lock:
            old = self.cond.pop(url, None)
            if old:
                self.cond_bytes -= len(old[1])
            self.cond[url] = (v, data)
            self.cond_bytes += len(data)
            while self.cond_bytes > COND_CACHE_BYTES and self.cond:
                _, (_, d) = self.cond.popitem(last=False)
                self.cond_bytes -= len(d)

    def post(self, url, data, headers=None):
        """One POST, no automatic retry (callers decide what's safe to resend)."""
        return self._exchange("POST", url, body=data, headers=headers)

    # ------------------------------------------------------------ robots.txt
    def allowed(self, url):
        u = urllib.parse.urlsplit(url)
        if u.path == "/robots.txt":
            return True
        host = (u.hostname or "").lower()
        if self.sp_on and host not in self.shopify_hosts and self.is_shopify(host, u.path):
            # v2.35: its robots.txt comes first and has no Shopify address, so after a day off ~33 of them went out in
            # the same second with no pacing at all (28 Nov, 8 Dec and 2 Jan: 32-33 shops refused within 4 seconds).
            with self.lock:
                self.shopify_hosts.add(host)
        e = self._robots_entry((u.scheme or "https").lower(), host, u.port)
        return robots_allows(e.get("rules") or [], (u.path or "/") + (("?" + u.query) if u.query else ""))

    def _robots_entry(self, scheme, host, port):
        now = time.time()
        with self.lock:
            old = self.robots.get(host)
        if old and now - old.get("t", 0) < ROBOTS_TTL:
            return old
        url = f"{scheme}://{host}{':' + str(port) if port else ''}/robots.txt"
        try:
            text = self.fetch(url, tries=1, conditional=False, robots=False).decode("utf-8", "replace")
            e = {"t": now, "rules": parse_robots(text)}
        except HttpError as err:
            if err.status == 429:
                raise                            # v2.35: "slow down" is not "no rules": it used to open the whole shop for a day
            if 400 <= err.status < 500:
                e = {"t": now, "rules": []}      # no robots.txt: everything is allowed (RFC 9309 2.3.1.3)
            else:
                e = self._robots_unreachable(old, now)
        except SkipHost:
            raise
        except Exception:  # noqa: BLE001
            e = self._robots_unreachable(old, now)
        with self.lock:
            self.robots[host] = e
        return e

    @staticmethod
    def _robots_unreachable(old, now):
        if old and not old.get("unreachable"):   # keep using the last good copy for now
            return dict(old, t=now - ROBOTS_TTL + 3600)
        # never read it: RFC 9309 says assume "disallow all"; look again in 10 minutes
        return {"t": now - ROBOTS_TTL + 600, "rules": [[0, "/"]], "unreachable": True}


def _net_problem(e):
    """"dns", "tls", "timeout" or "connect" for an error that stopped a request getting an answer."""
    import socket
    if isinstance(e, socket.gaierror):
        return "dns"
    if isinstance(e, ssl.SSLError):
        return "tls"
    return "timeout" if isinstance(e, TimeoutError) else "connect"


HTTP = _Http()
_pool_lock = threading.Lock()
_POOLS = {}
_run_t0 = [time.perf_counter()]
_seen_errors = set()
DRY_RUN = [False]


def _pool(name, n):
    with _pool_lock:
        p = _POOLS.get(name)
        if p is None:
            p = _POOLS[name] = ThreadPoolExecutor(max_workers=n, thread_name_prefix=f"restock-{name}")
        return p


def pmap(fn, items, leaf=True):
    """fn over items in parallel, results in order. Leaf work (single requests) uses its own pool so a
    shop-level job can fan out without ever waiting on its own pool."""
    items = list(items)
    if len(items) <= 1:
        return [fn(x) for x in items]
    if can_wait():                      # v2.35: ...and work that can wait stays marked as such
        inner = fn
        fn = lambda x: _low(inner, x)  # noqa: E731
    if in_background():                 # v2.19.4: background work has its own threads and keeps its lane
        pool = _pool("bg-leaf" if leaf else "bg-jobs", 8 if leaf else 6)
        return list(pool.map(lambda x: _in_lane(True, fn, x), items))
    return list(_pool("leaf" if leaf else "jobs", LEAF_WORKERS if leaf else JOB_WORKERS).map(
        lambda x: _in_lane(False, fn, x), items))


def begin_check(cfg, status=None, drop=None, skip_down=True):
    """Reset the per-check counters and apply settings (user agent, robots, shops in their quiet period)."""
    with _host_lock:
        _host_results.clear()
        _host_refused.clear()
    with _hook_lock:
        _hook_results.clear()
    _seen_errors.clear()
    HTTP.reset_metrics()
    SEALED_OPTS.update(new=bool((cfg or {}).get("new_sealed", True)),
                       packs=bool((cfg or {}).get("new_sealed_packs", False)),
                       jp=bool((cfg or {}).get("japanese_alerts", True)))
    HTTP.user_agent = (cfg or {}).get("user_agent") or UA
    HTTP.classic = bool((cfg or {}).get("classic_requests", True))
    HTTP.reuse = bool((cfg or {}).get("reuse_connections", False))     # v2.29
    HTTP.ua_by_host = {**UA_BY_HOST, **{str(k).lower(): v for k, v in
                                        ((cfg or {}).get("user_agent_by_shop") or {}).items() if v}}
    HTTP.robots_on = bool((cfg or {}).get("respect_robots", True))
    sp = (cfg or {}).get("shopify_pace", True)
    HTTP.sp_on = sp is not False
    sp = sp if isinstance(sp, dict) else {}
    HTTP.sp_rate = max(0.5, float(_num(sp.get("per_second")) or SHOPIFY_PER_SEC))
    HTTP.sp_bg_rate = max(0.25, float(_num(sp.get("background_per_second")) or SHOPIFY_BG_PER_SEC))
    # v2.28: the cloud copy is refused for its address (GitHub's), which no rest changes, and the few Shopify
    # shops that do answer it are worth keeping, so the rest is for the PC copy unless asked for.
    # v2.35: the guard's own rest (retailer_guard.py) replaces it, unless "rest": true asks for both.
    HTTP.sp_rest_on = bool(sp.get("rest", not os.environ.get("GITHUB_ACTIONS") and not HTTP.guard))
    HTTP.signatures = {str(k).lower(): v for k, v in ((cfg or {}).get("crawler_signatures") or {}).items() if isinstance(v, dict)}
    if HTTP.guard:                      # v2.35: what every copy and every earlier run knows about the shops
        HTTP.guard.window_max = int(_num(sp.get("per_5_minutes")) or retailer_guard.WINDOW_MAX) * (SHOPIFY_WINDOW_DROP if drop else 1)
        HTTP.guard.day_max = int(_num((cfg or {}).get("requests_per_shop_per_day")) or retailer_guard.DAY_MAX)
        HTTP.guard.sync(cfg)
        now = time.time()
        with HTTP.lock:
            for h, e in HTTP.guard.state()["hosts"].items():
                if e.get("platform") == "shopify":
                    HTTP.shopify_hosts.add(h)
                if float(e.get("cooldown") or 0) > max(now, HTTP.cool.get(h, [0, 0])[0]):
                    HTTP.cool[h] = [float(e["cooldown"]), int(e.get("strikes") or 1)]
    status = load_status() if status is None else status
    HTTP.load_rest(status.get("shopify_rest"))
    for host, e in (status.get("robots") or {}).items():
        if isinstance(e, dict) and e.get("t", 0) > HTTP.robots.get(host, {}).get("t", 0):
            HTTP.robots[host] = e
    now = time.time()
    apply_long_refused(cfg, status, now)                # v2.30
    retry = status.get("shop_retry") or {}
    HTTP.skip_hosts = set() if (drop or not skip_down) else {h for h, t in retry.items() if float(t) > now}
    hints = status.get("page_hints")
    if isinstance(hints, dict):
        PAGE_HINTS.update(hints)
    if netguard:                        # v2.15: security, off unless switched on. v2.16: CAPTCHA detection runs regardless
        netguard.apply(_me(), cfg or {})
        if not DRY_RUN[0]:
            waiting = [r["name"] for r in netguard.watch_list(_me(), cfg or {})]
            if waiting:
                print(f"   ~ paused, asked for human verification: {', '.join(waiting[:25])}"
                      f"{' ...' if len(waiting) > 25 else ''}  (/captcha in Discord)")
    _run_t0[0] = time.perf_counter()
    return status


def attach_guard(cfg=None):
    """v2.35: switch on the shared memory of how shops have answered (retailer_guard.py) and the disk copies of big
    lists. Called when the bot or the commands bot starts; tests and one-off scripts run without it."""
    if (cfg or {}).get("retailer_guard", True) is False or DRY_RUN[0]:
        HTTP.guard = HTTP.pages = None
        return None
    HTTP.guard = retailer_guard.Guard(os.path.join(HERE, retailer_guard.STATE_NAME))
    HTTP.pages = catalogue.PageCache(os.path.join(HERE, "catalogue_cache"))
    return HTTP.guard


def run_metrics():
    m = HTTP.m
    hosts = {}
    with HTTP.lock:
        for h, v in HTTP.lat.items():
            v = sorted(v)
            hosts[h] = {"n": len(v), "p50_ms": round(v[len(v) // 2]), "max_ms": round(v[-1])}
    return {"secs": round(time.perf_counter() - _run_t0[0], 2), "requests": m["requests"], "shared": m["shared"],
            "new_connections": m["connections"], "reused": m["reused"], "kb_wire": round(m["bytes_wire"] / 1024),
            "kb": round(m["bytes"] / 1024), "not_modified": m["not_modified"], "retries": m["retries"],
            "skipped_hosts": sorted(HTTP.skip_hosts), "hosts": hosts, "shopify": HTTP.shopify_metrics()}


# ---------------------------------------------------------------- helpers
# v2.4.1: the bot's memory files keep a copy of their last good version (<name>.bak). If one is ever
# damaged (a crash mid-copy, a disk hiccup, a bad hand edit), the bot loads the .bak instead of starting
# that file over - which for price_history.json would have lost every "lowest seen" price for good.
# A file you delete on purpose (to reset it) is NOT brought back from its .bak.
BACKUP_FILES = {"seen.json", "known_products.json", "status.json", "price_history.json", "singles_prices.json",
                "recap.json", "misses.json"}
RESTORED = []           # files restored from their .bak this run, for a status post: [(name, saved at)]


def _parse_json_file(path):
    with open(path, encoding="utf-8-sig") as f:
        return json.load(f)


def read_json(path, default=None):
    """A JSON file, or `default` if it's missing or unreadable (a Notepad BOM is fine). A damaged memory
    file is swapped for its last good copy (.bak); the damaged one is kept as <name>.damaged."""
    try:
        return _parse_json_file(path)
    except FileNotFoundError:
        return default
    except (ValueError, OSError) as e:
        name = os.path.basename(path)
        bak = path + ".bak"
        if name in BACKUP_FILES and os.path.exists(bak):
            try:
                data = _parse_json_file(bak)
                saved = datetime.fromtimestamp(os.path.getmtime(bak))
                if not DRY_RUN[0]:
                    try:
                        os.replace(path, path + ".damaged")
                        with open(bak, "rb") as src:
                            atomic_write_bytes(path, src.read())
                    except OSError:
                        pass
                print(f"   ! {name} was damaged ({e}); loaded its last good copy from {saved:%d %b %I:%M %p}")
                if all(n != name for n, _ in RESTORED):
                    RESTORED.append((name, saved))
                return data
            except (ValueError, OSError):
                pass
        print(f"   ! {name} couldn't be read ({e}); starting it fresh")
        return default


def atomic_write_json(path, obj, indent=1, sort_keys=False, ensure_ascii=True):
    """Write JSON so a crash or a reader never sees half a file: temp file, flush, then rename over."""
    atomic_write_text(path, json.dumps(obj, indent=indent, sort_keys=sort_keys, ensure_ascii=ensure_ascii))


def _keep_backup(path):
    """Before a memory file is replaced: copy the current version to <name>.bak, but only if it reads as
    good JSON, so a damaged file never overwrites the last good copy."""
    if os.path.basename(path) not in BACKUP_FILES:
        return
    try:
        with open(path, "rb") as f:
            raw = f.read()
        json.loads(raw.decode("utf-8-sig"))
    except (OSError, ValueError):
        return
    try:
        atomic_write_bytes(path + ".bak", raw)
    except OSError as e:
        print(f"   ! couldn't keep a backup of {os.path.basename(path)} ({e})")


def atomic_write_bytes(path, raw):
    """Bytes to a file through a temp file and a rename (used for the .bak copies)."""
    tmp = f"{path}.{os.getpid()}.{threading.get_ident()}.tmp"
    with open(tmp, "wb") as f:
        f.write(raw)
    try:
        for i in range(10):
            try:
                os.replace(tmp, path)
                return
            except PermissionError:      # Windows: another program has it open for a moment
                time.sleep(0.05 * (i + 1))
        with open(path, "wb") as f:
            f.write(raw)
    finally:
        try:
            os.remove(tmp)
        except OSError:
            pass


def atomic_write_text(path, data):
    """atomic_write_json's file writing, for text that's already laid out."""
    if DRY_RUN[0]:
        return
    _keep_backup(path)
    tmp = f"{path}.{os.getpid()}.{threading.get_ident()}.tmp"
    with open(tmp, "w", encoding="utf-8", newline="\n") as f:
        f.write(data)
        f.flush()
        try:
            os.fsync(f.fileno())
        except OSError:
            pass
    for i in range(10):
        try:
            os.replace(tmp, path)
            return
        except PermissionError:          # Windows: another program has it open for a moment
            time.sleep(0.05 * (i + 1))
    try:
        with open(path, "w", encoding="utf-8", newline="\n") as f:
            f.write(data)
    finally:
        try:
            os.remove(tmp)
        except OSError:
            pass


def append_text(path, text, max_bytes=LOG_MAX_BYTES):
    """Append to a log file, rolling it over to <name>.1 once it's past max_bytes."""
    if DRY_RUN[0]:
        return
    try:
        if os.path.getsize(path) > max_bytes:
            os.replace(path, path + ".1")
    except OSError:
        pass
    with open(path, "a", encoding="utf-8") as fh:
        fh.write(text)


_REDACT = [(re.compile(r"(discord(?:app)?\.com/api/webhooks/\d+/)[\w-]+"), r"\1***"),
           (re.compile(r"\b[MN][\w-]{23,25}\.[\w-]{6}\.[\w-]{27,40}\b"), "***bot-token***")]


def redact(text):
    """Hide webhook tokens and bot tokens before anything is printed or posted."""
    text = str(text)
    for rx, rep in _REDACT:
        text = rx.sub(rep, text)
    return text


def _num(x):
    if isinstance(x, bool):
        return None
    if isinstance(x, (int, float)):
        return float(x)
    try:
        return float(str(x).strip().replace("$", "").replace(",", ""))
    except (TypeError, ValueError):
        return None


KNOWN_SETTINGS = {"_help", "drop_rehearsal", "flip", "neto_shops", "restock_alerts", "alerts", "sealed", "singles", "sealed_watch", "releases", "drop_windows", "new_listings",
                  "extra_shops", "value_picks", "value_picks_per_check", "repo_raw_url", "ledger_url", "singles_every_minutes",
                  "down_retry_minutes", "respect_robots", "user_agent", "auto_drop_windows", "history",
                  "classic_requests", "reuse_connections", "user_agent_by_shop", "pokemon", "price_drops",
                  "new_sealed", "new_sealed_packs", "sweep", "sweep_every_minutes", "sweep_queries", "sweep_per_run",
                  "fast_lane", "tcgplayer", "instore", "pause_shops", "auto_buy", "deal_finder", "chain_shops", "security", "scorecard",
                  "shopify_pace", "refused_retry_minutes", "inbox_watch", "refused_quiet_days", "app_feed",
                  "retailer_guard", "retailer_sync", "requests_per_shop_per_day", "crawler_signatures", "shop_upload",
                  "shop_upload_without_permission", "app_feed_token", "app_anon_key", "app_url"}
DISCORD_HOOK_RE = re.compile(r"https://(?:\w+\.)?discord(?:app)?\.com/api/webhooks/\d+/")
CONFIG_WARNINGS = []


def collection_extras_ok(shop, w):
    """Optional settings on a "shopify_collections" entry, tidied in place:
      "must_include": "one piece"  (or a list) - only titles with one of these count. For a collection
                                     that mixes games; a broken value skips the shop rather than let its
                                     Yu-Gi-Oh and Pokémon boxes alert as One Piece
      "max_pages": 2               - read at most this many pages of 250 (1-8, default 4)
      "gzip": true                 - ask for compressed pages (big collections)
    False if the shop should be skipped (with a warning in w)."""
    name = shop.get("name")
    mi = shop.get("must_include")
    if mi is not None:
        mi = [mi] if isinstance(mi, str) else mi
        if not isinstance(mi, list) or not mi or not all(isinstance(x, str) and x.strip() for x in mi):
            w.append(f'sealed shop "{name}": "must_include" should be a word or a list of words; shop skipped')
            return False
        shop["must_include"] = [x.strip() for x in mi]
    if "max_pages" in shop:
        n = _num(shop.get("max_pages"))
        if n is None or n < 1:
            w.append(f'sealed shop "{name}": "max_pages" should be a number from 1 to 8; using {MAX_PAGES}')
            shop.pop("max_pages")
        else:
            shop["max_pages"] = int(min(8, n))
    return True


def check_config(cfg):
    """Fix what can be fixed (numbers typed as text) and switch off what can't, with a warning each,
    so one bad value never stops the whole bot. Returns the warnings."""
    w = []
    for k in list(cfg):
        if k not in KNOWN_SETTINGS and not k.startswith("_"):
            import difflib                 # only needed when there's a typo to explain
            close = difflib.get_close_matches(k, KNOWN_SETTINGS, 1)
            w.append(f'unknown setting "{k}"' + (f' (did you mean "{close[0]}"?)' if close else ""))
    sealed = cfg.get("sealed")
    if not isinstance(sealed, dict):
        w.append('"sealed" section is missing, so booster boxes aren\'t checked')
        sealed = cfg["sealed"] = {"max_price": 0}
    mp = _num(sealed.get("max_price"))
    if mp is None:
        w.append(f'sealed "max_price" should be a number (it\'s {sealed.get("max_price")!r}); box price alerts are off')
        mp = 0.0
    sealed["max_price"] = mp
    for key, need in (("shopify_collections", "url"), ("shopify_products", "url"), ("woocommerce", "url"),
                      ("shopify_search", "base")):
        keep = []
        for shop in sealed.get(key) or []:
            if isinstance(shop, dict) and shop.get("name") and str(shop.get(need, "")).startswith("https://"):
                if key != "shopify_collections" or collection_extras_ok(shop, w):
                    keep.append(shop)
            else:
                w.append(f'sealed "{key}" entry {shop!r} needs a "name" and an https:// "{need}"; skipped')
        if key in sealed:
            sealed[key] = keep
    singles = cfg.get("singles")
    if not isinstance(singles, dict):
        singles = cfg["singles"] = {"shops": {}, "cards": []}
    shops = singles.get("shops") or {}
    singles["shops"] = {n: u.rstrip("/") for n, u in shops.items() if isinstance(u, str) and u.startswith("https://")}
    for n in set(shops) - set(singles["shops"]):
        w.append(f'singles shop "{n}" needs an https:// address; skipped')
    cards = singles.get("cards") or []
    for c in cards:
        if not isinstance(c, dict):
            continue
        label = f"{c.get('name', '?')} {c.get('num', '')}".strip()
        mx, qty = _num(c.get("max")), _num(c.get("qty", 1))
        if not c.get("num") or mx is None:
            if c.get("enabled", True):
                w.append(f'card "{label}" needs a "num" and a number for "max"; switched off')
            c["enabled"] = False
            c["max"] = mx or 0.0
        else:
            c["max"] = mx
        c["qty"] = max(1, int(qty or 1))
        c.setdefault("name", c.get("num", ""))
    singles["cards"] = [c for c in cards if isinstance(c, dict)]
    watch = cfg.get("sealed_watch")
    if watch is not None:
        good = []
        for x in watch if isinstance(watch, list) else []:
            if isinstance(x, dict) and x.get("match") and _num(x.get("max")) is not None:
                x["max"] = _num(x["max"])
                x["match"] = [x["match"]] if isinstance(x["match"], str) else list(x["match"])
                x.setdefault("name", x["match"][0])
                good.append(x)
            else:
                w.append(f"sealed_watch entry {x!r} needs \"match\" and a number for \"max\"; skipped")
        cfg["sealed_watch"] = good
    sq = cfg.get("sweep_queries")
    if sq is not None and not (isinstance(sq, list) and all(isinstance(x, str) for x in sq)):
        w.append('"sweep_queries" should be a list of searches, e.g. ["PEB-01", "ST-39"]; ignored')
        cfg["sweep_queries"] = []
    if "sweep_every_minutes" in cfg and _num(cfg.get("sweep_every_minutes")) is None:
        w.append(f'"sweep_every_minutes" should be a number; using {SWEEP_EVERY_DEFAULT}')
        cfg.pop("sweep_every_minutes")
    alerts = cfg.get("alerts") or {}
    for k, v in alerts.items():
        if k.startswith("discord_webhook") and v and not DISCORD_HOOK_RE.match(str(v)):
            w.append(f'alerts "{k}" doesn\'t look like a Discord webhook address')
    ph = alerts.get("pokemon_webhooks")
    if isinstance(ph, str) and ph.strip():
        try:
            ph = alerts["pokemon_webhooks"] = json.loads(ph)       # the cloud copy gets it as one line of JSON
        except ValueError:
            w.append('alerts "pokemon_webhooks" (POKEMON_WEBHOOKS) isn\'t valid JSON, so Pokémon alerts are off')
            ph = alerts["pokemon_webhooks"] = {}
    if ph is not None and not isinstance(ph, dict):
        w.append('alerts "pokemon_webhooks" should be {"<channel>": "<webhook link>", ...}; Pokémon alerts are off')
        alerts["pokemon_webhooks"] = {}
    elif isinstance(ph, dict):
        for k, v in list(ph.items()):
            if not DISCORD_HOOK_RE.match(str(v or "")):
                w.append(f'alerts "pokemon_webhooks" → "{k}" doesn\'t look like a Discord webhook address; skipped')
                ph.pop(k)
    qh = alerts.get("quiet_hours")
    if qh and not re.fullmatch(r"\s*\d{1,2}:\d{2}\s*-\s*\d{1,2}:\d{2}\s*", str(qh)):
        w.append(f'alerts "quiet_hours" should look like "23:00-07:00" (it\'s {qh!r}); ignored')
        alerts.pop("quiet_hours", None)
    for d in cfg.get("drop_windows") or []:
        if isinstance(d, dict) and str(d.get("game", ONE_PIECE)).lower() not in (ONE_PIECE, POKE, "one piece", "pokémon"):
            w.append(f'drop window "{d.get("name", "?")}": "game" should be "onepiece" or "pokemon"')
    ps = cfg.get("pause_shops")
    if ps is not None and ps is not False:
        if not isinstance(ps, dict):
            w.append('"pause_shops" should be {"<shop name>": "YYYY-MM-DD", ...} or false; ignored')
            cfg["pause_shops"] = {}
        else:
            for name, until in list(ps.items()):
                try:
                    datetime.strptime(str(until), "%Y-%m-%d")
                except ValueError:
                    w.append(f'pause_shops "{name}" should be a date like "2026-11-01" (it\'s {until!r}); not paused')
                    ps.pop(name)
    w += check_drops_config(cfg)
    if pokemon_watch:
        w += pokemon_watch.warnings(cfg)
    if onepiece_instore:
        w += onepiece_instore.warnings(cfg)
    if flip:
        w += flip.warnings(cfg)
    if neto_shops:
        w += neto_shops.warnings(cfg)
    return w


SECRETS_PROBLEM = [None]        # v2.21: what's wrong with secrets.json, in words, or None
_secrets_good = [None]          # the last secrets.json that loaded, while the bot has been running


def typo_text(path, err):
    """v2.21: 'secrets.json has a typo on line 13. Line 12 is probably missing a comma...' Never shows a secret."""
    if settings_check:
        try:
            return settings_check.explain(path, err)["text"]
        except Exception:  # noqa: BLE001
            pass
    line = getattr(err, "lineno", None)
    return f"{os.path.basename(path)} has a typo" + (f" on line {line}" if line else "") + "."


def load_secrets():
    """v2.21: secrets.json as a dict. Before this a secrets.json with a typo was ignored without a word, so
    the webhooks and bot token kept in it just stopped. Now the bot carries on with the last copy that
    loaded (kept in memory, and in secrets.json.lastgood on the PC so it survives a restart) and
    SECRETS_PROBLEM says what to fix; the main loop posts that to #bot-status and your phone."""
    good_path = SECRETS_PATH + ".lastgood"
    try:
        data = _parse_json_file(SECRETS_PATH)
        if not isinstance(data, dict):
            raise ValueError("not an object")
    except FileNotFoundError:
        SECRETS_PROBLEM[0] = None
        return {}
    except (ValueError, OSError) as e:
        text = (typo_text(SECRETS_PATH, e) if isinstance(e, (json.JSONDecodeError, OSError, UnicodeError))
                else "secrets.json should start with { and end with }.")
        fallback = _secrets_good[0]
        if fallback is None:
            try:
                fallback = _parse_json_file(good_path)
            except (ValueError, OSError):
                fallback = None
        usable = isinstance(fallback, dict)
        text += (" Until it's fixed the bot is using the last copy that worked." if usable else
                 " Until it's fixed, everything kept in it (webhooks, bot token, phone topic) is off.")
        if text != SECRETS_PROBLEM[0]:
            print(f"   !!! {text}")
        SECRETS_PROBLEM[0] = text
        return fallback if usable else {}
    SECRETS_PROBLEM[0] = None
    if data != _secrets_good[0]:
        _secrets_good[0] = data
        if not DRY_RUN[0] and not IN_ACTIONS and not IN_CONTAINER:
            try:
                with open(SECRETS_PATH, "rb") as src:
                    raw = src.read()
                try:
                    with open(good_path, "rb") as old:
                        same = old.read() == raw
                except OSError:
                    same = False
                if not same:
                    atomic_write_bytes(good_path, raw)
            except OSError:
                pass
    return data


# v2.35: shops that changed address. Good Games' singles list at tcg. has answered with no products since 10 Nov 2026, and
# shop. only sends every request on to www. (two requests for each one). config.json on the PC is never overwritten by
# an update, so the old addresses are read as the new ones here.
MOVED_SHOPS = {"tcg.goodgames.com.au": "www.goodgames.com.au", "shop.goodgames.com.au": "www.goodgames.com.au"}


def moved_url(url):
    u = urllib.parse.urlsplit(str(url or ""))
    new = MOVED_SHOPS.get((u.hostname or "").lower())
    return urllib.parse.urlunsplit((u.scheme, new, u.path, u.query, u.fragment)) if new else url


def follow_moves(cfg):
    """Old shop addresses in the settings -> where the shop is now. Product links saved for the old address are dropped
    for that shop (the new site has its own), so those cards are found by name and number again."""
    shops = (cfg.get("singles") or {}).get("shops")
    moved = set()
    if isinstance(shops, dict):
        for name, base in list(shops.items()):
            new = moved_url(base)
            if new != base:
                shops[name] = new
                moved.add(name)
    for c in (cfg.get("singles") or {}).get("cards") or []:
        if isinstance(c, dict) and isinstance(c.get("handles"), dict):
            for name in moved:
                c["handles"].pop(name, None)
    sealed = cfg.get("sealed")
    for group in ("shopify_collections", "shopify_products") if isinstance(sealed, dict) else ():
        for s in sealed.get(group) or []:
            if isinstance(s, dict) and s.get("url"):
                s["url"] = moved_url(s["url"])
    return cfg


def load_config():
    """Read config.json (+ secrets.json), then let environment variables override the alert settings."""
    with open(CONFIG_PATH, encoding="utf-8-sig") as f:
        cfg = json.load(f)
    follow_moves(cfg)
    alerts = cfg.setdefault("alerts", {})
    secrets = load_secrets()
    if isinstance(secrets, dict):           # v2.35: access signatures and the app's key live in secrets.json, never in config.json
        for k in ("crawler_signatures", "app_feed_token", "app_anon_key"):
            if secrets.get(k):
                cfg[k] = secrets[k]
    for k, v in (secrets.get("alerts", secrets) if isinstance(secrets, dict) else {}).items():
        if v and not str(k).startswith("_"):
            alerts[k] = v
    for env, k in ENV_ALERTS.items():
        val = os.environ.get(env, "").strip()
        if val:
            alerts[k] = val
    CONFIG_WARNINGS[:] = check_config(cfg)
    return cfg


def fetch_json(url, tries=HTTP_TRIES):
    """GET a URL and parse JSON. Returns None on failure (and says why, once per shop per check)."""
    try:
        data = json.loads(HTTP.fetch(url, tries=tries).decode("utf-8", "replace"))
    except SkipHost:
        return None
    except RobotsDisallowed as e:
        if e.unreachable:
            _fail(url, "its robots.txt couldn't be read, so the bot is holding off")
        else:
            _say_once(("robots", short(url)), f"   ! skipped {short(url)}: the shop's robots.txt asks bots not to read it")
        return None
    except (HttpError, OSError, http.client.HTTPException, ssl.SSLError, ValueError, EOFError, zlib.error) as e:
        _fail(url, e)
        if HTTP.guard and isinstance(e, ValueError) and not isinstance(e, OSError):
            HTTP.guard.answered(urllib.parse.urlsplit(url).hostname or "", None, problem="parse")     # answered, but not with data
        return None
    _note_host(url, True)
    return data


def _say_once(key, text):
    with _host_lock:
        if key in _seen_errors:
            return
        if len(_seen_errors) > 500:      # long-running commands bot: don't grow forever
            _seen_errors.clear()
        _seen_errors.add(key)
    print(text)


def _fail(url, err):
    host = urllib.parse.urlparse(url).netloc
    if isinstance(err, HttpError) and err.status == 429:
        if err.own:
            _say_once(("own", str(err).split(" - ")[-1].split(",")[0]), f"   ~ holding back: {redact(err)}")
            return
        # Rate-limited: the shop is up, it just wants fewer requests. Say so once per check and don't
        # count it as the shop being down (no "hasn't loaded" posts, no "can't reach the shops" alarm).
        _say_once((host, 429), f"   ~ {host} asked the bot to slow down ({redact(err)})")
        with _host_lock:
            _host_refused.add(host)
        return
    _say_once((host, str(err)), f"   ! couldn't read {short(url)} ({redact(err)})")
    _note_host(url, False)


def _note_host(url, ok):
    host = urllib.parse.urlparse(url).netloc
    with _host_lock:
        _host_results.setdefault(host, [0, 0])[0 if ok else 1] += 1


def short(url):
    p = urllib.parse.urlparse(url)
    return p.netloc + p.path


def origin(url):
    p = urllib.parse.urlparse(url)
    return f"{p.scheme or 'https'}://{p.netloc}"


def money(x):
    return f"${x:,.2f}"


def price_label(f):
    """'$2.00' or, for a single in a known condition, '$2.00 (NM)'."""
    return money(f["price"]) + (f" ({f['cond']})" if f.get("cond") else "")


def norm(s):
    return " " + re.sub(r"\s+", " ", (s or "").lower()) + " "


def is_excluded(title, words):
    t = norm(title)
    return any(w.lower() in t for w in words)


def is_other_game(title):
    """v2.10.2: a product from another card game (Gundam, Yu-Gi-Oh...), even if a shop files it under One Piece."""
    t = norm(title)
    return "one piece" not in t and any(g in t for g in OTHER_GAMES)


def is_box_title(title, variants=None):
    """v2.19.3: not a single whose set name says "Booster Box" ("Franky OP18-021 [The Dominance of God Booster
    Box]"): those were kind "Booster box", so they matched the OP-18 auto-buy item."""
    t = (title or "").lower()
    return (("booster box" in t or "booster display" in t) and not is_excluded(title, BOX_EXCLUDE)
            and not is_other_game(title) and not looks_like_single(title, variants))


def is_jp_box_title(title, variants=None):
    """v2.26: a Japanese One Piece booster box: a box title that is_box_title() turned down only for its language."""
    t = (title or "").lower()
    return (("booster box" in t or "booster display" in t) and is_excluded(title, JP_WORDS)
            and not is_excluded(title, JP_BOX_SKIP) and not is_other_game(title)
            and not looks_like_single(title, variants))


def is_preorder(title, tags=""):
    """Pre-order / pre-sale wording in the title or tags (v1 matched any 'pre', e.g. 'PREmium')."""
    blob = (json.dumps(tags) if not isinstance(tags, str) else tags) + " " + (title or "")
    return bool(PREORDER_RE.search(blob))


def looks_like_single(title, variants=None):
    """v2.19.1: a single card rather than a sealed product: a card number (unless the title says it holds
    several cards, like "(P-159 Monkey D. Luffy, 8 Cards)"), a rarity/foil/graded hint, a promo, or sold by
    condition (Near Mint, Lightly Played...)."""
    title = title or ""
    if any(condition(v.get("title")) for v in variants or [] if isinstance(v, dict)):
        return True
    if SINGLE_HINT_RE.search(title):
        return True
    multi = MULTI_CARD_RE.search(title)
    return bool((SINGLE_NUM_RE.search(title) or PROMO_RE.search(title)) and not multi)


def _has_match(text, m):
    t, m = text.lower(), m.lower()
    return m in t or re.sub(r"[\s\-]", "", m) in re.sub(r"[\s\-]", "", t)


def watch_item(title, watch, variants=None):
    """The sealed_watch entry this product title matches, or None (box titles are left to the box check).
    v2.19.1: never a single, never a title with one of the entry's "not" words, and a match only inside
    brackets counts only if the rest of the title is sealed product ("Boa Hancock (Gift Collection 2023)"
    is a single whose set name is in brackets; "Double Pack Set Vol.13 (DP-13)" is sealed)."""
    if not title or is_box_title(title) or is_excluded(title, WATCH_EXCLUDE) or is_other_game(title):
        return None
    if looks_like_single(title, variants):
        return None
    outside = BRACKETS_RE.sub(" ", title)
    for w in watch:
        if any(_has_match(title, n) for n in w.get("not", []) or []):
            continue
        for m in w.get("match", []):
            if not _has_match(title, m):
                continue
            if _has_match(outside, m) or SEALED_WORD_RE.search(outside):
                return w
    return None


def is_sealed_listing(title, variants=None):
    """v2.4: an English One Piece sealed product worth a new-listing alert: not a single (card number in
    the title, or sold by condition), not an accessory, not a Japanese/Asian print, not a single pack."""
    if not title or not SEALED_OPTS.get("new", True):
        return False
    t = norm(title)
    if is_excluded(title, WATCH_EXCLUDE) or any(w in t for w in NOT_SEALED) or is_other_game(title):
        return False
    promo = PROMO_RE.search(title) and not MULTI_CARD_RE.search(title)        # v2.19.1
    if SINGLE_NUM_RE.search(title) or SINGLE_HINT_RE.search(title) or promo or not TCG_RE.search(title):
        return False                 # a single or graded card, or One Piece merch rather than the card game
    if any(condition(v.get("title")) for v in variants or [] if isinstance(v, dict)):
        return False                 # sold by condition (Near Mint, Lightly Played...): a single
    if not SEALED_OPTS.get("packs") and any(w in t for w in PACK_WORDS):
        return False
    # v2.10.4: a sealed word only inside a single's set name doesn't count ("Buggy (Premium Booster -The Best-)")
    # v2.19.2: square brackets too. Singles are often listed "Card Name [Set Name]" (GUF, 13 Nov 2026:
    # "My name is Shirahoshi!! [Extra Booster: One Piece Heroines Edition Vol. 2]" alerted at $1 because
    # "Booster" sat inside the [...]). A sealed word only in brackets still counts when the rest of the title
    # names the product line ("One Piece Card Game - [EB-05] ... Booster Box", "One Piece TCG [ST-30 Deck]").
    outside = BRACKETS_RE.sub(" ", title)
    if SEALED_WORD_RE.search(outside):
        return True
    return bool(PRODUCT_LINE_RE.search(outside) and SEALED_WORD_RE.search(title))


def classify(title, watch, max_price, variants=None):
    """What the bot does with a product title -> (kind, id prefix, group, max price, sealed_watch entry),
    or None if it isn't watched. Groups: "box" (booster boxes, alert at or under your max), "watch"
    (sealed_watch items, alert at or under their max) and "new" (v2.4: any other English sealed product,
    alerting only as a new listing and when it becomes buyable)."""
    if is_box_title(title, variants):
        return "Booster box", "box", "box", max_price, None
    w = watch_item(title, watch, variants)
    if w:
        return "Sealed", "sealed", "watch", w["max"], w
    if is_sealed_listing(title, variants):
        return "New listing", "item", "new", 0.0, None
    if SEALED_OPTS.get("jp", True) and is_jp_box_title(title, variants):
        return "New listing", "jp", "jp", 0.0, None            # v2.26: quiet group, never a buy alert
    return None


def card_num_variants(num):
    """OP13-120 -> ['op13-120', 'op13120'] (Elemental sometimes drops the dash in handles)."""
    n = num.lower()
    return [n, n.replace("-", "")]


# v2.7.1: DON!! cards have no card number. On the want list they get a made-up key instead, e.g.
# "num": "DON-GOMU-GOMU", plus "match": ["gomu", "gomu"]: a shop listing is that card when its title
# says DON and has every match word (a word can be "gomu|gum" for either spelling).
DON_SKIP = {"don", "card", "cards", "the", "a", "of", "x"}
DON_EXCLUDE = ["playmat", "sleeve", "deck box", "binder", "jumbo"]


def is_don(text):
    """'DON!!' or 'Don card', not Don Quixote Doflamingo."""
    return bool(re.search(r"\bdon(?:\s*!!|[\s-]+cards?\b)", str(text or ""), re.I))


def don_words(text):
    """'GOMU GOMU (RUBBER-RUBBER) DON!! CARD' -> ['gomu', 'gomu']: words in brackets are left out (they're
    usually a translation the shop won't use), unless that's all there is."""
    t = str(text or "").lower()
    words = [w for w in re.findall(r"[a-z0-9]+", re.sub(r"\([^)]*\)", " ", t)) if w not in DON_SKIP]
    return words or [w for w in re.findall(r"[a-z0-9]+", t) if w not in DON_SKIP]


def don_key(words):
    return "DON-" + "-".join(w.upper() for w in words)[:60] if words else ""


def card_label(card):
    """How a want-list card is named in posts: 'Sabo OP13-120', or just 'Gomu Gomu DON!!' for a DON!! card."""
    if card.get("match"):
        return str(card.get("name") or card.get("num") or "")
    return f"{card.get('name', '')} {card.get('num', '')}".strip()


def card_matches(card, text):
    """Is this listing (title, handle, or a product page as text) the want-list card?"""
    t = str(text or "").lower()
    words = card.get("match")
    if words:
        return is_don(t) and all(any(alt in t for alt in str(w).lower().split("|")) for w in words)
    return any(n in t for n in card_num_variants(card["num"]))


def shopify_cart_link(base, variant_id, qty=1):
    """Shopify cart permalink: opens checkout with this item already in the cart."""
    if not variant_id:
        return ""
    return f"{origin(base)}/cart/{variant_id}:{max(1, int(qty))}"


def woo_cart_link(url, product_id, qty=1):
    """WooCommerce: add to cart and jump to checkout."""
    if not product_id:
        return ""
    return f"{origin(url)}/checkout/?add-to-cart={product_id}&quantity={max(1, int(qty))}"


_BOXY = re.compile(r"\b(box|display)\b", re.I)
_PACKY = re.compile(r"\b(pack|packs|single)\b", re.I)


def unit_variants(variants):
    """A "Booster Box & Pack" listing sells both: only the box variants count, so a $9 pack can't
    pass as a $9 box (Pocket Games, 23 Oct 2026). Listings without such options are unchanged."""
    vs = [v for v in variants or [] if isinstance(v, dict)]
    boxy = [v for v in vs if _BOXY.search(str(v.get("title") or ""))]
    packy = [v for v in vs if _PACKY.search(str(v.get("title") or "")) and v not in boxy]
    return boxy if boxy and packy else vs


def cheapest_available(variants, cents):
    """(price in dollars, variant id) of the cheapest in-stock variant, or (None, None)."""
    avail = [v for v in unit_variants(variants) if v.get("available")]
    if not avail:
        return None, None
    v = min(avail, key=lambda v: float(v.get("price") or 0))
    price = float(v.get("price") or 0)
    return (price / 100 if cents else price), v.get("id")


# ---------------------------------------------------------------- sealed
PAGE_HINTS = {}                 # collection URL -> pages it filled last check (kept in status.json "page_hints")


def shopify_collection(url, max_pages=MAX_PAGES):
    """Every product in a Shopify collection: page 1, then page=2, 3... while pages come back full
    (v1 only ever saw the first 250). The pages a collection filled last time are asked for together,
    which saves a round trip per extra page. -> (products, {handle: page}) or (None, {}) if page 1 failed."""
    q = dict(urllib.parse.parse_qsl(urllib.parse.urlsplit(url).query))
    try:
        limit = max(1, int(q.get("limit", 30)))
    except ValueError:
        limit = 30

    def page_url(n):
        return url if n == 1 else url + ("&" if "?" in url else "?") + f"page={n}"

    try:
        hint = 1 if "page" in q else max(1, min(max_pages, int(PAGE_HINTS.get(url, 1))))
    except (TypeError, ValueError):
        hint = 1
    first_pages = pmap(lambda n: fetch_json(page_url(n)), range(1, hint + 1))
    if not isinstance(first_pages[0], dict):
        return None, {}
    products, pages, page, batch = [], {}, 0, []
    for data in first_pages:
        page += 1
        batch = (data or {}).get("products") or [] if isinstance(data, dict) else []
        new = [p for p in batch if p.get("handle") not in pages]
        for p in new:
            pages[p.get("handle")] = page
        products.extend(new)
        if len(batch) < limit or (page > 1 and not new):
            break
    while len(batch) >= limit and page < max_pages and "page" not in q:
        page += 1
        nxt = fetch_json(page_url(page))
        batch = (nxt or {}).get("products") or [] if isinstance(nxt, dict) else []
        new = [p for p in batch if p.get("handle") not in pages]
        if not new:
            break
        for p in new:
            pages[p.get("handle")] = page
        products.extend(new)
    PAGE_HINTS[url] = max(pages.values(), default=1)
    return products, pages


def shopify_boxes(shop_name, url, max_price, watch=(), must_include=None, max_pages=MAX_PAGES):
    """Returns (finds, listings). listings is None if the shop couldn't be read.
    Covers booster boxes and the other sealed products in the watch list.
    must_include: for a collection that mixes games (e.g. a shop's whole "trading-cards" section), only
    titles with one of these words count, so its Yu-Gi-Oh and Pokémon boxes don't alert as One Piece."""
    products, pages = shopify_collection(url, max_pages)
    if products is None:
        return [], None
    base = origin(url)
    need = [str(m).lower() for m in must_include or []]
    finds, listings = [], []
    for p in products:
        title = p.get("title", "")
        if need and not any(m in title.lower() for m in need):
            continue
        variants = p.get("variants", [])
        c = classify(title, watch, max_price, variants)
        if not c:
            continue
        kind, prefix, group, limit, w = c
        handle = p.get("handle")
        page = f"{base}/products/{handle}"
        is_pre = is_preorder(title, p.get("tags", ""))
        price, vid = cheapest_available(variants, cents=False)
        all_prices = [float(v["price"]) for v in unit_variants(variants) if v.get("price")]
        note = ", ".join(x for x in ((w["name"] if w else ""), ("pre-order" if is_pre else "")) if x)
        listings.append({
            "id": f"list|{shop_name}|{handle}", "box_id": f"{prefix}|{shop_name}|{handle}", "group": group,
            "kind": "New listing", "name": title, "shop": shop_name,
            "price": price if price is not None else (min(all_prices) if all_prices else 0.0),
            "available": price is not None, "url": page,
            "cart": shopify_cart_link(base, vid) if vid else "",
            "note": note, "max": limit, "page": pages.get(handle, 1),
        })
        if group in ("new", "jp") or price is None or price > limit:
            continue
        finds.append({
            "id": f"{prefix}|{shop_name}|{handle}", "kind": kind, "name": title, "shop": shop_name,
            "price": price, "url": page, "cart": shopify_cart_link(base, vid), "note": note,
        })
    return finds, listings


def _suggest_url(base, q):
    return (f"{base}/search/suggest.json?q={urllib.parse.quote(q)}"
            f"&resources[type]=product&resources[limit]=10")


def shopify_search_boxes(shop_name, base, max_price, watch=(), queries=None, page_no=1):
    """For shops without a One Piece section: read their search results instead (v2.4: also the
    release-code sweep, with its own queries and page_no=SWEEP_PAGE).
    Returns (finds, listings) like shopify_boxes; listings is None if every search failed."""
    base = base.rstrip("/")
    results = pmap(lambda q: fetch_json(_suggest_url(base, q)), list(queries or SEARCH_QUERIES))   # all at once
    products, any_ok = {}, False
    for data in results:
        if data is None:
            continue
        any_ok = True
        for p in data.get("resources", {}).get("results", {}).get("products", []):
            products.setdefault(p.get("handle"), p)
    if not any_ok:
        return [], None
    rows = []
    for handle, p in products.items():
        title = p.get("title", "")
        if not handle or "one piece" not in title.lower():
            continue
        c = classify(title, watch, max_price)
        if not c:
            continue
        price = float(_num(p.get("price") or p.get("price_min")) or 0)
        rows.append((handle, p, c, price, bool(p.get("available"))))
    # only look up cart IDs for what's worth alerting, all at once
    want = [r[0] for r in rows if r[4] and r[2][2] not in ("new", "jp") and 0 < r[3] <= r[2][3]]
    carts = dict(zip(want, pmap(lambda h: product_js(base, h) or {}, want)))
    finds, listings = [], []
    for handle, p, (kind, prefix, group, limit, w), price, available in rows:
        title = p.get("title", "")
        page = f"{base}/products/{handle}"
        note = ", ".join(x for x in ((w["name"] if w else ""), ("pre-order" if is_preorder(title, p.get("tags", "")) else "")) if x)
        cart = ""
        if handle in carts:
            _, vid = cheapest_available(carts[handle].get("variants"), cents=True)
            cart = shopify_cart_link(base, vid)
        listings.append({"id": f"list|{shop_name}|{handle}", "box_id": f"{prefix}|{shop_name}|{handle}",
                         "group": group, "kind": "New listing", "name": title, "shop": shop_name,
                         "price": price, "available": available, "url": page, "cart": cart,
                         "note": note, "max": limit, "page": page_no})
        if group not in ("new", "jp") and available and 0 < price <= limit:
            finds.append({"id": f"{prefix}|{shop_name}|{handle}", "kind": kind, "name": title,
                          "shop": shop_name, "price": price, "url": page, "cart": cart, "note": note})
    return finds, listings


def sealed_shops(cfg):
    """(collections, single products, woocommerce, search) shop lists, with the extra shops added."""
    s = cfg["sealed"]
    cols = list(s.get("shopify_collections", []))
    search = list(s.get("shopify_search", []))
    prods = list(s.get("shopify_products", []))
    woo = list(s.get("woocommerce", []))
    if cfg.get("extra_shops", True):
        have = {x["name"] for x in cols + search + woo}
        cols += [x for x in EXTRA_SHOPIFY_COLLECTIONS if x["name"] not in have]
        search += [x for x in EXTRA_SHOPIFY_SEARCH if x["name"] not in have]
        woo += [x for x in EXTRA_WOOCOMMERCE if x["name"] not in have]
        have_urls = {x["url"] for x in prods}
        prods += [x for x in EXTRA_SHOPIFY_PRODUCTS if x["url"] not in have_urls]
    paused = paused_shops(cfg)
    if paused:
        cols, prods, woo, search = ([x for x in group if x.get("name") not in paused] for group in (cols, prods, woo, search))
    return cols, prods, woo, search


def paused_shops(cfg, today=None):
    """Shop names left alone today: SHOP_PAUSES with config.json "pause_shops" on top (a shop whose date has
    passed is back on watch; "pause_shops": false pauses nothing)."""
    user = (cfg or {}).get("pause_shops")
    if user is False:
        return set()
    pauses = dict(SHOP_PAUSES, **(user if isinstance(user, dict) else {}))
    today = today or datetime.now().date()
    out = set()
    for name, until in pauses.items():
        try:
            if datetime.strptime(str(until), "%Y-%m-%d").date() > today:
                out.add(name)
        except ValueError:
            continue
    return out


def shopify_product_box(shop_name, url, max_price, watch=()):
    """A single product .js URL (Shopify prices are in cents here). Not used for new-listing alerts."""
    p = fetch_json(url)
    if not p:
        return [], []
    price, vid = cheapest_available(p.get("variants", []), cents=True)
    if price is None or price > max_price:
        return [], []
    return [{"id": f"box|{shop_name}|{p.get('handle')}", "kind": "Booster box", "name": p.get("title") or p.get("handle") or "Booster box",
             "shop": shop_name, "price": price, "url": url.replace(".js", ""),
             "cart": shopify_cart_link(url, vid), "note": ""}], []


def woo_boxes(shop_name, url, max_price, watch=(), page_no=1):
    data = fetch_json(url)
    if not isinstance(data, list):
        return [], None
    finds, listings = [], []
    for p in data:
        name = html.unescape(re.sub("<[^>]+>", "", p.get("name", ""))).strip()   # v2.10.4: "&#8211;" -> "–"
        if "one piece" not in name.lower():
            continue
        c = classify(name, watch, max_price)
        if not c:
            continue
        kind, prefix, group, limit, w = c
        prices = p.get("prices", {})
        minor = int(prices.get("currency_minor_unit", 2))
        price = int(prices.get("price", 0) or 0) / (10 ** minor)
        buyable = bool(p.get("is_in_stock") and p.get("is_purchasable", True))
        link = woo_cart_link(url, p.get("id")) if buyable else ""
        note = ", ".join(x for x in ((w["name"] if w else ""), ("pre-order" if is_preorder(name) else "")) if x)
        listings.append({
            "id": f"list|{shop_name}|{p.get('id')}", "box_id": f"{prefix}|{shop_name}|{p.get('id')}",
            "group": group, "kind": "New listing", "name": name, "shop": shop_name, "price": price,
            "available": buyable, "url": p.get("permalink"), "cart": link, "note": note, "max": limit, "page": page_no,
        })
        if group in ("new", "jp") or not buyable or price <= 0 or price > limit:
            continue
        finds.append({"id": f"{prefix}|{shop_name}|{p.get('id')}", "kind": kind, "name": name,
                      "shop": shop_name, "price": price, "url": p.get("permalink"), "cart": link, "note": note})
    return finds, listings


def sweep_queries(cfg, now=None):
    """The sweep's searches: your "sweep_queries", then the codes of releases from 3 weeks ago to 6 months
    ahead in the release calendar ("ST-37 / ST-38 Starter Decks" -> ST-37, ST-38), then the pre-order searches."""
    now = now or datetime.now()
    codes = []
    for r in cfg.get("releases", DEFAULT_RELEASES) or []:
        if not isinstance(r, dict):
            continue
        try:
            d = datetime.strptime(str(r.get("date")), "%Y-%m-%d")
        except ValueError:
            continue
        if not -SWEEP_DAYS_BACK <= (d.date() - now.date()).days <= SWEEP_DAYS_AHEAD:
            continue
        for m in SWEEP_CODE_RE.finditer(str(r.get("name", ""))):
            codes.append(f"{m.group(1).upper()}-{int(m.group(2)):02d}")
    extra = [str(q).strip() for q in cfg.get("sweep_queries") or [] if str(q).strip()]
    return list(dict.fromkeys(extra + codes + SWEEP_GENERAL))[:SWEEP_MAX_QUERIES]


def sweep_shopify(shop_name, base, max_price, watch, queries):
    """One shop's release-code sweep through its search. Never 'failed' (that would hide what its
    regular check saw): a shop whose robots.txt blocks search, or whose search doesn't answer, gives []."""
    try:
        if HTTP.robots_on and not HTTP.allowed(_suggest_url(base, queries[0] if queries else "one piece")):
            return [], []
    except SkipHost:
        return [], []
    except Exception:  # noqa: BLE001
        pass
    finds, listings = shopify_search_boxes(shop_name, base, max_price, watch, queries, SWEEP_PAGE)
    if listings is not None:
        SWEPT.add(shop_name)
    return finds, (listings or [])


def sweep_woo(shop_name, url, max_price, watch, queries):
    """The same sweep for a WooCommerce shop: its product search, once per query."""
    u = urllib.parse.urlsplit(url)
    q = dict(urllib.parse.parse_qsl(u.query))

    def one(term):
        term = term if "one piece" in term.lower() else f"one piece {term}"
        return woo_boxes(shop_name, urllib.parse.urlunsplit(u._replace(query=urllib.parse.urlencode(
            dict(q, search=term, per_page="20")))), max_price, watch, SWEEP_PAGE)
    finds, listings = [], []
    for f, ls in pmap(one, queries):
        finds += f
        if ls is not None:
            SWEPT.add(shop_name)
            listings += ls
    return finds, listings


def window_codes(window):
    """v2.27: the release codes a drop window is about ("OP-18 eve" -> ["OP-18"], plus its "codes")."""
    if not window:
        return []
    out = []
    for text in [str(window.get("name") or "")] + [str(c) for c in window.get("codes") or []]:
        for m in SWEEP_CODE_RE.finditer(text):
            out.append(f"{m.group(1).upper()}-{int(m.group(2)):02d}")
    return list(dict.fromkeys(out))


def sweep_batch(cfg, queries, window=None, round_no=None):
    """v2.27: the searches this sweep asks: a drop window's own codes, then the next SWEEP_PER_RUN in turn."""
    queries = list(queries or [])
    per = _num((cfg or {}).get("sweep_per_run"))
    per = SWEEP_PER_RUN if per is None else int(per)
    if per <= 0 or len(queries) <= per:
        return queries
    first = [q for q in window_codes(window) if q in queries]
    rest = [q for q in queries if q not in first]
    take = max(1, per - len(first))
    if not rest:
        return first
    if round_no is None:
        round_no = _SWEEP_ROUND[0]
        _SWEEP_ROUND[0] += 1
    start = (round_no * take) % len(rest)
    turn = [rest[(start + i) % len(rest)] for i in range(min(take, len(rest)))]
    return first + turn


def sweep_jobs(cfg, max_price, watch, window=None):
    """Sweep jobs for every Shopify and WooCommerce sealed shop (one per website)."""
    if not cfg.get("sweep", True):
        return []
    queries = sweep_batch(cfg, sweep_queries(cfg), window)
    if not queries:
        return []
    cols, _, woo, search = sealed_shops(cfg)
    jobs, seen = [], set()
    for shop in cols + search:
        if shop.get("sweep") is False:
            continue                     # v2.27: a shop read through one search only (Groovy Collectables)
        base = origin(shop.get("url") or shop.get("base"))
        if (shop["name"], base) not in seen:
            seen.add((shop["name"], base))
            jobs.append((sweep_shopify, shop["name"], base, max_price, watch, queries))
    for shop in woo:
        jobs.append((sweep_woo, shop["name"], shop["url"], max_price, watch, queries))
    k = _SWEEP_ROUND[0] * (len(jobs) // 3) % max(1, len(jobs))      # v2.35.1: start with other shops each time, so
    return jobs[k:] + jobs[:k]                                      # the same ones don't always miss out on the allowance


def chain_boxes(shop_name, max_price, watch, fast):
    """v2.14: JB Hi-Fi (chain_shops.py). Same answer shape as shopify_boxes."""
    return chain_shops.jb_boxes(_me(), max_price, watch, fast=fast)


def neto_boxes(shop_name, shop, max_price, watch):
    """v2.24: a shop on Neto (neto_shops.py). Same answer shape as woo_boxes."""
    return neto_shops.boxes(_me(), shop, max_price, watch)


def check_sealed(cfg, sweep=False):
    """Returns (finds, listings_by_shop). listings_by_shop[shop] is None when that shop failed.
    sweep: also run the release-code sweep (v2.4) this check."""
    mx = cfg["sealed"]["max_price"]
    watch = cfg.get("sealed_watch", DEFAULT_SEALED_WATCH) or []
    cols, prods, woo, search = sealed_shops(cfg)
    jobs = []
    for shop in cols:
        if shop.get("gzip"):
            HTTP.gzip_urls.add(shop["url"].split("?", 1)[0])     # a big mixed section: ~10x less to download
        jobs.append((shopify_boxes, shop["name"], shop["url"], mx, watch, shop.get("must_include"),
                     shop.get("max_pages", MAX_PAGES)))
    for shop in prods:
        jobs.append((shopify_product_box, shop["name"], shop["url"], mx, watch))
    for shop in woo:
        jobs.append((woo_boxes, shop["name"], shop["url"], mx, watch))
    for shop in search:
        jobs.append((shopify_search_boxes, shop["name"], shop["base"], mx, watch, shop.get("queries") or None))
    if chain_shops and chain_shops.enabled(cfg, _me()):
        jobs.append((chain_boxes, chain_shops.JB_NAME, mx, watch, bool(sweep)))
    if neto_shops:
        paused = paused_shops(cfg)
        for shop in neto_shops.shops(cfg):
            if shop["name"] not in paused:
                jobs.append((neto_boxes, shop["name"], shop, mx, watch))
    if sweep:
        SWEPT.clear()
        try:
            window = active_window(cfg)
        except Exception:  # noqa: BLE001
            window = None
        jobs += sweep_jobs(cfg, mx, watch, window)
    later = (sweep_shopify, sweep_woo) if sweep and not window else ()        # v2.35: the sweep can wait, boxes can't
    results = pmap(lambda j: (j, _low(*j) if j[0] in later else j[0](*j[1:])), jobs, leaf=False)
    finds, by_shop = [], {}
    for job, (f, listings) in results:
        finds += f
        if job[0] is shopify_product_box:
            continue
        name = job[1]
        if listings is None and job[0] in later and name in by_shop:
            continue                        # v2.35: the sweep had to wait; what the box check read still counts
        if listings is None:
            by_shop[name] = None            # failed: don't touch what we know about this shop
        elif by_shop.get(name, []) is not None:
            by_shop.setdefault(name, []).extend(listings)
    # de-dupe (same product listed twice); a booster box at a deposit price isn't a real price (v2.8.1)
    seen, out = set(), []
    for f in finds:
        if f["kind"] == "Booster box" and (f["price"] < BOX_MIN_PRICE or DEPOSIT_RE.search(f["name"] or "")):
            continue
        if f["id"] not in seen:
            seen.add(f["id"])
            out.append(f)
    return out, by_shop


# ---------------------------------------------------------------- new listings
def load_known():
    return read_json(KNOWN_PATH, {}) or {}


def save_known(known):
    atomic_write_json(KNOWN_PATH, known, indent=1, sort_keys=True)


KNOWN_SUFFIX = {"box": "", "watch": " (other sealed)", "new": " (all sealed)", "jp": " (japanese)"}


def known_key(shop, group):
    """known_products.json key for a shop's listings of one group: "Gumnut", "Gumnut (other sealed)",
    "Gumnut (all sealed)" (v2.4: every other English sealed product)."""
    return shop + KNOWN_SUFFIX.get(group, " (other sealed)")


def _base_shop(key):
    for suffix in (" (other sealed)", " (all sealed)", " (japanese)"):
        if key.endswith(suffix):
            return key[:-len(suffix)]
    return key


SWEPT = set()          # shops whose release-code sweep got answers this check (filled by the sweep)


def new_listings(by_shop, known, box_finds, pages_seen=None, swept=()):
    """Listings never seen before at that shop. The first good read of a shop only remembers
    what's there (no alerts), so a fresh install doesn't flood you. The same goes for products the
    bot reads for the first time because it now reads past page 1 of a big shop, and for what the
    first release-code sweep of a shop finds (swept: the shops swept this check)."""
    pages_seen = {} if pages_seen is None else pages_seen
    finds_ids = {f["id"] for f in box_finds}
    out = []
    groups = {}
    for shop, listings in by_shop.items():
        if listings is None:
            continue
        for l in listings:
            groups.setdefault(known_key(shop, l.get("group", "box")), []).append(l)
        groups.setdefault(shop, [])              # a shop with no boxes still gets remembered
        if SEALED_OPTS.get("new", True):
            groups.setdefault(known_key(shop, "new"), [])   # ...and with no other sealed, so its first one alerts
        if SEALED_OPTS.get("jp", True):
            groups.setdefault(known_key(shop, "jp"), [])    # v2.26: the same for Japanese boxes
    deepest = {}
    for shop, listings in groups.items():
        base_shop = _base_shop(shop)
        for l in listings:
            deepest[base_shop] = max(deepest.get(base_shop, 1), int(l.get("page", 1)))
    for shop, listings in groups.items():
        ids = {l["id"] for l in listings}
        base_shop = _base_shop(shop)
        if shop not in known:
            what = shop[len(base_shop):].strip(" ()") or "box"
            print(f"   (remembering {len(ids)} existing {what} listing(s) at {base_shop}; new ones will alert)")
            known[shop] = sorted(ids)
            continue
        before = set(known[shop])
        # v2.10.2: known under any of the shop's groups counts (a product that moves group, e.g. an older
        # Illustration Box that's no longer on the watch list, isn't a new listing)
        anywhere = before.union(*(known[k] for k in known if k != shop and _base_shop(k) == base_shop))
        read_to = int(pages_seen.get(base_shop, 1))
        for l in listings:
            if l["id"] in anywhere or l["box_id"] in finds_ids:
                continue            # already known, or already alerting as a buyable box
            if int(l.get("page", 1)) > read_to:
                continue            # first time we've read this deep into the shop (or swept it): just remember it
            if l.get("quiet"):
                continue            # v2.14: found in a shop's back catalogue (chain_shops): just remember it
            status = ("in stock" if l["available"] else "listed, not buyable yet")
            if l["available"] and (l.get("max") or 0) > 0 and l["price"] > l["max"]:
                status += f" (over your {money(l['max'])} max)"
            if any(o["id"] == l["id"] for o in out):
                continue            # found by both the shop's section and the sweep: one alert
            l = dict(l, note=(l["note"] + ", " if l["note"] else "") + status)
            out.append(l)
        known[shop] = sorted(before | ids)
    for shop in swept:
        if by_shop.get(shop) is not None:     # swept and remembered once: what it finds from now on alerts
            deepest[shop] = max(deepest.get(shop, 1), SWEEP_PAGE)
    for shop, page in deepest.items():
        if page > int(pages_seen.get(shop, 1)):
            pages_seen[shop] = page
    return out


def opened_listings(by_shop, skip_ids=(), hist=None, now=None):
    """v2.4: sealed products (the "new" group) that were listed but not buyable for at least OPEN_MIN_GAP
    and are buyable now: a pre-order or a restock has opened. Booster boxes and watched items aren't
    included: they alert through your max prices already. Uses price_history.json (so "history" must be on),
    and must run before record_history() updates it."""
    hist = read_json(HISTORY_PATH, {}) if hist is None else hist
    now = now or time.time()
    out, seen = [], set(skip_ids)
    for listings in by_shop.values():
        for l in listings or []:
            if l.get("group") not in ("new", "jp") or not l.get("available") or l["box_id"] in seen:
                continue
            h = (hist or {}).get(l["box_id"])
            if not h or h.get("avail") or now - float(h.get("since") or now) < OPEN_MIN_GAP:
                continue            # new to us (that's a new-listing alert), already buyable, or just flickered
            seen.add(l["box_id"])
            what = "pre-order open" if is_preorder(l["name"], l.get("note", "")) else "now buyable"
            out.append(dict(l, id=f"open|{l['box_id']}|{int(now) // 3600}", opened=True,
                            note=(l["note"] + ", " if l.get("note") else "") + what))
    return out


# v2.25: quiet restock alerts. A booster box (or watched sealed item) that comes back into stock ABOVE your max
# used to say nothing at all. Now it posts once, without a ping or phone push, so you still see it.
#   "restock_alerts": false                      in config.json switches these off
#   "restock_alerts": {"repeat_hours": 3,        the same product at the same shop at most this often (v2.27: was 24)
#                      "max_times": 4}           ...and nothing priced over this many times your max (cases, scalpers)
# alerts "discord_webhook_restocks": a channel of their own; without it they go to the usual channel, unpinged.
SOFT_DEFAULTS = {"repeat_hours": 3.0, "max_times": 4.0}     # v2.27: repeat_hours 24 -> 3 (restocks came twice an evening)
SOFT_KEEP_DAYS = 14


def soft_settings(cfg):
    raw = (cfg or {}).get("restock_alerts", True)
    if raw is False:
        return None
    s = dict(SOFT_DEFAULTS)
    if isinstance(raw, dict):
        for k in s:
            v = _num(raw.get(k))
            if v is not None and v > 0:
                s[k] = float(v)
    return s


def restocked_over_max(cfg, by_shop, status, skip_ids=(), hist=None, now=None):
    """Booster boxes and watched sealed items that were listed but not buyable for at least OPEN_MIN_GAP and
    are buyable now at MORE than your max. Returned as quiet finds ("soft": no @ping, no phone push, never
    auto-bought). Uses price_history.json like opened_listings, and must run before record_history()."""
    s = soft_settings(cfg)
    if not s:
        return []
    hist = read_json(HISTORY_PATH, {}) if hist is None else hist
    now = now or time.time()
    sent = status.setdefault("soft_alerts", {})
    for k in [k for k, t in sent.items() if not isinstance(t, (int, float)) or now - t > SOFT_KEEP_DAYS * 86400]:
        sent.pop(k)
    out, seen = [], set(skip_ids)
    for listings in by_shop.values():
        for l in listings or []:
            mx = float(l.get("max") or 0)
            price = float(l.get("price") or 0)
            if (l.get("group") not in ("box", "watch") or not l.get("available") or l["box_id"] in seen
                    or mx <= 0 or price <= mx or price > mx * s["max_times"]):
                continue
            if l.get("group") == "box" and (price < BOX_MIN_PRICE or DEPOSIT_RE.search(l.get("name") or "")):
                continue
            h = (hist or {}).get(l["box_id"])
            if not h or h.get("avail") or now - float(h.get("since") or now) < OPEN_MIN_GAP:
                continue            # new to us (a new-listing alert covers it), already buyable, or just flickered
            if now - float(sent.get(l["box_id"]) or 0) < s["repeat_hours"] * 3600:
                continue            # this shop puts the same box in and out of stock all day: once is enough
            seen.add(l["box_id"])
            sent[l["box_id"]] = round(now)
            what = "pre-order open" if is_preorder(l["name"], l.get("note", "")) else "back in stock"
            out.append(dict(l, id=f"open|{l['box_id']}|{int(now) // 3600}", opened=True, soft=True,
                            note=(l["note"] + ", " if l.get("note") else "") + f"{what}, over your {money(mx)} max"))
    return out


def soft_shop_names(cfg):
    """v2.26: shops marked "soft" (they price above retail): what they list and restock posts quietly."""
    return {x["name"] for group in sealed_shops(cfg) for x in group if x.get("soft")}


def quieten(cfg, listed, status, now=None):
    """v2.26: mark the listing alerts that should post quietly ("soft": no @ping, no phone push, never
    auto-bought): Japanese boxes, and anything from a "soft" shop. A quiet "now buyable" for the same product
    comes at most once per "repeat_hours" (3), like the over-max restocks. -> the alerts to send."""
    soft_shops = soft_shop_names(cfg)
    s = soft_settings(cfg) or dict(SOFT_DEFAULTS)
    now = now or time.time()
    sent = status.setdefault("soft_alerts", {})
    out = []
    for l in listed:
        if l.get("soft") or not (l.get("group") == "jp" or l.get("shop") in soft_shops):
            out.append(l)                    # loud, or already a quiet over-max restock (throttled there)
            continue
        if l.get("opened"):
            key = l.get("box_id") or l["id"]
            if now - float(sent.get(key) or 0) < s["repeat_hours"] * 3600:
                continue
            sent[key] = round(now)
        out.append(dict(l, soft=True))
    return out


# ---------------------------------------------------------------- singles
def suggest(base, q):
    data = fetch_json(_suggest_url(base, q))
    if not data:
        return []
    return data.get("resources", {}).get("results", {}).get("products", [])


def product_js(base, handle):
    return fetch_json(f"{base}/products/{handle}.js")


def elemental_card(card, base):
    """Elemental titles include the card number, e.g. 'Sabo - OP13-120 [Carrying On His Will]'.
    Its search results only give the cheapest condition's price, sold out or not (a Damaged copy at $1
    when the only copy left is Near Mint at $2), so the price comes from the product page, by the same
    rule as the other shops: near mint if it's in stock, otherwise the cheapest condition that is."""
    excl = card.get("exclude", DON_EXCLUDE if card.get("match") else DEFAULT_EXCLUDE)
    hits = []
    query = card.get("search") or ("don " + " ".join(dict.fromkeys(str(w).split("|")[0] for w in card["match"]))
                                   if card.get("match") else card["num"])
    for p in suggest(base, query):
        title = p.get("title", "")
        if not card_matches(card, title + " " + p.get("handle", "")):
            continue
        if is_excluded(title, excl) or not p.get("available"):
            continue
        cheapest = float(p.get("price_min") or p.get("price") or 0)
        if cheapest <= 0 or cheapest > card["max"]:
            continue                 # even its cheapest condition is over your max: no need to open the page
        hits.append(p)
    pages = pmap(lambda p: product_js(base, p["handle"]), hits)
    out = []
    for p, page in zip(hits, pages):
        price, vid, cond = nm_copy((page or {}).get("variants"), cents=True)
        if price is None or price > card["max"]:
            continue                 # page didn't load, nothing left in stock, or the copy left is over your max
        out.append(single_find(card, "Elemental Arcade", price, base + "/products/" + p["handle"],
                               p.get("title", ""), shopify_cart_link(base, vid, card.get("qty", 1)), cond))
    return out


def js_matches_number(p, num):
    blob = json.dumps(p).lower()
    return any(n in blob for n in card_num_variants(num))


CONDITIONS = (("near mint", "NM"), ("lightly played", "LP"), ("moderately played", "MP"),
              ("heavily played", "HP"), ("damaged", "Damaged"))


def condition(variant_title):
    """'Lightly Played Foil' -> 'LP'; '' when the variant isn't a condition (e.g. 'Default Title')."""
    return catalogue.condition(variant_title)      # v2.35: "NM", "NM/M", "LP" too, not only the full words


def nm_copy(variants, cents):
    """The copy of a single to quote: near mint if it's in stock, otherwise the cheapest condition that is.
    -> (price in dollars, variant id, condition e.g. 'NM'), or (None, None, '') when none are in stock."""
    avail = [v for v in variants or [] if v.get("available") and _num(v.get("price"))]
    if not avail:
        return None, None, ""
    nm = [v for v in avail if condition(v.get("title")) == "NM"]
    v = min(nm or avail, key=lambda v: _num(v["price"]))
    price = _num(v["price"])
    return (price / 100 if cents else price), v.get("id"), condition(v.get("title"))


def nm_price(p):
    """(near-mint available price in dollars, variant id). Mayhem/GG .js prices are cents."""
    price, vid, _ = nm_copy(p.get("variants", []), cents=True)
    return price, vid


def handle_shop_card(card, shop_name, base):
    excl = card.get("exclude", DON_EXCLUDE if card.get("match") else DEFAULT_EXCLUDE)
    handles = list(card.get("handles", {}).get(shop_name, []))
    if not handles:  # search by name and confirm number below
        for p in suggest(base, card.get("search", card["name"])):
            if not is_excluded(p.get("title", ""), excl):
                handles.append(p["handle"])
        handles = handles[:8]
    pages = pmap(lambda h: product_js(base, h), handles)      # all product pages at once (v1: one by one)
    out = []
    for h, p in zip(handles, pages):
        if not p:
            continue
        # a DON!! card is matched on its title: every One Piece card's text mentions DON!!
        if not (card_matches(card, f"{p.get('title', '')} {h}") if card.get("match") else js_matches_number(p, card["num"])):
            continue
        if is_excluded(p.get("title", ""), excl):
            continue
        price, vid, cond = nm_copy(p.get("variants"), cents=True)
        if price is None or price > card["max"]:
            continue
        out.append(single_find(card, shop_name, price, f"{base}/products/{h}", p.get("title", ""),
                               shopify_cart_link(base, vid, card.get("qty", 1)), cond))
    return out


def single_find(card, shop, price, url, title, cart="", cond=""):
    """cond: the condition of the copy the price and Buy link are for ('NM', 'LP'...), if the shop says."""
    return {"id": f"card|{shop}|{card['num']}|{url.rsplit('/', 1)[-1]}", "kind": "Single",
            "name": card_label(card), "deck": card.get("deck", ""), "qty": card.get("qty", 1),
            "shop": shop, "price": price, "url": url, "cart": cart, "note": title,
            "priority": card.get("priority", False), "cond": cond}


MAX_VALUE_PICKS = 80              # the ledger sends every listing worth watching (up to ~80)
VALUE_PICKS_PER_RUN = 15          # ...but each singles check only looks at 15 of them, taking turns,
_pick_turn = [0]                  # so every pick is still seen about once an hour without flooding the shops


def repo_json(cfg, name, max_age=1800):
    """A JSON file from the bot's GitHub repo (cached for max_age seconds). None if unavailable."""
    url = f"{(cfg or {}).get('repo_raw_url', REPO_RAW_URL).rstrip('/')}/{name}"
    hit = _remote_cache.get(url)
    if hit and time.time() - hit[0] < max_age:
        return hit[1]
    try:
        data = json.loads(HTTP.fetch(url, tries=1, robots=False).decode("utf-8", "replace"))
    except Exception:  # noqa: BLE001
        data = None      # not there yet (e.g. before the ledger's first run) - that's fine
    _remote_cache[url] = (time.time(), data)
    return data


def load_picks_file(cfg=None):
    """market_picks.json: the local copy if it's today's (the cloud copy has it from the repo),
    otherwise the latest one from GitHub (the PC copy)."""
    local = read_json(PICKS_PATH, None)
    if isinstance(local, dict) and local.get("date") == f"{datetime.now():%Y-%m-%d}":
        return local
    remote = repo_json(cfg, "market_picks.json")
    if isinstance(remote, dict):
        try:
            atomic_write_json(PICKS_PATH, remote, indent=1)
        except Exception:  # noqa: BLE001
            pass
        return remote
    return local


# Cards you already have enough of: give a want-list card "owned": 4 (as many as its "qty") and the
# bot skips it, including the daily ledger's value picks for that card number. Collector versions
# with one of these words in the name are still shown, in case you want one as a pickup.
COLLECTOR_WORDS = ("wanted", "manga", "treasure", "super alternate", "serial", "signed", "championship")


def _flat(s):
    return re.sub(r"[^a-z0-9]", "", str(s or "").lower())


def owned_nums(cfg):
    """Card numbers (flattened, e.g. "op13120") you have at least "qty" copies of."""
    out = set()
    for c in ((cfg or {}).get("singles") or {}).get("cards") or []:
        if isinstance(c, dict) and c.get("num"):
            have = _num(c.get("owned")) or 0
            if have > 0 and have >= (_num(c.get("qty", 1)) or 1):
                out.add(_flat(c["num"]))
    return out


def is_owned_pick(cfg, name, url="", owned=None):
    """True for a value pick of a card you already own enough of (collector versions excepted)."""
    owned = owned_nums(cfg) if owned is None else owned
    if not owned or any(w in str(name or "").lower() for w in COLLECTOR_WORDS):
        return False
    text = _flat(name) + " " + _flat(url)
    return any(n in text for n in owned)


def load_value_picks(cfg=None):
    """Cards the daily market ledger thinks are good value, from market_picks.json:
    {"watch": [{"name", "product_url", "max", "market", "note"}, ...]}. Missing file = none."""
    data = load_picks_file(cfg)
    if not data:
        return []
    out = []
    owned = owned_nums(cfg)
    for x in (data.get("watch", []) if isinstance(data, dict) else [])[:MAX_VALUE_PICKS]:
        try:
            if is_owned_pick(cfg, x.get("name"), x.get("product_url"), owned):
                continue
            if x["product_url"].startswith("https://") and float(x["max"]) > 0:
                out.append(x)
        except (KeyError, TypeError, ValueError, AttributeError):
            continue
    return out


def value_pick_card(pick):
    """Check one value pick's product page; returns a find if it's buyable at or under its max."""
    url = pick["product_url"].split("?")[0].rstrip("/")
    p = fetch_json(url + ".js")
    if not p:
        return []
    price, vid, cond = nm_copy(p.get("variants"), cents=True)
    if price is None or price > float(pick["max"]):
        return []
    card = {"name": pick.get("name", p.get("title", "Value pick")), "num": "", "qty": 1, "max": float(pick["max"]),
            "deck": "value pick", "priority": False}
    host = urllib.parse.urlparse(url).netloc
    shop = {"elementalarcade.com.au": "Elemental Arcade", "tcg.goodgames.com.au": "Good Games",
            "www.goodgames.com.au": "Good Games"}.get(
        host, "Mayhem" if "mayhem" in host else host)
    f = single_find(card, shop, price, url, p.get("title", ""), shopify_cart_link(url, vid), cond)
    f["id"] = f"card|pick|{url}"
    f["kind"] = "Single"
    f["value_pick"] = True
    market = pick.get("market")
    f["note"] = (p.get("title", "") + (f" · US market ≈ {money(float(market))}" if market else "") +
                 (f" · {pick['note']}" if pick.get("note") else ""))
    return [f]


def picks_this_turn(picks, n):
    """The next n value picks, wrapping round, so all of them get checked over a few singles checks."""
    if len(picks) <= n:
        return picks
    start = _pick_turn[0] % len(picks)
    _pick_turn[0] = start + n
    return (picks + picks)[start:start + n]


def check_singles(cfg):
    shops = cfg["singles"]["shops"]
    cards = [c for c in cfg["singles"]["cards"] if c.get("enabled", True)]
    jobs = []
    for c in cards:
        only = c.get("shops")          # optional per card, e.g. ["Elemental Arcade"]: check just those shops
        want = set(only) if isinstance(only, list) and only else None
        if "Elemental Arcade" in shops and (want is None or "Elemental Arcade" in want):
            jobs.append((elemental_card, c, shops["Elemental Arcade"]))
        for name in ("Mayhem", "Good Games"):
            if name in shops and (want is None or name in want):
                jobs.append((handle_shop_card, c, name, shops[name]))
    if cfg.get("value_picks", True):
        for pick in picks_this_turn(load_value_picks(cfg), int(_num(cfg.get("value_picks_per_check")) or VALUE_PICKS_PER_RUN)):
            jobs.append((value_pick_card, pick))
    results = pmap(lambda j: j[0](*j[1:]), jobs, leaf=False)
    return [f for r in results for f in r]


# ---------------------------------------------------------------- singles price drops
# About once an hour the bot reads each singles shop's whole One Piece singles list (about 3,300 at
# Elemental Arcade, 1,300 in stock at Good Games) and notes each card's near-mint price whenever it
# changes (singles_prices.json). Every 6 hours (12am, 6am, 12pm, 6pm) it posts the singles in stock now
# that got the most cheaper over those 6 hours. All optional, in config.json:
#     "price_drops": {"every_hours": 6, "top": 10, "min_pct": 10, "min_drop": 1, "rank_by": "percent"}
# "rank_by": "dollars" puts the biggest saving first; "price_drops": false switches it off. Posts go to
# "discord_webhook_drops" if set (DISCORD_WEBHOOK_DROPS in the cloud), otherwise the singles channel.
DROPS_PATH = os.path.join(HERE, "singles_prices.json")
CATALOGS = {        # each singles shop's whole One Piece list
    "Elemental Arcade": "/collections/one-piece-singles/products.json?limit=250",
    "Good Games": "/collections/one-piece-card-game-all-singles-in-stock/products.json?limit=250",      # v2.35: new address
    "Mayhem": "/collections/one-piece-singles/products.json?limit=250",       # v2.35: its store is open again
}
CATALOGS_ASK_FIRST = {"Mayhem"}     # never read before: only once the shop has said yes (retailer_guard.py --permission)
DROPS_DEFAULTS = {"enabled": True, "every_hours": 6, "top": 10, "min_pct": 10.0, "min_drop": 1.0,
                  "rank_by": "percent", "scan_every_minutes": 360, "shops": None}     # v2.35: hourly -> every 6 hours
DROPS_HOURS = (1, 2, 3, 4, 6, 8, 12, 24)    # posts start on the hour from midnight, so it has to divide 24
CATALOG_MAX_PAGES = 30          # 250 a page, so up to 7,500 singles per shop
DROPS_KEEP_HOURS = 8 * 24       # price changes older than this are let go (the last one before stays as "before");
                                # 8 days so /value always has a full week (v2.7, was 48 hours)
DROPS_FORGET_DAYS = 14          # a single that's been off its shop's list this long is forgotten
DROPS_RESUME = 45 * 60          # v2.35: a list read half way carries on from there for this long, then starts again
DROPS_FAILED_GAP = 30 * 60      # v2.35: a list that couldn't be read is tried again after this, not every check
LISTS_FIRST = 0.7               # v2.35.1: while a singles list waits for room, searches that can wait stop at this share
DROPS_FRESH = 15 * 60           # just before a post, a shop list read longer ago than this is read again
CARD_NUM_RE = re.compile(r"\b(?:(?:OP|EB|ST|PRB)\d{2}|P)-\d{3}\b", re.I)


def check_drops_config(cfg):
    """Tidy "price_drops" in config.json in place; returns warnings for anything that had to be ignored."""
    pd, w = cfg.get("price_drops"), []
    if pd is None or isinstance(pd, bool):
        return w
    if not isinstance(pd, dict):
        cfg["price_drops"] = {}
        return ['"price_drops" should be {...} or false; using the defaults']
    for k in [k for k in pd if k not in DROPS_DEFAULTS and not str(k).startswith("_")]:
        w.append(f'price_drops: unknown setting "{k}"')
        pd.pop(k)
    for k in ("every_hours", "top", "min_pct", "min_drop", "scan_every_minutes"):
        if k in pd:
            v = _num(pd[k])
            if v is None or v < 0:
                w.append(f'price_drops "{k}" should be a number; using {DROPS_DEFAULTS[k]}')
                pd.pop(k)
            else:
                pd[k] = v
    if "every_hours" in pd and pd["every_hours"] not in DROPS_HOURS:
        w.append(f'price_drops "every_hours" should be one of {", ".join(map(str, DROPS_HOURS))}; using 6')
        pd.pop("every_hours")
    if "rank_by" in pd and pd["rank_by"] not in ("percent", "dollars"):
        w.append('price_drops "rank_by" should be "percent" or "dollars"; using "percent"')
        pd.pop("rank_by")
    if "enabled" in pd and not isinstance(pd["enabled"], bool):
        w.append('price_drops "enabled" should be true or false')
        pd.pop("enabled")
    if pd.get("shops") is not None:
        given = pd["shops"] if isinstance(pd["shops"], list) else []
        good = [x for x in given if isinstance(x, dict) and x.get("name") and str(x.get("url", "")).startswith("https://")]
        if len(good) != len(given) or not isinstance(pd["shops"], list):
            w.append('price_drops "shops" entries need a "name" and an https:// "url" (a products.json list); '
                     'skipped the rest')
        pd["shops"] = good
    return w


def drops_settings(cfg):
    """The price-drop settings: the defaults with config.json's "price_drops" on top. Unless "shops" is
    given, the lists read are those of your singles shops that have one (see CATALOGS)."""
    s = dict(DROPS_DEFAULTS)
    user = (cfg or {}).get("price_drops")
    if user is False:
        s["enabled"] = False
    elif isinstance(user, dict):
        s.update({k: v for k, v in user.items() if k in DROPS_DEFAULTS})
    if s["shops"] is None:
        mine = ((cfg or {}).get("singles") or {}).get("shops") or {}
        s["shops"] = [{"name": n, "url": str(b).rstrip("/") + CATALOGS[n]} for n, b in mine.items() if n in CATALOGS
                      and (n not in CATALOGS_ASK_FIRST
                           or bool(HTTP.guard and HTTP.guard.permitted(urllib.parse.urlsplit(str(b)).hostname)))]
    s["every_hours"] = int(s["every_hours"]) if s["every_hours"] in DROPS_HOURS else 6
    return s


def read_catalog(url, max_pages=CATALOG_MAX_PAGES):
    """Every product in a shop's (big) collection, 250 a page -> (products, complete), or (None, False)
    if the first page couldn't be read. complete is False if a later page failed or the list ran past
    max_pages (products is then what was read)."""
    q = dict(urllib.parse.parse_qsl(urllib.parse.urlsplit(url).query))
    try:
        limit = max(1, int(q.get("limit", 30)))
    except ValueError:
        limit = 30

    def page_url(n):
        return url if n == 1 else url + ("&" if "?" in url else "?") + f"page={n}"

    HTTP.gzip_urls.add(url.split("?", 1)[0])          # a page of 250 singles is ~1 MB, ~10x less zipped
    host = (urllib.parse.urlsplit(url).hostname or "").lower()
    products, handles, complete, n = [], set(), True, 0
    while True:                                        # v2.35: one page after another, never several at once
        if n >= max_pages:
            complete = False                           # longer than max_pages: what's been read will do
            break
        data = fetch_json(page_url(n + 1))
        n += 1
        if n == 1:
            money_ = HTTP.market.get(host) or "AUD"
            if isinstance(data, dict) and money_ != "AUD":
                _say_once((host, "currency"), f"   ! {host} answered with {money_} prices, not Australian dollars: not read")
                return None, False
        if not isinstance(data, dict):
            if n == 1:
                return None, False
            complete = False                           # this page failed, so the rest is unknown
            break
        batch = data.get("products") or []
        new = [p for p in batch if p.get("handle") and p["handle"] not in handles]
        handles.update(p["handle"] for p in new)
        products.extend(new)
        if len(batch) < limit or not new:
            break                                      # the last page (or a shop that ignores page=)
    PAGE_HINTS[url] = n
    return products, complete


def catalog_entry(p):
    """One single from a shop's product list -> {"name", "price", "avail", "vid"}, or None. The near-mint
    copy is the one followed (it's listed in stock or not), so a price change is a real change and not
    a different condition being cheapest."""
    variants = [v for v in p.get("variants") or [] if (_num(v.get("price")) or 0) > 0]
    if not variants:
        return None
    nm = [v for v in variants if condition(v.get("title")) == "NM"]
    v = nm[0] if nm else min(variants, key=lambda v: _num(v["price"]))
    cond = condition(v.get("title"))
    name = re.sub(r"\s+", " ", str(p.get("title") or p.get("handle") or "")).strip()
    if not CARD_NUM_RE.search(name):                   # Good Games leaves the card number out of the title
        m = CARD_NUM_RE.search(re.sub(r"<[^>]+>", " ", str(p.get("body_html") or "")))
        if m:
            name += f" ({m.group(0).upper()})"
    out = {"name": name, "price": round(_num(v["price"]), 2), "avail": bool(v.get("available")), "vid": v.get("id")}
    if cond not in ("", "NM"):
        out["cond"] = cond                             # v2.35: there is no near-mint copy to follow: say what this price is for
    return out


def exact_printings(products):
    """v2.35: how many of a shop's singles are one exact catalogue printing (shop_identity.py), for the health report.
    None where the card catalogue isn't next to the bot (the PC copy): shop_prices.py counts them there instead."""
    try:
        ids = importlib.import_module("shop_identity").load(CODE_DIR)     # not one of the PC copy's files
    except Exception:  # noqa: BLE001 - a report figure must never stop a read
        return None
    return sum(1 for p in products if ids.resolve((catalog_entry(p) or {}).get("name"))[0])


def load_drops_store():
    s = read_json(DROPS_PATH, None)
    if not isinstance(s, dict) or s.get("v") != 1 or not isinstance(s.get("items"), dict):
        s = {"v": 1, "shops": {}, "items": {}}
    if not isinstance(s.get("shops"), dict):
        s["shops"] = {}
    return s


def save_drops_store(store):
    """One single per line, so the cloud copy's commits of this file stay small."""
    rows = ",\n".join(f"{json.dumps(k)}:{json.dumps(v, separators=(',', ':'))}" for k, v in sorted(store["items"].items()))
    atomic_write_text(DROPS_PATH, '{"v":1,"shops":' + json.dumps(store.get("shops", {}), separators=(",", ":"),
                                                                  sort_keys=True) + ',"items":{\n' + rows + "\n}}\n")


def record_catalog(store, shop, base, products, complete, now=None):
    """Note one read of a shop's singles list: a point [time, price, 1 in stock / 0 not] for each single
    whose near-mint price or stock changed since the last read. A complete read also marks singles that
    have left the list (sold out at Good Games) as not buyable. Returns how many changes there were."""
    now = int(now or time.time())
    items = store.setdefault("items", {})
    sh = store.setdefault("shops", {}).setdefault(shop, {})
    if sh.get("base") and sh["base"] != base:
        for k in ("full_n", "low", "moved"):           # the shop moved: nothing to compare its first list with
            sh.pop(k, None)
    status, why = catalogue.verdict(sh, len(products), complete, now)
    sh["last"] = {"t": now, "s": status, "n": len(products), **({"why": why} if why else {})}
    if status == catalogue.EMPTY:
        return 0                                       # v2.35: an empty list changes nothing (Good Games, 10 Nov 2026)
    complete = status == catalogue.COMPLETE
    sh.update(base=base, n=len(products))
    sh["scans"] = [t for t in sh.get("scans", []) if now - t < DROPS_KEEP_HOURS * 3600]
    if complete:                                       # v2.35: only a complete read stamps the shop as read
        sh["scans"].append(now)
        sh.update(full=now, full_n=len(products))
        sh.pop("low", None)
    changes, seen = 0, set()
    for p in products:
        e = catalog_entry(p) if p.get("handle") else None
        if not e:
            continue
        key = f"{shop}|{p['handle']}"
        seen.add(key)
        point = [now, e["price"], 1 if e["avail"] else 0]
        it = items.get(key)
        if it is None:
            it = items[key] = {"n": e["name"], "v": e["vid"], "p": [point]}
            if e.get("cond"):
                it["c"] = e["cond"]
            changes += 1
            continue
        pts = it.setdefault("p", [])
        if not pts or abs(pts[-1][1] - point[1]) >= 0.005 or pts[-1][2] != point[2]:
            pts.append(point)
            changes += 1
        for k, val in (("n", e["name"]), ("v", e["vid"]), ("c", e.get("cond"))):
            if it.get(k) != val:
                if val is None:
                    it.pop(k, None)
                else:
                    it[k] = val
                changes += 1
        if it.pop("gone", None) is not None:
            changes += 1
    if complete:
        for key, it in items.items():
            if key.startswith(shop + "|") and key not in seen:
                if it.get("p") and it["p"][-1][2]:
                    it["p"].append([now, it["p"][-1][1], 0])       # gone from the list: not buyable now
                    changes += 1
                if "gone" not in it:
                    it["gone"] = now
                    changes += 1
        sh["moved"] = round(changes / max(1, len(products)), 4)       # how much changed: sets how soon it's read again
    return changes + prune_drops(store, now)


def prune_drops(store, now=None):
    """Let go of price changes older than DROPS_KEEP_HOURS (keeping the last one before that, which is the
    price going into any window) and of singles gone from their shop for DROPS_FORGET_DAYS."""
    now = now or time.time()
    cut, forget = now - DROPS_KEEP_HOURS * 3600, now - DROPS_FORGET_DAYS * 86400
    items, changes = store.get("items", {}), 0
    for key in list(items):
        it = items[key]
        if not it.get("p") or it.get("gone", now) < forget:
            del items[key]
            changes += 1
            continue
        pts, i = it["p"], 0
        while i + 1 < len(pts) and pts[i + 1][0] <= cut:
            i += 1
        if i:
            del pts[:i]
            changes += 1
    return changes


def best_drops(store, now=None, hours=6, min_pct=10, min_drop=1.0, top=10, rank_by="percent"):
    """Singles in stock now whose near-mint price fell the most over the last `hours`, compared with the
    shop's last read before the window (or, when that's from long before because the bot was off, its
    first read inside the window). -> [{"name", "shop", "was", "price", "drop", "pct", "url", "cart", "since"}]"""
    now = float(now or time.time())
    t0 = now - hours * 3600
    slack = min(hours, 3) * 3600
    shops = store.get("shops") or {}
    before_read = {}
    for shop, sh in shops.items():
        scans = sorted(sh.get("scans") or [])
        earlier = [t for t in scans if t <= t0]
        inside = [t for t in scans if t0 < t <= now]
        if earlier and t0 - earlier[-1] <= slack:
            before_read[shop] = earlier[-1]
        elif inside:
            before_read[shop] = inside[0]
    out = []
    for key, it in (store.get("items") or {}).items():
        shop, _, handle = key.partition("|")
        b, pts = before_read.get(shop), it.get("p") or []
        if b is None or not pts:
            continue
        cur = pts[-1]
        if not cur[2] or cur[0] <= b:
            continue                              # not buyable now, or no change since the "before" read
        prev = None
        for p in pts:
            if p[0] > b:
                break
            prev = p
        if prev is None:                          # first listed after the "before" read: its first price
            prev = pts[0]
            if prev is cur:
                continue
        was, price = prev[1], cur[1]
        drop = round(was - price, 2)
        if was <= 0 or drop < min_drop - 0.001:
            continue
        pct = drop / was * 100
        if pct < min_pct - 0.001:
            continue
        base = (shops.get(shop) or {}).get("base", "")
        out.append({"key": key, "name": it.get("n") or handle, "shop": shop, "was": was, "price": price,
                    "drop": drop, "pct": pct, "since": b, "url": f"{base}/products/{handle}",
                    "cart": shopify_cart_link(base, it.get("v")) if base and it.get("v") else ""})
    if rank_by == "dollars":
        out.sort(key=lambda d: (-d["drop"], -d["pct"], d["name"]))
    else:
        out.sort(key=lambda d: (-d["pct"], -d["drop"], d["name"]))
    return out[:int(top)] if top else out


def _clock(ts):
    """6:00 PM -> '6:00 PM' (no leading zero, on Windows too)."""
    return datetime.fromtimestamp(ts).strftime("%I:%M %p").lstrip("0")


def drops_embed(drops, hours, store=None, settings=None, now=None):
    """The Discord post (an embed dict) for best_drops()."""
    s = settings or DROPS_DEFAULTS
    now = float(now or time.time())
    store = store or {}
    lines, size = [], 0
    for i, d in enumerate(drops, 1):
        buy = f" · [⚡ Buy]({d['cart']})" if d.get("cart") else ""
        line = (f"**{i}.** [{link_text(d['name'], 70)}]({d['url']}) **{money(d['price'])}** ~~{money(d['was'])}~~ "
                f"· {d['pct']:.0f}% off ({money(d['drop'])}) · {d['shop']}{buy}")
        if size + len(line) > 3900:
            break
        lines.append(line)
        size += len(line) + 1
    if not lines:
        lines = [f"No single in stock got {float(s['min_pct']):g}% or more (and {money(float(s['min_drop']))}+) "
                 f"cheaper in the last {hours} hours."]
    since = min((d["since"] for d in drops), default=now - hours * 3600)
    shops = sorted((store.get("shops") or {}))
    rank = "biggest saving first" if s.get("rank_by") == "dollars" else "biggest % first"
    n = len(store.get("items") or {})
    return {"title": f"📉 Best single price drops · last {hours} hours", "color": GREEN,
            "description": "\n".join(lines),
            "footer": {"text": f"Near-mint copies in stock now, vs. {_clock(since)} · {rank} · tracking "
                               f"{n:,} single{'' if n == 1 else 's'} at {', '.join(shops) or 'no shops yet'}"}}


def pc_heard_since(cfg, ts):
    """Cloud copy: has the PC copy said "I'm on" since unix time ts? (ntfy keeps messages 12 hours.)
    False if ntfy can't be read."""
    topic = (cfg.get("alerts") or {}).get("heartbeat_topic")
    if not topic:
        return False
    try:
        body = HTTP.fetch(f"https://ntfy.sh/{urllib.parse.quote(topic)}/json?poll=1&since={int(ts)}",
                          tries=1, conditional=False, robots=False, memo=False)
        return any(json.loads(line).get("event") == "message"
                   for line in body.decode("utf-8", "replace").splitlines() if line.strip())
    except Exception:  # noqa: BLE001
        return False


def run_price_drops(cfg, status, show_all=False, role=None, pc_on=False, now=None):
    """Read the singles shops' whole lists when they're due, note the price changes, and once per slot
    (every 6 hours: 12am, 6am, 12pm, 6pm) post the best drops. -> the drops when a post was due or
    show_all is set, else None."""
    s = drops_settings(cfg)
    if not s["enabled"] or not s["shops"]:
        return None
    now = float(now or time.time())
    hours = s["every_hours"]
    now_dt = datetime.fromtimestamp(now)
    slot_dt = now_dt.replace(hour=now_dt.hour // hours * hours, minute=0, second=0, microsecond=0)
    slot = f"{slot_dt:%Y-%m-%d %H}"
    status.setdefault("drops_slot", slot)            # first run: the first post comes when the next slot starts
    post_due = status["drops_slot"] != slot and not show_all
    if post_due and role == "listen" and (pc_on or pc_heard_since(cfg, slot_dt.timestamp())):
        status["drops_slot"] = slot                  # the PC copy is on (or was, this slot) and posts it itself
        post_due = False

    scans = status.setdefault("drops_scan", {})
    gap = (DROPS_FRESH if post_due else float(s["scan_every_minutes"]) * 60) - 30
    own = isinstance((cfg or {}).get("price_drops"), dict) and "scan_every_minutes" in cfg["price_drops"]
    later = status.setdefault("drops_next", {})      # v2.35: a list that hardly changes is read less often
    due = [sh for sh in s["shops"] if now - float(scans.get(sh["name"], 0) or 0) >= gap
           and (post_due or own or now >= float(later.get(sh["name"], 0) or 0) - 30)]
    store, guard = None, HTTP.guard
    status["drops_waiting"] = False                  # v2.35.1: a list our own allowance cut off goes on next check
    if due:
        store = load_drops_store()
        read = False
        for sh in due:                # v2.35: one shop's list at a time, and never while the other copy is reading it
            host = (urllib.parse.urlsplit(sh["url"]).hostname or "").lower()
            if guard and not guard.lease("catalogue:" + host, 20 * 60, cfg):
                print(f"   (price drops: the other copy is reading {sh['name']}'s singles list)")
                continue
            half = ((store["shops"].get(sh["name"]) or {}).get("last") or {})
            HTTP.resume = half["t"] if half.get("s") == catalogue.PARTIAL and now - half.get("t", 0) < DROPS_RESUME else 0
            held = HTTP.m["guard_platform_budget"] + HTTP.m["guard_platform_rest"]
            try:
                with background():           # v2.19.4: price-drop lists wait behind the box check at Shopify shops
                    products, complete = read_catalog(sh["url"])
            finally:
                resumed, HTTP.resume = HTTP.resume, 0
            held = HTTP.m["guard_platform_budget"] + HTTP.m["guard_platform_rest"] > held      # we stopped, not the shop
            if guard:
                guard.release("catalogue:" + host, cfg)
            if products is None:
                print(f"   ! price drops: couldn't read {sh['name']}'s singles list; trying again next check")
                later[sh["name"]] = round(now + (0 if held else DROPS_FAILED_GAP))
                status["drops_waiting"] = status["drops_waiting"] or held
                if guard:
                    guard.scan(host, catalogue.FAILED, method="Shopify list")
                continue
            record_catalog(store, sh["name"], origin(sh["url"]), products, complete, now)
            last = store["shops"][sh["name"]]["last"]
            if last["s"] == catalogue.PARTIAL and resumed:
                last["t"] = int(resumed)           # still the same read: keep what was read when it began
            if guard:
                exact = exact_printings(products)
                guard.scan(host, last["s"], len(products), matched=exact, quarantined=None if exact is None else len(products) - exact,
                           reason=last.get("why", ""), pages=PAGE_HINTS.get(sh["url"], 0), method="Shopify list")
            if last["s"] == catalogue.PARTIAL and held:
                status["drops_waiting"] = True
            if last["s"] == catalogue.PARTIAL:       # the rest as soon as there's room, or in half an hour if the shop stopped us
                later[sh["name"]] = round(now + (0 if held else DROPS_FAILED_GAP))
            else:
                scans[sh["name"]] = round(now)
                later[sh["name"]] = round(now + catalogue.next_gap(store["shops"][sh["name"]]))
            read = True
            print(f"   (price drops: read {len(products):,} singles at {sh['name']}"
                  + ("" if last["s"] == catalogue.COMPLETE else f", {last['s']}: {last.get('why', '')}") + ")")
        if read:
            save_drops_store(store)
            status["shop_upload_due"] = True
    if status.get("shop_upload_due") and shop_upload and not DRY_RUN[0]:       # v2.35: also retries one that failed
        try:
            status["shop_upload_due"] = not shop_upload.send_due(cfg, store or load_drops_store(), status, guard, now)
        except Exception as e:  # noqa: BLE001 - the app must never break the bot's own checks
            print(f"   ! shop prices not sent ({redact(e)}); trying again next check")
    if not (post_due or show_all):
        return None

    store = store or load_drops_store()
    drops = best_drops(store, now, hours, float(s["min_pct"]), float(s["min_drop"]), int(s["top"]), s["rank_by"])
    if show_all:
        return drops
    alerts = cfg.get("alerts") or {}
    hook = alerts.get("discord_webhook_drops") or alerts.get("discord_webhook_singles") or alerts.get("discord_webhook")
    if not drops or not hook or DRY_RUN[0]:
        print(f"   (price drops: {len(drops)} single(s) {float(s['min_pct']):g}%+ cheaper in the last {hours} hours"
              + (", nothing to post)" if not drops else ", not posted)"))
        if not DRY_RUN[0]:
            status["drops_slot"] = slot
        return drops
    payload = {"username": alerts.get("bot_name") or "One Piece Restock",
               "embeds": [drops_embed(drops, hours, store, s, now)], "allowed_mentions": {"parse": []}}
    if discord_send(alerts, hook, payload):
        status["drops_slot"] = slot
        print(f"   (price drops: posted the best {len(drops)} of the last {hours} hours to Discord)")
    else:
        print("   ! price drops didn't reach Discord; trying again next check")
    return drops


def drops_report(drops, hours, min_pct=10):
    """Console lines for --all."""
    if not drops:
        return f"PRICE DROPS (last {hours}h): none of {float(min_pct):g}%+ yet."
    lines = [f"PRICE DROPS (last {hours}h)"]
    for d in drops:
        lines.append(f"  {d['name']}  {money(d['price'])} (was {money(d['was'])}, {d['pct']:.0f}% off)  @ {d['shop']}")
        lines.append(f"    {d['url']}")
    return "\n".join(lines)


def _me():
    """This module, whether it's running as the bot (__main__) or imported (commands_bot.py, tests)."""
    return sys.modules[__name__]


def run_checks(cfg, sealed=True, singles=True):
    """Boxes and singles at the same time (v1 did one after the other). -> ((finds, by_shop) | None, singles | None)"""
    s, g, _ = run_checks_all(cfg, sealed, singles, False)
    return s, g


def _after(first, fn, *a, **kw):
    """fn(*a, **kw) once `first` (a Future or None) is finished, however it went."""
    if first is not None:
        first.exception()
    return fn(*a, **kw)


def run_checks_all(cfg, sealed=True, singles=True, pokemon=True, poke_only=None, sweep=False, poke_done=()):
    """Boxes, singles and Pokémon at the same time (sweep: the release-code sweep along with the boxes).
    -> ((finds, by_shop) | None, singles | None, pokemon_watch.Result | None)"""
    ex = _pool("phases", 4)
    fs = (ex.submit(check_sealed, cfg, True) if sweep else ex.submit(check_sealed, cfg)) if sealed else None
    fg = ex.submit(_in_lane, True, check_singles, cfg) if singles else None      # v2.19.4: background lane
    poke = (pokemon_watch.check, cfg, _me(), poke_only) if (pokemon and pokemon_watch) else None
    # v2.35: boxes go first. v2.35.1: properly first, so they never lose their share of the 5-minute allowance
    fp = (ex.submit(_low, _after, fs, *poke, poke_done) if poke_only is None else ex.submit(*poke)) if poke else None
    return (fs.result() if fs else None), (fg.result() if fg else None), (fp.result() if fp else None)


# ---------------------------------------------------------------- drop-day mode
AUTO_DROP_RE = re.compile(r"\b(OP|EB|PRB)-?(\d{1,2})\b", re.I)


def auto_windows(cfg, now=None):
    """Drop windows for booster releases in the release list: the evening before (6pm-midnight) and
    release morning (8am-2pm), checking every 60 seconds. Off with "auto_drop_windows": false."""
    if not cfg.get("auto_drop_windows", True):
        return []
    now = now or datetime.now()
    out = []
    for r in cfg.get("releases", DEFAULT_RELEASES) or []:
        m = AUTO_DROP_RE.search(r.get("name", "") if isinstance(r, dict) else "")
        if not m:
            continue
        try:
            d = datetime.strptime(r["date"], "%Y-%m-%d")
        except (KeyError, ValueError, TypeError):
            continue
        if "approx" in r.get("name", "").lower() or d.date() < now.date() - timedelta(days=1):
            continue
        code = f"{m.group(1).upper()}-{int(m.group(2)):02d}"
        out.append({"name": f"{code} eve (auto)", "start": d - timedelta(hours=6), "end": d - timedelta(minutes=1),
                    "every": 60, "sealed_only": True})
        out.append({"name": f"{code} release day (auto)", "start": d + timedelta(hours=8), "end": d + timedelta(hours=14),
                    "every": 60, "sealed_only": True})
    return out


def _game(x):
    """"pokemon" / "Pokémon" -> "pokemon"; anything else (or nothing) -> "onepiece"."""
    g = str(x or ONE_PIECE).lower().replace("é", "e")
    return POKE if g.startswith("poke") else ONE_PIECE


def parse_windows(cfg, now=None):
    out = []
    for w in cfg.get("drop_windows", []) or []:
        try:
            start = datetime.strptime(w["start"], "%Y-%m-%d %H:%M")
            end = datetime.strptime(w["end"], "%Y-%m-%d %H:%M")
        except (KeyError, ValueError, TypeError, AttributeError) as e:
            print(f"   ! drop window {w.get('name', '?') if isinstance(w, dict) else w} skipped: use \"YYYY-MM-DD HH:MM\" ({e})")
            continue
        if end <= start:
            continue
        every = max(MIN_DROP_SECONDS, int(_num(w.get("every_seconds", 60)) or 60))
        out.append({"name": w.get("name", "drop"), "start": start, "end": end, "every": every,
                    "sealed_only": w.get("sealed_only", True), "games": [_game(w.get("game"))],
                    "sections": [str(x) for x in w.get("sections") or []]})
    mine = list(out)
    autos = [dict(w, games=w.get("games") or [ONE_PIECE]) for w in auto_windows(cfg, now)]
    if pokemon_watch:
        try:
            autos += pokemon_watch.auto_windows(cfg, now)
        except Exception as e:  # noqa: BLE001
            print(f"   ! Pokémon drop windows skipped ({e})")
    for w in autos:                    # yours win where they overlap (for the same game)
        g = w["games"][0]
        if not any(g in x["games"] and w["start"] < x["end"] and x["start"] < w["end"] for x in mine):
            out.append(w)
    out.sort(key=lambda w: w["start"])
    return out


def active_window(cfg, now=None):
    """The drop window on now. If several overlap (e.g. a One Piece and a Pokémon release), one merged
    window: the fastest pace, every game and Pokémon release in any of them."""
    now = now or datetime.now()
    act = [w for w in parse_windows(cfg, now) if w["start"] <= now < w["end"]]
    if len(act) <= 1:
        return act[0] if act else None
    op = [w for w in act if ONE_PIECE in w.get("games", [ONE_PIECE])]
    pk = [w for w in act if POKE in w.get("games", [])]
    return {"name": " + ".join(dict.fromkeys(w["name"] for w in act)), "start": min(w["start"] for w in act),
            "end": max(w["end"] for w in act), "every": min(w["every"] for w in act),
            "sealed_only": all(w.get("sealed_only", True) for w in op) if op else True,
            "games": sorted({g for w in act for g in w.get("games", [ONE_PIECE])}),
            # a Pokémon window without "sections" means every Pokémon release
            "sections": [] if any(not w.get("sections") for w in pk) else sorted({s for w in pk for s in w["sections"]})}


def drop_label(drop):
    """What a drop window checks every minute, for the status posts."""
    games = set(drop.get("games") or [ONE_PIECE])
    if games == {POKE}:
        return "Pokémon"
    return "booster boxes" + (" and Pokémon" if POKE in games else "")


def seconds_until_next_check(cfg, normal_minutes, now=None):
    """Normal gap, the drop-window gap while one is on, or a short wait so a window starts on time."""
    now = now or datetime.now()
    w = active_window(cfg, now)
    if w:
        return min(w["every"], max(1.0, (w["end"] - now).total_seconds()))
    normal = normal_minutes * 60
    starts = [x["start"] for x in parse_windows(cfg, now) if x["start"] > now]
    if starts:
        wait = (min(starts) - now).total_seconds()
        if wait < normal:
            return max(1.0, wait)
    return normal


# ---------------------------------------------------------------- PC/cloud hand-off
def heartbeat_role(cfg):
    a = cfg.get("alerts") or {}
    if not a.get("heartbeat_topic"):
        return None
    return (a.get("heartbeat_role") or "send").lower()


def heartbeat_body(cfg, status=None):
    """What the PC copy tells the cloud copy: "pc-on", plus "pokemon" if the PC posts Pokémon alerts itself,
    plus "r=<key>,..." for the release-day posts it made in the last half hour."""
    body = "pc-on"
    alerts = cfg.get("alerts") or {}
    recent = []
    if pokemon_watch and pokemon_watch.enabled(cfg) and pokemon_watch.hooks(alerts):
        body += " pokemon"
        recent += pokemon_watch.recently_sent(status or {})
    if onepiece_instore:
        recent += onepiece_instore.recently_sent(status or {})     # v2.10: One Piece release-day posts too
    if recent:
        body += " r=" + ",".join(recent)
    return body


def send_heartbeat(cfg, force=False, status=None):
    """PC copy: tell the cloud copy we're on (every 15 minutes, and straight after posting finds, at most
    once a minute: ntfy.sh allows 250 messages a day)."""
    global _last_heartbeat
    gap = time.time() - _last_heartbeat
    if DRY_RUN[0] or gap < (60 if force else HEARTBEAT_EVERY):
        return
    topic = cfg["alerts"]["heartbeat_topic"]
    try:
        body = heartbeat_body(cfg, status) + f" v={VERSION}"     # v2.22: the cloud copy records the PC's version
        status_code, _, _ = HTTP.post(f"https://ntfy.sh/{urllib.parse.quote(topic)}",
                                      body.encode("utf-8"), {"Cache": "yes"})
        if status_code >= 400:
            raise HttpError(status_code)
        _last_heartbeat = time.time()
    except Exception as e:  # noqa: BLE001
        print(f"   ! couldn't tell the cloud copy the PC is on ({e})")


# What the PC copy's latest "I'm on" said (cloud copy): does it post Pokémon itself, and which
# release-day posts has it made. Filled in by pc_last_seen().
PC_INFO = {"pokemon": False, "posted": set()}
# v2.22: what the cloud copy learned about the PC copy's health from its "I'm on" messages: the version it
# runs, and the hours (unix time of each hour's start) it checked in during the last few hours.
PC_HEALTH = {"version": "", "hours": set(), "last": None}
HEARTBEAT_LOOKBACK = "6h"       # how far back the cloud copy reads the PC's messages, to fill in the PC's hours
HEARTBEAT_FRESH_SECS = 20 * 60


def pc_last_seen(cfg):
    """Cloud copy: when did the PC copy last check in (unix time), or None if not in the last 20 minutes.
    If ntfy can't be read, None (a doubled alert is better than a missed one)."""
    topic = cfg["alerts"]["heartbeat_topic"]
    PC_INFO.update(pokemon=False, posted=set())
    PC_HEALTH.update(hours=set(), last=None)
    try:
        body = HTTP.fetch(f"https://ntfy.sh/{urllib.parse.quote(topic)}/json?poll=1&since={HEARTBEAT_LOOKBACK}",
                          tries=1, conditional=False, robots=False, memo=False)
        msgs = []
        for line in body.decode("utf-8", "replace").splitlines():
            if line.strip():
                m = json.loads(line)
                if m.get("event") == "message":
                    msgs.append((float(m.get("time") or time.time()), str(m.get("message") or "")))
        msgs.sort()
        # v2.22: every message in the last few hours says the PC was checking in that hour (for uptime.json);
        # only one in the last 20 minutes means the PC is on right now, exactly as before.
        if msgs:
            PC_HEALTH["hours"] = {int(t // 3600) * 3600 for t, _ in msgs}
            PC_HEALTH["last"] = msgs[-1][0]
            for word in msgs[-1][1].split():
                if word.startswith("v=") and re.fullmatch(r"[\w.\-]{1,20}", word[2:]):
                    PC_HEALTH["version"] = word[2:]
        msgs = [m for m in msgs if m[0] >= time.time() - HEARTBEAT_FRESH_SECS]
        if not msgs:
            return None
        PC_INFO["pokemon"] = "pokemon" in msgs[-1][1].split()
        for _, text in msgs:
            for word in text.split():
                if word.startswith("r="):
                    PC_INFO["posted"].update(k for k in word[2:].split(",") if k)
        return msgs[-1][0]
    except Exception as e:  # noqa: BLE001
        print(f"   ! couldn't check whether the PC is on ({e}), posting anyway")
        return None


def pc_is_on(cfg):
    """Cloud copy: has the PC copy checked in recently? (kept for older callers)"""
    return pc_last_seen(cfg) is not None


# ---------------------------------------------------------------- status posts
# Short, no-ping Discord posts about the bot itself (not finds). They go to "discord_webhook_status"
# if you add one, otherwise to the booster-boxes channel.
GREEN, AMBER, RED, BLUE, GREY = 0x2A9D8F, 0xF4A261, 0xE63946, 0x457B9D, 0x6C757D


def load_status():
    return read_json(STATUS_PATH, {}) or {}


def save_status(status):
    atomic_write_json(STATUS_PATH, status, indent=1, sort_keys=True)


def post_status(cfg, text, color=GREY):
    alerts = (cfg or {}).get("alerts") or {}
    hook = alerts.get("discord_webhook_status") or alerts.get("discord_webhook_boxes") or alerts.get("discord_webhook")
    text = redact(text)
    print(f"   [status] {text}")
    if not hook or DRY_RUN[0]:
        return
    payload = {"username": alerts.get("bot_name") or "One Piece Restock",
               "embeds": [{"description": text[:4000], "color": color,
                           "footer": {"text": f"Sent by the {copy_label(cfg)}"}}],
               "allowed_mentions": {"parse": []}}
    discord_send(alerts, hook, payload)


def copy_label(cfg):
    """Which copy of the bot is running: the cloud one (GitHub Actions) or the PC one."""
    if os.environ.get("GITHUB_ACTIONS") == "true" or heartbeat_role(cfg) == "listen":
        return "cloud copy (GitHub)"
    return "PC copy"


def shop_names(cfg):
    names = {}
    for group in sealed_shops(cfg):
        for shop in group:
            names.setdefault(urllib.parse.urlparse(shop.get("url") or shop.get("base")).netloc, shop["name"])
    for name, base in cfg.get("singles", {}).get("shops", {}).items():
        names.setdefault(urllib.parse.urlparse(base).netloc, name)
    if chain_shops and chain_shops.enabled(cfg, _me()):
        for host, name in chain_shops.hosts().items():
            names.setdefault(host, name)
    if neto_shops:
        for host, name in neto_shops.hosts(cfg).items():
            names.setdefault(host, name)
    if pokemon_watch:
        try:
            for s in pokemon_watch.shops(cfg, _me()):
                names.setdefault(urllib.parse.urlparse(s["base"]).netloc, s["name"])
        except Exception:  # noqa: BLE001
            pass
    return names


def store_locked(host):
    """True if a Shopify shop has put its whole store behind a password page (closed, 'opening soon'
    or members-only). Its product feeds then answer 401, which isn't a fault the bot can get round."""
    try:
        req = urllib.request.Request(f"https://{host}/", headers={"User-Agent": UA})
        with urllib.request.urlopen(req, timeout=15) as r:
            return urllib.parse.urlsplit(r.geturl()).path.rstrip("/") == "/password"
    except Exception:  # noqa: BLE001
        return False


def shop_health(cfg, status):
    """Compare this run's shop results with earlier runs. Returns (text, color) posts for
    shops that just went down (failed SHOP_DOWN_AFTER checks in a row) or just came back.
    A shop that's down is then retried every down_retry_minutes instead of every check."""
    names = shop_names(cfg)
    fails = status.setdefault("shop_fails", {})
    retry = status.setdefault("shop_retry", {})
    down = set(status.get("shop_down", []))
    locked = set(status.get("shop_locked", []))
    gap = 60 * float(_num(cfg.get("down_retry_minutes", DOWN_RETRY_MIN)) or 0)
    posts = []
    with _host_lock:
        results = dict(_host_results)

    # A shop taken off the list (e.g. Friendly Collectibles) shouldn't stay "down" in /status forever.
    for host in [h for h in set(down) | set(fails) | set(retry) if h not in names and h not in results]:
        down.discard(host)
        locked.discard(host)
        fails.pop(host, None)
        retry.pop(host, None)

    # Nearly every shop failing in the same check means the bot lost its connection or is being
    # blocked, not that the shops went down. Post one message instead of one per shop, and leave the
    # per-shop counters alone so every shop keeps being checked and recovery is spotted straight away.
    failed = [h for h, (ok, bad) in results.items() if bad and not ok]
    if len(results) >= OFFLINE_MIN_SHOPS and len(failed) >= OFFLINE_SHARE * len(results):
        streak = status.get("offline_streak", 0) + 1
        status["offline_streak"] = streak
        if streak == SHOP_DOWN_AFTER:
            posts.append((f"📡 **The bot can't reach the shops.** {len(failed)} of {len(results)} sites failed "
                          f"for {streak} checks in a row, so the problem is on the bot's side (no internet, or "
                          f"the shops are blocking it), not the shops. Stock isn't being watched until it's "
                          f"back. You'll get a post when it is.", RED))
        status["shop_down"] = sorted(down)
        return posts
    if any(ok for ok, bad in results.values()):
        if status.get("offline_streak", 0) >= SHOP_DOWN_AFTER:
            posts.append(("📡 **Connection is back**, so the bot can see the shops again.", GREEN))
        status["offline_streak"] = 0

    for host, (ok, bad) in results.items():
        name = names.get(host, host)
        if ok:
            fails[host] = 0
            retry.pop(host, None)
            if host in down:
                down.discard(host)
                if host in locked:
                    posts.append((f"🔓 **{name}** has opened its store (no more password page), so it's on watch now.", GREEN))
                else:
                    posts.append((f"✅ **{name}** is loading again, so it's back on watch.", GREEN))
            locked.discard(host)
        elif bad:
            fails[host] = min(fails.get(host, 0) + 1, SHOP_DOWN_AFTER)   # stops counting once it's down
            if fails[host] >= SHOP_DOWN_AFTER:
                if host not in down:
                    down.add(host)
                    if store_locked(host):
                        locked.add(host)
                        posts.append((f"🔒 **{name}** has locked its whole store behind a password (closed, opening "
                                      f"soon, or members only), so nobody can see its stock. The bot keeps checking "
                                      f"and will post when it opens.", GREY))
                    else:
                        posts.append((f"⚠️ **{name}** hasn't loaded for {fails[host]} checks in a row, so the bot "
                                      f"can't see its stock right now. You'll get a post when it's back.", AMBER))
                if gap > 0:
                    retry[host] = round(time.time() + gap)
    status["shop_locked"] = sorted(locked & down)
    status["shop_down"] = sorted(down)
    return posts


def refused_retry_secs(cfg):
    """How long a shop that has refused for hours is left between tries: v2.32's quiet period (config
    "refused_quiet_days", up to 14), or with that at 0, v2.30's "refused_retry_minutes" (30 min to 24 h)."""
    days = _num((cfg or {}).get("refused_quiet_days"))
    days = REFUSED_QUIET_DAYS if days is None else days
    if days > 0:
        return max(COOL_MAX, min(14 * 86400, float(days) * 86400))
    mins = _num((cfg or {}).get("refused_retry_minutes"))
    mins = REFUSED_RETRY_MIN if mins is None else mins
    return max(COOL_MAX, min(24 * 3600, float(mins) * 60))


def apply_long_refused(cfg, status, now=None):
    """v2.30, at the start of a check: the shops that have refused every try for REFUSED_NOTICE_HOURS get the
    long wait from here on, and a next-try time remembered in status.json ("shop_refused_next") is put back,
    so a restart (or the commands bot's own fresh check) doesn't ask them again straight away."""
    now = now or time.time()
    since = (status or {}).get("shop_refused") or {}
    nxt = (status or {}).get("shop_refused_next") or {}
    gap = REFUSED_NOTICE_HOURS * 3600
    wait = refused_retry_secs(cfg)
    long_ = set()
    for h, t in since.items():
        try:
            if now - float(t) >= gap:
                long_.add(h)
        except (TypeError, ValueError):
            pass
    with HTTP.lock:
        HTTP.long_refused, HTTP.long_wait = long_, wait
        for h in long_:
            try:
                until = min(float(nxt.get(h) or 0), now + wait)      # never longer than the setting says now
            except (TypeError, ValueError):
                continue
            if until > now and HTTP.cool.get(h, [0, 0])[0] < until:
                HTTP.cool[h] = [until, max(5, HTTP.cool.get(h, [0, 0])[1])]


def retry_text(secs):
    """3 days / 2 h / 45 minutes."""
    secs = float(secs)
    if secs >= 86400:
        return f"{secs / 86400:g} day" + ("" if secs == 86400 else "s")
    if secs >= 3600:
        return f"{secs / 3600:g} h"
    return f"{secs / 60:.0f} minutes"


def refused_shops(cfg, status, now=None):
    """v2.27: shops that refused the bot (429 "slow down" or a bot check) on every try for REFUSED_NOTICE_HOURS.
    A 429 never counted as "down" (the shop is up, it just wants fewer requests), so from 14 Nov 2026, when
    16 Shopify shops refused the PC copy on almost every try, nothing said so. Now one #bot-status post names
    them, and another says when they answer again. A shop that answers even once in between starts over, so a
    shop that only sometimes says "slow down" never posts. -> [(text, color)]"""
    now = now or time.time()
    names = shop_names(cfg)
    with _host_lock:
        refused = set(_host_refused)
        results = {h: list(v) for h, v in _host_results.items()}
    since = status.setdefault("shop_refused", {})
    said = set(status.get("shop_refused_said") or [])
    back = []
    for host, (ok, _bad) in results.items():
        if ok and host in since:
            since.pop(host, None)
            if host in said:
                said.discard(host)
                back.append(names.get(host, host))
    for host in refused:
        if not results.get(host, [0, 0])[0]:
            since.setdefault(host, round(now))
    for host in [h for h in since if h not in names]:
        since.pop(host, None)          # a shop taken off the list
    said &= set(since)
    gap = REFUSED_NOTICE_HOURS * 3600
    long_ = sorted((h for h in since if now - float(since[h]) >= gap), key=lambda h: names.get(h, h).lower())
    posts = []
    if [h for h in long_ if h not in said]:
        shops = ", ".join(names.get(h, h) for h in long_)
        posts.append((f"🚧 **{len(long_)} shop{'s' if len(long_) != 1 else ''} keep refusing the bot**: {shops}. "
                      f"For {REFUSED_NOTICE_HOURS}+ hours every try was answered with \"slow down\" or a bot check, so "
                      f"**their stock isn't being watched from this copy.** "
                      + (f"The bot now leaves them completely alone for **{retry_text(refused_retry_secs(cfg))}**, then sends "
                         f"each one test request: if it answers, it's back to normal; if not, another quiet period. "
                         if _num(cfg.get("refused_quiet_days")) != 0 else
                         f"The bot keeps trying politely (about every {retry_text(refused_retry_secs(cfg))}) ")
                      + "and posts when each one answers again. It doesn't try to get round a shop's block.",
                      AMBER))
        said |= set(long_)
    if back:
        posts.append((f"✅ **Reading again** after refusing the bot: {', '.join(sorted(back))}.", GREEN))
    status["shop_refused_said"] = sorted(said)
    left = HTTP.cooling()                  # v2.30: when each refusing shop is next asked, kept across a restart
    status["shop_refused_next"] = {h: round(now + left[h]) for h in since if left.get(h, 0) > 0}
    return posts


def _span(secs):
    return f"{secs / 60:.0f} minutes" if secs < 5400 else f"{secs / 3600:.1f} hours".replace(".0 ", " ")


def shopify_rest_posts(status, http=None):
    """v2.28: #bot-status posts when every Shopify shop starts being rested and when they read again, and the
    rest written into status.json so a restart doesn't cut it short. -> [(text, color)]"""
    http = http or HTTP
    with http.lock:
        events, http.sp_events = http.sp_events, []
        why = dict(http.sp_why)
    posts = []
    for kind, secs in events:
        if kind == "rest":
            until = datetime.fromtimestamp(time.time() + secs)
            posts.append((f"😴 **Resting every Shopify shop until about {until:%I:%M %p}.** Shopify is answering "
                          f"\"too many requests\" at every shop at once, which means it has limited this internet "
                          f"connection, not one shop. Asking again every few minutes keeps that limit going, so the "
                          f"bot is sending Shopify shops nothing for {_span(secs)}, then one test request. If that's "
                          f"refused it rests twice as long (up to {SHOPIFY_REST_MAX // 3600} hours). **Shopify shops "
                          f"aren't watched from this copy meanwhile**; other shops, eBay and prices carry on."
                          + (f" ({', '.join(f'{k}: {v}' for k, v in sorted(why.items()))})" if why else ""), AMBER))
        else:
            posts.append((f"✅ **Shopify shops are answering again** after {_span(secs)} of rest. The bot is "
                          f"starting back at a quarter of its usual pace and stepping up slowly.", GREEN))
    state = http.rest_state()
    if state:
        status["shopify_rest"] = state
    else:
        status.pop("shopify_rest", None)
    return posts


def off_gap_note(status, now=None):
    """v2.27: the PC copy's "Bot online" line says how long it was off (shut down, restarted for Windows
    updates, asleep), because restocks in that time were only watched by the cloud copy. -> text or ''."""
    try:
        last = datetime.strptime(str((status or {}).get("last_check") or ""), "%Y-%m-%d %H:%M:%S")
    except ValueError:
        return ""
    now = now or datetime.now()
    gap = (now - last).total_seconds()
    if gap < PC_GAP_NOTICE_MIN * 60:
        return ""
    hours = gap / 3600
    span = f"{gap / 60:.0f} minutes" if hours < 1 else (f"{hours:.1f} hours" if hours < 48 else f"{hours / 24:.1f} days")
    return (f" It was off for **{span}** (last check {last:%a %d %b %I:%M %p}): restocks in that time were only "
            f"watched by the cloud copy, which most Shopify shops refuse.")


def _version_tuple(v):
    return tuple(int(x) for x in re.findall(r"\d+", str(v or ""))[:3])


def pc_behind_post(status, pc_on, now=None):
    """v2.27, cloud copy: the PC copy (heard through its heartbeat) runs an older version than this one, which
    is always the newest. Posts once per version pair, again a day later if it's still behind."""
    pcv = str((status or {}).get("pc_version") or "")
    if not pc_on or not pcv or not _version_tuple(pcv) or _version_tuple(pcv) >= _version_tuple(VERSION):
        return None
    now = now or time.time()
    key = f"{pcv}->{VERSION}"
    last = status.get("pc_behind_said") if isinstance(status.get("pc_behind_said"), dict) else {}
    if last.get("key") == key and now - float(last.get("t") or 0) < 24 * 3600:
        return None
    status["pc_behind_said"] = {"key": key, "t": round(now)}
    return (f"🧰 **The PC copy is on v{pcv}, but v{VERSION} is out**, so the PC is missing what's new since then. "
            f"On the PC: double-click **update_bot.bat**, then **restart_bot.bat**.", AMBER)


# ---------------------------------------------------------------- state + alerts
def load_state():
    return read_json(STATE_PATH, {}) or {}


def save_state(state):
    atomic_write_json(STATE_PATH, state, indent=1, sort_keys=True)


# v2.10.2: what counts as "cheaper" for a repeat alert. eBay prices are converted from USD/JPY/KRW and some
# shops nudge prices by cents every day, so a few cents' wobble used to re-post the same listing daily.
# Override in config.json: "alerts": {"repeat_drop_pct": 5, "repeat_drop_min": 2, "repeat_cooldown_hours": 24}
REPEAT = {"pct": 5.0, "min": 2.0, "hours": 24.0, "box_hours": 2.0}


def repeat_settings(cfg):
    a = (cfg or {}).get("alerts") or {}
    out = dict(REPEAT)
    for k, key in (("pct", "repeat_drop_pct"), ("min", "repeat_drop_min"), ("hours", "repeat_cooldown_hours"),
                   ("box_hours", "repeat_cooldown_hours_boxes")):
        v = _num(a.get(key))
        if v is not None and v >= 0:
            out[k] = float(v)
    return out


def real_drop(price, prev, rs=None):
    """Cheaper by enough to be worth a second alert (not just exchange-rate or cents wobble)."""
    rs = rs or REPEAT
    return price < prev - max(rs["min"], prev * rs["pct"] / 100.0) + 0.001


def new_only(finds, state, recent=None, now=None, rs=None):
    """New = not in stock last time, or meaningfully cheaper than when it was last alerted.
    recent (v2.10.2): {id: [price, time]} of recent alerts, so a listing that drops out for a check (a page
    that didn't load, a value pick not checked this turn) doesn't alert again when it's back at the same price.
    Booster boxes and sealed get a short cool-down only, so a real sell-out and restock still alerts."""
    rs = rs or REPEAT
    now = now or time.time()
    out = []
    for f in finds:
        prev = state.get(f["id"])
        if prev is not None and not isinstance(prev, (int, float)):
            prev = None
        if prev is None and recent and f["id"] in recent:
            try:
                rp, rt = float(recent[f["id"]][0]), float(recent[f["id"]][1])
            except (TypeError, ValueError, IndexError):
                rp = rt = None
            # singles and eBay: a day; boxes and sealed: a short blip only; /watch links and Pokémon
            # already keep their place when a page fails, so they need none
            hours = (rs["hours"] if f["id"].startswith(("card|", "ebay|")) else
                     rs["box_hours"] if f["id"].startswith(("box|", "sealed|")) else 0)
            if hours > 0 and rt is not None and now - rt < hours * 3600:
                prev = rp
        if prev is None or real_drop(f["price"], prev, rs):
            out.append(f)
    return out


def remember_alerts(recent, alerted, now=None, keep_hours=72):
    """Note what was just alerted (and drop old notes)."""
    now = now or time.time()
    for f in alerted:
        recent[f["id"]] = [f["price"], round(now)]
    for k in [k for k, v in recent.items() if not isinstance(v, list) or len(v) < 2 or now - v[1] > keep_hours * 3600]:
        recent.pop(k)
    return recent


def read_controls():
    return read_json(CONTROLS_PATH, {}) or {}


def _in_quiet_hours(spec, now=None):
    try:
        a, b = [datetime.strptime(x.strip(), "%H:%M").time() for x in str(spec).split("-")]
    except ValueError:
        return False
    t = (now or datetime.now()).time()
    return (a <= t < b) if a <= b else (t >= a or t < b)


def ping_allowed(cfg, finds, now=None):
    """@ping and phone push allowed right now? /mute silences everything; quiet hours silence all but boxes."""
    if float(read_controls().get("mute_until", 0) or 0) > time.time():
        return False
    alerts = cfg.get("alerts") or {}
    qh = alerts.get("quiet_hours")
    if qh and _in_quiet_hours(qh, now):
        boxes = any(f.get("kind") == "Booster box" for f in finds)
        return boxes and alerts.get("quiet_hours_ping_boxes", True)
    return True


def push_phone(cfg, title, body):
    topic = (cfg.get("alerts") or {}).get("ntfy_topic")
    if not topic or DRY_RUN[0]:
        return
    try:
        status, _, _ = HTTP.post(f"https://ntfy.sh/{urllib.parse.quote(topic)}", body.encode("utf-8"),
                                 {"Title": title.encode("latin-1", "replace").decode("latin-1")})
        if status >= 400:
            raise HttpError(status)
        print("   (sent to your phone via ntfy)")
    except Exception as e:  # noqa: BLE001
        print(f"   ! phone alert failed: {e}")


_hook_pace = {}            # webhook -> earliest time the next post may go (from Discord's rate-limit headers)
_buttons_ok = [True]


def _hook_url(hook, components=False):
    sep = "&" if "?" in hook else "?"
    return f"{hook}{sep}wait=true" + ("&with_components=true" if components else "")


def discord_send(alerts, hook, payload, tries=3):
    """One webhook message. Waits out Discord's rate limits, retries its server errors, and returns True
    only once Discord confirms the message was saved (?wait=true)."""
    comps = bool(payload.get("components")) and _buttons_ok[0]
    if not comps:
        payload = {k: v for k, v in payload.items() if k != "components"}
    last, code = None, None
    for attempt in range(tries):
        wait = _hook_pace.get(hook, 0) - time.time()
        if wait > 0:
            time.sleep(min(wait, 10))
        try:
            status, h, body = HTTP.post(_hook_url(hook, comps), json.dumps(payload).encode("utf-8"),
                                        {"Content-Type": "application/json"})
        except (OSError, http.client.HTTPException, ssl.SSLError) as e:
            last = e
            time.sleep(1.0 + attempt)
            continue
        if h.get("x-ratelimit-remaining") == "0" and h.get("x-ratelimit-reset-after"):
            try:
                _hook_pace[hook] = time.time() + float(h["x-ratelimit-reset-after"])
            except ValueError:
                pass
        if 200 <= status < 300:
            _note_hook(hook, True)
            return True
        if status == 429:
            ra = _retry_after(h, body) or 1.0
            last = f"rate limited for {ra:.1f}s"
            if ra > 60:
                break
            time.sleep(ra + 0.05)
            continue
        if status == 400 and comps:            # buttons not accepted on this webhook: plain message
            _buttons_ok[0] = comps = False
            payload = {k: v for k, v in payload.items() if k != "components"}
            last = "HTTP 400 with buttons"
            continue
        if status >= 500:
            last = f"HTTP {status}"
            time.sleep(1.5 * (attempt + 1))
            continue
        last = f"HTTP {status}: {body[:200].decode('utf-8', 'replace')}"
        if status == 404:
            last += " (this webhook was deleted - make a new one)"
        code = status
        break
    print(f"   ! Discord post failed: {redact(last)}")
    _note_hook(hook, False, redact(last), code)
    return False


# ---------------------------------------------------------------- v2.4.1: is Discord taking our posts?
# Every alert and status post goes through a Discord webhook, so if a webhook is deleted or Discord is
# down, the bot's own "something's wrong" post can't get through either. So each check notes which
# channels' posts went through. A channel whose posts fail for DISCORD_FAIL_CHECKS checks in a row (or
# straight away when Discord says the webhook is gone: 401/404) gets one phone push through ntfy
# ("ntfy_topic" in alerts / NTFY_TOPIC secret), a line in /status, and a DM from the commands bot
# (PC). Another push says when it works again. Finds that didn't get through keep being retried as before.
DISCORD_FAIL_CHECKS = 3
HOOK_GONE = {401, 403, 404}
_hook_results = {}          # webhook -> [ok, failed, last error, last HTTP status]
_hook_lock = threading.Lock()
HOOK_LABELS = {"discord_webhook_boxes": "#booster-boxes", "discord_webhook_singles": "#singles-alerts",
               "discord_webhook_sealed": "#sealed-alerts", "discord_webhook_ebay": "#ebay-resale",
               "discord_webhook_watch": "#watched-links",
               "discord_webhook_status": "#bot-status", "discord_webhook_drops": "price drops",
               "discord_webhook_prices": "#tcgplayer-prices", "discord_webhook_instore": "#onepiece-in-store",
               "discord_webhook_restocks": "#restocks",
               "discord_webhook_recap": "daily recap", "discord_webhook_autobuy": "🔒 auto-buy",
               "discord_webhook_deals": "🔒 deals",
               "discord_webhook": "main channel"}


def _note_hook(hook, ok, err="", code=None):
    with _hook_lock:
        r = _hook_results.setdefault(hook, [0, 0, "", None])
        if ok:
            r[0] += 1
        else:
            r[1] += 1
            r[2], r[3] = err, code


def hook_key(alerts, hook):
    """Which setting a webhook came from ("discord_webhook_boxes", "pokemon:mega-evolution"...). Only these
    names are saved (status.json is public in the cloud copy), never the webhook address itself."""
    for k in HOOK_LABELS:
        if (alerts or {}).get(k) == hook:
            return k
    for k, v in ((alerts or {}).get("pokemon_webhooks") or {}).items() if isinstance(
            (alerts or {}).get("pokemon_webhooks"), dict) else []:
        if v == hook:
            return f"pokemon:{k}"
    return "webhook"


def hook_label(key):
    if key.startswith("pokemon:"):
        return f"Pokémon {key[8:]}"
    return HOOK_LABELS.get(key, "a Discord channel")


def discord_health(cfg, status, now=None):
    """After a check's posts: update status["discord_health"] and send the phone push / recovery push.
    Returns the channels that are failing now ([(key, entry)])."""
    alerts = cfg.get("alerts") or {}
    now = round(now or time.time())
    health = status.setdefault("discord_health", {})
    with _hook_lock:
        results = dict(_hook_results)
    per_key = {}
    for hook, (ok, bad, err, code) in results.items():
        k = hook_key(alerts, hook)
        p = per_key.setdefault(k, [0, 0, "", None])
        p[0] += ok
        p[1] += bad
        if bad:
            p[2], p[3] = err, code
    for k, (ok, bad, err, code) in per_key.items():
        h = health.get(k) or {"fails": 0}
        if ok:
            if h.get("warned"):
                down_for = max(1, (now - int(h.get("since") or now)) // 60)
                text = (f"✅ Discord is taking the bot's posts in {hook_label(k)} again (it was failing for about "
                        f"{down_for} min). Alerts that didn't get through have been posted now or will be next check.")
                push_phone(cfg, "Restock bot: Discord working again", text)
                post_status(cfg, text, GREEN)
            health.pop(k, None)
            continue
        if not bad:
            continue
        h["fails"] = int(h.get("fails") or 0) + 1
        h.setdefault("since", now)
        h["error"] = str(err)[:200]
        h["code"] = code
        h["copy"] = copy_label(cfg)
        if not h.get("warned") and (h["fails"] >= DISCORD_FAIL_CHECKS or code in HOOK_GONE):
            gone = code in HOOK_GONE
            text = (f"The restock bot can't post in {hook_label(k)}: "
                    + ("Discord says that channel's webhook doesn't exist any more (deleted or reset). Make a new "
                       "webhook for it and put it in the bot's settings." if gone else
                       f"its posts have failed for {h['fails']} checks in a row ({h['error']}).")
                    + " Finds for that channel are being kept and will post once it works.")
            print(f"   !!! {text}")
            if IN_ACTIONS:
                print(f"::error::{text}")
            if (alerts.get("ntfy_topic")):
                push_phone(cfg, "Restock bot: Discord posts failing", text)
            h["warned"] = now
        health[k] = h
    return [(k, h) for k, h in health.items() if h.get("warned")]


EMBED_BUDGET = 5600       # Discord allows 6000 characters across a message's embeds; keep a margin
MAX_MESSAGES = 6          # per channel per check; anything past that is summed up in the last one


def _embed_size(e):
    return len(json.dumps(e, ensure_ascii=False))


def _chunks(items):
    """[(embed, ids)] -> messages of at most 10 embeds and EMBED_BUDGET characters."""
    out, cur, size = [], [], 0
    for e, ids in items:
        n = _embed_size(e)
        if cur and (len(cur) == 10 or size + n > EMBED_BUDGET):
            out.append(cur)
            cur, size = [], 0
        cur.append((e, ids))
        size += n
    if cur:
        out.append(cur)
    return out


def push_discord(cfg, title, body, finds=None, ping=True):
    """Post to Discord through webhook URLs. Boxes and new listings go to the boxes channel,
    singles to the singles channel. True if everything was delivered."""
    return push_discord_detailed(cfg, title, body, finds, ping)[0]


def push_discord_detailed(cfg, title, body, finds=None, ping=True):
    """Like push_discord, and also returns the set of find ids Discord confirmed. Pokémon finds go to
    their release's channel (or the catch-all Pokémon channel); with no Pokémon channels set up yet they
    aren't posted anywhere and count as done, so they aren't retried every check."""
    alerts = cfg.get("alerts") or {}
    default = alerts.get("discord_webhook")
    boxes_hook = alerts.get("discord_webhook_boxes") or default
    singles_hook = alerts.get("discord_webhook_singles") or default
    sealed_hook = alerts.get("discord_webhook_sealed") or boxes_hook
    ebay_hook = alerts.get("discord_webhook_ebay") or singles_hook   # eBay resale finds: their own channel if set up
    watch_hook = alerts.get("discord_webhook_watch") or sealed_hook  # /watch links: own channel if set up
    soft_hook = alerts.get("discord_webhook_restocks")               # v2.25: quiet over-max restocks, own channel if set up
    poke_hooks = pokemon_watch.hooks(alerts) if pokemon_watch else {}
    if not (default or boxes_hook or singles_hook or poke_hooks):
        return False, set()
    if finds is None:  # test message: post to every channel that's set up
        ok = True
        for hook in dict.fromkeys(h for h in (boxes_hook, singles_hook, sealed_hook, ebay_hook, default) if h):
            ok = _discord_post(alerts, hook, title, [{"title": title[:256], "description": body[:4000],
                                                       "color": 0x2A9D8F}], 0) and ok
        for hook in dict.fromkeys(poke_hooks.values()):
            ok = discord_send(alerts, hook, {"username": pokemon_watch.bot_name(alerts), "allowed_mentions": {"parse": []},
                                             "embeds": [{"title": title[:256], "description": body[:4000],
                                                         "color": pokemon_watch.YELLOW}]}) and ok
        return ok, set()
    groups, poke_group, delivered = {}, set(), set()
    for f in finds:
        if f.get("game") == POKE:
            hook = pokemon_watch.hook_for(alerts, f.get("section")) if pokemon_watch else None
            if not hook:
                delivered.add(f["id"])        # no Pokémon channel yet: nowhere to post it, so don't retry it
                continue
            poke_group.add(hook)
        elif f.get("ebay"):
            hook = ebay_hook                 # eBay watch (ebay_watch.json): Nike TNs, promos, graded cards
        elif f.get("link_watch"):
            hook = soft_hook if f.get("soft") and soft_hook else watch_hook   # a link you asked to /watch (v2.26: or the scorecard's, quiet)
        elif f.get("soft") and soft_hook:
            hook = soft_hook
        elif f["kind"] == "Sealed" or (f["kind"] == "New listing" and f.get("group") in ("watch", "new")):
            hook = sealed_hook               # other sealed products: their own channel if set up
        elif f["kind"] in BOX_KINDS:
            hook = boxes_hook
        else:
            hook = singles_hook
        if hook:
            groups.setdefault(hook, []).append(f)
    ok = True
    for hook, group in groups.items():
        n_box = sum(1 for f in group if f["kind"] == "Booster box")
        n_new = sum(1 for f in group if f["kind"] == "New listing")
        is_poke = hook in poke_group
        if is_poke:
            t = f"⚡ {len(group)} new Pokémon find(s)" + (f", {n_new} new listing(s)" if n_new else "")
        else:
            t = f"{len(group)} new find(s)" + (f", {n_box} box(es)" if n_box else "") + \
                (f", {n_new} new listing(s)" if n_new else "")
        role = pokemon_watch.ping(alerts) if is_poke else alerts.get("discord_ping", "")
        if all(f.get("soft") for f in group):
            role = ""                        # v2.25: a message of nothing but quiet restocks pings nobody
            if all("over your" in str(f.get("note", "")) and f.get("opened") for f in group):
                t = f"{len(group)} restock(s) over your max (no ping)"
            else:
                t = f"{len(group)} quiet alert(s) (no ping)"
        username = pokemon_watch.bot_name(alerts) if is_poke else (alerts.get("bot_name") or "One Piece Restock")
        items = [(e, {f["id"]}) for e, f in zip(_discord_embeds(group, cfg), group)]
        carts = combined_carts(group)
        if carts:     # the one-cart links go first: they're the quickest way to buy the lot
            items = [(_cart_embed(c), set()) for c in carts] + items
        msgs = _chunks(items)
        overflow = msgs[MAX_MESSAGES:]
        msgs = msgs[:MAX_MESSAGES]
        for i, msg in enumerate(msgs):
            more = sum(len(m) for m in overflow) if i == len(msgs) - 1 else 0
            label = t + (f" ({i + 1}/{len(msgs)})" if len(msgs) > 1 else "")
            if more:
                label += f" (+{more} more - see {'/pokemon stock' if is_poke else '/deals'})"
            content = ((role + " ") if (ping and i == 0 and role) else "") + label
            payload = {"username": username, "content": content.strip()[:2000],
                       "embeds": [e for e, _ in msg],
                       "allowed_mentions": {"parse": ["roles", "users", "everyone"]} if (ping and i == 0) else {"parse": []}}
            if len(msg) == 1:            # a single find gets big tap-friendly buttons
                f = next((x for x in group if x["id"] in msg[0][1]), None)
                if f and f.get("cart"):
                    payload["components"] = [{"type": 1, "components": [
                        {"type": 2, "style": 5, "label": "⚡ Buy now", "url": f["cart"][:512]},
                        {"type": 2, "style": 5, "label": "Open listing", "url": (f.get("url") or f["cart"])[:512]}]}]
            if discord_send(alerts, hook, payload):
                for _, ids in msg:
                    delivered |= ids
                if more:
                    for m in overflow:
                        for _, ids in m:
                            delivered |= ids     # summed up in the label; don't retry them forever
                print("   (posted to Discord)")
            else:
                ok = False
    return ok, delivered


def combined_carts(finds):
    """One Shopify cart per shop holding the cheapest in-stock copy of each wanted single there,
    so you can buy them all in one order (one shipping fee). Only shops with 2+ different cards."""
    best = {}
    for f in finds:
        if f.get("kind") != "Single" or f.get("value_pick"):
            continue
        m = re.match(r"(https?://[^/]+)/cart/(\d+):(\d+)$", f.get("cart") or "")
        if not m:
            continue
        key = (f["shop"], m.group(1), f["name"])
        if key not in best or f["price"] < best[key][0]["price"]:
            best[key] = (f, m.group(2), int(m.group(3)))
    by_shop = {}
    for (shop, base, _), (f, vid, qty) in best.items():
        by_shop.setdefault((shop, base), []).append((f, vid, qty))
    out = []
    for (shop, base), items in by_shop.items():
        if len(items) < 2:
            continue
        items.sort(key=lambda x: (not x[0].get("priority"), x[0]["name"]))
        out.append({"shop": shop, "link": f"{base}/cart/" + ",".join(f"{vid}:{qty}" for _, vid, qty in items),
                    "n": len(items), "total": sum(f["price"] * qty for f, _, qty in items),
                    "names": [f"{f['name']} x{qty}" for f, _, qty in items]})
    return out


def _cart_embed(c):
    return {"title": f"🧺 One cart at {c['shop']}: {c['n']} cards, {money(c['total'])}"[:256], "url": c["link"],
            "color": 0x2A9D8F, "description": ("Cheapest in-stock copy of each, quantities from your want list, "
                                               "all in one checkout (one shipping fee).\n" + "\n".join(c["names"]))[:2000],
            "fields": [{"name": "⚡ Buy", "value": f"[Add them all to cart → checkout]({c['link']})", "inline": False}]}


def _discord_embeds(finds, cfg=None):
    embeds = []
    hist = None
    for f in finds:
        kind = f["kind"]
        fields = [{"name": "Price", "value": price_label(f) if f.get("price") else "not set yet", "inline": True},
                  {"name": "Shop", "value": f["shop"], "inline": True}]
        poke = f.get("game") == POKE and pokemon_watch
        if poke:
            p_icon, p_color, p_fields = pokemon_watch.embed_extras(f)
            fields += p_fields
        if kind == "Single":
            fields.append({"name": "Want", "value": f"x{f['qty']}" + (f" ({f['deck']})" if f.get("deck") else ""),
                           "inline": True})
        if kind in ("Booster box", "Sealed"):
            hist = read_json(HISTORY_PATH, {}) if hist is None else hist
            low = lowest_seen(hist, f["id"])
            if low:
                tag = " (today's price is the lowest yet)" if f["price"] <= low[0] + 0.001 else ""
                fields.append({"name": "Lowest seen", "value": f"{money(low[0])} on {low[1]}{tag}", "inline": True})
        if flip and not poke and not f.get("link_watch") and (kind == "Booster box" or (kind == "New listing" and f.get("price"))):
            try:                                # v2.22: US market price and what a resale would leave
                extra = flip.alert_field(cfg, f["name"], f.get("price"))
            except Exception:  # noqa: BLE001
                extra = None
            if extra:
                fields.append(extra)
        if f.get("cart"):
            qty = f" (x{f['qty']})" if kind == "Single" and f.get("qty", 1) > 1 else ""
            fields.append({"name": "⚡ Buy", "value": f"[Add to cart → checkout{qty}]({f['cart']})", "inline": False})
        if f.get("cart_n"):
            fields.append({"name": f"⚡ Buy {f['cart_qty']}", "value": f"[Add {f['cart_qty']} to cart → checkout]"
                                                                        f"({f['cart_n']})", "inline": False})
        if f.get("note"):
            fields.append({"name": "Status" if kind == "New listing" else "Listing",
                           "value": str(f["note"])[:1000], "inline": False})
        if poke:
            icon, color = (("🆕 " if kind == "New listing" else "") + p_icon + " "), p_color
        elif f.get("link_watch"):
            icon, color = "🔗 Watched: ", 0xE63946
        elif kind == "Booster box":
            icon, color = "📦 ", 0xF4A261
        elif kind == "Sealed":
            icon, color = "🎁 ", 0x2A9D8F
        elif kind == "New listing" and f.get("group") == "jp":
            icon, color = ("🇯🇵 Japanese, now buyable: " if f.get("opened") else "🇯🇵 Japanese, new listing: "), 0x8D99AE
        elif kind == "New listing" and f.get("soft") and "over your" in str(f.get("note", "")) and f.get("opened"):
            icon, color = "🔔 Restock (over max): ", 0x8D99AE
        elif kind == "New listing" and f.get("soft"):
            icon, color = ("🔔 Now buyable: " if f.get("opened") else "🔔 New listing: "), 0x8D99AE
        elif kind == "New listing" and f.get("opened"):
            icon, color = "🔓 Now buyable: ", 0x2A9D8F
        elif kind == "New listing":
            icon, color = "🆕 ", 0x9B5DE5
        elif f.get("value_pick"):
            icon, color = "💎 Value pick: ", 0x9B5DE5
        else:
            icon, color = ("⭐ ", 0xE63946) if f.get("priority") else ("🃏 ", 0x457B9D)
        embeds.append({"title": (icon + f["name"])[:256], "url": f["url"], "color": color, "fields": fields})
    return embeds


def _discord_post(alerts, hook, title, embeds, extra):
    content = alerts.get("discord_ping", "") + (f" {title}" if title else "")
    if extra > 0:
        content += f" (+{extra} more, see finds.log)"
    payload = {"username": alerts.get("bot_name") or "One Piece Restock",
               "content": content.strip()[:2000], "embeds": embeds[:10],
               "allowed_mentions": {"parse": ["roles", "users", "everyone"]}}
    ok = discord_send(alerts, hook, payload)
    if ok:
        print("   (posted to Discord)")
    return ok


def desktop_beep():
    if DRY_RUN[0]:
        return
    try:
        if sys.platform.startswith("win"):
            import winsound
            winsound.MessageBeep()
        else:
            print("\a", end="", flush=True)
    except Exception:  # noqa: BLE001
        pass


def best_single_shop(finds):
    by = {}
    for f in finds:
        if f["kind"] == "Single":
            by.setdefault(f["shop"], set()).add(f["name"])
    if not by:
        return None
    shop, names = max(by.items(), key=lambda kv: len(kv[1]))
    return shop, len(names)


def report(finds, label):
    poke = [f for f in finds if f.get("game") == POKE]
    finds = [f for f in finds if f.get("game") != POKE]
    boxes = [f for f in finds if f["kind"] == "Booster box"]
    sealed = [f for f in finds if f["kind"] == "Sealed"]
    listed = [f for f in finds if f["kind"] == "New listing"]
    singles = sorted([f for f in finds if f["kind"] == "Single"],
                     key=lambda f: (not f.get("priority"), f["name"], f["price"]))
    lines = []
    if boxes:
        lines.append("BOOSTER BOXES")
        for f in sorted(boxes, key=lambda f: f["price"]):
            lines.append(f"  {f['name']}  {money(f['price'])}  @ {f['shop']} {f['note']}".rstrip())
            lines.append(f"    {f['url']}")
            if f.get("cart"):
                lines.append(f"    BUY: {f['cart']}")
            if f.get("cart_n"):
                lines.append(f"    BUY {f['cart_qty']}: {f['cart_n']}")
    if sealed:
        lines.append("OTHER SEALED")
        for f in sorted(sealed, key=lambda f: f["price"]):
            lines.append(f"  {f['name']}  {money(f['price'])}  @ {f['shop']}  ({f['note']})")
            lines.append(f"    {f['url']}")
            if f.get("cart"):
                lines.append(f"    BUY: {f['cart']}")
            if f.get("cart_n"):
                lines.append(f"    BUY {f['cart_qty']}: {f['cart_n']}")
    if listed:
        lines.append("NEW LISTINGS")
        for f in listed:
            lines.append(f"  {f['name']}  {money(f['price'])}  @ {f['shop']}  ({f['note']})")
            lines.append(f"    {f['url']}")
            if f.get("cart"):
                lines.append(f"    BUY: {f['cart']}")
    if singles:
        lines.append("SINGLES")
        for f in singles:
            star = "*" if f.get("priority") else " "
            deck = f" [{f['deck']}]" if f.get("deck") else ""
            lines.append(f" {star}{f['name']} x{f['qty']}{deck}  {price_label(f)}  @ {f['shop']}")
            lines.append(f"    {f['url']}")
            if f.get("cart"):
                lines.append(f"    BUY: {f['cart']}")
        b = best_single_shop(singles)
        carts = {c["shop"]: c for c in combined_carts(singles)}
        if b and b[1] > 1:
            tip = f"  Tip: {b[0]} has {b[1]} of these cards - one order saves shipping."
            if b[0] in carts:
                tip += f"\n    ONE CART ({money(carts[b[0]]['total'])}): {carts[b[0]]['link']}"
            lines.append(tip)
    if poke:
        lines.append("POKÉMON")
        for f in sorted(poke, key=lambda f: (f.get("section_name", ""), f["kind"] == "New listing", f["price"])):
            tag = "NEW LISTING " if f["kind"] == "New listing" else ""
            lines.append(f"  [{f.get('section_name', '')}] {tag}{f['name']}  {money(f['price'])}  @ {f['shop']}"
                         + (f"  ({f['note']})" if f.get("note") else ""))
            lines.append(f"    {f['url']}")
            if f.get("cart"):
                lines.append(f"    BUY: {f['cart']}")
    if not lines:
        return f"{label}: nothing new in stock."
    return f"{label}:\n" + "\n".join(lines)


# ---------------------------------------------------------------- snapshot, price history, events
def write_snapshot(sealed=None, singles=None, metrics=None, pokemon=None):
    """latest.json: what the last check saw, so Discord commands can answer straight away."""
    if DRY_RUN[0]:
        return
    snap = read_json(SNAPSHOT_PATH, {}) or {}
    now = time.time()
    if sealed is not None:
        finds, by_shop = sealed
        snap["sealed"] = {"ts": now, "finds": finds,
                          "listings": [l for ls in by_shop.values() for l in (ls or [])],
                          "down": sorted(n for n, ls in by_shop.items() if ls is None)}
    if singles is not None:
        snap["singles"] = {"ts": now, "finds": singles}
    if pokemon is not None and pokemon.sections and not pokemon.problem:
        prev = snap.get("pokemon") or {}
        checked = set(pokemon.sections)          # a drop-mode check may cover just one release: keep the rest
        snap["pokemon"] = {"ts": now,
                           "finds": [f for f in prev.get("finds", []) if f.get("section") not in checked] + pokemon.finds,
                           "listings": [l for l in prev.get("listings", []) if l.get("section") not in checked]
                           + pokemon.all_listings(),
                           "down": sorted({shop for (shop, _), ls in pokemon.listings.items() if ls is None})}
    snap.update(version=2, ts=now, updated=f"{datetime.now():%Y-%m-%d %H:%M:%S}")
    if metrics:
        snap["metrics"] = metrics
    atomic_write_json(SNAPSHOT_PATH, snap, indent=None, ensure_ascii=False)


HISTORY_DAYS = 180


def lowest_seen(hist, key, days=90):
    """(price, 'DD Mon') of the lowest in-stock price in the last `days` days, or None."""
    h = (hist or {}).get(key)
    if not h:
        return None
    cutoff = f"{datetime.now() - timedelta(days=days):%Y-%m-%d}"
    pts = [p for p in h.get("points", []) if p[0] >= cutoff and p[2] and p[1] > 0]
    if not pts:
        return None
    p = min(pts, key=lambda p: (p[1], p[0]))
    return p[1], datetime.strptime(p[0], "%Y-%m-%d").strftime("%d %b")


def record_history(by_shop, now=None):
    """price_history.json: one point per listing per day ([date, price, in stock]) plus a line in
    events.jsonl whenever something comes into or goes out of stock."""
    if DRY_RUN[0] or not by_shop:
        return
    now = now or datetime.now()
    day, ts = f"{now:%Y-%m-%d}", round(time.time())
    hist = read_json(HISTORY_PATH, {}) or {}
    events, changed = [], False
    for listings in by_shop.values():
        for l in listings or []:
            key = l["box_id"]
            price, avail = round(float(l.get("price") or 0), 2), bool(l.get("available"))
            h = hist.get(key)
            if h is None:
                h = hist[key] = {"name": l["name"], "shop": l["shop"], "url": l["url"], "points": [],
                                 "avail": avail, "since": ts, "first": ts}     # v2.4.1: when first seen, for /missed
                changed = True
            elif h.get("avail") != avail:
                events.append({"t": ts, "event": "in_stock" if avail else "sold_out", "id": key, "name": l["name"],
                               "shop": l["shop"], "price": price, "was": round(ts - h.get("since", ts))})
                h["avail"], h["since"] = avail, ts
                changed = True
            pts = h["points"]
            if pts and pts[-1][0] == day:
                p = pts[-1]
                if avail and (not p[2] or price < p[1]):
                    p[1], p[2] = price, True
                    changed = True
                elif not avail and not p[2] and p[1] != price:
                    p[1] = price
                    changed = True
            else:
                pts.append([day, price, avail])
                del pts[:-400]
                changed = True
            if h.get("seen") != day:
                h["seen"] = day
                changed = True
    cutoff = f"{now - timedelta(days=HISTORY_DAYS):%Y-%m-%d}"
    for k in [k for k, h in hist.items() if h.get("seen", "") < cutoff]:
        hist.pop(k)
        changed = True
    if changed:
        atomic_write_json(HISTORY_PATH, hist, indent=None, ensure_ascii=False)
    log_events(events)


def log_events(events):
    if events and not DRY_RUN[0]:
        append_text(EVENTS_PATH, "".join(json.dumps(e, ensure_ascii=False) + "\n" for e in events), 2_000_000)


UPTIME_KEEP_DAYS = 120


def mark_uptime(now=None, copy=None):
    """v2.19: note that this copy finished a check in this hour (UTC). uptime.json holds one 24-character
    line per day per copy ("1" = at least one check that hour), so it changes at most once an hour and the
    cloud copy's commits stay quiet. /scorecard turns it into "checking X% of hours" and the longest gap."""
    if DRY_RUN[0]:
        return False
    now = time.time() if now is None else now
    copy = copy or ("cloud" if IN_ACTIONS else "pc")
    day = time.strftime("%Y-%m-%d", time.gmtime(now))
    hour = int(now // 3600) % 24
    data = read_json(UPTIME_PATH, {}) or {}
    if not isinstance(data, dict):
        data = {}
    days = data.get(copy)
    if not isinstance(days, dict):
        days = {}
    line = str(days.get(day) or "").ljust(24, "0")[:24]
    if line[hour] == "1":
        return False
    days[day] = line[:hour] + "1" + line[hour + 1:]
    for old in sorted(days)[:-UPTIME_KEEP_DAYS]:
        days.pop(old, None)
    data[copy] = days
    data["v"] = 1
    try:
        atomic_write_json(UPTIME_PATH, data, indent=1, sort_keys=True)
    except OSError as e:
        print(f"   ! couldn't save uptime.json ({redact(e)})")
        return False
    return True


def copies_health(cfg, now=None, remote=True):
    """v2.22: one line per copy for /status: hours checked in out of the last 24 whole hours, the version, and
    when it was last heard. Reads this copy's uptime.json and, for the other copy, the one in the GitHub repo
    (the cloud copy writes both rows there, so the PC's health can be seen from anywhere)."""
    now = time.time() if now is None else now
    local = read_json(UPTIME_PATH, {}) or {}
    other = (repo_json(cfg, "uptime.json", max_age=600) or {}) if remote else {}
    far = (repo_json(cfg, "status.json", max_age=600) or {}) if remote else {}
    end = int(now // 3600)
    lines = []
    for name, label in (("pc", "PC"), ("cloud", "Cloud")):
        hours = set()
        for src in (local, other):
            days = src.get(name) if isinstance(src, dict) else None
            for day, line in (days or {}).items() if isinstance(days, dict) else ():
                try:
                    base = calendar.timegm(time.strptime(day, "%Y-%m-%d")) // 3600
                except (TypeError, ValueError):
                    continue
                hours |= {base + h for h, c in enumerate(str(line)[:24]) if c == "1"}
        mine = name == ("cloud" if IN_ACTIONS else "pc")
        version = VERSION if mine else (str(far.get("pc_version") or "") if name == "pc" and isinstance(far, dict) else "")
        if not hours:
            lines.append(f"{label}: no record yet")
            continue
        up = len(hours & set(range(end - 24, end)))
        last = max(hours)
        ago = end - last
        heard = "this hour" if ago <= 0 else "last hour" if ago == 1 else f"{ago} h ago"
        warn = " ⚠️" if ago > 2 else ""
        lines.append(f"{label}" + (f" v{version}" if version else "") + f": checked in {up} of the last 24 hours · "
                     f"last heard {heard}{warn}" + (" (this one)" if mine else ""))
    return lines


def read_events(days=30):
    cutoff = time.time() - days * 86400
    out = []
    for path in (EVENTS_PATH + ".1", EVENTS_PATH):
        try:
            with open(path, encoding="utf-8") as fh:
                for line in fh:
                    try:
                        e = json.loads(line)
                    except ValueError:
                        continue
                    if e.get("t", 0) >= cutoff:
                        out.append(e)
        except OSError:
            continue
    return out


# ---------------------------------------------------------------- daily recap
def _lines(items, limit=8):
    out = "\n".join(items[:limit])
    if len(items) > limit:
        out += f"\n…and {len(items) - limit} more"
    return out[:1020] or "-"


def _short(name, n=60):
    name = name or "(no name)"
    return name if len(name) <= n else name[:n - 1] + "…"


def link_text(name, n=60):
    """A shop title for inside a Discord [link](...): square brackets (Elemental's '[Romance Dawn]') become
    round ones, so a title cut short can't leave a stray '[' that breaks the link."""
    return _short(str(name or "").replace("[", "(").replace("]", ")"), n)


def run_recap(cfg, now=None, post=True, save=True):
    """One Discord post summing up the day: what's buyable within your limits, price moves and
    new listings since yesterday's recap, what's coming up, and shops that are down.
    Returns the embed (the /recap command replies with it instead of posting)."""
    now = now or datetime.now()
    print(f"\n=== Daily recap - {now:%a %d %b %Y %I:%M %p} ===")
    (box_finds, by_shop), singles, poke = run_checks_all(cfg, True, True,
                                                          bool(pokemon_watch and pokemon_watch.enabled(cfg)))
    if ebay_watch:
        singles += ebay_watch.check(cfg, {}, force=True).finds

    # today's snapshot: every box / watched listing (in stock or not) plus in-stock singles
    snap = {}
    for listings in by_shop.values():
        for l in listings or []:
            snap[l["id"]] = {"name": l["name"], "shop": l["shop"], "price": round(l["price"], 2),
                             "available": l["available"], "url": l["url"]}
    for f in singles:
        snap[f["id"]] = {"name": f["name"], "shop": f["shop"], "price": round(f["price"], 2),
                         "available": True, "url": f["url"]}
    prev_file = read_json(RECAP_PATH, None)
    if isinstance(prev_file, dict):
        prev = prev_file.get("snapshot", {})
    else:
        remote = repo_json(cfg, "recap.json")       # the PC copy compares with the cloud's last recap
        prev = remote.get("snapshot") if isinstance(remote, dict) else None

    fields = []
    # 1. buyable now within your limits
    order = {"Booster box": 0, "Sealed": 1, "Single": 2}
    buy = sorted(box_finds + singles, key=lambda f: (order[f["kind"]], not f.get("priority"), f["price"]))
    icon = {"Booster box": "📦", "Sealed": "🎁", "Single": "🃏"}
    lines = [f"{icon[f['kind']]} [{_short(f['name'])}]({f.get('cart') or f['url']}) **{price_label(f)}** · {f['shop']}"
             for f in buy]
    for c in combined_carts(singles):
        lines.insert(0, f"🧺 [One cart at {c['shop']}: {c['n']} cards]({c['link']}) **{money(c['total'])}**")
    fields.append({"name": f"🛒 Buyable now within your limits ({len(buy)})",
                   "value": _lines(lines) if lines else "Nothing on your list is in stock under your max right now."})
    if poke is not None and poke.sections and not poke.problem:
        pk = sorted(poke.finds, key=lambda f: (f.get("section_name", ""), f["price"]))
        pl = [f"{pokemon_watch.TYPE_ICON.get(f.get('ptype'), '⚡')} [{_short(f['name'])}]({f.get('cart') or f['url']}) "
              f"**{money(f['price'])}** · {f['shop']}" for f in pk]
        fields.append({"name": f"⚡ Pokémon within your max ({len(pl)})",
                       "value": _lines(pl, 6) if pl else "Nothing from the watched Pokémon releases is in stock at or "
                                                         "under your max right now."})

    # 2. price moves, restocks and new listings since the last recap
    if prev is not None:
        moves, back, new = [], [], []
        for k, v in snap.items():
            p = prev.get(k)
            if not p:
                new.append(f"[{_short(v['name'])}]({v['url']}) {money(v['price'])} · {v['shop']}")
                continue
            if v["available"] and not p.get("available"):
                back.append(f"[{_short(v['name'])}]({v['url']}) {money(v['price'])} · {v['shop']}")
            if p.get("price") and v["price"] and abs(v["price"] - p["price"]) >= 1:
                pct = (v["price"] - p["price"]) / p["price"] * 100
                if abs(pct) >= RECAP_MOVE_PCT:
                    moves.append((pct, f"{'📉' if pct < 0 else '📈'} [{_short(v['name'], 50)}]({v['url']}) "
                                       f"{money(p['price'])} → **{money(v['price'])}** ({pct:+.0f}%) · {v['shop']}"))
        moves.sort(key=lambda m: m[0])           # biggest drops first
        fields.append({"name": "💸 Price changes since yesterday",
                       "value": _lines([m[1] for m in moves]) if moves else "No moves of 5% or more."})
        if back:
            fields.append({"name": "🔁 Back in stock", "value": _lines(back)})
        if new:
            fields.append({"name": "🆕 Newly listed", "value": _lines(new)})
    else:
        fields.append({"name": "💸 Price changes", "value": "First recap: price changes start showing from tomorrow."})

    # 3. market value picks from the ledger, if they've been shared with the bot
    try:
        picks = load_picks_file(cfg) or {}
        if isinstance(picks, dict):
            picks = picks.get("picks", [])
        pl = [f"⭐ [{_short(x['name'])}]({x.get('url', '')}) **{money(float(x['price']))}** · {x.get('shop', '')}"
              + (f" · {x['note']}" if x.get("note") else "") for x in picks if x.get("name") and x.get("price")
              and not is_owned_pick(cfg, x.get("name"), x.get("url", ""))]
        if pl:
            fields.append({"name": "📊 Worth a look (vs US market)", "value": _lines(pl, 6)})
    except Exception:  # noqa: BLE001
        pass

    # 4. coming up: releases and drop windows in the next two weeks
    soon = []
    for r in cfg.get("releases", DEFAULT_RELEASES) or []:
        try:
            d = datetime.strptime(r["date"], "%Y-%m-%d")
        except (KeyError, ValueError, TypeError):
            continue
        days = (d.date() - now.date()).days
        if 0 <= days <= RECAP_DAYS_AHEAD:
            soon.append((d, f"📅 **{d:%a %d %b}** {r['name']}" + (" (today!)" if days == 0 else f" (in {days} days)")))
    if pokemon_watch:
        try:
            soon += pokemon_watch.short_calendar(cfg, now, RECAP_DAYS_AHEAD)
        except Exception as e:  # noqa: BLE001
            print(f"   ! Pokémon release dates skipped ({e})")
    for w in parse_windows(cfg):
        if now < w["end"] and (w["start"] - now).days <= RECAP_DAYS_AHEAD:
            soon.append((w["start"], f"🚨 Drop mode: {w['name']}, {w['start']:%a %d %b %I:%M %p}"))
    soon.sort(key=lambda x: x[0])
    fields.append({"name": f"🗓️ Next {RECAP_DAYS_AHEAD} days",
                   "value": _lines([x[1] for x in soon]) if soon else "No releases in the next two weeks."})

    # 5. shops the bot can't see
    down = load_status().get("shop_down", [])
    if down:
        names = shop_names(cfg)
        fields.append({"name": "⚠️ Not loading", "value": ", ".join(names.get(h, h) for h in down)})

    alerts = cfg.get("alerts") or {}
    ledger = alerts.get("ledger_url") or cfg.get("ledger_url")
    embed = {"title": f"☀️ Daily recap · {now:%A %d %B}", "color": 0xE9C46A, "fields": fields[:25]}
    if ledger:
        embed["description"] = f"Full market report (US prices, PSA, movers): [Grand Line Ledger]({ledger})"
        embed["url"] = ledger
    fit_embed(embed)
    hook = alerts.get("discord_webhook_recap") or alerts.get("discord_webhook_status") or \
        alerts.get("discord_webhook_boxes") or alerts.get("discord_webhook")
    for fld in fields:
        print(f"\n{fld['name']}\n{fld['value']}")
    if hook and post and not DRY_RUN[0]:
        payload = {"username": alerts.get("bot_name") or "One Piece Restock", "embeds": [embed],
                   "allowed_mentions": {"parse": []}}
        if discord_send(alerts, hook, payload):
            print("\n   (recap posted to Discord)")
        else:
            print("\n   ! recap post failed")
    if save:
        atomic_write_json(RECAP_PATH, {"date": f"{now:%Y-%m-%d}", "snapshot": snap}, indent=1)
        write_snapshot((box_finds, by_shop), singles, None, poke)
    return embed


EMBED_TOTAL_MAX = 5900          # Discord refuses an embed whose title + fields add up to more than 6,000 characters


def fit_embed(embed, limit=EMBED_TOTAL_MAX):
    """Shorten the longest field values (whole lines at a time) until the embed fits Discord's limit."""
    def size():
        return (len(embed.get("title", "")) + len(embed.get("description", ""))
                + sum(len(f["name"]) + len(f["value"]) for f in embed.get("fields", [])))
    while size() > limit:
        f = max(embed.get("fields", []), key=lambda f: len(f["value"]), default=None)
        if f is None or len(f["value"]) < 80:
            break
        lines = f["value"].split("\n")
        if len(lines) > 2:
            f["value"] = "\n".join(lines[:-2] + ["…"])
        else:
            f["value"] = f["value"][: len(f["value"]) // 2] + "…"
    return embed


# ---------------------------------------------------------------- main
IN_ACTIONS = bool(os.environ.get("GITHUB_ACTIONS"))


def sweep_waits(sweep_due, all_pokemon, loop, drop, everything):
    """v2.35: the release-code sweep and every Pokémon search are about 100 requests each, mostly to the same Shopify
    shops. On 20 Nov 2026 they ran together and every shop refused. Outside a drop window the sweep goes next check."""
    return bool(sweep_due and all_pokemon and loop and not drop and not everything)


def run_once(cfg, args, drop=None):
    stamp = datetime.now().strftime("%a %d %b %Y %I:%M:%S %p")
    status = load_status()
    begin_check(cfg, status, drop, skip_down=not args.all)
    if HTTP.guard:
        HTTP.guard.shares["low"] = LISTS_FIRST if status.get("drops_waiting") and not drop else retailer_guard.SHARES["low"]
    tag = f" [DROP MODE: {drop['name']}]" if drop else ""
    print(f"\n=== One Piece restock check - {stamp}{tag} ===")
    loop = getattr(args, "loop", None)
    only_poke = bool(getattr(args, "pokemon", False))
    games = set(drop.get("games") or [ONE_PIECE]) if drop else set()
    op_drop = drop if (drop and ONE_PIECE in games) else None      # a Pokémon-only window leaves One Piece alone
    do_sealed = not args.singles and not only_poke
    do_singles = not args.sealed and not only_poke and not (op_drop and op_drop["sealed_only"])
    if do_sealed and drop and not op_drop and loop and not args.all:
        # a Pokémon drop window runs the loop every minute: One Piece boxes stay at their normal pace
        if time.time() - float(status.get("sealed_ts", 0) or 0) < loop * 60 - 20:
            do_sealed = False
    every = _num(cfg.get("singles_every_minutes", SINGLES_EVERY_DEFAULT)) or 0
    if do_singles and not args.singles and every > 0 and loop and not args.all:
        if time.time() - float(status.get("singles_ts", 0) or 0) < every * 60 - 20:
            do_singles = False         # boxes this time; singles when they're due
    poke_on = bool(pokemon_watch) and not args.sealed and not args.singles and pokemon_watch.enabled(cfg)
    poke_only, poke_more = None, False
    if poke_on and loop and not args.all:
        # v2.35.1: a round that didn't fit in one check's allowance carries on in the next, before a new one starts
        poke_more = bool(status.get("pokemon_left")) and not drop
        due = poke_more or time.time() - float(status.get("pokemon_ts", 0) or 0) >= pokemon_watch.every_minutes(cfg) * 60 - 20
        if drop and POKE in games:
            if not due and drop.get("sections"):
                poke_only = set(drop["sections"])      # the releases out today every minute; the rest when due
        elif not due:
            poke_on = False
    do_sweep = False
    if do_sealed and cfg.get("sweep", True):
        gap = _num(cfg.get("sweep_every_minutes"))
        gap = SWEEP_DROP_EVERY if op_drop else (SWEEP_EVERY_DEFAULT if gap is None else gap)
        do_sweep = args.all or time.time() - float(status.get("sweep_ts", 0) or 0) >= gap * 60 - 20
    if do_sweep and poke_more:
        poke_on = False                 # half a round is waiting: the sweep goes now and the rest next check
    if sweep_waits(do_sweep, poke_on and poke_only is None, loop, drop, args.all):
        do_sweep = False
    if do_sealed:
        print(" checking booster boxes and sealed..." + (" (+ release-code sweep)" if do_sweep else ""))
    if do_singles:
        print(" checking singles...")
    if poke_on:
        print(" checking Pokémon..." + (f" ({', '.join(sorted(poke_only))})" if poke_only else ""))
    extra = {"sweep": True} if do_sweep else {}
    if poke_more and poke_on:
        extra["poke_done"] = set(status.get("pokemon_done") or ())
    sealed_res, singles, poke = run_checks_all(cfg, do_sealed, do_singles, poke_on, poke_only, **extra)
    finds, listed, known = [], [], None
    box_finds, by_shop = sealed_res if sealed_res else ([], {})
    finds += box_finds
    if fast_lane:      # v2.6: what the fast lane checks every 15 s until the next full check
        fast_lane.update_targets(sys.modules[__name__], cfg, drop, by_shop if do_sealed else None)
    if do_sealed and loop:
        status["sealed_ts"] = round(time.time())
    if do_sweep:
        status["sweep_ts"] = round(time.time())
    if do_sealed and cfg.get("new_listings", True):
        known = load_known()
        listed = new_listings(by_shop, known, box_finds, status.setdefault("pages_seen", {}),
                              swept=set(SWEPT) if do_sweep else ())
        if cfg.get("history", True):     # v2.4: a listed sealed product's pre-order / stock just opened
            listed += opened_listings(by_shop, {l["box_id"] for l in listed} | {f["id"] for f in box_finds})
            if not args.all:                 # v2.25: a box back in stock above your max: posted, but quietly
                listed += restocked_over_max(cfg, by_shop, status,
                                             {l["box_id"] for l in listed} | {f["id"] for f in box_finds})
        listed = quieten(cfg, listed, status)              # v2.26: Japanese boxes and over-retail shops: no ping
    alerts = cfg.get("alerts") or {}
    poke_ok, poke_secs, poke_shops, intro = set(), set(), set(), []
    if poke is not None and not poke.problem:
        poke_ok = poke.ok_pairs
        poke_secs = set(poke.sections)
        poke_shops = {shop for shop, _ in set(poke.listings) | poke.skipped}    # every shop asked, answered or not
        finds += poke.finds
        if cfg.get("new_listings", True):
            known = load_known() if known is None else known
            listed += pokemon_watch.new_listings(poke, known, {f["id"] for f in poke.finds})
        if loop and poke_only is None:
            if not poke_more:
                status["pokemon_ts"] = round(time.time())
            status["pokemon_left"] = len(poke.waiting)
            status["pokemon_done"] = sorted(f"{a}|{b}" for a, b in (set(poke.listings) | poke.skipped) - poke.waiting) \
                if poke.waiting else []
        if not args.all:
            # a release channel that's just been set up gets one post listing everything the shops have,
            # instead of a separate alert for each of them (by the PC copy; the cloud copy just notes it)
            intro = pokemon_watch.intro_posts(cfg, poke, status, alerts)
            if heartbeat_role(cfg) == "listen":
                for slug, _, _ in intro:
                    pokemon_watch.mark_intro(status, slug)
                intro = []
    ebay = None
    if do_singles:
        finds += singles
        if loop:
            status["singles_ts"] = round(time.time())
        if ebay_watch:
            ebay = ebay_watch.check(cfg, status, force=args.all)
            finds += ebay.finds
    links = None
    if link_watch and not only_poke:                 # /watch links: every check, they're few and cheap
        links = link_watch.check(cfg, fetch=lambda u: HTTP.fetch(u, tries=2))
        for f in links.finds:                        # v2.26: links the scorecard added by itself are quiet,
            if f.get("auto") and not (is_box_title(f.get("name")) and (f.get("price") or 0) >= BOX_MIN_PRICE
                                      and f["price"] <= cfg["sealed"]["max_price"]):
                f["soft"] = True                     # unless it's a booster box at or under your max
        finds += links.finds
        link_watch.remember(status, links)

    state = load_state()
    rs = repeat_settings(cfg)
    recent = status.setdefault("recent_alerts", {})
    show = finds if args.all else new_only(finds, state, recent, rs=rs)
    show = show + listed
    if fast_lane:
        fast_lane.add_qty_links(cfg, show)
    if intro:
        new_sections = {slug for slug, _, _ in intro}
        show = [f for f in show if not (f.get("game") == POKE and f.get("section") in new_sections)]
    text = report(show, "Everything currently matching" if args.all else "New since last check")
    print("\n" + text)

    # remember what's in stock now (items that sold out drop off, so a restock counts as new).
    # Keep entries for whatever this run didn't check (e.g. singles during drop mode, a shop that failed).
    checked = {"Booster box"} if do_sealed else set()
    if do_singles:
        checked.add("Single")

    def forget(k):
        if k.startswith(("box|", "sealed|")):
            return "Booster box" in checked
        if k.startswith("card|"):
            return "Single" in checked
        if k.startswith("ebay|"):
            return ebay is not None and ebay.ran
        if k.startswith("watch|"):
            # read fine just now (so a sold-out link alerts again when it's back), or no longer watched;
            # a page that failed to load keeps its place, so a hiccup doesn't cause a repeat alert
            if links is None:
                return False
            r = links.readings.get(k.split("|", 1)[1])
            return r is None or bool(r.get("ok"))
        if k.startswith("poke|"):
            parts = k.split("|", 3)
            if len(parts) != 4:
                return False
            slug, shop = parts[1], parts[2]
            # checked just now, or a shop that's no longer on the Pokémon list
            return (shop, slug) in poke_ok or (slug in poke_secs and shop not in poke_shops)
        return False

    kept = {k: v for k, v in state.items() if not forget(k)}
    # v2.10.2: keep the price it was last alerted at (unless it went up), so slow cents-a-day drift
    # doesn't re-alert; only a real drop from the alerted price does
    shown_ids = {f["id"] for f in show}
    for f in finds:
        prev = state.get(f["id"])
        keep_prev = f["id"] not in shown_ids and isinstance(prev, (int, float))
        kept[f["id"]] = prev if keep_prev else f["price"]

    role = heartbeat_role(cfg)
    pc_seen = pc_last_seen(cfg) if role == "listen" else None
    pc_on = pc_seen is not None
    pc_poke = pc_on and PC_INFO["pokemon"]        # the PC copy says it posts Pokémon alerts itself
    poke_live = bool(pokemon_watch and pokemon_watch.hooks(alerts))

    def pc_does(f):
        """Cloud copy: the PC copy is on and posts this one itself."""
        return pc_on and (f.get("game") != POKE or pc_poke)

    # status posts: shop health, and (cloud copy) the PC going quiet or coming back
    if not IN_ACTIONS:         # the cloud copy commits status.json; keep it free of per-run noise
        status["last_check"] = f"{datetime.now():%Y-%m-%d %H:%M:%S}"
        status["last_found"] = len(finds)
        if fast_lane:
            status["fast_lane"] = dict(fast_lane.STATUS)
    mark_uptime()
    if role == "listen":           # v2.22: the cloud copy writes down what it heard from the PC copy
        for hour in sorted(PC_HEALTH["hours"]):
            mark_uptime(now=hour, copy="pc")
        if PC_HEALTH["version"] and status.get("pc_version") != PC_HEALTH["version"]:
            status["pc_version"] = PC_HEALTH["version"]
    posts = shop_health(cfg, status)
    posts += refused_shops(cfg, status)                 # v2.27
    posts += shopify_rest_posts(status)                 # v2.28
    if role == "listen":
        behind = pc_behind_post(status, pc_on)          # v2.27
        if behind:
            posts.append(behind)
    for name, saved in RESTORED:
        posts.append((f"🩹 **{name} was damaged**, so the bot loaded its last good copy (saved {saved:%d %b %I:%M %p}) "
                      f"and carried on. The damaged file is kept as {name}.damaged in case you want to look at it.",
                      AMBER))
    RESTORED.clear()
    if ebay_watch:
        msg = ebay_watch.status_message(status, ebay)
        if msg:
            posts.append(msg)
    if poke is not None:
        posts += pokemon_status_posts(cfg, status, poke)
    if onepiece_instore and not args.all:
        posts += onepiece_status_posts(cfg, status)
    if role == "listen":
        before = status.get("pc_on")
        if before is True and not pc_on:
            posts.append(("🖥️ Your PC copy has gone quiet (off or asleep). The **cloud copy** is posting alerts now.", BLUE))
        elif before is False and pc_on:
            post_status(cfg, "🖥️ Your PC copy is back on and posting alerts. The cloud copy is going quiet.", BLUE)
        status["pc_on"] = pc_on
    if not pc_on:            # while the PC is on, it reports these itself
        for msg, color in posts:
            post_status(cfg, msg, color)
    if CONFIG_WARNINGS:
        print("   ! config.json: " + "; ".join(CONFIG_WARNINGS))
    if do_singles or (status.get("drops_waiting") and loop and not drop and not only_poke):
        try:            # the 6-hourly price drops: never let them get in the way of restock alerts
            drops = run_price_drops(cfg, status, show_all=args.all, role=role, pc_on=pc_on)
            if args.all and drops is not None:
                ds = drops_settings(cfg)
                print("\n" + drops_report(drops, ds["every_hours"], ds["min_pct"]))
        except Exception as e:  # noqa: BLE001
            print(f"   ! price drops skipped this check ({redact(e)})")
    if deal_finder and do_singles and role != "listen" and not args.all:
        try:            # v2.12: eBay deals, PC copy only; never in the way of restock alerts
            deal_finder.run(sys.modules[__name__], cfg)
        except Exception as e:  # noqa: BLE001
            print(f"   ! deal finder skipped this check ({redact(e)})")
    poke_posted = pokemon_posts(cfg, status, intro, role, pc_poke) if not args.all else []
    op_posted = onepiece_posts(cfg, status, role, pc_on) if not args.all else []

    deliver, from_held = [], False
    if show and not args.all:
        deliver = [f for f in show if not pc_does(f)]
        if len(deliver) < len(show):
            print("   (your PC copy is on and posts these itself - cloud copy staying quiet)")
    if role == "listen":
        # Hold what we saw while the PC was on. Once the PC checks in after we first saw something,
        # it has posted it. If the PC goes quiet first, post what it may have missed.
        held = status.get("held") or {}
        nowts = time.time()
        for f in show if not args.all else []:
            if pc_does(f):
                held.setdefault(f["id"], {"t": int(nowts), "f": f})
        in_stock = {f["id"] for f in finds}
        looked = {"Single": do_singles, "Booster box": do_sealed, "Sealed": do_sealed}

        def was_looked(f):
            if f.get("game") == POKE:
                return (f.get("shop"), f.get("section")) in poke_ok and f.get("kind") != "New listing"
            return looked.get(f.get("kind"), False)

        for k, v in list(held.items()):
            f = v.get("f") or {}
            if v.get("t", 0) <= (pc_seen or 0) or nowts - v.get("t", 0) > 6 * 3600 or \
                    (was_looked(f) and k not in in_stock):
                held.pop(k)
        have = {f["id"] for f in deliver}
        extra = [v["f"] for k, v in held.items() if k not in have and not pc_does(v.get("f") or {})]
        deliver += extra
        from_held = bool(extra)
        status["held"] = held
    if not poke_live and deliver:
        # no Pokémon channels yet: remembered as seen, but not posted, pushed or logged anywhere
        deliver = [f for f in deliver if f.get("game") != POKE]

    undelivered = set()
    if deliver and not args.all:
        desktop_beep()
        if auto_buy and role != "listen":      # v2.11: before the alert goes out, so it can say "auto-buying"
            try:
                auto_buy.offer(sys.modules[__name__], cfg, [f for f in deliver if not f.get("soft")])
            except Exception as e:  # noqa: BLE001
                print(f"   ! auto-buy skipped ({redact(e)})")
        if fast_lane:
            fast_lane.desk_open(sys.modules[__name__], deliver)
        dtext = text if deliver == show else report(deliver, "New since the PC copy went quiet" if from_held
                                                    else "New since last check")
        append_text(LOG_PATH, f"\n--- {stamp} ---\n{dtext}\n")
        title = finds_title(deliver)
        loud = [f for f in deliver if not f.get("soft")]       # v2.25: quiet restocks never ping or push
        ping = bool(loud) and ping_allowed(cfg, loud)
        if ping:
            push_phone(cfg, finds_title(loud), (dtext if len(loud) == len(deliver) else
                                                report(loud, "New since last check"))[:3500])
        # boxes first, then new listings, then priority singles, so the important ones fill the first message
        order = {"Booster box": 0, "Sealed": 1, "New listing": 2, "Single": 3}
        ordered = sorted(deliver, key=lambda f: (order.get(f["kind"], 4), not f.get("priority"), f["price"]))
        if (any(alerts.get(k) for k in ("discord_webhook", "discord_webhook_boxes", "discord_webhook_singles"))
                or (pokemon_watch and pokemon_watch.hooks(alerts))) and not DRY_RUN[0]:
            _, delivered = push_discord_detailed(cfg, title, dtext, ordered, ping=ping)
            undelivered = {f["id"] for f in ordered} - delivered
        if role == "listen":
            for f in deliver:
                if f["id"] not in undelivered:
                    status.get("held", {}).pop(f["id"], None)
        # v2.4.1: when each alert went out, so /missed can say whether the bot was first or late
        log_events([{"t": round(time.time()), "event": "alert", "id": f["id"], "kind": f.get("kind"),
                     "name": f.get("name"), "shop": f.get("shop"), "url": f.get("url"), "price": f.get("price"),
                     "copy": "cloud" if role == "listen" else "pc"}
                    for f in deliver if f["id"] not in undelivered and f.get("url")])
        remember_alerts(recent, [f for f in deliver if f["id"] not in undelivered])
        if feed_post and role != "listen" and not DRY_RUN[0]:
            # v2.33: shop stock anyone can buy also goes to the app's public Restocks feed (boxes, sealed, buyable
            # new listings; One Piece only; never shops that are refusing the bot). In the background, so a slow
            # answer from the app never holds up the next check. feed_post never raises.
            refused_hosts = set((status.get("shop_refused") or {}).keys())
            outgoing = [f for f in deliver if f["id"] not in undelivered and f.get("game") != POKE
                        and urllib.parse.urlsplit(str(f.get("url") or "")).hostname not in refused_hosts]
            if outgoing:
                feed_post.remember(status.setdefault("feed_live", {}), feed_post.rows_for(outgoing), time.time())   # v2.36

                def _to_app(items=outgoing):
                    n = feed_post.post(cfg, items, ())
                    if n:
                        print(f"   app feed: {n} restock(s) posted")
                threading.Thread(target=_to_app, daemon=True).start()
    if feed_post and do_sealed and by_shop and role != "listen" and not DRY_RUN[0]:
        n = feed_post.sync(cfg, status, by_shop, time.time())       # v2.36: what's still there, and what has sold out
        if n:
            print(f"   app feed: {n} post(s) brought up to date")
    if role == "send":
        send_heartbeat(cfg, force=(bool(deliver) and not undelivered) or bool(poke_posted) or bool(op_posted),
                       status=status)
    if undelivered:
        # not marked as seen, so the next check tries again (a doubled alert beats a missed one)
        for k in undelivered:
            kept.pop(k, None)
        if known is not None:
            for f in deliver:
                if f["id"] in undelivered and f["kind"] == "New listing":
                    keys = ((pokemon_watch.known_key(f["shop"], f.get("section")),) if f.get("game") == POKE
                            else tuple(known_key(f["shop"], g) for g in KNOWN_SUFFIX))
                    for shop in keys:
                        if shop in known and f["id"] in known[shop]:
                            known[shop].remove(f["id"])
        print(f"   ! {len(undelivered)} alert(s) didn't reach Discord - they'll go out next check")

    metrics = run_metrics()
    if netguard:
        netguard.flush_notices(_me(), cfg)      # v2.16: one #bot-status notice for shops that asked for human verification
    if flip and not IN_ACTIONS:
        try:                                    # v2.22: keep the PC's copy of the daily market prices current
            flip.refresh(_me(), cfg)
        except Exception as e:  # noqa: BLE001
            print(f"   ! market prices not refreshed ({redact(e)})")
    if rehearsal and do_sealed and by_shop and not drop and not DRY_RUN[0]:
        try:                                    # v2.21: readiness card a few hours before a drop window
            rehearsal.maybe_post(_me(), cfg, status, by_shop)
        except Exception as e:  # noqa: BLE001
            print(f"   ! drop rehearsal skipped ({redact(e)})")
    if not DRY_RUN[0]:
        discord_health(cfg, status)
        save_state(kept)
        if known is not None:
            save_known(known)
        status["robots"] = {h: e for h, e in HTTP.robots.items() if time.time() - e.get("t", 0) < 7 * 86400}
        status["page_hints"] = {u: n for u, n in PAGE_HINTS.items() if n > 1}
        if not IN_ACTIONS:
            status["last_run"] = metrics
        save_status(status)
        write_snapshot(sealed_res if do_sealed else None, singles if do_singles else None, metrics, poke)
        if cfg.get("history", True):
            hist_src = dict(by_shop) if do_sealed else {}
            if poke is not None and not poke.problem:
                for (shop, slug), ls in poke.listings.items():
                    hist_src[f"pokemon|{shop}|{slug}"] = ls
            if hist_src:
                record_history(hist_src)
    print(f"   (checked in {metrics['secs']:.1f}s · {metrics['requests']} requests, "
          f"{metrics['new_connections']} new connections"
          + (f" ({metrics['reused']} reused)" if metrics.get("reused") else "") + f", {metrics['kb_wire']} KB"
          + (f", skipped {len(metrics['skipped_hosts'])} down shop(s)" if metrics["skipped_hosts"] else "") + ")")
    sp = metrics.get("shopify") or {}
    if sp.get("on") and (sp.get("front") or sp.get("background")):
        print(f"   Shopify shops: {sp['front']} front + {sp['background']} background requests, waited "
              f"{sp['waited_s']:.0f}s in all, {sp['held']} singles held, slowed {sp['slowed']}x "
              f"(pace now {sp['pace']}/s)")
    if sp.get("rest_left"):
        print(f"   Shopify shops are being rested for another {sp['rest_left'] // 60 + 1} min "
              f"({sp.get('rested', 0)} requests not sent)")


def finds_title(finds):
    """'One Piece: 2 new find(s), 1 box(es) · Pokémon: 3 new' for the phone push and the log."""
    op = [f for f in finds if f.get("game") != POKE]
    pk = [f for f in finds if f.get("game") == POKE]
    parts = []
    if op:
        n_box = sum(1 for f in op if f["kind"] in ("Booster box", "Sealed"))
        n_new = sum(1 for f in op if f["kind"] == "New listing")
        parts.append(f"One Piece: {len(op)} new find(s)" + (f", {n_box} box(es)" if n_box else "")
                     + (f", {n_new} new listing(s)" if n_new else ""))
    if pk:
        n_new = sum(1 for f in pk if f["kind"] == "New listing")
        parts.append(f"Pokémon: {len(pk)} new" + (f" ({n_new} new listing(s))" if n_new else ""))
    return " · ".join(parts) or "No new finds"


def pokemon_status_posts(cfg, status, poke):
    """(text, colour) status posts about the Pokémon watch: on (quietly, or live) and problems."""
    posts = []
    alerts = cfg.get("alerts") or {}
    prob = poke.problem or ""
    if prob != status.get("pokemon_problem", ""):
        if prob:
            posts.append((f"⚠️ **The Pokémon check hit a snag**, so Pokémon is skipped until it's sorted (One Piece "
                          f"checks carry on): `{redact(prob)[:250]}`", AMBER))
        elif status.get("pokemon_problem"):
            posts.append(("✅ The Pokémon check is working again.", GREEN))
        status["pokemon_problem"] = prob
    if prob or not poke.sections:
        return posts
    live = bool(pokemon_watch.hooks(alerts))
    now_state = "live" if live else "quiet"
    if status.get("pokemon_state") != now_state:
        status["pokemon_state"] = now_state
        pc = pokemon_watch.settings(cfg)
        names = ", ".join(s["name"] for s in pc["sections"] if s["enabled"] and s["queries"])
        n = len(pokemon_watch.shops(cfg, _me(), pc))
        if live:
            posts.append((f"⚡ **Pokémon alerts are live**: {names} at {n} shops. New listings, pre-orders and stock "
                          f"at or under your max go to each release's channel; release-day posts go to "
                          f"#pokemon-in-store.", GREEN))
        else:
            posts.append((f"⚡ **Pokémon watch is on, quietly.** It's checking {n} shops for {names}, but won't post "
                          f"anything until the Pokémon channels exist. Set them up with `/pokemon setup` in Discord "
                          f"(or add_pokemon_channels.bat on the PC).", BLUE))
    return posts


def pokemon_posts(cfg, status, intro, role=None, pc_posts_pokemon=False):
    """Release-day posts in #pokemon-in-store, and the first post in a newly set-up release channel
    (intro is always empty on the cloud copy). Returns the keys of the release-day posts made.

    Hand-off between the copies: the PC copy says in its "I'm on" message which release-day posts it
    made; the cloud copy marks those as done, waits while the PC copy posts Pokémon itself, and posts
    them when the PC is off. The PC copy skips any the cloud copy already posted (the repo's status.json)."""
    if not pokemon_watch:
        return []
    alerts = cfg.get("alerts") or {}
    name = pokemon_watch.bot_name(alerts)
    for slug, hook, emb in intro:
        if DRY_RUN[0]:
            print(f"   [dry run] would post the first {slug} channel post: {emb['title']}")
        elif discord_send(alerts, hook, {"username": name, "embeds": [emb], "allowed_mentions": {"parse": []}}):
            pokemon_watch.mark_intro(status, slug)
    try:
        due = pokemon_watch.reminders_due(cfg, status)
    except Exception as e:  # noqa: BLE001
        print(f"   ! Pokémon release-day posts skipped ({e})")
        return []
    if not due:
        return []
    hook = pokemon_watch.instore_hook(alerts)
    if not hook:
        return []           # no Pokémon channel yet: it goes out once there is one, if it's still that day
    if role == "listen":
        done = PC_INFO["posted"]
        if pc_posts_pokemon:
            done = done | {r["key"] for r in due}       # the PC copy is on and posts them
    elif role == "send":
        remote = repo_json(cfg, "status.json", max_age=300)
        done = remote.get("pokemon_reminders") if isinstance(remote, dict) else None
        done = set(done) if isinstance(done, dict) else set()
    else:
        done = set()
    posted = []
    for r in due:
        if r["key"] in done:
            if role != "listen" or r["key"] in PC_INFO["posted"]:
                pokemon_watch.mark_sent(status, r["key"])   # the other copy posted it
            continue
        ping = pokemon_watch.ping(alerts) if (r["ping"] and ping_allowed(cfg, [])) else ""
        if DRY_RUN[0]:
            print(f"   [dry run] would post in #pokemon-in-store: {r['embed']['title']}" + (" (with ping)" if ping else ""))
            continue
        payload = {"username": name, "content": ping, "embeds": [r["embed"]],
                   "allowed_mentions": {"parse": ["roles"]} if ping else {"parse": []}}
        if discord_send(alerts, hook, payload):
            pokemon_watch.mark_sent(status, r["key"])
            posted.append(r["key"])
            print(f"   (posted in #pokemon-in-store: {r['embed']['title']})")
    return posted


def onepiece_status_posts(cfg, status, now=None):
    """v2.10: one (text, colour) status post when the in-store section changes state: on quietly (no channel
    yet), live (channel set up) or off. Nothing while the state is unchanged."""
    if not onepiece_instore:
        return []
    alerts = cfg.get("alerts") or {}
    st = onepiece_instore.settings(cfg)
    state = "off" if not st["enabled"] else ("live" if onepiece_instore.has_channel(alerts) else "quiet")
    before = status.get("instore_state")
    if before == state:
        return []
    status["instore_state"] = state
    if state == "off":
        return [("📍 The One Piece in-store section is off (\"instore\": false in config.json).", GREY)] if before else []
    nxt = onepiece_instore.release_days(cfg, DEFAULT_RELEASES, now, days=60)
    soon = (f" Next release day: **{onepiece_instore.day_text(nxt[0][0])}** ({', '.join(r['name'] for r in nxt[0][1])})."
            if nxt else "")
    if state == "live":
        return [(f"📍 **One Piece in-store posts are live** in #onepiece-in-store: \"tomorrow in stores\" at "
                 f"{st['evening']} the evening before each release and \"out today\" at {st['morning']} on the day "
                 f"(with a ping), plus `/onepiece report` sightings.{soon}", GREEN)]
    return [(f"📍 **One Piece in-store section is on, quietly.** Release-day posts and `/onepiece report` go to "
             f"#onepiece-in-store, which doesn't exist yet: type `/onepiece setup` in Discord (or run "
             f"add_channels.bat on the PC) and add the DISCORD_WEBHOOK_INSTORE secret it shows to GitHub.{soon}", BLUE)]


def onepiece_posts(cfg, status, role=None, pc_on=False, now=None):
    """v2.10: release-day posts in #onepiece-in-store ("tomorrow in stores" the evening before, "out today" at
    7am). Same hand-off as the Pokémon ones: the PC copy posts them while it's on and says so in its "I'm on"
    message (r=op:...); the cloud copy posts them only when the PC is off, and the PC copy skips any the cloud
    copy already posted (status.json in the repo). Returns the keys of the posts made."""
    if not onepiece_instore:
        return []
    alerts = cfg.get("alerts") or {}
    try:
        snap = read_json(SNAPSHOT_PATH, {}) or {}
        due = onepiece_instore.reminders_due(cfg, status, DEFAULT_RELEASES, now, snap, money, _short,
                                             windows=parse_windows(cfg))
    except Exception as e:  # noqa: BLE001
        print(f"   ! One Piece release-day posts skipped ({redact(e)})")
        return []
    if not due:
        return []
    hook = onepiece_instore.instore_hook(alerts)
    if not hook:
        return []            # no #onepiece-in-store yet: quiet (it posts once the channel exists, if it's still that day)
    where = "#onepiece-in-store"
    if role == "listen":
        done = set(PC_INFO["posted"])
        if pc_on:
            done |= {r["key"] for r in due}       # the PC copy is on and posts them itself
    elif role == "send":
        remote = repo_json(cfg, "status.json", max_age=300)
        done = remote.get(onepiece_instore.STATUS_KEY) if isinstance(remote, dict) else None
        done = set(done) if isinstance(done, dict) else set()
    else:
        done = set()
    posted = []
    for r in due:
        if r["key"] in done:
            if role != "listen" or r["key"] in PC_INFO["posted"]:
                onepiece_instore.mark_sent(status, r["key"], now)   # the other copy posted it
            continue
        ping = alerts.get("discord_ping", "") if (r["ping"] and ping_allowed(cfg, [], now)) else ""
        if DRY_RUN[0]:
            print(f"   [dry run] would post in {where}: {r['embed']['title']}" + (" (with ping)" if ping else ""))
            continue
        payload = {"username": alerts.get("bot_name") or "One Piece Restock", "content": ping.strip(),
                   "embeds": [r["embed"]],
                   "allowed_mentions": {"parse": ["roles", "users", "everyone"]} if ping else {"parse": []}}
        if discord_send(alerts, hook, payload):
            onepiece_instore.mark_sent(status, r["key"], now)
            posted.append(r["key"])
            print(f"   (posted in {where}: {r['embed']['title']})")
    return posted


def self_test(cfg):
    """Quick health check before going live: config, file access, one shop, alert settings."""
    ok = True
    print(f"One Piece restock bot v{VERSION} self-test\n")
    print("config.json:", "OK" if not CONFIG_WARNINGS else "")
    for w in CONFIG_WARNINGS:
        print("   !", w)
    if SECRETS_PROBLEM[0]:
        ok = False
        print("secrets.json: WON'T LOAD -", SECRETS_PROBLEM[0])
    elif os.path.exists(SECRETS_PATH):
        print("secrets.json: OK")
    try:
        probe = os.path.join(HERE, ".write-test.json")
        atomic_write_json(probe, {"ok": True})
        os.remove(probe)
        print("files: OK (can save state next to the bot)")
    except OSError as e:
        ok = False
        print(f"files: CAN'T WRITE in {HERE} ({e})")
    cols = sealed_shops(cfg)[0]
    if cols:
        t0 = time.perf_counter()
        products, _ = shopify_collection(cols[0]["url"], max_pages=1)
        ms = (time.perf_counter() - t0) * 1000
        if products is None:
            ok = False
            print(f"network: couldn't read {cols[0]['name']}")
        else:
            print(f"network: OK ({cols[0]['name']}: {len(products)} products in {ms:.0f} ms)")
    alerts = cfg.get("alerts") or {}
    hooks = [k for k in alerts if k.startswith("discord_webhook") and alerts[k]]
    print("discord:", ", ".join(hooks) if hooks else "no webhooks set (finds are only printed)")
    if pokemon_watch:
        pc = pokemon_watch.settings(cfg)
        secs = [s["name"] for s in pc["sections"] if s["enabled"] and s["queries"]]
        ph = pokemon_watch.hooks(alerts)
        print(f"pokemon: {'on' if pc['enabled'] and secs else 'off'} · {', '.join(secs) or 'no releases to search'} · "
              f"{len(pokemon_watch.shops(cfg, _me(), pc))} shops · "
              + (f"channels: {', '.join(ph)}" if ph else "no Pokémon channels yet (quiet: run add_pokemon_channels.bat)"))
    else:
        print("pokemon: off (pokemon_watch.py isn't next to the bot)")
    if onepiece_instore:
        st = onepiece_instore.settings(cfg)
        nxt = onepiece_instore.release_days(cfg, DEFAULT_RELEASES, days=60)
        print(f"in-store: {'on' if st['enabled'] else 'off'} · "
              + ("channel: #onepiece-in-store" if onepiece_instore.has_channel(alerts)
                 else "no #onepiece-in-store yet (quiet: /onepiece setup in Discord, or add_channels.bat)")
              + (f" · next: {onepiece_instore.day_text(nxt[0][0])} {nxt[0][1][0]['name']}" if nxt else ""))
    print("\nPASS" if ok else "\nFAIL")
    return ok


def fetch_new_files():
    """v2.11: an update_bot.bat from before v2.11 doesn't know about auto_buy.py or setup_autobuy.bat, and never
    updates itself. Fetch those (and the newer update_bot.bat) once from the bot's GitHub repo. PC copy only."""
    global auto_buy, deal_finder, chain_shops, settings_check, rehearsal, flip, neto_shops
    if IN_ACTIONS or IN_CONTAINER:      # the container's code is read-only: it's updated by rebuilding the image
        return
    # v2.21: update_bot.bat is now a short file that runs updater.py (which reads the file list from GitHub and
    # keeps update_bot.bat itself current). An older update_bot.bat is swapped for it here, once. The new one is
    # much shorter than the old, so an old copy that's still on screen just ends.
    for name in ("auto_buy.py", "auto_buy_web.py", "collection.py", "deal_finder.py", "chain_shops.py", "setup_autobuy.bat",
                 "open_autobuy.bat", "settings_check.py", "rehearsal.py", "flip.py", "neto_shops.py", "restock_trend.py", "scorecard.py", "updater.py",
                 "retailer_guard.py", "catalogue.py", "shop_upload.py",
                 "update_files.txt", "update_bot.bat"):
        path = os.path.join(CODE_DIR, name)
        try:
            if os.path.exists(path):
                with open(path, "rb") as fh:
                    if name != "update_bot.bat" or b"updater.py" in fh.read():
                        continue
            body = HTTP.fetch(f"{REPO_RAW_URL}/{name}", tries=2, robots=False, memo=False)
            if name.endswith(".py"):
                compile(body.decode("utf-8"), path, "exec")      # only keep it if it's real Python
            if name.endswith(".bat"):                            # Windows line endings, whatever was downloaded
                body = body.replace(b"\r\n", b"\n").replace(b"\n", b"\r\n")
            atomic_write_bytes(path, body)
            print(f"   fetched {name} from GitHub (your update_bot.bat is older than it)")
        except Exception as e:  # noqa: BLE001
            print(f"   ! couldn't fetch {name} ({redact(e)}); run update_bot.bat again")
    if auto_buy is None:
        try:
            import auto_buy as _ab
            auto_buy = _ab
        except ImportError:
            pass
    if neto_shops is None:
        try:
            import neto_shops as _ns
            neto_shops = _ns
        except ImportError:
            pass
    if flip is None:
        try:
            import flip as _fp
            flip = _fp
        except ImportError:
            pass
    if rehearsal is None:
        try:
            import rehearsal as _rh
            rehearsal = _rh
        except ImportError:
            pass
    if settings_check is None:
        try:
            import settings_check as _sc
            settings_check = _sc
        except ImportError:
            pass
    if deal_finder is None:
        try:
            import deal_finder as _df
            deal_finder = _df
        except ImportError:
            pass
    if chain_shops is None:
        try:
            import chain_shops as _cs
            chain_shops = _cs
        except ImportError:
            pass


def main():
    # Windows writes bot_output in an old encoding that has no emoji; don't let that crash the bot
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding="utf-8", errors="replace")
        except Exception:  # noqa: BLE001
            pass
    ap = argparse.ArgumentParser(description=f"One Piece TCG restock bot v{VERSION}")
    ap.add_argument("--all", action="store_true", help="show everything matching, not just new finds")
    ap.add_argument("--loop", type=float, metavar="MINUTES", help="keep checking every N minutes")
    ap.add_argument("--sealed", action="store_true", help="only booster boxes")
    ap.add_argument("--singles", action="store_true", help="only singles")
    ap.add_argument("--pokemon", action="store_true", help="only Pokémon")
    ap.add_argument("--test-discord", action="store_true", help="post a test message to Discord and stop")
    ap.add_argument("--recap", action="store_true", help="post the daily recap to Discord and stop")
    ap.add_argument("--dry-run", action="store_true", help="check and print, but post and save nothing")
    ap.add_argument("--self-test", action="store_true", help="check config, files and one shop, then stop")
    ap.add_argument("--rehearse", nargs="?", const="", metavar="WINDOW",
                    help="read the shops once and post the readiness card for the next drop window (or the next "
                         "one whose name contains WINDOW) to #bot-status; with --dry-run it's only printed")
    ap.add_argument("--pace", type=float, metavar="MINUTES",
                    help="one check, paced as if looping every N minutes (singles and Pokémon only when due, drop "
                         "windows on); writes the seconds to wait before the next one to next_wait.txt")
    args = ap.parse_args()
    DRY_RUN[0] = args.dry_run

    try:
        cfg = load_config()
    except FileNotFoundError:
        sys.exit(f"config.json not found next to {os.path.basename(__file__)}")
    except json.JSONDecodeError as e:
        sys.exit(f"{typo_text(CONFIG_PATH, e)}\nOpen config.json in Notepad, fix that line and save.")

    attach_guard(cfg)               # v2.35: shop cooldowns from earlier runs and the other copy
    if args.self_test:
        sys.exit(0 if self_test(cfg) else 1)

    if args.test_discord:
        alerts = cfg.get("alerts") or {}
        if not any(alerts.get(k) for k in ("discord_webhook", "discord_webhook_boxes", "discord_webhook_singles")) \
                and not (pokemon_watch and pokemon_watch.hooks(alerts)):
            sys.exit('No "discord_webhook" in the "alerts" section of config.json yet.')
        ok = push_discord(cfg, "Test from your One Piece restock bot",
                          "If you can see this, Discord alerts are working.")
        sys.exit(0 if ok else 1)

    if args.recap:
        begin_check(cfg)
        run_recap(cfg)
        return

    if args.rehearse is not None:
        if not rehearsal:
            sys.exit("rehearsal.py isn't next to the bot. Run update_bot.bat.")
        w = rehearsal.next_window(_me(), cfg, name=args.rehearse)
        if not w:
            sys.exit("No One Piece drop window coming up" + (f" with “{args.rehearse}” in its name." if args.rehearse else "."))
        begin_check(cfg, load_status())
        print(f"Reading the shops once for {w['name']} (no alerts are sent)...")
        _, by_shop = check_sealed(cfg)
        text, colour = rehearsal.build(_me(), cfg, w, by_shop)
        if DRY_RUN[0]:
            print("\n" + text)
        else:
            post_status(cfg, text, colour)
        return

    if args.pace and not args.loop:
        # v2.13: the cloud copy's loop (main.yml) runs this again and again inside one long GitHub job
        pace = max(1.0, args.pace)
        args.loop = pace
        wait = pace * 60
        try:
            run_once(cfg, args, active_window(cfg))
        finally:
            try:
                wait = seconds_until_next_check(cfg, pace)
            except Exception as e:  # noqa: BLE001
                print(f"   ! couldn't work out the next check time ({redact(e)})")
            try:
                with open(os.path.join(HERE, "next_wait.txt"), "w", encoding="utf-8") as f:
                    f.write(str(int(max(1, wait))))
            except OSError:
                pass
        return
    if not args.loop:
        run_once(cfg, args)
        return
    print(f"Running every {args.loop:g} minutes (faster inside drop windows). Press Ctrl+C to stop.")
    every = f"{args.loop:g} minute" + ("" if args.loop == 1 else "s")
    windows = [w for w in parse_windows(cfg) if w["end"] > datetime.now()]
    nxt = f" Next drop window: **{windows[0]['name']}**, {windows[0]['start']:%a %d %b %I:%M %p}." if windows else ""
    poke = ""
    if pokemon_watch and pokemon_watch.enabled(cfg):
        poke = f" Pokémon every {pokemon_watch.every_minutes(cfg):g} minutes."
    gap_note = ""
    if heartbeat_role(cfg) != "listen" and not IN_ACTIONS:
        gap_note = off_gap_note(read_json(STATUS_PATH, {}) or {})       # v2.27
    post_status(cfg, f"🟢 **Bot online** ({'PC' if heartbeat_role(cfg) != 'listen' else 'cloud'}, v{VERSION}). "
                     f"Checking every {every}.{poke}{nxt}{gap_note}", GREEN)
    good_cfg, was_dropping, problem, warned, secrets_warned = cfg, None, None, "", None
    fetch_new_files()
    if auto_buy and not IN_ACTIONS and not IN_CONTAINER and heartbeat_role(cfg) != "listen":
        auto_buy.start(sys.modules[__name__])     # v2.11: picks up /autobuy try requests from Discord
        try:
            import auto_buy_web                   # v2.11.2: the auto-buy page on the PC (open_autobuy.bat)
            auto_buy_web.start(sys.modules[__name__], auto_buy, cfg)
        except Exception as e:  # noqa: BLE001
            print(f"   ! auto-buy page skipped ({redact(e)})")
    if netguard and (IN_CONTAINER or netguard.settings(cfg)["enabled"]):
        try:
            import security_panel
            security_panel.start(sys.modules[__name__], cfg)
        except Exception as e:  # noqa: BLE001
            print(f"   ! security page skipped ({redact(e)})")
    if inbox_watch and not IN_ACTIONS:      # v2.31: shop back-in-stock emails, read in the background
        try:
            inbox_watch.start(sys.modules[__name__], cfg)
        except Exception as e:  # noqa: BLE001
            print(f"   ! inbox watch skipped ({redact(e)})")
    while True:
        try:
            if netguard and netguard.stopped(sys.modules[__name__]):
                time.sleep(15)                  # emergency stop: do nothing until Resume on the Security page
                continue
            try:
                cfg = load_config()  # pick up edits without restarting
            except json.JSONDecodeError as e:
                text = typo_text(CONFIG_PATH, e)
                if problem != "config":
                    post_status(good_cfg, f"⚠️ **config.json has a typo**, so the bot is paused until it's fixed "
                                          f"and saved.\n{text}", RED)
                    push_phone(good_cfg, "Restock bot paused: config.json has a typo", text)
                problem = "config"
                print(f"   ! {text} Fix and save it.")
                time.sleep(60)
                continue
            if problem == "config":
                post_status(cfg, "✅ config.json is fixed. Checking again.", GREEN)
            sp = SECRETS_PROBLEM[0]
            if sp != secrets_warned:        # v2.21: a secrets.json that won't load is said out loud, once
                if sp:
                    post_status(cfg, f"⚠️ **secrets.json won't load.** {sp}", RED)
                    push_phone(cfg, "Restock bot: secrets.json won't load", sp)
                elif secrets_warned:
                    post_status(cfg, "✅ secrets.json is fixed.", GREEN)
                secrets_warned = sp
            sig = "; ".join(CONFIG_WARNINGS)
            if sig != warned:
                if sig:
                    post_status(cfg, "⚠️ **config.json needs a look** (the bot skips just these and keeps going):\n• "
                                     + "\n• ".join(CONFIG_WARNINGS)[:1500], AMBER)
                warned = sig
            good_cfg = cfg
            drop = active_window(cfg)
            if drop and was_dropping != drop["name"]:
                print(f"\n>>> DROP MODE ON: {drop['name']} until {drop['end']:%I:%M %p}, "
                      f"checking every {drop['every']}s")
                post_status(cfg, f"🚨 **Drop mode ON: {drop['name']}.** Checking {drop_label(drop)} every "
                                 f"{drop['every']}s until {drop['end']:%I:%M %p}.", RED)
            elif not drop and was_dropping:
                print(f"\n>>> DROP MODE OFF, back to every {args.loop:g} minutes")
                post_status(cfg, f"Drop mode off ({was_dropping} finished). Back to every {every}.", GREY)
            was_dropping = drop["name"] if drop else None
            run_once(cfg, args, drop)
            if problem == "crash":
                post_status(cfg, "✅ Checks are working again.", GREEN)
            problem = None
            wait = seconds_until_next_check(cfg, args.loop)
        except KeyboardInterrupt:
            raise
        except Exception as e:  # noqa: BLE001
            print(f"   ! check failed: {redact(e)}")
            if problem != "crash":
                post_status(good_cfg, f"⚠️ **A check failed:** `{str(e)[:300]}`\nIt'll keep retrying every {every}.", RED)
            problem = "crash"
            wait = args.loop * 60
        sys.stdout.flush()
        if wait > IDLE_MAX:
            HTTP.close_idle()        # shops drop idle connections anyway; don't hold sockets open for nothing
        if fast_lane:
            fast_lane.wait(sys.modules[__name__], cfg, wait)     # drop window: fast lane every 15 s meanwhile
        else:
            time.sleep(wait)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        HTTP.close_idle()
        print("\nStopped.")

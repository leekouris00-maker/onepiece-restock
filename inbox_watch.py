#!/usr/bin/env python3
"""
Inbox watch (v2.31) - the shops' own back-in-stock emails, posted to Discord
============================================================================
Some shops refuse the bot's requests, but every one of them will email you when a product you asked about
is back ("Notify me when available" on the product page) or when a drop goes live (their newsletter).
This reads those emails from a mailbox and posts them like a restock. PC copy only.

  * It only READS mail (the mailbox is opened read-only; nothing is marked read, moved or deleted).
  * Only emails FROM a shop the bot watches count (the sender's address must be on the shop's own website
    domain, or listed under "senders"). Everything else in the mailbox is ignored and never leaves the PC.
  * It never opens a link from an email and never auto-buys from one. An email is somebody else's text:
    the post shows the subject, and a link only if it goes to that shop's own website.
  * "You're on the list" confirmations, orders, receipts and password emails are skipped.

Set up (once), in secrets.json next to the bot:
    "inbox_email": "you@gmail.com",
    "inbox_app_password": "abcd efgh ijkl mnop"      (a Gmail APP PASSWORD, not your normal password)
Optional, in config.json:
    "inbox_watch": {"enabled": true, "every_seconds": 60, "news": true,
                    "senders": {"alerts@some-app.com": "Gameology"}, "host": "imap.gmail.com", "mailbox": "INBOX"}
  "news": false  = only back-in-stock emails, not drop / pre-order newsletters.
  "senders"      = extra sender addresses (or @domains) that send for a shop, e.g. a back-in-stock app.

Test without posting:   py -3 inbox_watch.py            (shows what the last 30 emails would do)
"""
import email
import email.header
import email.utils
import html
import imaplib
import json
import os
import re
import sys
import threading
import time
import urllib.parse

HERE = os.environ.get("BOT_DATA_DIR") or os.path.dirname(os.path.abspath(__file__))
STATE_PATH = os.path.join(HERE, "inbox_watch.json")
EVERY_DEFAULT = 60
EVERY_MIN = 30
MAX_PER_POLL = 40               # new emails looked at in one go (the rest wait for the next one)
MAX_BODY = 400 * 1024           # bytes of one email read to look for the product link
FIRST_RUN_BACK = 0              # on the very first run nothing old is posted

# subjects that are never a restock, whoever sent them
SKIP_RE = re.compile(
    r"notification list|on the list|signing up|sign(ed)? up|subscri|confirm|welcome|your order|order #|order no|"
    r"receipt|invoice|shipped|shipping|delivered|tracking|refund|password|verify|verification|account|"
    r"review|feedback|survey|abandon|cart|points|statement", re.I)
STOCK_RE = re.compile(
    r"back in stock|back in-stock|is back\b|are back\b|now in stock|in stock now|in stock again|restock|"
    r"available again|now available|is available|are available|back online", re.I)
GAME_RE = re.compile(r"one piece|\b(op|eb|prb|st)-?\d{1,2}\b|pok[eé]mon|booster|tcg|trading card", re.I)
NEWS_RE = re.compile(r"\bdrop|pre-?order|\blive\b|release|launch|exclusive|new arrival|just landed|coming", re.I)
URL_RE = re.compile(r"""https?://[^\s"'<>\\)\]]+""", re.I)
BAD_LINK_RE = re.compile(r"unsubscribe|preferences|/account|/policies|/pages/|/cart|/tools/|\.(png|jpe?g|gif|webp|css|js)(\?|$)",
                         re.I)
TWO_PART_TLDS = ("com.au", "net.au", "org.au", "co.nz", "co.uk", "com.sg")

STATUS = {"state": "off", "last": 0, "seen": 0, "posted": 0, "error": ""}
_lock = threading.Lock()
_started = [False]


# ---------------------------------------------------------------- settings
def settings(cfg):
    raw = (cfg or {}).get("inbox_watch")
    raw = raw if isinstance(raw, dict) else ({} if raw in (None, True) else {"enabled": False})
    alerts = (cfg or {}).get("alerts") or {}
    try:
        every = max(EVERY_MIN, float(raw.get("every_seconds") or EVERY_DEFAULT))
    except (TypeError, ValueError):
        every = EVERY_DEFAULT
    senders = {}
    for k, v in (raw.get("senders") or {}).items() if isinstance(raw.get("senders"), dict) else []:
        if k and v:
            senders[str(k).strip().lower()] = str(v).strip()
    return {"enabled": raw.get("enabled", True) is not False,
            "every": every,
            "news": raw.get("news", True) is not False,
            "senders": senders,
            "host": str(raw.get("host") or "imap.gmail.com"),
            "mailbox": str(raw.get("mailbox") or "INBOX"),
            "user": str(alerts.get("inbox_email") or "").strip(),
            "password": str(alerts.get("inbox_app_password") or "").replace(" ", "")}


def ready(cfg):
    s = settings(cfg)
    return bool(s["enabled"] and s["user"] and s["password"])


def site(host):
    """The website a host belongs to: shop.goodgames.com.au -> goodgames.com.au, x-playground.com -> itself."""
    host = (host or "").lower().strip(".")
    parts = host.split(".")
    for tld in TWO_PART_TLDS:
        if host.endswith("." + tld):
            return ".".join(parts[-3:])
    return ".".join(parts[-2:]) if len(parts) >= 2 else host


def shop_sites(tb, cfg):
    """{website: shop name} for every shop the bot watches."""
    out = {}
    try:
        names = tb.shop_names(cfg)
    except Exception:  # noqa: BLE001
        names = {}
    for host, name in names.items():
        out.setdefault(site(host), re.sub(r"\s*\((sealed|singles)\)\s*$", "", str(name)))
    return out


# ---------------------------------------------------------------- reading one email
def _decode(value):
    try:
        return str(email.header.make_header(email.header.decode_header(value or ""))).strip()
    except Exception:  # noqa: BLE001
        return str(value or "").strip()


def clean(text, n=200):
    """One line, no Discord mentions or markdown links, cut to n characters."""
    text = re.sub(r"[​-‏͏﻿­]", "", str(text or ""))
    text = re.sub(r"\s+", " ", text).strip()
    text = text.replace("@", "@​").replace("`", "'").replace("](", "] (")
    return text[:n]


def body_text(msg):
    """The email's html and plain parts joined (decoded), at most MAX_BODY bytes each."""
    out = []
    parts = msg.walk() if msg.is_multipart() else [msg]
    for part in parts:
        if part.get_content_maintype() != "text" or part.get_filename():
            continue
        try:
            raw = part.get_payload(decode=True) or b""
        except Exception:  # noqa: BLE001
            continue
        try:
            out.append(raw[:MAX_BODY].decode(part.get_content_charset() or "utf-8", "replace"))
        except LookupError:
            out.append(raw[:MAX_BODY].decode("utf-8", "replace"))
    return "\n".join(out)


def shop_link(text, shop_site):
    """The best link in the email that goes to the shop's OWN website (a product page first), else its
    front page. Links anywhere else (trackers, look-alike sites) are never used."""
    best = None
    for m in URL_RE.finditer(html.unescape(text or "")):
        url = m.group(0).rstrip(".,;")
        try:
            u = urllib.parse.urlsplit(url)
        except ValueError:
            continue
        host = (u.hostname or "").lower()
        if u.scheme != "https" or not (host == shop_site or host.endswith("." + shop_site)):
            continue
        if "@" in u.netloc or BAD_LINK_RE.search(u.path + "?" + u.query):
            continue
        q = [(k, v) for k, v in urllib.parse.parse_qsl(u.query) if k.lower() == "variant"]
        tidy = urllib.parse.urlunsplit((u.scheme, host, u.path, urllib.parse.urlencode(q), ""))[:300]
        if "/products/" in u.path or "/product/" in u.path:
            return tidy
        if best is None and u.path not in ("", "/"):
            best = tidy
    return best or f"https://{shop_site}"


def classify(msg, sites, s):
    """One email -> None (ignore it) or {"kind": "stock"|"news", "shop", "site", "subject", "link"}."""
    name, addr = email.utils.parseaddr(_decode(msg.get("From")))
    addr = addr.lower()
    dom = addr.rsplit("@", 1)[-1] if "@" in addr else ""
    if not dom:
        return None
    shop = shop_site = None
    if site(dom) in sites:
        shop_site, shop = site(dom), sites[site(dom)]
    else:
        want = s["senders"].get(addr) or s["senders"].get("@" + dom) or s["senders"].get(dom)
        if want:
            for st, nm in sites.items():
                if nm.lower() == want.lower() or st == want.lower():
                    shop_site, shop = st, nm
                    break
    if not shop:
        return None
    subject = _decode(msg.get("Subject"))
    if not subject or SKIP_RE.search(subject):
        return None
    if STOCK_RE.search(subject):
        kind = "stock"
    elif s["news"] and GAME_RE.search(subject) and NEWS_RE.search(subject):
        kind = "news"
    else:
        return None
    return {"kind": kind, "shop": shop, "site": shop_site, "subject": clean(subject),
            "link": shop_link(body_text(msg), shop_site)}


# ---------------------------------------------------------------- the mailbox
def load_state():
    try:
        with open(STATE_PATH, encoding="utf-8") as f:
            d = json.load(f)
        return d if isinstance(d, dict) else {}
    except (OSError, ValueError):
        return {}


def save_state(state):
    tmp = STATE_PATH + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(state, f)
    os.replace(tmp, STATE_PATH)


def _uids(data):
    return [int(x) for x in (data[0] or b"").split()] if data and data[0] else []


def fetch_new(s, state, connect=None, limit=MAX_PER_POLL):
    """Emails that arrived since last time -> [(uid, email message)]. Opens the mailbox read-only, asks for
    the emails with BODY.PEEK (so they stay unread), and remembers the last one seen in `state`."""
    connect = connect or (lambda: imaplib.IMAP4_SSL(s["host"], 993, timeout=30))
    box = connect()
    try:
        box.login(s["user"], s["password"])
        typ, _ = box.select(s["mailbox"], readonly=True)
        if typ != "OK":
            raise imaplib.IMAP4.error("couldn't open the mailbox")
        typ, data = box.response("UIDVALIDITY")
        validity = int(data[0]) if data and data[0] else 0
        typ, data = box.response("UIDNEXT")
        uidnext = int(data[0]) if data and data[0] else 0
        key = f'{s["user"].lower()}|{s["mailbox"]}'
        if state.get("box") != key or state.get("validity") != validity or "last_uid" not in state:
            if not uidnext:
                typ, data = box.uid("search", None, "ALL")
                uidnext = (max(_uids(data)) + 1) if _uids(data) else 1
            state.update(box=key, validity=validity, last_uid=uidnext - 1)   # first run: start from now
            return []
        last = int(state["last_uid"])
        typ, data = box.uid("search", None, f"UID {last + 1}:*")
        uids = sorted(u for u in _uids(data) if u > last)[:limit]
        out = []
        for uid in uids:
            typ, data = box.uid("fetch", str(uid), f"(BODY.PEEK[]<0.{MAX_BODY}>)")
            raw = next((p[1] for p in data or [] if isinstance(p, tuple) and len(p) > 1), None)
            if raw:
                out.append((uid, email.message_from_bytes(raw)))
            state["last_uid"] = uid
        return out
    finally:
        try:
            box.logout()
        except Exception:  # noqa: BLE001
            pass


# ---------------------------------------------------------------- posting
def payload_for(tb, cfg, item):
    alerts = cfg.get("alerts") or {}
    stock = item["kind"] == "stock"
    ping = ""
    if stock:
        try:
            ping = alerts.get("discord_ping", "") if tb.ping_allowed(cfg, []) else ""
        except Exception:  # noqa: BLE001
            ping = ""
    title = (f"📧 Back in stock at {item['shop']} (their email)" if stock
             else f"📧 {item['shop']} newsletter: drop / pre-order news")
    desc = (f"**{item['subject']}**\n{item['link']}\n\n"
            + ("The shop emailed this itself. The bot hasn't seen the page, so open it and check the price."
               if stock else "From the shop's own newsletter. No ping for these."))
    return {"username": alerts.get("bot_name") or "One Piece Restock",
            "content": (ping + " " + title).strip() if ping else "",
            "embeds": [{"title": title[:250], "description": desc[:2000], "color": 0x2A9D8F if stock else 0x457B9D,
                        "footer": {"text": "Inbox watch · from the shop's email, not from a check of the shop"}}],
            "allowed_mentions": {"parse": ["roles", "users", "everyone"]} if ping else {"parse": []}}


def hook_for(cfg, item):
    alerts = cfg.get("alerts") or {}
    if item["kind"] == "stock":
        return alerts.get("discord_webhook_boxes") or alerts.get("discord_webhook_sealed") or alerts.get("discord_webhook")
    return (alerts.get("discord_webhook_restocks") or alerts.get("discord_webhook_sealed")
            or alerts.get("discord_webhook_boxes") or alerts.get("discord_webhook"))


def poll(tb, cfg, state=None, connect=None, post=True):
    """One look at the mailbox -> the items found (posted when post=True)."""
    s = settings(cfg)
    state = load_state() if state is None else state
    sites = shop_sites(tb, cfg)
    found = []
    mails = fetch_new(s, state, connect)
    for uid, msg in mails:
        try:
            item = classify(msg, sites, s)
        except Exception:  # noqa: BLE001
            item = None
        if not item:
            continue
        key = f"{item['site']}|{item['subject'].lower()}"
        recent = state.setdefault("recent", {})
        if time.time() - float(recent.get(key, 0)) < 6 * 3600:      # the same email twice (two sign-ups)
            continue
        recent[key] = round(time.time())
        found.append(item)
        print(f"   [inbox] {item['kind']}: {item['shop']} · {item['subject']} · {item['link']}")
        if post and not getattr(tb, "DRY_RUN", [False])[0]:
            hook = hook_for(cfg, item)
            if hook:
                tb.discord_send(cfg.get("alerts") or {}, hook, payload_for(tb, cfg, item))
            if item["kind"] == "stock":
                try:
                    if tb.ping_allowed(cfg, []):
                        tb.push_phone(cfg, f"Back in stock at {item['shop']} (email)", f"{item['subject']}\n{item['link']}")
                except Exception:  # noqa: BLE001
                    pass
    state["recent"] = {k: t for k, t in (state.get("recent") or {}).items() if time.time() - float(t) < 7 * 86400}
    with _lock:
        STATUS.update(state="on", last=round(time.time()), error="")
        STATUS["seen"] += len(mails)
        STATUS["posted"] += len(found)
    return found


def _loop(tb):
    said = None
    fails = 0
    while True:
        wait = EVERY_DEFAULT
        try:
            try:
                cfg = tb.load_config()
            except (ValueError, OSError):          # config.json has a typo: the main loop says so; wait for the fix
                time.sleep(EVERY_DEFAULT)
                continue
            s = settings(cfg)
            wait = s["every"]
            if not ready(cfg):
                with _lock:
                    STATUS.update(state="off" if not s["enabled"] else "not set up")
            else:
                state = load_state()
                try:
                    poll(tb, cfg, state)
                finally:
                    save_state(state)
                if said != "ok":
                    if said is not None or fails:
                        tb.post_status(cfg, "✅ Inbox watch is reading the mailbox again.", tb.GREEN)
                    said, fails = "ok", 0
        except Exception as e:  # noqa: BLE001
            fails += 1
            bad_login = isinstance(e, imaplib.IMAP4.error)
            why = ("Gmail didn't accept the email address / app password in secrets.json"
                   if bad_login else f"the mailbox couldn't be reached ({type(e).__name__})")
            with _lock:
                STATUS.update(state="failing", error=why)
            print(f"   ! inbox watch: {why}")
            if fails == 5 and said != "bad":            # five in a row: say so once, not every minute
                said = "bad"
                try:
                    tb.post_status(tb.load_config(), f"⚠️ **Inbox watch can't read the mailbox**: {why}. "
                                                     f"Shop back-in-stock emails aren't being posted until it can.", tb.AMBER)
                except Exception:  # noqa: BLE001
                    pass
            wait = min(900, wait * (2 ** min(fails, 4)))
        time.sleep(wait)


def start(tb, cfg):
    """Start the background reader (PC copy). Safe to call more than once. -> True when it's running."""
    if _started[0] or getattr(tb, "IN_ACTIONS", False):
        return _started[0]
    s = settings(cfg)
    if not s["enabled"]:
        return False
    _started[0] = True
    threading.Thread(target=_loop, args=(tb,), name="inbox-watch", daemon=True).start()
    if ready(cfg):
        print(f"   (inbox watch on: shop emails to {s['user'][:2]}***@{s['user'].rsplit('@', 1)[-1]} are read every "
              f"{s['every']:g}s)")
    else:
        print("   (inbox watch: not set up yet - add inbox_email and inbox_app_password to secrets.json)")
    return True


def status_line(cfg):
    """One line for /status."""
    s = settings(cfg)
    if not s["enabled"]:
        return "off"
    if not ready(cfg):
        return "not set up (add `inbox_email` and `inbox_app_password` to secrets.json)"
    st = load_state()
    recent = st.get("recent") or {}
    last = max(recent.values(), default=0)
    return (f"reading shop emails every {s['every']:g}s · {len(recent)} posted in the last 7 days"
            + (f" · last one {time.strftime('%a %I:%M %p', time.localtime(last))}" if last else ""))


def main():
    import tcg_bot as tb
    cfg = tb.load_config()
    s = settings(cfg)
    if not ready(cfg):
        print("Not set up: add \"inbox_email\" and \"inbox_app_password\" to secrets.json (see the top of this file).")
        return 1
    sites = shop_sites(tb, cfg)
    print(f"Watching for emails from {len(sites)} shops. Looking at the last 30 emails (nothing is posted)...")
    box = imaplib.IMAP4_SSL(s["host"], 993, timeout=30)
    try:
        box.login(s["user"], s["password"])
        box.select(s["mailbox"], readonly=True)
        typ, data = box.uid("search", None, "ALL")
        n = 0
        for uid in _uids(data)[-30:]:
            typ, d = box.uid("fetch", str(uid), f"(BODY.PEEK[]<0.{MAX_BODY}>)")
            raw = next((p[1] for p in d or [] if isinstance(p, tuple) and len(p) > 1), None)
            item = classify(email.message_from_bytes(raw), sites, s) if raw else None
            if item:
                n += 1
                print(f"  would post ({item['kind']}): {item['shop']} · {item['subject']} · {item['link']}")
        print(f"Done: {n} of the last 30 would be posted. The mailbox was only read; nothing was changed.")
    finally:
        try:
            box.logout()
        except Exception:  # noqa: BLE001
            pass
    return 0


if __name__ == "__main__":
    sys.exit(main())

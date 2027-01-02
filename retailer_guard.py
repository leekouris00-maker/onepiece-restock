"""Retailer guard (2 Jan 2027): one memory of how every shop has answered, shared by everything that asks a shop anything.

Why. The bot kept "leave this shop alone" in the running program only. The cloud copy starts a new program for every
check (main.yml), so a shop that said "come back in two hours" was asked again three minutes later; the PC copy forgot
on every restart; and the two copies never told each other. A Retry-After over 30 minutes was also cut to 30 minutes.

What it keeps, per shop address, in retailer_state.json (never committed: this repo is public):
  cooldown   until when nobody asks the shop anything, why, and when that was decided. Only ever extended by a new
             refusal; never shortened below what the shop asked for. A person can clear it (clear()).
  suspended  the shop has clearly said no (DENY_SUSPEND refusals of access in a row over DENY_SPAN): no requests at all
             until a person lifts it (lift()). A 429 is never a reason to suspend: it means "slower", not "no".
  health     last request, last good one, last complete catalogue scan, status codes, failures in a row, counts of
             rate limits, challenges, refusals, requests per day, products and printings read.
And for Shopify as a whole, because Shopify limits one internet address across every shop it hosts:
  budget     at most WINDOW_MAX requests to all Shopify shops together in WINDOW seconds, whichever program sends them.
  breaker    TRIP_SHOPS shops that were answering fine all refusing within TRIP_WINDOW is the platform talking, not the
             shops: every Shopify request rests for REST_FIRST, doubling to REST_MAX. Shops that have been refusing
             for a long time don't count towards it (on 16 Nov 2026 a rest that counted them also stopped the ten
             shops that were answering, and had to be switched off). After a day or more off nothing is known about any
             shop, so there the first TRIP_SHOPS refusals with no good answer from any Shopify shop start the rest too
             (on 2 Jan 2027, after 20 days off, all 33 were asked and refused before anything stopped).
Leases stop two workers reading the same catalogue at once.

sync() shares cooldowns, suspensions and health with the other copy through the database (bot_retailer_sync, see
market-app/supabase/2027-01-02-retailer-collection.sql). Without the SQL or the key everything still works on one
computer. Nothing here disguises the bot, changes its address or gets past a challenge: it only decides to wait.
"""
import json
import os
import random
import threading
import time
import urllib.request
from contextlib import contextmanager
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime

HERE = os.environ.get("BOT_DATA_DIR") or os.path.dirname(os.path.abspath(__file__))
STATE_NAME = "retailer_state.json"
SUPABASE_URL = "https://drcrswtieglukyfgotgj.supabase.co"

BASE = 120                     # first rest after a 429 with no Retry-After, doubling...
CAP = 30 * 60                  # ...to this. A longer Retry-After is always kept in full
JITTER = 0.2                   # up to 20% on top, so shops and copies don't all come back at the same second
LONG_WAIT = 7 * 86400          # a Retry-After over a week is kept, and a person is asked to look
DENY_PATH_WAIT = 3600          # 401/403/451: that part of the shop isn't asked again for an hour...
DENY_SUSPEND = 3               # ...and this many in a row, with nothing good in between...
DENY_SPAN = 20 * 3600          # ...over at least this long, suspends the shop until a person looks
WINDOW, WINDOW_MAX = 300, 90   # Shopify, every shop together
# How much of that each kind of work may use up, so nothing starves: Pokémon and the sweep stop first, then the singles
# lists (a few pages every six hours), and the last of it is only for boxes.
SHARES = {"low": 0.85, "lists": 0.93, "front": 1}
TRIP_SHOPS, TRIP_WINDOW = 3, 120
HEALTHY_WITHIN = 24 * 3600     # "was answering fine": a good answer this recently
REST_FIRST, REST_MAX = 10 * 60, 60 * 60
REST_FORGET = 6 * 3600         # no trip for this long: the next rest starts at REST_FIRST again
DAY_MAX = 1500                 # requests to one shop in a day: a stop for a bug, far above a normal day (about 650)
SYNC_EVERY = 60
LOCK_WAIT, LOCK_STALE = 2.0, 15.0
SHARED = ("cooldown", "why", "set_at", "cleared", "suspended", "suspended_why")

NOT_SHOPS = ("discord.com", "discordapp.com", "ntfy.sh", "api.ebay.com", "tcgcsv.com", "raw.githubusercontent.com",
             "api.github.com", "supabase.co", "am.i.mullvad.net")


def is_shop(host):
    h = (host or "").lower()
    return bool(h) and not any(h == n or h.endswith("." + n) for n in NOT_SHOPS)


def retry_after_seconds(value, now=None):
    """Seconds from a Retry-After header: "120", "7200.5" or "Wed, 21 Oct 2026 07:28:00 GMT". None when it isn't one.
    A date with no zone (or "-0000") is UTC, as HTTP says: reading it as local time was 11 hours out in Melbourne."""
    if value is None:
        return None
    text = str(value).strip()
    try:
        secs = float(text)
        return max(0.0, secs) if secs == secs and secs not in (float("inf"), float("-inf")) else None
    except ValueError:
        pass
    try:
        when = parsedate_to_datetime(text)
    except (TypeError, ValueError, IndexError):
        return None
    if when is None:
        return None
    if when.tzinfo is None:
        when = when.replace(tzinfo=timezone.utc)
    return max(0.0, when.timestamp() - (time.time() if now is None else now))


def rest_for(retry_after, strikes, base=BASE, cap=CAP, rng=random.random):
    """How long to leave a shop after a 429 or 503: our own 2, 4, 8 ... 30 minutes (plus a little jitter), or what the
    shop asked for, whichever is LONGER. The cap is on our own guess only."""
    own = min(cap, base * (2 ** max(0, int(strikes)))) * (1 + JITTER * rng())
    return max(own, float(retry_after or 0))


def iso(t):
    return datetime.fromtimestamp(t, timezone.utc).strftime("%Y-%m-%d %H:%M UTC") if t else ""


class Guard:
    def __init__(self, path=None, worker=None, clock=time.time, rng=random.random):
        self.path = path or os.path.join(HERE, STATE_NAME)
        self.worker = worker or ("cloud" if os.environ.get("GITHUB_ACTIONS") else "pc")
        self.clock, self.rng = clock, rng
        self._tl = threading.RLock()
        self._last_sync = 0.0
        self._mem = {}
        self.window_max = WINDOW_MAX
        self.shares = dict(SHARES)
        self.day_max = DAY_MAX
        self.sync_ok = None                 # None = never tried, True / False = the last try

    # ------------------------------------------------------------ the file (several programs write it)
    def _read(self):
        try:
            with open(self.path, encoding="utf-8") as f:
                d = json.load(f)
        except (OSError, ValueError):
            d = self._mem                    # unreadable just now: what this program last knew, never "no cooldowns"
        if not isinstance(d, dict):
            d = {}
        for k in ("hosts", "platforms", "leases"):
            if not isinstance(d.get(k), dict):
                d[k] = {}
        d["v"] = 1
        return d

    def _write(self, d):
        self._mem = d
        tmp = f"{self.path}.{os.getpid()}.{threading.get_ident()}.tmp"
        try:
            with open(tmp, "w", encoding="utf-8") as f:
                json.dump(d, f, separators=(",", ":"), sort_keys=True)
        except OSError:                      # disk full, folder gone: keep going on what's in memory
            return
        for i in range(5):
            try:
                os.replace(tmp, self.path)
                return
            except PermissionError:          # Windows: another program has it open this instant
                time.sleep(0.05 * (i + 1))
            except OSError:
                return
        try:
            os.remove(tmp)
        except OSError:
            pass

    @contextmanager
    def _edit(self):
        """Read, change and save the file with nobody else doing the same. If the lock can't be had in LOCK_WAIT the
        change is made anyway: losing a count is better than stopping the bot."""
        lock, got = self.path + ".lock", False
        with self._tl:
            end = time.monotonic() + LOCK_WAIT
            while time.monotonic() < end:
                try:
                    os.close(os.open(lock, os.O_CREAT | os.O_EXCL | os.O_WRONLY))
                    got = True
                    break
                except FileExistsError:
                    try:
                        if time.time() - os.path.getmtime(lock) > LOCK_STALE:
                            os.remove(lock)          # its owner died
                            continue
                    except OSError:
                        pass
                    time.sleep(0.01)
                except OSError:
                    break
            try:
                d = self._read()
                yield d
                self._write(d)
            finally:
                if got:
                    try:
                        os.remove(lock)
                    except OSError:
                        pass

    def state(self):
        with self._tl:
            return self._read()

    def host(self, host):
        return self.state()["hosts"].get(host) or {}

    # ------------------------------------------------------------ may we ask?
    def blocked(self, host, path="", shopify=False, now=None, kind="front"):
        """(reason, seconds left) when this shop must not be asked now, else None. Doesn't count anything."""
        return self._blocked(self.state(), host, path, shopify, self.clock() if now is None else now, kind)

    def _blocked(self, d, host, path, shopify, now, kind="front"):
        e = d["hosts"].get(host) or {}
        if e.get("suspended"):
            return "suspended", float("inf")
        if float(e.get("cooldown") or 0) > now:
            return e.get("why") or "cooldown", float(e["cooldown"]) - now
        part = "/" + (str(path or "").split("/") + ["", ""])[1]
        until = float((e.get("denied_paths") or {}).get(part) or 0)
        if until > now:
            return "denied", until - now
        today = datetime.fromtimestamp(now, timezone.utc).date().isoformat()
        if (e.get("days") or {}).get(today, 0) >= self.day_max:
            return "day_budget", 86400 - now % 86400
        if shopify:
            p = d["platforms"].get("shopify") or {}
            if float(p.get("rest") or 0) > now:
                return "platform_rest", float(p["rest"]) - now
            recent = [t for t in p.get("sent") or [] if -5 < now - t < WINDOW]     # (a clock set back must not jam it)
            if len(recent) >= int(self.window_max * self.shares.get(kind, 1)):
                return "platform_budget", WINDOW - (now - min(recent, default=now))
        return None

    def take(self, host, path="", shopify=False, kind="front"):
        """Ask for one request. None = go ahead (it has been counted); otherwise (reason, seconds left). kind: "front"
        (boxes), "lists" (singles) or "low" (can wait): how much of Shopify's allowance it may use (SHARES)."""
        now = self.clock()
        with self._edit() as d:
            no = self._blocked(d, host, path, shopify, now, kind)
            e = d["hosts"].setdefault(host, {})
            if no:
                e["held"] = int(e.get("held") or 0) + 1
                return no
            today = datetime.fromtimestamp(now, timezone.utc).date()
            days = {k: v for k, v in (e.get("days") or {}).items()
                    if (today - datetime.fromisoformat(k).date()).days < 14}
            days[today.isoformat()] = days.get(today.isoformat(), 0) + 1
            e.update(days=days, asked=round(now), requests=int(e.get("requests") or 0) + 1)
            if shopify:
                e["platform"] = "shopify"
                p = d["platforms"].setdefault("shopify", {})
                p["sent"] = [t for t in p.get("sent") or [] if -5 < now - t < WINDOW] + [round(now, 1)]
        return None

    # ------------------------------------------------------------ what the shop said
    def answered(self, host, status, retry_after=None, challenge=None, path="", shopify=False, problem=None):
        """Note one reply (status) or failure (status None, problem "dns" / "connect" / "tls" / "timeout" / "parse" /
        "password" / "moved"). Returns the seconds the shop is now left alone for (0 when it isn't)."""
        now, rest = self.clock(), 0.0
        with self._edit() as d:
            e = d["hosts"].setdefault(host, {})
            if status is not None:
                codes = e.setdefault("codes", {})
                codes[str(status)] = codes.get(str(status), 0) + 1
                e["status"] = int(status)
            good = status is not None and (200 <= status < 300 or status == 304) and not challenge and not problem
            if good:
                was = float(e.get("ok") or 0)
                e.update(ok=round(now), fails=0, strikes=0, denials=0, problem=None)
                e.pop("denied_since", None)
                (e.get("denied_paths") or {}).pop("/" + (str(path or "").split("/") + ["", ""])[1], None)
                e["since"] = e.get("since") if was and e.get("since") else round(now)
                if shopify:
                    d["platforms"].setdefault("shopify", {})["good"] = round(now, 1)
                return 0.0
            healthy = now - float(e.get("ok") or 0) < HEALTHY_WITHIN and not e.get("fails")
            unknown = not healthy and now - max(float(e.get("ok") or 0), float(e.get("bad") or 0)) >= HEALTHY_WITHIN
            e["fails"] = int(e.get("fails") or 0) + 1
            e["bad"] = round(now)
            e.pop("since", None)
            if challenge or status == 429 or (status == 503 and retry_after):
                e["problem"] = "challenge" if challenge else "rate_limited"
                e["challenges" if challenge else "limits"] = int(e.get("challenges" if challenge else "limits") or 0) + 1
                strikes = int(e.get("strikes") or 0)
                rest = rest_for(retry_after, strikes, rng=self.rng)
                e["strikes"] = strikes + 1
                self._cool(e, now, rest, e["problem"])
                if (retry_after or 0) > LONG_WAIT:
                    e["review"] = "asked us to wait over a week"
                if shopify:
                    self._platform(d, host, now, healthy, retry_after, unknown)
            elif status in (401, 403, 451):
                e["problem"] = "password" if problem == "password" or status == 401 else "denied"
                e["denials"] = int(e.get("denials") or 0) + 1
                e.setdefault("denied_since", round(now))
                part = "/" + (str(path or "").split("/") + ["", ""])[1]
                rest = max(DENY_PATH_WAIT, float(retry_after or 0))
                e.setdefault("denied_paths", {})[part] = round(now + rest)
                if retry_after:
                    self._cool(e, now, rest, "denied")
                if e["denials"] >= DENY_SUSPEND and now - float(e["denied_since"]) >= DENY_SPAN and not e.get("suspended"):
                    e.update(suspended=round(now), suspended_why=f"HTTP {status} every time since {iso(e['denied_since'])}",
                             review="access refused: ask the shop before asking its site again")
            elif status == 404 or status == 410:
                e["problem"] = "moved"
            else:
                e["problem"] = problem or (f"http_{status}" if status else "connect")
        return rest

    @staticmethod
    def _cool(e, now, rest, why):
        until = now + rest
        if until > float(e.get("cooldown") or 0):
            e.update(cooldown=round(until, 1), why=why, set_at=round(now, 1))

    def _platform(self, d, host, now, healthy, retry_after, unknown=False):
        p = d["platforms"].setdefault("shopify", {})
        hits = {h: t for h, t in (p.get("hits") or {}).items() if now - t < TRIP_WINDOW}
        if healthy or (unknown and now - float(p.get("good") or 0) >= TRIP_WINDOW):
            hits[host] = round(now, 1)
        p["hits"] = hits
        if len(hits) >= TRIP_SHOPS and float(p.get("rest") or 0) <= now:
            trips = 0 if now - float(p.get("tripped") or 0) > REST_FORGET else int(p.get("trips") or 0)
            rest = max(min(REST_MAX, REST_FIRST * 2 ** trips) * (1 + JITTER * self.rng()), float(retry_after or 0))
            p.update(rest=round(now + rest, 1), tripped=round(now), trips=trips + 1, hits={},
                     total_trips=int(p.get("total_trips") or 0) + 1)

    def note_pause(self, host, until, why="challenge"):
        """A pause decided elsewhere (captcha_watch.py): kept here too, so the other copy and the next run see it."""
        now = self.clock()
        with self._edit() as d:
            self._cool(d["hosts"].setdefault(host, {}), now, max(0.0, float(until) - now), why)

    def scan(self, host, status, products=0, matched=None, quarantined=None, pages=0, reason="", method=None):
        """Note one catalogue read: status "complete", "partial", "suspect", "empty" or "failed"."""
        now = self.clock()
        with self._edit() as d:
            e = d["hosts"].setdefault(host, {})
            s = e.setdefault("scan", {})
            s.update(last=round(now), status=status, n=int(products), pages=int(pages), reason=str(reason)[:120])
            if matched is not None:
                s["matched"] = int(matched)
            if quarantined is not None:
                s["quarantined"] = int(quarantined)
            if method:
                s["method"] = method
            if status == "complete":
                s.update(complete=round(now), complete_n=int(products))

    # ------------------------------------------------------------ a person decides
    def clear(self, host):
        """Forget this shop's cooldown (a person said try now). The other copy forgets it at its next sync."""
        with self._edit() as d:
            e = d["hosts"].setdefault(host, {})
            for k in ("cooldown", "why", "denied_paths"):
                e.pop(k, None)
            e.update(cleared=round(self.clock(), 1), strikes=0)

    def suspend(self, host, why):
        with self._edit() as d:
            d["hosts"].setdefault(host, {}).update(suspended=round(self.clock()), suspended_why=str(why)[:160])

    def lift(self, host):
        with self._edit() as d:
            e = d["hosts"].setdefault(host, {})
            for k in ("suspended", "suspended_why", "review", "denied_since", "cooldown", "why", "denied_paths"):
                e.pop(k, None)
            e.update(denials=0, strikes=0, cleared=round(self.clock(), 1))

    def permission(self, host, status, note=""):
        """What the shop has said about OneMate using its prices: "granted", "asked", "refused" or "not asked"."""
        if status not in ("granted", "asked", "refused", "not asked"):
            raise ValueError("permission is granted, asked, refused or not asked")
        with self._edit() as d:
            d["hosts"].setdefault(host, {})["permission"] = {"status": status, "note": str(note)[:200],
                                                             "on": iso(self.clock())[:10]}
        if status == "refused":
            self.suspend(host, "the shop said no")

    def permitted(self, host):
        return (self.host(host).get("permission") or {}).get("status") == "granted"

    # ------------------------------------------------------------ one worker at a time
    def lease(self, name, ttl, cfg=None):
        """True if this worker may do `name` (a catalogue read) for the next ttl seconds. Asks the database too when it
        is set up, so the PC and the cloud can't both read the same shop."""
        now = self.clock()
        me = f"{self.worker}:{os.getpid()}"
        with self._edit() as d:
            cur = d["leases"].get(name) or {}
            if cur.get("by") not in (None, me) and float(cur.get("until") or 0) > now:
                return False
            d["leases"] = {k: v for k, v in d["leases"].items() if float(v.get("until") or 0) > now}
            d["leases"][name] = {"by": me, "until": round(now + ttl)}
        got = self._rpc(cfg, "bot_retailer_lease", {"p_worker": self.worker, "p_name": name, "p_ttl": int(ttl)})
        if got is False:
            self.release(name)
            return False
        return True

    def release(self, name, cfg=None):
        with self._edit() as d:
            if (d["leases"].get(name) or {}).get("by") == f"{self.worker}:{os.getpid()}":
                d["leases"].pop(name, None)
        if cfg:
            self._rpc(cfg, "bot_retailer_lease", {"p_worker": self.worker, "p_name": name, "p_ttl": 0})

    # ------------------------------------------------------------ the other copy
    def _rpc(self, cfg, fn, args, opener=None):
        cfg = cfg or {}
        token = cfg.get("app_feed_token") or os.environ.get("APP_FEED_TOKEN") or ""
        key = cfg.get("app_anon_key") or os.environ.get("APP_ANON_KEY") or ""
        if not token or not key or not cfg.get("retailer_sync", True):
            return None
        req = urllib.request.Request((cfg.get("app_url") or SUPABASE_URL).rstrip("/") + "/rest/v1/rpc/" + fn,
                                     data=json.dumps(dict(args, p_token=token)).encode(), method="POST",
                                     headers={"apikey": key, "Authorization": "Bearer " + key,
                                              "Content-Type": "application/json"})
        try:
            with (opener or urllib.request.urlopen)(req, timeout=15) as r:
                return json.loads(r.read().decode() or "null")
        except Exception:  # noqa: BLE001 - the other copy being unreachable must never stop this one
            return None

    def sync(self, cfg, force=False, opener=None):
        """Send what this copy knows, take in what the other copy knows. True when it worked, None when not set up."""
        now = self.clock()
        if not force and now - self._last_sync < SYNC_EVERY:
            return self.sync_ok
        self._last_sync = now
        mine = self.state()
        rows = []
        for h, e in mine["hosts"].items():
            rows.append({"host": h, "cooldown": e.get("cooldown") or 0, "why": e.get("why"), "set_at": e.get("set_at") or 0,
                         "cleared": e.get("cleared") or 0, "suspended": e.get("suspended") or 0,
                         "suspended_why": e.get("suspended_why"),
                         "health": {k: v for k, v in e.items() if k not in SHARED}})
        p = mine["platforms"].get("shopify") or {}
        rows.append({"host": "platform:shopify", "cooldown": p.get("rest") or 0, "why": "platform_rest",
                     "set_at": p.get("tripped") or 0, "cleared": 0, "suspended": 0, "suspended_why": None,
                     "health": {"trips": p.get("total_trips") or 0}})
        got = self._rpc(cfg, "bot_retailer_sync", {"p_worker": self.worker, "p_rows": rows}, opener)
        if not isinstance(got, list):
            self.sync_ok = False if (cfg or {}).get("app_feed_token") else None
            return self.sync_ok
        self.merge(got)
        self.sync_ok = True
        return True

    def merge(self, rows):
        """Take in the other copy's rows: the LATER cooldown wins, unless a person cleared it after it was set; a
        suspension anywhere is a suspension here, unless lifted after."""
        with self._edit() as d:
            for r in rows or []:
                h = str((r or {}).get("host") or "")
                if h == "platform:shopify":
                    p = d["platforms"].setdefault("shopify", {})
                    p["rest"] = max(float(p.get("rest") or 0), float(r.get("cooldown") or 0))
                    continue
                if not h:
                    continue
                e = d["hosts"].setdefault(h, {})
                cleared = max(float(e.get("cleared") or 0), float(r.get("cleared") or 0))
                if cleared:
                    e["cleared"] = cleared
                if e.get("cooldown") and float(e.get("set_at") or 0) <= cleared:     # first, or a void one could hide a new one
                    e.pop("cooldown", None)
                    e.pop("why", None)
                if float(r.get("set_at") or 0) > cleared and float(r.get("cooldown") or 0) > float(e.get("cooldown") or 0):
                    e.update(cooldown=float(r["cooldown"]), why=r.get("why") or "cooldown", set_at=float(r["set_at"]))
                if float(r.get("suspended") or 0) > cleared and not e.get("suspended"):
                    e.update(suspended=float(r["suspended"]), suspended_why=r.get("suspended_why") or "")
                if e.get("suspended") and float(e["suspended"]) <= cleared:
                    e.pop("suspended", None)
                    e.pop("suspended_why", None)
                scan = (r.get("health") or {}).get("scan") or {}
                if float(scan.get("complete") or 0) > float((e.get("scan") or {}).get("complete") or 0):
                    e["scan"] = scan              # the other copy read the catalogue more recently


# ---------------------------------------------------------------- in words
HEALTHY, LIMITED, RESTRICTED, CHALLENGED, OUTDATED, PARSER, NETWORK, LOCKED, UNKNOWN = (
    "Healthy", "Temporarily rate limited", "Persistent access restriction", "CAPTCHA challenge", "Outdated endpoint",
    "Parser failure", "DNS or connection failure", "Password-protected storefront", "Unknown or insufficient evidence")


def classify(e, now=None):
    """The state of one shop's record, in the words the report uses. A 429 or a challenge alone is never
    "persistent": that takes refusals of access over DENY_SPAN, or a person saying so."""
    now = time.time() if now is None else now
    if not e or not (e.get("ok") or e.get("bad")):
        return UNKNOWN
    if e.get("suspended"):
        return RESTRICTED
    p = e.get("problem")
    if not p:
        return HEALTHY if now - float(e.get("ok") or 0) < 7 * 86400 else UNKNOWN
    if now - float(e.get("bad") or 0) > 7 * 86400:
        return UNKNOWN                       # an old refusal says nothing about today
    if p == "challenge":
        return CHALLENGED
    if p == "rate_limited":
        return LIMITED
    if p == "password":
        return LOCKED
    if p == "denied":
        return RESTRICTED if int(e.get("denials") or 0) >= DENY_SUSPEND else UNKNOWN
    if p in ("moved", "empty"):
        return OUTDATED
    if p == "parse":
        return PARSER
    if p in ("dns", "connect", "tls", "timeout"):
        return NETWORK
    return UNKNOWN


def report(guard, names=None, now=None):
    """The private health table, one dict per shop, worst first."""
    now = guard.clock() if now is None else now
    d, out = guard.state(), []
    for h, e in d["hosts"].items():
        s = e.get("scan") or {}
        out.append({"shop": (names or {}).get(h, h), "host": h, "state": classify(e, now),
                    "last_ok": iso(e.get("ok")), "last_asked": iso(e.get("asked")), "status": e.get("status"),
                    "problem": e.get("problem") or "", "fails": e.get("fails") or 0, "requests": e.get("requests") or 0,
                    "held": e.get("held") or 0, "limits": e.get("limits") or 0, "challenges": e.get("challenges") or 0,
                    "cooldown": iso(e.get("cooldown")) if float(e.get("cooldown") or 0) > now else "",
                    "last_complete": iso(s.get("complete")), "last_scan": s.get("status") or "", "products": s.get("n"),
                    "matched": s.get("matched"), "quarantined": s.get("quarantined"), "method": s.get("method") or "",
                    "permission": (e.get("permission") or {}).get("status") or "not asked", "review": e.get("review") or ""})
    order = [RESTRICTED, LOCKED, CHALLENGED, LIMITED, OUTDATED, PARSER, NETWORK, UNKNOWN, HEALTHY]
    return sorted(out, key=lambda r: (order.index(r["state"]), r["shop"].lower()))


def main(argv=None):
    import argparse
    a = argparse.ArgumentParser(description="Shop health and cooldowns (private: nothing here is posted or committed)")
    a.add_argument("--clear", metavar="HOST", help="forget one shop's cooldown")
    a.add_argument("--lift", metavar="HOST", help="lift one shop's suspension")
    a.add_argument("--permission", nargs=2, metavar=("HOST", "STATUS"), help='"granted", "asked", "refused" or "not asked"')
    a = a.parse_args(argv)
    g = Guard()
    if a.clear:
        g.clear(a.clear)
    if a.lift:
        g.lift(a.lift)
    if a.permission:
        g.permission(*a.permission)
    rows = report(g)
    if not rows:
        print("No shop has been asked anything yet.")
    for r in rows:
        print(f"{r['shop']:<34} {r['state']:<34} last good {r['last_ok'] or 'never':<21} "
              f"fails {r['fails']:<3} 429s {r['limits']:<4} challenges {r['challenges']:<4}"
              + (f" resting until {r['cooldown']}" if r["cooldown"] else "") + (f"  ! {r['review']}" if r["review"] else ""))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

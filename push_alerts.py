"""Price-alert phone notifications for the OneMate app.

Runs on GitHub each morning after the price files update (.github/workflows/push-alerts.yml):
  1. makes the notification key pair once and keeps the private half in the app's database (table app_keys,
     readable only with the service key); the public half goes in push_public_key.txt for the app;
  2. checks every watchlist price alert against today's prices (same rule as the app: eBay sold median when
     there are 3+ sales and it isn't 4x off TCGplayer, else TCGplayer market), in A$;
  3. sends one notification per alert when it's first crossed (remembered in watchlist.notified), and
     forgets it again once the price moves back, so it can fire next time;
  4. ban-list news to owners of affected cards, and "a card you watch is in a deck that just won"
     (winning decklists from meta.json, written by meta_radar.py).

Needs SUPABASE_URL and SUPABASE_SERVICE_KEY (already repo secrets for ebay_comps.py) and the tables from
market-app/supabase/2026-11-24.sql. `--test` sends a "notifications are on" message to every phone.
"""
import argparse
import base64
import datetime
import json
import os
import re
import sys
from hunter_pages import pages
from sold_now import sold_now
import urllib.error
import urllib.parse
import urllib.request

SITE = "https://onemate.au/"
HERE = os.path.dirname(os.path.abspath(__file__))


def key_kind(key):
    """What sort of Supabase key the secret holds (never prints the key itself)."""
    if key.startswith("sb_secret_"):
        return "secret key"
    if key.startswith("sb_publishable_"):
        return "PUBLISHABLE key (public, can't read other people's rows)"
    if key.count(".") == 2:
        try:
            part = key.split(".")[1]
            role = json.loads(base64.urlsafe_b64decode(part + "=" * (-len(part) % 4))).get("role")
            return f"legacy JWT key, role={role}"
        except Exception:  # noqa: BLE001
            return "unreadable JWT"
    return "unknown format"


def sb(method, path, body=None, prefer=None):
    url = os.environ["SUPABASE_URL"].rstrip("/") + "/rest/v1/" + path
    key = os.environ["SUPABASE_SERVICE_KEY"].strip()
    h = {"apikey": key, "Content-Type": "application/json"}
    if key.count(".") == 2:          # legacy JWT keys also go in Authorization; new sb_secret_ keys only in apikey
        h["Authorization"] = "Bearer " + key
    if prefer:
        h["Prefer"] = prefer
    req = urllib.request.Request(url, data=None if body is None else json.dumps(body).encode(), headers=h, method=method)
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            t = r.read().decode()
            return json.loads(t) if t.strip() else None
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"{method} {path}: {e.code} {e.read().decode()[:300]}")


def pro_state(strict=False):
    """(pro_live, ids) from the app's Pro switch (market-app/supabase/2026-11-29-earn.sql). While Pro is off, or
    before that update is run, live is False and everyone gets every feature. ids = members until now + owners."""
    try:
        s = sb("GET", "app_settings?select=value&key=eq.pro_live") or []
        live = bool(s) and s[0].get("value") is True
        if not live:
            return False, set()
        now = datetime.datetime.now(datetime.timezone.utc).isoformat()
        ids = {r["user_id"] for r in pages(sb, "members?select=user_id&order=user_id&until=gt." + urllib.parse.quote(now))}
        ids |= {r["user_id"] for r in (sb("GET", "owners?select=user_id") or [])}
        return True, ids
    except RuntimeError:
        if strict:
            raise
        return False, set()


def keys():
    """VAPID key pair: (private PEM, public key for the app). Made once, kept in app_keys."""
    rows = sb("GET", "app_keys?select=name,value&name=in.(vapid_private,vapid_public)")
    have = {r["name"]: r["value"] for r in rows or []}
    if "vapid_private" in have and "vapid_public" in have:
        return have["vapid_private"], have["vapid_public"]
    from cryptography.hazmat.primitives import serialization
    from cryptography.hazmat.primitives.asymmetric import ec
    k = ec.generate_private_key(ec.SECP256R1())
    pem = k.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()).decode()
    pub = k.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)
    pub64 = base64.urlsafe_b64encode(pub).decode().rstrip("=")
    sb("POST", "app_keys", [{"name": "vapid_private", "value": pem}, {"name": "vapid_public", "value": pub64}], prefer="resolution=merge-duplicates")
    print("made a new notification key pair")
    return pem, pub64


def prices():
    cat = json.load(open(os.path.join(HERE, "market_catalog.json")))
    # 20 Dec 2026: sold prices through printing_identity.guard (top_pick.load_comps), the same view the deals board
    # and card pages get, so a price two printings share can't fire an alert. If that can't be loaded there are no
    # eBay prices this run (TCGplayer's still work): never the unguarded file.
    try:
        import top_pick as tp
        comps = tp.load_comps(HERE).get("items") or {}
    except Exception as e:  # noqa: BLE001
        print(f"::warning::price alerts: sold prices not loaded ({type(e).__name__}: {e}); TCGplayer prices only")
        comps = {}
    fx = cat["meta"].get("fx") or 1.5
    cards = {"t:" + c[0]: {"num": c[2], "name": c[3], "m": c[6]} for c in cat["cards"]}

    def ref_usd(k):
        c, e = cards.get(k), comps.get(k)
        m = c["m"] if c else None
        med = e.get("median") if e and not e.get("none") else None
        off = med is not None and m is not None and m >= 3 and (med < m / 4 or med > m * 4)
        if med is not None and (e.get("count") or 0) >= 3 and not off:
            return sold_now(e)
        if m is not None:
            return m
        return sold_now(e) if med is not None and not off else None

    return cards, ref_usd, fx


def send_expo(token, payload):
    """The iPhone / Android app: Expo's push service delivers to Apple and Google. Same answers as send()."""
    body = {"to": token, "title": payload.get("title"), "body": payload.get("body"), "sound": "default",
            "data": {"url": payload.get("url") or SITE}, "ttl": 86400}
    req = urllib.request.Request("https://exp.host/--/api/v2/push/send", data=json.dumps(body).encode(),
                                 headers={"Content-Type": "application/json", "Accept": "application/json"}, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            res = json.loads(r.read().decode() or "{}")
    except Exception as e:  # network or Expo trouble: try again next run
        return f"error expo: {str(e)[:120]}"
    t = (res.get("data") or {}) if isinstance(res.get("data"), dict) else ((res.get("data") or [{}])[0])
    if t.get("status") == "ok":
        return "ok"
    if (t.get("details") or {}).get("error") == "DeviceNotRegistered":
        return "gone"
    return f"error expo: {t.get('message') or res}"[:160]


def with_japanese(rows, cards, ref_usd):
    """30 Dec 2026: price alerts on Japanese cards ("j:<Bandai id>"). The app let people set them, but this job skipped
    them, so they only ever showed inside the app. Priced as the card page prices them (collection_value.japanese). The
    Japanese files are only read when someone has such an alert. (cards with the Japanese ones added, the price rule); `cards` itself is left alone."""
    if not any(str(w["card"]).startswith("j:") and (w.get("below") is not None or w.get("above") is not None) for w in rows):
        return cards, ref_usd
    import collection_value
    v = collection_value.load(HERE)
    names = {**cards, **{k: {"num": r[2], "name": f"{r[3]} (Japanese)", "m": None} for k, r in v.jp.items()}}
    return names, lambda k: v.japanese(k)[0] if k.startswith("j:") else ref_usd(k)


def send(pem, sub, payload):
    if isinstance(sub, dict) and sub.get("expo"):
        return send_expo(sub["expo"], payload)
    from py_vapid import Vapid
    from pywebpush import WebPushException, webpush
    try:
        webpush(subscription_info=sub, data=json.dumps(payload), vapid_private_key=Vapid.from_pem(pem.encode()), vapid_claims={"sub": "https://onemate.au"}, ttl=86400)
        return "ok"
    except WebPushException as e:
        code = getattr(e.response, "status_code", None)
        return "gone" if code in (404, 410) else f"error {code}: {str(e)[:120]}"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--test", action="store_true", help="send a test message to every phone")
    a = ap.parse_args()
    if not os.environ.get("SUPABASE_URL") or not os.environ.get("SUPABASE_SERVICE_KEY"):
        print("::notice::SUPABASE_URL / SUPABASE_SERVICE_KEY not set: no notifications sent")
        return 0
    print("database key:", key_kind(os.environ["SUPABASE_SERVICE_KEY"].strip()))
    try:
        pem, pub = keys()
    except RuntimeError as e:
        print(f"::notice::notification tables not set up yet (run market-app/supabase/2026-11-24.sql): {e}")
        return 0
    path = os.path.join(HERE, "push_public_key.txt")
    if not os.path.exists(path) or open(path).read().strip() != pub:
        open(path, "w").write(pub + "\n")
        print("wrote push_public_key.txt")

    subs = sb("GET", "push_subs?select=endpoint,user_id,sub") or []
    by_user = {}
    for s in subs:
        by_user.setdefault(s["user_id"], []).append(s)
    print(f"{len(subs)} phones signed up for notifications")

    def deliver(uid, payload):
        n = 0
        for s in by_user.get(uid, []):
            r = send(pem, s["sub"], payload)
            if r == "gone":
                sb("DELETE", "push_subs?endpoint=eq." + urllib.parse.quote(s["endpoint"], safe=""))
            elif r == "ok":
                n += 1
            else:
                print("  ", r)
        return n

    if a.test:
        for uid in by_user:
            print("test →", deliver(uid, {"title": "Notifications are on", "body": "Your price alerts will arrive here.", "url": SITE, "tag": "test"}))
        return 0

    cards, ref_usd, fx = prices()
    rows = sb("GET", "watchlist?select=user_id,card,below,above,notified") or []
    names, ref_usd = with_japanese(rows, cards, ref_usd)
    sent = 0
    for w in rows:
        k = w["card"]
        if not k.startswith(("t:", "j:")) or (w.get("below") is None and w.get("above") is None):
            continue
        usd = ref_usd(k)
        if usd is None:
            continue
        aud = usd * fx
        hit = "below" if w.get("below") is not None and aud <= float(w["below"]) else "above" if w.get("above") is not None and aud >= float(w["above"]) else None
        q = f"watchlist?user_id=eq.{w['user_id']}&card=eq.{urllib.parse.quote(k, safe='')}"
        if hit and w.get("notified") != hit:
            c = names.get(k, {"name": k, "num": ""})
            at = float(w[hit])
            payload = {"title": f"{c['name']} {'dropped to' if hit == 'below' else 'rose to'} A${aud:,.2f}",
                       "body": f"{c['num']} · your alert was A${at:,.2f}", "url": SITE + "card/" + k, "tag": k}
            n = deliver(w["user_id"], payload)
            sent += n
            if n:
                sb("PATCH", q, {"notified": hit, "notified_at": datetime.datetime.now(datetime.timezone.utc).isoformat()})
            print(f"{c['num']} {hit} {aud:.2f} → {n} phones")
        elif not hit and w.get("notified"):
            sb("PATCH", q, {"notified": None, "notified_at": None})
    print(f"sent {sent} notifications")
    sent_ban = ban_alerts(cards, deliver, by_user)
    print(f"sent {sent_ban} ban-list notifications")
    sent_meta = meta_alerts(cards, deliver, by_user, sb("GET", "watchlist?select=user_id,card") or [])
    print(f"sent {sent_meta} top-deck notifications")
    try:
        sent_trial = trial_reminders(deliver, by_user)
        print(f"sent {sent_trial} trial reminders")
    except Exception as e:  # noqa: BLE001
        print(f"::warning::trial reminders failed: {type(e).__name__}: {e}")
    try:
        sent_own = collection_alerts(cards, fx, deliver, by_user)
        print(f"sent {sent_own} collection notifications")
    except Exception as e:  # noqa: BLE001  (never stop the price alerts above from being saved)
        print(f"::warning::collection alerts failed: {type(e).__name__}: {e}")
    return 0


# ---------------------------------------------------------------- free Pro trial ending (8 Dec 2026)
def trial_reminders(deliver, by_user, now=None):
    """One notification the morning before a free trial ends (supabase/2026-12-08e-pro-trial.sql). Stateless: this runs
    once a day, and the window is 24 hours wide, so each trial is caught exactly once."""
    if not by_user:
        return 0
    live, _ = pro_state()
    if not live:
        return 0
    now = now or datetime.datetime.now(datetime.timezone.utc)
    lo, hi = (now + datetime.timedelta(hours=12)).isoformat(), (now + datetime.timedelta(hours=36)).isoformat()
    try:
        rows = sb("GET", "members?select=user_id,until&source=eq.trial&until=gte." + urllib.parse.quote(lo) + "&until=lt." + urllib.parse.quote(hi)) or []
        price = (sb("GET", "app_settings?select=value&key=eq.pro_price") or [{}])[0].get("value")
    except RuntimeError as e:
        print(f"::notice::trial reminders skipped: {e}")
        return 0
    sent = 0
    for r in rows:
        if r["user_id"] not in by_user:
            continue
        body = "Keep unlimited scans, alerts on your cards and the weekly report" + (f" for {price}." if isinstance(price, str) and price else ".")
        sent += deliver(r["user_id"], {"title": "Your free Pro trial ends tomorrow", "body": body, "url": SITE + "pro", "tag": "trial-end"})
    return sent


# ---------------------------------------------------------------- your own collection (Pro, 8 Dec 2026)
# Two alerts about the cards you own, for Pro members (everyone while Pro is switched off), each switchable in
# Profile → Phone notifications (notify_prefs.moves / .weekly, supabase/2026-12-08c-collection-alerts.sql; no row or
# column = on):
#   moves:  a card you own is up or down MOVE_PCT+ over 7 days, or reaches its highest price ever. It only fires when a
#           move first crosses the line (at the last run it hadn't), and a new high only when the previous high is
#           HIGH_GAP+ days old, so a card that keeps climbing doesn't ping every morning.
#   weekly: Monday (Melbourne): collection value now vs 7 days ago, and the biggest mover, opening /report.
# Moves use TCGplayer market prices from price_history/<set>.json (long_history.py), the same as the app's charts.
# Graded items, items with your own value, Japanese (j:) and custom items are left out of moves (there is no daily
# price for them), and items under MOVE_MIN_AUD each. The Monday total counts them all (collection_value.py).
#
# 30 Dec 2026, two faults put right. The history files hold a point only when a price CHANGED, and both alerts took the
# last point's date for "how old is this price":
#   - the Monday total left out every card whose price had held for 3 days, about a third of a collection;
#   - a card that jumped and then held was seen as "moved today" for up to three mornings, and pinged each time.
# The age of the prices is now the price file's own day (price_day), a price holds until the next one, and the day the
# last run had read up to is kept in moves_alerts_sent.json: only a price newer than that can start an alert.
MOVE_PCT, MOVE_MIN_AUD, HIGH_GAP, FRESH_DAYS = 0.20, 10.0, 14, 3
GRADED = re.compile(r"psa|bgs|cgc|beckett|graded", re.I)


def mel_today():
    try:
        from zoneinfo import ZoneInfo
        return datetime.datetime.now(ZoneInfo("Australia/Melbourne")).date()
    except Exception:  # noqa: BLE001
        return datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=11))).date()


def price_on(series, day):
    """Last price on or before day (ordinal), else None. series = [[ordinal, usd], ...] oldest first."""
    v = None
    for d, p in series:
        if d > day:
            break
        v = p
    return v


def price_day(series, here=HERE):
    """The day the price files are up to (ordinal): price_signals.json, written by the same job as the history. Without it,
    the newest price among the cards at hand. None when there is nothing to go on."""
    try:
        d = json.load(open(os.path.join(here, "price_signals.json"))).get("day")
        if d:
            return int(d)
    except (OSError, ValueError, AttributeError):
        pass
    return max((s[-1][0] for s in series.values() if s), default=None)


def card_move(series, day, since=None):
    """What the price file of `day` says about one card: {'pct', 'high', 'now', 'then'} or None when its price hasn't changed
    since `since`, the day the last run had read up to (default: the day before).
    pct = 7-day change when it has crossed ±MOVE_PCT since then (else None); high = first new highest price in HIGH_GAP days."""
    if not series or len(series) < 2:
        return None
    since = day - 1 if since is None else max(since, day - FRESH_DAYS)
    last, now = series[-1]
    if last <= since:                                 # no new price: whatever it did, the last run saw it
        return None
    then = price_on(series, day - 7)
    prev, prev_then = price_on(series, since), price_on(series, since - 7)
    pct = None
    if then and then > 0:
        p = now / then - 1
        q = prev / prev_then - 1 if prev and prev_then else 0
        if abs(p) >= MOVE_PCT and not (abs(q) >= MOVE_PCT and (q > 0) == (p > 0)):
            pct = p
    earlier = [x for x in series if x[0] <= since]
    top = max(earlier, key=lambda x: x[1], default=None)
    high = bool(top) and now > top[1] * 1.001 and top[0] <= last - HIGH_GAP
    if pct is None and not high:
        return {"pct": None, "high": False, "now": now, "then": then}
    return {"pct": pct, "high": high, "now": now, "then": then}


def own_rows(owned):
    """Owned rows the alerts can price: TCGplayer cards and sealed, not sold, not graded, no value of your own."""
    out = []
    for o in owned:
        k = o.get("card") or ""
        if not k.startswith("t:") or o.get("status") == "sold" or o.get("value") not in (None, ""):
            continue
        if GRADED.search(o.get("cond") or ""):
            continue
        out.append(o)
    return out


def load_series(keys, groups):
    """{card key: [[ordinal, usd], ...]} for the given t: keys, from the per-set price_history files."""
    need = {}
    for k in keys:
        g = groups.get(k)
        if g:
            need.setdefault(g, set()).add(k)
    out = {}
    for g, ks in need.items():
        try:
            data = json.load(open(os.path.join(HERE, "price_history", f"{g}.json")))
        except (OSError, ValueError):
            continue
        for k in ks:
            s = data.get(k[2:])
            if s:
                out[k] = s
    return out


def eligible(by_user, prefs, kind, live, pro):
    """People with a phone signed up, Pro (or Pro off), who haven't switched this alert off."""
    return {uid for uid in by_user if (not live or uid in pro) and prefs.get(uid, {}).get(kind, True) is not False}


def moves_message(hits, cards, fx):
    """One notification for one person's moved cards. hits = [(key, qty, move)], biggest first."""
    def name(k):
        return (cards.get(k) or {}).get("name") or k
    def what(m):
        if m["pct"] is not None:
            return f"{'+' if m['pct'] > 0 else '−'}{abs(m['pct']) * 100:.0f}%"
        return "new high"
    k, qty, m = hits[0]
    if len(hits) == 1:
        if m["pct"] is not None:
            title = f"{name(k)} is {'up' if m['pct'] > 0 else 'down'} {abs(m['pct']) * 100:.0f}% this week"
        else:
            title = f"{name(k)} just hit its highest price"
        num = (cards.get(k) or {}).get("num") or ""
        body = " · ".join(x for x in [num, f"now about A${m['now'] * fx:,.2f}", f"you own {qty}" if qty > 1 else "you own it"] if x)
        if m["pct"] is not None and m["high"]:
            body += " · highest price ever"
        return {"title": title, "body": body, "url": SITE + "card/" + k, "tag": "moves-" + k}
    parts = [f"{name(k)} {what(m)}" for k, _, m in hits[:3]]
    more = len(hits) - 3
    return {"title": f"{len(hits)} cards you own moved", "body": ", ".join(parts) + (f" and {more} more" if more > 0 else ""),
            "url": SITE + "report", "tag": "moves"}


def weekly_message(rows, series, cards, fx, day, worth=None, before=None):
    """Monday report notification for one person, or None when nothing they own has a price. day: what the prices are up
    to (price_day). worth(row) -> (A$ each, where from), collection_value.Values.item; without it, TCGplayer prices only.
    before(row) -> A$ each a week earlier for a price that rests on eBay sales (collection_value.Values.before), or None.
    A price holds until it changes, so a card that hasn't moved for a month counts at its price, not as missing."""
    now_t = then_t = 0.0                              # A$
    best = None
    for o in rows:
        s = series.get(o.get("card"))
        now, src = worth(o) if worth else (None, "tcgplayer")
        if src in (None, "tcgplayer") and s:          # the only prices with a day-by-day history
            now = s[-1][1] * fx
            then = (price_on(s, day - 7) or s[-1][1]) * fx
        else:
            then = (before(o) if before and src == "ebay" else None) or now
        if now is None:
            continue
        q = max(1, int(float(o.get("qty") or 1)))
        now_t += now * q
        then_t += then * q
        ch = (now - then) * q
        if then and abs(now / then - 1) >= 0.01 and (best is None or abs(ch) > abs(best[1])):
            best = (o["card"], ch, now / then - 1)
    if now_t < 1:
        return None
    pct = now_t / then_t - 1 if then_t else 0
    if abs(pct) < 0.0005:
        title = "Your week: collection steady"
    else:
        title = f"Your week: collection {'up' if pct > 0 else 'down'} {abs(pct) * 100:.1f}%"
    diff = now_t - then_t
    body = f"Now about A${now_t:,.0f} ({'+' if diff >= 0 else '−'}A${abs(diff):,.0f})."
    if best:
        nm = (cards.get(best[0]) or {}).get("name") or best[0]
        body += f" Biggest mover: {nm} {'+' if best[2] > 0 else '−'}{abs(best[2]) * 100:.0f}%."
    body += " Tap for your report."
    return {"title": title, "body": body, "url": SITE + "report", "tag": "weekly"}


MOVES_SENT = "moves_alerts_sent.json"      # {"day": the price day the last run had read up to}


def collection_alerts(cards, fx, deliver, by_user, now_day=None, here=HERE):
    if not by_user:
        return 0
    live, pro = pro_state()
    try:
        prefs = {r["user_id"]: r for r in (sb("GET", "notify_prefs?select=user_id,moves,weekly") or [])}
    except RuntimeError:                      # columns not added yet (2026-12-08c SQL): everyone keeps both on
        prefs = {}
    day = now_day or mel_today()
    want_moves = eligible(by_user, prefs, "moves", live, pro)
    want_week = eligible(by_user, prefs, "weekly", live, pro) if day.isoweekday() == 1 else set()
    if not want_moves and not want_week:
        return 0
    all_rows = [o for o in sb("GET", "owned?select=user_id,card,qty,status,cond,value,lang") or [] if o.get("status") != "sold"]
    cat = json.load(open(os.path.join(HERE, "market_catalog.json")))
    groups = {"t:" + c[0]: c[1] for c in cat["cards"]}
    mine, everything = {}, {}
    for o in own_rows(all_rows):
        if o["user_id"] in want_moves:
            mine.setdefault(o["user_id"], []).append(o)
    for o in all_rows:
        if o["user_id"] in want_week:
            everything.setdefault(o["user_id"], []).append(o)
    series = load_series({o["card"] for people in (mine, everything) for rows in people.values() for o in rows if o.get("card")}, groups)
    upto = price_day(series, here)
    if series and (upto is None or upto < day.toordinal() - FRESH_DAYS):
        print("::warning::collection alerts: the price files are out of date, nothing sent")
        return 0
    path = os.path.join(here, MOVES_SENT)
    try:
        since = json.load(open(path)).get("day")
    except (OSError, ValueError, AttributeError):
        since = None                          # first run: only prices that changed on the newest day
    moved = {}
    for k, s in series.items():
        m = card_move(s, upto, since)
        if m and (m["pct"] is not None or m["high"]) and m["now"] * fx >= MOVE_MIN_AUD:
            moved[k] = m
    sent = 0
    for uid, rows in mine.items():
        qty = {}
        for o in rows:
            if o["card"] in moved:
                qty[o["card"]] = qty.get(o["card"], 0) + max(1, int(float(o.get("qty") or 1)))
        if qty:
            hits = sorted(((k, n, moved[k]) for k, n in qty.items()),
                          key=lambda h: -abs((h[2]["now"] - (h[2]["then"] or h[2]["now"])) * h[1]) - (1e6 if h[2]["pct"] is not None else 0))
            n = deliver(uid, moves_message(hits, cards, fx))
            sent += n
            print(f"moves → user with {len(hits)} moved cards: {n} phones")
    if upto and upto != since:
        with open(path, "w") as f:
            json.dump({"day": upto}, f)
    if everything:
        import collection_value
        values = collection_value.load(HERE)
        try:                                  # which language each person tracks a card in decides its sold price
            tracked = {(r["user_id"], r["card"]): r.get("lang") or "en" for r in sb("GET", "watch?select=user_id,card,lang") or []}
        except RuntimeError:
            tracked = {}
        for uid, rows in everything.items():
            msg = weekly_message(rows, series, cards, fx, upto or day.toordinal(), lambda o: values.item(o, tracked.get((uid, o.get("card")))),
                                 lambda o: values.before(o, (upto or day.toordinal()) - 7))
            if msg:
                n = deliver(uid, msg)
                sent += n
                print(f"weekly report → {n} phones")
    return sent


def ban_alerts(cards, deliver, by_user):
    """Ban-list news from game.json, sent once to phones of people who own an affected card."""
    try:
        game = json.load(open(os.path.join(HERE, "game.json")))
    except Exception as e:
        print(f"::notice::game.json not read: {e}")
        return 0
    path = os.path.join(HERE, "game_alerts_sent.json")
    done = json.load(open(path)) if os.path.exists(path) else []
    today = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=11))).date().isoformat()
    todo = [n for n in game.get("news", []) if n.get("kind") == "ban" and n["id"] not in done
            and n.get("announced", "") <= today and n.get("effective", "9999") >= today]
    if not todo:
        return 0
    owned = sb("GET", "owned?select=user_id,card,num,status") or []
    def num_of(o):
        if o.get("num"):
            return o["num"].upper()
        c = cards.get(o.get("card") or "", {})
        return (c.get("num") or "").upper()
    mine = {}
    for o in owned:
        if o.get("status") == "sold":
            continue
        mine.setdefault(o["user_id"], set()).add(num_of(o))
    sent = 0
    for n in todo:
        hit = set(c.upper() for c in n.get("cards", []))
        for uid, nums in mine.items():
            have = sorted(hit & nums)
            if not have or uid not in by_user:
                continue
            payload = {"title": "Ban list: " + n["title"],
                       "body": f"From {datetime.date.fromisoformat(n['effective']).strftime('%-d %b')}. You own {', '.join(have)}. Check your decks.",
                       "url": SITE + "meta", "tag": n["id"]}
            k = deliver(uid, payload)
            sent += k
            print(f"{n['id']} → user with {have}: {k} phones")
        done.append(n["id"])
    json.dump(done, open(path, "w"), indent=1)
    return sent


def card_num(k, cards, jp=None):
    """Card number for a watchlist key: t:<tcgplayer id> from the price list, j:<id> from the Japanese list."""
    if k.startswith("t:"):
        return (cards.get(k, {}).get("num") or "").upper()
    if k.startswith("j:"):
        if jp is None:
            return ""
        return jp.get(k[2:], "")
    return ""


def meta_alerts(cards, deliver, by_user, watch, now=None):
    """A card you watch was in a deck that just WON a tournament (meta.json from meta_radar.py).
    One notification per person per run, only for winning decks from the last 3 days that haven't been
    announced before (ids kept in meta_alerts_sent.json, trimmed to the decks still in meta.json)."""
    try:
        meta = json.load(open(os.path.join(HERE, "meta.json")))
    except Exception as e:
        print(f"::notice::meta.json not read: {e}")
        return 0
    decks = meta.get("decks") or []
    if not decks:
        return 0
    path = os.path.join(HERE, "meta_alerts_sent.json")
    done = set(json.load(open(path))) if os.path.exists(path) else set()
    now = now or datetime.datetime.now(datetime.timezone.utc)
    since = (now - datetime.timedelta(days=3)).date().isoformat()
    # 15 Dec 2026: meta.json keeps small events' lists too; only a 16+ player event's winner is worth a ping
    new = [d for d in decks if d.get("place") == 1 and (d.get("players") or 16) >= 16 and d["id"] not in done and (d.get("date") or "") >= since]
    sent = 0
    if new:
        jp = None
        if any(w["card"].startswith("j:") for w in watch):
            try:
                jp = {c[0]: (c[2] or "").upper() for c in json.load(open(os.path.join(HERE, "jp_catalog.json")))["cards"]}
            except Exception:
                jp = {}
        mine = {}
        for w in watch:
            n = card_num(w["card"], cards, jp)
            if n:
                mine.setdefault(w["user_id"], set()).add(n)
        for uid, nums in mine.items():
            if uid not in by_user:
                continue
            hits = [(d, sorted(nums & {c[0].upper() for c in d["cards"]})) for d in new]
            hits = [(d, h) for d, h in hits if h]
            if not hits:
                continue
            d0, h0 = hits[0]
            allnums = sorted({n for _, h in hits for n in h})
            event = re.sub(r"^\s*\[[^\]]*\]\s*", "", d0.get("event") or "")
            event = re.sub(r"\s+(MONDAY|TUESDAY|WEDNESDAY|THURSDAY|FRIDAY|SATURDAY|SUNDAY)$", "", event, flags=re.I)
            if len(hits) == 1:
                title = f"{d0['leader']} won {event}"
                body = f"It plays {len(h0)} card{'s' if len(h0) != 1 else ''} you watch: {', '.join(h0[:4])}{'…' if len(h0) > 4 else ''}"
                url = SITE + "topdeck/" + urllib.parse.quote(d0["id"])
            else:
                title = f"{len(hits)} winning decks play cards you watch"
                body = f"{', '.join(allnums[:4])}{'…' if len(allnums) > 4 else ''} · see the lists"
                url = SITE + "decks"
            k = deliver(uid, {"title": title, "body": body, "url": url, "tag": "decks-" + d0["id"]})
            sent += k
            print(f"top decks → user watching {allnums}: {k} phones")
    keep = sorted((done | {d["id"] for d in new}) & {d["id"] for d in decks})
    json.dump(keep, open(path, "w"), indent=1)
    return sent


if __name__ == "__main__":
    sys.exit(main())

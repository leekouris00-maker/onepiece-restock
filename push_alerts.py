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


def pro_state():
    """(pro_live, ids) from the app's Pro switch (market-app/supabase/2026-11-29-earn.sql). While Pro is off, or
    before that update is run, live is False and everyone gets every feature. ids = members until now + owners."""
    try:
        s = sb("GET", "app_settings?select=value&key=eq.pro_live") or []
        live = bool(s) and s[0].get("value") is True
        if not live:
            return False, set()
        now = datetime.datetime.now(datetime.timezone.utc).isoformat()
        ids = {r["user_id"] for r in (sb("GET", "members?select=user_id&until=gt." + urllib.parse.quote(now)) or [])}
        ids |= {r["user_id"] for r in (sb("GET", "owners?select=user_id") or [])}
        return True, ids
    except RuntimeError:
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
    try:
        comps = json.load(open(os.path.join(HERE, "ebay_comps.json"))).get("items", {})
    except FileNotFoundError:
        comps = {}
    fx = cat["meta"].get("fx") or 1.5
    cards = {"t:" + c[0]: {"num": c[2], "name": c[3], "m": c[6]} for c in cat["cards"]}

    def ref_usd(k):
        c, e = cards.get(k), comps.get(k)
        m = c["m"] if c else None
        med = e.get("median") if e and not e.get("none") else None
        off = med is not None and m is not None and m >= 3 and (med < m / 4 or med > m * 4)
        if med is not None and (e.get("count") or 0) >= 3 and not off:
            return med
        if m is not None:
            return m
        return med if med is not None and not off else None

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
    sent = 0
    for w in rows:
        k = w["card"]
        if not k.startswith("t:") or (w.get("below") is None and w.get("above") is None):
            continue
        usd = ref_usd(k)
        if usd is None:
            continue
        aud = usd * fx
        hit = "below" if w.get("below") is not None and aud <= float(w["below"]) else "above" if w.get("above") is not None and aud >= float(w["above"]) else None
        q = f"watchlist?user_id=eq.{w['user_id']}&card=eq.{urllib.parse.quote(k, safe='')}"
        if hit and w.get("notified") != hit:
            c = cards.get(k, {"name": k, "num": ""})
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
    return 0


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
    new = [d for d in decks if d.get("place") == 1 and d["id"] not in done and (d.get("date") or "") >= since]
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

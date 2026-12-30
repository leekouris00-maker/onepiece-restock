"""Stripe sync for the OneMate app (29 Nov 2026).

Every 30 minutes (.github/workflows/stripe-sync.yml) this reads the owner's Stripe account and updates the app:
  * Pro: a finished checkout from the Pro payment link carries the buyer's account id (client_reference_id,
    added by the app). Their subscription's status and renewal date go into the `members` table, and every
    known subscription is re-checked each run, so cancellations and failed payments end Pro on time.
  * Store "Buy now": a finished checkout from a listing's payment link carries "listing-<id>". The payment is
    saved (buyer, amount, shipping address) and the listing loses one from stock, or is marked sold.
    The owner gets a phone notification for each one.

Needs STRIPE_SECRET_KEY (best: a restricted key with read access to Checkout Sessions, Subscriptions and
Customers only) plus SUPABASE_URL / SUPABASE_SERVICE_KEY and market-app/supabase/2026-11-29-earn.sql.
Without the Stripe key it does nothing. `--dry` prints what it would change without changing anything.
"""
import argparse
import datetime
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import push_alerts as P  # noqa: E402  (database helper, notification sender)

API = "https://api.stripe.com/v1/"
VERSION = "2024-06-20"          # pinned: subscriptions still carry current_period_end
LOOKBACK_DAYS = 3               # finished checkouts looked at each run (runs are every 30 minutes)
GRACE_DAYS = 3                  # a renewal that's a little late doesn't switch Pro off straight away (the app takes
                                # these days off again to show the renewal date: STRIPE_GRACE_DAYS in market-app/src/earn.js)
UUID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")
ACTIVE = {"active", "trialing", "past_due"}


def stripe(path, params=None, key=None):
    url = API + path + ("?" + urllib.parse.urlencode(params, doseq=True) if params else "")
    req = urllib.request.Request(url, headers={"Authorization": "Bearer " + key, "Stripe-Version": VERSION})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return json.loads(r.read())
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"Stripe {path}: {e.code} {e.read().decode()[:300]}")


def sessions(key, since):
    """Every finished checkout created since `since` (unix time), newest first."""
    out, after = [], None
    while True:
        params = {"status": "complete", "limit": 100, "created[gte]": int(since)}
        if after:
            params["starting_after"] = after
        page = stripe("checkout/sessions", params, key)
        out += page.get("data") or []
        if not page.get("has_more") or not page.get("data"):
            return out
        after = page["data"][-1]["id"]


def iso(ts):
    return datetime.datetime.fromtimestamp(int(ts), datetime.timezone.utc).isoformat()


def ends_at(sub, end):
    """When a subscription that's still running will stop because it was cancelled (unix time), or None if it renews.
    30 Dec 2026: Stripe keeps a cancelled subscription "active" until the paid period runs out, so the Pro page told
    people who had cancelled that it would renew. It says so in cancel_at_period_end, or in cancel_at (a date). A
    cancel_at after the period on hand still renews before then, so that one isn't "cancelled" yet."""
    at = sub.get("cancel_at")
    if sub.get("cancel_at_period_end"):
        return int(end or at) if (end or at) else None
    if at and (not end or int(at) <= int(end)):
        return int(at)
    return None


def member_row(uid, sub, now):
    """members row for one Stripe subscription."""
    status = sub.get("status")
    end = sub.get("current_period_end") or ((sub.get("items") or {}).get("data") or [{}])[0].get("current_period_end")
    stop = ends_at(sub, end)
    if status in ACTIVE and stop:             # cancelled, and paid up until then: no renewal to wait for, so no grace
        until, status = iso(stop), "canceled"
    elif status in ACTIVE and end:
        until = iso(int(end) + GRACE_DAYS * 86400)
    elif status == "canceled" and (sub.get("ended_at") or end):
        until = iso(sub.get("ended_at") or end)
    else:                                     # incomplete, unpaid, expired: no Pro
        until = now.isoformat()
    cust = sub.get("customer")
    return {"user_id": uid, "source": "stripe", "until": until, "status": status, "stripe_sub": sub["id"],
            "stripe_customer": cust if isinstance(cust, str) else (cust or {}).get("id"), "updated_at": now.isoformat()}


def keep_other_memberships(rows, now, current=None):
    """A Stripe subscription that has ended never replaces a membership from somewhere else (App Store, Google Play,
    gift, trial, points pass) that is still running (22 Dec 2026). A live Stripe subscription is written as before."""
    ended = [r["user_id"] for r in rows if r["until"] <= now.isoformat()]
    if not ended:
        return rows
    if current is None:
        current = P.sb("GET", "members?select=user_id,source,until&user_id=in.(" + ",".join(ended) + ")") or []
    held = {m["user_id"] for m in current
            if m.get("source") != "stripe" and m.get("until") and _ts(m["until"]) > now}
    for uid in sorted(held):
        print(f"  {uid[:8]}…: ended Stripe subscription left out, another membership is still running")
    return [r for r in rows if not (r["user_id"] in held and r["until"] <= now.isoformat())]


def _ts(v):
    return datetime.datetime.fromisoformat(str(v).replace("Z", "+00:00"))


def sync(key, dry=False, now=None):
    now = now or datetime.datetime.now(datetime.timezone.utc)
    since = (now - datetime.timedelta(days=LOOKBACK_DAYS)).timestamp()
    found = sessions(key, since)
    known = {m["stripe_sub"]: m["user_id"] for m in (P.sb("GET", "members?select=user_id,stripe_sub&stripe_sub=not.is.null") or [])}
    subs, payments = dict(known), []
    for s in found:
        ref = (s.get("client_reference_id") or "").strip()
        if s.get("mode") == "subscription" and UUID.match(ref) and s.get("subscription"):
            sid = s["subscription"] if isinstance(s["subscription"], str) else s["subscription"].get("id")
            subs[sid] = ref
        elif s.get("mode") == "payment" and ref.startswith("listing-") and UUID.match(ref[8:]) and s.get("payment_status") == "paid":
            d = s.get("customer_details") or {}
            ship = s.get("shipping_details") or (s.get("collected_information") or {}).get("shipping_details") or {}
            payments.append({"session_id": s["id"], "listing_id": ref[8:], "amount": round((s.get("amount_total") or 0) / 100, 2),
                             "qty": 1, "email": d.get("email"), "name": ship.get("name") or d.get("name"),
                             "address": ship.get("address") or d.get("address"), "paid_at": iso(s.get("created") or now.timestamp())})
    # Pro: check every subscription we know of
    rows = []
    for sid, uid in subs.items():
        try:
            rows.append(member_row(uid, stripe("subscriptions/" + sid, None, key), now))
        except RuntimeError as e:
            print(f"  ! subscription {sid}: {e}")
    best = {}
    for r in rows:                            # one row per person: their latest subscription wins
        if r["user_id"] not in best or r["until"] > best[r["user_id"]]["until"]:
            best[r["user_id"]] = r
    rows = keep_other_memberships(list(best.values()), now)
    if rows:
        print(f"Pro: {sum(1 for r in rows if r['until'] > now.isoformat())} active of {len(rows)} subscriptions")
        if dry:
            for r in rows:
                print("   ", r["user_id"][:8], r["status"], r["until"][:10])
        else:
            P.sb("POST", "members?on_conflict=user_id", rows, prefer="resolution=merge-duplicates")
    # Store: record each Buy now once, take it out of stock, tell the owner
    new = []
    for p in payments:
        if dry:
            print("  payment", p["session_id"][:14], p["listing_id"][:8], p["amount"])
            continue
        if P.sb("POST", "rpc/record_store_payment", {"p": p}):
            new.append(p)
    if new:
        notify_owner(new)
    print(f"{len(found)} finished checkouts in the last {LOOKBACK_DAYS} days · {len(new)} new store sales")
    return rows, new


def notify_owner(new):
    try:
        pem, _ = P.keys()
        owners = [r["user_id"] for r in (P.sb("GET", "owners?select=user_id") or [])]
        subs = (P.sb("GET", "push_subs?select=endpoint,user_id,sub&user_id=in.(" + ",".join(owners) + ")") or []) if owners else []
        for p in new:
            payload = {"title": f"Sold! A${p['amount']:,.2f}", "body": f"{p.get('name') or p.get('email') or 'Someone'} paid with Buy now. Open the Store manager to post it.",
                       "url": P.SITE + "selling", "tag": "paid-" + p["session_id"][-12:]}
            for s in subs:
                P.send(pem, s["sub"], payload)
    except Exception as e:  # noqa: BLE001  (a notification failing never loses the sale)
        print(f"  ! couldn't send the sale notification: {e}")


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry", action="store_true")
    a = ap.parse_args(argv)
    key = os.environ.get("STRIPE_SECRET_KEY", "").strip()
    if not key:
        print("::notice::STRIPE_SECRET_KEY isn't set: nothing synced (Pro and Buy now stay unmatched)")
        return 0
    if key.startswith("pk_"):
        print("::warning::STRIPE_SECRET_KEY is a publishable key (pk_…). Use a secret or restricted key (sk_… or rk_…).")
        return 1
    if not os.environ.get("SUPABASE_URL") or not os.environ.get("SUPABASE_SERVICE_KEY"):
        print("::notice::no database secrets")
        return 0
    try:
        sync(key, a.dry)
    except RuntimeError as e:
        if "members" in str(e) or "record_store_payment" in str(e):
            print(f"::notice::run market-app/supabase/2026-11-29-earn.sql in Supabase first: {e}")
            return 0
        print(f"::warning::{e}")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())

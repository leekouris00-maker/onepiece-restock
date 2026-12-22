"""OneMate Pro bought in the phone app (8 Dec 2026): keeps `members` rows with source 'apple' / 'google' up to date.

The app's iap-check Edge Function writes the row the moment someone buys or restores. This job (run by the
"Stripe sync" workflow, alongside stripe_sync.py) asks RevenueCat about every such member again, so renewals
move the end date on, and cancellations, refunds and billing problems show up.

Needs the GitHub secrets SUPABASE_URL, SUPABASE_SERVICE_KEY and REVENUECAT_SECRET_KEY (sk_…). Without the
RevenueCat key it prints a notice and does nothing.
"""
import argparse
import datetime
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import push_alerts as P  # noqa: E402  (database helper)

RC = "https://api.revenuecat.com/v1/subscribers/"


def parse(ts):
    return datetime.datetime.fromisoformat(str(ts).replace("Z", "+00:00"))


def member_from_rc(sub, now=None):
    """RevenueCat subscriber → members fields (keep in step with memberFromRC in supabase/functions/iap-check)."""
    now = now or datetime.datetime.now(datetime.timezone.utc)
    ent = ((sub or {}).get("entitlements") or {}).get("pro")
    if not ent or not ent.get("expires_date"):
        return None
    s = ((sub or {}).get("subscriptions") or {}).get(ent.get("product_identifier")) or {}
    source = "google" if s.get("store") == "play_store" else "apple"
    until = parse(ent["expires_date"])
    status = ("refunded" if s.get("refunded_at")
              else "past_due" if s.get("billing_issues_detected_at") and until > now
              else "canceled" if s.get("unsubscribe_detected_at")
              else "trialing" if s.get("period_type") == "trial" else "active")
    return {"source": source, "until": until.isoformat().replace("+00:00", "Z"), "status": status,
            "note": "Google Play" if source == "google" else "App Store"}


def subscriber(uid, key):
    req = urllib.request.Request(RC + urllib.parse.quote(uid, safe=""), headers={"Authorization": "Bearer " + key, "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.loads(r.read().decode()).get("subscriber")


def sync(key, dry=False, now=None, fetch=subscriber):
    rows = P.sb("GET", "members?select=user_id,source,until,status,updated_at&source=in.(apple,google)") or []
    now_ = now or datetime.datetime.now(datetime.timezone.utc)
    # ask about rows near their end date (renewals) every run; the rest every 6 hours (cancellations, refunds)
    due = [m for m in rows if parse(m["until"]) < now_ + datetime.timedelta(days=2)
           or not m.get("updated_at") or parse(m["updated_at"]) < now_ - datetime.timedelta(hours=6)]
    changed = 0
    for m in due:
        try:
            new = member_from_rc(fetch(m["user_id"], key), now)
        except (urllib.error.URLError, OSError, ValueError) as e:
            print(f"  {m['user_id'][:8]}…: RevenueCat didn't answer ({str(e)[:80]}); left as it is")
            continue
        if not new:
            continue                                   # nothing at RevenueCat: the row simply runs out on its date
        if parse(new["until"]) == parse(m["until"]) and new["status"] == m.get("status") and new["source"] == m["source"]:
            if not dry:
                P.sb("PATCH", "members?user_id=eq." + m["user_id"], {"updated_at": now_.isoformat()})   # checked: next look in 6 hours
            continue
        changed += 1
        print(f"  {m['user_id'][:8]}…: {m.get('status')} until {m['until']} → {new['status']} until {new['until']}")
        if not dry:
            P.sb("PATCH", "members?user_id=eq." + m["user_id"], {**new, "updated_at": now_.isoformat()})
    print(f"{len(due)} of {len(rows)} app-store members checked, {changed} updated")
    return changed


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry", action="store_true", help="show the changes without saving them")
    a = ap.parse_args(argv)
    key = (os.environ.get("REVENUECAT_SECRET_KEY") or "").strip()
    if not key or not os.environ.get("SUPABASE_URL") or not os.environ.get("SUPABASE_SERVICE_KEY"):
        print("::notice::REVENUECAT_SECRET_KEY / SUPABASE_URL / SUPABASE_SERVICE_KEY not set: app-store memberships not checked")
        return 0
    try:
        sync(key, a.dry)
    except RuntimeError as e:
        if "members" in str(e):
            print(f"::notice::members table not ready (run market-app/supabase/2026-12-22-member-sources.sql): {e}")
            return 0
        raise
    return 0


if __name__ == "__main__":
    sys.exit(main())

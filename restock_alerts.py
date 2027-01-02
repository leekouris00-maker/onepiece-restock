"""Restock alerts for the OneMate app (27 Nov 2026).

Sends a phone notification for each new post on the Restocks feed (Market > Restocks) to the people whose
restock alert choices match it (kind, top price, states, source). The database picks who and remembers who
was sent what (restock_targets), so running this twice never sends twice.

Runs from .github/workflows/restock-alerts.yml (every few minutes, as often as GitHub allows) and from the
restock bot on the PC after each check (quicker when the PC is on).

Needs SUPABASE_URL and SUPABASE_SERVICE_KEY, the notification tables (market-app/supabase/2026-11-24.sql)
and market-app/supabase/2026-11-27-restocks.sql. `--dry` lists what would be sent without sending or marking.
`--loop SECONDS --minutes N` keeps checking for N minutes.
"""
import argparse
import datetime
import os
import sys
import time
import urllib.parse

from push_alerts import SITE, sb, send

LOOKBACK_HOURS = 3
MANY = 3                # more new posts than this for one person at once: one notification that sums them up
SOURCE_WORDS = {"sighting": "seen by a collector", "shop": "posted by the shop", "bot": "found by our watcher"}


def message(p):
    price = f" · A${p['price']:,.0f}" if p.get("price") else ""
    where = " ".join(x for x in [p.get("store"), p.get("suburb"), "Online" if p.get("state") == "ONLINE" else p.get("state")] if x)
    return {
        "title": f"{p['title']}{price}",
        "body": f"{where} · {SOURCE_WORDS.get(p.get('source'), 'restock')}",
        "url": SITE + "market?tab=restocks&part=live",
        "tag": "restock-" + p["id"],
    }


def summary(posts):
    """One notification for a burst (the bot can find 20 things in its first check after a break)."""
    first = posts[0]
    return {"title": f"{len(posts)} new restocks", "body": f"{first['title']} and {len(posts) - 1} more",
            "url": SITE + "market?tab=restocks&part=live", "tag": "restock-many-" + first["id"]}


def new_posts(now=None):
    now = now or datetime.datetime.now(datetime.timezone.utc)
    since = (now - datetime.timedelta(hours=LOOKBACK_HOURS)).isoformat()
    q = ("restock_posts?select=id,source,title,price,store,suburb,state,kind,user_id"
         "&hidden=eq.false&gone_at=is.null&created_at=gte." + urllib.parse.quote(since) + "&order=created_at.asc")
    return sb("GET", q) or []


def store_request_alerts(pem, dry=False):
    """Phone notification to the owner for each new "ask to buy" in the store (once each)."""
    try:
        reqs = sb("GET", "store_requests?select=id,listing_id,offer,qty,message&status=eq.new&notified_at=is.null&order=created_at.asc&limit=20") or []
    except RuntimeError:
        return 0                              # store not set up in the database yet
    if not reqs:
        return 0
    owners = [r["user_id"] for r in (sb("GET", "owners?select=user_id") or [])]
    subs = (sb("GET", "push_subs?select=endpoint,user_id,sub&user_id=in.(" + ",".join(owners) + ")") or []) if owners else []
    ids = ",".join(sorted({r["listing_id"] for r in reqs}))
    titles = {x["id"]: x for x in (sb("GET", "store_listings?select=id,title,price&id=in.(" + ids + ")") or [])}
    sent = 0
    for r in reqs:
        x = titles.get(r["listing_id"]) or {}
        offer = f"Offer A${float(r['offer']):,.0f}" if r.get("offer") else "Wants to buy"
        payload = {"title": f"{offer}: {(x.get('title') or 'a listing')[:60]}",
                   "body": (r.get("message") or "Open the Store manager to reply.")[:140], "url": SITE + "selling", "tag": "store-" + r["id"]}
        if dry:
            print("  store request", r["id"][:8], payload["title"])
            continue
        for s in subs:
            if send(pem, s["sub"], payload) == "ok":
                sent += 1
        sb("PATCH", "store_requests?id=eq." + r["id"], {"notified_at": datetime.datetime.now(datetime.timezone.utc).isoformat()})
    return sent


def trade_request_alerts(pem, dry=False):
    """Trade requests (market-app/supabase/2026-12-02-traders.sql): a phone notification to the person asked when a
    request comes in, and to the person asking when it's accepted or declined. Each once (notified_at / answer_notified_at)."""
    now = lambda: datetime.datetime.now(datetime.timezone.utc).isoformat()
    try:
        new = sb("GET", "trade_requests?select=id,to_user,from_name,items,cash,message&status=eq.new&notified_at=is.null&order=created_at.asc&limit=30") or []
        answered = sb("GET", "trade_requests?select=id,from_user,list_id,status,reply&status=in.(accepted,declined)&answer_notified_at=is.null&order=updated_at.asc&limit=30") or []
    except RuntimeError:
        return 0                              # not set up in the database yet
    if not new and not answered:
        return 0
    users = sorted({r["to_user"] for r in new} | {r["from_user"] for r in answered})
    subs = sb("GET", "push_subs?select=endpoint,user_id,sub&user_id=in.(" + ",".join(users) + ")") or []
    by_user = {}
    for x in subs:
        by_user.setdefault(x["user_id"], []).append(x)
    names = {}
    if answered:
        lists = ",".join(sorted({r["list_id"] for r in answered}))
        names = {x["id"]: (x.get("name") or "").strip() or "A OneMate collector" for x in (sb("GET", "trade_lists?select=id,name&id=in.(" + lists + ")") or [])}
    sent = 0

    def deliver(uid, payload):
        n = 0
        for x in by_user.get(uid, []):
            res = send(pem, x["sub"], payload)
            if res == "gone":
                sb("DELETE", "push_subs?endpoint=eq." + urllib.parse.quote(x["endpoint"], safe=""))
            elif res == "ok":
                n += 1
        return n

    for r in new:
        items = r.get("items") or []
        first = (items[0].get("name") if items else "") or "a card"
        what = first if len(items) == 1 else f"{first} + {len(items) - 1} more"
        cash = f" + A${float(r['cash']):,.0f}" if r.get("cash") else ""
        payload = {"title": f"Trade request from {r.get('from_name') or 'a collector'}",
                   "body": (f"Wants {what}{cash}. " + (r.get("message") or ""))[:150], "url": SITE + "trades", "tag": "trade-" + r["id"]}
        if dry:
            print("  trade request", r["id"][:8], payload["title"]); continue
        sent += deliver(r["to_user"], payload)
        sb("PATCH", "trade_requests?id=eq." + r["id"], {"notified_at": now()})
    for r in answered:
        who = names.get(r["list_id"], "A OneMate collector")
        payload = {"title": f"{who} {'accepted' if r['status'] == 'accepted' else 'declined'} your trade request",
                   "body": (r.get("reply") or "Open Trades to see it.")[:150], "url": SITE + "trades", "tag": "trade-" + r["id"]}
        if dry:
            print("  trade answer", r["id"][:8], payload["title"]); continue
        sent += deliver(r["from_user"], payload)
        sb("PATCH", "trade_requests?id=eq." + r["id"], {"answer_notified_at": now()})
    return sent


REPORT_REMIND_HOURS = 12     # a report still open this long gets one more notification (the terms promise 24 hours)


def trade_report_alerts(pem, dry=False, now=None):
    """Trade reports (market-app/supabase/2026-12-15c-trade-safety.sql + 2026-12-17b-trade-reports.sql): a phone
    notification to the owner for each new report (notified_at), and one more if it's still open REPORT_REMIND_HOURS
    later (reminded_at). Opens Owner stats, where the report can be marked done or the person stopped from trading."""
    now = now or datetime.datetime.now(datetime.timezone.utc)
    late = urllib.parse.quote((now - datetime.timedelta(hours=REPORT_REMIND_HOURS)).isoformat())
    cols = "trade_reports?select=id,reason,note,said,created_at&done=eq.false"
    try:
        new = sb("GET", cols + "&notified_at=is.null&order=created_at.asc&limit=20") or []
        old = sb("GET", cols + "&notified_at=not.is.null&reminded_at=is.null&created_at=lt." + late + "&order=created_at.asc&limit=20") or []
    except RuntimeError:
        return 0                              # reports, or their notification columns, aren't in the database yet
    if not new and not old:
        return 0
    owners = [r["user_id"] for r in (sb("GET", "owners?select=user_id") or [])]
    subs = (sb("GET", "push_subs?select=endpoint,user_id,sub&user_id=in.(" + ",".join(owners) + ")") or []) if owners else []
    sent = 0
    for r, again in [(r, False) for r in new] + [(r, True) for r in old]:
        who = ((r.get("said") or {}).get("name") or "a trader")[:40]
        reason = (r.get("reason") or "No reason given")[:60]
        payload = {"title": (f"Still open after {REPORT_REMIND_HOURS} hours: report of {who}" if again else f"Trade report: {who}"),
                   "body": (reason + (". " + r["note"] if r.get("note") else "") + (" Answer within 24 hours." if not again else ""))[:150],
                   "url": SITE + "stats", "tag": "report-" + r["id"]}
        if dry:
            print("  trade report", r["id"][:8], payload["title"]); continue
        for x in subs:
            res = send(pem, x["sub"], payload)
            if res == "gone":
                sb("DELETE", "push_subs?endpoint=eq." + urllib.parse.quote(x["endpoint"], safe=""))
            elif res == "ok":
                sent += 1
        sb("PATCH", "trade_reports?id=eq." + r["id"], {"reminded_at" if again else "notified_at": now.isoformat()})
    return sent

def binder_photo_alerts(pem, dry=False, now=None):
    """Binder photos (market-app/supabase/2026-12-18c-trades-hub.sql): one phone notification to the owner when
    someone sends a "binder sighted" photo (one for the batch, not one each). Opens Owner stats › Binder photos.
    Nothing waits on the owner: the person's trade list is live either way."""
    now = now or datetime.datetime.now(datetime.timezone.utc)
    try:
        new = sb("GET", "trade_proofs?select=user_id&status=eq.new&notified_at=is.null&order=sent_at.asc&limit=50") or []
    except RuntimeError:
        return 0                              # the table isn't in the database yet
    if not new:
        return 0
    payload = {"title": "Binder photo to look at" if len(new) == 1 else f"{len(new)} binder photos to look at",
               "body": "A trader sent a photo for “Binder sighted”. A glance in Owner stats.", "url": SITE + "stats", "tag": "binder-photos"}
    if dry:
        print("  binder photos", len(new)); return 0
    owners = [r["user_id"] for r in (sb("GET", "owners?select=user_id") or [])]
    subs = (sb("GET", "push_subs?select=endpoint,user_id,sub&user_id=in.(" + ",".join(owners) + ")") or []) if owners else []
    sent = 0
    for x in subs:
        res = send(pem, x["sub"], payload)
        if res == "gone":
            sb("DELETE", "push_subs?endpoint=eq." + urllib.parse.quote(x["endpoint"], safe=""))
        elif res == "ok":
            sent += 1
    sb("PATCH", "trade_proofs?user_id=in.(" + ",".join(r["user_id"] for r in new) + ")&status=eq.new", {"notified_at": now.isoformat()})
    return sent


def meet_alerts(pem, dry=False):
    """Trading in person (market-app/supabase/2026-12-28d-meet-in-person.sql): a phone notification when the other
    person suggests a place and time, agrees, or calls it off. Never mentions the place: a locked phone shows this."""
    words = {"plan": ("{} suggested where to meet", "Open Trade requests to agree or suggest another."), "agree": ("{} agreed to meet", "It's on. The details are in Trade requests."),
             "off": ("{} can't make it", "The plan to meet is off. You can suggest another time.")}
    try:
        rows = sb("GET", "trade_meets?select=rid,rev,tell,tell_what,trade_requests(from_user,to_user,from_name)&tell=not.is.null&told_at=is.null&done_at=is.null&order=updated_at.asc&limit=30") or []
    except RuntimeError:
        return 0                              # not in the database yet
    if not rows:
        return 0
    users = sorted({r["tell"] for r in rows})
    subs = sb("GET", "push_subs?select=endpoint,user_id,sub&user_id=in.(" + ",".join(users) + ")") or []
    askers = ",".join(sorted({r["trade_requests"]["to_user"] for r in rows}))
    names = {x["user_id"]: (x.get("name") or "").strip() for x in (sb("GET", "trade_lists?select=user_id,name&user_id=in.(" + askers + ")") or [])}
    sent = 0
    for r in rows:
        q = r["trade_requests"]
        who = (names.get(q["to_user"]) if r["tell"] == q["from_user"] else q.get("from_name")) or "A OneMate collector"
        title, body = words.get(r["tell_what"], words["plan"])
        payload = {"title": title.format(who), "body": body, "url": SITE + "trades", "tag": "meet-" + r["rid"]}
        if dry:
            print("  meet", r["rid"][:8], payload["title"]); continue
        for x in subs:
            if x["user_id"] != r["tell"]:
                continue
            res = send(pem, x["sub"], payload)
            if res == "gone":
                sb("DELETE", "push_subs?endpoint=eq." + urllib.parse.quote(x["endpoint"], safe=""))
            elif res == "ok":
                sent += 1
        # only if it hasn't changed again since: a newer change gets its own notification
        sb("PATCH", f"trade_meets?rid=eq.{r['rid']}&rev=eq.{r['rev']}&tell_what=eq.{r['tell_what']}", {"told_at": datetime.datetime.now(datetime.timezone.utc).isoformat()})
    return sent


def run_once(pem, dry=False):
    sent = store_request_alerts(pem, dry) + trade_request_alerts(pem, dry) + meet_alerts(pem, dry) + trade_report_alerts(pem, dry) + binder_photo_alerts(pem, dry)
    mine = {}                                 # user -> the new posts they asked to hear about
    for p in new_posts():
        if dry:
            print("  post", p["id"][:8], p["title"])
            continue
        users = [r["user_id"] for r in (sb("POST", "rpc/restock_targets", {"pid": p["id"]}) or [])]
        for u in users:
            mine.setdefault(u, []).append(p)
        if users:
            print(f"  {p['title']}: {len(users)} people")
    if not mine:
        return sent
    subs = sb("GET", "push_subs?select=endpoint,user_id,sub&user_id=in.(" + ",".join(sorted(mine)) + ")") or []
    for s in subs:
        posts, dead = mine.get(s["user_id"]) or [], False
        for payload in [summary(posts)] if len(posts) > MANY else [message(p) for p in posts]:
            if dead:
                break
            res = send(pem, s["sub"], payload)
            if res == "gone":
                sb("DELETE", "push_subs?endpoint=eq." + urllib.parse.quote(s["endpoint"], safe=""))
                dead = True
            elif res == "ok":
                sent += 1
            else:
                print("  ", res)
    return sent


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry", action="store_true")
    ap.add_argument("--loop", type=int, default=0, help="seconds between checks (0 = once)")
    ap.add_argument("--minutes", type=float, default=0, help="how long to keep looping")
    a = ap.parse_args(argv)
    if not os.environ.get("SUPABASE_URL") or not os.environ.get("SUPABASE_SERVICE_KEY"):
        print("::notice::SUPABASE_URL / SUPABASE_SERVICE_KEY not set: no restock alerts sent")
        return 0
    try:
        keys = {x["name"]: x["value"] for x in sb("GET", "app_keys?select=name,value&name=eq.vapid_private") or []}
        new_posts()
    except RuntimeError as e:
        print(f"::notice::restocks not set up yet (run market-app/supabase/2026-11-27-restocks.sql): {e}")
        return 0
    pem = keys.get("vapid_private")
    if not pem and not a.dry:
        print("::notice::no notification key yet (the price-alert job makes it): nothing sent")
        return 0
    end = time.time() + a.minutes * 60
    while True:
        try:
            n = run_once(pem, a.dry)
            if n:
                print(f"sent {n} restock alerts")
        except RuntimeError as e:
            print("::warning::", e)
        if not a.loop or time.time() + a.loop > end:
            break
        time.sleep(a.loop)
    return 0


if __name__ == "__main__":
    sys.exit(main())

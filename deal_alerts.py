"""eBay deal alerts for the OneMate app.

Every couple of hours (.github/workflows/deal-alerts.yml): for each card someone set a deal price on
(watchlist.deal_below, A$), search eBay Australia's live Buy It Now listings with eBay's official Browse
API, keep listings whose price + postage is at or below that price, save them to the `deals` table (shown
in the app) and send a phone notification for each new one. Each listing is announced once per person.

Needs repo secrets EBAY_CLIENT_ID and EBAY_CLIENT_SECRET (a free eBay developer keyset, Production) plus
the SUPABASE_URL / SUPABASE_SERVICE_KEY already used by the other jobs. Optional EBAY_CAMPAIGN_ID (eBay
Partner Network) turns listing links into affiliate links. Without the eBay keys it does nothing.
Only raw singles with an explicit language, known postage and one matching catalogue photo qualify.
"""
from collections import Counter
import math
import time
import base64
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import push_alerts as P  # noqa: E402  (database helper, notification sender, key pair)

import art_match
import deal_finder
from alert_rules import JP, NM, cents, delivered, eligible, consistent, exact, destination, silent

# 25 Dec 2026: every 30 minutes instead of every 2 hours (supabase/2026-12-25-faster-deals.sql). eBay calls stay inside
# the shared 5,000 a day: up to CARDS_PER_RUN searches a run, more only when a card would otherwise wait over 2 hours,
# and LOOKUPS_PER_RUN item look-ups. At most 384 + 144 a day while 32 or fewer card numbers have a deal price.
SLOT = 1800
CARDS_PER_RUN = 8
LOOKUPS_PER_RUN = 3


def token(cid, secret):
    body = urllib.parse.urlencode({"grant_type": "client_credentials", "scope": "https://api.ebay.com/oauth/api_scope"}).encode()
    auth = base64.b64encode(f"{cid}:{secret}".encode()).decode()
    req = urllib.request.Request("https://api.ebay.com/identity/v1/oauth2/token", data=body, method="POST",
                                 headers={"Authorization": "Basic " + auth, "Content-Type": "application/x-www-form-urlencoded"})
    for attempt in range(3):                  # eBay sometimes drops the connection; a moment later it's fine
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                return json.loads(r.read())["access_token"]
        except urllib.error.HTTPError:
            raise                             # eBay answered (bad keys etc.): retrying won't help
        except (urllib.error.URLError, OSError):
            if attempt == 2:
                raise
            time.sleep(5 * (attempt + 1))


def search(tok, q, max_aud, campaign=None):
    params = {"q": q, "limit": "50", "sort": "price",
              "filter": f"buyingOptions:{{FIXED_PRICE}},price:[..{max_aud:.2f}],priceCurrency:AUD,itemLocationCountry:AU"}
    h = {"Authorization": "Bearer " + tok, "X-EBAY-C-MARKETPLACE-ID": "EBAY_AU", "Accept": "application/json"}
    if campaign:
        h["X-EBAY-C-ENDUSERCTX"] = f"affiliateCampaignId={campaign}"
    url = "https://api.ebay.com/buy/browse/v1/item_summary/search?" + urllib.parse.urlencode(params)
    with urllib.request.urlopen(urllib.request.Request(url, headers=h), timeout=30) as r:
        return json.loads(r.read()).get("itemSummaries") or []


def stated_language(tok, iid):
    """'en' / 'jp' when eBay's own Language field on the listing says so, else None. One eBay call. Most Australian
    sellers of English cards never write "English" in the title, and those listings were all left out."""
    req = urllib.request.Request("https://api.ebay.com/buy/browse/v1/item/" + urllib.parse.quote(iid, safe="|"),
                                 headers={"Authorization": "Bearer " + tok, "X-EBAY-C-MARKETPLACE-ID": "EBAY_AU", "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=30) as r:
        aspects = json.loads(r.read()).get("localizedAspects") or []
    said = {str(a.get("value") or "").strip().lower() for a in aspects
            if str(a.get("name") or "").strip().lower() in ("language", "card language")}
    return {"english": "en", "japanese": "jp"}.get(said.pop()) if len(said) == 1 else None


def pages(path):
    offset = 0
    while True:
        rows = P.sb("GET", f"{path}&limit=500&offset={offset}") or []
        if not rows:
            return
        yield from rows
        offset += len(rows)


def record(person, item, amount, num, name, pem, subs):
    uid, iid = person["user_id"], item["itemId"]
    url = destination(item)
    row = dict(user_id=uid, card=person["card"], item_id=iid, title=item["title"],
               price=amount/100, url=url, image=item["image"]["imageUrl"])
    inserted = P.sb("POST", "deals", [row], prefer="resolution=ignore-duplicates,return=representation")
    if not inserted:
        return 0, 0
    payload = {"title": f"{name} · A${amount/100:,.2f} incl. postage",
               "body": f"{num} · limit A${float(person['deal_below']):,.2f} · check condition and checkout total",
               "url": url, "tag": "deal-" + iid}
    sent = 0
    for sub in subs:
        if sub["user_id"] == uid and P.send(pem, sub["sub"], payload) == "ok":
            sent += 1
    return 1, sent


def process(rows, cat, jp, tok, campaign, pem, subs, seen, deadline, *, preview=False):
    cards = {"t:" + str(c[0]): c for c in cat["cards"] if c[5] == "card" and str(c[0]).isdigit()}
    cards.update({"j:" + c[0]: c for c in jp["cards"]})
    sets = {s["id"]: s for s in cat["sets"] + jp["sets"]}
    jpc = {"j:" + c[0]: (c[2], c[3], c[8]) for c in jp["cards"]}
    groups, counts = {}, Counter()
    for person in rows:
        c = cards.get(person["card"])
        if not c or not c[2] or deal_finder.card_numbers(c[2]) != {c[2]} or not cents(person["deal_below"]):
            counts["unsupported"] += 1
            continue
        groups.setdefault(c[2], []).append(person)
    # Rotate the first number so a busy run does not always favour the same cards.
    numbers = sorted(groups)
    slot = int(time.time() // SLOT)
    size = max(CARDS_PER_RUN, math.ceil(len(numbers) / 4))        # every card at least every 4th run: 2 hours
    start = slot * size % max(1, len(numbers))
    lookups = 0
    for num in (numbers[start:] + numbers[:start])[:size]:
        if time.monotonic() >= deadline:
            counts["time_budget"] += 1
            break
        people = groups[num]
        top = max(cents(p["deal_below"]) for p in people)
        try:
            items = search(tok, "one piece " + num, top / 100, campaign)
        except (OSError, ValueError):
            counts["search_error"] += 1
            continue
        refs = {}
        turn = slot % max(1, len(items))          # the few look-ups a run don't always go to the same listings
        for it in items[turn:] + items[:turn]:
            if time.monotonic() >= deadline:
                counts["time_budget"] += 1
                break
            counts["listings"] += 1
            amount = delivered(it)
            if not amount or amount > top:
                counts["price_or_postage"] += 1
                continue
            lang = "jp" if JP.search(it.get("title") or "") else "en"
            stated = False
            if silent(it.get("title") or "") and not eligible(it, num, "en", stated=True) \
                    and any((p["user_id"], it["itemId"]) not in seen and amount <= cents(p["deal_below"]) for p in people):
                if lookups >= LOOKUPS_PER_RUN:
                    counts["language_next_run"] += 1
                    continue
                lookups += 1
                try:
                    said = stated_language(tok, it["itemId"])
                except (OSError, ValueError):
                    said = None
                    counts["lookup_error"] += 1
                lang, stated = said or lang, bool(said)
            reason = eligible(it, num, lang, stated)
            if reason:
                counts[reason] += 1
                continue
            candidates = []
            for p in people:
                key = p["card"]
                if key.startswith("j:") != (lang == "jp") or (p["user_id"], it["itemId"]) in seen:
                    continue
                if amount > cents(p["deal_below"]) or (p.get("deal_nm") and not NM.search(it["title"])):
                    continue
                c = cards[key]
                st = sets.get(c[1], {})
                desc = " ".join([c[3], (c[8] or "") if lang == "jp" else "", st.get("name",""), st.get("code","")])
                if consistent(it["title"], num, desc):
                    candidates.append(p)
            if not candidates:
                counts["preferences_or_seen"] += 1
                continue
            target = candidates[0]["card"]
            x = dict(num=num, lang="ja" if lang == "jp" else "en", card=target, image=it["image"]["imageUrl"])
            result = art_match.check(x, cat, jpc, ja_key=target, refs=refs, log=lambda *_: None)
            key = result.get("k")
            matches = [p for p in candidates if p["card"] == key and exact(result, key)]
            if not matches:
                counts["ambiguous_or_other" if result.get("status") == "match" else "photo_" + str(result.get("status"))] += 1
                continue
            for person in matches:
                if preview:
                    counts["would_alert"] += 1
                    seen.add((person["user_id"], it["itemId"]))
                    continue
                added, sent = record(person, it, amount, num, cards[key][3], pem, subs)
                seen.add((person["user_id"], it["itemId"]))
                counts["new"] += added
                counts["pushes"] += sent
    return counts


def main():
    cid, secret = os.environ.get("EBAY_CLIENT_ID", "").strip(), os.environ.get("EBAY_CLIENT_SECRET", "").strip()
    if not cid or not secret:
        print("::notice::EBAY_CLIENT_ID / EBAY_CLIENT_SECRET not set: no deal search")
        return 0
    if not os.environ.get("SUPABASE_URL") or not os.environ.get("SUPABASE_SERVICE_KEY"):
        print("::notice::no database secrets")
        return 0
    try:
        tok = token(cid, secret)
        print("eBay keys OK")
    except urllib.error.HTTPError as e:
        print(f"::warning::eBay didn't accept the keys ({e.code}): {e.read().decode()[:200]}")
        return 1
    try:
        rows = list(pages("watchlist?select=user_id,card,deal_below,deal_nm&deal_below=gt.0&order=user_id,card"))
    except RuntimeError:
        print("::error::Unable to load deal preferences. Check the deal_nm migration.")
        return 1
    live, pro = P.pro_state(strict=True)
    if live:                                  # Pro is on: deal alerts are a Pro feature
        before = len(rows)
        rows = [r for r in rows if r["user_id"] in pro]
        print(f"Pro is on: {len(rows)} of {before} deal prices belong to Pro members")
    if not rows:
        print("no deal prices set")
        return 0
    if not art_match.available():
        raise RuntimeError("Node and art_match_node.mjs are required for alerts")
    with open(os.path.join(HERE, "market_catalog.json"), encoding="utf-8") as f:
        cat = json.load(f)
    with open(os.path.join(HERE, "jp_catalog.json"), encoding="utf-8") as f:
        jp = json.load(f)
    campaign = os.environ.get("EBAY_CAMPAIGN_ID", "").strip() or None
    preview = "--preview" in sys.argv
    if preview:
        pem, subs = None, []
        print("Preview only. No writes or pushes.")
    else:
        pem, _ = P.keys()
        subs = list(pages("push_subs?select=endpoint,user_id,sub&order=endpoint"))
    seen = {(r["user_id"], r["item_id"]) for r in pages("deals?select=user_id,item_id&order=user_id,item_id")}
    counts = process(rows, cat, jp, tok, campaign, pem, subs, seen, time.monotonic() + 420, preview=preview)
    print("Deal checks", dict(counts))
    if counts["time_budget"] or counts["search_error"] or counts["photo_off"]:
        print("::warning::Some listings could not be checked this run")
    return 0


if __name__ == "__main__":
    sys.exit(main())

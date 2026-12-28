"""Today's A$ value of every catalogue card, for the trade desk (28 Dec 2026).

A verified trade's fee and its A$1,000 cap follow the value of the cards. The phone used to send those values; now the
database works them out from the table this fills (desk_prices, market-app/supabase/2026-12-28-desk-gaps.sql). Runs each
morning after the price files update (.github/workflows/push-alerts.yml).

  * English cards: the price the app's lists show (src/data.js refPrice): eBay sold median with 3+ sales from the files
    the app loads (ebay_comps.json, then ebay_checked_sold.json) unless it's 4x off TCGplayer, else TCGplayer market.
    Sold prices pass the shared-printing guard first (top_pick.load_comps). The per-set files in ebay_sold/ are left
    out: the app only opens those on a card's own page, and the fee has to match the value both traders see.
  * Japanese cards: Cardmarket's Japanese price only. The app may show an English price "as a guide" for some; that
    isn't good enough to set a cap by, so those are left with no price.
  * No price: saved as null, with the card's name. The owner then values it by hand (Trade desk).
The database ignores prices over 10 days old, so if this stops running trades wait for the owner; they never go through
on old numbers.

It also forgets deleted accounts (forget): 90 days after a trade or consignment closed, the email and card photos kept
for someone who has since deleted their account go (market-app/supabase/2026-12-28b-account-delete.sql). Needs SUPABASE_URL and SUPABASE_SERVICE_KEY. `--dry` prints a summary and changes nothing.
"""
import argparse
import datetime
import json
import os
import sys
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import push_alerts as P  # noqa: E402

BATCH = 1000


def load(name):
    with open(os.path.join(HERE, name), encoding="utf-8") as f:
        return json.load(f)


def sold_entries():
    """card -> sold entry, as the app has them: the sweep's own file first, the checked sales where it has none."""
    import top_pick as tp
    main, extra = load("ebay_comps.json").get("items") or {}, load("ebay_checked_sold.json").get("items") or {}
    safe = tp.load_comps(HERE).get("items") or {}
    usable = lambda e: (e.get("v") or 0) >= 2 and (not e.get("check") or e.get("source_key"))  # noqa: E731  (src/comps.js)
    out = {k: e for k, e in main.items() if usable(e) and k in safe}
    for k, e in extra.items():
        if usable(e) and (k not in out or out[k].get("none") or out[k].get("median") is None):
            out[k] = e
    return out


def app_prices():
    cat = load("market_catalog.json")
    cards = {"t:" + str(c[0]): {"name": c[3], "m": c[6]} for c in cat["cards"]}
    try:
        sold = sold_entries()
    except Exception as e:  # noqa: BLE001  (never the unguarded file: TCGplayer's prices still work)
        print(f"::warning::trade desk prices: sold prices not loaded ({type(e).__name__}: {e}); TCGplayer prices only")
        sold = {}

    def ref_usd(k):
        m, e = cards[k]["m"], sold.get(k) or {}
        med = None if e.get("none") else e.get("median")
        off = med is not None and m is not None and m >= 3 and (med < m / 4 or med > m * 4)
        if med is not None and (e.get("count") or 0) >= 3 and not off:
            return med
        if m is not None:
            return m
        return med if not off else None

    return cards, ref_usd, cat["meta"].get("fx") or 1.5


def rows(now=None):
    """[{card, name, aud, at}] for every English and Japanese catalogue card."""
    at = (now or datetime.datetime.now(datetime.timezone.utc)).isoformat()
    cards, ref_usd, fx = app_prices()
    out = []

    def add(key, name, usd):
        aud = round(usd * fx, 2) if usd is not None else None
        out.append({"card": key, "name": name, "aud": aud if aud and aud > 0 else None, "at": at})

    for k, c in cards.items():
        add(k, c["name"], ref_usd(k))
    cm = load("jp_cardmarket.json")
    items, rate = cm.get("items") or {}, float((cm.get("meta") or {}).get("eur_usd") or 1.08)
    for c in load("jp_catalog.json")["cards"]:
        k, r = "j:" + c[0], items.get("j:" + c[0])
        eur = (r[0] if r[0] is not None else r[1]) if r else None      # 30-day average, else trend (src/data.js)
        add(k, c[3], eur * rate if eur is not None else None)
    return out


def remove_files(paths, bucket="deskphotos"):
    """Delete photo files: only the storage service can, not SQL."""
    key = os.environ["SUPABASE_SERVICE_KEY"].strip()
    h = {"apikey": key, "Content-Type": "application/json"}
    if key.count(".") == 2:          # as in push_alerts.sb: only the older JWT keys go in Authorization too
        h["Authorization"] = "Bearer " + key
    for i in range(0, len(paths), 100):
        req = urllib.request.Request(os.environ["SUPABASE_URL"].rstrip("/") + "/storage/v1/object/" + bucket, method="DELETE",
                                     data=json.dumps({"prefixes": paths[i:i + 100]}).encode(), headers=h)
        urllib.request.urlopen(req, timeout=30).read()


def forget():
    """The files first, then the record of them, so a failed delete is tried again tomorrow."""
    try:
        todo = P.sb("POST", "rpc/desk_forget", {"p_do": False}) or {}
    except RuntimeError as e:
        if "PGRST202" in str(e):
            print("::notice::No desk_forget yet: run market-app/supabase/2026-12-28b-account-delete.sql")
            return
        raise
    if todo.get("photos"):
        remove_files(todo["photos"])
    done = P.sb("POST", "rpc/desk_forget", {"p_do": True}) or {}
    print(f"deleted accounts forgotten: {done.get('cleared', 0)} records, {len(todo.get('photos') or [])} photos")


def tidy_card_photos():
    """Photos of cards put up for trade that nothing uses any more (market-app/supabase/2026-12-28d-meet-in-person.sql)."""
    try:
        todo = (P.sb("POST", "rpc/proof_tidy", {"p_do": False}) or {}).get("photos") or []
    except RuntimeError as e:
        if "PGRST202" in str(e):
            print("::notice::No proof_tidy yet: run market-app/supabase/2026-12-28d-meet-in-person.sql")
            return
        raise
    if todo:
        remove_files(todo, "cardproofs")
    P.sb("POST", "rpc/proof_tidy", {"p_do": True})
    print(f"card photos tidied: {len(todo)}")


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry", action="store_true")
    dry = ap.parse_args(argv).dry
    if not dry and (not os.environ.get("SUPABASE_URL") or not os.environ.get("SUPABASE_SERVICE_KEY")):
        print("::notice::SUPABASE_URL / SUPABASE_SERVICE_KEY not set: trade desk prices not saved")
        return 0
    rs = rows()
    priced = sum(r["aud"] is not None for r in rs)
    print(f"trade desk prices: {len(rs)} cards, {priced} with a price")
    if dry:
        return 0
    for i in range(0, len(rs), BATCH):
        try:
            P.sb("POST", "desk_prices?on_conflict=card", rs[i:i + BATCH], prefer="resolution=merge-duplicates,return=minimal")
        except RuntimeError as e:
            if "desk_prices" in str(e) and ("PGRST205" in str(e) or "42P01" in str(e)):
                print("::notice::No desk_prices table yet: run market-app/supabase/2026-12-28-desk-gaps.sql")
                return 0
            raise
    forget()
    tidy_card_photos()
    return 0


if __name__ == "__main__":
    sys.exit(main())

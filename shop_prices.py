"""Shop prices for decks (16 Dec 2026): what each card number costs at the Australian card shops right now.

Lee: "since the bot is already scraping stores ... add a section: cards in this deck can be found here".
The restock bot on the PC already reads each singles shop's whole One Piece list about once an hour
(singles_prices.json: near-mint price, in stock or not, the variant to put in a cart). This turns that into one
small file the OneMate app opens on a deck page:

  shop_prices.json
    updated  when this file was written
    shops    [{"name", "base", "read", "n"}]   read = when the bot last read that shop (unix time)
    cards    "OP13-046" -> [[shop index, A$ price, product handle, variant id, version words], ...]
             one entry per shop: the cheapest copy of that number in stock there (any version: a copy is a copy
             in a deck). Version words are "" for the plain card, else e.g. "Alternate Art".
    printings  (2 Jan 2027) app key "t:539180" -> [[shop index, A$ price, product handle, variant id], ...]: near-mint
             copies of that EXACT printing (shop_identity.py). "cards" answers "what does a copy cost me to play";
             only "printings" may ever stand beside a card's own price. Both are ASKING prices, in stock: never a sale.
    held     per shop, how many listings could not be tied to one printing, by reason. They are in no printing.

Rules
  * Only shops the bot was let into, and only readings up to MAX_AGE_DAYS old: an old price is worse than none.
  * Only what the shop shows everyone: price, in stock, the link. No photos, no descriptions.
  * A title with no card number, or two, is left out (DON!! cards, bundles).
  * One Piece numbers are read with the deals feed's own pattern (deal_finder.card_numbers).

Where the readings come from
  python shop_prices.py --file singles_prices.json   the bot's own record (a copy from the PC)
  python shop_prices.py                              the database (shop_reads, filled by shop_upload.py on the PC);
                                                     needs SUPABASE_URL and SUPABASE_SERVICE_KEY
"""
import json
import os
import re
import sys
import time
import urllib.request

import catalogue
import deal_finder as df

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "shop_prices.json")
MAX_AGE_DAYS = 7            # a shop not read for this long is left out of the file
MAX_PRICE = 20000.0
_NUM_ONLY = re.compile(r"^[A-Za-z]{1,4}\d{0,2}-\d{3}$")
_PARENS = re.compile(r"\(([^()]*)\)")
_BRACKETS = re.compile(r"\[[^\]]*\]")
# bracketed words that name a printing. Anything else in brackets is part of the card's name: "Mr. 1 (Daz.Bonez)".
_VERSION = re.compile(r"alternate art|parallel|^sp$|^tr$|foil|reprint|full art|manga|treasure|wanted|box topper|gold|"
                      r"pack|collection|\bset\b|anniversary|tournament|edition|\bdeck\b|promo|winner|finalist|judge|"
                      r"event|vol\.|artwork|\bart\b|pre-?release|championship|\bcs\b|film|serial", re.I)


def version_words(title):
    """The words a shop puts in brackets after the name, without the card number: 'Alternate Art', 'SP', ''.
    'Nami (Alternate Art) - OP01-016 [Romance Dawn]' -> 'Alternate Art'."""
    t = _BRACKETS.sub(" ", str(title or ""))
    words = [w.strip() for w in _PARENS.findall(t)]
    words = [w for w in words if w and not _NUM_ONLY.match(w) and _VERSION.search(w)]
    return " · ".join(words)[:60]


def from_bot_record(rec, refused=()):
    """singles_prices.json (the bot's record) -> {shop: {"base", "read", "items": [[handle, title, price, variant]]}}.
    Only what was in stock at the shop's last reading. refused = shop names refusing the bot (left out)."""
    refused = {str(s).lower() for s in refused or ()}
    out = {}
    for name, s in (rec.get("shops") or {}).items():
        scans = s.get("scans") or []
        if not scans or name.lower() in refused or not str(s.get("base") or "").startswith("https://"):
            continue
        out[name] = {"base": s["base"].rstrip("/"), "read": int(scans[-1]), "items": []}
    for key, it in (rec.get("items") or {}).items():
        name, _, handle = key.partition("|")
        if name not in out or not handle or it.get("gone") or not it.get("p"):
            continue
        last = it["p"][-1]
        if len(last) < 3 or not last[2]:
            continue
        row = [handle, it.get("n") or "", last[1], it.get("v")]
        out[name]["items"].append(row + [it["c"]] if it.get("c") else row)
    return out


def from_database(url, key, opener=None):
    """shop_reads in the database (one row per shop, sent by shop_upload.py on the PC)."""
    req = urllib.request.Request(url.rstrip("/") + "/rest/v1/shop_reads?select=shop,base,read_at,items",
                                 headers={"apikey": key, "Authorization": "Bearer " + key})
    with (opener or urllib.request.urlopen)(req, timeout=30) as r:
        rows = json.loads(r.read().decode() or "[]")
    out = {}
    for row in rows:
        base = str(row.get("base") or "")
        if not base.startswith("https://") or not isinstance(row.get("items"), list):
            continue
        out[str(row["shop"])] = {"base": base.rstrip("/"), "read": int(row.get("read_at") or 0), "items": row["items"]}
    return out


def build(reads, now=None, max_age_days=MAX_AGE_DAYS, identity=None):
    """{shop: {"base", "read", "items"}} -> the file's contents. identity: a shop_identity.Shops, for "printings"."""
    now = now or time.time()
    shops, cards, printings = [], {}, {}
    for name in sorted(reads):
        s = reads[name]
        if now - (s.get("read") or 0) > max_age_days * 86400:
            continue
        idx, n = len(shops), 0
        best, exact, held = {}, {}, {}
        for row in s.get("items") or []:
            try:
                handle, title, price = str(row[0]), str(row[1]), float(row[2])
            except (IndexError, TypeError, ValueError):
                continue
            variant = row[3] if len(row) > 3 else None
            cond = str(row[4]) if len(row) > 4 and row[4] else ""
            if not (0 < price <= MAX_PRICE) or not re.fullmatch(r"[a-z0-9][a-z0-9-]*", handle):
                continue
            vid = int(variant) if str(variant or "").isdigit() else None
            if identity:
                key, why = identity.resolve(title)
                why = why or (f"condition {cond}" if cond else None)       # a played copy is no price for a near-mint card
                if why:
                    held[why] = held.get(why, 0) + 1
                elif key not in exact or (price, handle) < (exact[key][1], exact[key][2]):
                    exact[key] = [idx, round(price, 2), handle, vid]
            nums = df.card_numbers(title)
            if len(nums) != 1 or catalogue.graded(title) or catalogue.language(title) != "en":
                continue
            num = next(iter(nums))
            if identity:
                title = identity.split(title)[0]        # "(Extra Booster: ... Edition Vol. 2)" is the set, not a version
            entry = [idx, round(price, 2), handle, vid, version_words(title)]
            # cheapest wins; at the same price the plain card (no version words) is the one shown
            if num not in best or (entry[1], bool(entry[4]), handle) < (best[num][1], bool(best[num][4]), best[num][2]):
                best[num] = entry
            n += 1
        if not best:
            continue
        shops.append({"name": name, "base": s["base"], "read": int(s["read"]), "n": n})
        if identity:
            shops[-1].update(exact=len(exact), held=held)
        for num, entry in best.items():
            cards.setdefault(num, []).append(entry)
        for key, entry in exact.items():
            printings.setdefault(key, []).append(entry)
    out = {"updated": int(now), "shops": shops, "cards": {k: cards[k] for k in sorted(cards)}}
    if identity:
        out.update(kind="asking, in stock", printings={k: printings[k] for k in sorted(printings)})
    return out


def main(argv=None):
    argv = sys.argv[1:] if argv is None else argv
    if "--file" in argv:
        path = argv[argv.index("--file") + 1]
        with open(path, encoding="utf-8-sig") as f:
            reads = from_bot_record(json.load(f))
    else:
        url, key = os.environ.get("SUPABASE_URL"), os.environ.get("SUPABASE_SERVICE_KEY")
        if not url or not key:
            print("::notice::SUPABASE_URL / SUPABASE_SERVICE_KEY not set: shop prices not updated")
            return 0
        try:
            reads = from_database(url, key)
        except Exception as e:  # noqa: BLE001 - a missing table or a network blip must not fail the workflow
            print(f"::warning::Shop prices: couldn't read shop_reads ({str(e)[:120]}); the old file is kept.")
            return 0
    try:
        import shop_identity
        identity = shop_identity.load(HERE)
    except (OSError, ValueError, KeyError) as e:        # no catalogue: the deck part still works
        print(f"::warning::Shop prices: no exact printings this time ({str(e)[:120]})")
        identity = None
    out = build(reads, identity=identity)
    if not out["shops"]:
        # nothing fresh: keep the last file. The app stops showing a shop on its own once its reading is too old.
        print(f"Shop prices: no shop read in the last {MAX_AGE_DAYS} days; the old file is kept.")
        return 0
    try:
        old = json.load(open(OUT, encoding="utf-8"))
        if {k: old.get(k) for k in ("shops", "cards", "printings")} == {k: out.get(k) for k in ("shops", "cards", "printings")}:
            print("Shop prices: nothing changed.")
            return 0
    except (OSError, ValueError):
        pass
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    print("Shop prices: " + ", ".join(f"{s['name']} {s['n']} in stock" for s in out["shops"]) +
          f"; {len(out['cards'])} card numbers, {os.path.getsize(OUT) // 1024} KB")
    return 0


if __name__ == "__main__":
    sys.exit(main())

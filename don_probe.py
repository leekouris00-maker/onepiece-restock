"""One-off (3 Jan 2027): what are the sales kept for DON!! cards? Prints each title our check keeps, with what the service
says the card is. At most 18 lookups. Writes nothing to the repo."""
import json
import os
import time

import ebay_comps as ec

KEYS = ["t:586723", "t:587957", "t:586552", "t:655914", "t:587237", "t:587191", "t:655481", "t:586810", "t:586553", "t:677567",
        "t:482237", "t:482239", "t:483167", "t:482241", "t:482240", "t:681870", "t:692132", "t:620097"]
key = (os.environ.get("COMPSAPI_KEY") or "").strip()
cat = ec.load("market_catalog.json", {})
T, names = ec.don_targets(cat), {"t:" + str(c[0]): (c[3], c[6]) for c in cat["cards"] if c[5] == "don"}
q = {}
for f in os.listdir(ec.SOLD_DIR):
    for k, e in (ec.load(os.path.join(ec.SOLD_DIR, f), {}).get("items") or {}).items():
        if k in KEYS:
            q[k] = e["q"]
for k in KEYS:
    r = ec.call("sold", key, q=q[k], days=90, best_offer=1, graded="false", size=ec.SOLD_SIZE, cards=1)
    items = r.get("items") or []
    print(f"\n## {k} {names[k]} q={q[k]!r} found {len(items)}")
    t = dict(T[k], want="en")
    for it in sorted(items, key=lambda x: float((x.get("price") or {}).get("value") if isinstance(x.get("price"), dict) else x.get("price") or 0)):
        why = ec.don_sale_why(it.get("title"), t)
        c = it.get("card") or {}
        p = it.get("price")
        if why in (None, "version"):
            print("KEPT" if why is None else "  no", p.get("value") if isinstance(p, dict) else p, "|", str(it.get("title"))[:120], "|", {a: b for a, b in c.items() if b not in (None, False, "", [])}, "| US" if it.get("us_sale") else "| other site")
    time.sleep(0.7)

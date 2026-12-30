"""Deal Hunter searches (20 Dec 2026): eBay searches for the cards people are actually hunting.

ebay_value.json only keeps listings already far under their value, and almost none of those are English, so a
hunt for a fairly priced card had nothing to match. This job asks eBay about the hunted card numbers themselves
and keeps every raw single it can identify, whatever its price; deal_hunter.py then decides, per person, whether
a listing is a deal, a match or nothing.

    one search per card number and language, shared by everyone who wants it (deal_hunter.plan_searches)
    -> the same listing rules as the good-value feed (ebay_value.basics / language, one card number in the title)
    -> the exact printing: English from the title's version words, then the photo check for both languages
    -> hunt_listings.json (public listings only: no account ids, no hunts)

eBay calls: one per search. At most PER_RUN a run and DAY_BUDGET a day (the free key's 5,000 a day is shared with
the good-value feed, deal alerts, shop rows and the PC bot). The day's count and each unit's history are kept in
Supabase (hunt_search_units), never in the public file. Needs EBAY_CLIENT_ID / EBAY_CLIENT_SECRET and the
Supabase service key; without either, or before supabase/2026-12-20c-deal-hunter.sql has been run, it says so
and stops.

    python hunt_search.py            search and save
    python hunt_search.py --dry      plan only: prints what it would search, calls nothing, writes nothing
"""
import argparse
import datetime as dt
import json
import os
import sys
from hunter_pages import pages
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import deal_finder as df      # noqa: E402
import deal_hunter as H       # noqa: E402
import ebay_value as ev       # noqa: E402
import ebay_watch as ew       # noqa: E402
import top_pick as tp         # noqa: E402

OUT = os.path.join(HERE, "hunt_listings.json")
DAY_BUDGET = 500              # eBay searches a day for hunts (Lee, 20 Dec 2026)
PER_RUN = 20                  # hourly: 24 x 20 = 480
KEEP_HOURS = 30               # a listing not found again for this long drops off the file
PHOTO_PER_RUN, PHOTO_SECONDS = 60, 300
MAX_PER_UNIT = 40             # newest listings kept per search (a popular number can return 200)
DAY_ROW = "_day"              # hunt_search_units row that counts the day's calls


def unit_key(u):
    return "|".join(u)


def unit_of(key):
    return tuple(key.split("|"))


def query(unit):
    kind, num, lang = unit
    return f"one piece {num}" + (" japanese" if lang == "ja" else "")


def rows_for(unit, items, idx, now, lang_known=None):
    """eBay search results -> feed rows for this unit's card number and language. No network.
    Returns (rows, {reason: count}). A row is not yet trusted: the photo check comes after."""
    _kind, num, lang = unit
    out, why, seen = [], {}, set()

    def stop(r):
        why[r] = why.get(r, 0) + 1
    for it in items or []:
        b = ev.basics(it)
        if not b:
            stop("listing")                       # lot, graded, proxy, multi-variation, weak seller, no A$ price
            continue
        if b["id"] in seen:
            continue
        seen.add(b["id"])
        if df.card_numbers(b["title"]) != {num}:
            stop("number")
            continue
        got, by = ev.language(b["title"], b["country"])
        if by == "guess" and (lang_known or {}).get(b["id"]):
            got, by = lang_known[b["id"]], "photo"
        if got != lang:
            stop("language")
            continue
        if not b.get("image"):
            stop("no_photo")
            continue
        tags = df.tags_of(b["title"]) | (tp.printing_tags(b["title"], num) if lang == "ja" else frozenset())
        card = None
        if lang == "en":
            v = ev.en_value(idx, b["title"])
            if not v or not tp.name_ok(b["title"], v[0][2]):
                stop("no_printing")               # no catalogue version fits the title's words, or the name is another card's
                continue
            card = v[0][1]
        b.update(lang=lang, lang_by=by, num=num, card=card, vtags=sorted(tags), found=now, seen=now, src="hunt", tr={})
        b.pop("country", None)
        out.append(b)
    out.sort(key=lambda x: -(x.get("listed") or 0))
    if len(out) > MAX_PER_UNIT:
        why["over_cap"] = len(out) - MAX_PER_UNIT
    return out[:MAX_PER_UNIT], why


def merge(old_items, new_rows, searched_nums, now):
    """Yesterday's file + this run's rows. A listing found again keeps when it was first found; one whose search ran
    and didn't return it is gone; one whose search didn't run this time stays until KEEP_HOURS."""
    by = {}
    for x in old_items or []:
        if (x.get("num"), x.get("lang")) in searched_nums:
            continue
        if now - (x.get("seen") or 0) <= KEEP_HOURS * 3600:
            by[x["id"]] = x
    first = {x["id"]: x.get("found") for x in old_items or []}
    for x in new_rows:
        x["found"] = first.get(x["id"]) or x["found"]
        by[x["id"]] = x
    return sorted(by.values(), key=lambda x: (x["num"], x["lang"], x["total"], x["id"]))


def photo_step(items, pchecks, cat, jpc, comps, now, log=print, one=None, budget=PHOTO_PER_RUN, seconds=PHOTO_SECONDS):
    """Photo-check listings that don't have a result for their current picture (cheapest first: the ones a hunt is
    likeliest to show), then stamp every listing with what its photo says. A listing whose photo is another printing
    of an English card is re-labelled to that printing; a Japanese one is dropped. Returns (items, pchecks, done)."""
    one = one or (lambda x, refs: ev.photo_one(x, cat, jpc, comps, refs, log=log))
    ids = {x["id"] for x in items}
    saved = {k: v for k, v in (pchecks or {}).items() if k in ids}
    todo = sorted((x for x in items if ev.needs_photo(x, saved.get(x["id"]))), key=lambda x: x["total"])
    refs, done, t0 = {}, 0, time.time()
    for x in todo:
        if done >= budget or time.time() - t0 > seconds:
            break
        try:
            saved[x["id"]] = dict(one(x, refs), at=int(now))
        except Exception as e:  # noqa: BLE001  (one bad picture never stops the run)
            log(f"  photo {x['num']}: {type(e).__name__}: {e}")
            continue
        done += 1
    idx = ev.catalog_index(cat or {})
    en_names = {"t:" + str(c[0]): c[3] for c in (cat or {}).get("cards") or []}
    out = []
    for x in items:
        pc = saved.get(x["id"])
        x.pop("pcheck", None)
        if not pc or pc.get("img") != x.get("image"):
            out.append(x)                          # not checked yet: stays in the file, shown to nobody (no pcheck)
            continue
        if pc["v"] == "other":
            if x["lang"] == "ja" or pc.get("best") not in en_names:
                continue
        how = ev.undecided(x, pc.get("best"), pc.get("near"), idx)[0] if pc["v"] != "unsure" else None
        if how == "far":
            continue                               # the photo fits a printing worth a fraction of this one as well
        if pc["v"] == "other":
            x["card"] = pc["best"]
            x["pcheck"] = {"v": "unsure" if how else "match", "name": en_names[pc["best"]], "relabel": True}
        else:
            x["pcheck"] = {"v": "unsure" if how else pc["v"], "name": pc.get("target") or pc.get("name")}
        out.append(x)
    return out, saved, done


def demand_from(profiles, watch, owned, cat):
    """{unit: {'users': n, 'watch': n}} from every enabled hunt. Open hunts ("all singles") ask for nothing here:
    the good-value feed already covers them, and searching every card is not what a budget of 500 is for."""
    per_unit = {}
    for pr in profiles:
        prof, _ = H.clean_profile(dict(pr.get("filters") or {}, name=pr.get("name")), cat)
        ctx = {"watch": watch.get(pr["user_id"], set()), "owned": owned.get(pr["user_id"], {})}
        for u in H.search_units(prof, ctx, cat):
            if u[0] != "num":
                continue
            per_unit.setdefault(u, {"people": set(), "watch": 0})["people"].add(pr["user_id"])
            if prof["targets"]["watchlist"]:
                per_unit[u]["watch"] += 1
    return {u: {"users": len(d["people"]), "watch": d["watch"]} for u, d in per_unit.items()}


def _ts(v):
    try:
        return dt.datetime.fromisoformat(str(v).replace("Z", "+00:00")).timestamp() if v else None
    except ValueError:
        return None


def _iso(t):
    return dt.datetime.fromtimestamp(t, dt.timezone.utc).isoformat() if t else None


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry", action="store_true")
    a = ap.parse_args(argv)
    import push_alerts as P
    cid, secret = os.environ.get("EBAY_CLIENT_ID"), os.environ.get("EBAY_CLIENT_SECRET")
    if not a.dry and (not cid or not secret):
        print("::notice::No EBAY_CLIENT_ID / EBAY_CLIENT_SECRET secrets, so eBay isn't searched for hunts.")
        return 0
    try:
        profiles = list(pages(P.sb, "hunting_profiles?select=id,user_id,name,enabled,filters&enabled=is.true&order=created_at,id"))
        saved_units = list(pages(P.sb, "hunt_search_units?select=*&order=unit"))
    except RuntimeError as e:
        print(f"Deal Hunter tables not found (run supabase/2026-12-20c-deal-hunter.sql): {str(e)[:120]}")
        return 0
    # the same people the hunt itself runs for: testers and the owner until 'hunt_live' is on
    setting = P.sb("GET", "app_settings?select=value&key=eq.hunt_live") or []
    if not (setting and setting[0].get("value") is True):
        allowed = {r["user_id"] for r in pages(P.sb, "testers?select=user_id&order=user_id")} | {r["user_id"] for r in pages(P.sb, "owners?select=user_id&order=user_id")}
        profiles = [p for p in profiles if p["user_id"] in allowed]
    if not profiles:
        print("No hunts to search for.")
        return 0
    cfg, _market = H.config()
    cat_h = H.load_catalogue()
    users = sorted({p["user_id"] for p in profiles})
    watch, owned = {}, {}
    for i in range(0, len(users), 100):
        ids = ",".join(users[i:i + 100])
        for r in pages(P.sb, f"watchlist?select=user_id,card&user_id=in.({ids})&order=user_id,card"):
            watch.setdefault(r["user_id"], set()).add(r["card"])
        for r in pages(P.sb, f"owned?select=user_id,card,qty&status=eq.owned&user_id=in.({ids})&order=id"):
            if r.get("card"):
                o = owned.setdefault(r["user_id"], {})
                o[r["card"]] = o.get(r["card"], 0) + int(r.get("qty") or 1)
    demand = demand_from(profiles, watch, owned, cat_h)
    now = time.time()
    today = dt.datetime.fromtimestamp(now, dt.timezone.utc).strftime("%Y-%m-%d")
    state, used = {}, 0
    for r in saved_units:
        if r["unit"] == DAY_ROW:
            used = int(r.get("runs") or 0) if str(r.get("last_try") or "")[:10] == today else 0
            continue
        state[unit_of(r["unit"])] = {"last_ok": _ts(r.get("last_ok")), "last_try": _ts(r.get("last_try")), "fails": r.get("fails") or 0,
                                     "listings": r.get("listings") or 0, "runs": r.get("runs") or 0, "hits": r.get("hits") or 0}
    budget = max(0, min(PER_RUN, DAY_BUDGET - used))
    plan = H.plan_searches(demand, state, budget, now, cfg)
    print(f"{len(profiles)} hunt(s) ask for {len(demand)} card search(es); {used} of {DAY_BUDGET} eBay calls used today; searching {len(plan)} now.")
    for p in plan[:PER_RUN]:
        print(f"  {unit_key(p['unit'])}: {p['users']} hunter(s), last searched {p['age_h'] if p['age_h'] is not None else 'never'} h ago{' (fair share)' if p['fair'] else ''}")
    if a.dry or not plan:
        return 0
    cat = json.load(open(ev.CATALOG, encoding="utf-8"))
    idx = ev.catalog_index(cat)
    try:
        old = json.load(open(OUT, encoding="utf-8"))
    except (OSError, ValueError):
        old = {}
    try:
        feed = json.load(open(ev.OUT, encoding="utf-8"))
    except (OSError, ValueError):
        feed = {}
    lang_known = {k: v["lg"] for src in (feed.get("lreads") or {}, old.get("lreads") or {}) for k, v in src.items() if v.get("lg")}
    new_rows, searched, calls, stopped = [], set(), 0, False
    for p in plan:
        unit = p["unit"]
        calls += 1
        try:
            items = df.fetch(cid, secret, query(unit), 1, now)
        except ew.EbayError as e:
            H.search_done(state, unit, now, ok=False)
            print(f"  {unit_key(unit)}: {e}")
            if e.kind in ("limit", "key"):
                stopped = True                     # the day's limit or the key: no point asking again this run
                break
            continue
        rows, why = rows_for(unit, items, idx, now, lang_known)
        H.search_done(state, unit, now, ok=True, listings=len(rows), hits=len(rows))
        searched.add((unit[1], unit[2]))
        new_rows += rows
        print(f"  {unit_key(unit)}: {len(items)} result(s), {len(rows)} kept" + (", left out: " + ", ".join(f"{k} {v}" for k, v in sorted(why.items())) if why else ""))
    items = merge(old.get("items"), new_rows, searched, now)
    try:
        import ebay_comps as ec
        jpc = ec.jp_cards(json.load(open(os.path.join(HERE, "jp_catalog.json"), encoding="utf-8")), cat)
    except (OSError, ValueError):
        jpc = {}
    comps = tp.load_comps(HERE)
    items, pchecks, pdone = photo_step(items, old.get("pchecks"), cat, jpc, comps, now)
    box = {"items": items}
    lreads, ldone, _moved = ev.lang_pass(box, old.get("lreads"), now)       # reads the language off the card where the title didn't say
    for x in box["items"]:
        x["src"] = "hunt"
    out = {"updated": int(now), "note": "eBay listings for cards people are hunting (hunt_search.py). Every price, not only bargains. deal_hunter.py decides what each person sees.",
           "items": box["items"], "pchecks": pchecks, "lreads": lreads, "counts": {"en": sum(1 for x in box["items"] if x["lang"] == "en"), "ja": sum(1 for x in box["items"] if x["lang"] == "ja")}}
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
        f.write("\n")
    rows = [{"unit": DAY_ROW, "users": 0, "watch": 0, "last_ok": None, "last_try": _iso(now), "fails": 0, "listings": 0, "runs": used + calls, "hits": 0, "updated_at": _iso(now)}]
    for u, d in demand.items():
        st = state.get(u) or {}
        rows.append({"unit": unit_key(u), "users": d["users"], "watch": d["watch"], "last_ok": _iso(st.get("last_ok")), "last_try": _iso(st.get("last_try")),
                     "fails": st.get("fails") or 0, "listings": st.get("listings") or 0, "runs": st.get("runs") or 0, "hits": st.get("hits") or 0, "updated_at": _iso(now)})
    for i in range(0, len(rows), 500):
        chunk = rows[i:i + 500]
        keys = sorted({k for r in chunk for k in r})
        P.sb("POST", "hunt_search_units?on_conflict=unit", [{k: r.get(k) for k in keys} for r in chunk], prefer="resolution=merge-duplicates,return=minimal")
    print(f"{calls} eBay call(s){' (stopped early)' if stopped else ''}; {len(new_rows)} listing(s) from this run, {len(out['items'])} in the file "
          f"({out['counts']['en']} English, {out['counts']['ja']} Japanese); {pdone} photo(s) checked, {ldone} language read(s).")
    return 0


if __name__ == "__main__":
    sys.exit(main())

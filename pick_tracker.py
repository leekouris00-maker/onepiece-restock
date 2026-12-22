"""Top Pick performance tracker (upgrade 6, 20 Dec 2026): a permanent record of every recommendation OneMate
publishes, and what the market did afterwards.

    python pick_tracker.py --assess          measure every recommendation whose 1 / 7 / 14 / 30 / 60 / 90 days are up
    python pick_tracker.py --assess --dry    print what it would save; write nothing
    python pick_tracker.py --rules           print the outcome rules

Recording. ebay_value.py calls record() when a Top Pick goes live (and for each Solid value listing, kind 'solid').
The row is the recommendation exactly as members saw it: listing, exact printing, language, condition, prices,
the value and saving claimed, the sales behind it, the algorithm version, plus OneMate's own confidence in the
card's value on that day. It goes to Supabase (pick_records). That table refuses every UPDATE and DELETE, and a
second insert of the same recommendation is ignored, so a snapshot can't be edited or doubled.

Follow-ups. For each horizon, only sales dated AFTER the publication day and inside the horizon count, the pick's
own eBay item never counts, and the value is worked out by market_value.py as of the end of the horizon. Nothing
from before publication, and nothing the claim itself said, can make a recommendation look good.

Horizons (upgrade 6B): 1 (the day after publication, "24 hours"), 7, 14, 30, 60 and 90 days. Sales are dated by
day, so the 24-hour check is the calendar day after the publication day.

Outcome (market_config.json "followup"; M = median of the later confirmed sales in A$, cost = total paid):
  supported_value          M >= 1.05 x cost
  break_even               0.95 x cost <= M < 1.05 x cost
  below_cost               M < 0.95 x cost
  insufficient_evidence    fewer than 3 later confirmed sales, still so `grace_days` after the horizon ended
  pending                  not yet due, or due and waiting for sales inside the grace period (no row is written)
  incorrect_printing       the owner flagged it (pick_flags); shown instead of the measured outcome, which is kept
"Discount still supported" is separate: M is still 5% over cost AND at least half the claimed saving remains.
A listing that ended or disappeared is never taken as sold: only later sales of the card are evidence.
These are market outcomes for a hypothetical buyer. Nobody's actual purchase or resale is recorded here.
"""
import argparse
import datetime as dt
import json
import os
import statistics
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import market_value as mv   # noqa: E402
import market_intel as mi   # noqa: E402

LOOKUPS_PER_RUN = 4          # CompsAPI searches a run for cards with a follow-up due and too few later sales
CONFIG = os.path.join(HERE, "market_config.json")


def config(path=CONFIG):
    c = mi._load(path, {}) or {}
    f = dict({"horizons_days": [1, 7, 14, 30, 60, 90], "grace_days": 35, "min_sales": 3, "supported_at": 1.05,
              "break_even_from": 0.95, "discount_kept_share": 0.5}, **(c.get("followup") or {}))
    sell = (c.get("selling") or {}).get(c.get("default_selling") or "store") or {"fee_pct": 13.4, "fee_fixed": 0.3}
    return {"followup": f, "fee_pct": float(sell.get("fee_pct") or 0), "fee_fixed": float(sell.get("fee_fixed") or 0),
            "postage_out": float(c.get("postage_out") or 0), "packaging": float(c.get("packaging") or 0),
            "other": float(c.get("other") or 0), "checked": c.get("checked")}


def algo_version(pick):
    v = pick.get("evidence_version")
    return f"top-pick-evidence-v{v}" if v else ("solid-value-v1" if pick.get("tier") == 3 else "top-pick-legacy")


def rec_key(pick):
    """One recommendation = one listing from the moment it was first shown (a listing re-posted later is a new one)."""
    return f"{pick.get('id')}|{int(pick.get('picked') or 0)}"


def rarity_of(key, cat, jp):
    base = str(key or "").split("|")[0]
    if base.startswith("t:"):
        return next((str(c[4]) for c in cat.get("cards") or [] if str(c[0]) == base[2:]), None) or None
    if base.startswith("j:"):
        return next((str(r[4]) for r in jp.get("cards") or [] if str(r[0]) == base[2:]), None) or None
    return None


def match_method(pick):
    """How the listing was tied to its printing, in plain words (recorded with the recommendation, upgrade 6B)."""
    parts = ["card number and version words in the title against the catalogue"]
    if pick.get("evidence_version"):
        parts.append(f"listing photo and each supporting sale's photo matched to one printing (evidence check v{pick['evidence_version']})")
    elif pick.get("photo") == "match" or (pick.get("pcheck") or {}).get("v") == "match":
        parts.append("listing photo matched the official picture of this version")
    by = {"ebay": "language stated on the listing", "photo": "language read off the card in the photo", "guess": "language guessed from the title"}
    if pick.get("lang_by") in by:
        parts.append(by[pick["lang_by"]])
    return "; ".join(parts)


def approval_of(kind, approval):
    """Owner approval status at publication: a Top Pick goes live only after the owner's Post when approval is set
    up; Solid value goes live without it."""
    if kind != "top":
        return "not_required"
    return "owner_approved" if approval else "approval_not_set_up" if approval is False else None


def snapshot_of(pick, kind, now, printing=None, intel=None, fx=None, rarity=None, card=None, approval=None, versions=None, conflicts=None):
    """The immutable row for a published recommendation. intel: market_intel.snapshot() of the printing as of the
    publication day (or None when the printing isn't known). card: {"name", "set"} of the printing (6B)."""
    when = dt.datetime.fromtimestamp(float(pick.get("picked") or now), dt.timezone.utc)
    total, worth = pick.get("total"), pick.get("worth")
    conf, liq = (intel or {}).get("conf") or {}, (intel or {}).get("liq") or {}
    val = ((intel or {}).get("val") or {}).get("value") or {}
    return {
        "rec_key": rec_key(pick), "kind": kind, "listing_id": str(pick.get("id") or ""),
        "printing_key": printing, "num": pick.get("num"), "lang": pick.get("lang"),
        "condition": "ungraded (as the seller described it; not inspected)",
        "published_at": when.isoformat(), "title": pick.get("title"), "url": pick.get("url"),
        "price": pick.get("price"), "post": pick.get("post"), "gst": pick.get("gst"), "total": total,
        "worth": worth, "savings": round(worth - total, 2) if worth is not None and total is not None else None,
        "pct_under": pick.get("pct"), "resale_profit": pick.get("gain") if pick.get("resale") else None,
        "resale_claimed": bool(pick.get("resale")),
        "confidence": conf.get("score"), "confidence_band": conf.get("band"),
        "sold_n": pick.get("sold_n"), "evidence": {"sale_ids": pick.get("sale_ids") or [], "why": pick.get("why") or [],
                                                   "worth_from": pick.get("worth_from"), "ref_kind": pick.get("ref_kind"),
                                                   "photo": pick.get("photo"), "sellers_named": pick.get("sellers_named"),
                                                   "engine_value_usd": val.get("median"), "engine_n": val.get("n")},
        "algo": algo_version(pick), "tier": pick.get("tier"), "score": pick.get("score"),
        "rarity": rarity, "liquidity": liq.get("code"), "fx": fx, "snapshot": pick,
        # upgrade 6B
        "card_name": (card or {}).get("name") or pick.get("ref_name"), "set_code": (card or {}).get("set_code") or set_of_num(pick.get("num")),
        "match_method": match_method(pick), "approval": approval_of(kind, approval), "algo_versions": versions,
        "conflict_keys": conflicts or None,
    }


def set_of_num(num):
    """'OP17-020' -> 'OP17' (the set a card number belongs to), or None."""
    n = str(num or "")
    return n.split("-")[0].upper() if "-" in n else None


def card_of(key, cat, jp):
    """{"name", "set_code"} of a printing from the catalogues, or {}."""
    base = str(key or "").split("|")[0]
    for doc, pre, name_at in ((cat, "t:", 3), (jp, "j:", 3)):
        if base.startswith(pre):
            row = next((c for c in doc.get("cards") or [] if str(c[0]) == base[2:]), None)
            if row:
                code = next((str(x.get("code")) for x in doc.get("sets") or [] if isinstance(x, dict) and str(x.get("id")) == str(row[1])), None)
                return {"name": str(row[name_at] or "") or None, "set_code": set_of_num(row[2]) or code}
    return {}


def printing_of(pick, comps=None):
    """The exact printing a recommendation is about, or None when it can't be named (then it can't be followed up)."""
    if pick.get("printing_key"):
        return pick["printing_key"]
    if pick.get("card"):
        return pick["card"]
    if pick.get("lang") == "ja":
        import top_pick as tp
        return tp.ja_key(pick, comps)
    return None


def record(picks, kind, now, done=(), comps=None, cat=None, jp=None, here=HERE, post=None, log=print, approval=None):
    """Save recommendations not saved before. picks: pick dicts (ebay_value's). done: rec_keys already saved (kept in
    ebay_value.json so a run doesn't ask the database again). Returns the rec_keys saved or already there.
    Never raises: the deal job must not fail because the record couldn't be written."""
    todo = [p for p in picks or [] if p and p.get("id") and rec_key(p) not in set(done)]
    if not todo:
        return []
    if post is None:
        if not os.environ.get("SUPABASE_URL") or not os.environ.get("SUPABASE_SERVICE_KEY"):
            return []
        import push_alerts as pa
        post = lambda rows: pa.sb("POST", "pick_records?on_conflict=rec_key", rows, prefer="resolution=ignore-duplicates,return=minimal")  # noqa: E731
    try:
        cat = cat if cat is not None else mi._load(os.path.join(here, "market_catalog.json"), {})
        jp = jp if jp is not None else mi._load(os.path.join(here, "jp_catalog.json"), {})
        fx = float((cat.get("meta") or {}).get("fx") or 0) or None
        ledger = mi.Ledger(here, cat, jp).load_all()
        ledger.absorb()
        keep, amb = mi.resolved(ledger)
        nver = mi.versions(cat, jp)
        import algo_versions as av
        import printing_conflicts as pc
        vers, held = av.stamp(here), pc.held_keys(here)
        rows = []
        for p in todo:
            key = printing_of(p, comps)
            day = dt.datetime.fromtimestamp(float(p.get("picked") or now), dt.timezone.utc).date()
            intel = mi.snapshot(key, keep.get(key, []), amb.get(key, 0), day, ledger.card(key), nver.get(key, 1), seen_by=day) if key else None
            rows.append(snapshot_of(p, kind, now, key, intel, fx, rarity_of(key, cat, jp), card_of(key, cat, jp), approval, vers,
                                    held.get(str(key).split("|")[0]) if key else None))
        post(rows)
        log(f"pick record: {len(rows)} {kind} recommendation(s) saved")
        return [r["rec_key"] for r in rows]
    except Exception as e:  # noqa: BLE001
        log(f"::warning::pick record not saved ({type(e).__name__}: {str(e)[:160]})")
        return []


def classify(median_aud, cost, n, rules):
    if n < rules["min_sales"] or median_aud is None or not cost:
        return "insufficient_evidence"
    if median_aud >= cost * rules["supported_at"]:
        return "supported_value"
    if median_aud >= cost * rules["break_even_from"]:
        return "break_even"
    return "below_cost"


def follow_up(rec, horizon, sales, ambiguous, fx, cfg, today):
    """One horizon's assessment row for a recommendation, 'pending' (too early, or still inside the grace period with
    too few sales), or None when it isn't due. sales: the printing's engine rows (already de-duplicated across
    printings). Uses only sales dated after the publication day and on or before publication + horizon."""
    rules = cfg["followup"]
    pub = mv.day_of(str(rec.get("published_at") or "")[:10])
    if not pub:
        return None
    end = pub + dt.timedelta(days=horizon)
    today = mv.day_of(today)
    if today < end:
        return None
    own = mv.item_id(rec.get("listing_id")) or mv.item_id(rec.get("url"))
    later = [s for s in sales if s.get("day") and pub < s["day"] <= end and s.get("id") != own]
    val = mv.valuation(later, end, "Raw", ambiguous)
    n = val["counts"]["confirmed_all"]
    priced = val["all_priced"]
    cost, worth = rec.get("total"), rec.get("worth")
    ok = n >= rules["min_sales"] and bool(fx) and bool(cost) and bool(rec.get("printing_key"))
    if not ok and today < end + dt.timedelta(days=rules["grace_days"]):
        return "pending"
    row = {"record_id": rec.get("id"), "horizon_days": horizon, "window_from": (pub + dt.timedelta(days=1)).isoformat(),
           "window_to": end.isoformat(), "n_sales": n, "offers_seen": val["counts"]["offers"], "fx": fx,
           "engine": mv.ENGINE_VERSION, "sale_ids": [s["id"] for s in priced][:40],
           "assumptions": {k: cfg[k] for k in ("fee_pct", "fee_fixed", "postage_out", "packaging", "other", "checked")} | {"rules": rules}}
    if not ok:
        why = ("the exact printing wasn't recorded" if not rec.get("printing_key") else
               "no exchange rate" if not fx else f"{n} later confirmed sale{'s' if n != 1 else ''} (needs {rules['min_sales']})")
        return dict(row, outcome="insufficient_evidence", note=why, median_aud=None, change_vs_cost_pct=None,
                    change_vs_worth_pct=None, net_outcome_aud=None, discount_supported=None, valuation_error_pct=None,
                    outcome_confidence=None, p25_aud=None, p75_aud=None, proceeds_aud=None)
    m = round(statistics.median(s["price"] for s in priced) * fx, 2)
    proceeds = round(m - (m * cfg["fee_pct"] / 100 + cfg["fee_fixed"]) - cfg["postage_out"] - cfg["packaging"] - cfg["other"], 2)
    net = round(proceeds - cost, 2)
    prices = sorted(s["price"] for s in priced)
    kept = None
    if worth is not None and worth > cost:
        kept = m >= cost * rules["supported_at"] and (m - cost) >= rules["discount_kept_share"] * (worth - cost)
    return dict(row, outcome=classify(m, cost, n, rules), note=None, median_aud=m,
                change_vs_cost_pct=round((m - cost) / cost * 100, 1),
                change_vs_worth_pct=round((m - worth) / worth * 100, 1) if worth else None,
                net_outcome_aud=net, discount_supported=kept,
                valuation_error_pct=round((worth - m) / m * 100, 1) if worth and m else None,
                outcome_confidence=mv.confidence(val)["score"],
                # 6B: the typical selling range, and the resale proceeds kept apart from the market value
                p25_aud=round(mv.quantile(prices, 0.25) * fx, 2), p75_aud=round(mv.quantile(prices, 0.75) * fx, 2),
                proceeds_aud=proceeds)


def lookups(due_keys, ledger, key, here=HERE, log=print, call=None):
    """Search eBay sold prices again for cards whose follow-up is due and short of sales (at most LOOKUPS_PER_RUN).
    Every sale counted goes to the ledger through ebay_comps.SALES_SINK. Returns the number of searches used."""
    import ebay_comps as ec
    cat = mi._load(os.path.join(here, "market_catalog.json"), {})
    jpc = ec.jp_cards(mi._load(os.path.join(here, "jp_catalog.json"), {}), cat)
    tg = ec.targets(cat, jpc)
    import top_pick as tp
    comps = tp.load_comps(here).get("items") or {}
    used = 0
    ec.SALES_SINK = ledger.sink
    try:
        for k in due_keys:
            t, q = ec.target_of(k, tg), (comps.get(k) or {}).get("q")
            if used >= LOOKUPS_PER_RUN or not t or not q or t.get("don") or t.get("extra"):
                continue
            used += 1
            resp = (call or ec.call)("sold", key, q=q[:300], days=90, best_offer=1, graded="false", size=ec.SOLD_SIZE, cards=1,
                                     **({"lang": "ja"} if k.startswith("j:") else {}))
            if not resp.get("ok", True):
                log(f"  ! {q}: {resp.get('error')}")
                continue
            got = ec.version_entry(resp.get("items"), t, False, None, None, k, proof=ledger.identity.needs_proof(k))
            (ledger.card(k, make=True)).update(at=dt.datetime.now(dt.timezone.utc).isoformat(timespec="minutes"), n90=got.get("count"))
            ledger.dirty.add(ledger.bucket(k))
            log(f"  looked up {q}: {got.get('count')} sale(s) of this exact printing")
    finally:
        ec.SALES_SINK = None
    return used


def assess(today=None, here=HERE, get=None, post=None, dry=False, log=print, lookup_key=None, lookup_call=None):
    """Write every follow-up that is due. Returns {"written", "pending", "looked"}."""
    cfg = config(os.path.join(here, "market_config.json"))
    today = mv.day_of(today) or dt.datetime.now(dt.timezone.utc).date()
    if get is None:
        import push_alerts as pa
        get = lambda path: pa.sb("GET", path) or []                         # noqa: E731
        post = lambda rows: pa.sb("POST", "pick_followups?on_conflict=record_id,horizon_days", rows,   # noqa: E731
                                  prefer="resolution=ignore-duplicates,return=minimal")
    recs = get("pick_records?select=id,rec_key,listing_id,url,printing_key,published_at,total,worth&order=published_at.asc")
    have = {(r["record_id"], r["horizon_days"]) for r in get("pick_followups?select=record_id,horizon_days")}
    cat = mi._load(os.path.join(here, "market_catalog.json"), {})
    fx = float((cat.get("meta") or {}).get("fx") or 0) or None
    ledger = mi.Ledger(here, cat, today=today).load_all()
    ledger.absorb()

    def run():
        keep, amb = mi.resolved(ledger)
        rows, pending = [], []
        for rec in recs:
            for h in cfg["followup"]["horizons_days"]:
                if (rec["id"], h) in have:
                    continue
                k = rec.get("printing_key")
                r = follow_up(rec, h, keep.get(k, []) if k else [], amb.get(k, 0) if k else 0, fx, cfg, today)
                if r == "pending":
                    pending.append((rec, h))
                elif r:
                    rows.append(r)
        return rows, pending

    rows, pending = run()
    looked = 0
    if pending and lookup_key and not dry:
        looked = lookups(list(dict.fromkeys(r.get("printing_key") for r, _h in pending if r.get("printing_key"))),
                         ledger, lookup_key, here, log, lookup_call)
        if looked:
            rows, pending = run()
    rows = [dict(r, engine_version=f"v{r['engine']}") for r in rows]
    for r in rows:
        log(f"  {r['horizon_days']:>2}d  {r['outcome']:<22} n={r['n_sales']} median A${r['median_aud']} "
            f"vs cost {r['change_vs_cost_pct']}% net A${r['net_outcome_aud']}")
    if rows and not dry:
        post(rows)
    if not dry:
        ledger.save()
    log(f"pick follow-ups: {len(rows)} written, {len(pending)} waiting for sales, {looked} lookup(s), {len(recs)} recommendation(s) on record")
    return {"written": len(rows), "pending": len(pending), "looked": looked, "rows": rows}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--assess", action="store_true")
    ap.add_argument("--dry", action="store_true")
    ap.add_argument("--rules", action="store_true")
    a = ap.parse_args()
    if a.rules:
        print(json.dumps(config(), indent=1))
        return 0
    if a.assess:
        if not os.environ.get("SUPABASE_URL") or not os.environ.get("SUPABASE_SERVICE_KEY"):
            print("::notice::No SUPABASE_URL / SUPABASE_SERVICE_KEY, so follow-ups aren't measured.")
            return 0
        try:
            assess(dry=a.dry, lookup_key=(os.environ.get("COMPSAPI_KEY") or "").strip() or None)
        except RuntimeError as e:
            print(f"::notice::pick follow-ups skipped (run market-app/supabase/2026-12-20b-owner-intelligence.sql first): {str(e)[:200]}")
        return 0
    ap.print_help()
    return 0


if __name__ == "__main__":
    sys.exit(main())

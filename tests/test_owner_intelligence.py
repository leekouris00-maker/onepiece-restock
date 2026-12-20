"""Upgrade 6B: the permanent record's extra fields, follow-ups at 24 hours and 60 days, the run populations, the
printing conflict monitor and its hold, and the algorithm versions. Fixtures only: no network, no database."""
import datetime as dt
import json
import os
import shutil
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
import algo_versions as av          # noqa: E402
import deal_funnel as dfn           # noqa: E402
import ebay_value as ev             # noqa: E402
import market_intel as mi           # noqa: E402
import market_value as mv           # noqa: E402
import pick_tracker as pt           # noqa: E402
import printing_conflicts as pc     # noqa: E402

D = dt.date(2026, 12, 20)
CAT = {"meta": {"fx": 1.5}, "sets": [{"id": "S1", "code": "OP01", "name": "Romance Dawn"}, {"id": "S2", "code": "P", "name": "Promotion Cards"}],
       "cards": [["1", "S1", "OP01-001", "Roronoa Zoro", "L", "card", 10.0, 9.0, []],
                 ["2", "S1", "OP01-001", "Roronoa Zoro (Alternate Art)", "L", "card", 60.0, 50.0, []],
                 ["3", "S2", "OP01-001", "Roronoa Zoro (Tournament Winner)", "L", "card", 90.0, 80.0, []],
                 ["4", "S1", "OP01-002", "Trafalgar Law", "L", "card", 5.0, 4.0, []],
                 ["9", "S1", "", "DON!! Card (Gold)", "DON!!", "don", 30.0, 20.0, []]]}
JP = {"sets": [{"id": "J1", "code": "OP01", "name": "ROMANCE DAWN"}],
      "cards": [["OP01-001", "J1", "OP01-001", "Roronoa Zoro", "L", "ゾロ", "", 0, ""],
                ["OP01-001_p1", "J1", "OP01-001", "Roronoa Zoro", "L", "ゾロ", "", 0, "Parallel"],
                ["OP01-001_p2", "J1", "OP01-001", "Roronoa Zoro", "L", "ゾロ", "", 0, "Parallel 2"]]}


def sale(i, price, days_ago, grade="Raw", ph=False, offer=False):
    return mv.norm_sale({"url": f"https://www.ebay.com/itm/{100000000000 + i}", "price": price, "offer": offer, "grade": grade,
                         "sold": (D - dt.timedelta(days=days_ago)).isoformat(), **({"ph": 1} if ph else {})})


def rec(days_ago=100, total=80.0, worth=100.0, key="t:1"):
    return {"id": "r1", "rec_key": "k", "listing_id": "v1|100000000999|0", "url": "https://www.ebay.com.au/itm/100000000999",
            "printing_key": key, "published_at": (D - dt.timedelta(days=days_ago)).isoformat() + "T03:00:00+00:00", "total": total, "worth": worth}


def after(prices, pub=100, start=1):
    return [sale(300 + start * 10 + i, p, pub - start - i) for i, p in enumerate(prices)]


def comp(i, price, title="One Piece card", grade="Raw"):
    return {"title": title, "url": f"https://www.ebay.com/itm/{100000000000 + i}?nordt=true", "price": price, "sold": "2026-12-10", "offer": False, "grade": grade}


def pick(**kw):
    return dict({"id": "v1|100000000999|0", "picked": 1797600000, "title": "Zoro OP01-001", "url": "https://www.ebay.com.au/itm/100000000999",
                 "num": "OP01-001", "lang": "en", "lang_by": "ebay", "price": 70, "post": 5, "gst": 5, "total": 80, "worth": 100, "pct": 20,
                 "sold_n": 6, "tier": 1, "score": 30, "card": "t:1", "photo": "match"}, **kw)


class Record(unittest.TestCase):
    def setUp(self):
        self.d = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.d, True)

    def test_snapshot_carries_the_card_set_method_approval_and_versions(self):
        s = pt.snapshot_of(pick(evidence_version=2), "top", 0, "t:1", None, 1.5, "L", pt.card_of("t:1", CAT, JP), True, av.stamp())
        self.assertEqual((s["card_name"], s["set_code"], s["approval"]), ("Roronoa Zoro", "OP01", "owner_approved"))
        self.assertIn("evidence check v2", s["match_method"])
        self.assertIn("language stated on the listing", s["match_method"])
        self.assertEqual(set(s["algo_versions"]), set(av.COMPONENTS))
        solid = pt.snapshot_of(pick(tier=3, lang_by="guess", photo=None), "solid", 0, "j:OP01-001_p1", None, 1.5, "L", pt.card_of("j:OP01-001_p1", CAT, JP))
        self.assertEqual((solid["approval"], solid["set_code"], solid["card_name"]), ("not_required", "OP01", "Roronoa Zoro"))
        self.assertIn("guessed", solid["match_method"])
        self.assertEqual(pt.approval_of("top", False), "approval_not_set_up")

    def test_a_repeated_or_retried_run_records_nothing_new(self):
        sent = []
        done = pt.record([pick()], "top", 1797600500, [], None, CAT, JP, self.d, sent.append, lambda *_: None, approval=True)
        self.assertEqual((len(sent), sent[0][0]["approval"], sent[0][0]["card_name"]), (1, "owner_approved", "Roronoa Zoro"))
        self.assertEqual(pt.record([pick()], "top", 1797609999, done, None, CAT, JP, self.d, sent.append, lambda *_: None), [])
        self.assertEqual(len(sent), 1)
        # a price change on the same live listing is the same recommendation: nothing new, and nothing rewritten
        self.assertEqual(pt.record([pick(price=60, total=70)], "top", 1797619999, done, None, CAT, JP, self.d, sent.append, lambda *_: None), [])
        self.assertEqual(sent[0][0]["total"], 80)

    def test_a_failed_database_write_is_reported_as_not_recorded_so_the_next_run_tries_again(self):
        def boom(_rows):
            raise RuntimeError("POST pick_records: 503")
        lines = []
        self.assertEqual(pt.record([pick()], "top", 0, [], None, CAT, JP, self.d, boom, lines.append), [])
        self.assertTrue(any("not saved" in x for x in lines))
        sent = []
        self.assertEqual(len(pt.record([pick()], "top", 0, [], None, CAT, JP, self.d, sent.append, lambda *_: None)), 1)

    def test_a_card_with_an_open_conflict_is_stamped_on_the_record(self):
        with open(os.path.join(self.d, pc.OUT), "w") as f:
            json.dump({"affected": {"t:1": ["comps:alt_art:t:1+t:2"]}}, f)
        sent = []
        pt.record([pick()], "solid", 0, [], None, CAT, JP, self.d, sent.append, lambda *_: None)
        self.assertEqual(sent[0][0]["conflict_keys"], ["comps:alt_art:t:1+t:2"])


class FollowUps(unittest.TestCase):
    cfg = pt.config(os.path.join(HERE, "market_config.json"))

    def test_six_checkpoints(self):
        self.assertEqual(self.cfg["followup"]["horizons_days"], [1, 7, 14, 30, 60, 90])

    def test_each_period_only_sees_its_own_window(self):
        sales = after([40, 40, 40], start=1) + after([70, 70, 70], start=40) + after([90, 90, 90], start=70)
        got = {h: pt.follow_up(rec(), h, sales, 0, 1.5, self.cfg, D) for h in (7, 30, 60, 90)}
        self.assertEqual([got[h]["n_sales"] for h in (7, 30, 60, 90)], [3, 3, 6, 9])
        self.assertEqual([got[h]["median_aud"] for h in (7, 60, 90)], [60.0, 82.5, 105.0])
        self.assertEqual([got[h]["outcome"] for h in (7, 60, 90)], ["below_cost", "break_even", "supported_value"])

    def test_nothing_from_after_the_checkpoint_or_before_publication_leaks_in(self):
        future = after([500, 500, 500], start=8)                           # days +8..+10: after the 7-day checkpoint
        before = [sale(900 + i, 500, 101 + i) for i in range(4)] + [sale(950, 500, 100)]    # before, and on the day
        f = pt.follow_up(rec(), 7, after([40, 41, 42]) + future + before, 0, 1.5, self.cfg, D)
        self.assertEqual((f["n_sales"], f["median_aud"]), (3, 61.5))
        early = pt.follow_up(rec(days_ago=5), 7, after([40, 41, 42], pub=5), 0, 1.5, self.cfg, D)
        self.assertIsNone(early)                                           # 7 days aren't up: no row, however many sales

    def test_24_hours_is_the_day_after_publication(self):
        f = pt.follow_up(rec(), 1, after([60, 60, 60, 60], start=1), 0, 1.5, self.cfg, D)       # one sale on day +1, the rest later
        self.assertEqual((f["outcome"], f["n_sales"], f["median_aud"]), ("insufficient_evidence", 1, None))
        same = [sale(700 + i, 60, 99) for i in range(3)]
        g = pt.follow_up(rec(), 1, same, 0, 1.5, self.cfg, D)
        self.assertEqual((g["outcome"], g["n_sales"]), ("supported_value", 3))

    def test_missing_later_sales_wait_then_close_as_unresolved_never_as_a_result(self):
        self.assertEqual(pt.follow_up(rec(days_ago=20), 7, after([60, 60], pub=20), 0, 1.5, self.cfg, D), "pending")
        f = pt.follow_up(rec(), 7, after([60, 60]), 0, 1.5, self.cfg, D)
        self.assertEqual(f["outcome"], "insufficient_evidence")
        for k in ("median_aud", "net_outcome_aud", "proceeds_aud", "p25_aud", "valuation_error_pct", "discount_supported"):
            self.assertIsNone(f[k], k)
        self.assertIn("2 later confirmed sales", f["note"])

    def test_the_same_transaction_twice_counts_once_and_other_grades_and_offers_do_not_count(self):
        twice = after([60, 61, 62]) + after([60, 61, 62])
        self.assertEqual(pt.follow_up(rec(), 7, twice, 0, 1.5, self.cfg, D)["n_sales"], 3)
        mixed = after([60, 61]) + [sale(801, 400, 96, grade="PSA 10"), sale(802, 10, 96, offer=True)]
        self.assertEqual(pt.follow_up(rec(), 7, mixed, 0, 1.5, self.cfg, D)["outcome"], "insufficient_evidence")

    def test_market_value_and_after_fee_resale_are_kept_apart_and_use_the_configured_fees(self):
        f = pt.follow_up(rec(total=80), 7, after([60, 70, 80]), 0, 1.5, self.cfg, D)                 # median A$105
        c = self.cfg
        proceeds = round(105 - (105 * c["fee_pct"] / 100 + c["fee_fixed"]) - c["postage_out"] - c["packaging"] - c["other"], 2)
        self.assertEqual((f["median_aud"], f["change_vs_cost_pct"], f["proceeds_aud"], f["net_outcome_aud"]), (105.0, 31.2, proceeds, round(proceeds - 80, 2)))
        self.assertEqual((f["p25_aud"], f["p75_aud"]), (97.5, 112.5))
        self.assertEqual(f["outcome"], "supported_value")                  # the market value held up...
        self.assertLess(f["net_outcome_aud"], f["median_aud"] - 80)        # ...and the resale figure is lower, after costs
        free = dict(c, fee_pct=0, fee_fixed=0)                             # a different fee assumption changes only the resale side
        g = pt.follow_up(rec(total=80), 7, after([60, 70, 80]), 0, 1.5, free, D)
        self.assertEqual((g["median_aud"], g["outcome"]), (f["median_aud"], f["outcome"]))
        self.assertGreater(g["net_outcome_aud"], f["net_outcome_aud"])
        self.assertEqual(f["assumptions"]["fee_pct"], c["fee_pct"])        # the assumptions used are saved with the row

    def test_assess_is_safe_to_run_again_and_again(self):
        d = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, d, True)
        shutil.copy(os.path.join(HERE, "market_config.json"), d)
        with open(os.path.join(d, "market_catalog.json"), "w") as f:
            json.dump(CAT, f)
        led = mi.Ledger(d, today=D)
        led.add("t:1", [{"url": f"https://www.ebay.com/itm/{s['id']}", "price": s["price"], "sold": s["day"].isoformat()} for s in after([60, 61, 62, 63])])
        led.save()
        have, posted = [], []
        get = lambda path: [rec()] if path.startswith("pick_records") else have       # noqa: E731
        out = pt.assess(D, d, get, posted.append, log=lambda *_: None)
        self.assertEqual(sorted(r["horizon_days"] for r in out["rows"]), [1, 7, 14, 30, 60, 90])
        self.assertTrue(all(r["engine_version"] == f"v{mv.ENGINE_VERSION}" for r in out["rows"]))
        have += [{"record_id": "r1", "horizon_days": r["horizon_days"]} for r in out["rows"]]
        self.assertEqual(pt.assess(D, d, get, posted.append, log=lambda *_: None)["written"], 0)
        self.assertEqual(len(posted), 1)


class Populations(unittest.TestCase):
    def funnel(self):
        f = dfn.Funnel()
        for iid in ("a", "b", "a", "c", "b", "d"):
            f.new({"itemId": iid, "title": iid})
        f.reject({"itemId": "a"}, ["seller"], "feedback under 99%")
        f.reject({"itemId": "b"}, ["stale", "seller"])
        f.reject({"itemId": "c"}, ["stale"])
        return f

    def test_results_duplicates_unique_new_and_seen_before_are_separate_numbers(self):
        f = self.funnel()
        out = {"items": [{"id": "d", "found": 200.0}, {"id": "old1", "found": 50.0}, {"id": "old2", "found": 60.0}]}
        p = dfn.populations(f, out, 100.0, new_ids=["c", "d", "not-from-this-run"])
        self.assertEqual((p["results"], p["duplicates"], p["unique"], p["new"], p["seen_before"]), (6, 2, 4, 2, 2))
        self.assertEqual((p["feed"], p["feed_new"], p["feed_retained"]), (3, 1, 2))
        self.assertEqual(p["first_new"], {"stale": 1})                     # only c is new and was stopped; d was kept
        self.assertEqual(p["unique"], p["new"] + p["seen_before"])
        self.assertEqual(p["results"], p["unique"] + p["duplicates"])

    def test_without_the_database_new_is_unknown_not_zero(self):
        p = dfn.populations(self.funnel(), {"items": []}, 100.0)
        self.assertEqual((p["new"], p["seen_before"], p["first_new"]), (None, None, None))

    def test_a_run_row_is_saved_once_and_a_database_failure_never_stops_the_job(self):
        f, calls = self.funnel(), []

        def sb(method, path, body=None, prefer=None):
            calls.append((method, path, prefer))
            if path == "rpc/funnel_seen":
                self.assertEqual(body["p_ids"], ["a", "b", "c", "d"])
                return {"new": ["d"]}
            return None
        row = dfn.save_run(f, {"items": []}, {"accepted": {"solid": 2}, "first": {"stale": 9}}, 1797600000, usage={"ebay_calls": 12}, versions={"top_pick": "v2"}, took=41.26, sb=sb)
        self.assertEqual((row["populations"]["new"], row["accepted"], row["usage"], row["seconds"], row["job"]), (1, {"solid": 2}, {"ebay_calls": 12}, 41.3, "ebay-value"))
        self.assertEqual(calls[-1], ("POST", "pipeline_runs?on_conflict=job,run_at", "resolution=ignore-duplicates,return=minimal"))
        self.assertEqual(row["first_stop"], {"seller": 1, "stale": 2})

        def down(*_a, **_k):
            raise RuntimeError("503")
        self.assertIsNone(dfn.save_run(f, {"items": []}, {}, 1797600000, sb=down, log=lambda *_: None))

        def half(method, path, body=None, prefer=None):                    # the table exists, the function doesn't (yet)
            if path.startswith("rpc/"):
                raise RuntimeError("404")
            return None
        self.assertIsNone(dfn.save_run(f, {"items": []}, {}, 1797600000, sb=half, log=lambda *_: None)["populations"]["new"])

    def test_new_reason_codes(self):
        self.assertEqual(dfn.reason_of("recent sales too spread out (mixed versions)"), "dispersion")
        self.assertEqual(dfn.reason_of("Japanese prices too spread out"), "dispersion")
        self.assertEqual(dfn.reason_of("too few Japanese copies to compare"), "no_sales")
        self.assertEqual(ev.junk_parts("One Piece OP01-001 Luffy custom proxy orica"), ["proxy"])
        self.assertEqual(ev.junk_parts("One Piece OP01-001 Luffy acrylic display"), ["not_card"])
        for t in ("One Piece OP01-001 Luffy custom proxy", "One Piece OP01-001 Luffy", "OP01-001 metal card", "OP01-001 sleeve"):
            self.assertEqual(bool(ev.junk_parts(t)), ev.junk(t), t)       # counting never disagrees with the decision
        for code in ("proxy", "dispersion", "photo_unsure", "owner_rejected"):
            self.assertIn(code, dfn.REASONS)
        self.assertIn("pending", dfn.ACCEPTED)

    def test_owner_rejected_and_waiting_listings_are_counted_as_such(self):
        out = {"items": [{"id": "x1", "title": "t", "gone": False, "lang": "en"}, {"id": "x2", "title": "t", "gone": True}], "pick": None}
        v = dfn.feed_view(out, CAT, {}, {}, 1797600000, {"rejected": {"x1"}})
        self.assertEqual((v["first"], v["stages"]["feed"]), ({"owner_rejected": 1, "gone": 1}, 2))


class Budget(unittest.TestCase):
    def test_no_sold_search_is_made_once_the_days_allowance_is_used(self):
        day = "2026-12-20"
        now = dt.datetime(2026, 12, 20, 3, tzinfo=dt.timezone.utc).timestamp()
        made = []
        import top_pick as tp
        need, need_solid = tp.needs_check, tp.needs_check_solid
        tp.needs_check = lambda *a, **k: [{"id": "v1|1|0", "num": "OP01-001", "lang": "en", "title": "Zoro OP01-001"}]
        tp.needs_check_solid = lambda *a, **k: []
        try:
            got, calls = ev.sold_checks("key", {"items": []}, CAT, {}, {"used": [day, ev.CHECKS_PER_DAY]}, now, log=lambda *_: None,
                                        call=lambda *a, **k: made.append(a) or {"ok": True, "items": []})
        finally:
            tp.needs_check, tp.needs_check_solid = need, need_solid
        self.assertEqual((calls, made, got["used"]), (0, [], [day, ev.CHECKS_PER_DAY]))


class Conflicts(unittest.TestCase):
    def setUp(self):
        self.d = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.d, True)

    def ledger(self, by_key):
        led = mi.Ledger(self.d, CAT, JP, today=D)
        for k, sales in by_key.items():
            led.add(k, [{"url": f"https://www.ebay.com/itm/{s['id']}", "price": s["price"], "sold": s["day"].isoformat(), **({"ph": 1} if s.get("ph") else {})} for s in sales])
        return led

    def test_kinds(self):
        info = pc.card_info(CAT, JP)
        self.assertEqual(pc.kind_of(["t:1", "j:OP01-001"], info), "language")
        self.assertEqual(pc.kind_of(["t:9", "t:1"], info), "don")
        self.assertEqual(pc.kind_of(["j:OP01-001_p1", "j:OP01-001_p2"], info), "jp_parallel")
        self.assertEqual(pc.kind_of(["t:1", "t:3"], info), "promo_regular")
        self.assertEqual(pc.kind_of(["t:1", "t:2"], info), "alt_art")
        self.assertEqual(pc.kind_of(["t:1", "t:4"], info), "different_card")

    def test_one_sale_under_regular_and_alt_art_is_found_held_and_sized(self):
        shared = sale(50, 300, 5)
        led = self.ledger({"t:1": [sale(i, 10, 3 + i) for i in range(4)] + [shared], "t:2": [sale(20 + i, 60, 3 + i) for i in range(4)] + [shared]})
        rows = pc.audit(self.d, D, CAT, JP, {"items": {}}, led)
        self.assertEqual(len(rows), 1)
        r = rows[0]
        self.assertEqual((r["pipeline"], r["kind"], r["printing_keys"], r["sale_ids"], r["sale_count"], r["quarantined"]),
                         ("ledger", "alt_art", ["t:1", "t:2"], [shared["id"]], 1, True))
        self.assertEqual((r["impact"]["t:1"]["n_with"], r["impact"]["t:1"]["n_without"]), (5, 4))
        self.assertEqual([c["name"] for c in r["cards"]], ["Roronoa Zoro", "Roronoa Zoro (Alternate Art)"])
        self.assertEqual(r["cards"][0]["set"], "OP01 Romance Dawn")
        self.assertEqual(pc.affected(rows), {})                            # the engine already holds it out: nothing more to hold
        self.assertEqual(len(led.rows("t:1")), 5)                          # and the evidence is still in the record

    def test_a_photo_match_keeps_the_sale_with_its_printing_and_the_conflict_is_still_shown(self):
        s_ph = sale(50, 60, 5, ph=True)
        plain = dict(s_ph, ph=False)
        led = self.ledger({"t:1": [sale(i, 10, 3 + i) for i in range(4)] + [plain], "t:2": [sale(20 + i, 60, 3 + i) for i in range(4)] + [s_ph]})
        r = pc.audit(self.d, D, CAT, JP, {"items": {}}, led)[0]
        self.assertEqual((r["impact"]["t:2"]["n_without"], r["impact"]["t:1"]["n_without"]), (5, 4))

    def test_card_page_prices_sharing_a_sale_and_a_slab_in_a_raw_price(self):
        comps = {"items": {
            "t:1": {"q": "one piece OP01-001 Zoro", "sales": [comp(1, 10), comp(2, 11), comp(77, 65)]},
            "t:2": {"q": "one piece OP01-001 Zoro alt", "sales": [comp(3, 60), comp(77, 65)]},
            "t:4": {"q": "one piece OP01-002 Law", "sales": [comp(5, 5), comp(6, 80, "Law OP01-002 PSA 10 GEM"), comp(7, 6, grade="PSA 9")]},
            "t:4|PSA 10": {"q": "one piece OP01-002 Law psa 10", "sales": [comp(6, 80, "Law OP01-002 PSA 10 GEM", "PSA 10")]},
            "u:custom1": {"q": "one piece my custom card", "sales": [comp(1, 10)]}}}
        rows = pc.audit(self.d, D, CAT, JP, comps, self.ledger({}))
        by = {r["conflict_key"]: r for r in rows}
        self.assertEqual(set(by), {"comps:alt_art:t:1+t:2", "comps:graded_in_raw:t:4", "comps:different_card:t:1+u:custom1"})
        g = by["comps:graded_in_raw:t:4"]
        self.assertEqual((g["sale_count"], g["impact"]["t:4"]["with"], g["impact"]["t:4"]["without"], g["quarantined"]), (2, 6, 5, False))
        self.assertEqual(by["comps:alt_art:t:1+t:2"]["impact"]["t:1"]["pct"], 4.8)
        self.assertEqual(by["comps:different_card:t:1+u:custom1"]["cards"][1]["name"], "my custom card")
        hold = pc.affected(rows)
        self.assertEqual(sorted(hold), ["t:1", "t:2", "t:4", "u:custom1"])
        self.assertNotIn("t:2", pc.affected(rows, resolved=["comps:alt_art:t:1+t:2"]))     # settled by the owner: released
        self.assertEqual(comps["items"]["t:1"]["sales"][2]["price"], 65)   # the audit changes no price and deletes nothing

    def test_no_conflicts_in_clean_data_and_nothing_is_invented(self):
        comps = {"items": {"t:1": {"q": "x", "sales": [comp(1, 10)]}, "t:2": {"q": "y", "sales": [comp(2, 60)]}}}
        self.assertEqual(pc.audit(self.d, D, CAT, JP, comps, self.ledger({"t:1": [sale(1, 10, 3)], "t:2": [sale(2, 60, 3)]})), [])

    def test_saving_never_sends_the_owners_columns_and_survives_a_database_failure(self):
        comps = {"items": {"t:1": {"q": "x", "sales": [comp(77, 65)]}, "t:2": {"q": "y", "sales": [comp(77, 65)]}}}
        rows = pc.audit(self.d, D, CAT, JP, comps, self.ledger({}))
        sent = []

        def sb(method, path, body=None, prefer=None):
            sent.append((method, path, body, prefer))
            return [{"conflict_key": rows[0]["conflict_key"]}] if method == "GET" else None
        settled = pc.save(rows, sb=sb)
        self.assertEqual(settled, [rows[0]["conflict_key"]])
        posted = sent[0][2][0]
        for owner_col in ("status", "note", "resolved_by", "resolved_at", "first_seen"):
            self.assertNotIn(owner_col, posted)
        self.assertIn("merge-duplicates", sent[0][3])
        self.assertIsNone(pc.save(rows, sb=lambda *a, **k: 1 / 0, log=lambda *_: None))
        doc = pc.save_local(rows, self.d, resolved=settled)
        self.assertEqual((doc["n"], doc["affected"], pc.held_keys(self.d)), (1, {}, {}))
        self.assertEqual(sorted(pc.save_local(rows, self.d)["affected"]), ["t:1", "t:2"])

    def test_same_audit_twice_gives_the_same_keys_and_signature(self):
        comps = {"items": {"t:1": {"q": "x", "sales": [comp(77, 65), comp(78, 66)]}, "t:2": {"q": "y", "sales": [comp(78, 66), comp(77, 65)]}}}
        a = pc.audit(self.d, D, CAT, JP, comps, self.ledger({}))
        b = pc.audit(self.d, D, CAT, JP, comps, self.ledger({}))
        self.assertEqual([(r["conflict_key"], r["sale_sig"]) for r in a], [(r["conflict_key"], r["sale_sig"]) for r in b])
        comps["items"]["t:2"]["sales"].append(comp(79, 70)); comps["items"]["t:1"]["sales"].append(comp(79, 70))
        self.assertNotEqual(pc.audit(self.d, D, CAT, JP, comps, self.ledger({}))[0]["sale_sig"], a[0]["sale_sig"])

    def test_the_real_saved_data_audits_without_error(self):
        rows = pc.audit(HERE)
        for r in rows:
            self.assertGreaterEqual(len(r["printing_keys"]), 1)
            self.assertIn(r["kind"], pc.RESOLUTION)
            self.assertLessEqual(len(r["sale_ids"]), pc.MAX_IDS)


class Hold(unittest.TestCase):
    def test_a_recommendation_on_a_conflicted_card_is_held_back_and_nothing_else_is_touched(self):
        held = {"t:1": ["comps:alt_art:t:1+t:2"]}
        out = {"pick": pick(card="t:1"), "solid": [pick(id="s1", card="t:1"), pick(id="s2", card="t:4")], "board": [pick(id="s1", card="t:1"), pick(id="b2", card="t:4")],
               "items": [pick(id="s1", card="t:1")]}
        lines = []
        back = ev.conflict_hold(out, held, None, lines.append)
        self.assertIsNone(out["pick"])
        self.assertEqual(([p["id"] for p in out["solid"]], [p["id"] for p in out["board"]]), (["s2"], ["b2"]))
        self.assertEqual(len(out["items"]), 1)                             # the listing itself stays in the feed
        self.assertEqual(len(back), 3)
        self.assertEqual(len(lines), 2)                                    # one line per listing held

    def test_a_top_pick_that_passed_the_evidence_check_is_not_held(self):
        out = {"pick": pick(card="t:1", evidence_version=2, printing_key="t:1"), "solid": [], "board": []}
        self.assertEqual(ev.conflict_hold(out, {"t:1": ["x"]}, None, lambda *_: None), [])
        self.assertIsNotNone(out["pick"])

    def test_no_conflicts_means_no_change(self):
        out = {"pick": pick(), "solid": [pick(id="s1")], "board": []}
        before = json.dumps(out, sort_keys=True)
        self.assertEqual(ev.conflict_hold(out, {}, None), [])
        self.assertEqual(json.dumps(out, sort_keys=True), before)
        self.assertEqual(ev.conflict_hold(out, {"t:404": ["x"]}, None, lambda *_: None), [])
        self.assertEqual(json.dumps(out, sort_keys=True), before)


class Versions(unittest.TestCase):
    def test_every_part_in_the_brief_has_a_version_and_a_note(self):
        cur = av.current(HERE)
        self.assertEqual(set(cur), {"printing_matcher", "image_matcher", "valuation_engine", "deal_checker", "top_pick", "solid_value", "alerts"})
        self.assertEqual(set(av.NOTES), set(cur))
        self.assertEqual(cur["valuation_engine"], mv.ENGINE_VERSION)
        for k, n in cur.items():
            self.assertTrue(av.NOTES[k].startswith(f"{n}:"), k)           # the note in force describes the version in force

    def test_the_top_pick_version_is_the_one_stamped_on_picks(self):
        with open(os.path.join(HERE, "pick_evidence.py"), encoding="utf-8") as f:
            src = f.read()
        self.assertIn(f"evidence_version={av.TOP_PICK_EVIDENCE}", src)

    def test_sync_adds_a_version_once_and_never_fails_the_job(self):
        sent = []
        self.assertTrue(av.sync(sb=lambda m, p, b=None, prefer=None: sent.append((p, b, prefer)), here=HERE))
        self.assertEqual(sent[0][0], "algorithm_versions?on_conflict=component,version")
        self.assertIn("ignore-duplicates", sent[0][2])
        self.assertEqual(len(sent[0][1]), 7)
        self.assertFalse(av.sync(sb=lambda *a, **k: 1 / 0, log=lambda *_: None))


if __name__ == "__main__":
    unittest.main()

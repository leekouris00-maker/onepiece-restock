"""Upgrade 6: the valuation engine, the sales ledger, the Top Pick tracker and the rejection funnel.
No network, no database: every outside call is a stand-in."""
import datetime as dt
import json
import os
import shutil
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
import market_value as mv   # noqa: E402
import market_intel as mi   # noqa: E402
import pick_tracker as pt   # noqa: E402
import deal_funnel as dfn   # noqa: E402

D = dt.date(2026, 12, 20)


def dump(obj, path):
    with open(path, "w", encoding="utf-8") as f:
        json.dump(obj, f)


def read(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def sale(i, price, days_ago, offer=False, grade="Raw", ph=False, day=True):
    return mv.norm_sale({"url": f"https://www.ebay.com/itm/{100000000000 + i}?nordt=true", "price": price,
                         "sold": (D - dt.timedelta(days=days_ago)).isoformat() if day else "", "offer": offer, "grade": grade,
                         **({"ph": 1} if ph else {})})


def steady(n=8, price=100.0, step=3, **kw):
    return [sale(i, price + (i % 3) - 1, i * step, **kw) for i in range(n)]


class Value(unittest.TestCase):
    def test_no_sales_is_insufficient_not_a_number(self):
        v = mv.valuation([], D)
        self.assertFalse(v["ok"])
        self.assertIsNone(v["value"])
        self.assertEqual(mv.confidence(v)["band"], "insufficient")
        self.assertIsNone(mv.scenarios(v))

    def test_two_sales_is_not_a_valuation(self):
        v = mv.valuation([sale(1, 50, 2), sale(2, 55, 5)], D)
        self.assertFalse(v["ok"])
        self.assertLessEqual(mv.confidence(v)["score"], 39)

    def test_median_range_and_counts(self):
        v = mv.valuation([sale(i, p, i) for i, p in enumerate([10, 12, 14, 16, 100])], D)
        self.assertEqual(v["value"]["median"], 14)
        self.assertEqual((v["value"]["low"], v["value"]["high"]), (12, 16))
        self.assertEqual(v["value"]["iqr"], 4)
        self.assertEqual(v["value"]["n"], 5)                      # the 100 is still in the sample
        self.assertEqual(v["age"], 0)

    def test_extreme_outlier_is_flagged_not_dropped_and_barely_moves_the_value(self):
        base = [sale(i, 20 + i % 2, i * 2) for i in range(9)]
        a = mv.valuation(base, D)
        b = mv.valuation(base + [sale(99, 900, 1)], D)
        self.assertEqual(b["value"]["n"], 10)
        self.assertLess(abs(b["value"]["median"] - a["value"]["median"]), 1.01)
        self.assertIn("outlier_high", [w[0] for w in mv.warnings(b)])

    def test_one_recent_expensive_sale_never_sets_the_value(self):
        # 20 Dec 2026, ST10-006: US$825 / 950 sold weeks ago, then one at 1,825. The value was shown as 1,825.
        v = mv.valuation([sale(1, 1825, 25), sale(2, 825, 70), sale(3, 950, 89)], D)
        self.assertEqual(v["value"]["estimate"], 950)             # three sales: the plain median
        many = [sale(1, 300, 0)] + [sale(10 + i, 100 + i, 60 + i * 5) for i in range(5)]
        v = mv.valuation(many, D)
        self.assertLess(v["value"]["estimate"], 110)              # six sales, the newest three times the rest: unmoved
        self.assertLessEqual(v["value"]["estimate"], v["value"]["q3"])
        self.assertGreaterEqual(v["value"]["estimate"], v["value"]["q1"])

    def test_several_recent_sales_agreeing_do_move_the_value(self):
        rows = [sale(i, 150 + i, i) for i in range(4)] + [sale(10 + i, 100 + i, 60 + i * 5) for i in range(4)]
        v = mv.valuation(rows, D)
        self.assertGreater(v["value"]["estimate"], v["value"]["median"])
        self.assertLessEqual(v["value"]["estimate"], v["value"]["q3"])

    def test_single_sale_spike_is_not_a_trend(self):
        rows = [sale(i, 40, 10 + i * 5) for i in range(6)] + [sale(50, 90, 0)]
        v = mv.valuation(rows, D)
        m = mv.momentum(v)
        self.assertNotEqual(m["code"], "rising")
        self.assertIn("spike", [w[0] for w in mv.warnings(v, m)])

    def test_momentum_needs_like_for_like_windows(self):
        rows = [sale(i, 100, 31 + i * 5) for i in range(4)] + [sale(10 + i, 125, i * 5) for i in range(4)]
        m = mv.momentum(mv.valuation(rows, D))
        self.assertEqual(m["code"], "rising")
        self.assertEqual(m["change"]["30"]["pct"], 25.0)
        self.assertIsNone(m["change"]["90"])                      # no sales 90-180 days back: stays missing
        self.assertIsNone(m["change"]["7"])
        self.assertEqual(mv.momentum(mv.valuation(rows[:5], D))["code"], "none")

    def test_future_sales_never_enter_a_past_valuation(self):
        rows = [sale(i, 30, 20 + i) for i in range(5)] + [sale(90 + i, 300, i) for i in range(5)]
        past = mv.valuation(rows, D - dt.timedelta(days=15))
        self.assertEqual(past["value"]["median"], 30)
        self.assertEqual(past["counts"]["future"], 5)
        self.assertEqual(past["value"]["max"], 30)

    def test_missing_dates_stay_out_of_dated_windows(self):
        v = mv.valuation(steady(4) + [sale(70, 500, 0, day=False), sale(71, 500, 0, day=False)], D)
        self.assertEqual(v["value"]["n"], 4)
        self.assertEqual(v["counts"]["undated"], 2)
        self.assertLess(v["value"]["max"], 200)

    def test_duplicates_count_once(self):
        rows = steady(5)
        v = mv.valuation(rows + [dict(rows[0]), dict(rows[1], src="other-provider")], D)
        self.assertEqual(v["value"]["n"], 5)
        self.assertEqual(v["counts"]["dupes"], 2)

    def test_raw_and_graded_never_mix_and_neither_do_grades(self):
        rows = steady(5, 50) + steady(5, 400, grade="PSA 10")[:5]
        for i, r in enumerate(rows[5:]):
            r["id"] = f"9{i}"
        rows += [dict(sale(200 + i, 250, i, grade="PSA 9")) for i in range(4)]
        raw, ten = mv.valuation(rows, D, "Raw"), mv.valuation(rows, D, "PSA 10")
        self.assertLess(raw["value"]["max"], 60)
        self.assertGreater(ten["value"]["min"], 390)
        self.assertEqual(mv.valuation(rows, D, "psa 9.0")["value"]["median"], 250)
        self.assertEqual(mv.valuation(rows, D, "BGS 10")["ok"], False)
        self.assertEqual(mv.norm_grade("Beckett 9.5"), "BGS 9.5")

    def test_accepted_offers_are_activity_not_price(self):
        rows = steady(4, 80) + [sale(60 + i, 10, i, offer=True) for i in range(6)]
        v = mv.valuation(rows, D)
        self.assertEqual(v["value"]["n"], 4)
        self.assertGreater(v["value"]["min"], 70)
        self.assertEqual(v["counts"]["offers"], 6)
        self.assertEqual(mv.liquidity(v, lookup_age=1)["n90"], 10)

    def test_alt_art_sale_filed_under_two_printings_goes_to_the_photo_match_only(self):
        shared = sale(1, 300, 2)
        keep, amb = mv.resolve_shared({"j:OP13-118_p1": [dict(shared, ph=True)], "j:OP13-118_p2": [dict(shared)],
                                       "j:OP13-118": [dict(shared)]})
        self.assertEqual(len(keep["j:OP13-118_p1"]), 1)
        self.assertEqual((len(keep["j:OP13-118_p2"]), amb["j:OP13-118_p2"]), (0, 1))
        self.assertEqual((len(keep["j:OP13-118"]), amb["j:OP13-118"]), (0, 1))

    def test_shared_sale_with_no_photo_match_is_left_out_of_both(self):
        s = sale(1, 300, 2)
        for a, b in (("t:1", "t:2"),                       # regular / alternate art
                     ("t:1", "j:OP01-001"),                # English / Japanese
                     ("t:don-eb05", "t:don-prb01"),        # two different DON!! cards
                     ("t:promo-1", "t:1")):                # promo / regular
            keep, amb = mv.resolve_shared({a: [dict(s)], b: [dict(s)]})
            self.assertEqual((keep[a], keep[b], amb[a], amb[b]), ([], [], 1, 1), (a, b))
        keep, amb = mv.resolve_shared({"t:1": [dict(s, ph=True)], "t:2": [dict(s, ph=True)]})     # both "matched": still unknown
        self.assertEqual(amb, {"t:1": 1, "t:2": 1})

    def test_a_cards_own_slab_key_is_not_another_printing(self):
        s = sale(1, 300, 2, grade="PSA 10")
        keep, amb = mv.resolve_shared({"t:1": [dict(s)], "t:1|PSA 10": [dict(s)]})
        self.assertEqual(amb, {"t:1": 0, "t:1|PSA 10": 0})

    def test_uncertain_printing_caps_the_score_whatever_the_sample_looks_like(self):
        v = mv.valuation(steady(30, 100, 1, ph=True), D)
        self.assertGreaterEqual(mv.confidence(v, 3, 1)["score"], 90)
        mixed = mv.valuation(steady(30, 100, 1, ph=True), D, ambiguous=20)
        c = mv.confidence(mixed, 3, 1)
        self.assertLessEqual(c["score"], 39)
        self.assertEqual(c["cap"][0], "printing_uncertain")
        self.assertLessEqual(mv.confidence(mv.valuation(steady(30, 100, 1, ph=True), D, ambiguous=1), 3, 1)["score"], 59)
        self.assertLessEqual(mv.confidence(mv.valuation(steady(30, 100, 1), D), 3, 1)["score"], 74)      # several printings, no photo
        self.assertIn("printing", [w[0] for w in mv.warnings(mixed)])

    def test_confidence_explains_itself_and_is_not_called_a_probability(self):
        c = mv.confidence(mv.valuation(steady(6), D), 1, 2)
        self.assertEqual(sum(w[1] for w in c["why"]), c["score"])
        self.assertEqual([w[0] for w in c["why"]], ["sales", "recency", "consistency", "printing", "condition", "source"])
        self.assertFalse(c["calibrated"])
        self.assertEqual([mv.band(s)[1] for s in (95, 80, 65, 45, 10)], ["Very high", "High", "Moderate", "Limited", "Insufficient"])

    def test_liquidity_labels_and_incomplete_coverage(self):
        self.assertEqual(mv.liquidity(mv.valuation([], D))["code"], "none")                    # never searched: unknown, not "rare"
        self.assertEqual(mv.liquidity(mv.valuation([], D), lookup_age=3)["code"], "rare")      # searched, nothing sold
        self.assertEqual(mv.liquidity(mv.valuation([], D), lookup_age=200)["code"], "none")    # searched long ago
        busy = mv.liquidity(mv.valuation(steady(20, 50, 1), D), lookup_age=1)
        self.assertEqual((busy["code"], busy["n30"]), ("very_active", 20))
        part = mv.liquidity(mv.valuation(steady(5, 50, 2), D), reported_90=19, lookup_age=1)   # only the newest 5 of 19 held
        self.assertTrue(part["partial"] and part["at_least"])
        self.assertEqual((part["n90"], part["held90"]), (19, 5))
        self.assertIn("not a time-to-sell", part["basis"])
        self.assertEqual(mv.liquidity(mv.valuation(steady(6, 50, 6), D), lookup_age=1)["gap"], 6)

    def test_warnings_for_thin_and_inconsistent_data(self):
        few = [w[1] for w in mv.warnings(mv.valuation(steady(3), D))]
        self.assertIn("Only three verified sales support this valuation.", few)
        wild = mv.valuation([sale(i, p, i) for i, p in enumerate([10, 30, 90, 12, 85, 40])], D)
        self.assertIn("Recent prices are unusually inconsistent.", [w[1] for w in mv.warnings(wild)])
        self.assertEqual(mv.momentum(wild)["code"], "volatile")
        old = mv.valuation(steady(5, 50, 2), D + dt.timedelta(days=60))
        self.assertIn("stale", [w[0] for w in mv.warnings(old)])
        self.assertIn("ask_high", [w[0] for w in mv.warnings(mv.valuation(steady(6), D), None, 150)])
        for text in sum(([w[1] for w in mv.warnings(x)] for x in (wild, old)), []):
            self.assertNotRegex(text.lower(), r"manipulat|fraud|scam|shill")

    def test_scenarios_come_from_the_observed_sales(self):
        v = mv.valuation([sale(i, p, i) for i, p in enumerate([10, 12, 14, 16, 18])], D)
        self.assertEqual(mv.scenarios(v), {"conservative": 12, "typical": 14, "optimistic": 16, "basis": "quartiles", "n": 5})
        three = mv.scenarios(mv.valuation([sale(1, 10, 1), sale(2, 20, 2), sale(3, 40, 3)], D))
        self.assertEqual((three["conservative"], three["optimistic"], three["basis"]), (10, 40, "observed"))

    def test_backtest_only_looks_backwards(self):
        rows = [sale(i, 50, 120 - i * 4) for i in range(15)] + [sale(40 + i, 100, 55 - i * 4) for i in range(14)]
        out = mv.backtest(rows, horizon=30)
        self.assertTrue(out)
        first_jump = dt.date.fromisoformat(out[0]["asof"])
        for r in out:
            seen = [s for s in rows if s["day"] <= dt.date.fromisoformat(r["asof"])]
            self.assertEqual(r["median"], mv.valuation(seen, r["asof"])["value"]["median"])
        self.assertTrue(any(r["error"] < -20 for r in out))       # the value lagged the jump: reported, not hidden
        self.assertLess(first_jump, D)


class LedgerFiles(unittest.TestCase):
    def setUp(self):
        self.d = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.d, True)
        dump({"meta": {"fx": 1.5}, "cards": [["1", "S1", "OP01-001", "Luffy", "L", "card", 10.0, 9.0, []],
                                                 ["2", "S1", "OP01-001", "Luffy (Alternate Art)", "L", "card", 90.0, 9.0, []]]},
                  os.path.join(self.d, "market_catalog.json"))
        dump({"cards": [["OP01-001", "jpS1", "OP01-001", "Luffy", "L", "", "1", 0, ""],
                             ["OP01-001_p1", "jpS1", "OP01-001", "Luffy", "L", "", "2", 0, ""]]},
                  os.path.join(self.d, "jp_catalog.json"))

    def entry(self, sales, v=2, count=None):
        return {"q": "x", "at": "2026-12-19T01:00+00:00", "count": count if count is not None else len(sales), "median": 1,
                "sales": [{"url": f"https://www.ebay.com/itm/{s['id']}", "price": s["price"], "sold": s["day"].isoformat(),
                           "offer": s["offer"], "grade": "Raw", **({"ph": 1} if s["ph"] else {})} for s in sales], "none": not sales, "v": v}

    def write(self, items, sold=None):
        dump({"items": items}, os.path.join(self.d, "ebay_comps.json"))
        if sold:
            os.makedirs(os.path.join(self.d, "ebay_sold"), exist_ok=True)
            dump({"items": sold}, os.path.join(self.d, "ebay_sold", "S1.json"))

    def test_ledger_only_grows_and_repeat_builds_add_nothing(self):
        self.write({"t:1": self.entry(steady(5))})
        a = mi.Ledger(self.d, today=D).load_all()
        a.absorb()
        self.assertEqual(a.added, 5)
        a.save()
        self.write({"t:1": self.entry(steady(5)[:2] + [sale(77, 12, 0)])})      # the app file forgot three, has one new
        b = mi.Ledger(self.d, today=D).load_all()
        b.absorb()
        self.assertEqual(b.added, 1)
        self.assertEqual(len(b.rows("t:1")), 6)

    def test_languages_and_printings_have_their_own_books(self):
        en, jp = steady(5, 10), [dict(s, id="7" + s["id"]) for s in steady(5, 300)]
        self.write({"t:1": self.entry(en), "j:OP01-001": self.entry(jp), "t:2": self.entry([dict(s, id="8" + s["id"]) for s in steady(5, 90)])})
        mi.build(self.d, D, log=lambda *_: None)
        out = read(os.path.join(self.d, "market_intel", "S1.json"))["items"]
        self.assertLess(out["t:1"]["w"]["90"]["max"], 20)
        self.assertEqual(out["t:2"]["w"]["90"]["median"], 90)
        jpf = read(os.path.join(self.d, "market_intel", "jp-jpS1.json"))["items"]
        self.assertGreater(jpf["j:OP01-001"]["w"]["90"]["min"], 290)

    def test_same_sale_under_regular_and_alt_art_is_left_out_and_warned(self):
        rows = steady(6, 10)
        self.write({"t:1": self.entry(rows), "t:2": self.entry(rows[:3] + [dict(s, id="8" + s["id"]) for s in steady(4, 90)])})
        mi.build(self.d, D, log=lambda *_: None)
        out = read(os.path.join(self.d, "market_intel", "S1.json"))["items"]
        self.assertEqual(out["t:1"]["n"]["ambiguous"], 3)
        self.assertEqual(out["t:1"]["w"]["90"]["n"], 3)
        self.assertEqual(out["t:2"]["w"]["90"]["min"], 89)                 # none of the regular's A$10 sales
        self.assertEqual(out["t:1"]["warn"][0][0], "printing")
        self.assertLessEqual(out["t:1"]["conf"]["score"], 39)

    def test_entries_the_card_page_has_on_hold_never_reach_the_ledger(self):
        # printing safety (upgrade 2): the same rules as the app's displayableSale
        self.assertFalse(mi.trusted("t:1", {"v": 1}))                          # before the version check
        self.assertTrue(mi.trusted("t:1", {"v": 2}))
        self.assertFalse(mi.trusted("t:9", {"v": 2}, don=True))                # DON!! needs its own check
        self.assertFalse(mi.trusted("t:9", {"v": 3, "dc": 1}, don=True))       # cleaned once, not looked up again
        self.assertTrue(mi.trusted("t:9", {"v": 3}, don=True))
        self.assertFalse(mi.trusted("t:x-nike-gomu-en", {"v": 2}))             # outside TCGplayer: title check first
        self.assertTrue(mi.trusted("t:x-nike-gomu-en", {"v": 3}))
        self.assertFalse(mi.trusted("j:EB05-055_p2", {"v": 2}))
        self.assertTrue(mi.trusted("t:1|PSA 10", {"v": 2}))

    def test_old_japanese_parallel_entries_are_not_trusted(self):
        self.write({}, {"j:OP01-001_p1": self.entry(steady(6), v=2)})
        s = mi.build(self.d, D, log=lambda *_: None)
        self.assertEqual(s["cards"], 0)
        self.write({}, {"j:OP01-001_p1": self.entry(steady(6), v=3)})
        self.assertEqual(mi.build(self.d, D, log=lambda *_: None)["valued"], 1)

    def test_point_in_time_snapshot_ignores_sales_learned_later(self):
        led = mi.Ledger(self.d, today=D - dt.timedelta(days=10))
        led.add("t:1", [{"url": f"https://www.ebay.com/itm/{s['id']}", "price": s["price"], "sold": s["day"].isoformat()} for s in steady(4, 10, 3)])
        led.today = D
        led.add("t:1", [{"url": "https://www.ebay.com/itm/555555555555", "price": 999, "sold": (D - dt.timedelta(days=12)).isoformat()}])
        then = mi.snapshot("t:1", led.rows("t:1"), 0, D - dt.timedelta(days=10), seen_by=D - dt.timedelta(days=10))
        self.assertFalse(then["val"]["ok"])
        self.assertEqual(then["val"]["counts"]["future"], 4)               # the four later sales
        self.assertEqual(then["val"]["counts"]["confirmed_all"], 0)        # and the older sale only learned about afterwards
        now = mi.snapshot("t:1", led.rows("t:1"), 0, D)
        self.assertEqual(now["val"]["value"]["n"], 5)

    def test_sink_keeps_every_counted_sale_under_the_grade_key(self):
        led = mi.Ledger(self.d, today=D)
        led.sink("t:1", "PSA 10", [{"url": "https://www.ebay.com/itm/123456789012", "price": 500, "sold": "2026-12-01", "grade": "PSA 10"}])
        self.assertEqual(len(led.rows("t:1|PSA 10")), 1)
        self.assertEqual(led.rows("t:1"), [])
        self.assertEqual(mi.snapshot("t:1|PSA 10", led.rows("t:1|PSA 10"), 0, D)["val"]["counts"]["other_grade"], 0)


def rec(days_ago=40, total=80.0, worth=100.0, key="t:1", lid="v1|100000000999|0"):
    return {"id": "r1", "rec_key": "k", "listing_id": lid, "url": "https://www.ebay.com.au/itm/100000000999", "printing_key": key,
            "published_at": (D - dt.timedelta(days=days_ago)).isoformat() + "T03:00:00+00:00", "total": total, "worth": worth}


def later(prices, pub_days_ago=40, start=1):
    """Sales on consecutive days after publication, in US$."""
    return [sale(300 + start * 10 + i, p, pub_days_ago - start - i) for i, p in enumerate(prices)]


class Tracker(unittest.TestCase):
    cfg = pt.config(os.path.join(HERE, "market_config.json"))

    def test_thresholds_are_documented_and_applied(self):
        r = self.cfg["followup"]
        self.assertEqual((r["supported_at"], r["break_even_from"], r["min_sales"], r["grace_days"]), (1.05, 0.95, 3, 35))
        self.assertEqual(pt.classify(105, 100, 3, r), "supported_value")
        self.assertEqual(pt.classify(104.99, 100, 3, r), "break_even")
        self.assertEqual(pt.classify(95, 100, 3, r), "break_even")
        self.assertEqual(pt.classify(94.99, 100, 3, r), "below_cost")
        self.assertEqual(pt.classify(500, 100, 2, r), "insufficient_evidence")

    def test_only_sales_after_publication_and_inside_the_horizon_count(self):
        before = [sale(200 + i, 500, 41 + i) for i in range(6)]            # pre-publication: would make it look great
        same_day = [sale(250, 500, 40)]
        after7 = later([40, 42, 44])                                       # days +1..+3
        after30 = later([200, 200, 200], start=20)                         # days +20..+22: outside the 7-day horizon
        f7 = pt.follow_up(rec(), 7, before + same_day + after7 + after30, 0, 1.5, self.cfg, D)
        self.assertEqual(f7["n_sales"], 3)
        self.assertEqual(f7["median_aud"], 63.0)                           # US$42 x 1.5
        self.assertEqual(f7["outcome"], "below_cost")
        self.assertEqual(f7["window_from"], (D - dt.timedelta(days=39)).isoformat())
        f30 = pt.follow_up(rec(), 30, before + same_day + after7 + after30, 0, 1.5, self.cfg, D)
        self.assertEqual(f30["n_sales"], 6)

    def test_the_picks_own_listing_is_never_its_evidence(self):
        own = mv.norm_sale({"url": "https://www.ebay.com/itm/100000000999", "price": 500, "sold": (D - dt.timedelta(days=38)).isoformat()})
        f = pt.follow_up(rec(), 7, later([60, 60]) + [own], 0, 1.5, self.cfg, D - dt.timedelta(days=30))
        self.assertEqual(f, "pending")                                     # two other sales: not enough, and still in grace

    def test_a_claimed_profit_is_not_an_outcome(self):
        r = rec(total=80, worth=400)                                       # the claim said +A$320
        f = pt.follow_up(r, 7, later([50, 50, 50]), 0, 1.5, self.cfg, D)
        self.assertEqual((f["outcome"], f["median_aud"]), ("below_cost", 75.0))
        self.assertFalse(f["discount_supported"])
        self.assertEqual(f["valuation_error_pct"], 433.3)
        self.assertLess(f["net_outcome_aud"], 0)

    def test_supported_value_and_whether_the_discount_held(self):
        f = pt.follow_up(rec(total=80, worth=100), 7, later([66, 67, 68]), 0, 1.5, self.cfg, D)       # A$100.50
        self.assertEqual((f["outcome"], f["discount_supported"], f["change_vs_cost_pct"]), ("supported_value", True, 25.6))
        g = pt.follow_up(rec(total=80, worth=200), 7, later([57, 57, 57]), 0, 1.5, self.cfg, D)       # A$85.50: over cost, claim mostly gone
        self.assertEqual((g["outcome"], g["discount_supported"]), ("supported_value", False))
        fee = self.cfg["fee_pct"] / 100
        self.assertAlmostEqual(f["net_outcome_aud"], round(100.5 - (100.5 * fee + self.cfg["fee_fixed"]) - self.cfg["postage_out"]
                                                           - self.cfg["packaging"] - 80, 2))

    def test_missing_evidence_is_pending_then_insufficient_never_sold(self):
        self.assertIsNone(pt.follow_up(rec(3), 7, [], 0, 1.5, self.cfg, D))                           # not due yet
        self.assertEqual(pt.follow_up(rec(10), 7, [], 0, 1.5, self.cfg, D), "pending")                # due, inside the grace period
        f = pt.follow_up(rec(60), 7, later([50], 60), 0, 1.5, self.cfg, D)                            # grace over: a listing that vanished proves nothing
        self.assertEqual((f["outcome"], f["n_sales"], f["median_aud"]), ("insufficient_evidence", 1, None))
        self.assertEqual(pt.follow_up(rec(60, key=None), 7, later([50, 50, 50], 60), 0, 1.5, self.cfg, D)["note"], "the exact printing wasn't recorded")

    def test_currency_one_rate_for_the_whole_follow_up_and_none_without_it(self):
        f = pt.follow_up(rec(total=80), 7, later([60, 60, 60]), 0, 1.6, self.cfg, D)
        self.assertEqual((f["median_aud"], f["fx"]), (96.0, 1.6))
        self.assertEqual(pt.follow_up(rec(60), 7, later([60, 60, 60], 60), 0, None, self.cfg, D)["outcome"], "insufficient_evidence")

    def test_graded_and_offer_sales_do_not_count_towards_a_raw_pick(self):
        rows = later([60, 60]) + [sale(400, 900, 38, grade="PSA 10"), sale(401, 5, 37, offer=True)]
        self.assertEqual(pt.follow_up(rec(60), 7, [dict(r, day=r["day"] - dt.timedelta(days=20)) for r in rows], 0, 1.5, self.cfg, D)["n_sales"], 2)

    def pick(self, **kw):
        return dict({"id": "v1|100000000999|0", "picked": 1797600000, "title": "Luffy OP01-001", "url": "u", "price": 70, "post": 5, "gst": 5,
                     "total": 80, "worth": 100, "pct": 20, "gain": 6.5, "resale": True, "sold_n": 5, "lang": "en", "num": "OP01-001",
                     "card": "t:1", "printing_key": "t:1", "sale_ids": ["1", "2"], "evidence_version": 2, "tier": 1, "score": 12.3,
                     "why": ["a", "b"]}, **kw)

    def test_snapshot_has_everything_the_brief_lists(self):
        s = pt.snapshot_of(self.pick(), "top", 1797600500, "t:1", None, 1.5, "L")
        for k in ("rec_key", "listing_id", "printing_key", "lang", "condition", "published_at", "price", "post", "total", "worth",
                  "savings", "resale_profit", "confidence", "sold_n", "evidence", "algo", "snapshot"):
            self.assertIn(k, s)
        self.assertEqual((s["savings"], s["algo"], s["evidence"]["sale_ids"], s["rec_key"]), (20, "top-pick-evidence-v2", ["1", "2"], "v1|100000000999|0|1797600000"))
        self.assertIsNone(pt.snapshot_of(self.pick(resale=False), "top", 0)["resale_profit"])

    def test_the_same_recommendation_is_recorded_once(self):
        d = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, d, True)
        sent = []
        cat = {"meta": {"fx": 1.5}, "cards": [["1", "S1", "OP01-001", "Luffy", "L", "card", 10.0, 9.0, []]]}
        done = pt.record([self.pick()], "top", 1797600500, [], None, cat, {}, d, sent.append, lambda *_: None)
        self.assertEqual((len(sent), len(sent[0]), sent[0][0]["rarity"]), (1, 1, "L"))
        again = pt.record([self.pick()], "top", 1797602000, done, None, cat, {}, d, sent.append, lambda *_: None)
        self.assertEqual((again, len(sent)), ([], 1))
        boom = pt.record([self.pick(id="v1|2|0")], "top", 0, [], None, cat, {}, d, lambda rows: 1 / 0, lambda *_: None)
        self.assertEqual(boom, [])                                          # a database error never stops the deal job

    def test_assess_writes_due_rows_once_and_keeps_bad_results(self):
        d = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, d, True)
        shutil.copy(os.path.join(HERE, "market_config.json"), d)
        dump({"meta": {"fx": 1.5}, "cards": [["1", "S1", "OP01-001", "Luffy", "L", "card", 10.0, 9.0, []]]}, os.path.join(d, "market_catalog.json"))
        led = mi.Ledger(d, today=D)
        led.add("t:1", [{"url": f"https://www.ebay.com/itm/{s['id']}", "price": s["price"], "sold": s["day"].isoformat()} for s in later([30, 30, 30, 30])])
        led.save()
        have, posted = [], []
        get = lambda path: [rec()] if path.startswith("pick_records") else have       # noqa: E731
        out = pt.assess(D, d, get, posted.append, log=lambda *_: None)
        self.assertEqual(sorted(r["horizon_days"] for r in out["rows"]), [1, 7, 14, 30])   # 60 and 90 days aren't up yet (6B added 1 and 60)
        by = {r["horizon_days"]: r["outcome"] for r in out["rows"]}
        self.assertEqual(by[1], "insufficient_evidence")                                # one sale the day after: closed as unresolved, not guessed
        self.assertTrue(all(by[h] == "below_cost" for h in (7, 14, 30)))                # the poor result is written, not skipped
        have += [{"record_id": "r1", "horizon_days": h} for h in (1, 7, 14, 30)]
        self.assertEqual(pt.assess(D, d, get, posted.append, log=lambda *_: None)["written"], 0)
        self.assertEqual(len(posted), 1)


class FunnelCounts(unittest.TestCase):
    def test_first_and_all_reasons_with_examples(self):
        f = dfn.Funnel()
        for i in range(5):
            self.assertTrue(f.new({"itemId": f"v1|{i}|0"}))
        self.assertFalse(f.new({"itemId": "v1|0|0"}))                     # the same listing from a second search
        f.reject({"itemId": "v1|0|0", "title": "PSA 10 lot"}, ["grading", "bundle"])
        f.reject({"id": "v1|1|0", "title": "x", "total": 9}, ["seller"], "seller feedback")
        j = f.to_json()
        self.assertEqual(j["stages"]["retrieved"], 5)
        self.assertEqual((j["first"], j["all"]), ({"grading": 1, "seller": 1}, {"grading": 1, "bundle": 1, "seller": 1}))
        self.assertEqual(j["examples"]["grading"][0]["title"], "PSA 10 lot")

    def test_every_reason_in_the_brief_has_a_code(self):
        for code in ("language", "condition", "grading", "bundle", "postage", "artwork", "no_sales", "stale", "savings", "profit", "seller"):
            self.assertIn(code, dfn.REASONS)
        self.assertEqual(dfn.reason_of("listed over 72 hours ago"), "stale")
        self.assertEqual(dfn.reason_of("title says 'used'"), "condition")
        self.assertEqual(dfn.reason_of("needs 3+ eBay sales of this exact card in 90 days to value it"), "no_sales")
        self.assertEqual(dfn.reason_of("photo shows another version"), "artwork")
        self.assertEqual(dfn.reason_of("'manga' differs between the title and Luffy (Alternate Art): a different version"), "no_printing")
        self.assertEqual(dfn.reason_of("postage not shown"), "postage")
        self.assertEqual(dfn.reason_of("something new"), "other")

    def test_basics_why_names_missing_postage_and_grading(self):
        import ebay_value as ev
        import ebay_watch as ew
        item = {"itemId": "v1|1|0", "title": "One Piece OP01-001 Luffy PSA 10", "price": {"value": "50", "currency": "AUD"},
                "seller": {"feedbackPercentage": "90.0", "feedbackScore": 3}, "itemLocation": {"country": "JP"}}
        why = dfn.basics_why(item, ev.junk_parts, lambda i: ew.seller_ok(i, ev.SELLER), lambda i: ew.cost(i, add_gst=True))
        self.assertEqual(why, ["grading", "seller", "postage"])
        self.assertIsNone(ev.basics(item))
        self.assertEqual(ev.junk_parts("One Piece OP01-001 bundle lot damaged"), ["bundle", "condition"])
        self.assertEqual(bool(ev.junk_parts("One Piece OP01-001 Luffy")), ev.junk("One Piece OP01-001 Luffy"))

    def test_counting_changes_nothing_in_the_pipeline(self):
        """The saved feed, read twice (with and without the funnel's view), is the same object afterwards."""
        feed = read(os.path.join(HERE, "ebay_value.json"))
        before = json.dumps(feed, sort_keys=True)
        import top_pick as tp
        view = dfn.feed_view(feed, read(os.path.join(HERE, "market_catalog.json")), tp.load_comps(HERE), {}, feed["updated"])
        self.assertEqual(json.dumps(feed, sort_keys=True), before)
        self.assertEqual(view["stages"]["feed"], len(feed["items"]))
        self.assertEqual(sum(view["first"].values()) + sum(view["accepted"].values()), len(feed["items"]))

    def test_day_row_adds_runs_up(self):
        a = dfn.merge_day(None, {"stages": {"retrieved": 10}, "first": {"seller": 4}, "all": {"seller": 5}}, {"x": 1}, 1797600000)
        b = dfn.merge_day(a, {"stages": {"retrieved": 7}, "first": {"seller": 1, "stale": 2}, "all": {}}, {"x": 2}, 1797603600)
        self.assertEqual((b["runs"], b["intake"]["stages"]["retrieved"], b["intake"]["first"], b["feed"]), (2, 17, {"seller": 5, "stale": 2}, {"x": 2}))
        calls = []
        self.assertTrue(dfn.save({"stages": {}}, {}, 1797600000, sb=lambda *a, **k: calls.append(a) or []))
        self.assertFalse(dfn.save({}, {}, 1797600000, log=lambda *_: None, sb=lambda *a, **k: 1 / 0))


class RunFunnel(unittest.TestCase):
    def test_run_keeps_the_same_listings_with_and_without_counting(self):
        import ebay_value as ev
        cat = {"meta": {"fx": 1.5}, "cards": [["1", "S1", "OP01-001", "Monkey.D.Luffy (Alternate Art)", "L", "card", 100.0, 90.0, [[25, 100.0]]]], "sets": []}
        def item(i, title, price, pct="99.5", n=500, post="5.00"):
            return {"itemId": f"v1|{i}|0", "title": title, "price": {"value": str(price), "currency": "AUD"},
                    "shippingOptions": [{"shippingCost": {"value": post, "currency": "AUD"}}] if post else [],
                    "seller": {"feedbackPercentage": pct, "feedbackScore": n, "username": "s" + str(i)},
                    "itemLocation": {"country": "AU"}, "itemWebUrl": f"https://www.ebay.com.au/itm/{i}", "buyingOptions": ["FIXED_PRICE"]}
        feed = [item(1, "One Piece OP01-001 Monkey D Luffy Alternate Art English", 90),      # a deal
                item(2, "One Piece OP01-001 Monkey D Luffy Alternate Art English", 145),     # not under
                item(3, "One Piece OP01-001 Luffy Alt Art PSA 10 English", 60),              # graded
                item(4, "One Piece OP01-001 OP01-002 Luffy Zoro English", 60),               # two numbers
                item(5, "One Piece Luffy Alternate Art English", 60),                        # no number
                item(6, "One Piece OP01-001 Monkey D Luffy Alternate Art English", 60, pct="80.0")]   # seller
        real = (ev.search, ev.search_au, ev.get_item, ev.en_queries, ev.ja_queries)
        ev.search = ev.search_au = lambda cid, secret, q, now, min_price=5: feed
        ev.get_item = lambda cid, secret, iid, now: {"itemId": iid, "localizedAspects": [{"name": "Language", "value": "English"}]}
        ev.en_queries, ev.ja_queries = (lambda cat, hour: ["q"]), (lambda cat, hour: [])
        try:
            plain, _ = ev.run("c", "s", cat, {}, 1797600000.0, log=lambda *_: None)
            f = dfn.Funnel()
            counted, _ = ev.run("c", "s", cat, {}, 1797600000.0, log=lambda *_: None, funnel=f)
        finally:
            ev.search, ev.search_au, ev.get_item, ev.en_queries, ev.ja_queries = real
        self.assertEqual(json.dumps(plain, sort_keys=True), json.dumps(counted, sort_keys=True))
        j = f.to_json()
        self.assertEqual([j["stages"].get(k) for k in ("retrieved", "parsed", "numbered", "printing", "kept")], [6, 4, 2, 2, 1])
        self.assertEqual(j["first"], {"grading": 1, "seller": 1, "bundle": 1, "no_number": 1, "savings": 1})
        self.assertEqual([x["id"] for x in counted["items"]], ["v1|1|0"])


if __name__ == "__main__":
    unittest.main()

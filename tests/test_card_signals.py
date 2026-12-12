"""Tests for card_signals.py (Pro card analytics, 12 Dec 2026). No network.

Run:  python -m unittest tests.test_card_signals
"""
import json
import os
import sys
import tempfile
import unittest
from datetime import date

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import card_signals as cs  # noqa: E402

TODAY = date(2026, 12, 12).toordinal()
iso = lambda d: date.fromordinal(TODAY - d).isoformat()  # noqa: E731


class Liquidity(unittest.TestCase):
    def test_grades(self):
        full = lambda n: {"count": n, "sales": [{"sold": iso(i % 30), "price": 10, "grade": "Raw"} for i in range(n)]}  # noqa: E731
        self.assertEqual(cs.liquidity(full(16), TODAY)["grade"], "high")
        self.assertEqual(cs.liquidity(full(5), TODAY)["grade"], "moderate")
        self.assertEqual(cs.liquidity(full(2), TODAY)["grade"], "low")
        self.assertEqual(cs.liquidity({"count": 0}, TODAY)["grade"], "illiquid")

    def test_partial_list_is_scaled(self):
        c = {"count": 40, "sales": [{"sold": iso(1)}, {"sold": iso(2)}, {"sold": iso(50)}, {"sold": iso(80)}]}
        self.assertEqual(cs.liquidity(c, TODAY)["n30"], 20)            # half the sampled sales are within 30 days

    def test_graded_sales_dont_count_as_raw(self):
        c = {"count": 3, "sales": [{"sold": iso(1), "price": 100, "grade": "PSA 10"}] * 3}
        self.assertIsNone(cs.sold_median(c, TODAY))
        self.assertEqual(cs.sold_median(c, TODAY, raw=False), 100)

    def test_trimmed_median_drops_outliers(self):
        self.assertEqual(cs.trimmed_median([1, 10, 11, 12, 13, 14, 15, 16, 17, 900]), 13.5)


class RangeAndSupply(unittest.TestCase):
    def test_year_range(self):
        r = cs.year_range([[TODAY - 300, 10.0], [TODAY - 100, 30.0], [TODAY - 400, 999.0]], TODAY, 12.0)
        self.assertEqual((r["lo"], r["hi"]), (10.0, 30.0))                  # 400 days ago is outside the year
        self.assertEqual(r["label"], "Bottom 10% of its 1-year range")
        self.assertEqual(cs.year_range([[TODAY - 30, 10.0], [TODAY - 9, 20.0]], TODAY, 19.5)["label"], "Within 5% of its 1-year high")

    def test_supply_drying_up(self):
        s = cs.supply_change([[TODAY - 8, 12, 100.0, 120.0], [TODAY, 8, 110.0, None]], TODAY)
        self.assertEqual(s["chg7"], -33.3)
        self.assertTrue(s["drying"])
        s = cs.supply_change([[TODAY - 8, 6, 100.0], [TODAY, 2, 110.0]], TODAY)   # under 8 listings: too thin to call
        self.assertFalse(s["drying"])


class MetaAndDriver(unittest.TestCase):
    META = {"leaders": [{"name": "Buggy", "share": 0.2, "prev": 0.15}, {"name": "Law", "share": 0.1, "prev": 0.1}],
            "matchups": {"rows": [{"a": "Buggy", "b": "Law", "w": 60, "l": 40}]},
            "decks": [{"leader": "Buggy", "cards": [["OP09-051", 4], ["OP01-001", 2]]},
                      {"leader": "Buggy", "cards": [["OP09-051", 4]]},
                      {"leader": "Law", "cards": [["OP01-001", 2]]},
                      {"leader": "Law", "cards": [["OP01-001", 2]]}]}

    def test_inclusion_and_dependence(self):
        mi, share, wr = cs.meta_index(self.META)
        self.assertEqual(mi["OP09-051"]["pct"], 50.0)
        self.assertEqual(mi["OP09-051"]["avg"], 4.0)
        self.assertTrue(mi["OP09-051"]["single"])
        self.assertFalse(mi["OP01-001"]["single"])
        self.assertEqual(round(wr["Buggy"], 2), 0.6)

    def test_driver(self):
        self.assertEqual(cs.driver("Nami (Manga)", "SR", 0, 5, 300), "collector")
        self.assertEqual(cs.driver("Nami (Alternate Art)", "SR", 20, 5, 30), "hybrid")
        self.assertEqual(cs.driver("Nami", "SR", 20, 5, 6), "meta")
        self.assertIsNone(cs.driver("Nami", "C", 0, 1, 1))

    def test_lifecycle(self):
        self.assertEqual(cs.lifecycle(TODAY - 5, TODAY)["stage"], "launch")
        self.assertEqual(cs.lifecycle(TODAY - 20, TODAY)["stage"], "dip")
        self.assertEqual(cs.lifecycle(TODAY - 120, TODAY)["stage"], "mature")


class Build(unittest.TestCase):
    def test_build_writes_per_set(self):
        with tempfile.TemporaryDirectory() as d:
            j = lambda n, v: json.dump(v, open(os.path.join(d, n), "w"))  # noqa: E731
            j("market_catalog.json", {"meta": {"fx": 1.5}, "sets": [{"id": "100", "date": iso(20)}],
                                      "cards": [["1", "100", "OP09-051", "Buggy (Alternate Art)", "SR", "card", 40.0, 0, []],
                                                ["2", "100", "OP09-052", "Cheap", "C", "card", 0.5, 0, []]]})
            j("meta.json", MetaAndDriver.META)
            j("ebay_comps.json", {"items": {"t:1": {"count": 6, "median": 30, "newest": iso(2),
                                                    "sales": [{"sold": iso(i), "price": 30, "grade": "Raw"} for i in range(6)]},
                                            "t:1|PSA 10": {"count": 3, "median": 120, "newest": iso(5), "sales": [{"sold": iso(5), "price": 120, "grade": "PSA 10"}] * 3},
                                            "j:OP09-051_p1": {"count": 5, "median": 20, "newest": iso(3)}}})
            os.makedirs(os.path.join(d, "price_history"))
            j("price_history/100.json", {"1": [[TODAY - 200, 20.0], [TODAY - 50, 60.0]]})
            head, files = cs.build(d, TODAY)
            e = files["100"]["t:1"]
            self.assertNotIn("t:2", files["100"])                              # under MIN_US
            self.assertEqual(e["liq"]["grade"], "moderate")
            self.assertEqual(e["sold"], 30)
            self.assertEqual(e["range"]["lo"], 20.0)
            self.assertAlmostEqual(e["land"]["us"], (40 * 1.5 + 28) * 1.1, places=2)
            self.assertAlmostEqual(e["land"]["jp"], (20 * 1.5 + 25) * 1.1, places=2)
            self.assertEqual(e["grade"]["psa10"], 120)
            self.assertEqual(e["drv"], "hybrid")
            self.assertTrue(e["meta"]["single"])
            self.assertTrue(e["meta"]["watch"])                                # Buggy: 20% share, 60% wins
            self.assertEqual(e["life"]["stage"], "dip")
            cs.write(head, files, os.path.join(d, "out"))
            self.assertTrue(os.path.exists(os.path.join(d, "out", "100.json")))


class SupplyMatching(unittest.TestCase):
    def test_only_the_exact_raw_english_card_counts(self):
        item = lambda t, country="AU": {"itemId": t, "title": t, "price": {"value": "50", "currency": "AUD"},  # noqa: E731
                                        "shippingOptions": [{"shippingCost": {"value": "5", "currency": "AUD"}}],
                                        "itemLocation": {"country": country}, "seller": {"feedbackPercentage": "100", "feedbackScore": 500}}
        import deal_finder as df
        want = df.tags_of("Alternate Art")
        self.assertIsNotNone(cs.match_listing(item("One Piece Buggy OP09-051 Alternate Art English"), "OP09-051", want))
        self.assertIsNone(cs.match_listing(item("One Piece Buggy OP09-051 Alternate Art PSA 10"), "OP09-051", want))
        self.assertIsNone(cs.match_listing(item("One Piece Buggy OP09-051 Manga Rare"), "OP09-051", want))
        self.assertIsNone(cs.match_listing(item("One Piece Buggy OP09-051 Alt Art Japanese"), "OP09-051", want))


if __name__ == "__main__":
    unittest.main()

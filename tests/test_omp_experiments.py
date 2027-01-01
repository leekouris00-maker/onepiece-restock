"""omp_experiments.py (1 Jan 2027): measurements for the OneMate price. Synthetic sales only."""
import datetime as dt
import os
import sys
import unittest

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
import omp_experiments as ox  # noqa: E402
import onemate_price as op    # noqa: E402

CFG = dict(op.DEFAULTS)
T = dt.date(2027, 1, 1).toordinal()


class RulesTest(unittest.TestCase):
    def test_weighted_middle(self):
        self.assertEqual(ox.weighted_median([(10, 1), (20, 1), (30, 1)]), 20)
        self.assertEqual(ox.weighted_median([(10, 1), (20, 1)]), 15)                   # exactly half each side: between the two
        self.assertEqual(ox.weighted_median([(10, 1), (20, 5), (30, 1)]), 20)
        self.assertEqual(ox.weighted_median([(10, 0.1), (99, 3)]), 99)
        self.assertIsNone(ox.weighted_median([(10, 0)]))
        self.assertIsNone(ox.weighted_median([]))

    def test_the_rule_in_use_is_the_prices_own_rule(self):
        sales = [(T - i, 10.0 + i) for i in range(12)]
        self.assertEqual(ox.RULES[ox.IN_USE](sales, T, CFG), op.sold_view(sales, T, CFG)["v"])

    def test_no_rule_sees_a_sale_after_the_day_or_outside_the_window(self):
        sales = [(T - 200, 1.0), (T - 3, 10.0), (T - 2, 10.0), (T - 1, 10.0), (T + 1, 999.0)]
        for name, rule in ox.RULES.items():
            self.assertAlmostEqual(rule(sales, T, CFG), 10.0, msg=name)

    def test_newer_sales_count_for_more_where_the_rule_says_so(self):
        sales = [(T - 80, 100.0)] * 5 + [(T - 2, 10.0)] * 3                           # an old price and a new one
        self.assertEqual(ox.stepped(sales, T, CFG), 10.0)                              # 3 x 1.0 outweighs 5 x 0.25
        self.assertEqual(ox.decay(7)(sales, T, CFG), 10.0)
        self.assertEqual(ox.all_days(sales, T, CFG), 55.0)                             # two sale days, one each: the middle of the two

    def test_the_choice_is_made_on_the_earlier_part_and_checked_on_the_later(self):
        # a card that sold at 10 every day, then 20 every day: every rule is right except across the step
        firm = {"t:1": [(T - i, 10.0 if i > 40 else 20.0) for i in range(89, -1, -1)]}
        rep = ox.figure_test(firm, T, CFG)
        en = rep["langs"]["en"]
        self.assertGreater(en["table"]["chosen on"][ox.IN_USE]["n"], 0)
        self.assertGreater(en["table"]["held out"][ox.IN_USE]["n"], 0)
        self.assertEqual({s["n"] for s in en["table"]["held out"].values()}, {en["table"]["held out"][ox.IN_USE]["n"]})   # same checkpoints for all
        self.assertIn("wins", en["verdict"])
        self.assertFalse(rep["langs"]["ja"]["verdict"])


class OffersTest(unittest.TestCase):
    def test_offers_are_scored_against_firm_sales_only(self):
        firm = {"t:1": [(T - i, 100.0) for i in range(60, 0, -2)]}
        both = {"t:1": sorted(firm["t:1"] + [(d, 50.0) for d, _p in firm["t:1"]] * 2)}      # two offers at half price beside every sale
        rep = ox.offers_test(firm, both, T, CFG)
        en = rep["langs"]["en"]["held_out"]
        self.assertEqual(en["firm only"]["mae"], 0.0)                                   # what it went on to sell for is the firm price
        self.assertEqual((en["with offers"]["mae"], en["with offers"]["bias"]), (50.0, -50.0))   # the offers drag the figure to 50
        self.assertEqual((rep["sales"]["firm"], rep["sales"]["offers"]), (30, 60))


class KindTest(unittest.TestCase):
    def test_kinds(self):
        self.assertEqual(ox.kind_of("Monkey.D.Luffy (Alternate Art) (Manga)", "booster"), "manga")
        self.assertEqual(ox.kind_of("Law & Bepo (SP)", "booster"), "sp")
        self.assertEqual(ox.kind_of("Nami (Parallel)", "booster"), "alt art")
        self.assertEqual(ox.kind_of("Monkey.D.Luffy (Winner Pack Vol. 1)", "promo"), "promo")
        self.assertEqual(ox.kind_of("Hanger", "booster"), "regular")
        self.assertEqual(ox.kind_of("Usopp (002)", "starter"), "regular")


class AustraliaTest(unittest.TestCase):
    def test_only_cards_asked_about_and_only_the_window_that_was_checked(self):
        day = "2027-01-01"
        rows = {
            "t:1": [(T - i, 12.0, "AU") for i in (1, 2, 3)] + [(T - i, 10.0, "US") for i in (4, 5, 6)] + [(T - 200, 99.0, None)],
            "t:2": [(T - 1, 50.0, "AU")] + [(T - i, 10.0, "INT") for i in (2, 3, 4)],       # one Australian sale: too few to compare
            "t:3": [(T - i, 30.0, "AU") for i in (1, 2, 3)] + [(T - i, 10.0, "US") for i in (4, 5, 6)],   # never asked about
            "j:OP01-001": [(T - i, 9.0, "AU") for i in (1, 2, 3)] + [(T - i, 10.0, None) for i in (4, 5, 6)],
        }
        rep = ox.australia_test(rows, {"t:1": day, "t:2": day, "j:OP01-001": day}, 1.5)
        self.assertEqual((rep["asked"], rep["compared"]), (3, 2))
        en, ja = rep["langs"]["en"]["all"], rep["langs"]["ja"]["all"]
        self.assertEqual((en["n"], en["middle"], en["dearer_in_australia"]), (1, 1.2, 100))
        self.assertEqual((ja["n"], ja["middle"], ja["dearer_in_australia"]), (1, 0.9, 0))    # measured both ways: cheaper here too
        self.assertEqual(list(rep["langs"]["en"]["by_band"]), ["A$5-20"])

    def test_nothing_asked_is_nothing_measured(self):
        rep = ox.australia_test({"t:1": [(T - 1, 1.0, "AU")] * 5}, {}, 1.5)
        self.assertEqual((rep["asked"], rep["compared"], rep["langs"]["en"]["all"]), (0, 0, {"n": 0}))


if __name__ == "__main__":
    unittest.main()

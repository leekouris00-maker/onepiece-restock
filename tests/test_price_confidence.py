"""price_confidence.py (2 Jan 2027): how sure a price is, what gets no price at all, and the figures beside a price.
Every sale here is made up for the test."""
import datetime as dt
import json
import math
import os
import random
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import market_intel as mi  # noqa: E402
import onemate_price as op  # noqa: E402
import price_confidence as pc  # noqa: E402
import sealed_sales as ss  # noqa: E402

D0 = dt.date(2026, 12, 1).toordinal()


def view(days=6, age=2, spread=0.1):
    return {"v": 50.0, "days": days, "age": age, "spread": spread, "n": days}


def history(n=1600, seed=3):
    """Past prices whose miss really does grow with the spread of the card's sales."""
    rnd, out = random.Random(seed), []
    for i in range(n):
        s = view(rnd.randint(3, 20), rnd.randint(0, 40), round(rnd.uniform(0.02, 0.5), 3))
        day = D0 + 7 * (i * 10 // n)
        out.append((day, day + 14, s, math.exp(rnd.gauss(0, 0.03 + 0.6 * s["spread"]))))
    return out


class SpreadTest(unittest.TestCase):
    def test_it_is_about_the_share_the_sales_sit_apart_by(self):
        self.assertEqual(pc.spread([50, 50, 50]), 0.0)
        self.assertAlmostEqual(pc.spread([90, 100, 110]), 0.15, delta=0.02)
        self.assertLess(pc.spread([95, 98, 100, 102, 105, 900]), 0.1)            # one wild sale barely moves it

    def test_too_few_sales_is_not_measured(self):
        self.assertIsNone(pc.spread([50, 60]))
        self.assertIsNone(pc.spread([50, 0, None]))


class NoPriceTest(unittest.TestCase):
    def test_sales_that_cannot_all_be_one_thing_get_no_price(self):
        """A booster box on 2 Jan 2027: US$14.99, 76.70, 184.72, 200. It was priced at US$35, confidence "Moderate"."""
        self.assertEqual(pc.agree(view(spread=pc.spread([14.99, 76.7, 184.72, 200.0]))), "sales_disagree")
        self.assertIsNone(pc.agree(view(spread=0.3)))

    def test_against_every_guide_only_many_sales_that_agree_stand_alone(self):
        self.assertIsNone(pc.agree(view(days=16, spread=0.25), guides_far=True))           # P-080 Luffy: its sales were right
        self.assertEqual(pc.agree(view(days=5, spread=0.27), guides_far=True), "sources_disagree")     # OP18-049 TR: US$120, then 37
        self.assertEqual(pc.agree(view(days=16, spread=0.5), guides_far=True), "sources_disagree")
        self.assertEqual(pc.agree(view(days=16, spread=None), guides_far=True), "sources_disagree")


class WordTest(unittest.TestCase):
    def setUp(self):
        self.model = pc.learn(history())
        self.model["check"] = pc.check(self.model["rated"])

    def test_the_words_follow_the_measured_miss(self):
        self.assertEqual([pc.word(x) for x in (0, 8, 8.1, 12.5, 12.6, 20, 20.1)], ["very_high", "very_high", "high", "high", "moderate", "moderate", "low"])
        miss = [g["miss"] for g in self.model["groups"]]
        self.assertEqual(miss, sorted(miss))                                          # riskier never looks better
        self.assertEqual([g["level"] for g in self.model["groups"]], [pc.word(m) for m in miss])

    def test_sales_that_agree_rate_above_sales_that_dont(self):
        tight, wide = pc.rate(view(spread=0.03), self.model), pc.rate(view(spread=0.45), self.model)
        self.assertLess(pc.LEVELS.index(tight["level"]), pc.LEVELS.index(wide["level"]))
        self.assertLess(tight["miss"], wide["miss"])
        self.assertLess(wide["lo"], tight["lo"])                                     # and its range is wider
        self.assertGreater(wide["hi"], tight["hi"])

    def test_more_or_fresher_or_closer_sales_never_lower_a_rating(self):
        order = lambda s: pc.risk(s, self.model["weights"])  # noqa: E731
        self.assertLessEqual(order(view(days=12)), order(view(days=4)))
        self.assertLessEqual(order(view(age=1)), order(view(age=60)))
        self.assertLessEqual(order(view(spread=0.05)), order(view(spread=0.3)))

    def test_one_or_two_sale_days_are_insufficient_whatever_they_look_like(self):
        for s in (view(days=1, spread=0.0), view(days=2, spread=0.0), view(days=0), view(spread=None), None):
            self.assertEqual(pc.rate(s, self.model)["level"], "insufficient")
            self.assertIsNone(pc.rate(s, self.model)["lo"])

    def test_beyond_anything_seen_is_low(self):
        self.assertEqual(pc.rate(view(days=3, age=90, spread=0.69), dict(self.model, groups=[dict(g, to=0.01) for g in self.model["groups"][:1]]))["level"], "low")

    def test_a_language_nobody_could_check_yet_never_gets_a_good_word(self):
        for m in (None, {}, dict(self.model, check={}), dict(self.model, check={"high": {"n": 40}})):
            self.assertEqual(pc.rate(view(spread=0.01), m), {"level": "low", "miss": None, "far": None, "lo": None, "hi": None})

    def test_the_check_only_uses_what_was_known(self):
        """Changing how the last day's prices turned out can't change any earlier day's rating."""
        rows = history()
        last = max(r[0] for r in rows)
        a = [x for x in pc.learn(rows)["rated"] if x[0] < last]
        b = [x for x in pc.learn([r if r[0] < last else (r[0], r[1], r[2], 50.0) for r in rows])["rated"] if x[0] < last]
        self.assertEqual(a, b)

    def test_about_half_land_in_the_range_shown(self):
        for lv, c in self.model["check"].items():
            if c["n"] >= 200:
                self.assertTrue(40 <= c["in_range"] <= 60, (lv, c))

    def test_too_little_history_is_no_model(self):
        m = pc.learn(history(60))
        self.assertIsNone(m["weights"])
        self.assertEqual(m["groups"], [])


def data(**kw):
    d = object.__new__(op.Data)
    d.today = dt.date.fromordinal(D0)
    d.sales, d.seen, d.tcg, d.cm, d.cm_now, d.cmq, d.where, d.au_asked = {}, {}, {}, [], {}, {}, {}, {}
    for k, v in kw.items():
        setattr(d, k, v)
    return d


class PlacesTest(unittest.TestCase):
    """Australian and overseas sales are told apart only where somebody actually said which they are."""
    CFG = op.DEFAULTS

    def test_each_place_has_its_own_middle(self):
        rows = [(D0 - i, 60.0 + i, "AU") for i in range(1, 4)] + [(D0 - i, 50.0 + i, "US") for i in range(1, 4)]
        self.assertEqual(op.places(data(where={"t:1": rows}), "t:1", D0, self.CFG), {"au": [62.0, 3, 1], "os": [52.0, 3, 1]})

    def test_an_unknown_sale_is_not_called_overseas(self):
        rows = [(D0 - i, 50.0, r) for i in range(1, 5) for r in (None, "INT")]
        self.assertEqual(op.places(data(where={"t:1": rows}), "t:1", D0, self.CFG), {})          # "INT" may be eBay Australia
        got = op.places(data(where={"t:1": rows}, au_asked={"t:1": D0 - 1}), "t:1", D0, self.CFG)
        self.assertEqual(got, {"os": [50.0, 6, 2]})                                                # asked, and it wasn't there. The newest two came after

    def test_two_sales_are_no_middle_and_old_ones_dont_count(self):
        self.assertEqual(op.places(data(where={"t:1": [(D0 - 1, 9.0, "AU"), (D0 - 2, 9.0, "AU"), (D0 - 95, 9.0, "AU")]}), "t:1", D0, self.CFG), {})


class ChangeTest(unittest.TestCase):
    CFG = dict(op.DEFAULTS)
    MODEL = {"en": {"sold": {"groups": {"*": [0.2, 99]}}, "tcg": {"curve": [[0, 0, 0], [9, 0, 9]], "groups": {"*": [0.2, 99]}}}}

    def change(self, d, back, use=("sold", "tcg")):
        now = op.predict(d.comps("t:1", D0), "en", self.MODEL, self.CFG, allowed=use)
        return op.change(d, "t:1", D0, back, "en", self.MODEL, self.CFG, use, now)

    def setUp(self):
        op.CFG = self.CFG
        self.rise = [(D0 - i, 100.0) for i in range(30, 60)] + [(D0 - i, 120.0) for i in range(0, 20)]

    def test_it_is_the_same_method_on_both_days(self):
        d = data(sales={"t:1": sorted(self.rise)}, tcg={})
        self.assertEqual(self.change(d, 30), [20.0, 20])

    def test_a_source_that_joined_is_not_a_market_move(self):
        d = data(sales={"t:1": sorted((D0 - i, 100.0) for i in range(60))}, tcg={"t:1": [[D0 - 3, 150.0]]})       # the guide started three days ago
        self.assertIsNone(self.change(d, 30))

    def test_no_new_sales_is_no_change_not_zero(self):
        d = data(sales={"t:1": sorted((D0 - i, 100.0) for i in range(20, 60))}, tcg={})
        self.assertIsNone(self.change(d, 7))

    def test_too_little_history_says_nothing(self):
        d = data(sales={"t:1": [(D0 - i, 100.0) for i in range(5, 0, -1)]}, tcg={})
        self.assertIsNone(self.change(d, 30))


class SealedLedgerTest(unittest.TestCase):
    """A sealed product's sales count only when their own titles were read (sealed_sales.py), sale by sale."""
    KEY = "t:900"

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.cat = {"meta": {"fx": 1.5, "updated": "2026-12-01"}, "sets": [{"id": "9", "code": "OP05", "name": "Awakening of the New Era"}],
                    "cards": [["900", "9", "", "Awakening of the New Era - Booster Box", "", "sealed", 300.0, None, []],
                              ["901", "9", "OP05-001", "Card", "L", "card", 10.0, None, []]]}
        for name, v in (("market_catalog.json", self.cat), ("jp_catalog.json", {"cards": []})):
            with open(os.path.join(self.tmp.name, name), "w") as f:
                json.dump(v, f)
        os.mkdir(os.path.join(self.tmp.name, "ebay_sold"))

    def ledger(self, entry=None):
        if entry:
            with open(os.path.join(self.tmp.name, "ebay_comps.json"), "w") as f:
                json.dump({"items": {self.KEY: entry}}, f)
        return mi.Ledger(self.tmp.name, self.cat, {"cards": []}, dt.date(2026, 12, 1)).load_all()

    @staticmethod
    def sale(n, price):
        return {"url": f"https://www.ebay.com/itm/{100000000000 + n}", "price": price, "sold": "2026-11-2%d" % n, "offer": False, "grade": "Raw"}

    def entry(self, prices, **kw):
        return {"at": "2026-12-01T00:00+00:00", "v": 2, "count": 181, "days": {"from": "2026-11-20", "p": [[0, 29.0]]}, "sales": [self.sale(i, p) for i, p in enumerate(prices)], **kw}

    def test_unread_sales_are_not_evidence(self):
        L = self.ledger(self.entry([5.0, 29.0, 300.0]))                                   # a pack, a Japanese box, a box
        self.assertEqual(L.absorb(), 1)
        keep, amb = mi.resolved(L)
        self.assertEqual((keep.get(self.KEY, []), amb.get(self.KEY, 0)), ([], 0))

    def test_rows_saved_before_the_rule_stay_on_record_but_value_nothing(self):
        L = self.ledger()
        L.add(self.KEY, [self.sale(i, p) for i, p in enumerate((5.0, 29.0, 300.0))], days={"from": "2026-11-20", "p": [[0, 29.0]]}, n90=181, at="2026-11-30")
        self.assertEqual(len(L.rows(self.KEY)), 3)
        self.assertEqual(L.eligible_rows(self.KEY), ([], 0))
        stats = mi.build(self.tmp.name, dt.date(2026, 12, 1), ledger=L, log=lambda *a: None)
        self.assertEqual((stats["cards"], stats["sealed_unread"]), (0, 1))                  # not "rarely traded": nothing is known

    def test_a_checked_sale_counts_and_the_old_figures_go(self):
        L = self.ledger(self.entry([298.0, 305.0, 310.0], sv=ss.CHECK))
        L.add(self.KEY, [self.sale(7, 5.0)], days={"from": "2026-11-20", "p": [[0, 5.0]]}, n90=181)
        L.absorb()
        self.assertEqual(sorted(r["price"] for r in L.eligible_rows(self.KEY)[0]), [298.0, 305.0, 310.0])
        self.assertEqual(L.card(self.KEY)["d"], {"2026-11-20": 29.0})                       # only the checked lookup's own day figures

    def test_sales_read_by_older_rules_have_to_be_read_again(self):
        L = self.ledger(self.entry([298.0, 305.0, 310.0], sv=ss.CHECK - 1))
        L.absorb()
        self.assertEqual(L.eligible_rows(self.KEY)[0], [])

    def test_the_lookup_hands_over_what_passed(self):
        L = self.ledger()
        t = ss.targets(self.cat)[self.KEY]
        rows = [{"title": "One Piece OP-05 Awakening of the New Era Booster Box English Sealed", "price": 300, "url": "https://www.ebay.com/itm/200000000001", "sold": "2026-11-20"},
                {"title": "One Piece OP-05 Booster Pack English Sealed", "price": 90, "url": "https://www.ebay.com/itm/200000000002", "sold": "2026-11-20"}]
        L.sink(self.KEY, None, ss.keep(rows, t)[0])
        self.assertEqual([r["price"] for r in L.eligible_rows(self.KEY)[0]], [300.0])

    def test_a_card_is_untouched_by_the_sealed_rule(self):
        L = self.ledger()
        L.add("t:901", [self.sale(1, 10.0)])
        self.assertEqual(len(L.eligible_rows("t:901")[0]), 1)


class DealCheckerTest(unittest.TestCase):
    def test_the_cards_it_must_not_be_sure_about(self):
        import deal_check_data as dc
        with tempfile.TemporaryDirectory() as tmp:
            os.mkdir(os.path.join(tmp, "onemate_price"))
            items = {"t:1": {"p": 5, "b": "sales", "cf": "high"}, "t:2": {"p": 5, "b": "sales", "cf": "low"}, "t:3": {"p": 5, "b": "sales", "cf": "insufficient"},
                     "t:4": {"p": None, "no": "sales_disagree"}, "t:5": {"p": None, "no": "too_few_sales"}, "t:6": {"p": 5, "b": "estimate"},
                     "t:7": {"p": 5, "b": "sales", "c": "moderate"}}                     # a file from before the rating
            with open(os.path.join(tmp, "onemate_price", "9.json"), "w") as f:
                json.dump({"items": items}, f)
            self.assertEqual(dc.shaky(tmp), {"t:2": 1, "t:3": 1, "t:4": 2, "t:5": 1})
            self.assertEqual(dc.shaky(os.path.join(tmp, "nowhere")), {})


if __name__ == "__main__":
    unittest.main()

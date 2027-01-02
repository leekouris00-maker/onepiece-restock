"""onemate_price.py (1 Jan 2027): one price per exact printing from several sources, weighted by their record.
source_log.py: the dated record a new source needs before it counts."""
import datetime as dt
import json
import math
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import onemate_price as op  # noqa: E402
import source_log  # noqa: E402

CFG = dict(op.DEFAULTS, min_rows=5, min_train=5, knot_rows=5, knots=3)
D0 = dt.date(2026, 12, 1).toordinal()


def sold(v, days=5, age=2):
    return {"v": v, "days": days, "age": age}


class SalesTest(unittest.TestCase):
    def test_the_figure_is_the_middle_of_the_last_five_sale_days(self):
        sales = [(D0 - 20, 500.0)] + [(D0 - i, p) for i, p in zip(range(5, 0, -1), [10, 11, 12, 13, 14])]
        v = op.sold_view(sales, D0, CFG)
        self.assertEqual((v["v"], v["days"], v["age"]), (12, 6, 1))            # the old 500 is outside the last five days

    def test_two_sales_on_one_day_are_one_sale_day(self):
        v = op.sold_view([(D0 - 3, 10.0), (D0 - 3, 30.0), (D0 - 1, 40.0)], D0, CFG)
        self.assertEqual((v["v"], v["days"]), (30.0, 2))                      # under three days: the middle of all of them

    def test_nothing_after_the_day_or_older_than_the_window_is_seen(self):
        sales = [(D0 - 200, 1.0), (D0 + 1, 999.0)]
        self.assertIsNone(op.sold_view(sales, D0, CFG))
        self.assertEqual(op.sold_view(sales, D0 + 1, CFG)["v"], 999.0)

    def test_an_outcome_needs_enough_later_sales_inside_the_horizon(self):
        self.assertIsNone(op.outcome([(D0 + 1, 10.0)], D0, CFG))
        self.assertIsNone(op.outcome([(D0, 10.0), (D0 - 1, 10.0)], D0, CFG))                       # not later
        self.assertIsNone(op.outcome([(D0 + 15, 10.0), (D0 + 16, 10.0)], D0, CFG))                 # past the horizon
        self.assertEqual(op.outcome([(D0 + 1, 10.0), (D0 + 2, 20.0)], D0, CFG), 15.0)

    def test_a_history_is_read_as_of_the_day(self):
        h = [[10, 1.0], [20, 2.0]]
        self.assertEqual([op.at(h, 9), op.at(h, 10), op.at(h, 19), op.at(h, 25)], [None, 1.0, 1.0, 2.0])


class LevelTest(unittest.TestCase):
    def setUp(self):
        # a guide that reads double eBay for dear cards and level with it for cheap ones
        pairs = [(10.0 + i, 10.0 + i) for i in range(5)] + [(100.0 + i, 50.0 + i / 2) for i in range(5)] + \
                [(1000.0 + i, 500.0 + i / 2) for i in range(5)]
        self.curve = op.level_curve(pairs, CFG)

    def test_the_curve_follows_price(self):
        self.assertEqual(len(self.curve), 4)                                            # the cheapest card seen, then three runs
        self.assertAlmostEqual(op.level(self.curve, 12.0, CFG), 1.0, places=2)
        self.assertAlmostEqual(op.level(self.curve, 102.0, CFG), 0.5, places=2)
        self.assertTrue(0.5 < op.level(self.curve, 40.0, CFG) < 1.0)                  # between two points: in between

    def test_outside_what_it_has_seen(self):
        self.assertEqual(op.level(self.curve, 5.0, CFG), 1.0)                         # cheaper than any card seen: as is
        self.assertEqual(op.level(self.curve, 1.0, CFG), 1.0)                         # bulk: never moved
        self.assertAlmostEqual(op.level(self.curve, 50000.0, CFG), 0.5, places=2)     # dearer: the dearest point's level
        self.assertEqual(op.level(None, 100.0, CFG), 1.0)

    def test_too_few_cards_is_no_curve(self):
        self.assertIsNone(op.level_curve([(10.0, 9.0)] * 4, CFG))


def history(n=12):
    """Cards whose guide reads double eBay; own sales land on the later sales, the levelled guide near them."""
    levels, rows = [], []
    for i in range(n):
        v = 40.0 + i
        base = {"key": f"t:{i}", "lang": "en", "day": D0 - 30 + (i % 3) * 7}
        levels.append(dict(base, sold=sold(v), tcg={"v": 2 * v}))
        rows.append(dict(base, sold=sold(v * (1.02 if i % 2 else 0.98)), tcg={"v": 2 * v * (1.2 if i % 2 else 0.8)}, actual=v))
    return levels, rows


class BlendTest(unittest.TestCase):
    def setUp(self):
        self.levels, self.rows = history()
        self.model = op.fit(self.levels, self.rows, CFG)

    def test_own_sales_are_never_scaled_and_a_guide_is_moved_to_their_level(self):
        got = op.predict({"sold": sold(50.0), "tcg": {"v": 100.0}}, "en", self.model, CFG)
        parts = {p[0]: p for p in got["parts"]}
        self.assertEqual(parts["sold"][1:3], [50.0, 50.0])
        self.assertAlmostEqual(parts["tcg"][2], 50.0, delta=0.5)
        self.assertAlmostEqual(got["p"], 50.0, delta=0.5)
        self.assertEqual(got["basis"], "sales")

    def test_the_source_with_the_better_record_counts_for_more(self):
        got = op.predict({"sold": sold(50.0), "tcg": {"v": 120.0}}, "en", self.model, CFG)
        parts = {p[0]: p for p in got["parts"]}
        self.assertGreater(parts["sold"][3], parts["tcg"][3])
        self.assertAlmostEqual(parts["sold"][3] + parts["tcg"][3], 1.0, places=2)
        self.assertTrue(50.0 < got["p"] < 52.0)                                        # pulled a little towards the guide's 60

    def test_with_no_sales_of_its_own_it_is_an_estimate(self):
        got = op.predict({"tcg": {"v": 100.0}}, "en", self.model, CFG)
        self.assertEqual(got["basis"], "estimate")
        self.assertAlmostEqual(got["p"], 50.0, delta=0.5)

    def test_sources_far_apart_are_not_blended(self):
        thin = op.predict({"sold": sold(10.0, days=1), "tcg": {"v": 100.0}}, "en", self.model, CFG)
        self.assertIsNone(thin["p"])
        self.assertEqual(thin["flags"], ["sources_disagree"])
        few = op.predict({"sold": dict(sold(10.0, days=4), spread=0.1), "tcg": {"v": 100.0}}, "en", self.model, CFG)
        self.assertEqual((few["p"], few["flags"]), (None, ["sources_disagree"]))         # 2 Jan 2027: four sale days don't outweigh every guide
        solid = op.predict({"sold": dict(sold(10.0, days=12), spread=0.1), "tcg": {"v": 100.0}}, "en", self.model, CFG)
        self.assertEqual(solid["p"], 10.0)                                             # many that agree stand alone
        self.assertEqual([p[0] for p in solid["parts"]], ["sold"])
        self.assertIn("guides_far_from_sales", solid["flags"])

    def test_a_source_is_used_only_when_allowed_and_when_history_vouches_for_it(self):
        comps = {"sold": sold(50.0), "tcg": {"v": 100.0}, "cm": {"v": 45.0}}
        self.assertEqual([p[0] for p in op.predict(comps, "en", self.model, CFG)["parts"]], ["sold", "tcg"])   # no Cardmarket history
        self.assertEqual([p[0] for p in op.predict(comps, "en", self.model, CFG, allowed=("sold",))["parts"]], ["sold"])
        self.assertIsNone(op.predict({"cm": {"v": 45.0}}, "en", self.model, CFG))
        self.assertIsNone(op.predict(comps, "ja", self.model, CFG))                    # another language's record is not borrowed

    def test_old_sales_are_flagged(self):
        got = op.predict({"sold": sold(50.0, age=45), "tcg": {"v": 100.0}}, "en", self.model, CFG)
        self.assertIn("sales_old", got["flags"])

    def test_bulk_is_never_moved_towards_ebay(self):
        levels = [{"key": f"t:{i}", "lang": "en", "day": D0, "sold": sold(3.0), "tcg": {"v": 1.0 + i / 100}} for i in range(12)]
        rows = [dict(r, actual=3.0) for r in levels]
        model = op.fit(levels, rows, CFG)
        self.assertEqual(op.predict({"tcg": {"v": 1.0}}, "en", model, CFG)["p"], 1.0)


class WalkForwardTest(unittest.TestCase):
    def test_a_day_is_scored_only_with_what_was_known_that_day(self):
        levels, rows = history()
        late = D0 + 60
        rows.append({"key": "t:late", "lang": "en", "day": late, "sold": sold(50.0), "tcg": {"v": 100.0}, "actual": 50.0})
        seen = []
        real = op.fit

        def spy(lv, tr, cfg):
            seen.append((max((r["day"] for r in lv), default=None), max(r["day"] + cfg["horizon_days"] for r in tr)))
            return real(lv, tr, cfg)
        op.fit = spy
        try:
            out = op.walk_forward(levels + [dict(rows[-1])], rows, CFG)
        finally:
            op.fit = real
        self.assertEqual([x["row"]["key"] for x in out], ["t:late"])                   # earlier days had too little behind them
        self.assertLessEqual(seen[-1][0], late)
        self.assertLessEqual(seen[-1][1], late)
        self.assertAlmostEqual(out[0]["blend"]["p"], 50.0, delta=1.0)

    def test_scores(self):
        s = op.score([(110.0, 100.0), (95.0, 100.0), (100.0, 100.0), (150.0, 100.0)])
        self.assertEqual((s["n"], s["mae"], s["bias"], s["w10"], s["w20"]), (4, 7.5, 5.0, 75, 75))
        self.assertEqual(op.score([]), {"n": 0})
        self.assertEqual((s["w5"], s["over"]), (50, 50))                               # misses of 10, 5, 0 and 50: two within 5, two too high
        self.assertAlmostEqual(s["mean"], 16.25, delta=0.06)                           # their average (16.25, shown to one decimal)

    def test_todays_display(self):
        self.assertEqual(op.todays_display({"sold": sold(50.0), "tcg": {"v": 60.0}}, "en", CFG), 50.0)
        self.assertEqual(op.todays_display({"sold": sold(50.0, days=2), "tcg": {"v": 60.0}}, "en", CFG), 60.0)
        self.assertEqual(op.todays_display({"sold": sold(50.0, age=40), "tcg": {"v": 60.0}}, "en", CFG), 60.0)
        self.assertEqual(op.todays_display({"sold": sold(5.0), "tcg": {"v": 60.0}}, "en", CFG), 60.0)     # 4x away


class ConfidenceTest(unittest.TestCase):
    """The words themselves are tested in test_price_confidence.py; here: what the engine hands over to be learnt from."""

    def test_only_prices_resting_on_sales_are_learnt_from(self):
        res = [{"row": {"lang": "en", "day": D0 + i // 20, "actual": 100.0, "sold": dict(sold(100.0, 5 + i % 9), spread=0.1)},
                "blend": {"p": 100.0 * (1.1 if i % 2 else 0.95)}} for i in range(600)]
        res += [{"row": {"lang": "en", "day": D0, "actual": 1.0}, "blend": {"p": 900.0}},                     # no sales: an estimate
                {"row": {"lang": "en", "day": D0, "actual": 1.0, "sold": sold(9.0)}, "blend": {"p": None}}]       # no price was given
        m = op.confidence(res, CFG)
        self.assertEqual(list(m), ["en"])
        self.assertLess(max(g["far"] for g in m["en"]["groups"]), 11)

    def test_too_few_checkpoints_is_no_rating(self):
        self.assertEqual(op.confidence([], CFG), {})


def fake_data(here, today):
    d = object.__new__(op.Data)
    d.here, d.today = here, today
    t = today.toordinal()
    d.cat = {"meta": {"fx": 1.5}, "cards": []}
    d.jp = {}
    d.sales, d.tcg, d.buckets, d.seen, d.where, d.au_asked = {}, {}, {}, {}, {}, {}
    for i in range(30):                                            # thirty cards selling every other day near half their guide
        key = f"t:{i}"
        v = 40.0 + i
        d.sales[key] = sorted((t - n, v * (1.03 if (n + i) % 4 else 0.97)) for n in range(0, 80, 2))
        d.tcg[key] = [[t - 90, 2 * v]]
        d.buckets[key] = "100"
    d.tcg["t:none"] = [[t - 90, 200.0]]                            # a card with no sales: an estimate
    d.buckets["t:none"] = "100"
    d.tcg["t:gone"] = [[t - 90, 200.0]]                            # not in the catalogue any more: left out
    d.sales["t:odd"] = [(t - 1, 5.0)]                              # one sale far from its guide: no price
    d.tcg["t:odd"] = [[t - 90, 200.0]]
    d.buckets["t:odd"] = "200"
    d.cm, d.cmq, d.cm_now = [], {}, {"t:none": 90.0}
    waiting = {"ready": False, "days": 1, "first": "2026-12-11", "ready_on": "2027-01-10"}
    d.cm_status = {"en": dict(waiting), "ja": {"days": 0, "ready": False}}
    return d


class BuildTest(unittest.TestCase):
    def test_files_and_report(self):
        with tempfile.TemporaryDirectory() as tmp:
            today = dt.date(2027, 1, 1)
            with open(os.path.join(tmp, "market_config.json"), "w") as f:
                json.dump({"onemate_price": {"min_rows": 5, "min_train": 20, "knot_rows": 10}}, f)
            rep = op.build(tmp, today, write=True, log=lambda *a: None, data=fake_data(tmp, today))
            self.assertEqual(rep["in_use"]["en"], ["sold", "tcg"])
            self.assertNotIn("cm", rep["in_use"]["en"])                                # whatever it measures, it waits for its log
            with open(os.path.join(tmp, "onemate_price", "100.json")) as f:
                out = json.load(f)
            self.assertEqual((out["v"], out["built"], out["fx"]), (2, "2027-01-01", 1.5))
            a = out["items"]["t:0"]
            self.assertEqual(a["b"], "sales")
            self.assertAlmostEqual(a["p"], 40.0, delta=2.0)
            self.assertEqual([p[0] for p in a["src"]], ["sold", "tcg"])
            self.assertEqual(a["sold"][0] >= 3, True)
            est = out["items"]["t:none"]
            self.assertEqual((est["b"], est["c"]), ("estimate", None))                 # an estimate carries no confidence word
            self.assertAlmostEqual(est["p"], 100.0, delta=8.0)                         # the guide's 200 at eBay's level
            self.assertEqual([p[0] for p in est["src"]], ["tcg"])                      # Cardmarket is waiting: not used
            self.assertNotIn("t:gone", out["items"])
            with open(os.path.join(tmp, "onemate_price", "200.json")) as f:                     # no price, and it says why
                self.assertEqual(json.load(f)["items"], {"t:odd": {"p": None, "no": "sources_disagree", "ev": [1, 1, 1, None]}})
            with open(os.path.join(tmp, "onemate_price_log", "2027-01.json")) as f:
                log = json.load(f)
            self.assertEqual((log["days"], log["fields"]), (["2027-01-01"], ["price", "confidence"]))
            self.assertEqual(sorted(log["items"]), sorted(f"t:{i}" for i in range(30)))          # estimates aren't logged as prices
            self.assertEqual(rep["counts"]["en:sources_disagree"], 1)
            with open(os.path.join(tmp, "onemate_price_model.json")) as f:
                model = json.load(f)
            self.assertGreater(model["walk_forward"]["en"]["checkpoints"], 0)
            self.assertLess(model["walk_forward"]["en"]["all"]["onemate"]["mae"], 10)

    def test_a_source_can_be_switched_off_and_is_then_out_of_the_price_and_the_test(self):
        with tempfile.TemporaryDirectory() as tmp:
            today = dt.date(2027, 1, 1)
            with open(os.path.join(tmp, "market_config.json"), "w") as f:
                json.dump({"onemate_price": {"min_rows": 5, "min_train": 20, "knot_rows": 10, "sources": {"en": ["sold", "cm"], "ja": ["sold", "cm"]}}}, f)
            rep = op.build(tmp, today, write=True, log=lambda *a: None, data=fake_data(tmp, today))
            self.assertEqual(rep["in_use"]["en"], ["sold"])
            self.assertEqual(rep["not_in_use"]["en:tcg"], "switched off in market_config.json")
            with open(os.path.join(tmp, "onemate_price", "100.json")) as f:
                items = json.load(f)["items"]
            self.assertEqual([p[0] for p in items["t:0"]["src"]], ["sold"])            # no guide in it
            self.assertNotIn("t:none", items)                                            # a card with no sales gets no price: nothing is made up
            self.assertNotIn("en:estimate", rep["counts"])
            self.assertEqual(rep["without"], {})                                         # no guide in use, so nothing to take out
            blk = rep["walk_forward"]["en"]["all"]
            self.assertEqual(blk["onemate"], blk["sold_alone"])                          # the test scores the price as it is built

    def test_the_model_says_what_each_guide_is_worth_without_changing_anything(self):
        with tempfile.TemporaryDirectory() as tmp:
            today = dt.date(2027, 1, 1)
            with open(os.path.join(tmp, "market_config.json"), "w") as f:
                json.dump({"onemate_price": {"min_rows": 5, "min_train": 20, "knot_rows": 10}}, f)
            rep = op.build(tmp, today, write=True, log=lambda *a: None, data=fake_data(tmp, today))
            w = rep["without"]["en:tcg"]
            self.assertEqual(list(rep["without"]), ["en:tcg"])                           # only a guide that is in use
            self.assertGreater(w["walk"]["checkpoints"], 0)
            self.assertEqual(w["walk"]["as_it_is"]["n"], w["walk"]["without"]["n"])      # scored on the same checkpoints
            self.assertEqual(w["priced"].get("estimate", 0), 0)
            self.assertGreaterEqual(w["lost"], 1)                                        # t:none has only its guide
            self.assertEqual(w["priced"]["sales"] + w["lost"], rep["counts"]["en:sales"] + rep["counts"]["en:estimate"])
            with open(os.path.join(tmp, "onemate_price", "100.json")) as f:
                self.assertEqual([p[0] for p in json.load(f)["items"]["t:0"]["src"]], ["sold", "tcg"])     # the price itself is as it was

    def test_nothing_is_written_on_a_dry_run(self):
        with tempfile.TemporaryDirectory() as tmp:
            today = dt.date(2027, 1, 1)
            op.build(tmp, today, write=False, log=lambda *a: None, data=fake_data(tmp, today))
            self.assertEqual(os.listdir(tmp), [])


class OutageTest(unittest.TestCase):
    """A source going quiet must not look like a market move, and nothing old may pass as today's (2 Jan 2027)."""
    DAY = dt.date(2027, 1, 1)

    def data(self, here, today, tcg_read, tcg=True, drift=1.0):
        d = fake_data(here, today)
        t = today.toordinal()
        d.read_day = {("tcg", "en"): tcg_read.toordinal()}
        d.tcg = {k: [[t - 90, v[0][1]], [tcg_read.toordinal(), v[0][1] * drift]] for k, v in d.tcg.items()} if tcg else {}
        return d

    def build(self, here, today, guard=True, **kw):
        with open(os.path.join(here, "market_config.json"), "w") as f:
            json.dump({"onemate_price": {"min_rows": 5, "min_train": 20, "knot_rows": 10, "outage_guard": guard}}, f)
        rep = op.build(here, today, write=True, log=lambda *a: None, data=self.data(here, today, **{"tcg_read": today, **kw}))
        with open(os.path.join(here, "onemate_price", "100.json")) as f:
            return json.load(f)["items"], rep

    def test_off_by_default(self):
        self.assertFalse(op.DEFAULTS["outage_guard"])
        self.assertFalse(op.config()["outage_guard"])

    def test_a_guide_over_a_week_old_is_not_todays_price(self):
        with tempfile.TemporaryDirectory() as tmp:
            old = self.DAY - dt.timedelta(days=8)
            off, _ = self.build(tmp, self.DAY, guard=False, tcg_read=old)
            self.assertIn("t:none", off)                                           # before: carried on without a word
            on, _ = self.build(tmp, self.DAY, tcg_read=old)
            self.assertNotIn("t:none", on)                                         # no fresh source: no price, never an invented one
            self.assertEqual([p[0] for p in on["t:0"]["src"]], ["sold"])

    def test_no_step_when_a_source_disappears(self):
        with tempfile.TemporaryDirectory() as tmp:
            self.build(tmp, self.DAY)
            path = os.path.join(tmp, "onemate_price", "100.json")
            with open(path) as f:
                whole = json.load(f)
            e = whole["items"]["t:0"]
            own = next(p[2] for p in e["src"] if p[0] == "sold")
            e["p"] = round(own * 1.2, 2)                                           # yesterday's blend sat 20% above its own sales
            with open(path, "w") as f:
                json.dump(whole, f)
            prices, seen = [e["p"]], None
            for n in range(1, 17):
                day = self.DAY + dt.timedelta(days=n)
                items, rep = self.build(tmp, day, tcg_read=self.DAY - dt.timedelta(days=30))
                x = items["t:0"]
                prices.append(x["p"])
                if n == 1:
                    seen = (x["f"], x["ln"]["gone"], rep["counts"]["en:source_missing"] > 0)
            self.assertEqual(seen, (["source_missing"], ["tcg"], True))
            self.assertAlmostEqual(prices[1] / prices[0], 1, delta=0.05)           # not the 17% drop it would have been
            self.assertTrue(all(abs(b / a - 1) < 0.06 for a, b in zip(prices, prices[1:])))
            self.assertAlmostEqual(prices[-1], own, delta=own * 0.05)              # let out over two weeks: then it's just its own sales
            self.assertNotIn("ln", items["t:0"])

    def test_it_is_never_as_sure_as_before(self):
        self.assertEqual([op.STEP_DOWN[c] for c in ("very_high", "high", "moderate", "low", "insufficient")], ["high", "moderate", "low", "low", "insufficient"])

    def test_bridge(self):
        cfg, day = CFG, self.DAY
        before = {"p": 12.0, "src": [["sold", 10, 10.0, 0.5], ["tcg", 14, 14.4, 0.5]]}
        got = {"p": 11.0, "parts": [["sold", 11, 11.0, 1.0]]}                       # own sales rose 10%: so does the price
        ln = op.bridge(got, before, day - dt.timedelta(days=1), day, cfg)
        self.assertEqual((got["p"], ln["gone"]), (13.2, ["tcg"]))
        got = {"p": 11.0, "parts": [["sold", 11, 11.0, 1.0]]}
        self.assertIsNone(op.bridge(got, before, day - dt.timedelta(days=9), day, cfg))     # too long ago to carry on from
        self.assertEqual(got["p"], 11.0)
        got = {"p": 20.0, "parts": [["sold", 11, 11.0, 0.5], ["tcg", 30, 29.0, 0.5]]}       # back again: the blend itself
        held = {"p": 13.2, "src": [["sold", 11, 11.0, 1.0]], "ln": {"gone": ["tcg"], "k": 0.18, "on": day.isoformat()}}
        self.assertIsNone(op.bridge(got, held, day, day + dt.timedelta(days=1), cfg))
        self.assertEqual(got["p"], 20.0)


class OffersTest(unittest.TestCase):
    """Accepted offers in a card's own figure (count_offers): beside firm sales only, and never in what it is scored on."""
    def data(self, offers):
        import market_intel as mi
        tmp = tempfile.mkdtemp()
        self.addCleanup(__import__("shutil").rmtree, tmp, True)
        today = dt.date(2027, 1, 1)
        with open(os.path.join(tmp, "market_catalog.json"), "w") as f:
            json.dump({"meta": {"fx": 1.5}, "cards": [[str(i), "S1", f"OP01-00{i}", f"Card {i}", "L", "card", 10.0, 9.0, []] for i in (1, 2)]}, f)
        with open(os.path.join(tmp, "jp_catalog.json"), "w") as f:
            json.dump({"cards": []}, f)

        def sale(i, price, days_ago, offer=False):
            return {"url": f"https://www.ebay.com/itm/{100000000000 + i}", "price": price, "offer": offer, "grade": "Raw",
                    "sold": (today - dt.timedelta(days=days_ago)).isoformat()}
        led = mi.Ledger(tmp, today=today).load_all()
        led.add("t:1", [sale(i, 100.0, i) for i in range(1, 6)] + [sale(50 + i, 60.0, i, offer=True) for i in range(1, 6)] * 1
                + [sale(70 + i, 60.0, i, offer=True) for i in range(1, 6)])            # every day: one firm sale at 100, two offers at 60
        led.add("t:2", [sale(200 + i, 40.0, i, offer=True) for i in range(1, 6)] + [sale(300, 80.0, 200)])   # offers now, its one firm sale long ago
        led.save()
        return op.Data(tmp, today, log=lambda *a: None, offers=offers), today.toordinal()

    def test_off_is_firm_sales_only(self):
        d, t = self.data(False)
        self.assertEqual(d.comps("t:1", t)["sold"], {"v": 100.0, "days": 5, "age": 1, "n": 5, "spread": 0.0})
        self.assertEqual((d.seen, d.offer_count), ({}, 0))

    def test_on_counts_them_beside_firm_sales_and_keeps_the_firm_figure(self):
        d, t = self.data(True)
        s = d.comps("t:1", t)["sold"]
        self.assertEqual((s["v"], s["days"]), (60.0, 5))                               # each day: 100, 60, 60 -> 60
        self.assertEqual(s["firm"], {"v": 100.0, "days": 5, "age": 1, "n": 5, "spread": 0.0})
        self.assertEqual(op.todays_display({"sold": s}, "en", CFG), 100.0)             # the page still shows firm sales
        self.assertEqual(d.sales["t:1"], sorted((t - i, 100.0) for i in range(1, 6)))  # what figures are scored against: firm only
        self.assertEqual(op.outcome(d.sales["t:1"], t - 5, CFG), 100.0)

    def test_offers_alone_are_never_a_figure(self):
        d, t = self.data(True)
        self.assertNotIn("sold", d.comps("t:2", t))                                    # no firm sale in the last 90 days


class SourceLogTest(unittest.TestCase):
    """What the engine reads from source_log.py (the logging itself is tests/test_source_log.py)."""

    @staticmethod
    def src(day, items, rate=1.05):
        return {"meta": {"file_date": day + "T03:00:00+0100", "currency": "EUR", "eur_usd": rate},
                "items": {k: [a, t, None, None, 1, 1] for k, (t, a) in items.items()}}

    def log_days(self, tmp, days):
        for day, items, rate in days:
            with open(os.path.join(tmp, "en_cardmarket.json"), "w") as f:
                json.dump(self.src(day, items, rate), f)
            source_log.run(tmp, today=day)

    def test_each_day_is_put_back_together_from_the_changes(self):
        with tempfile.TemporaryDirectory() as tmp:
            self.log_days(tmp, [("2026-12-30", {"t:1": (1.0, 1.1), "t:2": (50.0, 52.0)}, 1.05),
                                ("2026-12-31", {"t:1": (1.0, 1.1), "t:2": (60.0, 52.0)}, 1.06),       # only t:2 moved
                                ("2027-01-02", {"t:1": (1.0, 1.1)}, 1.07)])                          # a new month; t:2 dropped
            snaps = source_log.snapshots(tmp, "cardmarket-en")
            self.assertEqual([x[0] for x in snaps], ["2026-12-30", "2026-12-31", "2027-01-02"])
            self.assertEqual(snaps[0][1], {"t:1": (1.0, 1.1), "t:2": (50.0, 52.0)})
            self.assertEqual(snaps[1][1], {"t:1": (1.0, 1.1), "t:2": (60.0, 52.0)})                  # the unmoved card is still there
            self.assertEqual(snaps[2][1], {"t:1": (1.0, 1.1)})
            self.assertEqual([x[2] for x in snaps], [1.05, 1.06, 1.07])                              # each day's own exchange rate
            self.assertEqual(source_log.snapshots(tmp, "cardmarket-jp"), [])

    def test_a_day_logged_before_rates_were_kept_gains_its_rate_once(self):
        with tempfile.TemporaryDirectory() as tmp:
            self.log_days(tmp, [("2027-01-02", {"t:1": (1.0, 1.1)}, 1.05)])
            path = os.path.join(tmp, "source_log", "cardmarket-en", "2027-01.json")
            with open(path) as f:
                log = json.load(f)
            del log["rates"]
            source_log.save(path, log)
            self.log_days(tmp, [("2027-01-02", {"t:1": (1.0, 1.1)}, 1.05)])
            with open(path) as f:
                log = json.load(f)
            self.assertEqual((log["rates"], log["days"], log["items"]["t:1"]), ({"2027-01-02": 1.05}, ["2027-01-02"], [[0, 1.0, 1.1]]))

    def test_the_engine_turns_a_reading_into_dollars_at_its_own_days_rate(self):
        with tempfile.TemporaryDirectory() as tmp:
            self.log_days(tmp, [("2026-12-11", {"t:1": (10.0, 20.0), "t:2": (5.0, None)}, 1.10)])
            d = object.__new__(op.Data)
            d.here = tmp
            cm, _q = d._cm()
            self.assertEqual(cm, [(dt.date(2026, 12, 11).toordinal(), {"t:1": 22.0, "t:2": 5.5})])    # 30-day average, else trend

    def test_a_source_waits_for_its_month(self):
        with tempfile.TemporaryDirectory() as tmp:
            self.assertEqual(source_log.status(tmp, "cardmarket-en", "2027-01-01"), {"days": 0, "ready": False})
            self.log_days(tmp, [("2026-12-11", {"t:1": (1.0, 1.1)}, 1.05)])
            st = source_log.status(tmp, "cardmarket-en", "2027-02-01")
            self.assertEqual((st["first"], st["ready_on"], st["ready"]), ("2026-12-11", "2027-01-10", False))   # a month on, but one day logged

    def test_the_log_in_the_repo_opens(self):
        for name in op.CM_LOGS.values():
            for day, vals, rate in source_log.snapshots(os.path.join(os.path.dirname(__file__), ".."), name):
                self.assertTrue(vals and rate, f"{name} {day}")


class OneFileForLists(unittest.TestCase):
    """onemate_prices.json (3 Jan 2027): what the app's lists, sums and decks read. It must say what each card's own page says."""
    CAT = {"cards": [[1, 9, "OP01-001", "A", "C", "card"], [2, 9, "OP01-002", "B", "C", "card"], [3, 9, "OP01-003", "C", "C", "card"],
                     [4, 9, "", "Box", "", "sealed"], ["x-5", 9, "P-001", "Extra", "P", "card"]]}

    def test_rows(self):
        files = {"9": {"t:1": {"p": 12.5, "b": "sales", "cf": "high", "ev": [14, 9, 0, 4.1]},
                       "t:2": {"p": 3.0, "b": "estimate", "ev": [0, 0, None, None]},
                       "t:3": {"p": None, "no": "sales_disagree", "ev": [6, 5, 1, 80]},
                       "t:4": {"p": 200.0, "b": "sales", "cf": "high", "ev": [9, 9, 0, 3]},
                       "t:x-5": {"p": 9.0, "b": "sales", "cf": "high", "ev": [9, 9, 0, 3]},
                       "j:7": {"p": 9.0, "b": "sales", "cf": "low", "ev": [9, 9, 0, 3]}}}
        self.assertEqual(op.all_prices(files, self.CAT), {"t:1": [12.5, 1, 14], "t:2": [3.0, 5, 0], "t:3": [None, 6, 6]})

    def test_every_word_has_its_place(self):
        for i, w in enumerate(("very_high", "high", "moderate", "low", "insufficient")):
            got = op.all_prices({"9": {"t:1": {"p": 1.0, "cf": w, "ev": [3, 3, 0, 1]}}}, self.CAT)
            self.assertEqual(got["t:1"][1], i, w)          # src/shown.js reads these numbers


if __name__ == "__main__":
    unittest.main()

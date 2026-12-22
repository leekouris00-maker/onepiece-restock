"""Printing identity (20 Dec 2026): one rule for which catalogue printing a sale or a listing belongs to.
No network, no data files. Run:  python -m unittest tests.test_printing_identity -v
"""
import json
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import deal_check_data as dc  # noqa: E402
import ebay_comps as ec  # noqa: E402
import printing_identity as pid  # noqa: E402
import top_pick as tp  # noqa: E402

CAT = {"meta": {"fx": 1.5}, "sets": [{"id": "4", "code": "OP01", "name": "OP01: Romance Dawn"}, {"id": "5", "code": "ST31", "name": "ST31: Starter Deck"}],
       "cards": [["454534", "4", "OP01-016", "Nami", "R", "card", 2.13],
                 ["485265", "4", "OP01-016", "Nami - OP01-016 (Alternate Art)", "PR", "card", 58.67],
                 ["527035", "4", "OP01-016", "Nami (SP)", "R", "card", 492.12],
                 ["706310", "5", "OP01-016", "Nami", "R", "card", 2.49],                    # deck reprint: same words, same price
                 ["800", "4", "OP02-001", "Edward.Newgate", "L", "card", 2.2],
                 ["801", "4", "OP02-001", "Edward.Newgate", "L", "card", 28.0]]}            # same words, 12x the price
JP = {"sets": [{"id": "jp550205", "name": "Heroines Edition Vol.2"}],
      "cards": [["EB05-055", "jp550205", "EB05-055", "Nami", "SR", "", "", 0, ""],
                ["EB05-055_p1", "jp550205", "EB05-055", "Nami", "SR", "", "", 0, "Parallel 1"],
                ["EB05-055_p2", "jp550205", "EB05-055", "Nami", "SR", "", "", 0, "Parallel 2"],
                ["EB05-055_p3", "jp550205", "EB05-055", "Nami", "SR", "", "", 0, "Parallel 3"],
                ["OP01-016", "jp550101", "OP01-016", "Nami", "R", "", "454534", 0, ""],
                ["OP01-016_p1", "jp550101", "OP01-016", "Nami", "R", "", "527035", 1, "Parallel"],      # the only parallel: the SP
                ["OP05-119", "jp550105", "OP05-119", "Luffy", "SEC", "", "", 0, ""],
                ["OP05-119_r1", "jp550301", "OP05-119", "Luffy", "SEC", "", "", 0, "Reprint"],
                ["OP12-031", "jp550112", "OP12-031", "Tashigi", "R", "", "", 0, ""],
                ["OP12-031_p1", "jp550112", "OP12-031", "Tashigi", "R", "", "", 0, "Parallel"],
                ["OP12-031_p2", "jp550901", "OP12-031", "Tashigi", "R", "", "", 0, "Promo", "Flagship Battle Oct 2025 Top 8 prize"]]}
IDENT = pid.Catalogue(CAT, JP)
DAY = "2026-12-18"
NOW = 1797700000          # 19 Dec 2026


def priced(median=14.36, count=58, **kw):
    return dict({"v": 2, "median": median, "count": count, "newest": DAY, "q": "q", "at": DAY + "T00:00+00:00"}, **kw)


def sale(i, price=12.0):
    return {"url": f"https://www.ebay.com/itm/30727506580{i}?nordt=true", "price": price, "sold": DAY, "offer": False, "grade": "Raw"}


class Resolve(unittest.TestCase):
    def test_three_parallels_are_twins_and_words_never_pick_one(self):
        self.assertEqual(set(IDENT.twins["j:EB05-055_p1"]), {"j:EB05-055_p2", "j:EB05-055_p3"})
        r = IDENT.resolve("ja", "EB05-055", {"aa"})
        self.assertEqual((r.key, r.why, set(r.candidates)), (None, "multiple", {"j:EB05-055_p1", "j:EB05-055_p2", "j:EB05-055_p3"}))

    def test_the_photo_picks_among_twins_and_must_not_contradict_the_title(self):
        self.assertEqual(IDENT.resolve("ja", "EB05-055", {"aa"}, "j:EB05-055_p2")[:2], ("j:EB05-055_p2", "picture"))
        self.assertEqual(IDENT.resolve("ja", "EB05-055", {"aa"}, "j:EB05-055")[:3], (None, None, "conflict"))     # says parallel, shows the plain card
        self.assertEqual(IDENT.resolve("ja", "EB05-055", set(), "j:EB05-055_p1")[:3], (None, None, "conflict"))  # says nothing, shows a parallel
        self.assertEqual(IDENT.resolve("ja", "EB05-055", {"aa"}, "j:OP01-016_p1")[:3], (None, None, "conflict"))  # another number's picture

    def test_one_printing_with_those_words_is_that_printing(self):
        self.assertEqual(IDENT.resolve("ja", "EB05-055", set())[:2], ("j:EB05-055", "words"))
        self.assertEqual(IDENT.resolve("ja", "OP12-031", {"tournament"})[:2], ("j:OP12-031_p2", "words"))
        self.assertNotIn("j:OP12-031_p2", IDENT.twins)

    def test_parallel_alone_means_the_only_parallel(self):
        # Bandai lists one parallel for OP01-016 and it is the SP: a title that only says "parallel" is that card
        self.assertEqual(IDENT.resolve("ja", "OP01-016", {"aa"})[:2], ("j:OP01-016_p1", "only-parallel"))
        # ...but not when another non-reprint printing exists that Bandai doesn't call a parallel (a promo): stay out
        self.assertEqual(IDENT.resolve("ja", "OP12-031", {"sp"})[:3], (None, None, "nomatch"))

    def test_a_title_that_says_less_is_the_one_printing_it_still_fits(self):
        # "parallel" alone, and the number's only parallel is the box topper: that card. Two would be "multiple".
        vs = [("j:A", set()), ("j:A_p1", {"aa", "box_topper"})]
        self.assertEqual(pid.by_words(vs, {"aa"}, "j:A")[:2], ("j:A_p1", "only-fit"))
        self.assertEqual(pid.by_words(vs + [("j:A_p2", {"aa", "event"})], {"aa"}, "j:A")[:3], (None, None, "multiple"))
        self.assertTrue(pid.title_fits({"aa"}, {"aa", "box_topper"}, [set()]))
        self.assertFalse(pid.title_fits(set(), {"tournament"}, [set(), {"aa"}]))                # no words: could be the plain card
        self.assertTrue(pid.title_fits(set(), {"pcc"}, []))                                      # the number's only printing
        self.assertFalse(pid.title_fits({"aa"}, {"sp"}, []))                                     # says something else

    def test_a_promo_read_without_its_source_column_is_looked_up_again(self):
        # the old reading gave the prize card no words, so it took every plain-titled sale of the ordinary card
        t = IDENT.targets["j:OP12-031_p2"]
        self.assertEqual((t["tags"], t["jv"]), (frozenset({"tournament"}), ec.JP_WORDS_CHECK))
        self.assertEqual(ec.sale_why("Tashigi OP12-031 R Japanese", 3.0, t), "version")
        self.assertIsNone(ec.sale_why("Tashigi OP12-031 Flagship Battle Top 8 Japanese", 60.0, t))
        self.assertEqual(pid.guard({"j:OP12-031_p2": priced(4.0, 9)}, IDENT)[1], {"j:OP12-031_p2": "words"})

    def test_no_words_is_only_ever_the_base_card_and_a_reprint_makes_it_ambiguous(self):
        self.assertEqual(IDENT.resolve("ja", "OP05-119", set())[:3], (None, None, "multiple"))
        self.assertIn("j:OP05-119_r1", IDENT.twins["j:OP05-119"])

    def test_english_twins_only_where_the_price_rule_cannot_split_them(self):
        self.assertIn("t:706310", IDENT.twins["t:454534"])
        self.assertNotIn("t:800", IDENT.twins)
        self.assertNotIn("t:801", IDENT.twins)
        self.assertNotIn("t:527035", IDENT.twins)


class Guard(unittest.TestCase):
    def test_a_twin_without_proof_is_held_and_a_proven_one_is_not(self):
        items = {"j:EB05-055_p1": priced(), "j:EB05-055_p2": priced(40.0, 6, xp=1, pv=6), "j:EB05-055": priced(3.0, 9),
                 "j:EB05-055_p3": {"v": 2, "none": True, "count": 0, "median": None}}
        safe, held = pid.guard(items, IDENT)
        self.assertEqual(held, {"j:EB05-055_p1": "twins"})
        self.assertEqual(set(safe), {"j:EB05-055_p2", "j:EB05-055", "j:EB05-055_p3"})

    def test_conflicting_proof_flags_cannot_share_a_sale(self):
        cards = {k: priced(xp=1, pv=1, sales=[sale(1)]) for k in ("j:EB05-055_p1", "j:EB05-055_p2")}
        safe, held = pid.guard(cards, IDENT)
        self.assertEqual(safe, {})
        self.assertEqual(set(held), set(cards))

    def test_one_pool_under_two_differently_worded_printings_is_held(self):
        e = priced(20.0, 12, v=4)
        safe, held = pid.guard({"j:OP12-031_p1": dict(e), "j:OP12-031_p2": dict(e)}, IDENT)
        self.assertEqual((safe, set(held.values())), ({}, {"shared"}))

    def test_a_sale_saved_under_two_cards_holds_both(self):
        items = {"j:EB05-055": priced(3.0, 9, sales=[sale(1)]), "j:OP12-031": priced(2.0, 4, sales=[sale(1), sale(2)]), "j:OP01-016": priced(1.0, 7, sales=[sale(3)])}
        safe, held = pid.guard(items, IDENT)
        self.assertEqual((set(held), set(safe)), ({"j:EB05-055", "j:OP12-031"}, {"j:OP01-016"}))
        self.assertEqual(pid.shared_sales(items), {"307275065801": ["j:EB05-055", "j:OP12-031"]})

    def test_quarantine_keeps_the_evidence_and_the_photo_proven_sales(self):
        pool = [sale(i, 10.0 + i) for i in range(5)]
        items = {"j:EB05-055_p1": priced(sales=list(pool), sweep=True), "j:EB05-055_p2": priced(sales=list(pool), sweep=True)}
        # saved photo results: three of the sales are Parallel 1's artwork, one is Parallel 2's, one unclear
        photos = {pid._sale_id(pool[0]): [DAY, {"j:EB05-055_p1": 200, "j:EB05-055_p2": 12}],
                  pid._sale_id(pool[1]): [DAY, {"j:EB05-055_p1": 180}],
                  pid._sale_id(pool[2]): [DAY, {"j:EB05-055_p1": 90, "j:EB05-055_p3": 20}],
                  pid._sale_id(pool[3]): [DAY, {"j:EB05-055_p2": 150, "j:EB05-055_p1": 14}],
                  pid._sale_id(pool[4]): [DAY, {"j:EB05-055_p1": 60, "j:EB05-055_p2": 55}]}
        before = json.loads(json.dumps(items))
        kept, n = pid.quarantine(items, IDENT, photos, None, NOW)
        self.assertEqual((n["held"], n["twins"], n["proven"], n["priced"]), (2, 2, 2, 1))
        self.assertEqual(kept["j:EB05-055_p1"]["entry"], before["j:EB05-055_p1"])            # nothing deleted
        one, two = items["j:EB05-055_p1"], items["j:EB05-055_p2"]
        self.assertEqual((one["xp"], one["pv"], one["count"], [s["price"] for s in one["sales"]]), (1, 3, 3, [10.0, 11.0, 12.0]))
        self.assertEqual((two["xp"], two["count"], two["median"]), (1, 1, 13.0))
        self.assertEqual(pid.guard(items, IDENT)[1], {})                                       # nothing left to hold
        self.assertEqual(pid.audit(items, IDENT)["pools"], [])

    def test_with_no_photo_proof_a_marker_stays_and_the_card_is_due_again(self):
        items = {"j:EB05-055_p1": priced(sales=[sale(1)], sweep=True)}
        pid.quarantine(items, IDENT, {}, None, NOW)
        m = items["j:EB05-055_p1"]
        self.assertEqual((m["held"], m["n"], m["v"], m.get("median"), m["q"]), ("twins", 58, pid.HELD_V, None, "q"))
        self.assertLess(m["v"], ec.VERSION_CHECK)                                              # ebay_comps.main's age(): looked up again first

    def test_rollback_puts_the_held_entries_back_and_leaves_newer_lookups_alone(self):
        pool = [sale(i, 10.0 + i) for i in range(5)]
        items = {"j:EB05-055_p1": priced(sales=list(pool), sweep=True), "j:EB05-055_p2": priced(sales=list(pool), sweep=True),
                 "j:EB05-055_p3": priced(sales=list(pool), sweep=True)}
        before = json.loads(json.dumps(items))
        photos = {pid._sale_id(pool[0]): [DAY, {"j:EB05-055_p2": 200}]}
        kept, _n = pid.quarantine(items, IDENT, photos, None, NOW)
        items["j:EB05-055_p3"] = priced(40.0, 6, xp=1, pv=6, at="2026-12-21T00:00+00:00")       # looked up again since, with proof
        self.assertEqual(pid.restore(items, kept), 2)
        self.assertEqual((items["j:EB05-055_p1"], items["j:EB05-055_p2"]), (before["j:EB05-055_p1"], before["j:EB05-055_p2"]))
        self.assertEqual(items["j:EB05-055_p3"]["median"], 40.0)

    def test_old_evidence_is_dropped_after_the_keep_window(self):
        old = {"j:X": {"why": "twins", "held_on": "2026-01-01", "entry": {}}, "j:Y": {"why": "twins", "held_on": "2026-12-01", "entry": {}}}
        kept, _n = pid.quarantine({}, IDENT, {}, old, NOW)
        self.assertEqual(set(kept), {"j:Y"})


class Readers(unittest.TestCase):
    """Everything that reads sold prices gets the same guarded view."""

    def folder(self, items):
        d = tempfile.mkdtemp()
        for name, data in (("market_catalog.json", CAT), ("jp_catalog.json", JP), ("ebay_comps.json", {"items": items})):
            json.dump(data, open(os.path.join(d, name), "w"))
        return d

    def test_load_comps_is_guarded_and_carries_the_catalogue(self):
        d = self.folder({"j:EB05-055_p1": priced(), "j:EB05-055": priced(3.0, 9)})
        comps = tp.load_comps(d)
        self.assertEqual((set(comps["items"]), comps["held"]), ({"j:EB05-055"}, {"j:EB05-055_p1": "twins"}))
        self.assertIsInstance(comps["ident"], pid.Catalogue)
        self.assertIn("j:EB05-055_p1", tp.load_comps(d, raw=True)["items"])                    # the audit's view only

    def test_liquidity_signals_and_price_alerts_read_the_guarded_view(self):
        import card_signals
        d = self.folder({"j:EB05-055_p1": priced(), "j:EB05-055": priced(3.0, 9)})
        self.assertEqual(set(card_signals.comps_items(d)), {"j:EB05-055"})
        # ...and a card whose price is on hold has no liquidity reading at all (it used to keep "58 sales, high")
        self.assertIsNone(card_signals.liquidity({"v": 1, "held": "twins", "n": 58, "at": DAY + "T00:00+00:00"}, None))
        src = open(os.path.join(os.path.dirname(pid.__file__), "push_alerts.py"), encoding="utf-8").read()
        self.assertIn("tp.load_comps(HERE)", src)
        self.assertNotIn('json.load(open(os.path.join(HERE, "ebay_comps.json")))', src)

    def test_the_deal_checker_table_offers_twins_to_choose_from_and_prices_none_of_them(self):
        items = {"j:EB05-055_p1": priced(), "j:EB05-055_p2": priced(), "j:EB05-055_p3": priced(40.0, 6, xp=1, pv=6), "j:EB05-055": priced(3.0, 9),
                 "j:OP01-016_p1": priced(300.0, 12)}
        table = dc.table(CAT, {"items": items}, {}, {"items": []}, {}, NOW, jp=JP)
        row = table["ja|EB05-055|aa"]
        self.assertEqual(row[:5], [None, "", None, None, None])
        self.assertEqual([a[0] for a in row[5]], ["j:EB05-055_p1", "j:EB05-055_p2", "j:EB05-055_p3"])
        self.assertEqual([bool(a[3]) for a in row[5]], [False, False, True])                   # only the proven printing has sales of its own
        self.assertEqual(row[5][2][3][:2], [60.0, 6])
        self.assertEqual(row[5][0][1], "Nami (Parallel 1)")
        self.assertEqual(table["ja|EB05-055|"][0], "j:EB05-055")
        # the only parallel of OP01-016 is the SP: found under "sp" and under a bare "parallel"
        self.assertEqual((table["ja|OP01-016|sp"][0], table["ja|OP01-016|aa"][0]), ("j:OP01-016_p1", "j:OP01-016_p1"))

    def test_a_feed_listing_of_a_twin_gets_no_price_from_its_group(self):
        feed = {"items": [{"id": "v1|1|0", "lang": "ja", "num": "EB05-055", "title": "Nami EB05-055 Parallel Japanese", "total": 30.0,
                           "seller": ["100", 900], "seller_id": "a", "lang_by": "title", "pcheck": {"v": "match", "k": "j:EB05-055_p2"}}]}
        checks = {"ja|EB05-055|aa": {"at": NOW - 3600, "sales": [[DAY, 50.0 + i] for i in range(9)]}}
        table = dc.table(CAT, {"items": {}}, checks, feed, {}, NOW, jp=JP)
        row = table["ja|EB05-055|aa"]
        self.assertEqual(row[:5], [None, "", None, None, None])                                # the pooled live check is not this row's price
        self.assertEqual(len(row[5]), 3)


if __name__ == "__main__":
    unittest.main()

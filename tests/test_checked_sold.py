"""Tests for checked_sold.py (16 Dec 2026): the board's sold checks shown on the card they belong to, and never on
another printing. No network.

Run:  python -m unittest tests.test_checked_sold
"""
import os
import sys
import time
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import checked_sold as cs  # noqa: E402
import deal_check_data as dc  # noqa: E402
import top_pick as tp  # noqa: E402

NOW = time.mktime((2026, 12, 16, 12, 0, 0, 0, 0, 0))
DAY = lambda n: time.strftime("%Y-%m-%d", time.gmtime(NOW - n * 86400))  # noqa: E731
JP = {"cards": [
    ["OP12-031", "jp1", "OP12-031", "Tashigi", "R", "", "", 0, ""],
    ["OP12-031_r1", "jp2", "OP12-031", "Tashigi", "R", "", "", 0, "Reprint"],
    ["OP12-031_p1", "jp1", "OP12-031", "Tashigi", "R", "", "", 1, "Parallel"],
    ["OP12-031_p2", "jp3", "OP12-031", "Tashigi", "R", "", "", 0, "Promo", "Flagship Battle Oct 2025 Top 8 prize"],
    ["OP01-016_p1", "jp4", "OP01-016", "Nami", "R", "", "", 1, "Parallel 1"],
    ["OP01-016_p2", "jp4", "OP01-016", "Nami", "R", "", "", 1, "Parallel 2"],
    ["OP09-004", "jp5", "OP09-004", "Shanks", "SR", "", "77", 0, ""],
]}
CAT = {"meta": {"fx": 1.5}, "cards": [["77", "g", "OP09-004", "Shanks (SP)", "SR", "card", 300.0, 290.0, []]]}
check = lambda prices, at=NOW, days=5: {"q": "q", "at": at, "sales": [[DAY(days + i), p] for i, p in enumerate(prices)]}  # noqa: E731


class WhichCard(unittest.TestCase):
    def setUp(self):
        self.vers = cs.versions(JP, CAT)

    def test_versions_read_like_the_checks(self):
        t = dict(self.vers["OP12-031"])
        self.assertEqual(t["j:OP12-031_p2"], sorted(tp.version_of("Flagship Battle Top 8 Prize", "OP12-031")))
        self.assertEqual(t["j:OP12-031_p1"], ["aa"])
        self.assertEqual(dict(self.vers["OP09-004"])["j:OP09-004"], ["sp"])          # from the English printing it's matched to

    def test_a_promo_check_prices_its_own_card_only(self):
        key = "ja|OP12-031|" + ",".join(dict(self.vers["OP12-031"])["j:OP12-031_p2"])
        items, _ = cs.build({key: check([30, 32, 34, 36, 38, 40])}, self.vers, {}, {}, NOW)
        self.assertEqual(list(items), ["j:OP12-031_p2"])
        e = items["j:OP12-031_p2"]
        self.assertEqual((e["median"], e["count"], e["v"], e["check"]), (35.0, 6, 3, True))

    def test_plain_card_checks_are_never_used(self):
        items, skipped = cs.build({"ja|OP12-031|": check([70] * 9)}, self.vers, {}, {}, NOW)
        self.assertEqual(items, {})
        self.assertEqual(skipped["plain"], 1)

    def test_two_printings_with_the_same_words_are_left_alone(self):
        items, skipped = cs.build({"ja|OP01-016|aa": check([50] * 9)}, self.vers, {}, {}, NOW)
        self.assertEqual(items, {})
        self.assertEqual(skipped["shared"], 1)

    def test_few_old_or_mixed_sales_give_no_price(self):
        key = "ja|OP12-031|aa"
        for sales in ([10, 11, 12, 13], [10, 10, 10, 60, 60, 60]):
            self.assertEqual(cs.build({key: check(sales)}, self.vers, {}, {}, NOW)[0], {}, sales)
        self.assertEqual(cs.build({key: check([10] * 6, days=120)}, self.vers, {}, {}, NOW)[0], {})

    def test_the_sweep_wins_when_it_has_a_price(self):
        comps = {"items": {"j:OP12-031_p1": {"v": 3, "median": 9.0, "count": 4, "newest": DAY(3)}}}
        items, skipped = cs.build({"ja|OP12-031|aa": check([10] * 6)}, self.vers, comps, {}, NOW)
        self.assertEqual(items, {})
        self.assertEqual(skipped["swept"], 1)

    def test_english_checks_and_unknown_cards_are_skipped(self):
        items, _ = cs.build({"en|t:1|aa": check([10] * 6), "ja|ZZ99-999|aa": check([10] * 6)}, self.vers, {}, {}, NOW)
        self.assertEqual(items, {})

    def test_a_price_is_kept_for_a_month_after_its_check_is_gone(self):
        first, _ = cs.build({"ja|OP12-031|aa": check([10] * 6, at=NOW - 20 * 86400)}, self.vers, {}, {}, NOW - 20 * 86400)
        kept, _ = cs.build({}, self.vers, {}, first, NOW)
        self.assertEqual(kept, first)
        self.assertEqual(cs.build({}, self.vers, {}, first, NOW + 15 * 86400)[0], {})
        old_plain = {"j:OP12-031": dict(first["j:OP12-031_p1"])}                     # a plain card saved by an older run
        self.assertEqual(cs.build({}, self.vers, {}, old_plain, NOW)[0], {})


class DealCheckerPlainJapanese(unittest.TestCase):
    def test_a_plain_japanese_listing_is_not_valued_on_its_live_check(self):
        feed = {"items": [{"id": "v1|1|0", "title": "Nami EB05-055 SR Japanese", "lang": "ja", "num": "EB05-055", "total": 30.0, "seller_id": "a", "seller": ["100", 500]},
                          {"id": "v1|2|0", "title": "Nami EB05-055 SR Parallel Japanese", "lang": "ja", "num": "EB05-055", "total": 90.0, "seller_id": "b", "seller": ["100", 500]}]}
        checks = {"ja|EB05-055|": check([70] * 9), "ja|EB05-055|aa": check([72] * 9)}
        t = dc.table({"meta": {"fx": 1.5}, "cards": []}, {"items": {}}, checks, feed, {}, NOW)
        self.assertIsNone(t["ja|EB05-055|"][3])
        self.assertEqual(t["ja|EB05-055|aa"][3][:2], [108.0, 9])


if __name__ == "__main__":
    unittest.main()

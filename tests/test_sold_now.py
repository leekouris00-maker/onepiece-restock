"""sold_now.py: the notifications' "what it sells for now" (30 Dec 2026). The same cases as the app's recent.test.mjs."""
import datetime
import json
import os
import sys
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
import collection_value as cv  # noqa: E402
import push_alerts as pa  # noqa: E402
from sold_now import sold_now  # noqa: E402


def sales(*offers):
    return [{"price": 20.0, "offer": o, "sold": f"2026-12-{20 - i:02d}", "url": f"https://www.ebay.com/itm/10000000000{i}"} for i, o in enumerate(offers)]


class SoldNow(unittest.TestCase):
    def test_shared_cases(self):
        for c in json.load(open(os.path.join(HERE, "sold_now_cases.json"))):
            with self.subTest(c["why"]):
                self.assertEqual(sold_now(c["e"]), c["now"])

    def test_an_offer_is_left_out_not_the_card(self):
        e = {"count": 4, "median": 20.0}
        self.assertTrue(cv.evidence({**e, "sales": sales(False, False, False, True)}))
        self.assertFalse(cv.evidence({**e, "sales": sales(False, False, True, True)}))
        self.assertTrue(cv.evidence({**e, "sales": sales(True, True, True, True), "firm": {"n": 3}}))

    def test_an_untracked_card_counts_once_its_lookup_says_which_copies(self):
        cat = {"meta": {"fx": 1.5}, "cards": [["1", "g", "OP01-001", "Sabo", "R", "card", 30.0, 28.0, []]]}
        e = {"count": 4, "median": 20.0, "v": 2, "sales": sales(False, False, False)}
        val = lambda extra, lang="EN", tracked=None: cv.Values(cat, comps={"t:1": {**e, **extra}}).item({"card": "t:1", "lang": lang}, tracked)
        self.assertEqual(val({}), (45.0, "tcgplayer"))                       # an older entry: as before
        self.assertEqual(val({"want": "en"}), (30.0, "ebay"))
        self.assertEqual(val({"want": "ja"}), (45.0, "tcgplayer"))           # somebody's Japanese-only search
        self.assertEqual(val({"want": "ja"}, "JP"), (30.0, "ebay"))
        self.assertEqual(val({}, tracked="en"), (30.0, "ebay"))

    def test_the_week_before_comes_from_the_sales_up_to_then(self):
        first = datetime.date(2026, 12, 1)
        e = {"count": 9, "median": 30.0, "v": 2, "want": "en", "sales": sales(False, False, False),
             "days": {"from": "2026-12-01", "p": [[0, 40], [1, 40], [2, 40], [10, 20], [11, 20], [12, 20], [13, 20]]}}
        v = cv.Values({"meta": {"fx": 1.5}, "cards": [["1", "g", "OP01-001", "Sabo", "R", "card", 30.0, 28.0, []]]}, comps={"t:1": e})
        o, day = {"card": "t:1", "qty": 1, "lang": "EN"}, first.toordinal() + 13
        self.assertEqual(v.item(o), (30.0, "ebay"))
        self.assertEqual(v.before(o, day - 7), 60.0)
        self.assertIsNone(v.before(o, first.toordinal() + 1))               # two days with a sale by then
        m = pa.weekly_message([o], {}, {"t:1": {"name": "Sabo"}}, 1.5, day, v.item, lambda x: v.before(x, day - 7))
        self.assertIn("down 50.0%", m["title"])
        self.assertIn("Now about A$30", m["body"])
        self.assertIn("steady", pa.weekly_message([o], {}, {}, 1.5, day, v.item)["title"])


if __name__ == "__main__":
    unittest.main()
